#include "bench.hpp"
#include "esp_timer.h"
#include <cstdio>
#include <cstring>
#include <iterator>

namespace {
using namespace atlag;
constexpr Settings settings{bench_geometry.reference_cm};
Monitor manual(settings);

void number(const char* key, std::optional<double> value) {
    if (value) std::printf(" %s=%.9g", key, *value);
    else std::printf(" %s=-", key);
}

// No class, score or computed level crosses USB as an input. Failures of a
// recognized vision path still allow a water-only decision.
unsigned fuse(Monitor& monitor, std::optional<uint64_t> second, const char* source,
              const Echoes& echoes, unsigned cycle) {
    PracticePrediction prediction;
    const char* rejection = nullptr;
    if (!std::strcmp(source, "DARK")) rejection = dark_fixture_quality();
    else if (!std::strcmp(source, "FAULT")) rejection = "CAMERA_FAULT";
    else if (!practice_predict(source, prediction)) return 0;
    else rejection = prediction.error;

    const auto level = reduce_echoes(echoes, bench_geometry);
    Sample sample{};
    sample.epoch_s = second;
    if (level) sample.level_cm = level->level_cm;
    sample.unassessable_image = rejection != nullptr;
    if (!rejection) {
        sample.blockage = prediction.top;
        sample.confidence = prediction.score256 / 256.0;
    }
    // Leave resting voltage unknown on USB power.
    const auto decision = monitor.observe(sample);
    if (!decision) return 0;
    const auto& out = *decision;
    const char* quality = rejection ? rejection :
                          out.usable_blockage == Blockage::unavailable ? "LOW_CONF" : "OK";
    std::printf("ATLAG FUSION inputs=synthetic cycle=%u t_s=", cycle);
    if (second) std::printf("%llu", static_cast<unsigned long long>(*second));
    else std::putchar('-');
    std::printf(" source=%s quality=%s class=%s frame_us=%lld invoke_us=%lld",
                source, quality, practice_label(out.usable_blockage), prediction.frame_us, prediction.invoke_us);
    if (rejection) std::printf(" input=- output=- score256=-");
    else std::printf(" input=%08x output=%d,%d,%d score256=%u", prediction.crc,
                     prediction.scores[0], prediction.scores[1], prediction.scores[2], prediction.score256);
    std::printf(" probe=%s", level ? "OK" : "INVALID");
    number("level_cm", sample.level_cm);
    number("level_pct", level ? std::optional<double>{level->level_pct} : std::nullopt);
    number("delta_cm15", out.rate_cm15);
    std::printf(" state=%s alert=%s next_min=%u\n",
                name(out.state), out.alert ? name(*out.alert) : "-", out.next_min);
    return out.next_min;
}
} // namespace

void reset_fusion() {
    manual = Monitor(settings);
}

bool fusion_sample(std::optional<uint64_t> second, const char* source, const Echoes& echoes) {
    return fuse(manual, second, source, echoes, 0) != 0;
}

// One real second per scheduled minute. The RTC snapshot preserves the exact
// synthetic timestamp and rule history, never a class or an expected decision.
bool fusion_cycle(Monitor& monitor, unsigned cycle, int64_t& synthetic_us, int64_t& sleep_us) {
    constexpr struct { const char* source; double distance_cm; } steps[] = {
        {"RED", 68}, {"RED", 68}, {"GREEN", 68}, {"BARS", 55}, {"BARS", 40}, {"DARK", 68}
    };
    if (!cycle || cycle > std::size(steps)) return false;
    const auto start = esp_timer_get_time();
    std::printf("ATLAG FUSION_START cycle=%u\n", cycle);
    std::fflush(stdout);
    const auto [source, cm] = steps[cycle - 1];
    const unsigned minutes = fuse(monitor, synthetic_us / 1000000, source,
                                  {cm, cm - 0.2, cm + 0.2, std::nullopt, 20}, cycle);
    if (!minutes) return false;
    if (cycle < std::size(steps)) {
        constexpr int64_t restart_us = 640000; // Same provisional allowance as CADENCE.
        sleep_us = minutes * 1000000LL - (esp_timer_get_time() - start) - restart_us;
        if (sleep_us <= 0) return false;
        synthetic_us += minutes * 60000000LL;
    }
    return true;
}
