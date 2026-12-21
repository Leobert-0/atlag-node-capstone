// Local synthetic observations only. Never send these as v1 field telemetry.
#include "bench.hpp"
#include "driver/uart.h"
#include "esp_timer.h"
#include "mbedtls/sha256.h"
#include "nvs_flash.h"
#include <cstdio>
#include <cstring>
#include <iterator>

namespace {
using namespace atlag;
constexpr unsigned limit = 2147483647;
struct Record {
    unsigned id;
    char body[256];
};
struct Journal {
    unsigned version = 0, warning = 50, sequence = 0, count = 0;
    Record rows[8]{};
    Record photo{}; // Original metadata survives removal of the parent row.
};
Journal logbook;
Pattern pattern;
Monitor manual(Settings{50});
unsigned applied = 0;

bool decimal(const char* token, unsigned& value) {
    if (!*token || (*token == '0' && token[1])) return false;
    value = 0;
    for (; *token; ++token) {
        const unsigned digit = *token - '0';
        if (digit > 9 || value > (limit - digit) / 10) return false;
        value = value * 10 + digit;
    }
    return true;
}

// Single UART task. Reload before every operation, including after a failed write.
// Publish the JPEG before its reference. An interrupted append can leave an
// unreferenced pattern, never an overwritten pending photo.
struct Store {
    nvs_handle_t handle{};
    ~Store() { if (handle) nvs_close(handle); }

    bool open() {
        static const auto init = nvs_flash_init();
        if (init != ESP_OK || nvs_open("trial", NVS_READWRITE, &handle) != ESP_OK) return false;
        size_t length = sizeof logbook;
        auto result = nvs_get_blob(handle, "journal1", &logbook, &length);
        if (result == ESP_ERR_NVS_NOT_FOUND) {
            logbook = {};
            return true;
        }
        if (result != ESP_OK || length != sizeof logbook || logbook.count > std::size(logbook.rows) ||
            !logbook.warning || logbook.warning >= 80 || logbook.version > limit ||
            logbook.sequence > limit || logbook.photo.body[255]) return false;
        for (unsigned i = 0; i < logbook.count; ++i) {
            if (!logbook.rows[i].id || logbook.rows[i].body[255]) return false;
        }
        return true;
    }

    bool save() {
        return nvs_set_blob(handle, "journal1", &logbook, sizeof logbook) == ESP_OK &&
               nvs_commit(handle) == ESP_OK;
    }

    bool load_photo() {
        pattern.bytes = sizeof pattern.jpeg;
        return logbook.photo.id &&
               nvs_get_blob(handle, "bars", pattern.jpeg, &pattern.bytes) == ESP_OK && pattern.bytes;
    }
};

void status() {
    std::printf("ATLAG JOURNAL version=%u warning_pct=%u records=%u photo=%u sequence=%u\n",
                logbook.version, logbook.warning, logbook.count, logbook.photo.id, logbook.sequence);
}

bool apply(Store& store, const char* revision, const char* percent) {
    unsigned version, warning;
    if (!decimal(revision, version) || !decimal(percent, warning) || !warning || warning >= 80 ||
        version < logbook.version) return false;
    if (version == logbook.version) return warning == logbook.warning;
    logbook.version = version;
    logbook.warning = warning;
    return store.save();
}

bool append(Store& store, Monitor& monitor, unsigned second, unsigned cm, const char* source,
            unsigned target_s, int64_t* next_us = nullptr) {
    if (logbook.count == std::size(logbook.rows) || logbook.sequence == limit) return false;
    const bool simulated = !std::strcmp(source, "CLEAR");
    const bool inject = !std::strcmp(source, "INIT_FAIL");
    if (!simulated && !inject && std::strcmp(source, "PATTERN")) return false;
    const auto frame = simulated ? 0 : capture_pattern(pattern, inject);
    const bool valid = simulated || frame > 0;
    const char* camera = simulated ? "SIM" : frame ? "PATTERN" : inject ? "INIT_INJECTED" :
                         pattern.init_failed ? "INIT_FAILED" : "CAPTURE_FAILED";

    // Advance history and hysteresis only after NVS has accepted this sample.
    static Monitor next(Settings{50}); // Single task, avoid stacking a second history during capture.
    next = monitor;
    const auto out = next.observe({second, double(cm), valid ? Blockage::clear : Blockage::unavailable,
                                   valid ? std::optional<double>(0.91) : std::nullopt, 3.92, !valid});
    if (!out) return false;
    const auto held = monitor.held_condition();
    const char* event = "-";
    bool attach = false;
    if (frame && out->alert && *out->alert > held) {
        if (logbook.photo.id) event = "FULL";
        else if (!pattern.bytes) event = "OVERSIZE";
        else if (nvs_set_blob(store.handle, "bars", pattern.jpeg, pattern.bytes) != ESP_OK ||
                 nvs_commit(store.handle) != ESP_OK) event = "WRITE_FAILED";
        else {
            attach = true;
            event = held == Condition::normal ? "NEW_ALERT" : "ESCALATION";
        }
    }
    auto& row = logbook.rows[logbook.count++];
    row.id = ++logbook.sequence;
    char delta[24] = "-";
    if (out->rate_cm15) std::snprintf(delta, sizeof delta, "%.9g", *out->rate_cm15);
    const int length = std::snprintf(row.body, sizeof row.body,
        "SIM id=%u sec=%u cm=%u version=%u warning_pct=%u camera=%s frame_us=%lld class=%s "
        "fault=%s state=%s alert=%s delta=%s next_min=%u target_s=%u photo=%s",
        row.id, second, cm, logbook.version, logbook.warning, camera, frame, valid ? "CLEAR" : "-",
        valid ? "-" : "CAM_FAULT", name(out->state), out->alert ? name(*out->alert) : "-",
        delta, out->next_min, target_s, event);
    if (length < 1 || size_t(length) >= sizeof row.body) return false;
    if (attach) logbook.photo = row;
    if (!store.save()) return false;
    monitor = next;
    if (next_us) *next_us = (second + out->next_min * 60) * 1000000LL;
    std::printf("ATLAG %s\n", row.body);
    return true;
}

bool matches(const uint8_t* data, size_t bytes, const char* expected) {
    unsigned char digest[32];
    if (mbedtls_sha256(data, bytes, digest, 0)) return false;
    char hex[65];
    for (size_t i = 0; i < sizeof digest; ++i) std::snprintf(hex + 2*i, 3, "%02x", digest[i]);
    return !std::strcmp(hex, expected);
}

bool confirm(Store& store, const char* part, const char* token, const char* digest) {
    unsigned id;
    if (!decimal(token, id) || !id) return false;
    if (!std::strcmp(part, "telemetry")) {
        auto& rows = logbook.rows;
        if (!logbook.count || rows[0].id != id ||
            !matches(reinterpret_cast<const uint8_t*>(rows[0].body), std::strlen(rows[0].body), digest))
            return false;
        --logbook.count;
        std::memmove(rows, rows + 1, logbook.count * sizeof(Record));
        rows[logbook.count] = {};
        return store.save();
    }
    if (std::strcmp(part, "evidence") || logbook.photo.id != id ||
        (logbook.count && logbook.rows[0].id <= id) || !store.load_photo() ||
        !matches(pattern.jpeg, pattern.bytes, digest)) return false;
    logbook.photo = {};
    if (!store.save()) return false;
    return nvs_erase_key(store.handle, "bars") == ESP_OK && nvs_commit(store.handle) == ESP_OK;
}
} // namespace

