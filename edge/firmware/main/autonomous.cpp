#include "bench.hpp"
#include "driver/uart.h"
#include "esp_timer.h"
#include <cstdio>
#include <cstring>
#include <sys/time.h>

void clock_reply() {
    std::printf("ATLAG CLOCK boot_us=%lld\n", esp_timer_get_time());
    std::fflush(stdout);
}

namespace {
// Only CLOCK queries are allowed during observation. The board advances on
// its own deadline even with no host, a partial command or a silent port.
void observe_until(int64_t deadline) {
    char line[5];
    size_t used = 0;
    std::fflush(stdout);
    while (esp_timer_get_time() < deadline) {
        char c;
        if (uart_read_bytes(UART_NUM_0, &c, 1, 1) != 1) continue;
        if (c == '\n' || c == '\r') {
            if (used == sizeof line && !std::memcmp(line, "CLOCK", sizeof line)) clock_reply();
            used = 0;
        } else if (used < sizeof line) {
            line[used++] = c;
        } else {
            used = sizeof line + 1;
        }
    }
}

// The RTC-backed system clock spans timer sleeps. Only differences within
// this trial are meaningful. There is no UTC synchronization on this board.
int64_t rtc_us() {
    timeval now{};
    if (gettimeofday(&now, nullptr) != 0) return -1;
    return now.tv_sec * 1000000LL + now.tv_usec;
}
} // namespace

bool autonomous_cycle(atlag::Monitor& replay, unsigned cycle, unsigned period_s,
                      int64_t& origin_us, int64_t& sleep_us) {
    if (cycle < 1 || cycle > 3) return false;
    const auto wake = esp_timer_get_time();
    std::printf("ATLAG AUTO cycle=%u period_s=%u wake_us=%lld\n", cycle, period_s, wake);
    observe_until(wake + 250000);

    const auto rtc = rtc_us();
    const auto boot = esp_timer_get_time();
    const auto frame = camera_check(false, true);
    if (rtc < 0 || frame < boot) return false;
    const auto frame_rtc = rtc + (frame - boot);
    if (cycle == 1) origin_us = frame_rtc;
    const auto elapsed = frame_rtc - origin_us;
    if (elapsed < 0) return false;
    observe_until(esp_timer_get_time() + 250000);

    // Same controlled 12/13/12 cm trace as the PC-assisted comparison.
    atlag::Sample input{static_cast<uint64_t>(elapsed / 1000000), cycle == 2 ? 13.0 : 12.0,
                        atlag::Blockage::clear, 0.91, 3.92};
    input.subsecond_us = elapsed % 1000000;
    const auto out = replay.observe(input);
    if (!out) return false;

    // Anchor every target to frame 1. Reserve the observed wake-to-frame
    // duration and the provisional 640 ms boot/serial allowance.
    sleep_us = 0;
    if (cycle < 3) {
        const auto now = rtc_us();
        const auto target = origin_us + cycle * period_s * 1000000LL;
        sleep_us = target - now - (frame - wake) - 640000;
        if (now < frame_rtc || sleep_us <= 0 || sleep_us > 2LL * period_s * 1000000) return false;
    }
    std::printf("ATLAG AUTO END cycle=%u elapsed_us=%lld state=%s alert=%s delta_cm=",
                cycle, elapsed, name(out->state), out->alert ? name(*out->alert) : "-");
    if (out->rate_cm15) std::printf("%.9g", *out->rate_cm15);
    else std::printf("-");
    std::printf(" sleep_us=%lld\n", sleep_us);
    return true;
}
