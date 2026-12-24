"""Train one workstation candidate, export it, and compare validation decisions."""

import argparse
import hashlib
import json
import platform
from pathlib import Path

import numpy as np
import PIL
import tensorflow as tf

from decide import decide, parse_gate
from evaluate_predictions import evaluate
from frames import augment, inputs, normalized, read_rois, split_manifest
from prepare_manifest import CLASSES
from quantize import convert, infer


def candidate(name, size, pretrained):
    keras = tf.keras
    source = keras.Input((size, size, 3))
    base = None
    if name == "cnn":
        x = source
        for depth in (8, 16, 32):
            x = keras.layers.Conv2D(depth, 3, strides=2, padding="same", activation="relu")(x)
    else:
        v2 = name == "mobilenet-v2"
        constructor = keras.applications.MobileNetV2 if v2 else keras.applications.MobileNet
        base = constructor(input_shape=(size, size, 3), alpha=.35 if v2 else .25,
                           weights="imagenet" if pretrained else None, include_top=False)
        base.trainable = not pretrained
        x = base(source, training=False) if pretrained else base(source)
    x = keras.layers.GlobalAveragePooling2D()(x)
    return keras.Model(source, keras.layers.Dense(len(CLASSES), activation="softmax")(x)), base


def score(manifest, rows, crops, scores, cutoff, gate=None):
    return evaluate(manifest, decide(rows, crops, scores, cutoff, gate), "validation")


def log_loss(rows, scores):
    """Mean cross-entropy over assessable photos. Breaks ties between epochs."""
    chosen = [values[CLASSES.index(row["final_label"])] for row, values in zip(rows, scores, strict=True)
              if row["final_label"] in CLASSES]
    return float(-np.log(np.clip(chosen, 1e-7, 1)).mean())


