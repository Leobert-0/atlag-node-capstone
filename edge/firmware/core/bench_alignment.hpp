#pragma once

#include "bench_vision.hpp"
#include <cstdlib>

namespace atlag::bench {
// Render full RGB frames in RAM, independent of the camera driver. Coordinates
// are QVGA pixels, doubled at VGA. A box filter softens both edges for BLUR.
struct Target {
    const char* name;
    int dx = 0, dy = 0, ink = 20, paper = 235, blur = 0;
    bool solid = false;

    void render(const Crop& crop, uint8_t* rgb) const {
        const int scale = crop.factor / 2;
        const int radius = blur * scale;
        const int taps = 2 * radius + 1;
        auto overlap = [=](int coord, int half) {
            return std::max(0, std::min(coord + radius + 1, half * scale) -
                               std::max(coord - radius, -half * scale));
        };
        for (int y = 0; y < crop.height; ++y) {
            const int v = y - (120 + dy) * scale;
            for (int x = 0; x < crop.width; ++x) {
                const int u = x - (160 + dx) * scale;
                int area = overlap(u, 48) * overlap(v, 48);
                if (!solid) area -= overlap(u, 24) * overlap(v, 24);
                const int value = paper - (paper - ink) * area / (taps * taps);
                std::fill_n(rgb + (y * crop.width + x) * 3, 3, value);
            }
        }
    }
};

// Provisional screen target only. A dark square with a centered, half-width
// white opening should occupy half the fixed crop. Never follow it by recropping.
struct Alignment {
    const char* result = "NO_TARGET";
    int low = 0, high = 0;
    int x = 0, y = 0, width = 0, height = 0;
    int edges = 0;
};

// Reuse the crop workspace for luma. The test quantizer maps black to -128
// and white to 127. The thresholds below apply only to that representation.
inline Alignment inspect_target(const int8_t* tensor, uint8_t* gray) {
    constexpr int n = Crop::size;
    static_assert(n == 96);
    uint16_t histogram[256]{};
    for (int i = 0; i < n * n; ++i) {
        const auto* p = tensor + i * 3;
        gray[i] = (77 * p[0] + 150 * p[1] + 29 * p[2] + 32768 + 128) / 256;
        ++histogram[gray[i]];
    }

    Alignment a;
    int tail = n * n / 20;
    while (tail >= histogram[a.low]) tail -= histogram[a.low++];
    a.high = 255;
    tail = n * n / 20;
    while (tail >= histogram[a.high]) tail -= histogram[a.high--];
    const int contrast = a.high - a.low;
    if (a.high < 40 || a.low > 215 || contrast < 60) {
        a.result = a.high < 40 ? "DARK" : a.low > 215 ? "BRIGHT" : "LOW_CONTRAST";
        return a;
    }

    const int cutoff = (a.low + a.high) / 2;
    int columns[n]{}, rows[n]{};
    for (int y = 0; y < n; ++y) {
        for (int x = 0; x < n; ++x) {
            const auto* p = gray + y * n + x;
            if (*p < cutoff) {
                ++columns[x];
                ++rows[y];
            }
            if (x && std::abs(*p - p[-1]) > contrast / 3) ++a.edges;
            if (y && std::abs(*p - p[-n]) > contrast / 3) ++a.edges;
        }
    }
    // Ignore isolated dark pixels. Report bounds in the 96 x 96 crop
    // so the operator can adjust distance even if the size is wrong.
    auto extent = [](const int* counts, int& origin) {
        int end = Crop::size;
        while (origin < end && counts[origin] < 8) ++origin;
        while (end > origin && counts[end - 1] < 8) --end;
        return end - origin;
    };
    a.width = extent(columns, a.x);
    a.height = extent(rows, a.y);
    if (a.width < 36 || a.width > 60 || a.height < 36 || a.height > 60 ||
        std::abs(a.width - a.height) > 6) return a;

    // Compare the full mask, including the opening and white surround.
    int errors = 0;
    for (int y = 0; y < n; ++y) {
        for (int x = 0; x < n; ++x) {
            const int dx = std::abs(2 * (x - a.x) + 1 - a.width);
            const int dy = std::abs(2 * (y - a.y) + 1 - a.height);
            const bool ring = dx < a.width && dy < a.height &&
                              (2 * dx >= a.width || 2 * dy >= a.height);
            errors += ring != (gray[y * n + x] < cutoff);
        }
    }
    if (errors * 100 > 15 * a.width * a.height) return a;
    // Require strong local transitions along at least a third of the
    // expected total inner and outer perimeter.
    if (a.edges < a.width + a.height) a.result = "BLUR";
    else if (std::abs(2 * a.x + a.width - n) > 10 ||
             std::abs(2 * a.y + a.height - n) > 10) a.result = "SHIFTED";
    else a.result = "ALIGNED";
    return a;
}
} // namespace atlag::bench
