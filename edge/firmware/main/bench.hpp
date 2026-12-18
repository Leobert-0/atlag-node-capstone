#pragma once

#include "monitor.hpp"

// STAMP returns the selected frame's boot-relative driver timestamp, or zero.
int64_t camera_check(bool preview, bool stamp = false);
void clock_reply();
bool autonomous_cycle(atlag::Monitor& replay, unsigned cycle, unsigned period_s,
                      int64_t& origin_us, int64_t& sleep_us);
