# Node firmware

Items 05, 06, 07, 08 and 11 target one ESP32-S3. The [bench application](main/bench.cpp) runs on the dual-USB camera board. It waits for USB commands, including a bounded test of autonomous wake timing. The INFER command runs a synthetic practice model only. The probe, radio and SD card stay disabled. Camera previews are separate from synthetic replay. Attach the deployment's surveyed datum and camera ROI before interpreting readings.

## ESP32-S3 bench firmware

The [device QA log](../../context/progress-tracker.md#device-qa-log) records the measured configuration. Use USB-UART at 115200 baud with external peripherals disconnected. The camera uses GPIO 4/5 for SCCB, 15 for XCLK, 6/7/13 for VSYNC/HREF/PCLK and 11/9/8/10/12/18/17/16 for D0–D7. The driver leaves PWDN and RESET unassigned. **Do not use the FireBeetle wiring plan on this board.** Its external pin assignments overlap the [camera](main/camera.cpp).

The [dual-USB header review](../../docs/hardware/bench-pins.md) records the provisional pin budget and outstanding board checks. No external pins are enabled by that plan.

### Check offline sensor fusion

ESP-19 joins the [practice classifier](#check-offline-practice-inference), [five-echo reducer](core/echo.hpp) and [monitor](core/monitor.cpp) on the ESP32-S3. It uses artificial colors, OV2640 color bars and simulated echo distances. These cannot measure drainage conditions. The probe and network stay disabled. Neither operation writes the journal.

Use 0.14.0-bench with the camera attached and both queues empty. From the repository root run the [USB checker](checks/check_fusion.py) with the bench Python. Allow about a minute. It resets volatile replay history and puts the board through five timer sleeps.

```powershell
D:\atlag-idf-bench\idf-env\Scripts\python.exe edge/firmware/checks/check_fusion.py COM5
```

For an interactive trace over USB-UART, send one command per line. The following uses the practice model's Severe index and synthetic levels of 25, 27 and 29 cm. Expect Warning twice, then Critical at 1,800 seconds.

```text
FUSE RESET
FUSE 0 BLUE 55 54.8 55.2 - 20
FUSE 900 BLUE 53 52.8 53.2 - 20
FUSE 1800 BLUE 51 50.8 51.2 - 20
```

- `FUSE RESET` clears the interactive fusion history independently of SAMPLE. Use increasing synthetic seconds or `-` for uncertain time. A boot clears interactive fusion history.
- Choose RED, GREEN, BLUE, GRAY, RAMP or BARS. DARK renders the ESP-14 dark fixture and checks its quality. FAULT injects a missing camera. Both bypass inference. No scene input, supplied class or score is accepted.
- Supply five distances in cm, with `-` for timeout. The [test geometry](fixtures/calibration-demo.json) uses an 80 cm mount, 50 cm reference and at least three echoes within 25–450 cm. The monitor uses exact 900-second comparisons, the default 50% Warning threshold and unknown resting voltage. Journal settings do not apply to this isolated test.
- Each synthetic reply separates image quality, usable class, score in units of 1/256, echo validity, water level, signed 15-minute change, current condition, held alert and next interval. A dash marks an unavailable value or absent alert. Frame times are boot-relative microseconds, independent of the synthetic clock.

`FUSE QUICK` starts six [autonomous steps](main/fusion.cpp) and resets SAMPLE history. Only the inputs are scripted. The board advances the synthetic clock by the interval it selects and schedules one real second per simulated minute. The checker expects start intervals of 15, 15, 5, 5 and 2 seconds, with a provisional 0.75 s USB timing margin. It checks timer wake and restored history after each sleep. The last dark frame should leave Critical held with an Undetermined current condition. Wait for `FUSION DONE` before sending more commands.

The checker also replays two one-hour scenarios using synthetic timestamps. With only two-minute readings, the exact 900-second baseline is missing even after water falls. The second scenario adds a water-only reference at minute 15 and verifies recovery at minutes 30, 45 and 60. See the [scheduling limitation](../../context/progress-tracker.md#two-minute-recovery-after-critical). The checker supplies that extra sample manually. Firmware scheduling remains unchanged.

### Check offline practice inference

ESP-17 uses [patch-v1](fixtures/patch-v1.json), a CNN trained on artificial colors. The class names exercise the planned output order. They have no interpretation as waste measurements. Only synthetic inputs and OV2640 color bars are available for inference. No scene capture, network, journal write or model-driven alert is enabled by this command.

From the root run the [workstation reference](../ml/README.md#synthetic-practice-model) in the ML environment and the [USB check](checks/check_inference.py) in the bench environment. Firmware 0.14.0-bench needs the attached camera for BARS. Run outside timing and recovery trials because the USB checker resets volatile SAMPLE history.

```powershell
edge/ml/.venv/Scripts/python.exe edge/ml/practice.py
D:\atlag-idf-bench\idf-env\Scripts\python.exe edge/firmware/checks/check_inference.py COM5
```

Five rounds compare the model hash, input CRC32 and all three output bytes for each fixed input. Require exact equality for this fixture. The score is the signed softmax byte plus 128, divided by 256. Below the **Provisional** 0.60 cutoff the command reports LOW_CONF with no class. UNASSESSABLE injects a quality rejection before inference. The PC relays each synthetic result to SAMPLE at 0/900/1800 seconds with 12/12/40 cm and a 50 cm reference. High water must still trigger Critical.

The [runtime](main/inference.cpp) constructs a fresh interpreter per command with a 96 KiB PSRAM arena. The [build generator](tools/bench_model.py) embeds the checked-in model and quantization lookup using only the Python standard library. PROFILE and ALIGN retain their original quantizer. INFER uses the model's own quantizer after the same crop and resize. BARS captures QVGA color bars while the arena is allocated, checks bar order and stops the camera before invoking the model. Driver timestamps are boot-relative. Pattern JPEGs can vary between frames.

Report setup, preparation and invocation separately. Preparation includes generating the fixture or capturing the pattern, transforming the input and reading its checksum. Workspace allocation, output formatting and USB transfer are outside these timings. See [measurements and limits](../../context/progress-tracker.md#offline-practice-inference).

### Profile practice inference

Use the USB-powered 0.14.0-bench board with the OV2640 attached. From the repository root run the [ESP-18 checker](checks/check_performance.py) with the existing bench Python. Allow about a minute per run. The checker uses generated inputs and camera color bars only. It does not reset the board, submit SAMPLE observations, read scenes or write the queues.

```powershell
D:\atlag-idf-bench\idf-env\Scripts\python.exe edge/firmware/checks/check_performance.py COM5 --rounds 25
```

Each round measures the five [practice references](fixtures/patch-v1.json) and two QVGA camera paths. BARS stops the camera before inference. BARS_HELD invokes the same model while the selected frame is still checked out. Both check RGB bar order and return the frame to the driver. The checker alternates the camera order, checks timestamps and requires the same exact output bytes as ESP-17 on the five deterministic inputs. Camera frames can vary. The first round (index 0) warms up both paths. Keep its readings separate when repeating after a restart.

Each MEASURE reply adds boot-relative microseconds and two comma-separated lists of byte counts to the PRACTICE reply.

| Field | Interpretation |
|---|---|
| `start_us`, `end_us` | From before workspace allocation through interpreter destruction and workspace release, including camera setup and shutdown when used. Excludes the two-tick cleanup wait, reporting and USB transfer. |
| `frame_us`, `release_us` | Driver timestamp and the start of frame cleanup, both zero for generated inputs. The held case requires Invoke to finish before cleanup. |
| `invoke_at_us`, `invoke_us` | Start timestamp and duration of the single interpreter call. Compare these separately from total time. |
| `ram`, `psram` | Internal and external byte-addressable heaps. Six values each give free bytes before allocation, just before Invoke, minimum free during monitoring, free after cleanup, then the largest free block before and after. |
| `arena`, `stack_free` | Bytes used inside the reserved 96 KiB PSRAM arena and the main task's minimum free stack since task start. The arena is already included in the workspace. |

After warm-up each pool's free bytes and largest block must match the baseline before and after every measured call. A change warrants investigation. The checker reports minimum, median, nearest-rank p95 and maximum times per input. Peak additional heap use is the pre-call free space minus the monitored minimum. [ESP-IDF 5.5 heap monitoring](https://docs.espressif.com/projects/esp-idf/en/v5.5/esp32s3/api-reference/system/mem_alloc.html) sums per-region low points that can occur at different times. Treat the result as a conservative estimate including concurrent activity and monitoring overhead. It excludes static allocations. Keep the two heaps separate.

See the [measured results](../../context/progress-tracker.md#practice-inference-memory-and-latency). These bounded runs cannot establish long-term stability, field accuracy, energy or release performance.

### Check camera input preparation

Use 0.14.0-bench with the camera attached. The [checker](checks/check_vision.py) uses the [training environment](../ml/README.md) for the first command and the USB environment with pyserial and Pillow for the second. From the repository root run

```powershell
edge/ml/.venv/Scripts/python.exe edge/firmware/checks/check_vision.py --reference
D:\atlag-idf-bench\idf-env\Scripts\python.exe edge/firmware/checks/check_vision.py COM5
```

The first command generates two synthetic RGB images in a temporary directory and checks the training code against fixed tensor checksums. The second alternates five QVGA and five VGA captures of the OV2640 color bars. It checks frame timestamps, dimensions, RGB order, timings and the journal. Only diagnostics cross USB. It never requests a scene preview.

The [bench transform](core/bench_vision.hpp) uses **Provisional** centered crops with exclusive right and bottom edges. QVGA uses (64, 24, 256, 216) and VGA uses (128, 48, 512, 432). Both produce 96 × 96 RGB using bilinear downsampling. The test patterns and synthetic inputs use an INT8 scale of 1/128 with zero point 0. Replace these settings with the authorized ROI and exported model parameters before assessing inference.

Each board reply includes two CRC32 values. `pattern` comes from the decoded color bars and can vary between captures. `reference` comes from regenerating the same synthetic RGB input in RAM after camera shutdown. Compare that checksum with the training result. The reported total spans camera initialization through shutdown. It excludes the initial workspace allocation, synthetic comparison and USB transfer. Free PSRAM is sampled before JPEG decode. See the [measurements and limits](../../context/progress-tracker.md#camera-input-preparation).

### Check camera alignment

ESP-14 uses a square screen target with a white opening. The [diagnostic](core/bench_alignment.hpp) checks the fixed center crop above. Its **Provisional** settings apply only to this marker and quantizer. It cannot assess a drainage scene or establish camera pose at a site.

Run the [synthetic check](checks/check_alignment.py) from the repository root with 0.14.0-bench and the USB environment. It renders full RGB frames in board RAM without starting the camera. It resets volatile SAMPLE history, relays each result to the board as the unassessable flag alongside a simulated Clear score of 0.91, and checks steady low water, high water and a fall with Critical held. No journal writes or wire fields are involved.

```powershell
D:\atlag-idf-bench\idf-env\Scripts\python.exe edge/firmware/checks/check_alignment.py COM5
```

**Physical trial with an operator** · Close other serial clients. With the OV2640 attached, run the next command only when ready to aim at the non-identifying target. It opens a full-screen Tk window. Each click on **Capture one frame** requests a single measurement after five startup frames. Only diagnostics cross USB for this measurement.

For help aiming, **Preview once on PC** optionally requests a separate local JPEG over USB. Match the outer edge of the black square to the green outline and keep the cyan crop boundary on white. Click again for a fresh view. The preview clears before each measurement and never counts as a test frame. Neither action saves images, runs classification or uploads data.

```powershell
D:\atlag-idf-bench\idf-env\Scripts\python.exe edge/firmware/checks/check_alignment.py COM5 --target
```

1. Hold the camera parallel to the screen. Fill the view with the square and its plain white surround. Keep text, people and reflections outside the view. Aim for a reported size near 48 × 48 and offset near zero. Move closer for a larger square. Capture until ALIGNED.
2. Move the camera sideways about a quarter of the square's width, keeping the whole marker visible. Capture again. Require SHIFTED. A clipped target or blur does not count.
3. Return to center and capture again. Require ALIGNED. Press Esc to finish. Record the diagnostic lines, physical movements and any failed attempts in the tracker. A retry must use a new frame. Restart the trial if the board resets.

The diagnostic measures position in the 96 × 96 crop. It checks the lower and upper 5% luma tails for darkness, excess brightness and low contrast. It compares the observed mask with a square ring 36–60 pixels across, checks edge strength for blur and allows up to five pixels of displacement on each axis. It never moves the crop to follow the target. Screen glare, tilt, noise or missing white margins can affect the result. A physical trial and authorized deployment framing remain separate checks.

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

Use 0.15.0-bench, Python 3.12 and pyserial 3.5 for the [board checks](checks/check_board.py). They run the same [rule tests](checks/check_rules.py) as the host, replay the five-echo [calibration fixture](fixtures/calibration-demo.json), test malformed commands, check camera timestamps and exercise five five-second deep sleeps. A timer wake restores a checksum-protected synthetic monitor snapshot in RTC memory. Other resets start fresh. The short sleeps use injected timestamps for the 15-minute windows and 30-minute hold. One sleep separates a deferred Critical alert from a Normal observation at 3.60 V. Expect a send decision on wake and routine batching on the next Normal observation. A final software restart and nine seconds of UART silence check that an idle board stays responsive.

For ESP-08 preparation the same command compares 1,024 five-slot combinations with the [Python median reference](tools/calibrate.py). Each slot can contain its assigned valid distance, a timeout, 24.99 cm or 450.01 cm. A separate eight-step replay passes the board's `ECHO` output back to `SAMPLE` over USB. It checks a 1 cm rise, Critical, lost echoes, a missing baseline and a 30-minute hold. All distances, times, classes and voltages in these two cases are synthetic. No probe is required.

### Test settings, camera recovery and the persistent queue

On the USB-powered 0.14.0-bench board with OV2640 attached, run the [journal check](checks/check_journal.py) from the root with pyserial 3.5 and Pillow 12.3.0. Allow about 40 seconds.

```powershell
D:\atlag-idf-bench\idf-env\Scripts\python.exe edge/firmware/checks/check_journal.py COM5
```

The check stops if another trial has pending parts. It uses only synthetic levels, Clear at 0.91, a 50 cm reference and 3.92 V. A decoded color bar permits the simulated class. There is no classifier, scene capture, field timestamp or upload. The [local journal](main/journal.cpp) is separate from the six-record SIM-01 HTTPS replay and the legacy `RESET`/`SAMPLE` experiments.

| USB command | Scope and expected result |
|---|---|
| `JOURNAL` and `ROW 0` | Read the settings, queue counts, pending photo ID and last allocated sequence, then the oldest pending record. Rows use zero-based offsets. |
| `APPLY 1 65` | Example for revision 0. Apply a higher revision (through 2147483647) and an integer Warning level of 1–79%. Critical stays at 80%. Identical retries succeed without restarting recovery. Rejected edits leave earlier settings and rows intact. |
| `LOG 0 30 CLEAR` | Append a record with synthetic seconds and cm. Use increasing times in the same boot. `RESTART` clears volatile history and keeps settings, sequence, rows and any JPEG. The test compares seconds 0 and 900 before and after changing 50% to 65%, then returns to 50% with a newer revision. |
| `LOG 900 12 INIT_FAIL` and `LOG 1800 12 PATTERN` | Inject a camera initialization error at the driver call or try a fresh pattern. An unavailable image withholds the class. Actual disconnection is a separate operator test. |
| `RUN QUICK` | Require four free rows. Capture four patterns with synthetic levels 12, 30, 40 and 12 cm. The board schedules three timer sleeps with eight-second start targets and a provisional 640 ms restart allowance. `sec` follows the monitor's simulated `next_min`. `target_s=0` ends the run. `frame_us` is relative to that record's boot. |
| `PHOTO` | Read the saved parent metadata and binary JPEG. Use the Python reader. Never redirect image bytes to a log. |
| `CONFIRM telemetry <id> <sha256>` and `CONFIRM evidence <id> <sha256>` | Simulate local receipts for the oldest exact ASCII row (from `SIM` through the final field, excluding newline) and its original JPEG bytes respectively. Only confirm the photo after its parent. The checker compares content in memory and acknowledges its own test data. |

**Provisional capacity** · Eight local rows and one pattern JPEG up to 8,192 bytes on the existing NVS partition. A ninth row is rejected before history advances. A new alert or escalation can claim an empty image slot. A second eligible frame reports `FULL` and leaves the first intact. Oversize and image-write failures are recorded separately when telemetry storage succeeds. A storage error can stop the run. Inspect the journal before retrying. The board writes the pattern before publishing its metadata, so an interrupted write can leave unreferenced bytes until the next pattern replaces them. Field capacity, retention, power interruption and durable server receipts need separate trials.

### Test physical camera recovery

Use the [ESP-04 check](checks/check_camera_recovery.py) with the USB-powered 0.14.0-bench board, removable OV2640, pyserial 3.5 and Pillow. Keep the same PowerShell session, COM port and comparison path for all phases. Start with the camera attached, an empty local journal and a 50% Warning threshold. From the repository root run

```powershell
$benchPython = 'D:\atlag-idf-bench\idf-env\Scripts\python.exe'
$check = 'edge/firmware/checks/check_camera_recovery.py'
$comparison = Join-Path $env:TEMP ("atlag-camera-" + [guid]::NewGuid() + ".json")
& $benchPython $check COM5 prepare $comparison
```

The first phase runs the injected error control and leaves one Critical test-pattern JPEG pending. Only metadata, the JPEG digest and synthetic rows go to local comparison files. Wait for the command to finish before changing the hardware.

**Attached control** · To keep the camera attached, run `& $benchPython $check COM5 injected $comparison` after `prepare`. The script checks the pending JPEG, restarts once for fresh history and simulates four initialization failures. Three subsequent pattern requests use the real driver on the same boot. Expect fresh Normal decisions with Critical held twice, then released after 1800 simulated seconds. This finishes the attached trial and acknowledges its data. Start a new `prepare` with a new path for a later physical test.

**Physical trial** · After a separate `prepare`, follow these steps with the operator.

1. Remove USB and all other power. Note the cable orientation. Detach the removable camera only if you can identify and release the connector without force. Reconnect USB with the camera detached, then run `& $benchPython $check COM5 detached $comparison`.
2. After the detached checks finish, remove all power again. Restore the camera in the original orientation and reconnect USB. Run `& $benchPython $check COM5 restored $comparison`.

The detached phase uses real pattern requests for synthetic 12/12/40/12 cm observations at 0/900/1800/2700 s. Require CAM_FAULT with no class or frame timestamp. Steady low water stays Undetermined even with a valid zero change. High water produces Critical. The subsequent fall leaves Critical held. On the next power-on boot, two fresh patterns must clear the camera fault. The synthetic 12 cm observations start Undetermined and reach Normal only after a new 900 s pair. History and held alerts in this bench trace are volatile across power loss.

The checker compares the earlier JPEG, parent record and capture timestamp through each stage. It acknowledges its seven test rows and the original image separately after verification. If a phase fails, inspect `JOURNAL` and `ROW` before repeating it. Retain the comparison files until verification finishes.

### Test watchdog recovery

The ESP-IDF task watchdog monitors both idle tasks and the main bench task. The main loop services it between commands and polls the UART every 250 ms while idle. The **Provisional** eight-second timeout allows for camera setup and serial transfer. Keep the ESP-IDF startup watchdog and automatic panic reboot enabled as in [sdkconfig.defaults](sdkconfig.defaults).

Use the [opt-in USB replay test](../../backend/README.md#esp32-s3-usb-replay) to stall the main task with three synthetic records pending. Expect an ESP-IDF watchdog panic and automatic reboot. The relay waits for the boot message without requesting a restart. It checks the reset cause, the loss and rebuilding of the synthetic baseline, and the unchanged pending Critical record before retrying delivery. The reported elapsed time includes boot and USB transport. This test leaves power connected throughout.

### Test USB power interruption

Use 0.14.0-bench on the USB-only ESP32-S3, the [loopback replay prerequisites](../../backend/README.md#esp32-s3-usb-replay) and a free USB-UART port. Start with both queues empty. Run from the root. The optional [photo check](checks/check_power_photo.py) uses the attached OV2640 and Pillow. It stores only synthetic metadata and a digest in a new comparison file. Omit the two photo commands for telemetry alone.

```powershell
$env:PYTHON = 'D:\atlag-idf-bench\idf-env\Scripts\python.exe'
$env:ATLAG_BOARD_PORT = 'COM5'
$env:ATLAG_BOARD_POWER_CUT = '1'
$comparison = Join-Path $env:TEMP ("atlag-pattern-" + [guid]::NewGuid() + ".json")
try {
    & $env:PYTHON edge/firmware/checks/check_power_photo.py COM5 prepare $comparison
    if ($LASTEXITCODE) { throw "Check the journal before continuing" }
    node --test backend/checks/board.test.mjs
    if ($LASTEXITCODE) { throw "Inspect pending work before retrying" }
    & $env:PYTHON edge/firmware/checks/check_power_photo.py COM5 verify $comparison
} finally {
    Remove-Item Env:ATLAG_BOARD_PORT, Env:ATLAG_BOARD_POWER_CUT
}
```

Leave the watchdog option off. Wait for **READY** after the server commits SIM-01 record 000004 and the relay closes the serial port. Unplug USB power for ten seconds, then reconnect to the same port. Keep the camera attached. Confirm the board lost power and record the boot cause. The PC measures port absence, which includes re-enumeration. A port change alone cannot prove loss of supply. The test expects fresh history and a power-on or brownout report.

The relay snapshots 000004–000006 on both sides of the cut, compares the original bytes, and retries Critical before advancing. The low reading at 1800 synthetic seconds must be Undetermined, then Normal at 2700. Expect six unique stored observations and two transitions after two passes. The optional local photo check compares its own parent row, time, reason and digest before acknowledging telemetry and evidence separately. The synthetic image never enters PostgreSQL. This trial interrupts power between committed writes. A cut during a flash write and LTE delivery require separate evidence.

### Measure start-to-start timing

Keep the PC awake and the board powered throughout. Run the [timing check](checks/check_cadence.py) from the repository root. The three commands take about 25 seconds, 45 minutes and 32 minutes respectively. The adaptive test supports 0.4.0-bench through 0.14.0-bench.

```powershell
D:\atlag-idf-bench\idf-env\Scripts\python.exe edge\firmware\checks\check_cadence.py COM5
D:\atlag-idf-bench\idf-env\Scripts\python.exe edge\firmware\checks\check_cadence.py COM5 --full
D:\atlag-idf-bench\idf-env\Scripts\python.exe edge\firmware\checks\check_cadence.py COM5 --adaptive
```

The script requests a software restart and checks for fresh history. Each cycle decodes an OV2640 color-bar JPEG and evaluates five synthetic echoes with Clear, score 0.91 and 3.92 V. The camera pattern tests capture and decode only. No image or telemetry enters the queue.

Quick and full modes repeat the first [synthetic echo set](fixtures/calibration-demo.json) at four exact synthetic 900 s steps starting at second zero. Expect Undetermined on the first cycle, then Normal on the next three.

Adaptive mode uses six synthetic levels of 12, 25, 26, 27, 40 and 12 cm at minutes 0, 15, 20, 25, 30 and 32. The monitor selects the real sleep schedule. Expect startup, three Warnings, Critical, then Undetermined with Critical held because the final reading lacks a baseline. After the run the PC replays the same levels on the device using measured elapsed seconds rounded from the first start. Compare exact matching with the [provisional drift test](../../docs/telemetry-contract.md#measurement-and-rule-ownership). Version 0.5.0-bench repeats the drift test with elapsed microseconds to expose rounding differences. A match at cycles 2 or 5 yields +13 or +15 cm respectively. All other cycles lack a 15-minute pair. The script resets the monitor when finished.

`target_s` is the planned interval from the current start to the next start, with zero marking the final cycle. Full mode uses the monitor's 15-minute decision. Quick mode overrides the timer to eight seconds. The board subtracts measured active time and a **Provisional** 640 ms boot and serial allowance before sleeping. The PC uses a monotonic performance counter at receipt of each START marker. Report all intervals and signed errors, which include USB and host scheduling jitter. The script flags deviations over 5% or one second, whichever is larger, as a bench diagnostic. Field tolerance remains **Open**.

Only a timer wake with a valid RTC checksum resumes the run. The board clears the test history and returns to command mode after the final cycle. Closing the serial client stops logging. To interrupt the board's run early, use the board reset button.

### Compare synchronized camera timestamps

Use 0.5.0-bench through 0.14.0-bench and keep the PC awake. From the root run the [USB clock check](checks/check_sync.py) first at eight-second intervals, then at two real 15-minute intervals. The PC sets fixed deadlines for this experiment even if the synthetic condition calls for a shorter interval.

```powershell
D:\atlag-idf-bench\idf-env\Scripts\python.exe -m unittest discover -s edge/firmware/checks -v
D:\atlag-idf-bench\idf-env\Scripts\python.exe edge/firmware/checks/check_sync.py COM5
D:\atlag-idf-bench\idf-env\Scripts\python.exe edge/firmware/checks/check_sync.py COM5 --full
```

After a software restart the PC requests three color-bar captures. Between them the board sleeps for 5 or 880 s and restores its synthetic history. The remaining time allows the host to request capture on the original schedule. A positive `wake_lead_us` means the PC received the wake message before the next deadline. This experiment includes powered waiting. It does not measure autonomous accuracy, energy, UTC synchronization or physical water level.

For each capture, five CLOCK exchanges before and five after bracket the relationship between the board's new boot timer and the PC performance counter. STAMP reports the camera driver's timestamp for the first DMA buffer of the selected QVGA frame, in microseconds since boot. The script intersects the possible timer offsets, rejects disjoint bounds or a width above 50 ms, and uses the midpoint. The printed USB radius covers transport uncertainty under the assumption that relative clock offset is constant during one capture. It excludes oscillator calibration and sensor exposure uncertainty.

The script adds both frame radii to the absolute interval error before checking the **Provisional** ±6 s limit (±1 s for the short control). It submits elapsed frame microseconds and synthetic levels of 12, 13 and 12 cm to the board. In the full run expect Undetermined, Warning at +1 cm, then Normal at −1 cm with Warning held. The short control has no 15-minute baseline. A successful run restores exact matching. If interrupted, reset the board before continuing.

### Measure autonomous camera timing

On 0.6.0-bench through 0.14.0-bench, run the [autonomous check](checks/check_autonomous.py) from the root. Keep the board powered and the PC awake for logging. The two short controls take about 25 seconds each. The full run takes about 31 minutes.

```powershell
D:\atlag-idf-bench\idf-env\Scripts\python.exe edge/firmware/checks/check_autonomous.py COM5 --passive
D:\atlag-idf-bench\idf-env\Scripts\python.exe edge/firmware/checks/check_autonomous.py COM5
D:\atlag-idf-bench\idf-env\Scripts\python.exe edge/firmware/checks/check_autonomous.py COM5 --full
```

For the ESP-03 cold-start comparison, have the operator disconnect USB power and reconnect to the same port with no other supply. Confirm the operator's action and run the following command before any test that restarts the board. Repeat from a separate power-on boot for each independent trial. Keep USB connected and the PC awake until all three frames finish.

```powershell
D:\atlag-idf-bench\idf-env\Scripts\python.exe -u edge/firmware/checks/check_autonomous.py COM5 --full --power-on
```

`--power-on` checks for `reset=power_on` with fresh history and skips the software restart. It logs the pre-arm uptime so a board that has been powered for several minutes is distinguishable from one that just started. The boot flag alone does not establish a physical power cut. Without the option the script requests a software restart. Use the short control without `--full` to test the procedure separately.

One AUTO command arms the [board](main/autonomous.cpp). A 5 s or 60 s settling sleep puts the first capture on a timer wake just like the following two. Each wake opens two fixed 250 ms windows for CLOCK queries, one before and one after the OV2640 color-bar check. Capture proceeds independently of the PC. The board carries the first frame's time and monitor snapshot across timer sleeps. It adjusts the sleep request for elapsed work, the observed delay from the application wake marker to the frame and a **Provisional** 640 ms allowance for restart and serial output.

The board uses its RTC-backed system clock and the driver's boot-relative frame timestamps to evaluate the same synthetic 12/13/12 cm trace as the PC-assisted test. Both targets are fixed offsets from frame one, 8/16 s in the control or 900/1800 s in the full run. The fixed experiment continues through a Warning. The board clears synthetic history and restores exact matching after three frames. No telemetry or images are queued. The trial provides no UTC or energy measurement.

In passive mode the host only listens after arming. In measured mode CLOCK exchanges use the [same USB comparison](#compare-synchronized-camera-timestamps) as the PC-assisted run. Compare the board's `rtc_gap_us` with the independent `frame_gap_us`. The USB timing range can lie inside, outside or across the provisional limit. A range crossing the boundary is uncertain. The checker reports midpoint agreement and a second comparison that withholds a change unless the full USB interval fits the provisional window. Successful completion verifies the protocol and rule decisions against the board's clock. Inspect the reference results before judging timing accuracy.

Keep the log for each run. It includes the boot-relative wake, camera start, frame and end times, the independent PC frame estimate and radius, and all ten clock exchanges per measured frame. Each triple gives the PC send time, board clock and PC receive time in µs. The PC counter has no UTC origin. Subtract estimates within a run only. Add the two endpoint radii for each difference. For the full span use frames 1 and 3, since the shared middle timestamp cancels. Compare the span error with the individual interval errors, especially when both intervals drift in the same direction.

### Build and install

Use ESP-IDF 5.5.0 and the [component lock](dependencies.lock). From `edge/firmware` in an initialized ESP-IDF shell, use `idf.py set-target esp32s3` on first setup and `idf.py build`. Inspect the [defaults](sdkconfig.defaults) for 16 MB DIO flash and octal PSRAM before flashing. The development PC has an isolated toolchain on D. Its local launcher supplies the target and build directory.

```powershell
Set-Location edge\firmware
python D:\atlag-idf-bench\run_idf.py build
```

To install on the intended bench board, use `idf.py -p COM5 flash` or `python D:\atlag-idf-bench\run_idf.py -p COM5 flash` from that directory. Flashing replaces firmware. The first migration from the retired project included a full chip erase. Routine updates do not require it.

### USB commands

Send ASCII lines ending in LF or CR. Use `STATUS` to check memory, reset reason, watchdog timeout, wake cause and whether replay state was restored. Commands operate on bench data only.

| Command | Behavior |
|---|---|
| `CAMERA` | Request the sensor's color bars, discard startup frames, decode one QVGA JPEG into RGB in PSRAM, release buffers and deinitialize. Only diagnostic metadata is printed. |
| `PROFILE QVGA` / `PROFILE VGA` | [Check camera input preparation](#check-camera-input-preparation) on a 320 × 240 or 640 × 480 test pattern and a synthetic RGB reference. No model, class or queue write. |
| `INFER RED` | [Offline practice inference](#check-offline-practice-inference). Sources are RED, GREEN, BLUE, GRAY, RAMP, UNASSESSABLE and BARS. Replies are labeled PRACTICE. |
| `MEASURE BARS_HELD` | [Profile practice inference](#profile-practice-inference) with a camera frame held through Invoke. Also accepts BARS or one of RED, GREEN, BLUE, GRAY and RAMP. |
| `ALIGN QVGA CENTER` / `ALIGN VGA RIGHT` | [Check alignment](#check-camera-alignment) with a synthetic source from `TRIALS`. The board reports `frame_us=0`. Only the explicit source `TARGET` uses a real scene and returns a boot-relative driver timestamp. |
| `CLOCK` / `STAMP` | Read microseconds since boot or capture a color-bar frame and return camera start, driver frame and end timestamps. No JPEG leaves the board. |
| `FRAME` | Request one actual scene. Read `ATLAG FRAME <bytes> <crc32-hex>` through LF, then exactly that many binary bytes, at most 40,000. Use the preview client instead of a text terminal. |
| `DEMO` | If the synthetic queue is empty, run the [six fixture inputs](tools/bench_inputs.py) through echo reduction and the rule core. Persist the bounded batch in NVS. Report pending count without replacing unacknowledged data. |
| `PEEK` / `PEEK 0` | Bare command returns the first pending compact JSON body or `QUEUE 0`. Version 0.9 also accepts a zero-based single-digit offset into the pending records without advancing the queue. Invalid or missing rows are rejected. |
| `ACK` | Used by the [relay](tools/board_relay.py) after a verified HTTPS receipt. Advance only for a matching node, deployment, record ID, part and SHA-256. |
| `RESTART` | Software restart. The fixture queue survives, and the volatile SAMPLE trace starts fresh. |
| `STALL WATCHDOG` | Deliberately suspend the main task once. Expect automatic reboot with `reset=task_wdt` and fresh replay history. A return to the same task reports `WATCHDOG FAIL`. |
| `RESET` | Clear synthetic history and restore exact matching and the 50 cm reference. An optional number overrides the warning percentage for a test. |
| `RESET DRIFT` | Start a new SAMPLE trace with **Provisional** ±6 s matching. Timer sleep preserves the setting. RESET, RESTART and CADENCE restore exact matching. |
| `ECHO 68 67.8 68.2 - 20` | Reduce five synthetic distances using the fixture geometry. A dash denotes a timeout. Returns median distance, height and percent, or `PROBE_INVALID`. |
| `SAMPLE 0 12 CLEAR 3.92 0 0.91` | Supply synthetic seconds, height in cm, class, resting volts, unassessable flag and optional score. Use -1 for unknown time and a dash for unavailable height, class, voltage or score. |
| `SAMPLE_US 893615000 13 CLEAR 3.92 0 0.91` | Same fields with integer microseconds for the first argument. Use one time origin for the whole trace. |
| `SLEEP` | Save the replay state and request one five-second timer wake. |
| `SLEEP SYNC` | Save the replay state, request one 880 s sleep and wait for USB commands after waking. |
| `AUTO QUICK` / `AUTO FULL` | Schedule [three autonomous camera checks](#measure-autonomous-camera-timing) with synthetic levels and provisional drift matching. |
| `CADENCE QUICK` / `CADENCE FULL` | Reset synthetic history and [measure four cycle starts](#measure-start-to-start-timing) with 8 s or 15 min targets. |
| `CADENCE ADAPTIVE` | Run six cycles with 15/5/5/5/2-minute sleep targets. Use the timing script above for the subsequent measured-time comparison. |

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

## Replay a solar trial without hardware

From the repository root run `python edge/firmware/tools/solar.py edge/firmware/fixtures/solar-demo.json`. The synthetic 900 s trace gives 306 J at the panel, 23.55 J at the load and 235 J entering and 12.9 J leaving the pack. The first 10 s illustrate discharge even with bright sun.

Use one file per configuration and continuous recording. Keep meter details, uncertainty, battery condition before and after, and the start time with the private trial record. Follow the [measurement boundaries](../../docs/hardware/wiring.md). Use the load log format above with synchronized interval means for panel input to the charger (`mean_panel_mw`) and independent signed battery terminal power (`mean_pack_mw`, positive into the pack). Use `null` without a pack reading. Any missing pack interval withholds the whole pack total. Terminal energy alone cannot establish stored charge or runtime.

Split intervals at changes of phase, battery power direction, solar conditions (`sun`) and monitoring status (`normal`, `degraded` or `interrupted`). Keep metering through monitoring interruptions. A gap in metering requires separate traces. Run the ESP-26 no-solar endurance trial separately.

## Replay battery recovery without hardware

The rule checks and dashboard simulator tests use the same [ten synthetic readings](fixtures/power-recovery.json). At minute 60, a resting voltage of 3.59 V prevents the Warning upload. Water reaches Critical at minute 65. At minute 75 the voltage reaches 3.60 V and the measured condition becomes Normal with Critical still held. Expect a send opportunity for five queued readings. The next two Normal readings batch as usual.

The rule test feeds the decisions into a temporary SQLite outbox and checks both event images after telemetry. The simulator counts telemetry only. The separate missing-voltage test leaves power unknown and exercises no wire conversion. No radio or physical battery participates.

## Device integration boundary

Create one `atlag::Monitor` per deployment and effective calibration/configuration revision. Feed each new scheduled observation once. Supply height above datum, optional trusted epoch seconds, top class and confidence, image quality, and optional **resting** battery voltage. Missing inputs use empty optionals. The monitor returns the usable class, measured condition, held drainage alert, fixed-window change, interval and a delivery decision. The compact wire format is owned by the [telemetry contract](../../docs/telemetry-contract.md).

The host core retains 32 samples in memory. An exact 15-minute baseline is required by default. Two adjacent qualifying windows require valid elevated/severe observations at all three endpoints. A lower condition must persist for the configured hold, with at least two supporting observations. Changing the lower target starts a new candidate hold. Unknown clock order excludes a sample from history and timed recovery. Duplicate/out-of-order trusted timestamps are rejected before mutation. Unknown resting voltage yields an explicit unknown power decision. The adapter must resolve it before transmitting. Timer wakes restore the bench replay state. Adaptive timing with physical sensor and model inputs requires separate board checks.

## Workstation outbox

The [board queue](main/demo_queue.cpp) is a separate six-record test of flash persistence and acknowledgement handling. It stores one bounded NVS blob and rewrites it as each record is acknowledged. It is restricted to the SIM-01 fixture, with fixed identities and simulated battery, link, class and time inputs. It has no field sequence allocator or image queue. Run the [USB replay](../../backend/README.md#esp32-s3-usb-replay) with a disposable database only.

[Outbox](tools/outbox.py) is the item 08 reference implementation. Open one SQLite file per physical or simulated node. Call `capture` once per completed cycle with the v1 fields other than `id`, plus an optional `Frame` containing JPEG bytes and their original capture time. A single transaction allocates a sequence number, saves the bytes and updates event eligibility. Keep this file across process restarts and relocations. A fresh database starts a new sequence and must never replace one already used by that node and deployment.

The caller receives the assigned ID and image outcome. Report an omitted or oversized image even when telemetry succeeds. A full telemetry queue raises `BufferError` while preserving its contents and sequence. The capacity argument counts queued payload bytes, including rejected parts. SQLite pages, metadata, journal space and free space on the volume need separate budgeting. The tests use temporary private files and the generated dashboard JPEG.

Pass the monitor's delivery decision to `replay` and supply a transport that enforces the remaining request deadline. Only `send` opens a session. Use one sender per queue. A permanent payload rejection retains the rejected bytes and lets later records proceed. A credential rejection pauses the session. The [integration check](../../backend/checks/ingest.test.mjs) exercises the outbox, HTTPS ingest and PostgreSQL together. ESP32 flash format and capacity, abrupt power removal, modem timeouts, transmit energy and LTE delivery rates remain **Open**.
