#pragma once

#include <algorithm>
#include <array>
#include <cmath>
#include <optional>

namespace atlag {
struct Geometry {
    double mount_cm, reference_cm, min_echo_cm, max_echo_cm;
};
struct Level {
    double distance_cm, level_cm, level_pct;
};
using Echoes = std::array<std::optional<double>, 5>;

inline std::optional<Level> reduce_echoes(const Echoes& echoes, Geometry geometry) {
    const auto [mount, reference, low, high] = geometry;
    if (!std::isfinite(mount) || !std::isfinite(reference) || !std::isfinite(low) ||
        !std::isfinite(high) || reference <= 0 || low <= 0 || low >= high) return std::nullopt;
    std::array<double, 5> valid{};
    size_t n = 0;
    for (auto cm : echoes) {
        if (cm && *cm >= low && *cm <= high) valid[n++] = *cm;
    }
    if (n < 3) return std::nullopt;
    std::sort(valid.begin(), valid.begin() + n);
    const double distance = (valid[(n - 1) / 2] + valid[n / 2]) / 2;
    const double level = mount - distance;
    return Level{distance, level, 100 * level / reference};
}
} // namespace atlag
