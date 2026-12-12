# Node firmware

Items 05, 07 and 08 target one ESP32-S3. Board revision, PSRAM, camera pinout, probe limits, resting battery thresholds and LTE module revision need bench evidence. Attach the deployment's surveyed datum and camera ROI before interpreting readings. Replay the [shared examples](../../contracts/fixtures/) when implementing the offline rules and queue.

## Browser rule adapter

The [simulator](../../dashboard/README.md#device-simulator) uses a small WebAssembly build of the same monitor. The bundled module keeps normal dashboard builds independent of a C++ compiler. After changing the monitor or [adapter](checks/simulator.cpp), run these commands from the repository root with Zig 0.14.1 on PATH. Supply a Zig executable path as the first argument to the Python script if needed. The first command regenerates the asset. Use the second alone to check it without writing.

```powershell
python edge/firmware/checks/build_browser.py
python edge/firmware/checks/build_browser.py --check
node --test dashboard/checks/simulator.test.js
```

## Run the workstation checks

From the repository root, Python 3.12 can replay the [synthetic calibration session](fixtures/calibration-demo.json) with its standard library:

```powershell
python edge/firmware/tools/calibrate.py edge/firmware/fixtures/calibration-demo.json
python -m unittest discover -s edge/firmware/tools -v
```

The [rules check](checks/check_rules.py) builds the [C++17 monitor](core/monitor.cpp) in a temporary directory. Pass a GCC- or Clang-compatible C++ compiler command. For example, with Zig 0.14.1 on PATH:

```powershell
python edge/firmware/checks/check_rules.py zig c++
```

The same command accepts `clang++` or `g++` in place of `zig c++`. The host adapter drives the monitor with the [shared observations](../../contracts/fixtures/observations.json) and additional controlled traces. No model, sensor or modem is needed for these checks.

## Calibration session format

Each JSON file describes one node, deployment and calibration revision. Set `source` to `synthetic`, `bench` or `field` according to the input's origin. Keep actual site notes, images and measurement logs in private storage. Use an opaque `roi_reference` to link the authorized framing record. The fixture's 80 cm mounting height, 50 cm reference height and 25–450 cm usable echo range are **Provisional** examples.

For each reference observation, record the time with UTC offset, a unique ID, surface condition, synchronized staff-gauge height and five echo slots in cm. Use `null` for a timeout. Record mounting and reference heights from the same datum. The replay accepts range endpoints, takes the median of at least three valid echoes and preserves above-reference values. Errors are measured height minus staff height. MAE, RMSE and bias use valid pairs. The invalid percentage uses every attempted observation. Repeatability is the sample standard deviation of valid measurements within each surface/reference group in the session.

The optional load log uses contiguous start/end milliseconds from the same monotonic clock. Split intervals at phase changes. Supply either measured mean load power in mW or a synchronized voltage in V and current in mA. A sampled pair is held constant over that interval. Use short intervals to resolve transients. Document the measurement point, meter, sampling precision and integration boundary with the original trace. The report sums only the recorded span. A wake-to-wake trace includes sleep. Daily consumption and uncertainty need representative measurements.

## Device integration boundary

Create one `atlag::Monitor` per deployment and effective calibration/configuration revision. Feed each new scheduled observation once. Supply height above datum, optional trusted epoch seconds, top class and confidence, image quality, and optional **resting** battery voltage. Missing inputs use empty optionals. The monitor returns the usable class, measured condition, held drainage alert, fixed-window change, interval and a delivery decision. The compact wire format is owned by the [telemetry contract](../../docs/telemetry-contract.md).

The host core retains 32 samples in memory. An exact 15-minute baseline is required. Two adjacent qualifying windows require valid elevated/severe observations at all three endpoints. A lower condition must persist for the configured hold, with at least two supporting observations. Changing the lower target starts a new candidate hold. Unknown clock order excludes a sample from history and timed recovery. Duplicate/out-of-order trusted timestamps are rejected before mutation. Unknown resting voltage yields an explicit unknown power decision. The adapter must resolve it before transmitting. RTC restoration, measured wake timing and sensor/model integration require board checks.

## Workstation outbox

[Outbox](tools/outbox.py) is the item 08 reference implementation. Open one SQLite file per physical or simulated node. Call `capture` once per completed cycle with the v1 fields other than `id`, plus an optional `Frame` containing JPEG bytes and their original capture time. A single transaction allocates a sequence number, saves the bytes and updates event eligibility. Keep this file across process restarts and relocations. A fresh database starts a new sequence and must never replace one already used by that node and deployment.

The caller receives the assigned ID and image outcome. Report an omitted or oversized image even when telemetry succeeds. A full telemetry queue raises `BufferError` while preserving its contents and sequence. The capacity argument counts queued payload bytes, including rejected parts. SQLite pages, metadata, journal space and free space on the volume need separate budgeting. The tests use temporary private files and the generated dashboard JPEG.

Pass the monitor's delivery decision to `replay` and supply a transport that enforces the remaining request deadline. Only `send` opens a session. Use one sender per queue. A permanent payload rejection retains the rejected bytes and lets later records proceed. A credential rejection pauses the session. The [integration check](../../backend/checks/ingest.test.mjs) exercises the outbox, HTTPS ingest and PostgreSQL together. ESP32 flash format and capacity, abrupt power removal, modem timeouts, transmit energy and LTE delivery rates remain **Open**.
