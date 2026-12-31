# ESP32-S3 roadmap

Barangay Atlag drainage monitoring · Design 3 · **Baseline 1.0 · 2026-12-21**

**Resume from the [ESP32 handoff](progress-tracker.md#esp32-handoff).** This is the work list for one relocatable ESP32-S3 prototype. The tracker holds the current position, [device QA log](progress-tracker.md#device-qa-log) and [requirement coverage](progress-tracker.md#requirement-coverage).

ESP-01 through ESP-30 preserve the original 30 objectives in five priority groups. The [build plan](build-plan.md) still numbers the whole project. The [software roadmap](software-roadmap.md) tracks the related workstation, backend and dashboard work independently. An ESP number identifies a task here, even when it shares evidence with a different SW number.

## Work order

| Priority | ESP objectives in order | What this group establishes |
|---|---|---|
| [1 · Current board](#priority-1--current-board) | [01 Configurable alert thresholds](#esp-01-configurable-alert-thresholds) · [02 Power interruption recovery](#esp-02-power-interruption-recovery) · [03 Clock accuracy](#esp-03-clock-accuracy) · [04 Camera fault recovery](#esp-04-camera-fault-recovery) · [05 Persistent image storage](#esp-05-persistent-image-storage) · [06 Autonomous monitoring cycle](#esp-06-autonomous-monitoring-cycle) · [07 Board-specific GPIO mapping](#esp-07-board-specific-gpio-mapping) | Settings, recovery, timing and an autonomous bench cycle. Resolve pin conflicts before adding peripherals. |
| [2 · Sensors and power](#priority-2--sensors-and-power) | [08 Ultrasonic sensor integration](#esp-08-ultrasonic-sensor-integration) · [09 Water-level calibration](#esp-09-water-level-calibration) · [10 Water-level change detection](#esp-10-water-level-change-detection) · [11 Energy monitoring](#esp-11-energy-monitoring) · [12 Battery-aware operation](#esp-12-battery-aware-operation) · [13 Solar power integration](#esp-13-solar-power-integration) | Physical water readings, measured consumption and battery behavior. |
| [3 · Edge AI](#priority-3--edge-ai) | [14 Camera positioning and ROI](#esp-14-camera-positioning-and-roi) · [15 Dataset collection](#esp-15-dataset-collection) · [16 Model training and quantization](#esp-16-model-training-and-quantization) · [17 On-device AI inference](#esp-17-on-device-ai-inference) · [18 AI performance evaluation](#esp-18-ai-performance-evaluation) · [19 Sensor fusion](#esp-19-sensor-fusion) | An authorized camera view, a tested INT8 model and offline drainage decisions. |
| [4 · Connectivity and dashboard](#priority-4--connectivity-and-dashboard) | [20 LTE Cat-1 integration](#esp-20-lte-cat-1-integration) · [21 Secure telemetry transmission](#esp-21-secure-telemetry-transmission) · [22 Event image transmission](#esp-22-event-image-transmission) · [23 Offline queue and synchronization](#esp-23-offline-queue-and-synchronization) · [24 Device health reporting](#esp-24-device-health-reporting) · [25 End-to-end integration](#esp-25-end-to-end-integration) | Authenticated LTE delivery of observations, images and health through to the screen. |
| [5 · Prototype validation](#priority-5--prototype-validation) | [26 Three-day battery endurance without solar](#esp-26-three-day-battery-endurance-without-solar) · [27 LTE reliability and data consumption](#esp-27-lte-reliability-and-data-consumption) · [28 Enclosure, temperature and water ingress](#esp-28-enclosure-temperature-and-water-ingress) · [29 Continuous autonomous operation and fault recovery](#esp-29-continuous-autonomous-operation-and-fault-recovery) · [30 Authorized field deployment and evaluation](#esp-30-authorized-field-deployment-and-evaluation) | Measured endurance, reliability and performance at authorized installations. |

## How to preserve progress

1. Follow the numbered order. If hardware, authorization or a decision blocks a check, leave it unchecked. Record the dependency and return point in the handoff. Continue the next independent check without renumbering or dropping work.
2. Check a box only when the tracker links to dated evidence for that check. Record the ESP ID, build items, requirement IDs, branch and commit or artifact, firmware/model/configuration versions, setup, input, procedure, expected and observed results, and remaining limits. Update the checklist and handoff together. Keep credentials, private images and identifying notes out of the log.
3. Mark a milestone **Verified** only when its checks and verification criterion have evidence for the stated scope. Separate workstation, USB bench, integrated hardware and field results. Keep candidate values **Provisional** and unresolved choices **Open**. A missed target stays visible with its measured result.
4. Keep IDs, order and outcomes stable. Record any agreed change to scope or priority in [plan history](#plan-history) with the date, affected IDs and reason. Routine progress only changes checkboxes and the tracker. Record discrepancies with the paper or specifications in the tracker with a proposed resolution.

The [validation plan](../docs/validation-plan.md) owns acceptance targets. The [telemetry contract](../docs/telemetry-contract.md) owns device behavior and the [edge AI specification](../docs/edge-ai-spec.md) owns model evaluation. The priority grouping, camera initialization test in ESP-04 and simulated cycle in ESP-06 are engineering choices. They add no study requirements.

## Priority 1 — Current board

Start with the [dual-USB camera board](../edge/firmware/README.md#esp32-s3-bench-firmware). Previous USB tests used an OV2640 and synthetic sensor data. A controlled power cut and physical disconnection tests require an operator.

### ESP-01 Configurable alert thresholds

Build items 07, 11, 13 · NFR-14 · [SW-02](software-roadmap.md#sw-02-dynamic-configuration-and-simulation)

- [x] Establish the [workstation reference](progress-tracker.md#dynamic-configuration-and-simulation--2026-12-19) with Clear observations at 0 and 900 seconds, 30 cm of a 50 cm reference.
- [x] Replay the same trace on the ESP32-S3 with versioned 50% and 65% Warning thresholds. Log the revision used for each sample.
- [x] Restart, verify retention and try invalid, conflicting and older revisions. Preserve earlier queued records and their original settings.

**Verify** the second reading gives Warning at 50% and Normal at 65% on the same firmware. Rejected edits leave the last valid settings intact. Check the held alert separately. Field provisioning and module replacement remain separate checks.

### ESP-02 Power interruption recovery

Build items 07, 08, 11 · FR-10, NFR-06

- [x] Retain three pending synthetic records across two [watchdog recovery trials](progress-tracker.md#device-qa-log).
- [x] Repeat with a controlled power interruption while a Critical receipt is outstanding. Compare queue identities and bytes before and after power returns.

**Verify** all pending records survive and replay once in storage even after a lost reply. Require fresh valid history before reporting Normal. Test JPEG recovery in ESP-05.

### ESP-03 Clock accuracy

Build items 05, 07 · FR-01, FR-05, FR-07

- [x] Compare [autonomous and PC-assisted camera timestamps](progress-tracker.md#device-qa-log) on USB power. Record the measured drift.
- [x] Repeat across cold starts, timer wakes and available power conditions against an independent clock. Keep original frame times and quantify uncertainty.
- [x] Evaluate synchronization, timestamp retention and matching limits using the [fixed-window rules](../docs/telemetry-contract.md#measurement-and-rule-ownership).

**Verify** early, missing, ambiguous and uncertain samples cannot fabricate a 15-minute change. Keep exact matching as the default. The ±6 s bench allowance remains **Provisional** pending field evidence.

### ESP-04 Camera fault recovery

Build items 05, 07 · FR-02, FR-06, NFR-06

- [ ] Test camera initialization failure and a disconnected camera separately. Record the fault, image validity and decision with synthetic high and low water levels.
- [x] Restore the camera and check automatic recovery on subsequent cycles.

**Verify** valid high water can still trigger Critical. Missing imagery cannot establish Normal. A fresh valid capture clears the camera fault without changing the timestamp of older evidence.

### ESP-05 Persistent image storage

Build item 08 · FR-09, FR-10, NFR-09

- [x] Store an eligible bench JPEG alongside its queued record. Measure capacity and document behavior when space runs out.
- [x] Restart and interrupt power with a photo pending. Exercise separate telemetry and image receipts.

**Verify** the original JPEG bytes, capture time, reason and record identity survive. A telemetry receipt alone cannot delete the pending image.

### ESP-06 Autonomous monitoring cycle

Build items 05, 07, 08 · FR-01, FR-02, FR-06–08

- [x] Exercise [15/5/2-minute timer wakes and camera test patterns](progress-tracker.md#device-qa-log) in a bounded bench run.
- [x] Combine wake, capture, explicitly simulated level and class inputs, local decision, persistent storage and sleep in a repeating cycle.

**Verify** each scheduled cycle leaves one identifiable record and a next wake time without a PC scheduling each capture. Keep all simulated inputs labeled. Physical fusion follows in ESP-19.

### ESP-07 Board-specific GPIO mapping

Build items 05, 08 · FR-02, FR-04, FR-08, FR-11

- [x] Identify [eight conflicts](progress-tracker.md#current-status) between the working camera and the proposed FireBeetle assignments.
- [x] Compare the two photographed headers with a reference pinout and the working driver. [Six provisional GPIOs](../docs/hardware/bench-pins.md) remain after exclusions. The modem UART and power key are unassigned. [USB and host evidence](progress-tracker.md#dual-usb-header-review-and-echo-replay).
- [ ] Confirm the actual PCB revision. Map camera, probe, monitors, modem, switching and power connections against the board documentation and available headers.

**Verify** every proposed peripheral has a compatible supply and nonconflicting signal assignment before connection. Keep the [FireBeetle plan](../docs/hardware/wiring.md) separate and GPIO38 unassigned until the camera and microSD circuits are confirmed.

## Priority 2 — Sensors and power

### ESP-08 Ultrasonic sensor integration

Build items 05, 07 · FR-04, NFR-06

- [x] Compare all 1,024 synthetic five-slot combinations with the workstation reference and replay loss and recovery through USB. [Board results](progress-tracker.md#dual-usb-header-review-and-echo-replay).
- [ ] Confirm the probe revision, mode and signal levels against ESP-07. Record raw echoes at known distances, including blind-zone and out-of-range cases.
- [ ] Exercise outliers, insufficient valid echoes, physical disconnection and recovery.

**Verify** the [provisional five-echo procedure](../docs/telemetry-contract.md#measurement-and-rule-ownership) returns the median with at least three valid echoes. Too few valid echoes produce an unavailable reading and fault.

### ESP-09 Water-level calibration

Build items 05, 14 · FR-04, NFR-03

- [ ] Document the mounting height, site datum, reference height and usable range per installation.
- [ ] Compare paired readings with a physical gauge across still water, ripples, foam and controlled changes. Record bias, repeatability and invalid readings.

**Verify** against the targets of ≤1.5 cm mean absolute error and ≤5% invalid readings. Report whether a 1 cm rise can be distinguished from noise.

### ESP-10 Water-level change detection

Build items 05, 07 · FR-05, FR-06

- [ ] Use timestamped physical levels at 15-, 5- and 2-minute intervals. Compare rises and falls with a reference trace.
- [ ] Exercise missing history, clock loss, restart and relocation.

**Verify** the signed change always spans a supported 15-minute window in the same deployment. Unsupported comparisons stay unavailable.

### ESP-11 Energy monitoring

Build items 05, 08 · FR-11, NFR-08

- [ ] Calibrate load measurements against a reference and log voltage, current and duration during wake, capture and sleep.
- [ ] Add inference, modem and retry phases as hardware becomes available. Measure charging separately.

**Verify** phase totals reconcile with cycle joules and daily Wh within reported uncertainty. Identify unmeasured phases before estimating endurance.

### ESP-12 Battery-aware operation

Build items 05, 07, 08 · FR-07, FR-08, FR-11, NFR-08

- [ ] Compare resting battery readings and discharge behavior with the [provisional power policy](../docs/telemetry-contract.md#scheduling-and-alert-lifecycle).
- [x] Exercise degraded sampling, batching, suspended sends, missing voltage and recovery in the [host rules and workstation queue](progress-tracker.md#battery-recovery--2026-12-31). Verify the same ten-cycle trace in the simulator.
- [ ] Repeat the [deferred alert check across a timer wake](../edge/firmware/README.md#run-the-board-checks) on 0.15.0-bench. Verify measured voltage, persistent buffering and actual transmission recovery with the integrated power supply and modem.

**Verify** the node preserves observed severity, queues readings while transmission is suspended and resumes eligible uploads when power permits.

### ESP-13 Solar power integration

Build items 05, 14 · FR-11, NFR-08, NFR-14

- [x] [Replay synthetic solar measurements](progress-tracker.md#solar-trial-replay--2026-12-31) with independent load and signed battery readings, including an interruption and a missing battery measurement.
- [ ] Confirm the installed panel, charging path and battery configuration. Log charging and load independently through changes in solar input.
- [ ] Compare energy gained and consumed during autonomous operation.

**Verify** the charging trial accounts for changes in battery condition and monitoring interruptions. Keep the no-solar endurance trial separate in ESP-26.

## Priority 3 — Edge AI

Use the same dataset, release identifiers and results as [SW-10](software-roadmap.md#sw-10-dataset-management) and [SW-11](software-roadmap.md#sw-11-model-evaluation-and-release). Record each result once and link it from both checklists where applicable.

### ESP-14 Camera positioning and ROI

Build items 05, 06 · FR-02, NFR-13

- [x] Check timestamped QVGA and VGA color-bar captures and exercise centered bench crops with the camera attached. [USB results](progress-tracker.md#camera-input-preparation).
- [x] Replay centered, shifted and degraded synthetic markers in both crops on the board. [USB results](progress-tracker.md#synthetic-alignment-and-image-quality).
- [x] Check [released crop coordinates and upright frame dimensions](progress-tracker.md#released-camera-crops--2026-12-31) on synthetic workstation inputs.
- [ ] Obtain site authorization. Document the fixed camera pose, reference marker and versioned region of interest (ROI) at each installation.
- [x] Check the crop on a timestamped frame and deliberately misalign a bench fixture. The [physical screen target trial](progress-tracker.md#physical-screen-target-alignment) recorded centered, shifted and restored QVGA views.

**Verify** the intended drainage opening is assessable and identifying details are excluded. Record how a changed view affects validity.

### ESP-15 Dataset collection

Build item 06 · FR-03, NFR-01, NFR-13

- [x] [Rehearse recording quality rejection reasons](progress-tracker.md#quality-rejection-log--2026-12-31) against synthetic final reviews.
- [ ] Agree [collection, retention and review terms](../docs/collection/README.md) before collecting original Barangay Atlag images across sessions and conditions.
- [ ] Record provenance, two independent labels, adjudication and rejection reasons. Freeze the split by session or site.

**Verify** class counts against the [collection targets](../docs/edge-ai-spec.md#image-collection-and-provenance). Keep practice data separate and related frames within one split.

### ESP-16 Model training and quantization

Build item 06 · FR-03, NFR-01, NFR-02

- [x] Rehearse [MobileNetV2 training and INT8 export on generated scenarios](progress-tracker.md#synthetic-mobilenetv2-practice--2026-12-31). Keep this practice model out of field firmware.
- [ ] Train and compare candidates on the approved split. Use training images for INT8 calibration and validation data for selection and cutoffs.
- [ ] Export the versioned model, checksum, preprocessing, class map, quantization parameters and reference vectors.

**Verify** float and INT8 validation results use the same examples. Preserve the held-out set for the frozen candidate in ESP-18.

### ESP-17 On-device AI inference

Build items 06, 07 · FR-03, NFR-02

- [x] Compare the [two synthetic input checksums](progress-tracker.md#camera-input-preparation) against the workstation pipeline and measure preprocessing time with a provisional quantizer.
- [x] Run an [offline practice CNN](progress-tracker.md#offline-practice-inference) with the matching quantizer, check all three synthetic output indices, low confidence, injected rejection and OV2640 color bars. Keep study acceptance separate.
- [ ] Run the exported model offline on the ESP32-S3 with the deployment crop and matching preprocessing.
- [ ] Replay Clear, Partially Blocked, Severely Blocked, low-confidence and unassessable examples.

**Verify** board inputs, classes, scores and rejection decisions match workstation vectors within a documented tolerance. Rejected images supply no class to fusion.

### ESP-18 AI performance evaluation

Build items 06, 14 · NFR-01, NFR-02

- [x] Measure the [practice CNN on USB power](progress-tracker.md#practice-inference-memory-and-latency) with the frame held and released. Compare per-call heap minima, latency and memory recovery across repeated calls.
- [ ] Profile the released model's size, peak RAM and PSRAM, latency distribution and energy with camera buffers active.
- [ ] Evaluate the frozen INT8 candidate once on held-out data. Report confusion matrix, per-class counts, macro-F1 and rejected severe cases.

**Verify** against [release targets](../docs/edge-ai-spec.md#evaluation-and-release-decision) of ≥85% overall accuracy, ≥90% severe recall, ≤3 s per classification and measured memory fit.

### ESP-19 Sensor fusion

Build items 05–07 · FR-03–07, NFR-06

- [x] Combine [practice INT8 outputs and five simulated echoes on the board](progress-tracker.md#offline-practice-fusion). Compare ordered decisions with reference traces. Exercise faults, dark imagery, recovery and accelerated timer wakes without a PC relaying classifications or levels.
- [x] Compare [recovery after Critical](progress-tracker.md#two-minute-recovery-after-critical) at strict two-minute intervals with a trace containing an extra water reference. Field scheduling remains **Open**.
- [ ] Feed the classifier and calibrated probe into the offline rules. Compare decisions with reference traces, including two adjacent non-overlapping rise windows.
- [ ] Repeat missing inputs, escalation, sustained recovery, dark scenes and adaptive wake intervals with the installed sensors and released model.

**Verify** all four conditions and Undetermined follow the ordered rules. Record class, input validity, current condition, held alert and next interval separately.

## Priority 4 — Connectivity and dashboard

### ESP-20 LTE Cat-1 integration

Build items 08, 11 · FR-08, FR-10, NFR-07

- [ ] Confirm carrier compatibility, board connections and modem power requirements. Exercise registration, independent data service and reconnect.
- [ ] Record connection times, retry limits, failures and energy on the actual supply.

**Verify** the board establishes and recovers its LTE connection without a PC relay. Loss of service leaves local monitoring operational.

### ESP-21 Secure telemetry transmission

Build items 08, 09, 11 · FR-08, FR-12, NFR-09, NFR-12

- [ ] Provision a distinct node credential for a controlled deployment. Send compact observations over authenticated HTTPS directly from the board.
- [ ] Test valid and invalid identities, mismatched deployments, storage failure and lost receipts. Keep secrets out of logs.

**Verify** each payload fits 512 bytes. Only a matching durable receipt completes delivery. Rejected requests leave no stored observation.

### ESP-22 Event image transmission

Build items 08, 09, 11 · FR-09, FR-10, NFR-09, NFR-13 · [SW-01](software-roadmap.md#sw-01-evidence-upload-status)

- [x] [Interrupt synthetic JPEG transfer midway](progress-tracker.md#interrupted-image-replay--2026-12-31) and verify that only the complete original appears after retry.
- [ ] Test new alerts, escalation, usable low-confidence images, unusable frames and repeated stable conditions against the [event policy](../docs/telemetry-contract.md#transport-evidence-and-replay).
- [ ] Delay and interrupt eligible JPEG transfers. Check the original capture time, reason, size and record identity on retry.

**Verify** telemetry can appear before its image. Only eligible evidence is delivered to authorized users. Use the **Provisional** 40,000-byte test bound pending agreement on the 40 KB convention.

### ESP-23 Offline queue and synchronization

Build items 08, 09, 11 · FR-08, FR-10, NFR-07

- [x] [Reopen a workstation queue across a simulated relocation](progress-tracker.md#interrupted-image-replay--2026-12-31) with old telemetry and evidence pending.
- [ ] Measure available queue capacity and overflow behavior with real records and images. Test outages, restart, power loss and lost acknowledgements.
- [ ] Restore LTE and replay pending records chronologically. Include a deployment change with older work pending.

**Verify** every buffered part within measured capacity reaches storage once, retains its original deployment and time, and is removed locally only after its own matching receipt.

### ESP-24 Device health reporting

Build items 07, 08, 10, 11 · FR-11, FR-13, FR-14, NFR-06 · [SW-03](software-roadmap.md#sw-03-device-health-and-connectivity)

- [x] [Replay four delivery timelines](progress-tracker.md#health-and-evidence-timing--2027-01-01) through the signed-in Officer and Maintenance screens on the workstation.
- [ ] Report measured battery status, sensor faults, queue depth, link state and expected uploads. Distinguish sampling from transmission schedules.
- [ ] Compare device reports and dashboard health during batching, suspension, outages, backlog delivery and fresh recovery.

**Verify** old readings can restore contact while remaining visibly dated. Missing measurements stay unknown and device faults remain separate from drainage severity.

### ESP-25 End-to-end integration

Build items 08–11 · FR-08–15, NFR-04

- [x] [Check the simulated alert and image timeline](progress-tracker.md#health-and-evidence-timing--2027-01-01) using distinct capture, measurement and receipt times through delayed upload and retry.
- [ ] Trace the same observation from the ESP32-S3 over LTE to PostgreSQL and the signed-in dashboard. Compare identity, values, condition, held alert and image time.
- [ ] Synchronize clocks and measure connected Warning and Critical display times. Repeat with image delay and dropped connectivity.

**Verify** against the ≤60 s decision-to-display target when connected and allowed to send. Report detection delay, outages, power suspension and replay separately.

## Priority 5 — Prototype validation

Use the [validation procedures](../docs/validation-plan.md#test-setup-and-evidence) for the integrated prototype. Report measured results and unmet targets alongside the agreed trial conditions.

### ESP-26 Three-day battery endurance without solar

Build item 14 · FR-11, NFR-08

- [ ] Run at normal cadence for at least 72 hours without solar input. Record initial and final battery condition, daily consumption, missed cycles and any degraded periods.

**Verify** whether the node sustains three days of normal operation. Include measured Wh/day and report the ESP-13 charging trial separately.

### ESP-27 LTE reliability and data consumption

Build items 08, 14 · FR-08–10, NFR-07, NFR-09

- [ ] Count first attempts, successes and recovered records under representative coverage. Measure total modem traffic including images, TLS overhead and retries.

**Verify** against ≥95% first-attempt delivery, 100% chronological recovery within capacity without duplicates and ≤50 MB/month/node on average. Label projections and give the measurement period.

### ESP-28 Enclosure, temperature and water ingress

Build item 14 · NFR-10

- [ ] Inspect the assembled enclosure, optical window, seals and cable glands. Document the ingress test method and log internal temperatures in operation.

**Verify** the evidence against the IP65 target and component temperature ratings. Record limitations of the assembled-unit test and any unresolved protection claim.

### ESP-29 Continuous autonomous operation and fault recovery

Build items 07, 08, 14 · FR-01, FR-10, NFR-05, NFR-06, NFR-14

- [ ] Agree the evaluation period and scheduled-cycle count. Log downtime, failed cycles, watchdog events, sensor faults, power interruptions and reconnects.
- [ ] Demonstrate independent replacement of the camera, probe, modem, battery and panel. Record configuration and calibration checks after each replacement.

**Verify** completed cycles and operational availability each reach ≥95% over the agreed period. Confirm faults are reported, pending records survive and missing history cannot establish Normal.

### ESP-30 Authorized field deployment and evaluation

Build items 14, 15 · NFR-01–14, NFR-16 · [SW-15](software-roadmap.md#sw-15-validation-and-documentation)

- [ ] Confirm site access, field permissions and evidence handling. Install the single prototype, document the deployment, calibrate the probe and confirm the camera view.
- [ ] Compare field results with references and review thresholds with barangay personnel. On relocation, close the old deployment and establish fresh geometry, settings and history.
- [ ] Link device results, limitations and actual costs to the [coverage matrix](progress-tracker.md#requirement-coverage) and [Chapter 3 comparison](../docs/chapter-3-comparison.md).

**Verify** each field observation belongs to the correct installation. Keep past deployments and simulations out of live counts. Identify any missing study evidence and leave dispatch decisions with personnel.

## Plan history

| Date | Version | Decision and reason |
|---|---|---|
| 2026-12-21 | 1.0 | Preserved the 30 objectives and five priority groups from the ESP32 planning review so future sessions resume the same list. ESP-01 follows the recorded next board check. Existing build and SW numbers remain unchanged. |
