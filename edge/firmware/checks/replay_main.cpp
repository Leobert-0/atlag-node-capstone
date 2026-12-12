// Host test adapter. Each process represents one deployment/config revision.
#include "../core/monitor.hpp"
#include <cstdio>
#include <cstring>
#include <cstdlib>

using namespace atlag;

static const char* name(Condition value) {
    switch (value) {
    case Condition::undetermined: return "UNDETERMINED";
    case Condition::normal: return "NORMAL";
    case Condition::maintenance: return "MAINTENANCE_ALERT";
    case Condition::warning: return "WARNING";
    case Condition::critical: return "CRITICAL";
    }
    return "INVALID";
}

int main(int argc, char** argv) {
    Settings config{50};
    if (argc == 2 || argc == 6) config.warning_pct = std::atof(argv[1]);
    if (argc == 6) {
        config.critical_pct = std::atof(argv[2]);
        config.warning_rise_cm = std::atof(argv[3]);
        config.critical_rise_cm = std::atof(argv[4]);
        config.reference_cm = std::atof(argv[5]);
    } else if (argc != 1 && argc != 2) return 2;
    if (!config.valid()) return 2;
    Monitor monitor(config);
    char level[32], volts[32], blockage[16];
    char line[256];
    long long ts;
    int dark;
    while (std::fgets(line, sizeof(line), stdin)) {
        double confidence = 1;
        if (std::sscanf(line, "%lld %31s %15s %31s %d %lf", &ts, level, blockage, volts, &dark, &confidence) < 5) return 2;
        Sample s{};
        if (ts >= 0) s.epoch_s = static_cast<std::uint64_t>(ts);
        if (std::strcmp(level, "-")) s.level_cm = std::atof(level);
        if (std::strcmp(volts, "-")) s.resting_v = std::atof(volts);
        if (!std::strcmp(blockage, "CLEAR")) s.blockage = Blockage::clear;
        else if (!std::strcmp(blockage, "PARTIAL")) s.blockage = Blockage::partial;
        else if (!std::strcmp(blockage, "SEVERE")) s.blockage = Blockage::severe;
        else s.blockage = Blockage::unavailable;
        if (s.blockage != Blockage::unavailable) s.confidence = confidence;
        s.unassessable_image = dark != 0;
        const auto out = monitor.observe(s);
        if (!out) {
            std::puts("REJECT");
            continue;
        }
        std::printf("%s %s ", name(out->state), out->alert ? name(*out->alert) : "-");
        if (out->rate_cm15) std::printf("%.9g ", *out->rate_cm15);
        else std::printf("- ");
        const char* delivery = out->delivery == Delivery::send ? "send" :
                               out->delivery == Delivery::buffer ? "buffer" : "unknown";
        std::printf("%u %s %s\n", out->next_min,
                    out->degraded ? (*out->degraded ? "yes" : "no") : "-", delivery);
    }
    return 0;
}