bool journal_command(char** fields, size_t count) {
    const auto cmd = fields[0];
    const bool read = count == 1 && !std::strcmp(cmd, "JOURNAL");
    const bool edit = count == 3 && !std::strcmp(cmd, "APPLY");
    const bool sample = count == 4 && !std::strcmp(cmd, "LOG");
    const bool get = count == 2 && !std::strcmp(cmd, "ROW");
    const bool photo = count == 1 && !std::strcmp(cmd, "PHOTO");
    const bool ack = count == 4 && !std::strcmp(cmd, "CONFIRM");
    if (!read && !edit && !sample && !get && !photo && !ack) return false;
    Store store;
    if (!store.open()) return false;
    if (edit && !apply(store, fields[1], fields[2])) return false;
    if (ack && !confirm(store, fields[1], fields[2], fields[3])) return false;
    if (sample) {
        unsigned second, cm;
        if (!decimal(fields[1], second) || !decimal(fields[2], cm) || cm > 100) return false;
        if (applied != logbook.version) {
            if (!manual.set_thresholds(logbook.warning, 80, 1, 2)) return false;
            applied = logbook.version;
        }
        return append(store, manual, second, cm, fields[3], 0);
    }
    if (get) {
        unsigned index;
        if (!decimal(fields[1], index) || index >= logbook.count) return false;
        std::printf("ATLAG %s\n", logbook.rows[index].body);
    } else if (photo) {
        if (!store.load_photo()) return false;
        std::printf("ATLAG PHOTO %u %s\n", unsigned(pattern.bytes), logbook.photo.body);
        std::fflush(stdout);
        uart_write_bytes(UART_NUM_0, pattern.jpeg, pattern.bytes);
    } else status();
    return true;
}

bool journal_cycle(atlag::Monitor& monitor, unsigned cycle, int64_t& synthetic_us, int64_t& sleep_us) {
    const auto start = esp_timer_get_time();
    constexpr unsigned levels[] = {12, 30, 40, 12};
    constexpr unsigned last = std::size(levels);
    Store store;
    if (!cycle || cycle > last || !store.open() ||
        logbook.count + (last - cycle + 1) > std::size(logbook.rows)) return false;
    if (cycle == 1 && !monitor.set_thresholds(logbook.warning, 80, 1, 2)) return false;
    // Four accelerated cycles. Synthetic seconds follow the decision schedule,
    // while the independent timer uses eight real seconds start to start.
    const unsigned target = cycle == last ? 0 : 8;
    if (!append(store, monitor, synthetic_us / 1000000, levels[cycle-1], "PATTERN",
                target, &synthetic_us)) return false;
    if (target) {
        sleep_us = target * 1000000LL - (esp_timer_get_time() - start) - 640000;
        if (sleep_us <= 0) return false;
    }
    return true;
}
