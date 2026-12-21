#include "bench.hpp"
#include "bench_alignment.hpp"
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

using atlag::bench::Crop;
using atlag::bench::Target;

uint8_t* psram(size_t bytes) {
    return static_cast<uint8_t*>(heap_caps_malloc(bytes, MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT));
}

bool decode(const camera_fb_t& frame, const Crop& crop, uint8_t* rgb) {
    if (!rgb || frame.format != PIXFORMAT_JPEG || !frame.len ||
        frame.width != unsigned(crop.width) || frame.height != unsigned(crop.height)) return false;
    esp_jpeg_image_cfg_t cfg{};
    cfg.indata = frame.buf;
    cfg.indata_size = frame.len;
    cfg.outbuf = rgb;
    cfg.outbuf_size = crop.rgb_bytes();
    cfg.out_format = JPEG_IMAGE_FORMAT_RGB888;
    cfg.out_scale = JPEG_IMAGE_SCALE_0;
    esp_jpeg_image_output_t image{};
    return esp_jpeg_decode(&cfg, &image) == ESP_OK && image.width == unsigned(crop.width) &&
           image.height == unsigned(crop.height) && image.output_len == cfg.outbuf_size;
}

struct Profile {
    Crop crop;
    uint8_t* rgb;
    uint8_t* scratch;
    int8_t* tensor;
    int64_t decode_us = 0, prepare_us = 0;
    size_t free_psram = 0;
    uint32_t pattern_crc = 0;
    char bars[9]{};
    const int8_t* quantize = nullptr;
    BarsProbe* probe = nullptr;

    void report_alignment(const char* source, int64_t start, int64_t frame) {
        const auto a = atlag::bench::inspect_target(tensor, scratch);
        std::printf("ATLAG ALIGN source=%s width=%d height=%d start_us=%lld frame_us=%lld end_us=%lld "
                    "result=%s low=%d high=%d x=%d y=%d w=%d h=%d edges=%d\n",
                    source, crop.width, crop.height, start, frame, esp_timer_get_time(),
                    a.result, a.low, a.high, a.x, a.y, a.width, a.height, a.edges);
    }

    bool measure(const camera_fb_t& frame) {
        free_psram = heap_caps_get_free_size(MALLOC_CAP_SPIRAM);
        const auto before = esp_timer_get_time();
        if (!decode(frame, crop, rgb)) return false;
        const auto decoded = esp_timer_get_time();
        crop.prepare(rgb, scratch, tensor, quantize);
        prepare_us = esp_timer_get_time() - decoded;
        decode_us = decoded - before;
        pattern_crc = checksum();
        // Three high bits per bar (RGB) at the middle of each eighth of the frame.
        for (int i = 0; i < 8; ++i) {
            const auto* p = rgb + (crop.height / 2 * crop.width + (2 * i + 1) * crop.width / 16) * 3;
            bars[i] = '0' + 4 * (p[0] >= 128) + 2 * (p[1] >= 128) + (p[2] >= 128);
        }
        return true;
    }

    uint32_t checksum() const {
        return esp_crc32_le(0, reinterpret_cast<const uint8_t*>(tensor), Crop::tensor_bytes);
    }

    uint32_t reference() {
        // Same nonuniform RGB fixture as checks/check_vision.py. Bypass JPEG
        // so that decoder differences cannot mask a crop or channel error.
        for (int y = 0; y < crop.height; ++y) {
            for (int x = 0; x < crop.width; ++x) {
                auto* p = rgb + (y * crop.width + x) * 3;
                p[0] = (3 * x + 5 * y) & 255;
                p[1] = (x ^ y) & 255;
                p[2] = (x * y + 67) & 255;
            }
        }
        crop.prepare(rgb, scratch, tensor);
        return checksum();
    }
};

