// Fixed SIM-01 trace only. Keep demonstration IDs isolated from real deployments.
#include "echo.hpp"
#include "monitor.hpp"
#include "mbedtls/sha256.h"
#include "nvs_flash.h"
#include <cstdio>
#include <cstring>
#include <iterator>

namespace {
using namespace atlag;
struct Input {
    const char *id, *ts;
    double lat, lon, volts, joules;
    uint64_t epoch;
    Echoes echoes;
    Blockage blockage;
    std::optional<double> score;
    bool fault;
};
#include "bench_inputs.hpp"

// One atomic NVS blob keeps the short bench batch and cursor consistent on reset.
// The same namespace must never be used as a field queue or credential store.
struct Batch {
    uint32_t first;
    char bodies[std::size(trace)][513];
};
constexpr char key[] = "demo_v1";
constexpr auto total = std::size(trace);
Batch batch{};

struct Number {
    char text[32] = "null";
    explicit Number(std::optional<double> value) {
        if (value) std::snprintf(text, sizeof text, "%.9g", *value);
    }
};

bool populate() {
    batch = {};
    Monitor monitor(Settings{geometry.reference_cm});
    for (size_t i = 0; i < total; ++i) {
        const auto& in = trace[i];
        auto level = reduce_echoes(in.echoes, geometry);
        Sample sample{in.epoch, {}, in.blockage, in.score, in.volts, in.fault};
        if (level) sample.level_cm = level->level_cm;
        auto out = monitor.observe(sample);
        if (!out || !out->degraded || out->delivery != Delivery::send) return false;
        const char* blockage = "null";
        switch (out->usable_blockage) {
        case Blockage::clear: blockage = "\"CLEAR\""; break;
        case Blockage::partial: blockage = "\"PARTIAL\""; break;
        case Blockage::severe: blockage = "\"SEVERE\""; break;
        case Blockage::unavailable: break;
        }
        const char* quality = in.fault ? "\"CAM_FAULT\"" : "";
        const char* water = !level ? "\"PROBE_INVALID\"" : !out->rate_cm15 ? "\"NO_HISTORY\"" : "";
        auto& body = batch.bodies[i];
        const int bytes = std::snprintf(body, sizeof body,
            R"({"v":1,"node_id":"SIM-01","dep":"DEMO-A","id":"%s","ts":"%s","lat":%.9g,"lon":%.9g,)"
            R"("blockage":%s,"conf":%s,"level_cm":%s,"level_pct":%s,"rate_cm15":%s,)"
            R"("state":"%s","alert":%s%s%s,"q":[%s%s%s],"batt_v":%.9g,"e_cycle_j":%.9g,)"
            R"("comm":"OK","next_min":%u,"degraded":%s,"charging":null})",
            in.id, in.ts, in.lat, in.lon, blockage, Number(in.score).text, Number(sample.level_cm).text,
            level ? Number(level->level_pct).text : "null", Number(out->rate_cm15).text,
            name(out->state), out->alert ? "\"" : "", out->alert ? name(*out->alert) : "null",
            out->alert ? "\"" : "", quality, *quality && *water ? "," : "", water,
            in.volts, in.joules, out->next_min, *out->degraded ? "true" : "false");
        if (bytes <= 0 || size_t(bytes) >= sizeof body) return false;
    }
    return true;
}

bool matches(char** fields, const char* body) {
    if (std::strcmp(fields[1], "SIM-01") || std::strcmp(fields[2], "DEMO-A") ||
        std::strcmp(fields[3], trace[batch.first].id) || std::strcmp(fields[4], "telemetry")) return false;
    unsigned char digest[32];
    if (mbedtls_sha256(reinterpret_cast<const unsigned char*>(body), std::strlen(body), digest, 0)) return false;
    char hex[65];
    for (size_t i = 0; i < sizeof digest; ++i) std::snprintf(hex + 2*i, 3, "%02x", digest[i]);
    return !std::strcmp(fields[5], hex);
}
} // namespace

bool queue_command(char** fields, size_t count) {
    const bool generate = count == 1 && !std::strcmp(fields[0], "DEMO");
    const bool read = (count == 1 || count == 2) && !std::strcmp(fields[0], "PEEK");
    // Read a pending suffix without moving its cursor. Only ACK advances it.
    size_t offset = 0;
    if (read && count == 2) {
        if (fields[1][1] || fields[1][0] < '0' || fields[1][0] > '9') return false;
        offset = fields[1][0] - '0';
    }
    const bool ack = count == 6 && !std::strcmp(fields[0], "ACK");
    if (!generate && !read && !ack) return false;
    static const auto init = nvs_flash_init();
    nvs_handle_t handle;
    if (init != ESP_OK || nvs_open("bench", NVS_READWRITE, &handle) != ESP_OK) return false;
    size_t length = sizeof batch;
    auto result = nvs_get_blob(handle, key, &batch, &length);
    const bool empty = result == ESP_ERR_NVS_NOT_FOUND;
    if (empty) {
        batch.first = total;
        result = ESP_OK;
    } else if (length != sizeof batch || batch.first >= total ||
               batch.bodies[batch.first][512] != '\0') result = ESP_FAIL;

    if (result == ESP_OK && generate && empty) {
        result = populate() ? nvs_set_blob(handle, key, &batch, sizeof batch) : ESP_FAIL;
    } else if (result == ESP_OK && ack) {
        if (empty || !matches(fields, batch.bodies[batch.first])) result = ESP_FAIL;
        else {
            std::memset(batch.bodies[batch.first], 0, sizeof batch.bodies[0]);
            result = ++batch.first == total ? nvs_erase_key(handle, key)
                                            : nvs_set_blob(handle, key, &batch, sizeof batch);
        }
    }
    if (result == ESP_OK && !read) result = nvs_commit(handle);
    nvs_close(handle);
    if (result != ESP_OK) return false;
    if (read && count == 2 && offset >= total - batch.first) return false;
    if (read && !empty) {
        const auto& body = batch.bodies[batch.first + offset];
        if (!body[0] || body[512]) return false;
        std::printf("ATLAG RECORD %s\n", body);
    }
    else std::printf("ATLAG QUEUE %u\n", unsigned(total - batch.first));
    return true;
}
