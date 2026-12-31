# Workstation model development

Item 06 starts with site authorization, an agreed retention policy and independently labeled original images. Follow the [edge AI specification](../../docs/edge-ai-spec.md) for session-level splits and INT8 export. Keep dataset bytes and identifying manifests in private storage.

## Record quality rejections

After final review, use the [collection guide](../../docs/collection/README.md#record-quality-rejection-reasons) to record why an image was unassessable. Run from the repository root before splitting the export. Use a new private log path for each export. The tool creates and checks the log without opening images or modifying votes.

1. Create a log with `python edge/ml/quality_reasons.py private/originals.csv private/quality-reasons.json --prepare`. Existing files are preserved.
2. For each listed image ID, replace the empty `reason` with the primary code agreed during review. Keep the CSV digest and IDs unchanged. Use no names, locations or notes.
3. Run `python edge/ml/quality_reasons.py private/originals.csv private/quality-reasons.json`. Expect a count for each recorded reason and a total matching the final `UNASSESSABLE` count. An export with no exclusions gives zero. A changed CSV, duplicate, missing record, unexpected ID or unknown reason fails the check.

Keep the log with the protected review records and include it in the agreed retention procedure. This check is independent of model scoring. A human quality exclusion, a model rejection and a low-confidence prediction have different meanings.

## Prepare a split

The [photo labeling workspace](../../docs/photo-labeling.md) can prepare the private CSV, SHA-256 image directory and ROI file. Use a fresh export folder for each release. Manual entry follows the same format.

The manifest and decision scoring tools use the standard library. Keep one CSV row per reviewed, deduplicated original in an access-controlled directory. Use this header:

```csv
image_id,sha256,site,deployment,session,captured_at,camera,lighting,weather,water_context,roi_version,authorization_ref,annotator_a,label_a,annotator_b,label_b,adjudicator,final_label
```

Use opaque IDs for sites, permissions, annotators and frames. Record the SHA-256 of the original bytes and an ISO capture time with UTC offset. Use `CLEAR`, `PARTIAL`, `SEVERE` or `UNASSESSABLE` for each independent label. Leave the last two columns empty for agreement. On disagreement, record a third reviewer's ID and the adjudicated label. A person must verify collection permission, ROI and near-duplicate removal before freezing the release. The tool checks the supplied metadata and repeated content hashes.

```powershell
python edge/ml/prepare_manifest.py private/originals.csv private/split-v1.json --group-by session --seed 1
```

For an export from the labeling workspace, add `--dataset private/release.json` with the CSV and ROI file in the same folder. The manifest records the dataset version, crop digest and upright frame dimensions per ROI version. The pixel boxes must agree between `release.json` and `rois.json`. Each time a split is loaded for model input, the decoded width and height after EXIF orientation must match the released dimensions. A changed view needs a new ROI version even if its dimensions remain the same. Check the opening and privacy manually.

The manifest keeps sessions or sites with **Keep together** pairs in one split and counts undecided pairs that cross splits. A separate check rejects a session, site or related pair found in two splits. The trainer repeats these checks and refuses a different ROI file. Before a new training run, regenerate splits older than version 2 or workspace splits lacking `dataset.roi_dimensions` from the same export with the same grouping and seed. Preserve prior reports and held-out records. A regenerated split gives no permission to reuse a test set. Manual splits have no released frame dimensions.

Each site/deployment/session stays together. Choose `--group-by site` for a whole-site holdout. Use distinct session IDs for separate capture runs. The tool targets 70/15/15 by class, requires three independent assessable groups, and reports actual counts, missing classes, reviewer agreement and a digest of the canonical original rows. It creates a new release file. Review gaps before selecting a model. Assign derived crops and augmentations using their original's split. Use assessable training originals for the three-class head and representative INT8 calibration. Reserve unassessable frames for evaluating rejection.

## Inspect image quality on validation data

Before choosing a gate, run the following from the repository root in the ML environment. Match the candidate's crop size and provisional exposure limits. Keep the output private because it includes image IDs and review labels.

```powershell
python edge/ml/quality_report.py private/split-v1.json private/images private/rois.json --size 96 --gate 35,225,12
```

The report reads validation crops only. Check how many final Unassessable frames pass exposure and how many labeled waste examples fail it. Zero Unassessable frames leaves rejection performance unknown.

For each resized crop, inspect the grayscale mean, standard deviation, percentage of pixels at 250 or brighter and variance of the four-neighbor Laplacian. The last statistic measures changes in local detail. Compare similar views from the same camera at the same size. Glare, a smooth scene or a change of camera can affect the numbers. They are diagnostic measurements only. The tool neither chooses a threshold nor updates the model. Check the approved opening and marker and use independently reviewed examples before choosing any visibility rule.

## Train and export

From the repository root, use Python 3.12 and an isolated environment. The synthetic check creates 40 artificial color patches in ten sessions. It removes test images and unassessable training images before training. The temporary run is discarded after verifying the model, input vector, calibration count, changed-file rejection and split integrity.

```powershell
python -m venv edge/ml/.venv
$py = 'edge/ml/.venv/Scripts/python.exe'
& $py -m pip install -r edge/ml/requirements.txt
& $py edge/ml/check_training.py
& $py edge/ml/check_training.py --model mobilenet-v1
& $py edge/ml/check_training.py --model mobilenet-v2
& $py edge/ml/check_training.py --model mobilenet-v2 --imagenet
```

For an authorized dataset, place each original in a private directory under its lowercase SHA-256 filename without extension. Keep the original bytes intact. Supply a JSON object mapping **globally unique ROI version IDs** to pixel boxes on the EXIF-oriented frame. For example, `{"demo-roi-1":[8,4,120,96]}` uses left and top inclusive and right and bottom exclusive. The trainer checks the frozen assignment, class coverage, bytes and crop bounds. It needs all three classes in train and validation.

```powershell
& $py edge/ml/train.py private/split-v1.json private/images private/rois.json edge/ml/runs/v2-96-001 --model mobilenet-v2 --imagenet --size 96
```

Use a new output directory for each run. Choose `cnn`, `mobilenet-v1` (width 0.25) or `mobilenet-v2` (width 0.35), and 96 or 128 pixels. The optional `--imagenet` downloads Keras weights for MobileNet, freezes the base for head training and fine-tunes the last 20 layers at a lower learning rate. Without it the network starts from random weights. Only training crops receive augmentation. Validation macro-F1 before abstention selects the best epoch, and lower validation cross-entropy breaks ties. Both final validation reports apply the same **Provisional** confidence cutoff, initially 0.60. Unassessable validation frames remain in the report. The image quality gate is Open and stored as `null` unless you pass **Provisional** limits. For example, `--gate 35,225,12` rejects a resized crop whose mean grayscale is below 35 or above 225, or whose standard deviation is below 12. Choose limits on validation data.

Each private run produces `candidate.keras`, `candidate.tflite`, `ramp.int8` and `report.json`. The report records source and model hashes, settings, split identity, class order, environment, tensor details, operators, float and INT8 validation metrics and a review flag for accuracy loss over two percentage points. Calibration uses every unaugmented assessable training crop. The parity input is an artificial repeating 0–255 RGB byte ramp, normalized and quantized with round-to-nearest-even and INT8 saturation. Compare the board output with the report's expected values after agreeing tolerances. The held-out split stays unused until the release candidate is frozen.

## Compare candidates

Train each candidate from the same split, crop definitions, cutoff and quality gate. Then name a new comparison file and the run folders.

```powershell
& $py edge/ml/compare_candidates.py edge/ml/runs/comparison-001.json edge/ml/runs/v1-96-001 edge/ml/runs/v2-96-001
```

The tool checks each model hash and refuses runs whose split, crops, cutoff or gate differ. It prints float and INT8 accuracy, macro-F1, severe recall, rejection rates and confusion matrices. Rejected severe photos count as missed. Candidates are listed by INT8 macro-F1, then severe recall, then size. The order is a suggestion based on validation data. Memory, latency and energy on the board can change the choice.

## Package a release

```powershell
& $py edge/ml/release.py package edge/ml/runs/v2-96-001 edge/ml/runs/comparison-001.json private/split-v1.json private/images private/rois.json edge/ml/runs/release-001 --scope synthetic
& $py edge/ml/release.py verify edge/ml/runs/release-001
```

Packaging scores the exported model on validation again and stops if the result differs from the training report. Add `--reason "..."` to choose a candidate that was not listed first. Use `--scope study` only for a split prepared from a versioned dataset export.

| File | Contents |
|---|---|
| `model.tflite` | The exact INT8 model |
| `release.json` | Hashes, dataset version, class order, tensor shapes and scales, operators, preprocessing, crops, cutoff, quality gate, environment and validation results |
| `parity.json` | Input checksums and exact INT8 outputs for five artificial inputs, plus the 256-value input lookup used by firmware |
| `training-report.json`, `comparison.json` | Evidence for the choice |

Run `verify` on the receiving computer. It checks every file and repeats the parity outputs. The firmware build still embeds the [practice fixture](../firmware/fixtures/patch-v1.json) only. Keep study releases private because they include site codes and crops.

## Score held-out data once

After freezing the model, cutoff and quality gate, one command scores the test split.

```powershell
& $py edge/ml/release.py held-out edge/ml/runs/release-001 private/split-v1.json private/images private/rois.json
```

It writes `split-v1.held-out.json` beside the split and refuses another run on that split. It also refuses a release without a quality gate. The result shows whether 85% accuracy and 90% severe recall were met. If the model changes afterwards, collect new held-out sessions. Do not delete the record to try again.

`& $py edge/ml/check_release.py` exercises comparison, packaging, tampering and the single held-out score with artificial images.

## Synthetic practice model

[practice.py](practice.py) exercises ESP-17 without any site data. In the ML environment, run the first command to verify the [frozen fixture](../firmware/fixtures/patch-v1.json). The optional second command trains a separate practice copy in a new folder.

```powershell
& edge/ml/.venv/Scripts/python.exe edge/ml/practice.py
& edge/ml/.venv/Scripts/python.exe edge/ml/practice.py --export edge/ml/runs/practice-001
```

The small CNN from `train.candidate` learns three artificial color groups using 24 generated patches, seed 17 and 12 full-batch Adam updates at 0.003. Conversion uses the same patches for INT8 calibration. The fixture maps red, green and blue to the three class indices solely for testing. Gray and the standard byte ramp exercise abstention. The four QVGA color cases have a spatial gradient to test crop and resize. The ramp enters at 96 × 96 and its first 256 quantized bytes form the firmware lookup.

The flatbuffer hash identifies the exact model under test. Training again can yield a different artifact. The default command runs the checked-in bytes through the workstation interpreter and compares the entire reference report before [USB parity testing](../firmware/README.md#check-offline-practice-inference). These outputs cannot establish study accuracy, recall or field readiness.

## Evaluate model decisions

After running the released preprocessing, quality gate and model on every original in the selected split, save one CSV row per frame with columns `image_id,decision`. A decision is a class code, `QUALITY_REJECT` or `LOW_CONF`. Record the evaluated model checksum and keep predictions and reports private.

```powershell
$modelHash = (Get-FileHash private/model.tflite -Algorithm SHA256).Hash
python edge/ml/evaluate_predictions.py private/split-v1.json private/validation.csv --split validation --model-sha256 $modelHash
```

Tune on validation, then use `--split test` with the frozen model and its held-out predictions. The report identifies the model and split manifest and gives a confusion matrix, per-class support, precision, recall, F1, macro-F1 and rejection counts/rates. It includes severe abstentions in severe recall, gives accuracy over all assessable inputs and over accepted assessable inputs, and reports unassessable frames separately. A missing denominator is JSON null. Results are also grouped by site, camera, lighting and water context.

```powershell
python -m unittest discover -s edge/ml -v
```

These checks create synthetic metadata and predictions in a temporary directory. They exercise both commands without image bytes or a trained model.
