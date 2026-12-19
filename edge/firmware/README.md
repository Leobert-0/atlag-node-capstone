# Node firmware

Items 05, 07, 08 and 11 target one ESP32-S3. The [bench application](main/bench.cpp) runs on the dual-USB camera board. It waits for USB commands. It does not use the probe, model, radio or SD card. Camera previews are separate from synthetic replay. Attach the deployment's surveyed datum and camera ROI before interpreting readings.

## ESP32-S3 bench firmware

The [device QA log](../../context/progress-tracker.md#device-qa-log) records the measured configuration. Use USB-UART at 115200 baud with external peripherals disconnected. The camera uses GPIO 4/5 for SCCB, 15 for XCLK, 6/7/13 for VSYNC/HREF/PCLK and 11/9/8/10/12/18/17/16 for D0–D7. The driver leaves PWDN and RESET unassigned. **Do not use the FireBeetle wiring plan on this board.** Its external pin assignments overlap the [camera](main/camera.cpp).

### Local camera preview

Use a non-sensitive bench target. From the repository root run the [preview](tools/preview.py) with Python 3.12, Tk, pyserial 3.5 and Pillow 12.3.0. This tool requests real frames. The default board checks below use the sensor's test pattern.

```powershell
D:\atlag-idf-bench\idf-env\Scripts\python.exe edge/firmware/tools/preview.py COM5
```

The window displays a succession of single shots. Each request starts the camera, discards five startup frames, checks QVGA decode on the device, stops the driver and transfers one JPEG over USB. The host checks length, CRC32, JPEG markers, dimensions and RGB decode. **Pause** clears the display and stops new requests. Close the window before using the same port for anything else. Add `--check` to verify five frames without opening a window. Neither mode writes images to disk or sends them to the dashboard.

### Run the board checks

With the bench firmware installed, close other serial monitors. From the repository root on the development PC run the following command. Use the current USB-UART port if Windows reassigns it.

```powershell
D:\atlag-idf-bench\idf-env\Scripts\python.exe edge\firmware\checks\check_board.py COM5
```

On another host the [board checks](checks/check_board.py) need Python 3.12 and pyserial 3.5. They run the same seven [rule tests](checks/check_rules.py) as the host, replay the five-echo [calibration fixture](fixtures/calibration-demo.json), test malformed commands, request three camera checks and exercise three five-second deep sleeps. The timer wake restores a checksum-protected synthetic monitor snapshot in RTC memory. Power loss and ordinary resets discard it. The five-second sleep tests use injected timestamps for the 15-minute windows and 30-minute hold.

### Build and install

Use ESP-IDF 5.5.0 and the [component lock](dependencies.lock). From `edge/firmware` in an initialized ESP-IDF shell, use `idf.py set-target esp32s3` on first setup and `idf.py build`. Inspect the [defaults](sdkconfig.defaults) for 16 MB DIO flash and octal PSRAM before flashing. The development PC has an isolated toolchain on D. Its local launcher supplies the target and build directory.

```powershell
Set-Location edge\firmware
python D:\atlag-idf-bench\run_idf.py build
```

To install on the intended bench board, use `idf.py -p COM5 flash` or `python D:\atlag-idf-bench\run_idf.py -p COM5 flash` from that directory. Flashing replaces firmware. The first migration from the retired project included a full chip erase. Routine updates do not require it.

### USB commands

Send ASCII lines ending in LF or CR. Use `STATUS` to check memory, wake cause and whether replay state was restored. Commands operate on bench data only.

| Command | Behavior |
|---|---|
| `CAMERA` | Request the sensor's color bars, discard startup frames, decode one QVGA JPEG into RGB in PSRAM, release buffers and deinitialize. Only diagnostic metadata is printed. |
| `FRAME` | Request one actual scene. Read `ATLAG FRAME <bytes> <crc32-hex>` through LF, then exactly that many binary bytes, at most 40,000. Use the preview client instead of a text terminal. |
| `DEMO` | If the synthetic queue is empty, run the [six fixture inputs](tools/bench_inputs.py) through echo reduction and the rule core. Persist the bounded batch in NVS. Report pending count without replacing unacknowledged data. |
| `PEEK` | Return the first pending compact JSON body or `QUEUE 0`. |
| `ACK` | Used by the [relay](tools/board_relay.py) after a verified HTTPS receipt. Advance only for a matching node, deployment, record ID, part and SHA-256. |
| `RESTART` | Software restart. The fixture queue survives, and the volatile SAMPLE trace starts fresh. |
| `RESET` | Clear synthetic history and restore the 50 cm reference. An optional number overrides the warning percentage for a test. |
| `ECHO 68 67.8 68.2 - 20` | Reduce five synthetic distances using the fixture geometry. A dash denotes a timeout. Returns median distance, height and percent, or `PROBE_INVALID`. |
| `SAMPLE 0 12 CLEAR 3.92 0 0.91` | Supply synthetic seconds, height in cm, class, resting volts, unassessable flag and optional score. Use -1 for unknown time and a dash for unavailable height, class, voltage or score. |
| `SLEEP` | Save the replay state and request one five-second timer wake. |

After `RESET`, the sample above is Undetermined at startup. Repeat at second 900 for Normal. Try `SAMPLE 1200 40 - 3.92 1` for Critical without an image, then `SAMPLE 1320 - - 3.92 1` for Undetermined with a held Critical. Each `ATLAG SYNTHETIC` decision reports condition, held alert, 15-minute change, proposed interval in minutes, degraded power and delivery policy. A dash indicates unavailable or no held alert. The policy word `send` never causes network access in this build.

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

The host core retains 32 samples in memory. An exact 15-minute baseline is required. Two adjacent qualifying windows require valid elevated/severe observations at all three endpoints. A lower condition must persist for the configured hold, with at least two supporting observations. Changing the lower target starts a new candidate hold. Unknown clock order excludes a sample from history and timed recovery. Duplicate/out-of-order trusted timestamps are rejected before mutation. Unknown resting voltage yields an explicit unknown power decision. The adapter must resolve it before transmitting. Short timer wakes restore the bench replay state. Full cadence and sensor/model integration require separate board checks.

## Workstation outbox

The [board queue](main/demo_queue.cpp) is a separate six-record test of flash persistence and acknowledgement handling. It stores one bounded NVS blob and rewrites it as each record is acknowledged. It is restricted to the SIM-01 fixture, with fixed identities and simulated battery, link, class and time inputs. It has no field sequence allocator or image queue. Run the [USB replay](../../backend/README.md#esp32-s3-usb-replay) with a disposable database only.

[Outbox](tools/outbox.py) is the item 08 reference implementation. Open one SQLite file per physical or simulated node. Call `capture` once per completed cycle with the v1 fields other than `id`, plus an optional `Frame` containing JPEG bytes and their original capture time. A single transaction allocates a sequence number, saves the bytes and updates event eligibility. Keep this file across process restarts and relocations. A fresh database starts a new sequence and must never replace one already used by that node and deployment.

The caller receives the assigned ID and image outcome. Report an omitted or oversized image even when telemetry succeeds. A full telemetry queue raises `BufferError` while preserving its contents and sequence. The capacity argument counts queued payload bytes, including rejected parts. SQLite pages, metadata, journal space and free space on the volume need separate budgeting. The tests use temporary private files and the generated dashboard JPEG.

Pass the monitor's delivery decision to `replay` and supply a transport that enforces the remaining request deadline. Only `send` opens a session. Use one sender per queue. A permanent payload rejection retains the rejected bytes and lets later records proceed. A credential rejection pauses the session. The [integration check](../../backend/checks/ingest.test.mjs) exercises the outbox, HTTPS ingest and PostgreSQL together. ESP32 flash format and capacity, abrupt power removal, modem timeouts, transmit energy and LTE delivery rates remain **Open**.
