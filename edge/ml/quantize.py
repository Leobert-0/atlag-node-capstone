"""Convert a candidate to INT8, then score the bytes actually exported."""

import numpy as np
import tensorflow as tf

from frames import normalized


def convert(model, calibration):
    converter = tf.lite.TFLiteConverter.from_keras_model(model)
    converter.optimizations = [tf.lite.Optimize.DEFAULT]
    converter.representative_dataset = lambda: ([normalized(x[None])] for x in calibration)
    converter.target_spec.supported_ops = [tf.lite.OpsSet.TFLITE_BUILTINS_INT8]
    converter.inference_input_type = tf.int8
    converter.inference_output_type = tf.int8
    return converter.convert()


def tensor_metadata(detail):
    scale, zero = detail["quantization"]
    if detail["dtype"] != np.int8 or scale <= 0:
        raise ValueError("Expected a quantized INT8 tensor")
    return {"shape": detail["shape"].tolist(), "dtype": "int8", "scale": scale, "zero_point": zero}


def infer(flatbuffer, frames):
    runtime = tf.lite.Interpreter(model_content=flatbuffer, num_threads=1,
        experimental_op_resolver_type=tf.lite.experimental.OpResolverType.BUILTIN_WITHOUT_DEFAULT_DELEGATES)
    runtime.allocate_tensors()
    if any(t["dtype"] in (np.float16, np.float32, np.float64) for t in runtime.get_tensor_details()):
        raise ValueError("Unexpected float tensor")
    source, = runtime.get_input_details()
    target, = runtime.get_output_details()
    x, y = tensor_metadata(source), tensor_metadata(target)
    operators = sorted({op["op_name"] for op in runtime._get_ops_details()})

    def invoke(rgb):
        scaled = normalized(rgb[None]) / x["scale"] + x["zero_point"]
        quantized = np.rint(scaled).clip(-128, 127).astype(np.int8)
        runtime.set_tensor(source["index"], quantized)
        runtime.invoke()
        return quantized, runtime.get_tensor(target["index"])[0]

    # Use an artificial ramp so the firmware parity fixture contains no site image.
    ramp = np.arange(np.prod(x["shape"]), dtype=np.int32).astype(np.uint8).reshape(x["shape"][1:])
    vector, expected = invoke(ramp)
    predictions = np.stack([invoke(rgb)[1] for rgb in frames])
    scores = (predictions.astype(np.float32) - y["zero_point"]) * y["scale"]
    return scores, vector.tobytes(), {"input": x, "output": y, "operators": operators,
                                    "ramp_output_int8": expected.tolist()}
