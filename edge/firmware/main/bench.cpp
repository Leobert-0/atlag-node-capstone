#include "monitor.hpp"
#include "echo.hpp"
#include "esp_app_desc.h"
#include "esp_attr.h"
#include "esp_crc.h"
#include "esp_flash.h"
#include "esp_psram.h"
#include "esp_sleep.h"
#include "esp_system.h"
#include "driver/uart.h"
#include <type_traits>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <cerrno>

void camera_check(bool preview);
bool queue_command(char** fields, size_t count);

namespace {
using namespace atlag;
constexpr Geometry fixture{80, 50, 25, 450};
Monitor replay(Settings{fixture.reference_cm});

// Same firmware, one controlled timer wake only. Never interpret RTC memory
// after an external reset, a new flash or a power cycle.
static_assert(std::is_trivially_copyable_v<Monitor>);
RTC_DATA_ATTR uint8_t snapshot[sizeof(Monitor)];
RTC_DATA_ATTR uint32_t checksum;
RTC_DATA_ATTR bool pending;
bool restored = false;

static void status() {
    uint32_t flash = 0;
    const auto result = esp_flash_get_physical_size(nullptr, &flash);
    std::printf("ATLAG BENCH version=%s flash_bytes=%lu psram_bytes=%u wake=%s "
                "replay_at_boot=%s probe=disabled model=none network=off\n",
                esp_app_get_description()->version,
                result == ESP_OK ? static_cast<unsigned long>(flash) : 0UL,
                static_cast<unsigned>(esp_psram_get_size()),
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
    if (timestamp >= 0) input.epoch_s = timestamp;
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
    char* fields[7];
    size_t count = 0;
    char* save = nullptr;
    for (char* word = strtok_r(line, " ", &save); word; word = strtok_r(nullptr, " ", &save)) {
        if (count == 7) return false;
        fields[count++] = word;
    }
    if (!count) return false;
    const auto cmd = fields[0];
    if (count == 1 && !std::strcmp(cmd, "STATUS")) {
        status();
    } else if (count == 1 && !std::strcmp(cmd, "RESTART")) {
        std::fflush(stdout);
        esp_restart();
    } else if (count == 1 && (!std::strcmp(cmd, "CAMERA") || !std::strcmp(cmd, "FRAME"))) {
        camera_check(!std::strcmp(cmd, "FRAME"));
    } else if (count == 1 && !std::strcmp(cmd, "SLEEP")) {
        if (esp_sleep_enable_timer_wakeup(5000000) != ESP_OK) return false;
        std::memcpy(snapshot, &replay, sizeof replay);
        checksum = esp_crc32_le(0, snapshot, sizeof snapshot);
        pending = true;
        std::puts("ATLAG SLEEP timer_s=5 replay=synthetic");
        std::fflush(stdout);
        uart_wait_tx_done(UART_NUM_0, pdMS_TO_TICKS(500));
        esp_deep_sleep_start();
    } else if (count <= 2 && !std::strcmp(cmd, "RESET")) {
        Settings cfg{fixture.reference_cm};
        std::optional<double> warning;
        if (count == 2) {
            if (!numeric(fields[1], warning) || !warning || *warning <= 0) return false;
            cfg.warning_pct = *warning;
        }
        if (!cfg.valid()) return false;
        replay = Monitor(cfg);
        std::puts("ATLAG SYNTHETIC RESET");
    } else if (count == 6 && !std::strcmp(cmd, "ECHO")) {
        Echoes echoes{};
        for (size_t i = 0; i < echoes.size(); ++i) {
            if (!numeric(fields[i + 1], echoes[i])) return false;
        }
        const auto level = reduce_echoes(echoes, fixture);
        if (level) std::printf("ATLAG ECHO SYNTHETIC %.9g %.9g %.9g\n",
                               level->distance_cm, level->level_cm, level->level_pct);
        else std::puts("ATLAG ECHO SYNTHETIC PROBE_INVALID");
    } else if (!std::strcmp(cmd, "SAMPLE")) {
        return sample(fields, count);
    } else return queue_command(fields, count);
    return true;
}
} // namespace

extern "C" void app_main() {
    ESP_ERROR_CHECK(uart_driver_install(UART_NUM_0, 1024, 0, 0, nullptr, 0));
    if (esp_sleep_get_wakeup_cause() == ESP_SLEEP_WAKEUP_TIMER && pending &&
        esp_crc32_le(0, snapshot, sizeof snapshot) == checksum) {
        std::memcpy(&replay, snapshot, sizeof replay);
        restored = true;
    }
    pending = false;
    status();
    char line[160];
    size_t used = 0;
    bool invalid = false;
    for (;;) {
        char c;
        if (uart_read_bytes(UART_NUM_0, &c, 1, portMAX_DELAY) != 1) continue;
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
