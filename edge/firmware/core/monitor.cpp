#include "monitor.hpp"

#include <algorithm>
#include <cmath>
#include <limits>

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
static constexpr std::uint64_t second_us = 1000000;
static constexpr auto window_us = 900 * second_us;
static constexpr auto drift_us = 6 * second_us;

const Monitor::Point* Monitor::baseline(std::uint64_t ts) const {
    const Point* match = nullptr;
    auto best = (cfg.bench_drift ? drift_us : 0) + 1;
    for (const auto& point : history) {
        if (!point.ts || *point.ts >= ts) continue;
        const auto age = ts - *point.ts;
        const auto error = age > window_us ? age - window_us : window_us - age;
        // Match by time before checking level validity. Never skip a probe fault
        // in favor of another reading or break a tie by ring-buffer order.
        if (error < best) {
            match = &point;
            best = error;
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
        } else if (*ts - *lower_since >= cfg.recovery_s * second_us) {
            held = state;
            lower_since.reset();
        }
    }
}

std::optional<Decision> Monitor::observe(const Sample& sample) {
    const auto fraction = sample.subsecond_us;
    if (fraction >= second_us || (fraction && !sample.epoch_s)) return std::nullopt;
    std::optional<std::uint64_t> ts;
    if (sample.epoch_s) {
        constexpr auto max = std::numeric_limits<std::uint64_t>::max();
        if (*sample.epoch_s > (max - fraction) / second_us) return std::nullopt;
        ts = *sample.epoch_s * second_us + fraction;
    }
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
    if (first && (*ts - *first->ts < 2 * window_us - drift_us ||
                  *ts - *first->ts > 2 * window_us + drift_us)) {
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

    const auto previous_held = held;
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
    if (delivery == Delivery::send) {
        // A deferred escalation takes the first permitted session even if
        // the latest measurement has already fallen back to Normal.
        if (degraded.value_or(false) && state == Condition::normal && pending == Pending::none) {
            delivery = Delivery::buffer;
            pending = Pending::normal;
        } else {
            pending = Pending::none;
        }
    } else if (held > previous_held) {
        pending = Pending::escalation;
    } else if (pending == Pending::normal) {
        pending = Pending::none;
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

