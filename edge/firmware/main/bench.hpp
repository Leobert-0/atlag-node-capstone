#pragma once

#include "monitor.hpp"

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
bool practice_inference(const char* source, bool measure);
void clock_reply();
bool autonomous_cycle(atlag::Monitor& replay, unsigned cycle, unsigned period_s,
                      int64_t& origin_us, int64_t& sleep_us);
