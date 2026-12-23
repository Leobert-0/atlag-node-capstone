#include "bench.hpp"
#include "bench_vision.hpp"
#include "esp_crc.h"
#include "esp_heap_caps.h"
#include "esp_timer.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "tensorflow/lite/micro/micro_interpreter.h"
#include "tensorflow/lite/micro/micro_mutable_op_resolver.h"
#include <cstdio>
#include <cstring>

namespace {
#include "bench_model.hpp"

using atlag::bench::Crop;
constexpr size_t arena_bytes = 96 * 1024;
struct Patch {
    const char* name;
    uint8_t rgb[3];
};
constexpr Patch patches[] = {
    {"RED", {220, 35, 35}}, {"GREEN", {35, 220, 35}},
    {"BLUE", {35, 35, 220}}, {"GRAY", {128, 128, 128}},
};

bool valid_tensors(const TfLiteTensor* in, const TfLiteTensor* out) {
    return in && out && in->type == kTfLiteInt8 && out->type == kTfLiteInt8 &&
           in->dims->size == 4 && in->dims->data[0] == 1 && in->dims->data[1] == Crop::size &&
           in->dims->data[2] == Crop::size && in->dims->data[3] == 3 &&
           in->bytes == Crop::tensor_bytes && in->params.scale == 2.0f / 255 &&
           in->params.zero_point == -1 && out->dims->size == 2 && out->dims->data[0] == 1 &&
           out->dims->data[1] == 3 && out->bytes == 3 &&
           out->params.scale == 1.0f / 256 && out->params.zero_point == -128;
}

constexpr uint32_t internal = MALLOC_CAP_INTERNAL | MALLOC_CAP_8BIT;
constexpr uint32_t external = MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT;

struct Heap {
    unsigned free, largest;

    static Heap read(uint32_t caps) {
        multi_heap_info_t info{};
        heap_caps_get_info(&info, caps);
        return {unsigned(info.total_free_bytes), unsigned(info.largest_free_block)};
    }
};

struct Reading {
    int64_t frame = 0, release = 0, ready = 0, setup = 0, before = 0, end = 0;
    unsigned crc = 0, arena = 0, free_internal = 0, free_external = 0;
    int8_t scores[3]{};

    PracticePrediction prediction() const {
        const int top = std::max_element(scores, scores + 3) - scores;
        using atlag::Blockage;
        constexpr Blockage classes[] = {Blockage::clear, Blockage::partial, Blockage::severe};
        // valid_tensors checks the fixed softmax scale and zero point.
        return {classes[top], unsigned(scores[top] + 128), crc, frame, end - before,
                nullptr, {scores[0], scores[1], scores[2]}};
    }

    void report(const char* source) const {
        const auto result = prediction();
        const int units = result.score256;
        const bool usable = units / 256.0 >= atlag::Settings{50}.confidence_cutoff;
        std::printf("ATLAG PRACTICE source=%s sha=%s bytes=%u input=%08x output=%d,%d,%d "
                    "score256=%d class=%s quality=%s frame_us=%lld setup_us=%lld prepare_us=%lld "
                    "invoke_us=%lld arena=%u stack_free=%u",
                    source, digest, unsigned(sizeof model_bytes), crc,
                    scores[0], scores[1], scores[2], units, usable ? practice_label(result.top) : "-",
                    usable ? "OK" : "LOW_CONF", frame, setup, before - ready, end - before,
                    arena, unsigned(uxTaskGetStackHighWaterMark(nullptr)));
    }
};

struct Invocation {
    tflite::MicroInterpreter& interpreter;
    const TfLiteTensor& input;
    Reading& result;
    bool measure;

