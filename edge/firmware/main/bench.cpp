#include "bench.hpp"
#include "echo.hpp"
#include "esp_app_desc.h"
#include "esp_attr.h"
#include "esp_crc.h"
#include "esp_flash.h"
#include "esp_psram.h"
#include "esp_sleep.h"
#include "esp_system.h"
#include "esp_task_wdt.h"
#include "esp_timer.h"
#include "driver/uart.h"
#include <type_traits>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <cerrno>
#include <iterator>

bool queue_command(char** fields, size_t count);

namespace {
using namespace atlag;
constexpr auto& fixture = bench_geometry;
Monitor replay(Settings{fixture.reference_cm});

// Allow time for camera setup and a bounded UART frame transfer on the bench.
constexpr unsigned watchdog_ms = 8000;

const char* reset_reason() {
    switch (esp_reset_reason()) {
        case ESP_RST_TASK_WDT: return "task_wdt";
        case ESP_RST_SW: return "software";
        case ESP_RST_DEEPSLEEP: return "deep_sleep";
        case ESP_RST_POWERON: return "power_on";
        case ESP_RST_BROWNOUT: return "brownout";
        case ESP_RST_PANIC: return "panic";
        default: return "other";
    }
}

// Each sleep arms exactly one timer restore. Never resume on an ordinary reset.
static_assert(std::is_trivially_copyable_v<Monitor>);
enum class Mode : uint8_t { quick, full, adaptive, auto_quick, auto_full, journal, fusion };
struct Snapshot {
    int64_t trial_time_us; // RTC origin for AUTO, next synthetic timestamp for RUN.
    uint8_t monitor[sizeof(Monitor)];
    uint8_t cycle; // Zero for the interactive SLEEP command.
    Mode mode;
};
RTC_DATA_ATTR Snapshot snapshot;
RTC_DATA_ATTR uint32_t checksum;
RTC_DATA_ATTR bool pending;
bool restored = false;

uint32_t snapshot_crc() {
    return esp_crc32_le(0, reinterpret_cast<const uint8_t*>(&snapshot), sizeof snapshot);
}

bool sleep_for(int64_t us, uint8_t cycle, Mode mode, int64_t origin_us = 0) {
    if (us <= 0 || esp_sleep_enable_timer_wakeup(us) != ESP_OK) return false;
    std::memcpy(snapshot.monitor, &replay, sizeof replay);
    snapshot.trial_time_us = origin_us;
    snapshot.cycle = cycle;
    snapshot.mode = mode;
    checksum = snapshot_crc();
    pending = true;
    if (!cycle) std::printf("ATLAG SLEEP timer_s=%lld replay=synthetic\n", us / 1000000);
    std::fflush(stdout);
    uart_wait_tx_done(UART_NUM_0, pdMS_TO_TICKS(500));
    esp_deep_sleep_start();
}

// The PC measures real intervals independently of the synthetic rule clock.
struct Step { unsigned second; double distance_cm; };
constexpr Step adaptive[] = {{0, 68}, {900, 55}, {1200, 54}, {1500, 53}, {1800, 40}, {1920, 68}};

bool cadence(unsigned cycle, Mode mode) {
    const auto last = mode == Mode::adaptive ? std::size(adaptive) : 4;
    if (!cycle || cycle > last) return false;
    const auto start = esp_timer_get_time();
    const char* label = mode == Mode::adaptive ? "adaptive" : mode == Mode::quick ? "quick" : "full";
    std::printf("ATLAG START cycle=%u mode=%s inputs=synthetic\n", cycle, label);
    std::fflush(stdout);
    camera_check(false);
    const auto [second, cm] = mode == Mode::adaptive ? adaptive[cycle - 1] : Step{(cycle - 1) * 900U, 68};
    const auto level = reduce_echoes({cm, cm - 0.2, cm + 0.2, std::nullopt, 20}, fixture);
    if (!level) return false;
    const auto out = replay.observe({second, level->level_cm, Blockage::clear, 0.91, 3.92});
    if (!out) return false;
    const unsigned period_s = mode == Mode::quick ? 8 : out->next_min * 60;
    const auto active_us = esp_timer_get_time() - start;
    std::printf("ATLAG END cycle=%u state=%s next_min=%u active_us=%lld target_s=%u\n",
                cycle, name(out->state), out->next_min, active_us, cycle < last ? period_s : 0);
    if (cycle == last) {
        replay = Monitor(Settings{fixture.reference_cm});
        std::puts("ATLAG CADENCE DONE");
        std::fflush(stdout);
        return true;
    }
    // Provisional allowance for deep-sleep boot and UART markers on this board.
    constexpr int64_t restart_us = 640000;
    return sleep_for(period_s * 1000000LL - active_us - restart_us, cycle + 1, mode);
}

// Keep the temporary Monitor off the camera/NVS call stack.
[[gnu::noinline]] void reset_replay() {
    replay = Monitor(Settings{fixture.reference_cm});
}

bool run_trial(Mode mode, unsigned cycle, int64_t synthetic_us) {
    int64_t sleep_us = 0;
    const bool ok = mode == Mode::fusion ? fusion_cycle(replay, cycle, synthetic_us, sleep_us)
                                         : journal_cycle(replay, cycle, synthetic_us, sleep_us);
    std::printf("ATLAG STACK free_min_bytes=%u\n", unsigned(uxTaskGetStackHighWaterMark(nullptr)));
    if (ok && sleep_us > 0) sleep_for(sleep_us, cycle + 1, mode, synthetic_us);
    reset_replay();
    if (!ok || sleep_us > 0) return false;
    std::puts(mode == Mode::fusion ? "ATLAG FUSION DONE" : "ATLAG RUN DONE");
    std::fflush(stdout);
    return true;
}

bool resume_trial() {
    const auto mode = snapshot.mode;
    const auto cycle = snapshot.cycle;
    if (mode == Mode::journal || mode == Mode::fusion) return run_trial(mode, cycle, snapshot.trial_time_us);
    if (mode != Mode::auto_quick && mode != Mode::auto_full) {
        return cycle >= 2 && cadence(cycle, mode);
    }
    int64_t origin = snapshot.trial_time_us;
    int64_t sleep_us = 0;
    const bool ok = autonomous_cycle(replay, cycle, mode == Mode::auto_full ? 900 : 8,
                                     origin, sleep_us);
    if (ok && sleep_us > 0) sleep_for(sleep_us, cycle + 1, mode, origin);
    replay = Monitor(Settings{fixture.reference_cm});
    if (!ok || sleep_us > 0) return false;
    std::puts("ATLAG AUTO DONE");
    std::fflush(stdout);
    return true;
}

static void status() {
    uint32_t flash = 0;
    const auto result = esp_flash_get_physical_size(nullptr, &flash);
    std::printf("ATLAG BENCH version=%s flash_bytes=%lu psram_bytes=%u reset=%s wdt_ms=%u wake=%s "
                "replay_at_boot=%s probe=disabled model=patch-v1 network=off\n",
                esp_app_get_description()->version,
                result == ESP_OK ? static_cast<unsigned long>(flash) : 0UL,
                static_cast<unsigned>(esp_psram_get_size()),
                reset_reason(), watchdog_ms,
                esp_sleep_get_wakeup_cause() == ESP_SLEEP_WAKEUP_TIMER ? "timer" : "other",
                restored ? "restored" : "fresh");
}

bool numeric(const char* token, std::optional<double>& value) {
    if (!std::strcmp(token, "-")) {
        value.reset();
        return true;
    }
    char* end;
    errno = 0;
    const auto parsed = std::strtod(token, &end);
    if (errno || *end || end == token || !std::isfinite(parsed)) return false;
    value = parsed;
    return true;
}

// Accept the same timestamped synthetic inputs as checks/replay_main.cpp.
bool sample(char** fields, size_t count) {
    if (count != 6 && count != 7) return false;
    Sample input{};
    char* end;
    errno = 0;
    const auto timestamp = std::strtoll(fields[1], &end, 10);
    if (errno || *end || timestamp < -1) return false;
    if (timestamp >= 0) {
        const bool micros = !std::strcmp(fields[0], "SAMPLE_US");
        input.epoch_s = micros ? timestamp / 1000000 : timestamp;
        if (micros) input.subsecond_us = timestamp % 1000000;
    }
    if (!numeric(fields[2], input.level_cm) || !numeric(fields[4], input.resting_v)) return false;
    if (!std::strcmp(fields[3], "CLEAR")) input.blockage = Blockage::clear;
    else if (!std::strcmp(fields[3], "PARTIAL")) input.blockage = Blockage::partial;
    else if (!std::strcmp(fields[3], "SEVERE")) input.blockage = Blockage::severe;
    else if (std::strcmp(fields[3], "-")) return false;
    if (!std::strcmp(fields[5], "1")) input.unassessable_image = true;
    else if (std::strcmp(fields[5], "0")) return false;
    std::optional<double> score = 1;
    if (count == 7 && !numeric(fields[6], score)) return false;
    if (score && (*score < 0 || *score > 1)) return false;
    if (input.blockage != Blockage::unavailable) input.confidence = score;

    const auto out = replay.observe(input);
    if (!out) return false;
    std::printf("ATLAG SYNTHETIC %s %s ", name(out->state), out->alert ? name(*out->alert) : "-");
    if (out->rate_cm15) std::printf("%.9g ", *out->rate_cm15);
    else std::printf("- ");
    std::printf("%u %s %s\n", out->next_min, out->degraded ? (*out->degraded ? "yes" : "no") : "-",
                out->delivery == Delivery::send ? "send" :
                out->delivery == Delivery::buffer ? "buffer" : "unknown");
    return true;
}

bool dispatch(char* line) {
    char* fields[8];
    size_t count = 0;
    char* save = nullptr;
    for (char* word = strtok_r(line, " ", &save); word; word = strtok_r(nullptr, " ", &save)) {
        if (count == std::size(fields)) return false;
        fields[count++] = word;
    }
    if (!count) return false;
    const auto cmd = fields[0];
    if (count == 1 && !std::strcmp(cmd, "STATUS")) {
        status();
    } else if (count == 2 && (!std::strcmp(cmd, "INFER") || !std::strcmp(cmd, "MEASURE"))) {
        return practice_inference(fields[1], !std::strcmp(cmd, "MEASURE"));
    } else if (count == 1 && !std::strcmp(cmd, "CLOCK")) {
        clock_reply();
    } else if (count == 1 && !std::strcmp(cmd, "STAMP")) {
        camera_check(false, true);
    } else if ((count == 2 && !std::strcmp(cmd, "PROFILE")) ||
               (count == 3 && !std::strcmp(cmd, "ALIGN"))) {
        const bool vga = !std::strcmp(fields[1], "VGA");
        if (!vga && std::strcmp(fields[1], "QVGA")) return false;
        if (count == 3) return camera_alignment(vga, fields[2]);
        camera_profile(vga);
    } else if (count == 1 && !std::strcmp(cmd, "RESTART")) {
        std::fflush(stdout);
        esp_restart();
    } else if (count == 2 && !std::strcmp(cmd, "STALL") && !std::strcmp(fields[1], "WATCHDOG")) {
        // One-shot bench fault. Both idle tasks can run, but this task stops feeding.
        std::puts("ATLAG STALL WATCHDOG");
        std::fflush(stdout);
        vTaskDelay(pdMS_TO_TICKS(2 * watchdog_ms + 1000));
        std::puts("ATLAG WATCHDOG FAIL");
    } else if (count == 1 && (!std::strcmp(cmd, "CAMERA") || !std::strcmp(cmd, "FRAME"))) {
        camera_check(!std::strcmp(cmd, "FRAME"));
    } else if (count == 1 && !std::strcmp(cmd, "SLEEP")) {
        return sleep_for(5000000, 0, Mode::full);
    } else if (count == 2 && !std::strcmp(cmd, "SLEEP") && !std::strcmp(fields[1], "SYNC")) {
        // Leave time for USB clock checks before the host's next 900 s deadline.
        return sleep_for(880000000, 0, Mode::full);
    } else if (count == 2 && !std::strcmp(cmd, "AUTO")) {
        const bool full = !std::strcmp(fields[1], "FULL");
        if (!full && std::strcmp(fields[1], "QUICK")) return false;
        Settings cfg{fixture.reference_cm};
        cfg.bench_drift = true;
        replay = Monitor(cfg);
        const unsigned settle_s = full ? 60 : 5;
        std::printf("ATLAG AUTO settle_s=%u inputs=synthetic\n", settle_s);
        if (!sleep_for(settle_s * 1000000LL, 1, full ? Mode::auto_full : Mode::auto_quick)) {
            replay = Monitor(Settings{fixture.reference_cm});
            return false;
        }
    } else if (count == 2 && !std::strcmp(cmd, "CADENCE")) {
        Mode mode;
        if (!std::strcmp(fields[1], "QUICK")) mode = Mode::quick;
        else if (!std::strcmp(fields[1], "FULL")) mode = Mode::full;
        else if (!std::strcmp(fields[1], "ADAPTIVE")) mode = Mode::adaptive;
        else return false;
        replay = Monitor(Settings{fixture.reference_cm});
        return cadence(1, mode);
    } else if (count <= 2 && !std::strcmp(cmd, "RESET")) {
        Settings cfg{fixture.reference_cm};
        std::optional<double> warning;
        if (count == 2 && !std::strcmp(fields[1], "DRIFT")) {
            cfg.bench_drift = true;
        } else if (count == 2) {
            if (!numeric(fields[1], warning) || !warning || *warning <= 0) return false;
            cfg.warning_pct = *warning;
        }
        if (!cfg.valid()) return false;
        replay = Monitor(cfg);
        std::puts("ATLAG SYNTHETIC RESET");
    } else if (count == 2 && !std::strcmp(cmd, "FUSE")) {
        if (!std::strcmp(fields[1], "QUICK")) {
            reset_replay();
            return run_trial(Mode::fusion, 1, 0);
        }
        if (std::strcmp(fields[1], "RESET")) return false;
        reset_fusion();
        std::puts("ATLAG FUSION RESET");
    } else if ((count == 6 && !std::strcmp(cmd, "ECHO")) ||
               (count == 8 && !std::strcmp(cmd, "FUSE"))) {
        Echoes echoes{};
        for (size_t i = 0; i < echoes.size(); ++i) {
            if (!numeric(fields[count - echoes.size() + i], echoes[i])) return false;
        }
        if (count == 8) {
            std::optional<uint64_t> second;
            if (std::strcmp(fields[1], "-")) {
                if (std::strspn(fields[1], "0123456789") != std::strlen(fields[1])) return false;
                errno = 0;
                second = std::strtoull(fields[1], nullptr, 10);
                if (errno || *second > UINT64_MAX / 1000000) return false;
            }
            return fusion_sample(second, fields[2], echoes);
        }
        const auto level = reduce_echoes(echoes, fixture);
        if (level) std::printf("ATLAG ECHO SYNTHETIC %.9g %.9g %.9g\n",
                               level->distance_cm, level->level_cm, level->level_pct);
        else std::puts("ATLAG ECHO SYNTHETIC PROBE_INVALID");
    } else if (!std::strcmp(cmd, "SAMPLE") || !std::strcmp(cmd, "SAMPLE_US")) {
        return sample(fields, count);
    } else if (count == 2 && !std::strcmp(cmd, "RUN") && !std::strcmp(fields[1], "QUICK")) {
        reset_replay();
        return run_trial(Mode::journal, 1, 0);
    } else return journal_command(fields, count) || queue_command(fields, count);
    return true;
}
} // namespace

