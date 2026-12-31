#pragma once

#include <array>
#include <cstddef>
#include <cstdint>
#include <optional>

namespace atlag {

enum class Blockage { unavailable, clear, partial, severe };
enum class Condition { undetermined, normal, maintenance, warning, critical };
enum class Delivery { send, buffer, power_unknown };

inline const char* name(Condition state) {
    switch (state) {
    case Condition::undetermined: return "UNDETERMINED";
    case Condition::normal: return "NORMAL";
    case Condition::maintenance: return "MAINTENANCE_ALERT";
    case Condition::warning: return "WARNING";
    case Condition::critical: return "CRITICAL";
    }
    return "INVALID";
}

// Initial thresholds are provisional. Timing values are start-to-start minutes.
struct Settings {
    double reference_cm;
    double confidence_cutoff = 0.60;
    double warning_pct = 50, critical_pct = 80;
    double warning_rise_cm = 1, critical_rise_cm = 2;
    double degraded_v = 3.70, buffer_v = 3.60;
    unsigned recovery_s = 1800;
    unsigned normal_min = 15, maintenance_min = 5, warning_min = 5, critical_min = 2;
    unsigned unknown_min = 15, curtailed_min = 5;
    bool bench_drift = false; // Opt-in USB/host replay only. Keep field and wire fixtures exact.
    bool valid() const;
};

struct Sample {
    std::optional<std::uint64_t> epoch_s; // Empty if clock order is uncertain.
    std::optional<double> level_cm;
    Blockage blockage;
    std::optional<double> confidence;
    std::optional<double> resting_v;
    bool unassessable_image = false;
    unsigned subsecond_us = 0; // Fraction of epoch_s, never a separate time source.
};

struct Decision {
    Condition state;
    Blockage usable_blockage;
    std::optional<Condition> alert;
    std::optional<double> rate_cm15;
    unsigned next_min;
    std::optional<bool> degraded;
    Delivery delivery;
};

// One instance per deployment and calibration. Threshold-only changes keep
// the water history and held alert, but restart any candidate recovery.
class Monitor {
public:
    explicit Monitor(Settings settings) : cfg(settings) {}
    Condition held_condition() const { return held; }
    bool set_thresholds(double warning, double critical, double rise, double critical_rise) {
        Settings next = cfg;
        next.warning_pct = warning;
        next.critical_pct = critical;
        next.warning_rise_cm = rise;
        next.critical_rise_cm = critical_rise;
        if (!next.valid() || warning <= 0 || critical > 100) return false;
        cfg = next;
        lower_since.reset();
        return true;
    }
    // Reject invalid configuration/data and duplicate or backward trusted time
    // without advancing history, hysteresis or the low-power batch counter.
    std::optional<Decision> observe(const Sample& sample);

private:
    Settings cfg;
    // Internal timestamps and differences are in microseconds throughout.
    struct Point {
        std::optional<std::uint64_t> ts;
        std::optional<double> level;
        Blockage blockage = Blockage::unavailable;
    };
    // 32 observations cover both windows at the shortest supported 2-min cadence.
    std::array<Point, 32> history{};
    std::size_t cursor = 0;
    std::optional<std::uint64_t> latest_ts, lower_since;
    Condition held = Condition::normal, lower_target = Condition::normal;
    // Power scheduling only. Durable delivery and receipts belong to the outbox.
    enum class Pending : std::uint8_t { none, normal, escalation };
    Pending pending = Pending::none;

    const Point* baseline(std::uint64_t ts) const;
    void update_alert(Condition state, std::optional<std::uint64_t> ts);
};
} // namespace atlag