def train(args):
    manifest = split_manifest(args.split)
    rois = read_rois(args.rois, manifest)
    rows, rgb = inputs(manifest, args.images, rois, args.size, "train")
    validation, val_rgb = inputs(manifest, args.images, rois, args.size, "validation")
    labels = np.array([CLASSES.index(r["final_label"]) for r in rows])
    weights = len(rows) / (len(CLASSES) * np.bincount(labels))
    out = args.output
    out.mkdir(parents=True, exist_ok=False)
    tf.keras.utils.set_random_seed(args.seed)
    tf.config.experimental.enable_op_determinism()
    rng = np.random.default_rng(args.seed)
    model, base = candidate(args.model, args.size, args.imagenet)
    initial_weights = hashlib.sha256()
    for weight in model.get_weights():
        initial_weights.update(weight.tobytes())
    phases = [("head" if args.imagenet else "scratch", .001, args.epochs)]
    if args.imagenet:
        phases.append(("fine-tune", .00001, args.fine_tune_epochs))
    history = []
    best, best_rank, selected = None, (-1, 0), None
    for phase, rate, epochs in phases:
        if phase == "fine-tune":
            base.trainable = True
            for layer in base.layers[:-20]:
                layer.trainable = False
        model.compile(optimizer=tf.keras.optimizers.Adam(rate), loss="sparse_categorical_crossentropy")
        wait = 0
        for epoch in range(epochs):
            order = rng.permutation(len(rows))
            for start in range(0, len(rows), args.batch):
                idx = order[start:start+args.batch]
                batch = normalized(np.stack([augment(rgb[i], rng) for i in idx]))
                model.train_on_batch(batch, labels[idx], sample_weight=weights[labels[idx]])
            floats = predict(model, val_rgb, args.batch)
            # Select the classification head before applying the provisional abstention policy.
            f1 = score(manifest, validation, val_rgb, floats, 0)["macro_f1"]
            loss = log_loss(validation, floats)
            history.append({"phase": phase, "epoch": epoch + 1, "learning_rate": rate,
                            "macro_f1": f1, "log_loss": loss})
            if (f1, -loss) > best_rank:
                best, best_rank, selected, wait = model.get_weights(), (f1, -loss), history[-1], 0
            else:
                wait += 1
                if wait >= args.patience:
                    break
        model.set_weights(best)

    model.save(out / "candidate.keras")
    float_report = score(manifest, validation, val_rgb, predict(model, val_rgb, args.batch), args.cutoff, args.gate)
    flatbuffer = convert(model, rgb)
    quantized, vector, tensors = infer(flatbuffer, val_rgb)
    int_report = score(manifest, validation, val_rgb, quantized, args.cutoff, args.gate)
    drop = float_report["accuracy_all_assessable"] - int_report["accuracy_all_assessable"]
    (out / "candidate.tflite").write_bytes(flatbuffer)
    (out / "ramp.int8").write_bytes(vector)
    report = {
        "status": "Provisional", "version": out.name, "model_sha256": hashlib.sha256(flatbuffer).hexdigest(),
        "bytes": len(flatbuffer), "class_order": CLASSES, "output_kind": "softmax", **tensors,
        "preprocess": "EXIF upright, RGB, pixel ROI [left,top,right,bottom), bilinear, x/127.5-1",
        "roi_by_version": rois, "confidence_cutoff": args.cutoff, "quality_gate": args.gate,
        "manifest_sha256": hashlib.sha256(args.split.read_bytes()).hexdigest(),
        "dataset_version": manifest["dataset"]["version"] if manifest["dataset"] else None,
        "calibration": {"split": "train", "assessable_originals": len(rgb)},
        "options": {k: v for k, v in vars(args).items() if not isinstance(v, Path)},
        "optimizer": "Adam", "class_weights": weights.tolist(), "initial_weights_sha256": initial_weights.hexdigest(),
        "history": history, "selection": "validation macro F1 before abstention, then lower cross-entropy",
        "selected_epoch": selected,
        "environment": {"python": platform.python_version(), "tensorflow": tf.__version__,
                        "keras": tf.keras.__version__, "numpy": np.__version__, "pillow": PIL.__version__},
        "source_sha256": {f.name: hashlib.sha256(f.read_bytes()).hexdigest()
                          for f in sorted(Path(__file__).parent.glob("*.py"))},
        "validation": {"float": float_report, "int8": int_report,
                       "accuracy_drop_pp": drop * 100, "review_qat": drop > .02},
    }
    (out / "report.json").write_text(json.dumps(report, indent=2, allow_nan=False), encoding="utf-8")
    return report


def predict(model, validation, batch):
    return np.concatenate([model(normalized(validation[i:i+batch]), training=False).numpy()
                           for i in range(0, len(validation), batch)])


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("split", "images", "rois", "output"):
        parser.add_argument(name, type=Path)
    parser.add_argument("--model", choices=("cnn", "mobilenet-v1", "mobilenet-v2"), default="mobilenet-v2")
    parser.add_argument("--imagenet", action="store_true", help="Download Keras pretrained MobileNet weights")
    parser.add_argument("--size", type=int, choices=(96, 128), default=96)
    parser.add_argument("--epochs", type=int, default=20)
    parser.add_argument("--fine-tune-epochs", type=int, default=5)
    parser.add_argument("--batch", type=int, default=16)
    parser.add_argument("--patience", type=int, default=4)
    parser.add_argument("--seed", type=int, default=1)
    parser.add_argument("--cutoff", type=float, default=.60)
    parser.add_argument("--gate", type=parse_gate, metavar="MIN_MEAN,MAX_MEAN,MIN_STDDEV",
                        help="Provisional exposure limits on the resized crop. Omit while the gate is Open")
    options = parser.parse_args()
    if options.imagenet and options.model == "cnn":
        parser.error("Use ImageNet only with MobileNet")
    if min(options.epochs, options.fine_tune_epochs, options.batch, options.patience) < 1 or not 0 <= options.cutoff <= 1:
        parser.error("Require positive training settings and confidence in [0,1]")
    print("Provisional INT8 candidate", train(options)["model_sha256"])
