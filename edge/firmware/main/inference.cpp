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

// One interpreter per command. Nothing from a practice run reaches the
// journal, the active monitor or a scene capture.
const char* run(const char* source, const Patch* patch, uint8_t* workspace) {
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
    const auto ready = esp_timer_get_time();
    const Crop crop(false);
    auto* rgb = workspace + arena_bytes;
    auto* scratch = rgb + crop.rgb_bytes();
    auto* tensor = input->data.int8;
    int64_t frame_us = 0;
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
        frame_us = camera_bars_input(rgb, scratch, tensor, quantize);
        if (!frame_us) return "bars";
    }
    const auto crc = esp_crc32_le(0, reinterpret_cast<const uint8_t*>(tensor), input->bytes);
    const auto before = esp_timer_get_time();
    if (interpreter.Invoke() != kTfLiteOk) return "invoke";
    const auto end = esp_timer_get_time();
    const auto* scores = output->data.int8;
    const int top = std::max_element(scores, scores + 3) - scores;
    const int units = scores[top] - output->params.zero_point;
    const bool usable = units * output->params.scale >= atlag::Settings{50}.confidence_cutoff;
    constexpr const char* labels[] = {"CLEAR", "PARTIAL", "SEVERE"};
    std::printf("ATLAG PRACTICE source=%s sha=%s bytes=%u input=%08lx output=%d,%d,%d "
                "score256=%d class=%s quality=%s frame_us=%lld setup_us=%lld prepare_us=%lld "
                "invoke_us=%lld arena=%u stack_free=%u\n",
                source, digest, unsigned(sizeof model_bytes), static_cast<unsigned long>(crc),
                scores[0], scores[1], scores[2], units, usable ? labels[top] : "-",
                usable ? "OK" : "LOW_CONF", frame_us, ready - start, before - ready, end - before,
                unsigned(interpreter.arena_used_bytes()), unsigned(uxTaskGetStackHighWaterMark(nullptr)));
    return nullptr;
}
} // namespace

bool practice_inference(const char* source) {
    if (!std::strcmp(source, "UNASSESSABLE")) {
        std::puts("ATLAG PRACTICE source=UNASSESSABLE class=- quality=REJECT invoke_us=0");
        return true;
    }
    const Patch* patch = nullptr;
    for (const auto& p : patches) if (!std::strcmp(source, p.name)) patch = &p;
    if (!patch && std::strcmp(source, "RAMP") && std::strcmp(source, "BARS")) return false;
    const Crop crop(false);
    const auto size = arena_bytes + crop.rgb_bytes() + crop.scratch_bytes();
    auto* workspace = static_cast<uint8_t*>(heap_caps_aligned_alloc(
        16, size, MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT));
    const char* error = workspace ? run(source, patch, workspace) : "allocation";
    heap_caps_free(workspace);
    if (error) std::printf("ATLAG PRACTICE FAIL reason=%s\n", error);
    return true;
}
