#include "bench.hpp"
#include "esp_camera.h"
#include "esp_crc.h"
#include "driver/uart.h"
#include "esp_heap_caps.h"
#include "esp_timer.h"
#include "jpeg_decoder.h"
#include <cstdio>
#include <cstring>

namespace {
// Dual USB bench board only. GPIO38 stays untouched (possible SD CMD).
camera_config_t bench_camera() {
    camera_config_t c{};
    c.pin_pwdn = c.pin_reset = -1;
    c.pin_sccb_sda = 4;
    c.pin_sccb_scl = 5;
    c.pin_vsync = 6;
    c.pin_href = 7;
    c.pin_pclk = 13;
    c.pin_xclk = 15;
    c.pin_d0 = 11;
    c.pin_d1 = 9;
    c.pin_d2 = 8;
    c.pin_d3 = 10;
    c.pin_d4 = 12;
    c.pin_d5 = 18;
    c.pin_d6 = 17;
    c.pin_d7 = 16;
    c.xclk_freq_hz = 20000000;
    c.pixel_format = PIXFORMAT_JPEG;
    c.frame_size = FRAMESIZE_QVGA;
    c.jpeg_quality = 15;
    c.fb_count = 1;
    c.fb_location = CAMERA_FB_IN_PSRAM;
    c.grab_mode = CAMERA_GRAB_WHEN_EMPTY;
    return c;
}

bool decode(const camera_fb_t& frame) {
    constexpr size_t capacity = 320 * 240 * 3;
    if (frame.format != PIXFORMAT_JPEG || frame.width != 320 || frame.height != 240) return false;
    esp_jpeg_image_cfg_t cfg{};
    cfg.indata = frame.buf;
    cfg.indata_size = frame.len;
    cfg.outbuf = static_cast<uint8_t*>(heap_caps_malloc(capacity, MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT));
    if (!cfg.outbuf) return false;
    cfg.outbuf_size = capacity;
    cfg.out_format = JPEG_IMAGE_FORMAT_RGB888;
    cfg.out_scale = JPEG_IMAGE_SCALE_0;
    esp_jpeg_image_output_t image{};
    const bool ok = esp_jpeg_decode(&cfg, &image) == ESP_OK &&
                    image.width == 320 && image.height == 240 && image.output_len == capacity;
    heap_caps_free(cfg.outbuf);
    return ok;
}

int64_t capture(bool preview, bool stamp, Pattern* pattern, bool inject_init_failure) {
    const auto start = esp_timer_get_time();
    const auto config = bench_camera();
    const auto err = inject_init_failure ? ESP_FAIL : esp_camera_init(&config);
    if (err != ESP_OK) {
        if (pattern) {
            pattern->init_failed = true;
            return 0;
        }
        std::printf("ATLAG CAMERA FAIL init=0x%x\n", unsigned(err));
        return 0;
    }
    auto* sensor = esp_camera_sensor_get();
    const auto* info = sensor ? esp_camera_sensor_get_info(&sensor->id) : nullptr;
    const auto pid = sensor ? sensor->id.PID : 0;
    const bool configured = sensor && sensor->set_colorbar &&
                            sensor->set_colorbar(sensor, preview ? 0 : 1) == 0;
    bool decoded = false;
    int64_t frame_us = 0;
    size_t bytes = 0;
    uint8_t* jpeg = nullptr;
    if (configured) {
        // Allow exposure to settle before the requested scene.
        const int skip = preview ? 5 : 2;
        for (int i = 0; i <= skip; ++i) {
            auto* frame = esp_camera_fb_get();
            if (!frame) break;
            if (i == skip) {
                frame_us = frame->timestamp.tv_sec * 1000000LL + frame->timestamp.tv_usec;
                bytes = frame->len;
                decoded = decode(*frame);
                if (pattern && !preview && decoded && bytes && bytes <= sizeof pattern->jpeg) {
                    std::memcpy(pattern->jpeg, frame->buf, bytes);
                    pattern->bytes = bytes;
                }
                if (preview && decoded && bytes > 0 && bytes <= 40000) {
                    jpeg = static_cast<uint8_t*>(heap_caps_malloc(bytes, MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT));
                    if (jpeg) std::memcpy(jpeg, frame->buf, bytes);
                }
            }
            std::memset(frame->buf, 0, frame->len);
            esp_camera_fb_return(frame);
        }
        if (!preview) sensor->set_colorbar(sensor, 0);
    }
    const auto stopped = esp_camera_deinit();
    if (pattern) {
        return configured && decoded && pid == 0x26 && stopped == ESP_OK &&
               start <= frame_us && frame_us <= esp_timer_get_time() ? frame_us : 0;
    }
    if (stamp) {
        const auto end = esp_timer_get_time();
        if (configured && decoded && pid == 0x26 && stopped == ESP_OK &&
            start <= frame_us && frame_us <= end) {
            std::printf("ATLAG STAMP pattern=1 start_us=%lld frame_us=%lld end_us=%lld\n",
                        start, frame_us, end);
            return frame_us;
        } else {
            std::puts("ATLAG STAMP FAIL");
        }
        return 0;
    }
    if (preview) {
        if (jpeg && stopped == ESP_OK) {
            // Serial stdio rewrites newlines. Send the binary portion directly.
            char header[48];
            const auto length = std::snprintf(header, sizeof header, "ATLAG FRAME %u %08lx\n",
                                              unsigned(bytes), static_cast<unsigned long>(esp_crc32_le(0, jpeg, bytes)));
            uart_write_bytes(UART_NUM_0, header, length);
            uart_write_bytes(UART_NUM_0, jpeg, bytes);
        } else {
            std::puts("ATLAG FRAME FAIL");
        }
        heap_caps_free(jpeg);
        return 0;
    }
    std::printf("ATLAG CAMERA %s sensor=%s pid=0x%x pattern=%d jpeg_bytes=%u "
                "decoded_qvga=%d deinit=0x%x elapsed_ms=%lld\n",
                decoded && stopped == ESP_OK ? "PASS" : "FAIL",
                info ? info->name : "unknown", unsigned(pid), configured, unsigned(bytes),
                decoded, unsigned(stopped), (esp_timer_get_time() - start) / 1000);
    return 0;
}
} // namespace

int64_t camera_check(bool preview, bool stamp) {
    return capture(preview, stamp, nullptr, false);
}

int64_t capture_pattern(Pattern& pattern, bool inject_init_failure) {
    pattern.bytes = 0;
    pattern.init_failed = false;
    return capture(false, false, &pattern, inject_init_failure);
}