int64_t capture(bool preview, bool stamp, Pattern* pattern, bool inject_init_failure,
                Profile* profile = nullptr) {
    const auto start = esp_timer_get_time();
    auto config = bench_camera();
    if (profile && profile->crop.width == 640) config.frame_size = FRAMESIZE_VGA;
    const auto err = inject_init_failure ? ESP_FAIL : esp_camera_init(&config);
    if (err != ESP_OK) {
        if (pattern) {
            pattern->init_failed = true;
            return 0;
        }
        if (!profile || !profile->quantize) std::printf("ATLAG CAMERA FAIL init=0x%x\n", unsigned(err));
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
                if (profile) {
                    decoded = profile->measure(*frame);
                    if (auto* probe = profile->probe) {
                        if (decoded && probe->while_held && pid == 0x26 &&
                            !std::strcmp(profile->bars, "76325410")) {
                            decoded = probe->while_held(probe->context);
                        }
                        probe->release_us = esp_timer_get_time();
                    }
                } else {
                    const Crop qvga(false);
                    auto* rgb = psram(qvga.rgb_bytes());
                    decoded = decode(*frame, qvga, rgb);
                    heap_caps_free(rgb);
                }
                if (pattern && !preview && decoded && bytes && bytes <= sizeof pattern->jpeg) {
                    std::memcpy(pattern->jpeg, frame->buf, bytes);
                    pattern->bytes = bytes;
                }
                if (preview && !profile && decoded && bytes > 0 && bytes <= 40000) {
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
    if (profile) {
        const auto end = esp_timer_get_time();
        if (!decoded || pid != 0x26 || stopped != ESP_OK || frame_us < start || frame_us > end) {
            if (!profile->quantize) std::puts(preview ? "ATLAG ALIGN FAIL" : "ATLAG PROFILE FAIL");
            return 0;
        }
        // Keep the prepared bars in the interpreter input. PROFILE normally
        // overwrites this buffer with its second, deterministic reference.
        if (profile->quantize) return !std::strcmp(profile->bars, "76325410") ? frame_us : 0;
        if (preview) {
            profile->report_alignment("TARGET", start, frame_us);
            return frame_us;
        }
        const auto& crop = profile->crop;
        std::printf("ATLAG PROFILE width=%d height=%d jpeg=%u start_us=%lld frame_us=%lld end_us=%lld "
                    "decode_us=%lld prepare_us=%lld free_psram=%u tensor=%d bars=%s "
                    "pattern=%08lx reference=%08lx\n",
                    crop.width, crop.height, unsigned(bytes), start, frame_us, end,
                    profile->decode_us, profile->prepare_us, unsigned(profile->free_psram),
                    Crop::tensor_bytes, profile->bars, static_cast<unsigned long>(profile->pattern_crc),
                    static_cast<unsigned long>(profile->reference()));
        return frame_us;
    }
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
constexpr Target dark_target{"DARK", 0, 0, 2, 24};

void run_profile(bool vga, bool scene, const Target* fixture, const char** quality = nullptr) {
    const Crop crop(vga);
    const int size = crop.rgb_bytes() + crop.scratch_bytes() + Crop::tensor_bytes;
    auto* buffer = psram(size);
    if (!buffer) {
        if (quality) {
            *quality = "allocation";
            return;
        }
        std::puts(scene || fixture ? "ATLAG ALIGN FAIL allocation" : "ATLAG PROFILE FAIL allocation");
        return;
    }
    auto* scratch = buffer + crop.rgb_bytes();
    Profile profile{crop, buffer, scratch, reinterpret_cast<int8_t*>(scratch + crop.scratch_bytes())};
    if (fixture) {
        const auto start = esp_timer_get_time();
        fixture->render(crop, buffer);
        crop.prepare(buffer, scratch, profile.tensor);
        if (quality) *quality = atlag::bench::inspect_target(profile.tensor, scratch).result;
        else profile.report_alignment(fixture->name, start, 0);
    } else {
        capture(scene, false, nullptr, false, &profile);
    }
    if (scene) std::memset(buffer, 0, size);
    heap_caps_free(buffer);
}
} // namespace

const char* dark_fixture_quality() {
    const char* result = nullptr;
    run_profile(false, false, &dark_target, &result);
    return result;
}

void camera_profile(bool vga) {
    run_profile(vga, false, nullptr);
}

int64_t camera_bars_input(uint8_t* rgb, uint8_t* scratch, int8_t* tensor,
                          const int8_t* quantize, BarsProbe* probe) {
    Profile profile{Crop(false), rgb, scratch, tensor};
    profile.quantize = quantize;
    profile.probe = probe;
    return capture(false, false, nullptr, false, &profile);
}

bool camera_alignment(bool vga, const char* source) {
    static constexpr Target fixtures[] = {
        {"CENTER"}, {"LIMIT", 10, -10}, {"RIGHT", 12}, {"UP", 0, -32},
        {"CLIPPED", -80}, dark_target, {"BRIGHT", 0, 0, 225, 252},
        {"FLAT", 0, 0, 110, 130}, {"BLUR", 0, 0, 20, 235, 6},
        {"SOLID", 0, 0, 20, 235, 0, true}
    };
    for (const auto& fixture : fixtures) {
        if (!std::strcmp(source, fixture.name)) {
            run_profile(vga, false, &fixture);
            return true;
        }
    }
    // Only this explicit source may request a scene. No JPEG over USB.
    if (std::strcmp(source, "TARGET")) return false;
    run_profile(vga, true, nullptr);
    return true;
}

int64_t camera_check(bool preview, bool stamp) {
    return capture(preview, stamp, nullptr, false);
}

int64_t capture_pattern(Pattern& pattern, bool inject_init_failure) {
    pattern.bytes = 0;
    pattern.init_failed = false;
    return capture(false, false, &pattern, inject_init_failure);
}