extern "C" void app_main() {
    const esp_task_wdt_config_t watchdog{
        .timeout_ms = watchdog_ms,
        .idle_core_mask = (1U << CONFIG_FREERTOS_NUMBER_OF_CORES) - 1,
        .trigger_panic = true,
    };
    ESP_ERROR_CHECK(esp_task_wdt_reconfigure(&watchdog));
    ESP_ERROR_CHECK(esp_task_wdt_add(nullptr));
    ESP_ERROR_CHECK(uart_driver_install(UART_NUM_0, 1024, 0, 0, nullptr, 0));
    if (esp_reset_reason() == ESP_RST_DEEPSLEEP && esp_sleep_get_wakeup_cause() == ESP_SLEEP_WAKEUP_TIMER &&
        pending && snapshot_crc() == checksum) {
        std::memcpy(&replay, snapshot.monitor, sizeof replay);
        restored = true;
    }
    pending = false;
    status();
    if (restored && snapshot.cycle && !resume_trial()) {
        std::puts("ATLAG TRIAL FAIL");
        std::fflush(stdout);
    }
    char line[160];
    size_t used = 0;
    bool invalid = false;
    for (;;) {
        ESP_ERROR_CHECK(esp_task_wdt_reset());
        char c;
        if (uart_read_bytes(UART_NUM_0, &c, 1, pdMS_TO_TICKS(250)) != 1) continue;
        if (c == '\r' || c == '\n') {
            if (!used && !invalid) continue;
            line[used] = '\0';
            if (invalid || !dispatch(line)) std::puts("ATLAG REJECT");
            std::fflush(stdout);
            used = 0;
            invalid = false;
        } else if (used + 1 >= sizeof(line) || c < ' ' || c > '~') {
            invalid = true; // Discard the entire command, including any valid suffix.
        } else line[used++] = c;
    }
}
