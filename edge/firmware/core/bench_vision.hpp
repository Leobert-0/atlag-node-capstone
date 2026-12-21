#pragma once

#include <algorithm>
#include <cstdint>

namespace atlag::bench {
// Only the two centered bench crops. Deployment geometry and model metadata are open.
struct Crop {
    static constexpr int size = 96;
    static constexpr int row = size * 3;
    static constexpr int tensor_bytes = row * size;
    const int factor;
    const int width, height, side;

    explicit Crop(bool vga) : factor(vga ? 4 : 2), width(160 * factor),
                              height(120 * factor), side(size * factor) {}

    int rgb_bytes() const { return width * height * 3; }
    int scratch_bytes() const { return side * row; }

    void prepare(const uint8_t* rgb, uint8_t* scratch, int8_t* tensor,
                 const int8_t* quantize = nullptr) const {
        const int left = (width - side) / 2, top = (height - side) / 2;
        for (int y = 0; y < side; ++y) {
            const auto* src = rgb + ((top + y) * width + left) * 3;
            for (int x = 0; x < size; ++x) {
                const Filter filter(x, factor, side);
                for (int c = 0; c < 3; ++c)
                    scratch[y * row + x * 3 + c] = filter.sample(src + c, 3);
            }
        }
        for (int y = 0; y < size; ++y) {
            const Filter filter(y, factor, side);
            for (int i = 0; i < row; ++i) {
                const int value = filter.sample(scratch + i, row);
                // Exact round((value / 127.5 - 1) * 128) for bytes, saturated to INT8.
                // PROFILE and ALIGN keep their provisional quantizer.
                // INFER uses the lookup exported for the practice model.
                tensor[y * row + i] = quantize ? quantize[value] :
                    std::min(127, value - 128 + (value >= 128));
            }
        }
    }

private:
    // Separable antialiased bilinear downsampling. Clip and renormalize each
    // triangle at the crop boundary. Match Pillow's 22-bit weights and byte
    // rounding between passes, including the first and last rows/columns.
    struct Filter {
        static constexpr int unit = 1 << 22;
        int first, count, weights[8];

        Filter(int output, int factor, int side) {
            const int start = output * factor - factor / 2;
            first = std::max(0, start);
            count = std::min(side, start + 2 * factor) - first;
            int total = 0;
            for (int i = 0; i < count; ++i) {
                const int tap = first + i - start;
                weights[i] = 1 + 2 * std::min(tap, 2 * factor - 1 - tap);
                total += weights[i];
            }
            for (int i = 0; i < count; ++i)
                weights[i] = (weights[i] * unit + total / 2) / total;
        }

        uint8_t sample(const uint8_t* src, int stride) const {
            int sum = unit / 2;
            for (int i = 0; i < count; ++i)
                sum += weights[i] * src[(first + i) * stride];
            return sum / unit;
        }
    };
};
} // namespace atlag::bench
