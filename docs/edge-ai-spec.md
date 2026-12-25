# Edge AI Specification

Chapter 2 `2.7.5, Tables 2.25–2.28 and Figures 2.24–2.25 define an image classifier for visible solid waste in a fixed drainage view. `edge/ml/` owns training and export. `edge/firmware/` owns inference. Water-level sensing and condition rules are separate firmware steps governed by the [telemetry contract](telemetry-contract.md).

---

## Image Collection and Provenance

Chapter 2, section 2.7.5, Dataset Description specifies original photos of drainage sites **in Barangay Atlag**. The prototype camera at its fixed field of view is the primary source. Handheld images can supplement it as references. Keep external practice images separate from the study dataset and its counts.

Obtain authorization for each site and frame the monitored opening or open drainage section. Set and photograph the ROI and a reference marker at installation. Record site, deployment, session, time, camera source, lighting/weather, water level context and ROI version for each image. Identify handheld reference shots and evaluate results from the deployed camera separately.

Collect original local images across sessions, locations where available, waste types, wet/dry conditions, glare, shadows, lens droplets and low light. Target **at least 600 originals per class**, goal **1,000 per class** before augmentation (1,800–3,000 total). Track actual counts and gaps. Stage severe examples only in controlled, authorized, safe conditions. Routine monitoring transmits telemetry and event evidence. A separately authorized collection session supplies the training dataset.

Frame only drainage infrastructure, omit audio and keep identifying captures out of the training set. Keep image bytes in access-controlled storage and track dataset releases with a manifest. The paper proposes 30-day image retention with incident-review exceptions. Agree the retention, authorization and deletion procedure for training originals and derived crops before collection.

## Labeling Protocol

The [workstation labeling tool](photo-labeling.md) implements independent reviews, third-person resolution, collection separation and private export. It keeps original bytes intact and prepares upright review crops. Its exposure and near-duplicate hints are provisional aids to human review. They have no role in model inference or the node's condition rules.

Two annotators label independently. A third adjudicates disagreements. Preserve both original labels, adjudication and agreement statistics. Freeze the written instructions before labeling. Percentages refer to the visible opening or documented ROI reference at that site.

| Operational label | Proposed boundary from Table 2.26 | Wire code |
|---|---|---|
| Clear | No qualifying waste, or coverage below approximately 10% | `CLEAR` |
| Partially Blocked | Approximately 10–50% coverage, or a partial screen with visible passage | `PARTIAL` |
| Severely Blocked | Above approximately 50%, or opening effectively obscured by waste | `SEVERE` |
| Unassessable image | Opening cannot be judged because of darkness, blur, occlusion or missing frame | Null class and explicit quality flag |

The last row is a quality outcome outside the three-class training head. Use the [borderline examples](collection/README.md#calibrate-the-reviewers) and [image-quality rejection guide](collection/README.md#reject-an-image-for-quality) for 10%/50% cases, partial screens and unassessable frames. **Open:** how to anchor “visible opening” at authorized open-channel sites, cutoff examples, agreement target and low-light quality gates. Report quality exclusions separately from classification errors.

## Split, Preprocess and Train

1. Deduplicate near-identical frames. Group by session and/or site. Reserve roughly 70% train, 15% validation and 15% held-out test with at least one entire session or location held out. Keep sequences, crops and augmentations from one source on the same side of a split.
2. Freeze a split manifest, class order, ROI coordinates/coordinate space and preprocessing description. Crop the fixed ROI, resize to the chosen RGB input and normalize consistently. Handle camera color order and image orientation explicitly. Use matching transforms on firmware.
3. Compare a small custom CNN and a small MobileNetV1-style baseline with the primary **MobileNetV2-style, width multiplier 0.35, 96 × 96 × 3** candidate. A 128 × 128 variant is a comparison. Input size, weights, flash consumption and memory fit remain provisional until profiled.
4. Begin with pretrained weights where available. Freeze the base and train the three-class head, then fine-tune upper blocks at a lower learning rate. The paper proposes Adam and class-weighted cross-entropy. Apply brightness/contrast, small shifts/rotations, blur, noise and random occlusion to training examples only.
5. Use validation macro-F1 for early stopping and validation data for severe-recall, confidence and image-quality thresholds. Keep the test split locked through model selection. Record optimizer settings, seed, dependency versions and split identity.

## Quantization and Handoff

Use representative **training** images covering deployment conditions for full-integer post-training quantization. Record input/output dtype, scale, zero point, output interpretation, operator set and class-index order. The paper proposes quantization-aware training if accuracy drops by more than two percentage points. Compare float and INT8 on the same validation split.

Hand off the exported flatbuffer, checksum, version, preprocessing/class map, validation metrics, confidence cutoff, representative fixture input and expected output. Pin the converter/runtime versions used in the successful run. Keep the tensor arena, firmware build, camera buffers and board/PSRAM variant identifiable in the profiling record. Hosted inference is outside the selected architecture.

## On-Device Inference

Capture one frame on wake. Check quality, crop the deployment ROI, resize and convert to the model's INT8 input using the exported quantization parameters. Run the chosen Micro runtime and supported kernels. Read and dequantize the output, applying softmax only if the artifact exposes logits. Select the top class and its score. A score is a model output, with calibration to be assessed.

**Provisional:** initial confidence cutoff `C_MIN = 0.60`. An otherwise usable frame below the cutoff can generate one review event, with an unavailable class in fusion. An unassessable frame carries its rejection reason. Always run valid ultrasonic rules independently. A camera fault cannot erase a valid high-water Critical or establish recovery of an existing alert.

The [ESP32-S3 bench check](../edge/firmware/README.md#check-camera-input-preparation) compares two synthetic RGB inputs with the workstation crop, resize and normalization code. It uses fixed center crops and a **Provisional** INT8 scale. [Bench results](../context/progress-tracker.md#camera-input-preparation) cover preprocessing only. Repeat the comparison with the deployment orientation, ROI, released model metadata and expected classifier outputs before accepting model parity.

The separate [ESP-17 practice model](../edge/ml/README.md#synthetic-practice-model) exercises the INT8 runtime using synthetic colors and camera test patterns. The fixture requires matching input checksums, exact signed output bytes and identical cutoff decisions on fixed reference inputs. An injected quality rejection bypasses inference. These [practice measurements](../context/progress-tracker.md#offline-practice-inference) are excluded from study metrics and release decisions.

## Evaluation and Release Decision

The [workstation tools](../edge/ml/README.md#train-and-export) check labels, group original frames, train candidates and compare float and integer validation decisions. The synthetic checks exercise export and interpreter inference on artificial patches. Candidate preprocessing uses EXIF-upright RGB, a versioned pixel crop, bilinear resize and normalization by x/127.5 − 1. The private report pairs a synthetic parity vector with INT8 outputs. Candidates are [compared on validation data](../edge/ml/README.md#compare-candidates), [packaged with hashes and parity vectors](../edge/ml/README.md#package-a-release) and [scored once on held-out data](../edge/ml/README.md#score-held-out-data-once). Authorized training, held-out accuracy, a quality gate, board parity and profiling remain Open.

| Evidence | Planned gate or report |
|---|---|
| Unseen session/location on exported INT8 model | NFR-01 targets ≥85% overall accuracy and ≥90% severe recall (severe false-negative rate ≤10%). Report the confusion matrix, support, precision, recall, F1 per class and macro-F1. |
| Rejections and robustness | Report class coverage, quality/low-confidence rejection rates and results by site, condition and lighting. Show performance and severe misses with abstentions accounted for. |
| ESP32-S3 | NFR-02 targets ≤3 s per classification and fit on the selected module. Measure model bytes, arena/peak internal RAM and PSRAM, latency distribution, capture-plus-inference energy and full-cycle energy. |
| Desktop/board parity | Replay representative captured frames. Compare the quantized input, class order, scores within an explicitly chosen tolerance and reject/accept decisions. Record actual differences. |
| Choice among candidates | Use validation macro-F1, severe recall and hardware feasibility to choose a candidate. Use measured inference energy as a tie-breaker. Report final held-out results once for the frozen candidate. |

**Open:** final ROI per site, camera resolution, quality cutoffs, split feasibility, board variant, tensor arena, supported kernels and acceptance for borderline disagreement. Record failures with the dataset/model version. The study has no verified trained model or measured inference performance in this handoff.
