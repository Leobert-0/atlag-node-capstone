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
int64_t camera_bars_input(uint8_t* rgb, uint8_t* scratch, int8_t* tensor, const int8_t* quantize);
bool practice_inference(const char* source);
void clock_reply();
bool autonomous_cycle(atlag::Monitor& replay, unsigned cycle, unsigned period_s,
                      int64_t& origin_us, int64_t& sleep_us);