    bool invoke() {
        result.crc = esp_crc32_le(0, reinterpret_cast<const uint8_t*>(input.data.int8), input.bytes);
        if (measure) {
            result.free_internal = heap_caps_get_free_size(internal);
            result.free_external = heap_caps_get_free_size(external);
        }
        result.before = esp_timer_get_time();
        const bool ok = interpreter.Invoke() == kTfLiteOk;
        result.end = esp_timer_get_time();
        return ok;
    }
};

// One interpreter per command. Return the measurements after destruction
// so UART formatting and transmission stay outside the measured interval.
const char* run(const char* source, const Patch* patch, uint8_t* workspace,
                Reading& result, bool measure, bool held) {
    const auto start = esp_timer_get_time();
    const auto* model = tflite::GetModel(model_bytes);
    if (model->version() != TFLITE_SCHEMA_VERSION) return "schema";
    tflite::MicroMutableOpResolver<4> ops;
    if (ops.AddConv2D() != kTfLiteOk || ops.AddMean() != kTfLiteOk ||
        ops.AddFullyConnected() != kTfLiteOk || ops.AddSoftmax() != kTfLiteOk) return "operators";
    tflite::MicroInterpreter interpreter(model, ops, workspace, arena_bytes);
    if (interpreter.AllocateTensors() != kTfLiteOk) return "arena";
    if (interpreter.inputs_size() != 1 || interpreter.outputs_size() != 1) return "io";
    auto* input = interpreter.input(0);
    auto* output = interpreter.output(0);
    if (!valid_tensors(input, output)) return "metadata";
    result.ready = esp_timer_get_time();
    result.setup = result.ready - start;
    Invocation call{interpreter, *input, result, measure};
    const Crop crop(false);
    auto* rgb = workspace + arena_bytes;
    auto* scratch = rgb + crop.rgb_bytes();
    auto* tensor = input->data.int8;
    if (patch) {
        for (int y = 0; y < crop.height; ++y) {
            for (int x = 0; x < crop.width; ++x) {
                const int delta = (x + 3 * y) % 31 - 15;
                for (int c = 0; c < 3; ++c)
                    rgb[(y * crop.width + x) * 3 + c] = patch->rgb[c] + delta;
            }
        }
        crop.prepare(rgb, scratch, tensor, quantize);
    } else if (!std::strcmp(source, "RAMP")) {
        for (int i = 0; i < Crop::tensor_bytes; ++i) tensor[i] = quantize[i % 256];
    } else {
        BarsProbe probe;
        if (held) {
            probe.context = &call;
            probe.while_held = [](void* context) { return static_cast<Invocation*>(context)->invoke(); };
        }
        result.frame = camera_bars_input(rgb, scratch, tensor, quantize, measure ? &probe : nullptr);
        result.release = probe.release_us;
        if (!result.frame) return result.before ? "invoke" : "bars";
    }
    if (held ? !result.end : !call.invoke()) return "invoke";
    std::copy_n(output->data.int8, 3, result.scores);
    result.arena = interpreter.arena_used_bytes();
    return nullptr;
}

bool valid_source(const char* source, const Patch*& patch) {
    for (const auto& p : patches) if (!std::strcmp(source, p.name)) patch = &p;
    return patch || !std::strcmp(source, "RAMP") || !std::strcmp(source, "BARS");
}

const char* execute(const char* source, const Patch* patch, Reading& result, bool measure, bool held) {
    const Crop crop(false);
    const auto size = arena_bytes + crop.rgb_bytes() + crop.scratch_bytes();
    auto* workspace = static_cast<uint8_t*>(heap_caps_aligned_alloc(16, size, external));
    const char* error = workspace ? run(source, patch, workspace, result, measure, held) : "allocation";
    heap_caps_free(workspace);
    return error;
}
} // namespace

bool practice_predict(const char* source, PracticePrediction& prediction) {
    const Patch* patch = nullptr;
    if (!valid_source(source, patch)) return false;
    Reading result;
    prediction = {};
    prediction.error = execute(source, patch, result, false, false);
    if (!prediction.error) prediction = result.prediction();
    return true;
}

bool practice_inference(const char* source, bool measure) {
    if (!measure && !std::strcmp(source, "UNASSESSABLE")) {
        std::puts("ATLAG PRACTICE source=UNASSESSABLE class=- quality=REJECT invoke_us=0");
        return true;
    }
    const bool held = measure && !std::strcmp(source, "BARS_HELD");
    if (held) source = "BARS";
    const Patch* patch = nullptr;
    if (!valid_source(source, patch)) return false;
    Reading result;
    Heap ram{}, psram{};
    if (measure) {
        ram = Heap::read(internal);
        psram = Heap::read(external);
        if (heap_caps_monitor_local_minimum_free_size_start() != ESP_OK) {
            std::puts("ATLAG PRACTICE FAIL reason=monitor");
            return true;
        }
    }
    const auto start = esp_timer_get_time();
    const char* error = execute(source, patch, result, measure, held);
    const auto end = esp_timer_get_time();
    unsigned low_ram = 0, low_psram = 0;
    Heap after_ram{}, after_psram{};
    if (measure) {
        low_ram = heap_caps_get_minimum_free_size(internal);
        low_psram = heap_caps_get_minimum_free_size(external);
        if (heap_caps_monitor_local_minimum_free_size_stop() != ESP_OK) error = "monitor";
        // Allow the idle tasks to reclaim deleted camera tasks before comparing heaps.
        vTaskDelay(2);
        after_ram = Heap::read(internal);
        after_psram = Heap::read(external);
    }
    if (error) {
        std::printf("ATLAG PRACTICE FAIL reason=%s\n", error);
        return true;
    }
    result.report(source);
    if (measure) {
        // Each pool: free before, at Invoke, minimum, after, largest before and after.
        std::printf(" start_us=%lld invoke_at_us=%lld release_us=%lld end_us=%lld "
                    "ram=%u,%u,%u,%u,%u,%u psram=%u,%u,%u,%u,%u,%u",
                    start, result.before, result.release, end,
                    ram.free, result.free_internal, low_ram, after_ram.free, ram.largest, after_ram.largest,
                    psram.free, result.free_external, low_psram, after_psram.free,
                    psram.largest, after_psram.largest);
    }
    std::putchar('\n');
    return true;
}
