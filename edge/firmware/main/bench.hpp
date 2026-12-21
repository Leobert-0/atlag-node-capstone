#pragma once

#include "monitor.hpp"
#include "echo.hpp"

inline constexpr atlag::Geometry bench_geometry{80, 50, 25, 450};

// Never populate this buffer from a scene preview.
struct Pattern {
    uint8_t jpeg[8192];
    size_t bytes;
    bool init_failed;
};
int64_t capture_pattern(Pattern& pattern, bool inject_init_failure);
bool journal_command(char** fields, size_t count);
bool journal_cycle(atlag::Monitor& monitor, unsigned cycle, int64_t& synthetic_us, int64_t& sleep_us);

// STAMP returns the selected frame's boot-relative driver timestamp, or zero.
int64_t camera_check(bool preview, bool stamp = false);
void camera_profile(bool vga);
bool camera_alignment(bool vga, const char* source);
// Optional profiling hook for the selected color-bar frame only. The driver
// retains ownership and always gets the frame back, even on an invoke error.
struct BarsProbe {
    bool (*while_held)(void*) = nullptr;
    void* context = nullptr;
    int64_t release_us = 0;
};
int64_t camera_bars_input(uint8_t* rgb, uint8_t* scratch, int8_t* tensor,
                          const int8_t* quantize, BarsProbe* probe);
// A valid source can still fail. Preserve a missing image independently of level.
struct PracticePrediction {
    atlag::Blockage top = atlag::Blockage::unavailable;
    unsigned score256 = 0, crc = 0;
    int64_t frame_us = 0, invoke_us = 0;
    const char* error = nullptr;
    std::array<int8_t, 3> scores{};
};
inline const char* practice_label(atlag::Blockage blockage) {
    constexpr const char* labels[] = {"-", "CLEAR", "PARTIAL", "SEVERE"};
    return labels[int(blockage)];
}
bool practice_inference(const char* source, bool measure);
bool practice_predict(const char* source, PracticePrediction& prediction);
const char* dark_fixture_quality();
void reset_fusion();
bool fusion_sample(std::optional<uint64_t> second, const char* source, const atlag::Echoes& echoes);
bool fusion_cycle(atlag::Monitor& monitor, unsigned cycle, int64_t& synthetic_us, int64_t& sleep_us);
void clock_reply();
bool autonomous_cycle(atlag::Monitor& replay, unsigned cycle, unsigned period_s,
                      int64_t& origin_us, int64_t& sleep_us);
