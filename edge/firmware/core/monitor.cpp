#include "monitor.hpp"

#include <algorithm>
#include <cmath>

namespace atlag {

bool Settings::valid() const {
    return std::isfinite(reference_cm) && reference_cm > 0 &&
           confidence_cutoff >= 0 && confidence_cutoff <= 1 &&
           std::isfinite(warning_pct) && std::isfinite(critical_pct) && warning_pct < critical_pct &&
           std::isfinite(warning_rise_cm) && std::isfinite(critical_rise_cm) &&
           warning_rise_cm > 0 && warning_rise_cm <= critical_rise_cm &&
           std::isfinite(buffer_v) && std::isfinite(degraded_v) && buffer_v > 0 && buffer_v < degraded_v &&
           recovery_s && normal_min && maintenance_min && warning_min && critical_min &&
           unknown_min && curtailed_min;
}

// Six seconds is a provisional bench bound derived from the first USB wake trial.
static constexpr unsigned drift_s = 6;

const Monitor::Point* Monitor::baseline(std::uint64_t ts) const {
    const Point* match = nullptr;
    unsigned best = (cfg.bench_drift ? drift_s : 0) + 1;
    for (const auto& point : history) {
        if (!point.ts || *point.ts >= ts) continue;
        const auto age = ts - *point.ts;
        const auto error = age > 900 ? age - 900 : 900 - age;
        // Match by time before checking level validity. Never skip a probe fault
        // in favor of another reading or break a tie by ring-buffer order.
        if (error < best) {
            match = &point;
            best = static_cast<unsigned>(error);
        } else if (error == best) {
            match = nullptr;
        }
    }
    return match;
}

void Monitor::update_alert(Condition state, std::optional<std::uint64_t> ts) {
    if (state == Condition::undetermined) return;
    if (state >= held) {
        held = state;
        lower_since.reset();
    } else if (ts) {
        if (!lower_since || lower_target != state) {
            lower_since = ts;
            lower_target = state;
        } else if (*ts - *lower_since >= cfg.recovery_s) {
            held = state;
            lower_since.reset();
        }
    }
}

std::optional<Decision> Monitor::observe(const Sample& sample) {
    const auto ts = sample.epoch_s;
    const auto level = sample.level_cm;
    const auto volts = sample.resting_v;
    if (!cfg.valid() || (ts && latest_ts && *ts <= *latest_ts) ||
        (level && !std::isfinite(*level)) ||
        (volts && (!std::isfinite(*volts) || *volts < 0))) {
        return std::nullopt;
    }
    const bool usable_image = !sample.unassessable_image && sample.confidence &&
                              *sample.confidence >= cfg.confidence_cutoff && *sample.confidence <= 1;
    const auto blockage = usable_image ? sample.blockage : Blockage::unavailable;
    const auto previous = ts ? baseline(*ts) : nullptr;
    const Point* first = previous ? baseline(*previous->ts) : nullptr;
    // Both windows share their middle observation. Bound the total drift too.
    if (first && (*ts - *first->ts < 1800 - drift_s || *ts - *first->ts > 1800 + drift_s)) {
        first = nullptr;
    }
    std::optional<double> rate;
    if (previous && previous->level && level) rate = *level - *previous->level;
    const auto elevated = [&](double cm) { return 100 * cm / cfg.reference_cm >= cfg.warning_pct; };
    const auto severe_elevated = [&](const Point* point) {
        return point && point->level && point->blockage == Blockage::severe && elevated(*point->level);
    };
    Condition state = Condition::undetermined;
    if (level && 100 * *level / cfg.reference_cm >= cfg.critical_pct) {
        state = Condition::critical;
    } else if (rate && *rate >= cfg.critical_rise_cm && elevated(*level) &&
               blockage == Blockage::severe && severe_elevated(previous) &&
               severe_elevated(first) && *previous->level - *first->level >= cfg.critical_rise_cm) {
        state = Condition::critical;
    } else if ((level && elevated(*level)) || (rate && *rate >= cfg.warning_rise_cm)) {
        state = Condition::warning;
    } else if (rate && blockage != Blockage::unavailable) {
        state = blockage == Blockage::clear ? Condition::normal : Condition::maintenance;
    }

    update_alert(state, ts);
    unsigned interval = cfg.unknown_min;
    const auto cadence = state == Condition::undetermined && held != Condition::normal ? held : state;
    switch (cadence) {
    case Condition::critical: interval = cfg.critical_min; break;
    case Condition::warning: interval = cfg.warning_min; break;
    case Condition::maintenance:
        interval = sample.unassessable_image ? cfg.normal_min : cfg.maintenance_min;
        break;
    case Condition::normal: interval = cfg.normal_min; break;
    case Condition::undetermined: break;
    }
    std::optional<bool> degraded;
    Delivery delivery = Delivery::power_unknown;
    if (volts) {
        degraded = *volts < cfg.degraded_v;
        if (*degraded) interval = std::max(interval, cfg.curtailed_min);
        delivery = *volts < cfg.buffer_v ? Delivery::buffer : Delivery::send;
    }
    if (delivery == Delivery::send && degraded.value_or(false) && state == Condition::normal) {
        delivery = normal_waiting ? Delivery::send : Delivery::buffer;
        normal_waiting = !normal_waiting;
    } else {
        normal_waiting = false;
    }
    if (ts) {
        history[cursor] = Point{ts, level, blockage};
        cursor = (cursor + 1) % history.size();
        latest_ts = ts;
    }
    const auto alert = held == Condition::normal ? std::nullopt : std::optional<Condition>{held};
    return Decision{state, blockage, alert, rate, interval, degraded, delivery};
}

} // namespace atlag

