# Progress Tracker

Use this file for the actual state of the Barangay Atlag build. Record measured progress alongside the item numbers in the [build plan](build-plan.md).

---

## Software handoff

Follow the [software roadmap](software-roadmap.md) for the agreed sequence and checklists. Use this section to resume work, and keep dated test results under [Module Status](#module-status). The SW identifiers are independent of the original [build items](build-plan.md).

| Handoff | Current position · 2027-01-01 |
|---|---|
| Active · SW-09 awaiting participants | [Usability and accessibility](software-roadmap.md#sw-09-usability-and-accessibility) · Items 03/04/14, FR-13–17 and NFR-11. [Rendered layout](#chapter-layout-checks--2026-12-31) and [Officer route](#maintenance-alert-review--2026-12-31) checked. Compare live screens visually and time first-time participants separately. |
| Next · Team decisions | The [testing report](../docs/testing-report.md#what-is-needed-to-finish) lists each approval, trial and decision still needed and how to accept it. Update the report with every new result. |
| Documents ready · SW-15 | [Validation and documentation](#validation-and-documentation--2026-12-25) · `feature/validation-and-manuals`. Review the manuals with an Officer, a Maintenance user and an administrator. |
| Rehearsed · SW-14 | [Deployment rehearsal](#deployment-rehearsal--2026-12-25) · `feature/deployment-rehearsal`. Choose hosting, domain, map provider, budget and acceptable data loss, then repeat it on the selected server. |
| Tools verified · SW-11 | [Model comparison and release](#model-comparison-and-release--2026-12-25) · `feature/model-comparison-and-release`. Selecting and evaluating a study model waits for authorized originals. |
| Verified · SW-10 | [Dataset reports and releases](#dataset-reports-and-releases--2026-12-25), [crop checks](#released-camera-crops--2026-12-31) and [quality rejection log](#quality-rejection-log--2026-12-31) on synthetic inputs only. Study collection still needs site authorization. |
| Verified · SW-13 | [Performance and reliability](#performance-and-reliability--2026-12-25) · `feature/performance-and-reliability`. Synthetic load, database restart and restore. Continuous backup belongs to SW-14. |
| Verified · SW-12 | [Automated checks and CI](#automated-checks-and-ci--2026-12-25) · `feature/automated-checks-and-ci` at `a078a2a`. Run `node scripts/verify.mjs --browser` before saving a milestone. The optional hosted training job has not been run. |
| Last verified software | [SW-01/03 health and evidence timing](#health-and-evidence-timing--2027-01-01) · `feature/esp24-25-health-and-evidence-timing`. Earlier [SW-09 Officer route](#maintenance-alert-review--2026-12-31) verified in simulation. |
| Pending policy · SW-08 | [History and CSV](#history-and-csv--2026-12-23) · Synthetic comparison verified on `feature/history-and-csv` at `12dbd06`. Keep signed-in CSV denied until export roles and permitted fields are agreed. Repeat the comparison under the approved access rules. |
| Pending policy · SW-07 | [Privacy and retention](#privacy-and-retention--2026-12-23) · The 30-day monitoring period is Provisional. Agree incident authority, private review, backup expiry and training-copy handling before real data. |
| Pending policy · SW-06 | [Accounts and access](#accounts-and-access--2026-12-23) · Keep forgotten-password recovery disabled. Agree field grants, provisioning, session duration, recovery authority and identity checks before implementation and recovery tests. |
| Pending policy · SW-05 | [Escalation and officer workflow](software-roadmap.md#sw-05-escalation-and-officer-workflow) · Confirm who may escalate, Viewer visibility and when fresh review is required. Recheck all access paths against the agreed rules. |
| Open | [SW-04](software-roadmap.md#sw-04-critical-notifications) needs approved recipients and a channel before integration and an authorized delivery test. Board delivery reports, field power policy, missed-upload limits, LTE timing and availability remain Open. |
| Parallel work · SW-10/11 | [Visibility diagnostics](#visibility-diagnostics--2026-12-31) found no unassessable examples among nine synthetic validation frames. Obtain authorized, independently reviewed usable and obscured views before selecting a gate. [Atlag collection](../docs/collection/README.md) needs site authorization and handling terms. |

At the end of a software session, update the date, active milestone and status, next action, last verified branch and commit or artifact, and unresolved dependencies. Keep prior evidence in the dated log. Record plan changes in the [roadmap history](software-roadmap.md#plan-history).

## ESP32 handoff

Follow the [ESP32 roadmap](esp32-roadmap.md) for the 30 objectives in order. The ESP and SW handoffs track separate work. Use the [device QA log](#device-qa-log) for board measurements and [Module Status](#module-status) for supporting workstation results.

| Handoff | Current position · 2027-01-01 |
|---|---|
| ESP-04 · blocked on physical disconnection | [Camera fault recovery](esp32-roadmap.md#esp-04-camera-fault-recovery) · Items 05/07, FR-02/06 and NFR-06. The [attached control](#camera-recovery-with-injected-failures) passed. Resume with a fresh [prepare, detached and restored trial](../edge/firmware/README.md#test-physical-camera-recovery) when an operator can disconnect the camera with power removed. |
| Clock follow-up | [ESP-03 USB trials](#power-on-clock-comparison) · One long run and one short control from separate power-on boots. Repeat full trials on field supplies when available. Exact matching remains the default. The ±6 s allowance is Provisional. |
| Photo check · verified | [ESP-05](esp32-roadmap.md#esp-05-persistent-image-storage) · [The pattern survived a power cut](#usb-power-interruption) with its identity, time and reason. The original image remained after the parent receipt. Field event storage and delivery remain Open. |
| Earlier board runs | [ESP-04 attached control](#camera-recovery-with-injected-failures), [ESP-02/05](#usb-power-interruption) and [ESP-01/06](#usb-journal-and-recovery) have separate bench evidence. |
| ESP-07 · In progress | [Dual-USB header review](../docs/hardware/bench-pins.md) · Six provisional GPIOs for nine external signals. Obtain the matching PCB schematic/revision or trace nets unpowered. Resolve modem UART, power key and power paths before adding peripherals. |
| ESP-08 · Awaiting probe | [Synthetic echo checks](#dual-usb-header-review-and-echo-replay) passed on COM5. Next identify the groupmate's actual probe revision and mode, check signal levels and complete ESP-07 before connection. Field calibration, clock tolerance, authorized images, model, LTE and power measurements remain Open. |
| ESP-12 · Host verified | [Battery recovery](#battery-recovery--2026-12-31) · 0.15.0-bench built, never flashed in this session. Repeat the synthetic trace and timer wake on the board. Actual voltage, discharge curve, energy, LTE recovery and endurance remain Open. |
| ESP-13 · Workstation only | [Solar trial replay](#solar-trial-replay--2026-12-31) passed with synthetic readings. Confirm installed hardware and record a metered charging trial with battery condition and interruptions. ESP-26 still needs a separate 72-hour run without solar. |
| ESP-14 · Awaiting site authorization | [Physical screen target](#physical-screen-target-alignment) passed on QVGA after [synthetic checks](#synthetic-alignment-and-image-quality) at both resolutions. [Workstation crop checks](#released-camera-crops--2026-12-31) cover released dimensions. Next obtain permission, document the fixed camera pose and reference marker, version the site ROI and confirm the opening is assessable without identifying details. |
| ESP-15 · Study collection Open | [External photo practice](#external-photo-practice--2026-12-31) and [synthetic rejection records](#quality-rejection-log--2026-12-31) add zero study originals. Agree on the guide and permissions, then start with handheld references and keep fixed-camera results separate. |
| ESP-16 · Practice only | [Three architectures compared](#practice-model-comparison--2026-12-31) on synthetic validation data. Train a study candidate only on approved data. No changes to firmware or board results. |
| ESP-17 · Practice inference verified | [Offline INT8 practice CNN](#offline-practice-inference) matched all 50 fixed vectors. Resume with authorized ESP-15/16 data and a release candidate. Repeat parity with deployment cropping, real quality decisions and the candidate's operators and quantization. |
| ESP-18 · Practice profiling verified | [350 measured calls](#practice-inference-memory-and-latency) across two software restarts. Repeat with the release model, approved view and calibrated energy instrumentation. Held-out study evaluation remains Open. |
| ESP-19 · Practice fusion verified | [On-board decisions and timer wakes](#offline-practice-fusion) on synthetic inputs. Resume physical fusion after ESP-07–10 calibration and ESP-14–18 release work. ESP-20 needs the modem and power path. The next independent USB checks can exercise simulated power limits and buffering under ESP-12. |
| ESP-19 · Recovery scheduling Open | [Two-minute sampling alone](#two-minute-recovery-after-critical) can leave Critical held indefinitely after a fall. Evaluate a separately timed reference reading with a calibrated probe and measured power budget. Keep exact matching until the field policy is agreed. |
| ESP-22/23 · Workstation only | [Interrupted image replay](#interrupted-image-replay--2026-12-31) passed across relocation and process restarts. Repeat with physical storage, power loss and LTE after ESP-20/21. |
| ESP-24/25 · Workstation only | [Health and evidence timing](#health-and-evidence-timing--2027-01-01) exercised the signed-in dashboard. Repeat with measured device reports and synchronized clocks over LTE. ESP-26 needs the battery, complete load and a separate 72-hour trial without solar input. |
| Latest board check | [0.14.0-bench](#two-minute-recovery-after-critical) on COM5, model=patch-v1, probe disabled, network off. Both queues empty, sequence 69, Warning 50% at revision 6. |

Update this handoff and the matching checklist together. Include the next action, any blocked check and its return point, and a link to the latest evidence. Record agreed changes to the work list in [ESP32 plan history](esp32-roadmap.md#plan-history).

## Current Status

**SW-15 · Items 14 and 15 · 2026-12-25** · The [testing report](../docs/testing-report.md), manuals and [demonstration](../docs/demonstration.md) are written. NFR-15 is **Verified** for simulation. The other 32 requirements remain **Open** with their missing evidence listed.

**SW-14 · Items 09–13 and 15 · 2026-12-25** · **Verified** for [a synthetic install, upgrade, restore and rollback on the workstation](#deployment-rehearsal--2026-12-25). No server is hosted. Hosting, domain, budget and field approval remain **Open**.

**SW-11 · Items 06/07 · 2026-12-25** · **Verified** for [comparison and packaging tools on artificial images](#model-comparison-and-release--2026-12-25). There is no study model. NFR-01 and NFR-02 remain **Open**.

**SW-10 · Item 06 · 2026-12-25** · **Verified** for [synthetic dataset reports and versioned releases](#dataset-reports-and-releases--2026-12-25). No Atlag photo has been collected or used.

**SW-13 · Items 08–11 and 15 · 2026-12-25** · **Verified** for [synthetic load and recovery](#performance-and-reliability--2026-12-25). The exercise found and fixed a service crash on database restart and a slow overview query. LTE reliability and operational availability remain **Open**.

**SW-12 · Items 01, 02, 11 and 15 · 2026-12-25** · **Verified** for [one software command and the first hosted run](#automated-checks-and-ci--2026-12-25). Board and field checks are listed as skipped and need their own procedures.

**SW-09 · Items 03, 04 and 14 · 2026-12-31** · **Verified** for [synthetic dashboard checks](#usability-and-accessibility--2026-12-23). The 24 sampled text pairs met 4.5:1. The [original figures](#chapter-2-screen-review--2026-12-31) were compared with the recorded review. Live visual confirmation and first-time participant results remain **Open**.

**SW-08 · Items 04, 10, 12 and 13 · 2026-12-23** · **Verified** for [synthetic History and CSV](#history-and-csv--2026-12-23). All 34 fields matched across 1,003 records and a relocation. Signed-in exports remain disabled. Export permissions and field selection are **Open**.

**SW-07 · Items 06, 09, 12 and 13 · 2026-12-23** · **Verified** for [simulated cleanup and restore](#privacy-and-retention--2026-12-23). The capture deadline still controls access during a failed cleanup. Incident holds retain bytes privately. Actual retention periods and disposal of independent copies remain **Open**.

**SW-06 · Items 12 and 13 · 2026-12-23** · **Verified** for [synthetic account edits and audit](#accounts-and-access--2026-12-23). Competing edits preserve one change and one audit event. Revoked sessions remain invalid after access is restored. Forgotten-password recovery stays disabled. Field policy remains **Open**.

**ESP-19 · Items 05–07 · 2026-12-21** · **Verified** for [offline practice fusion](#offline-practice-fusion). The board reduced five simulated echoes and applied its own INT8 results to the ordered rules. All five outcomes and six autonomous cycles passed. Physical fusion and field scheduling remain **Open**.

**ESP-18 · Items 06 and 14 · 2026-12-21** · **Verified** for the [practice CNN](#practice-inference-memory-and-latency). After warm-up both heaps returned to baseline on every measured call, including 50 with a camera frame held through inference. Each boot showed a 104-byte decrease in free internal memory at first camera use. Release performance, accuracy and energy remain **Open**.

**ESP-17 · Items 06 and 07 · 2026-12-21** · **Verified** for [offline practice inference](#offline-practice-inference) with an artificial color classifier. All 50 deterministic inputs matched the workstation checksums and signed output vectors. The camera used color bars only. Study classification, field quality checks and release performance remain **Open**.

**ESP-14 · Items 05 and 06 · 2026-12-21** · **Verified** for the [physical screen target](#physical-screen-target-alignment). The camera registered a 13-pixel horizontal shift in the 96 × 96 crop and a return within tolerance. In [synthetic replay](#synthetic-alignment-and-image-quality), a rejected view withheld simulated Clear while 80% water still established Critical. Marker thresholds remain **Provisional**. Authorized site framing remains **Open**.

**ESP-14 and ESP-17 preparation · Items 05–07 · 2026-12-21** · **Verified** on the [USB bench](#camera-input-preparation). The ESP32-S3 prepared 96 × 96 × 3 INT8 inputs from two camera resolutions. Two synthetic tensor checksums matched the workstation. Site framing, image quality and inference remain **Open**.

**ESP-07 and ESP-08 preparation · Items 05, 07 and 08 · 2026-12-21** · [Provisional header map and verified synthetic echo replay](#dual-usb-header-review-and-echo-replay). PCB revision, electrical compatibility and physical probe tests remain **Open**. ESP-04 physical detachment deferred at the operator's request.

**ESP-04 · Items 05 and 07 · 2026-12-21** · **In progress**. [Two attached-camera trials](#camera-recovery-with-injected-failures) verified automatic recovery after repeated injected initialization failures, correct high-water decisions and unchanged older JPEG evidence. The camera remained connected throughout. Physical disconnection and restoration remain **Open**.

**ESP-03 · Items 05 and 07 · 2026-12-21** · **Verified** for the [USB clock comparison](#power-on-clock-comparison). Across separate power-on boots, six scheduled timer wakes produced six timestamped test patterns. Over the long run the PC measured 1795.012603 s against 1800 s planned. Both 15-minute intervals fit the provisional matching window. Exact replay withheld both changes. UTC, field power and the field tolerance remain **Open**.

**ESP-02 and ESP-05 · 2026-12-21** · **Verified** across [operator-controlled USB power interruptions](#usb-power-interruption). The three pending records matched byte for byte after power returned. A lost Critical receipt produced no duplicate effects. A separate test-pattern JPEG survived the first cut and its parent receipt. Power loss during an active flash write and LTE delivery remain **Open**.

**ESP-01 and ESP-06 · 2026-12-21** · **Verified** on the [USB bench](#usb-journal-and-recovery). A versioned Warning edit changed the same 60% reading from Warning to Normal. The board ran four accelerated cycles with OV2640 test patterns and simulated inputs, retained one record per cycle and kept its first eligible JPEG until a separate receipt. Cold-start timing and physical camera disconnection remain **Open**.

**SW-05 · Items 10, 12 and 13 · 2026-12-20** · **Verified** in the [two-account exercise](#officer-escalation--2026-12-20). An Officer can explicitly share a reviewed Critical alert with a Viewer. The procedure remains **Provisional** and runs only in the opt-in simulation. The default Viewer still uses held Critical as a proxy.

**SW-04 · Items 10, 11 and 13 · 2026-12-20** · **Verified** in [workstation simulation](#critical-notifications--2026-12-20). Officers can inspect delivery attempts for a held Critical alert in Node Detail. Real delivery is disabled pending approval of recipients and channel.

**SW-03 · Items 07, 08, 10 and 11 · 2026-12-20** · **Verified** in software. Node Detail distinguishes sampling from uploads and shows the reported queue, device faults and recent health changes. The [signed-in checks](#device-health-and-connectivity--2026-12-20) distinguish restored contact with old data from a fresh reading. Field behavior remains **Open**.

**SW-02 · Items 07, 11 and 13 · 2026-12-19** · **Verified** in the [persistent simulation](../backend/README.md#continuous-workstation-simulation). The portable rules use the effective settings for each sample. Administration and Node Detail show the configured and reported revisions separately. A move starts new rule history while pending readings remain with the original installation. See [test results](#dynamic-configuration-and-simulation--2026-12-19).

**SW-01 · Items 02, 08–11 · 2026-12-19** · **Verified** in software. An optional [evidence report](../docs/telemetry-contract.md#evidence-upload-status) distinguishes planned, failed and intentionally omitted photos. A missing legacy reference alone leaves intent unknown. [Workstation results](#evidence-upload-status--2026-12-19) cover late success, duplicate receipts, restart, expiry and role restrictions.

**Items 11 and 12 · Delayed alerts and photo recovery · 2026-12-19** · **Verified** with three simultaneous signed-in sessions on one workstation. Critical appeared in all three views within 30.2 seconds, including an 18-second synthetic delay before upload. Officer and Maintenance users could retry a failed verification image without reloading Node Detail. See the [measurements and procedure](#delayed-telemetry-and-image-recovery--2026-12-19).

- **Provisional** · The browser cancels a stalled image download after 10 seconds. A retry requests the same protected image again. The Viewer simulation remains limited to held Critical alerts with no image access.
- **Open** · The delay was injected before HTTPS submission. Physical LTE, separate client devices and field access policy still require evidence. A missing v1 image reference cannot distinguish an upload in progress from an event with no photo.

**Item 11 · Software alert delivery · 2026-12-19** · **Verified** on a workstation with synthetic observations. Warning and Critical appeared in the signed-in desktop task list and phone-sized detail view within 15.3 seconds of the simulated node decision. The [timing check](../backend/README.md#measure-alert-display-time) compares the compiled rules, stored payload and rendered result. The previous one-minute wait between reads could consume the entire [NFR-04](../docs/validation-plan.md#non-functional-requirements) budget before transport or rendering.

- **Provisional** · Visible Overview, Maintenance and Node Detail screens wait 15 seconds between requests and stop a stalled request after 10 seconds. Returning to a tab or reconnecting triggers a read when idle. The one-minute device health scheduler and device sampling intervals are unchanged.
- **Open** · Item 11 still needs a synchronized device-to-screen trial over LTE. Record connected timing separately from power suspension, missed transmissions and historical replay.

**Items 07, 08 and 11 · Watchdog recovery · 2026-12-18** · Installed [0.7.0-bench](../edge/firmware/README.md#test-watchdog-recovery). **Verified** two automatic recoveries after a main task stall with three synthetic records pending. The board reported a task watchdog reset after 8.734 and 8.750 s over USB. Both runs retained the Critical record, completed delivery without duplicate effects and returned Undetermined until a fresh baseline supported Normal. See the [device QA log](#device-qa-log).

- **Open · NFR-06 and FR-10** · The eight-second watchdog timeout is **Provisional**. Test physical camera and probe disconnections separately. Repeat the pending-record check across a controlled power interruption with the board powered down and back up by an operator. Keep field telemetry, JPEG durability and LTE recovery separate from USB replay.
- **Follow-up · NFR-14** · [Verified local Warning revisions on 2026-12-21](#usb-journal-and-recovery). Field provisioning remains **Open**.

**Items 05 and 07 · Autonomous camera timing · 2026-12-18** · Installed [0.6.0-bench](../edge/firmware/README.md#measure-autonomous-camera-timing). **Verified** three board-scheduled OV2640 pattern captures across timer wakes. The independent USB estimate gave 896.057557 and 898.179984 s for 900 s targets. Both met the **Provisional** ±6 s bench window including USB uncertainty. The [QA log](#device-qa-log) records the board clock separately. Physical water level, UTC synchronization and field accuracy remain **Open**.

- **Timing discrepancy · FR-01/05** · The board measured approximately 900 s for both intervals while the reference accumulated 5.762459 s of early capture over 30 minutes. Anchoring to the board's own clock cannot detect this error. Repeat across power conditions and restarts, compare clock references and measure active and sleep energy before choosing a field clock or tolerance. Keep exact matching as the default.

**Items 05 and 07 · PC-assisted camera timing · 2026-12-18** · Installed [0.5.0-bench](../edge/firmware/README.md#compare-synchronized-camera-timestamps). **Verified** two 15-minute frame intervals of 900.008141 and 899.995134 s with USB scheduling, timer wakes and OV2640 color bars. The [QA log](#device-qa-log) records the timing bounds and synthetic +1/−1 cm results. The microsecond replay rejects the earlier 893.615 s pair under the **Provisional** ±6 s policy. Whole-second rounding had admitted it. Exact matching remains the default.

- **Open** · The PC scheduled each capture after the board woke 21.6–24.8 s early. This timing depends on an external clock and powered waiting. Next, compare autonomous wake and frame timestamps against the same reference across repeat runs and measure waiting energy with a load monitor. Confirm power-cycle behavior, field clock precision, synchronization and timestamp retention before selecting a tolerance. The v1 wire format still uses whole seconds.

**Items 05 and 07 · Adaptive timer trial · 2026-12-18** · Installed [0.4.0-bench](../edge/firmware/README.md#measure-start-to-start-timing). **Verified** five autonomous wakes on USB power at 15/5/5/5/2-minute targets and six OV2640 pattern checks. The [device QA log](#device-qa-log) separates measured intervals from synthetic levels and alert decisions. No field readings or availability claim.

- **Timing discrepancy · FR-01/05/07** · The 15-minute target came 6.385 s early. Rounding to whole seconds put it inside the [Provisional ±6 s replay limit](../docs/telemetry-contract.md#measurement-and-rule-ownership). This can change a rise-based decision. Only explicit drift tests use this setting. Exact matching remains the default. **Next** · Compare synchronized acquisition times at subsecond precision across repeated cold and warm starts and power conditions before setting a field tolerance. Physical calibration, battery policy and full deployment trials remain **Open**.

**Items 05 and 07 · ESP32-S3 timer trial · 2026-12-18** · Installed [0.3.0-bench](../edge/firmware/README.md#measure-start-to-start-timing). **Verified** one software restart, three autonomous deep-sleep wakes and four OV2640 test-pattern cycles on USB power. For a 900 s target the [measured intervals](#device-qa-log) were 894.551, 898.417 and 898.637 s. The board returns to USB command mode after the fourth cycle.

- **Timing discrepancy · FR-01/05/07** · Replaying the observed offsets with steady synthetic low water and Clear left every 15-minute change unavailable. The [exact-window rule](../docs/telemetry-contract.md#measurement-and-rule-ownership) required a sample exactly 900 s earlier. **Open** for field timing. Next, measure drift over more runs and power conditions, compare a synchronized schedule with a bounded matching tolerance and agree on the allowable error before changing the rule. Preserve actual acquisition times and reject unsupported windows. Probe calibration, site framing, energy and the complete field cycle remain **Open**.

**Items 05, 07, 08 and 11 · USB preview and telemetry replay · 2026-12-16** · Installed [0.2.0-bench](../edge/firmware/README.md#esp32-s3-bench-firmware). **Verified** real QVGA preview frames over USB, a six-observation synthetic queue in ESP32 flash, application restart with a lost acknowledgement and duplicate HTTPS delivery through the PC. The [temporary dashboard API](../backend/README.md#esp32-s3-usb-replay) returned the six observations, including a final Maintenance Alert with Critical still held. The browser connection was unavailable for a visual check.

- **Scope** · USB preview images stay on the board and PC in memory. The simulated record queue contains no images. The temporary HTTPS credential stays on the PC. Direct Wi-Fi, LTE, abrupt power removal, autonomous scheduling and live probe/model inputs are **Open**.

**Items 05 and 07 · ESP32-S3 bench firmware · 2026-12-16** · Installed [0.1.0-bench](../edge/firmware/README.md#esp32-s3-bench-firmware) on the dual-USB camera board after retiring the previous project with the owner's approval. **Verified** 16 MB flash, 8 MB PSRAM, OV2640 test JPEGs, three short RTC timer wakes per run and offline rules on synthetic inputs. Both [board test runs](#device-qa-log) passed 12/12. No live telemetry or model is enabled.

- **Design discrepancy** · The [working camera configuration](../edge/firmware/main/camera.cpp) occupies GPIO 4–13 and 15–18. The [FireBeetle plan](../docs/hardware/pins.json) assigns eight of these to switch enables (10/11), probe (12/13), monitors (15/16) and modem UART (17/18). Keep that plan separate. The camera operated with no PWDN or RESET GPIO. Leave GPIO38 unassigned pending confirmation of the microSD and camera circuits.
- **Next** · Confirm the PCB revision and develop a separate pin and power map before connecting peripherals. Verify the probe operating mode, signal levels, blind zone and calibration against a physical reference. Full start-to-start cadence, power-loss persistence, authorized site framing, trained inference and delivery remain **Open**.

**Items 05, 08, 14 and 15 · Hardware planning · 2026-12-13** · The [Design 3 BOM](../docs/hardware/README.md) and [wiring review](../docs/hardware/wiring.md) are ready for supplier and engineering review. **Provisional** at ₱12,733.23 per node, ₱2,733.23 above the ceiling before delivery and extra tax. This includes ₱3,470 in allowances. The service scenario averages ₱386.88/month. **Open** for dated quotes, client review and hardware trials. Keep the Chapter 3 midpoint unchanged.

- **Design discrepancies** · Chapter 2 Figure 2.8 and Tables 2.11–2.12 assume separate switched camera power and direct battery feed for a bare LTE modem. The proposed DFR0975 V1.0.0 uses AXP313A camera outputs, internal flash, onboard GPIO45/46 camera connections and a 5 V input. The A7670E carrier needs a separate switched 5 V supply. Verify revision, off-state leakage, boot straps, bands, pulse timing, divider levels, charging protection and pack current capability before approval. Recalculate autonomy after measuring these conversions and sleep.
- **Verified on Windows** · Node 24.11.1 ran `node contracts/evaluation/parts.mjs` against the dated public price plan. `npm.cmd --prefix contracts test` passed 25/25 including pin conflicts, header assignments, cost coverage and monthly separation. `python -m unittest discover -s edge/firmware/tools` passed 10/10 on Python 3.12.5. `node contracts/evaluation/compare.mjs --costs contracts/evaluation/costs.json` still reports 12 hardware and two monthly records missing. The local editable workbook is under `private/hardware/`. Tests cover planning data only.
- **Next** · Request delivered prices for the enclosure and LTE converter targeting ₱1,874.16 combined if other inputs hold. Confirm controller and probe revisions, power path and site band support. FR-01–11 and NFR-01–04/07–10/14/16 still require the applicable bench, field or cost evidence.

**Item 06 · Collection preparation · 2026-12-13** · The [site request, private registers and provisional reviewer guide](../docs/collection/README.md) are ready for team review. Site authorization remains **Open**. No request has been sent and no study photographs have been collected in this step.

**Item 06 update · 2026-12-13** · The [photo labeling workspace](../docs/photo-labeling.md) now supports batch import from a single session and one-at-a-time independent review on a shared private network. **Verified** with synthetic inputs and concurrent clients on one Windows host. **Open** for a second physical device, site permission, approved retention, labeling examples and authorized local originals. Item 15 remains in progress.

**Workstation update · 2026-12-12** · The [three hardware-free priorities](#hardware-free-priorities) now have software checks. The [Atlag street map](../dashboard/README.md#atlag-street-map) uses illustrative locations for new demonstrations. Existing installations retain their coordinates under **All sites**.

**Phase** · Item 15 in progress on 2026-12-12. The ten-node simulation and Chapter 3 calculations have workstation evidence.  
**Latest verified work** · The [continuous workstation simulation](../README.md#run-the-persistent-simulation) keeps ten synthetic streams, accounts, History and actions in a reusable PostgreSQL cluster. Signed-in password changes revoke earlier sessions. The [comparison](../docs/chapter-3-comparison.md) and [first-use timer](../contracts/evaluation/README.md#time-the-first-use-task) remain available.  
**Next without hardware** · The software roadmap has no further independent work. Use the list in the [testing report](../docs/testing-report.md#what-is-needed-to-finish). Run the NFR-11 task with first-time operators when available, review the cost breakdown and recurring quotations for NFR-16 and confirm field grants, session policy, image collection terms and export permissions. Item 11 still needs a controlled device-to-screen trial.
**Evidence boundary** · Workstation runs and USB bench results are recorded separately. Physical calibration, signed-off ROI, full-cycle measurements, a classifier trained on authorized local images and field trials remain Open.

## Hardware-free priorities

For item 06, start with [Getting started with INT8](../docs/ai-getting-started.md). It covers the first photo session, labeling, model training and the checks that need the board.

**Item 06 scope clarification · 2026-12-12** · Checked Chapter 2, section 2.7.5, Dataset Description against the [AI specification](../docs/edge-ai-spec.md#image-collection-and-provenance). The earlier wording “local” was ambiguous. The study dataset uses original photos from authorized Barangay Atlag sites. Keep outside practice photos separate. Using external training data in the study would require a documented change to the method.

| Priority | Workstation status · 2026-12-12 | What remains Open |
|---|---|---|
| 1 · [Interactive device simulator](../dashboard/README.md#device-simulator) · 07/11, FR-05–08 | ☑ Verified with synthetic inputs. Adjust level, probe, blockage, confidence, voltage, LTE and time. Inspect the node's decision, held alert, cadence and simulated delivery. | Browser experiments are local. Persistent queue and HTTPS checks run separately. Actual sensor, clock, battery and modem behavior need device trials. |
| 2 · [Train and export](../edge/ml/README.md#train-and-export) · 06, FR-03, NFR-01/02/13 | ☑ Verified on artificial patches. CNN, MobileNetV1 and MobileNetV2 training, validation, integer conversion and interpreter reads ran on Windows. | Approve collection, retention and ROI. Label independent sessions, compare candidates, freeze the quality gate and evaluate once on the reserved test set. Verify board parity, latency and memory. |
| 3 · [Map registration](../dashboard/README.md#register-a-simulated-site) · 13, FR-16/17 | ☑ Verified with Administrator sessions. Tap to propose a pin for registration or relocation, review coordinates and submit. Numeric entry remains available. | Confirm authorized coordinates, site references and field access. Registration creates no telemetry. |

The simulator and map picker extend the demo. The original numbered requirements and their field acceptance criteria still apply.

## How to Update

Mark an item complete only when its checkpoint has evidence. Add date, commit or artifact reference, environment and outstanding limitations. Use **planned**, **in progress**, **blocked** or **verified** consistently. A fixture screenshot records a UI check. A physical measurement requires its own entry.

## Pinned Versions

Host checks used Windows PowerShell, Node.js 24.11.1, npm 11.6.2 and the [contract lockfile](../contracts/package-lock.json) with Ajv 8.20.0 and ajv-formats 3.0.1. The [dashboard lockfile](../dashboard/package-lock.json) pins React and React DOM 19.3.1, Leaflet 1.9.4 and Vite 8.4.2. The [backend lockfile](../backend/package-lock.json) pins Express 5.3.0, pg 8.23.1 and the test package for PostgreSQL 18.7. The host queue ran under Python 3.12.5 with SQLite 3.45.3.

The Windows bench used [ESP-IDF 5.5.0, esp32-camera 2.1.4, esp_jpeg 1.3.2, esp-tflite-micro 1.4.4 and esp-nn 1.6.0](../edge/firmware/dependencies.lock), Xtensa GCC 14.2.0 (20241119), CMake 3.31.10, Python 3.12.5, pyserial 3.5 and esptool 4.14.0 for flashing. The PCB revision and study model release remain Open.

## Progress

| Phase | Items |
|---|---|
| Foundation | ☑ 01 Repo/tooling · ☑ 02 Initial synthetic contract/fixtures |
| Dashboard | ☑ 03 Shell and tokens · ☑ 04 Operational screens (fixture implementation) |
| Edge | ☐ 05 Instrumentation/calibration · ☐ 06 Dataset/model · ☐ 07 Fusion/scheduling · ☐ 08 LTE/queue |
| Backend | ☑ 09 Ingest/persistence (synthetic inputs) · ☑ 10 Read models/health (synthetic inputs) · ☐ 11 USB bench to read API verified with synthetic inputs, field transport pending |
| Website authentication | ☑ 12 Sessions/roles · ☑ 13 Officer/admin operations (synthetic installations) |
| Evaluation | ☐ 14 Physical trials · ☐ 15 Simulation and paper calculations verified, measured comparison pending |

## Module Status

### Health and evidence timing · 2027-01-01

**ESP-24/25 · SW-01/03 · Items 07–11 · FR-08–15, NFR-04/06** · Windows, Node 24.11.1, `feature/esp24-25-health-and-evidence-timing` from `413468d`. Synthetic readings only. The [signed-in health test](../backend/checks/operator-access.mjs) uses the [shared delivery timelines](../contracts/fixtures/delivery.json) and their evaluation times. The [end-to-end test](../backend/checks/alert-display.test.mjs) uses the workstation firmware rules, HTTPS, PostgreSQL and dashboard. The simulated camera supplies a capture time two seconds before measurement.

**Connected simulation** · Warning appeared in the desktop task list after 14.99 s and on phone detail after 15.01 s. Critical appeared after 15.29 s on both. These intervals start at the workstation decision and exclude physical detection time.

**Delayed simulation** · Held Critical telemetry for 18.01 s before sending. Officer, Maintenance and Viewer displayed Critical after 30.34, 30.34 and 29.94 s respectively. The earlier Warning image retained its own capture time through the failed Critical upload. The duplicate Critical upload produced one Critical image. Authorized readers recovered it after a download interruption. The Viewer had no access to the JPEG.

**Health timelines** · On Officer desktop and Maintenance phone layouts, the 11:50 PHT backlog contact left the 10:00 measurement stale. Normal batching showed 15-minute sampling, 30-minute uploads and an unavailable battery. A suspended Critical had no upload deadline. A delayed suspension after resumption left the five-minute upload plan and zero queued readings intact.

**Verified in software** · With `ATLAG_CHECK_TRAINING_INPUTS=1`, `node scripts/verify.mjs --strict --browser --training` passed all 16 local checks, including Edge 159.0.4402.78 at 1440 and 390 CSS pixels. USB and field checks skipped.

**Open** · Repeat on a synchronized ESP32-S3, LTE service and authorized installation with calibrated sensors and power instrumentation. Test physical outages, sampling and transmission independently.

### Interrupted image replay · 2026-12-31

**ESP-22/23 · Items 08/09/11 · FR-08/09/10, NFR-07/09/13** · Windows, Python 3.12.5 and Node 24.11.1, `feature/esp22-23-interrupted-evidence` from `111153b`. Ran `node --test --test-name-pattern="workstation queue" backend/checks/ingest.test.mjs` with the ML Python and Git OpenSSL. The [TLS integration check](../backend/checks/ingest.test.mjs) runs [three Python processes](../backend/checks/queue_client.py) against one 128,000-byte SQLite payload budget and an isolated PostgreSQL service. No firmware or protocol changes.

| Synthetic stage | Expected and observed |
|---|---|
| Outage | Lost the first telemetry receipt, then cut each of three image transfers after 17,635 of 35,271 bytes. Seven observations, no stored image. The 10:40 camera and probe fault queued telemetry only. |
| Relocated | Closed DEMO-A at 10:45 PHT. Sent its 10:40 record before DEMO-B's 10:45 record, then retried the older JPEG. Three lost image receipts left one durable image. |
| Reconnected | Only the image retried. The matching receipt drained the outbox. Nine observations and one byte-identical LOW_CONF JPEG at DEMO-A/000007, captured 10:34:59 PHT on 2026-11-03. |

**History follow-up · 2027-01-01** · The first full software run caught the old seven-record expectation. The [history check](../dashboard/checks/database-history.js) now requires eight records in closed DEMO-A and only 000009 in DEMO-B. Confirmed that `node scripts/verify.mjs --strict --browser --only backend-services` passed on desktop and phone layouts, with 58 tests passing and the USB test skipped.

**Open** · Repeat on the device with real event captures, storage pressure, power interruption and LTE. The loopback test gives no first-attempt field rate or monthly traffic estimate.

### Visibility diagnostics · 2026-12-31

**SW-11 / ESP-16 preparation · Items 06/07 · FR-03, NFR-01/02/13** · Windows, Python 3.12.5, `feature/sw11-visibility-diagnostics` from `ae63e7d`. The [practice MobileNetV2](#synthetic-mobilenetv2-practice--2026-12-31) gave the obscured external view 01E a Clear score of 0.996. Inspecting the original showed broad bright and dark bands hiding the opening. The exposure check uses only global brightness and contrast. Rearranging identical pixels into horizontal halves or alternating stripes leaves both statistics unchanged. The [synthetic training check](../edge/ml/check_training.py) exercises this case with the test images absent.

**Verified for diagnosis** · Ran the [quality report](../edge/ml/README.md#inspect-image-quality-on-validation-data) on the private practice split at 96 px with `--gate 35,225,12`. All nine validation crops passed exposure. None was labeled Unassessable. Also checked the hashes of the 90 [external originals](#external-photo-practice--2026-12-31) and ran `quality_report.measurements` on the same upright bilinear practice crops. For camera 01 the box was (105, 170, 535, 435), right and bottom exclusive.

| Private practice input | Grayscale mean | Standard deviation | Pixels ≥250 | Laplacian variance |
|---|---:|---:|---:|---:|
| 01E, opening hidden | 149.03 | 83.94 | 33.47% | 128.13 |
| 01B, opening visible | 119.54 | 47.20 | 1.15% | 3878.80 |
| 03D, different camera | 64.98 | 25.78 | 0.00% | 170.55 |

`node scripts/verify.mjs --strict --browser --training` passed all 16 software checks including the synthetic exposure and release tests. USB and field checks skipped.

01E had the lowest detail statistic in the external sample. A visible grille in 03D also gave a low value. **Open** · Test the reference marker and visibility on authorized examples from each camera, including usable low-detail frames, glare, occlusion and severe blockage. No new cutoff, inference behavior, model, held-out score or study accuracy claim.

### Maintenance alert review · 2026-12-31

**SW-09 · Items 03/04/14 · FR-13/15/16, NFR-11** · Windows, Node 24.11.1 and Edge 159.0.4402.78, `feature/sw09-maintenance-alert-review` from `2a86d07`. Figure 2.19 shows a direct path to acknowledgement and notes. The [Officer shortcut](../docs/accessibility-review.md#maintenance-to-officer-review--2026-12-31) opens the existing form for the selected deployment without submitting it. No API or permission changes.

**Verified** · `node scripts/verify.mjs --strict --browser` passed 13 selected software checks including the signed-in PHOTO/DEMO-A review, saved note after reload, and absence of Officer controls for Maintenance. A direct filtered ingest run lacked earlier fixtures and the npm environment. Use the full runner. Repeated `node --test backend/checks/dashboard-accessibility.test.mjs` with `ATLAG_BROWSER_CHECK=1` after aligning the preview form. At 1440, 390 and 320 px with doubled text, the Canal inlet shortcut focused the visible field, saved a demo acknowledgement, kept Critical held and returned to Maintenance. Reopening focused history.

**Open** · Review with first-time participants. Real recipients, escalation authority and dispatch remain outside the simulation.

### Chapter layout checks · 2026-12-31

**SW-09 · Items 03/04/14 · FR-13–17, NFR-11** · Windows, Node 24.11.1, Edge 159.0.4402.78, `feature/sw09-chapter-layout` from `949116e`. Rechecked the [original Chapter 2 figures](#chapter-2-screen-review--2026-12-31) and saved screenshots. With `ATLAG_BROWSER_CHECK=1`, ran `node --test backend/checks/dashboard-accessibility.test.mjs` against fresh signed-out and synthetic Officer builds. At 320 px and double text size, Maintenance occupied two lines within the word. The [layout checks](../docs/accessibility-review.md#rendered-layout-checks--2026-12-31) passed after the narrow heading adjustment at 320, 390 and 1440 px. Minimum text contrast across 24 pairs remained 5.13:1.

`node scripts/verify.mjs --strict --browser` passed all 13 selected software checks. Training, USB and field checks excluded.

**Open** · The interactive browser was unavailable for a fresh side-by-side comparison. Automated measurements cannot establish first-use timing. Check the Officer path from Maintenance separately.

### Quality rejection log · 2026-12-31

**ESP-15 / SW-10 · Item 06 · FR-03, NFR-01/13** · Windows, Python 3.12.5, `feature/esp32-s3-quality-reasons` from `75d1cb1`. The labeling workspace exports final decisions and automated hints. The new [private log](../edge/ml/README.md#record-quality-rejections) records a human reason separately, tied to that CSV's digest. No firmware, model or split changes.

**Verified** · Ran `python -m unittest discover -s edge/ml -v` with 11 passing tests. The [synthetic review exercise](../edge/ml/test_quality_reasons.py) had eight originals, including a disagreement resolved in each direction. Expected and observed two final exclusions, one glare and one high water. The checker rejected a changed CSV, blanks, duplicates, missing rows, unknown codes and an assessable ID. The zero-exclusion case passed. Preparing a second time preserved the completed log.

With `ATLAG_CHECK_TRAINING_INPUTS=1`, `node scripts/verify.mjs --strict --browser --training` passed all 16 software checks. The USB and field checks require separate trials.

**Open** · The [reason codes](../docs/collection/README.md#record-quality-rejection-reasons) are Provisional. Agree on review and retention terms and obtain site permission before collection. No authorized Atlag originals or approved split for ESP-16. The practice model's obscured-frame error still needs investigation on authorized views.

### Released camera crops · 2026-12-31

**ESP-14 / SW-10 · Items 05/06 · FR-02/03, NFR-01/13** · Windows, Python 3.12.5 and Pillow 12.3.0, `feature/esp32-s3-roi-validation` from `7cfc7ab`. The labeling workspace fixes each crop to a site, deployment, upright image size and pixel box. The ML importer previously accepted a synthetic 16 × 12 frame for a 12 × 12 release and conflicting boxes in the release and ROI files. Both boxes fit the pixels.

The [manifest tests](../edge/ml/test_manifest.py) exercise inconsistent boxes, bounds, dimensions and ROI versions. The [training check](../edge/ml/check_training.py) uses a 12 × 16 JPEG with EXIF orientation 6 and an 8 × 8 crop. Expect one 96 × 96 RGB input at the approved 16 × 12 size and rejection at 12 × 12 or 12 × 16. Manual practice splits retain their existing bounds checks. No firmware or model change.

**Verified** · Expected accept and reject cases passed. With `ATLAG_CHECK_TRAINING_INPUTS=1`, `node scripts/verify.mjs --strict --browser --training` passed all 16 software checks, including synthetic export, training and release. USB and field checks skipped. No prior held-out images rescored.

**Open** · A shifted camera can have identical dimensions. Verify the authorized reference marker, framing, visibility and privacy at each installation. Preserve the previous practice model's obscured-frame failure.

### Solar trial replay · 2026-12-31

**ESP-13 · Items 05/14 · FR-11, NFR-08/14** · Windows, Python 3.12.5, `feature/esp32-s3-solar-energy-replay` from `adf3b12`. Firmware and telemetry unchanged. Ran [the replay](../edge/firmware/README.md#replay-a-solar-trial-without-hardware) on [solar-demo.json](../edge/firmware/fixtures/solar-demo.json). **Verified** for synthetic arithmetic only. Across 300 s each of normal, degraded and interrupted monitoring, the expected and observed totals matched at 306 J panel input, 23.55 J load, 235 J into the pack and 12.9 J out. The first 10 s produced 10 J at the panel while the pack discharged 12 J. Removing the next 290 s of pack data withheld the pack total.

`node scripts/verify.mjs --strict --browser` passed all 13 selected software checks, including 18 firmware tool tests. Training, USB and field checks excluded.

**Open** · Confirm panel, charger and battery configuration, meter boundaries and uncertainty. Measure autonomous operation and battery condition through changes in sunlight. The independent ESP-26 endurance trial remains outstanding.

### Battery recovery · 2026-12-31

**Checkpoint** · `feature/esp32-s3-battery-recovery` from `main` at `2cedacc`. Includes the ESP-12 changes, the Chapter 2 review and the synthetic model results. Private images, datasets and practice model files remain local.

**ESP-12 · Items 05, 07 and 08 · FR-07/08/11, NFR-08** · Windows, `feature/validation-and-manuals` after `4648f6b`. The [ten-cycle trace](../edge/firmware/fixtures/power-recovery.json) uses a 50 cm reference, Clear at 0.91, synthetic resting voltage and a connected transport. Times follow the previous decision's sampling interval.

**Failure and correction** · Power fell below the provisional 3.60 V transmit limit before Warning and Critical. At minute 75, water fell to 12 cm and voltage returned to 3.60 V. The old simulator held five readings until minute 90 because the new Normal observation started another batch. The [monitor](../edge/firmware/core/monitor.cpp) now distinguishes a power-deferred escalation from the first Normal in a pair. It requests a send at minute 75, keeps Critical held until minute 105 and resumes normal batching at minute 90. A send opportunity does not acknowledge any record.

| Procedure | Workstation result |
|---|---|
| `python edge/firmware/checks/check_rules.py <zig.exe> c++` with Zig 0.14.1 and Python 3.12.5 | 16/16 passed. Reopened the SQLite outbox between readings. Verified all ten telemetry records in order and both original event images with timestamps and reasons. A separate trace preserved the deferred alert across unknown voltage, continued suspension and a rejected timestamp. |
| Rebuild with `python edge/firmware/checks/build_browser.py <zig.exe>` and run `node --test dashboard/checks/simulator.test.js` | The new regression failed before the change (five queued at minute 75). All five tests passed after the rebuild. |
| From `edge/firmware`, run `python D:\atlag-idf-bench\run_idf.py build` | ESP-IDF 5.5.0 built 0.15.0-bench for ESP32-S3. 509,344 application bytes, SHA-256 `62c6b84ed17707d055af28c8a415916a35d55b9fa842e43bac942067366b9cfb`. No flash or USB operations. |

**Regression checks** · The first run exposed a USB version test that still expected 0.15 to be unsupported. Updated the test to accept 0.15 and reject 0.16. Node 24.11.1 ran `node scripts/verify.mjs --strict --browser --training` again. All 16 software groups passed, including 39 firmware host tests. USB and field checks were skipped.

**Open** · The [board test](../edge/firmware/checks/check_board.py) adds a timer wake between suspension and recovery. Check that on hardware. A cold reset clears monitor history. Reconcile the durable queue after reboot and verify LTE acknowledgements separately. Missing voltage still needs a field adapter policy before mapping to the wire boolean. No battery thresholds, energy or 72-hour endurance results were measured.

### Chapter 2 screen review · 2026-12-31

**SW-09 · Items 03, 04 and 14 · FR-13–17, NFR-11** · Read Figures 2.19–2.23 and adjacent paragraphs from the local Chapter 2 DOCX (embedded images 21–25, manuscript SHA-256 `b2d7ee6d79a142fbd3b3b38d0a53b679f7f7a6d6dd4898038fa334a8a54853df`). Compared them with the [recorded screen review](../docs/accessibility-review.md#original-figure-comparison--2026-12-31) and the passing synthetic accessibility checks. The browser connection was unavailable for a new visual comparison.

**Open** · Confirm the Maintenance-to-Officer action path on the running dashboard. Keep Normal sites accessible without assigning them an alert solely to match the example task list. Follow the accompanying text for the neutral 30% chart reference. Run first-use timing separately with participants.

### Practice model comparison · 2026-12-31

**SW-11 · ESP-16 · Item 06 · FR-03, NFR-01/02/13** · On the [same workstation and split](#synthetic-mobilenetv2-practice--2026-12-31), ran `edge/ml/train.py` for CNN and MobileNetV1, then `compare_candidates.py` with the existing MobileNetV2 run. All used 96 px RGB crops, seed 42, batch 12, patience 22, up to 60 head or scratch epochs, a 0.60 cutoff and provisional gate `35,225,12`. The MobileNets started from ImageNet with up to 10 fine-tuning epochs. Used 36 generated training views for calibration and nine for validation. No test images were scored again. Local report in `private/drain-practice/baseline-comparison.json`.

| Practice model | INT8 bytes | Float correct | INT8 correct | Low confidence | INT8 macro-F1 |
|---|---:|---:|---:|---:|---:|
| CNN | 11,072 | 5/9 | 5/9 | 4 | 0.600 |
| MobileNetV1 | 305,640 | 6/9 | 5/9 | 4 | 0.667 |
| MobileNetV2 | 622,936 | 8/9 | 8/9 | 0 | 0.886 |

All three recognized the three severe scenarios. MobileNetV1 lost one correct decision after conversion, triggering the two percentage point review flag. The single sheet cannot establish a study ranking. Replayed `decide.rejected` on the validation sheet and the nine external camera 01 crops. All passed exposure, including obscured 01E (mean 149.03, standard deviation 83.94). Neither statistic establishes visibility. Keep the quality gate **Open** until assessed on authorized usable and unusable views.

### Synthetic MobileNetV2 practice · 2026-12-31

**Item 06 · SW-10/11, ESP-15/16 preparation · FR-03, NFR-01/02/13** · Windows, `feature/validation-and-manuals` at `4648f6b`. Local report in `private/drain-practice/index.html`. The images, scripts, reports and model stay outside Git. This exercise adds zero study originals.

- **Data and labeling** · Used six generated sheets with three fictional openings per sheet and three waste levels per opening. Extracted 54 tiles with `extract.ps1`. Ran `node private/drain-practice/rehearse.mjs` against a disposable local Practice collection. Scripted accounts completed 18 examples per class, including one intentional disagreement and resolution. The simulated camera, timestamps and votes carry no human agreement or field evidence. The study collection stayed empty.
- **Training** · Ran `prepare.py` and the repository's `train.py` with ImageNet MobileNetV2 0.35, training-only augmentation, 0.60 cutoff and provisional exposure gate `35,225,12`. Grouped by source sheet. Training and INT8 calibration used 36 tiles. Validation used nine. The 96 and 128 pixel batch-six runs classified 6/9 and 5/9 correctly. The 96 pixel batch-12 run (seed 42, 60 head epochs, 10 fine-tuning epochs allowed, patience 22) led on validation macro-F1 (0.886, 8/9 correct). One clear example became partial. Python 3.12.5, TensorFlow 2.20.0, Keras 3.16.0, NumPy 2.5.5, Pillow 12.3.0.
- **Verified on the workstation** · Ran `compare_candidates.py`, then `release.py package` with `--scope synthetic`, `verify` and one `held-out` evaluation. The 622,936-byte INT8 model and parity vectors matched. SHA-256 `bceb57708d3a0f0754db8a07c7589d847489439c6cb7abd4effe6003e87fc212`. All nine reserved tiles from one sheet matched their scenarios. Three severe examples and no unusable cases cannot establish field performance.
- **Failure on external photos** · Expanded the [Reading sample](#external-photo-practice--2026-12-31) to 90 unique JPEGs across ten cameras, 30 per source label. Checked archive CRC, decoding, SHA-256 and gallery links. Ran `external.py` on the frozen model with provisional camera crops. It returned Clear 40 times, Partial 19, Severe 5, low confidence 26 and quality rejection 0. An obscured frame (01E) scored 0.996 Clear. No accuracy comparison is valid against the source categories. Test alignment and visibility on approved camera examples before accepting any quality gate.
- **Checks** · Node 24.11.1 with Zig 0.14.1. `node scripts/verify.mjs --browser` passed 13 groups. `node scripts/verify.mjs --training --only training,practice,release` passed the other three. The browser-enabled dataset test with training inputs passed 5/5. USB and field tests skipped. **Open** · Site permission, actual phone pilot, human review, installed-camera data, study training, evaluation and board profiling. The local `phone-pilot.md` points to the private collection registers.

### External photo practice · 2026-12-31

**Item 06 · ESP-15 and SW-10 preparation · FR-03, NFR-01/13** · Windows, Python 3.12.5 and Pillow 12.3.0. Open `private/practice-reading/index.html` on the collection workstation. The local gallery, JPEGs, source notes and `source.csv` stay outside Git and both dataset collections.

**Verified for practice** · Used HTTP byte ranges to read the ZIP directory and selected one clear, one blocked and one uncertain (`other`) frame per camera from ten UK cameras in [Vandaele (2023), University of Reading](https://doi.org/10.17864/1947.000498). Checked each archive entry against its CRC, decoded and visually reviewed the photos, then matched all 30 gallery references, dimensions, source labels and distinct SHA-256 hashes against the CSV. The [source notes](https://researchdata.reading.ac.uk/498/1/README_Vandaele_2023.txt) specify CC BY 4.0 for the dataset and Open Government Licence v3.0 for the Environment Agency images.

**Open** · The source has no partial versus severe distinction. No Atlag originals, training, evaluation or board testing in this exercise. Agree on site access, handling terms and the opening to judge before the [phone pilot](../docs/collection/README.md#run-the-pilot).

### Validation and documentation · 2026-12-25

**SW-15 · 14 and 15 · All requirements** · Windows, `feature/validation-and-manuals` after `5ba19cc`. Added the [testing report](../docs/testing-report.md), [user manual](../docs/user-manual.md), [administrator manual](../docs/administrator-manual.md) and [demonstration](../docs/demonstration.md).

| Procedure | Workstation result |
|---|---|
| Compare the [coverage matrix](#requirement-coverage) with SW-10 to SW-14 | Updated FR-03, FR-10, FR-12, NFR-01, NFR-05 and NFR-12. The report separates workstation, bench, participant and field evidence for all 33 requirements. |
| `node --test scripts/docs.test.mjs` | All links and headings in the repository's Markdown files resolve. The matrix and the report each have one linked row per requirement. This now runs as `docs` in the verification command. |
| Follow the browser steps of the demonstration in Edge with temporary accounts | Passed at desktop and phone width. The officer note survived a reload and appeared in History. The Viewer saw the alert only after it was shared. The second demo started while the first was running and both closed cleanly. |
| `node scripts/verify.mjs --strict --browser --training` | All 16 checks passed. The backend parts ran 63 tests, 62 passed and only physical USB was skipped. The backend services part passed again after the browser test fix below. |

**Fixed · browser test.** Hosted [run 51665772881](https://github.com/Leobert-0/atlag-node-capstone/actions/runs/51665772881) at `19077dd` failed because the [monitoring workflow](../dashboard/checks/database-monitoring.js) looked for “Offline” while the overview, with 21 such labels, was still on screen. It now waits for the site page. Branches before SW-15 keep the old test and can fail the same way on a slow runner. Run the job again if that happens.

**Found** · The fixture message is 314 bytes against the 215 bytes assumed in Table 3.8. The [Chapter 3 estimates](../docs/testing-report.md#chapter-3-estimates-and-current-measurements) stay unchanged until a device is measured.

**Open** · The 15-minute timing was not rehearsed with a speaker. No Officer, Maintenance user or administrator has reviewed the manuals. `demo:live` was not started because it uses the saved simulation on this computer.

### Deployment rehearsal · 2026-12-25

**SW-14 · 09–13 and 15 · FR-12, FR-16, NFR-12 and NFR-13 preparation** · Windows, PostgreSQL 18.7, `feature/deployment-rehearsal` after `19077dd`. The [guide](../docs/deployment.md) covers settings, secrets, installation, monitoring, backup and rollback. The [rehearsal](../backend/checks/deployment.mjs) uses temporary folders and synthetic nodes.

| Procedure | Verified workstation result |
|---|---|
| Install schema 12, send 24 readings, upgrade to 13 | The installer and preflight ran as documented commands. All readings stayed. The upgrade took 0.17 s with this small database. |
| Preflight refusals | Refused the old schema, an administrator login, one login used twice and a certificate for another host. |
| Stop PostgreSQL abruptly and restore | The base backup was taken while the service ran. All 36 readings in the archive came back. The four acknowledged after the last archived segment were lost. The service reconnected 4.14 s after the failure and the signed-in session continued. |
| Roll back to the point before the upgrade | Schema 12 and exactly the 24 earlier readings returned. The same data could be upgraded again. |
| Separate simulation and field databases | All six cross-database logins were refused. The simulation service refused the field node's token. Operator views in the field database showed no field record. |
| Search service and database logs after provoked errors | No password, device token, session or image bytes appeared. |
| `node scripts/verify.mjs --strict --browser --training` | All 15 checks passed. The backend parts ran 63 tests, 62 passed and only physical USB was skipped. |

**Changed** · `GET /v1/health` reports whether storage answers. Archiving limits loss after a server failure to the last unarchived segment, up to about 60 seconds of readings in normal operation.

**Open** · Choose hosting, domain, map provider, recurring budget, backup location and expiry. Repeat on that server with its real certificate. Starting an older program copy during rollback was not rehearsed. A field dashboard needs the SW-05 to SW-08 decisions.

### Model comparison and release · 2026-12-25

**SW-11 · 06/07 · FR-03, NFR-01, NFR-02 and NFR-13** · Windows, Python 3.12, TensorFlow 2.20.0, `feature/model-comparison-and-release` after `7616fb9`. All images were artificial color patches, so the scores say nothing about drainage photos.

| Procedure | Verified result |
|---|---|
| `python -m unittest discover -s edge/ml` | Two rejected severe cases out of ten gave 80% severe recall. Runs with another split, crop, cutoff or gate, or a changed model, were refused. |
| `edge/ml/check_release.py`, two CNN candidates | The comparison listed the better candidate first and required a reason to package the other. Training and packaging finished while the held-out images were absent. |
| Package the same candidate twice | All four content files were identical. Packaging reproduced the INT8 validation report exactly. |
| Change one model byte, then score held-out data twice | Verification refused the changed package. The first held-out score was saved and the second was refused. |
| `node scripts/verify.mjs --strict --browser --training` | All 15 checks passed. Only physical USB was skipped. |
| `edge/ml/practice.py` | The checked-in firmware fixture still matched after moving the parity code to a shared module. |
| `edge/ml/check_training.py` for CNN, MobileNetV1 and MobileNetV2 | All three trained, exported and ran as INT8 without pretrained weights. |

**Fixed** · Epochs with equal macro-F1 previously kept the earliest and least confident weights. In the check, every photo was then rejected as low confidence. Validation cross-entropy now breaks ties.

**Open** · The quality gate, confidence cutoff, study model and held-out result need authorized originals. The one-time rule is a record in the private folder and depends on the team keeping it. Board parity, memory and latency need ESP32-S3 tests.

### Dataset reports and releases · 2026-12-25

**SW-10 · 06 · FR-03, NFR-01 and NFR-13** · Windows, `feature/dataset-reports-and-releases` after `a551832`. Inputs were 14 generated color squares and written fixtures.

| Procedure | Verified result |
|---|---|
| [Report fixture](../backend/checks/dataset.test.mjs) | Class totals, sessions, gaps, initial agreement and compared duplicates matched hand counts. Two matches in four pairs gave kappa 0.20. The result does not depend on which reviewer went first. |
| Pair decisions through the API and Edge | Only an administrator can decide. A pair that is not a later and an earlier photo is refused. The decision survived a reload and appeared in the report. |
| Versioned export and split | Two exports received increasing versions. Preparing the second one twice gave identical bytes. The practice photo was absent from its images and CSV. |
| Related originals | A pair across sessions S1 and S2 joined both sessions, leaving two independent groups, and the split was refused. With site and session grouping, the [split checks](../edge/ml/test_manifest.py) kept related pairs together and rejected a moved frame. |
| Changed release files | A changed ROI file and a crop from another site were refused. |
| `node scripts/verify.mjs --strict --browser --training` | All 14 checks passed, including the CNN round trip with TensorFlow. The backend parts ran 62 tests, 61 passed and only physical USB was skipped. |
| Upgrade of an earlier workspace | Comparisons and releases were added and the saved review stayed. |
| Edge at 1440 and 390 pixels | The report, comparison and export completed without page overflow. |

**Changed** · Split manifests now use version 2. Prepare earlier splits again before training.

**Open** · The hash suggests only the closest earlier photo within four bits, so people must still check bursts and repeated views. The agreement level, approved borderline references and treatment of plants need team decisions. Study results need authorized originals.

### Performance and reliability · 2026-12-25

**SW-13 · 08–11 and 15 · NFR-04, NFR-05, NFR-07 and NFR-15** · Windows, 6 logical cores, PostgreSQL 18.7, `feature/performance-and-reliability` after `36ff5dc`. The [exercise](../backend/checks/reliability.mjs) ran 12 simulated nodes for 60 s against the service in its own process.

| Procedure | Verified workstation result |
|---|---|
| `npm.cmd --prefix backend run reliability -- --seconds 60 --interval 125` | 5,760 readings, 176 images and 1,030 alert transitions matched the input trace after 576 lost replies. Receipts stayed in measurement order for each installation. Live counts showed 12 nodes and excluded the closed installation. Its history stayed readable. |
| Connected delivery, 4,712 readings | One reading with its reports and any image took 52.5 ms at the median, 73.4 ms at the 95th percentile and 345.1 ms at most. Loopback HTTPS only. |
| Backlog recovery, three nodes offline for 30 s | Each queued 241 readings and drained them in 13.5 to 13.9 s, including the database restart. |
| Database restart during recovery | PostgreSQL was unavailable for 2.03 s while a cold backup was copied. The service process stayed up and refused 12 reads with 503. The first reading was accepted 0.01 s after the database was ready. Signed-in sessions continued. |
| Operator reads, three sessions | Overview took 56.2 ms at the median and 124.1 ms at the 95th percentile. Node Detail took 33.0 and 64.0 ms. History took 35.5 and 56.0 ms. |
| `node scripts/verify.mjs --strict --browser` | All 12 checks passed. The backend parts ran 60 tests, of which 59 passed and only physical USB was skipped. They include a [25-second exercise](../backend/checks/reliability.test.mjs). |
| Hosted runs on `windows-2025` | [Run 51663761906](https://github.com/Leobert-0/atlag-node-capstone/actions/runs/51663761906) at `a551832` **failed** and [run 51664731342](https://github.com/Leobert-0/atlag-node-capstone/actions/runs/51664731342) at `b45b12a` passed with the same service code. The failing test is unknown because that log needs a GitHub sign-in. Four exercises at once on the workstation did not reproduce it. Later failures are published as annotations. Restarted servers now use a port outside the automatic range, and a refused read counts as downtime only if it overlapped the restart. |
| Open the backup | All readings acknowledged before the copy were present, with 92 intact images. It lacked 2,819 readings acknowledged afterwards. Sending the whole trace again restored the exact history without duplicate effects. |

**Fixed · database restart.** Stopping PostgreSQL ended the previous service with exit code 1 because lost connections were unhandled. A [shared pool](../backend/database.mjs) now handles them.

**Fixed · overview query.** Before PostgreSQL collects table statistics, the [status query](../backend/queries/demo-status.sql) compared every reading with every evidence report. This can follow a fresh start, a restore or a large backlog. With 1,500 readings at each of ten sites it took 14.0 s, beyond the dashboard's 10 s limit. Looking up reports only for the displayed readings takes 0.38 s. With statistics, one site with 35,000 readings (about a year at 15 minutes) takes 0.15 s for Overview and 0.27 s for Node Detail. The old and new queries returned identical results at 25 past evaluation times, including uncertain clocks and equal timestamps.

**Open** · These times use one workstation and accelerated measurement timestamps. Record LTE first-attempt delivery, energy-limited batching, physical outages and operational availability separately. A node deletes acknowledged readings, so an older backup loses them. Choose continuous archiving and an acceptable recovery gap under SW-14.

### Automated checks and CI · 2026-12-25

**SW-12 · 01, 02, 11 and 15** · Windows, `feature/automated-checks-and-ci` after `4b8eabf`. The [verification command](../scripts/verify.mjs) runs each project's own checks and summarizes them. The backend files run as three independent parts at the same time.

| Procedure | Verified result |
|---|---|
| Local · fresh clone, `npm.cmd ci` in `contracts`, `dashboard` and `backend`, then `node scripts/verify.mjs --strict --browser` with Zig 0.14.1 | All 12 checks passed in 113 s. The three backend parts ran 58 tests, the same count as `npm.cmd --prefix backend test`. 57 passed and only physical USB was skipped. The unsplit suite took 158 to 160 s. |
| Local · change one level in `contracts/fixtures/observations.json` in that clone and rerun | The contract and rule checks failed and the command exited 1. Restored the fixture. |
| Local · `--only training` with TensorFlow 2.20.0 | The CNN round trip on artificial patches passed. |
| Hosted · [run 51660887514](https://github.com/Leobert-0/atlag-node-capstone/actions/runs/51660887514) on `windows-2025` at `a078a2a` | Passed in 6 min 22 s from a clean checkout, including Edge workflows and strict tool checks. No secrets are configured. |
| `node --test scripts/verify.test.mjs` | 9 passed. Covers failures, missing tools, skipped tests, stage order and complete coverage of the backend test files. |

**Open** · The hosted training job runs only when started manually and has not been exercised. Hosted timing is separate from the workstation display measurements. No board or field check runs in either place.

### Usability and accessibility · 2026-12-23

**SW-09 · 03, 04 and 14 · FR-13–17 and NFR-11** · Windows, `feature/usability-and-accessibility` after `12dbd06`. Reviewed the [screen requirements and measured text pairs](../docs/accessibility-review.md) using synthetic records. Updated focus on drill-down, the map bypass, chart units and text readings, control wrapping, disabled colors and labeled phone rows.

| Procedure | Verified workstation result |
|---|---|
| `ATLAG_BROWSER_CHECK=1` and `node --test backend/checks/dashboard-accessibility.test.mjs` · Edge 159.0.4402.72, Playwright Core 1.65.2 | Passed at 1440, 390 and 320 × 900 CSS px. At twice the root text size the 390 px preview originally needed 622 px. After reflow all sampled views fit. Checked focus, chart times and invalid samples, tile failure, stale readings, missing images, loading, empty, failed reads and sign-in feedback. The pending button initially measured 1.16:1 under hover during the edit. The final minimum was 5.13:1 across 24 pairs. |
| `npm.cmd --prefix dashboard run build` and [fixture workflow](../dashboard/checks/fixture-preview.js) on loopback with stubbed tiles | Vite 8.4.2 built the preview. Desktop and phone workflows passed, including four role previews, marker keyboard activation, map retry, evidence and demo CSV. Visually checked the enlarged chart at 320 px after separating the endpoint labels. |
| `npm.cmd --prefix contracts test` and `node --test dashboard/checks/simulator.test.js` | 33 contract and four simulator checks passed, including timing boundaries and retention of incomplete, incorrect and assisted attempts in the scorer. |
| `npm.cmd --prefix backend test` with Git OpenSSL, `ATLAG_ZIG` set to Zig 0.14.1, `ATLAG_BROWSER_CHECK=1` and no board port | 57 passed, only physical USB skipped. The initial [database workflow](../dashboard/checks/database-monitoring.js) matched two links after adding site names. The rerun checked the exact site and deployment, evidence focus and desktop and phone refresh. |

**Open** · The checkout contained the written criteria for Figures 2.19–2.23. Compare the implementation with the original plates when available. Run the [first-use task](../contracts/evaluation/README.md#time-the-first-use-task) separately on phone and desktop with different first-time participants. Record all attempts. No participant, field readability or hardware evidence was collected.

### History and CSV · 2026-12-23

**SW-08 · 04, 10, 12 and 13 · FR-16/17 and NFR-12** · Windows, `feature/history-and-csv` after `a8403b1`. [History](../backend/read-model.mjs) filters by access and date before paging, then joins alert transitions from the relevant deployment timelines. [Detail in each row](../dashboard/src/History.jsx) includes the record ID, Philippine times to the second, readable quality flags, 15-minute change and permitted alert transitions.

| Procedure | Verified workstation result |
|---|---|
| `node --test backend/checks/ingest.test.mjs` using Git OpenSSL and Zig 0.14.1 | 33 passed after fixes. Year zero originally returned 503. [Filter checks](../backend/demo-reads.mjs) return 400 for unsupported dates, offsets and malformed cursors. The 1,003-row comparison took 32.800 s before the query change and 1.441 s after it in separate runs. These times include several requests and CSV parsing. |
| [Synthetic comparison](../backend/checks/history-export.mjs) with Python CSV parsing on PostgreSQL 18.7 | All 34 columns matched 21 History pages and five CSV chunks. Equivalent UTC and Philippine bounds produced identical exports. The closed deployment contributed 500 rows and the next contributed 503. A backfilled Warning became the predecessor of Critical. Four transitions matched, including release. Checked reused IDs, equal times, clock uncertainty, nulls, negative change, zero revision, quoted multiline text and empty results. |
| `npm.cmd --prefix backend test` with Git OpenSSL, `ATLAG_ZIG` set to Zig 0.14.1, `ATLAG_BROWSER_CHECK=1` and no board port | 56 passed, only physical USB skipped. [Desktop and phone](../dashboard/checks/database-history.js) checked filters, invalid ranges, page two export scope and retry. [All four signed-in roles](../backend/checks/operator-access.mjs) received 403 for filtered CSV and 404 for the public demo path on that service. Node 24.11.1, npm 11.6.2, Python 3.12.5, Edge 159.0.4402.72. |
| `npm.cmd --prefix contracts test`, `node --test dashboard/checks/simulator.test.js`, `npm.cmd --prefix dashboard run build` and the [production preview procedure](../dashboard/README.md#verify-the-production-preview) on port 4178 | 33 contract and four simulator checks passed. Vite 8.4.2 built the dashboard. Desktop and phone fixture workflows passed, including the simulated map outage and filtered CSV download. |

**Open** · Confirm signed-in export roles and allowed columns. The comparison used stable synthetic records after backfill. Separate page requests can reflect later arrivals. Each export reads one database snapshot. No field accounts or field records were used.

### Privacy and retention · 2026-12-23

**SW-07 · 06, 09, 12 and 13 · NFR-12/13 preparation** · Windows, `feature/privacy-and-retention` after `fd952c9`. [Migration 013](../backend/migrations/013_simulated_retention.sql) scopes the cleanup view to unheld, unpurged simulations and withholds purged references during earlier replays. The [worker](../backend/demo-retention.mjs) runs at startup and every minute in the live simulation. Standalone scheduling is opt-in with a separate maintenance connection.

| Procedure | Verified workstation result |
|---|---|
| `node --test backend/checks/retention.test.mjs` with Git OpenSSL, temporary PostgreSQL 18.7 and four synthetic records | Both checks passed. Copied the stopped database and opened the copy. At capture plus 720 hours, both expired and held images returned 404 after returning 200 one millisecond earlier. History and demo CSV withheld expired references. Signed-in CSV remained denied. |
| Deny audit insertion, restore grants, replay the JPEG, rewind the evaluation clock, run competing sweeps and release a hold | Audit failure rolled back deletion. Startup cleared the eligible image. Replay and clock rewind could not restore its reference. Concurrent sweeps produced one purge for the next expiry. The final release cleared held bytes. Three purge events recorded their database actors. The excluded synthetic control stayed intact. Overlapping ticks, retry and shutdown passed. |
| Start `node backend/server.mjs` on loopback with `DEMO_RETENTION_SCHEDULE=1`, a temporary database and [restricted grants](../backend/README.md#exercise-retention-in-a-synthetic-database) | The HTTPS listener responded after startup. The expired synthetic image had null bytes and one purge attributed to the cleanup login. |
| `npm.cmd --prefix backend test` with Git OpenSSL, Zig 0.14.1, `ATLAG_BROWSER_CHECK=1` and no board port | 53 passed, only the physical USB test skipped. Edge 159.0.4402.72, Node 24.11.1, npm 11.6.2, Python 3.12.5. An earlier direct Node run with the browser flag lacked the npm CLI path for the History check. The npm suite supplied it and passed. |
| [Maintenance preview](../backend/checks/operator-access.mjs) and [dataset export](../backend/checks/dataset.test.mjs) within the suite | With six seconds of access left, advancing the browser clock by 6,001 ms removed the preview and revoked its blob URL before polling. A deleted training photo returned 404. The stale export request returned 409. The next export had nine originals and omitted the deleted file. The earlier ten-image export retained it. |
| `npm.cmd --prefix contracts test`, `node --test dashboard/checks/simulator.test.js`, `npm.cmd --prefix dashboard run build` | 33 contract checks and four simulator checks passed. Vite 8.4.2 built the dashboard. |

**Provisional** · 720 hours from monitoring capture. **Open** · Agree incident authority, private review, backup expiry, reconciliation of changes since backup and training-copy disposal. The rehearsal used disposable synthetic images. Clearing database bytes does not erase independent exports, recovery logs or backups. No private review route was enabled.

### Accounts and access · 2026-12-23

**SW-06 · 12 and 13 · FR-16, NFR-12/13 preparation** · Windows, `feature/accounts-and-access` after `30eb5dd`. The [account checks](../backend/checks/accounts.mjs) reproduced a 503 when two administrators demoted one another. [Operator writes](../backend/operator-actions.mjs) now lock accounts in username order before rechecking the session. Invalid version bounds return 400. [Migration 012](../backend/migrations/012_account_audit.sql) restricts account and signed-in password audit fields.

| Procedure | Verified workstation result |
|---|---|
| `node --test backend/checks/ingest.test.mjs` with Git OpenSSL and `ATLAG_ZIG` set to Zig 0.14.1 | 30 passed. Two administrators editing one revision received 200 and 409. Simultaneous reciprocal demotions returned 200 and 401. Each race produced one change and one matching audit event. |
| Direct HTTPS replay in that suite with synthetic accounts and the PHOTO fixture clock | Denied unauthenticated, wrong-role and cross-origin changes, forged actors and attempts to set another account's password. Two Officer sessions lost image access after a role change. Disabling blocked sign-in. Re-enabling allowed a fresh login while all three earlier sessions remained invalid for reads and writes. |
| Compare database and API events, inject extra password/token fields and temporarily deny audit insertion in the test database | Four account revisions retained actor, time, subject, role and enabled flag. PostgreSQL rejected both invalid payloads. The failed audit write rolled back the edit and preserved the session. |
| Temporary PostgreSQL 18.7 cluster with migrations 001–011, one account and one password event. Run `migrate(pool)` twice | Twelve migration rows. Both synthetic events remained unchanged. |
| `npm.cmd --prefix backend test` with Git OpenSSL, Zig 0.14.1, `ATLAG_BROWSER_CHECK=1` and no board port | 50 passed, only the physical USB test skipped. Includes all four roles on desktop and phone, signed-in password changes, access revocation and restart. Node 24.11.1, npm 11.6.2, Edge 159.0.4402.72, Python 3.12.5. |
| `npm.cmd --prefix contracts test`, `node --test dashboard/checks/simulator.test.js`, `npm.cmd --prefix dashboard run build` | 33 contract checks and four simulator checks passed. Vite 8.4.2 built the dashboard. |

**Audit boundary** · The [signed-in API](../docs/telemetry-contract.md#account-edits-and-audit) audits account creation, access changes and self-service password changes. Setup accounts created by the CLI or launcher have no signed-in actor and no administration event. The dataset workspace uses a separate schema.

**Open** · On 2026-12-23 the user selected synthetic accounts only and kept forgotten-password recovery disabled. Confirm recovery authority, identity verification, provisioning, overlapping grants and session duration before field use. Recovery sign-in and invalidation tests remain pending. No field accounts or real imagery were used.

### Practice fusion controls · 2026-12-21

**ESP-19 · Items 05–07 · FR-03–07, NFR-06** · Windows, bench Python 3.12.5. From the repository root ran `python -m unittest discover -s edge/firmware/checks` (38/38 including [fusion reply controls](../edge/firmware/checks/test_fusion.py)), `python -m unittest discover -s edge/firmware/tools` (14/14), `python edge/firmware/checks/check_rules.py <zig.exe> c++` (14/14, Zig 0.14.1) and `npm.cmd --prefix contracts test` (33/33, Node 24.11.1). The controls reject inconsistent measurements, invented classes, stale camera timestamps, incorrect alert holds and zero-filled missing levels. See [device results](#offline-practice-fusion).

### Practice profiling controls · 2026-12-21

**ESP-18 · Items 06/14 · NFR-02** · Windows, bench Python 3.12.5 and pyserial 3.5. From the repository root, `python -m unittest discover -s edge/firmware/checks` passed 34/34 including [frame timing, heap recovery and percentile tests](../edge/firmware/checks/test_performance.py). `python -m unittest discover -s edge/firmware/tools` passed 14/14 and `python edge/firmware/checks/check_rules.py <zig.exe> c++` passed 14/14 with Zig 0.14.1. Node 24.11.1 ran `npm.cmd --prefix contracts test` (33/33). [Physical measurements](#practice-inference-memory-and-latency) are separate from these controls.

### Practice CNN controls · 2026-12-21

**ESP-17 · Items 06 and 07 · FR-03/06, NFR-02** · Windows, Python 3.12.5, TensorFlow 2.20.0, Keras 3.16.0, Pillow 12.3.0 and NumPy 2.5.5. From the root used the ML environment with `edge/ml/practice.py --export D:\atlag-idf-bench\v12-patches`. The [synthetic training procedure](../edge/ml/README.md#synthetic-practice-model) used seed 17 and 24 artificial patches. Copied the INT8 artifact to firmware fixtures and generated the [reference report](../edge/firmware/fixtures/patch-v1.json) with the byte lookup. Ran `edge/ml/practice.py` with no flags to confirm the frozen model and all references. The bundled TensorFlow Lite interpreter emitted its deprecation warning. No study images, split or external weights were used.

**Host checks** · Bench Python ran `-m unittest discover -s edge/firmware/checks` (29/29), `-m unittest discover -s edge/firmware/tools` (14/14) and `edge/firmware/checks/check_rules.py <zig.exe> c++` (14/14 with Zig 0.14.1). ML Python ran `-m unittest discover -s edge/ml` (4/4). Node 24.11.1 ran `npm.cmd --prefix contracts test` (33/33). [Protocol controls](../edge/firmware/checks/test_inference.py) reject altered vectors, model identity, mismatched confidence, stale pattern timestamps and incorrect fixture metadata. See [device measurements](#offline-practice-inference).

### Camera alignment controls · 2026-12-21

**ESP-14 · Items 05/06 · FR-02, NFR-13** · Windows, Python 3.12.5, Pillow 12.3.0 and pyserial 3.5. From the root, the bench Python ran `-m unittest discover -s edge/firmware/checks` (23/23) and `-m unittest discover -s edge/firmware/tools` (14/14). [Checker tests](../edge/firmware/checks/test_alignment.py) reject inconsistent positions, timestamps and sources. An additional hidden Tk 8.6 rehearsal with simulated replies completed after NO_TARGET, ALIGNED, SHIFTED and ALIGNED. No real frames requested.

Zig 0.14.1 ran `python edge/firmware/checks/check_rules.py <zig.exe> c++` (14/14). In a separate local C++17 harness (`D:\atlag-idf-bench\v11-host.cpp` and `v11-host.py`), Pillow generated and decoded JPEGs at quality 75. At both resolutions the portable crop and marker check accepted the center and two size changes with ±2° rotation, flagged two offsets, rejected Gaussian blur and rejected a blank bright frame (14/14). These controlled fixtures give no field accuracy estimate. The ML environment repeated `edge/firmware/checks/check_vision.py --reference` with both expected checksums. Node 24.11.1 ran `npm.cmd --prefix contracts test` (33/33). [Board results](#synthetic-alignment-and-image-quality).

### Camera recovery controls · 2026-12-21

[ESP-04 USB trial](#camera-recovery-with-injected-failures) · On Windows with bench Python 3.12.5 and Pillow 12.3.0, `python -m unittest discover -s edge/firmware/checks` passed 16/16. Four [host controls](../edge/firmware/checks/test_camera_recovery.py) rejected a software restart for the physical phases, an attached camera in the detached step, an injected response to a real capture request and repeated frame timestamps. These checks used mocked replies. `python -m unittest discover -s edge/firmware/tools` passed 14/14 and `npm.cmd --prefix contracts test` passed 31/31.

### Power-on timing controls · 2026-12-21

For [ESP-03](#power-on-clock-comparison), Windows with Python 3.12.5, Zig 0.14.1, Node 24.11.1 and npm 11.6.2. From the root, `python -m unittest discover -s edge/firmware/checks` passed 12/12, including power-on gating, software restart compatibility, transport bounds and uncertain intervals. `python -m unittest discover -s edge/firmware/tools` passed 14/14. `python edge/firmware/checks/check_rules.py <zig.exe> c++` passed 14/14 with both clocks from both runs. `npm.cmd --prefix contracts test` passed 31/31.

### USB reconnect controls · 2026-12-21

For [ESP-02/05](#usb-power-interruption) on Windows, Python 3.12.5 ran `python -m unittest discover -s edge/firmware/tools` (14/14) and `python -m unittest discover -s edge/firmware/checks` (9/9). The relay tests simulate a transient port listing, an unavailable driver, a successful retry and timeouts with no observed removal or return. Node 24.11.1 and npm 11.6.2 ran `npm.cmd --prefix contracts test` (31/31). With Git OpenSSL and Zig 0.14.1, `npm.cmd --prefix backend test` passed 39 checks with no failures. Three opt-in browser tests and the board test were skipped in that suite. The board test ran separately with the operator.

### ESP32 host controls · 2026-12-21

Supporting [ESP-01–06 USB results](#usb-journal-and-recovery) on Windows, Python 3.12.5, Zig 0.14.1, Node 24.11.1 and npm 11.6.2. From the root, `python edge/firmware/checks/check_rules.py <zig.exe> c++` passed 13/13. `python -m unittest discover -s edge/firmware/checks` passed 9/9 and `python -m unittest discover -s edge/firmware/tools` passed 12/12. `python edge/firmware/checks/build_browser.py <zig.exe> --check` matched. `node --test dashboard/checks/simulator.test.js` passed 4/4 and `npm.cmd --prefix contracts test` passed 31/31. The bounded clock comparison withheld both changes for microsecond times 0, 894004999 and 1800000000 with ±2500 µs per frame. The first midpoint alone would have given Warning.

### ESP32 roadmap baseline · 2026-12-21

**Documentation · Build items 05–11, 13–15** · Recorded [baseline 1.0](esp32-roadmap.md) and the [ESP32 handoff](#esp32-handoff) on `feature/alert-escalation-workflow` at base `7caeab2`. The existing workstation and USB results support individual checks only. No new board measurements or acceptance results.

**Checks** · On Windows with Python 3.12.5, compared the work-order links and section IDs against ESP-01 through ESP-30 in sequence. Confirmed five groups of 7, 6, 6, 6 and 5 objectives. Each has a build and requirement mapping, an open checklist and a verification criterion. Resolved all 84 local links in the roadmap and added documentation lines. Checked the new file for trailing whitespace and ran `git diff --check` on tracked changes. All passed.

### Officer escalation · 2026-12-20

**SW-05 · 10, 12 and 13 · FR-15/16 and NFR-04/12 preparation** · Codex on Windows, branch `feature/alert-escalation-workflow` after `3833750`. [Migration 011](../backend/migrations/011_simulated_escalation.sql) extends the Officer audit with a separate escalation linked to the held transition and reviewed record. The [opt-in exercise](../backend/README.md#rehearse-officer-escalation) models Table 2.24's escalated Critical workflow. The existing default uses held Critical as a proxy.

| Procedure | Verified workstation result |
|---|---|
| `node --test backend/checks/ingest.test.mjs` with Git OpenSSL and Zig 0.14.1 | 25 passed. [Role checks](../backend/checks/escalation.mjs) denied non-Officers, stale and changed records, a Warning review for a Critical, and escalation in the default service. Competing requests left one escalation. Retrying the winning UUID returned the same entry. Officer history preserved the reason and a separate response note. |
| Replay a probe fault, release, new Critical, earlier Critical, late release and retirement for simulated ESC / DEMO-A | The Viewer saw the reviewed observation and subsequent held Critical fault across two pages. Reopening required a new acknowledgement and sharing decision. Earlier backfill stayed private and could not cause duplicate sharing. A late release removed later readings from scope. Retirement removed the site from Overview and preserved three authorized history records. |
| `node backend/workstation-demo.mjs --escalation` with two disposable accounts and separate sessions | After the simulated notification and Officer acknowledgement the Viewer count was zero. Sharing SIM-01 / DEMO-A showed one active site, Canal inlet, and only record 000004 in Viewer history. Private actions stayed hidden. |
| `npm.cmd --prefix backend test` with Git OpenSSL, `ATLAG_ZIG` set to Zig 0.14.1, `ATLAG_BROWSER_CHECK=1`, no board port | 45 passed, physical USB skipped. Node 24.11.1, npm 11.6.2, PostgreSQL 18.7, Edge 159.0.4402.72. The [browser check](../backend/checks/alert-display.test.mjs) covered cancellation, confirmation, reload and a subsequent probe fault with a 390 px Officer view and 1440 px Viewer view. The default Critical timing replay took at most 14.763 s connected and 30.139 s with the 18 s injected delay. Both exclude manual escalation. |
| `npm.cmd --prefix contracts test`, `node --test dashboard/checks/simulator.test.js`, `npm.cmd --prefix dashboard run build` | 31 contract and four simulator checks passed. Vite 8.4.2 built the dashboard. |

**Provisional** · An Officer acknowledges the Critical transition, reviews a fresh Critical observation and records a private reason. [Viewer scope](../docs/telemetry-contract.md#simulated-officer-escalation) starts at the reviewed record and ends when the device releases Critical. Officers retain dispatch authority. The exercise sends no external messages.

**Open** · Confirm escalation authority, the acknowledgement prerequisite, Viewer scope and review triggers. Apply agreed rules and repeat the role tests before operational use. No field authorization, human response time or LTE performance was established.

### Critical notifications · 2026-12-20

**SW-04 · 10, 11 and 13 · FR-15/16 and NFR-04/12 preparation** · Codex on Windows, branch `feature/critical-alert-notifications` after `93b182d`. [Migration 010](../backend/migrations/010_critical_notifications.sql) records a single notification for the first fresh, trusted Critical condition with a held Critical alert during a simulated episode. [Eligibility and retry rules](../docs/telemetry-contract.md#simulated-critical-notifications) are **Provisional**. The worker checks every second and retries after 5 and 15 seconds. Only Officers see the log.

| Procedure | Verified workstation result |
|---|---|
| `npm.cmd --prefix backend test` with Git OpenSSL, Zig 0.14.1 via `ATLAG_ZIG`, `ATLAG_BROWSER_CHECK=1` and no board port | 43 passed, physical USB test skipped. Node 24.11.1, npm 11.6.2, PostgreSQL 18.7, Edge 159.0.4402.72. The first run hit a Vite lock during concurrent builds. The alert test now bypasses the project lock in its own fresh output directory. The full rerun passed. |
| [Controlled PostgreSQL replay](../backend/checks/critical-notifications.test.mjs) and [HTTPS ingest](../backend/checks/ingest.test.mjs) in that suite | Duplicate telemetry, failure at +1 s, lost reply at +6 s, restart and competing retries at +21 s produced one inbox entry with 6,000 ms latency and zero officer actions. HTTPS receipts matched across failure and retry. Checked release and reopening, backfill, stale and retired sites, rejection, exhausted retries and a lost final reply. |
| [Signed-in dashboard replay](../backend/checks/alert-display.test.mjs) in that suite | Critical receipt to simulated delivery took 433 ms connected and 791 ms with delayed telemetry. Decision to display took 14.771 s on desktop and phone. With an 18.003 s pre-send delay it took 29.816 s for Officer and Maintenance and 30.314 s for Viewer. These are separate workstation measurements. |
| `node backend/workstation-demo.mjs --signin` with a disposable Officer, read SIM-01 / DEMO-A, acknowledge and reload | Record 000004 showed an unavailable simulator at 10:20:00 PHT and delivery at 10:20:05. Acknowledgement added one action. The delivery history and held Critical alert stayed unchanged. |
| `npm.cmd --prefix contracts test`, `node --test dashboard/checks/simulator.test.js` and `npm.cmd --prefix dashboard run build` | 31 contract checks and four simulator checks passed. Vite 8.4.2 built the dashboard. |

**Open** · Confirm authorized recipients and channel before integrating a provider. No external messages were sent. Physical delivery, LTE timing and formal escalation still require separate evidence.

### Device health and connectivity · 2026-12-20

**SW-03 · 07, 08, 10 and 11 · FR-13/14 and NFR-05–07 preparation** · Codex on Windows, branch `feature/device-health-and-connectivity` after `d2d2742`. Synthetic data only. [Migration 009](../backend/migrations/009_device_health.sql) stores optional [upload plans and queue counts](../docs/telemetry-contract.md#upload-plans-and-queued-readings) with the original observation. The [scheduler](../backend/health-scheduler.mjs) now runs independently of the replay loop in signed-in and public services. Previously the standalone service started it only for public reads.

| Procedure | Verified workstation result |
|---|---|
| `npm.cmd --prefix contracts test` | 31 passed. Ten [timelines](../contracts/fixtures/delivery.json) including two-cycle batching, announced suspension and delayed older plans. The compact body bound remains 507 bytes. |
| `npm.cmd --prefix backend test` with Git OpenSSL, `ATLAG_ZIG` pointing to Zig 0.14.1, `ATLAG_BROWSER_CHECK=1` and no board port | 36 passed and USB skipped. Node 24.11.1, npm 11.6.2, PostgreSQL 18.7 and Edge 159.0.4402.72. Checked immutable report retries, signed-in health history, missing voltage, role restrictions and desktop and phone layouts. The first run reached the sign-in limit. Reusing the Officer session kept the test within the existing limit. |
| `node --test dashboard/checks/simulator.test.js` | Four passed. At 15-minute sampling the portable monitor sent 1, 0, 2, 0, 0 and 3 readings for synthetic inputs of 3.92, 3.65, 3.65, 3.55, 3.55 and 3.92 V after startup. |
| `npm.cmd --prefix dashboard run build` and [preview workflow](../dashboard/checks/fixture-preview.js) with the pinned Playwright CLI | Vite 8.4.2 built the dashboard. Edge passed the fixture checks at 1440 and 390 pixels, including the intentional map outage and retry. |
| `node backend/workstation-demo.mjs --signin` with a disposable Officer, then GET both deployment details | South inlet showed 15-minute sampling, 30-minute uploads and one queued reading. West drain had a suspended schedule, unknown queue and no current condition. Both had null voltage and an initial health event. |
| Start [server.mjs](../backend/server.mjs) on loopback with only the signed-in reader, a temporary PostgreSQL cluster and one 37-minute-old Normal sample and receipt. Query `demo_health_events` at startup and after 62 seconds without dashboard requests. | On the repeat run the service recorded Online/Fresh at 09:55:27.565 UTC and Stale/Stale at 09:56:27.671 UTC, 60.106 s apart. The first harness exited during cleanup. Stopped and removed that temporary cluster, then repeated with the server's own shutdown handler. |

The [signed-in replay](../backend/checks/operator-access.mjs) checked an empty registry, an unseen installation and an uncertain clock with both sensor faults. After the 08:00 PHT Normal measurement, the scheduler recorded Stale at 08:37:30 and Offline at 09:30. A 07:45 reading delivered at 09:31 restored contact. The latest measurement stayed at 08:00 with no current condition until a fresh 09:32 reading. Later, a suspended upload plan and two queued readings gave way to resumed uploads and zero queued while the Critical alert remained held.

**Provisional** · Use 2.5× and 6× the expected upload interval for missed contact. With a 30-minute batch these are 75 and 180 minutes. A 15-minute sample still ages at 37.5 minutes. Legacy records assume one upload per cycle. Only an explicit suspension removes the deadline. The event log records changes observed on scheduler passes and can miss shorter interruptions.

**Open** · Confirm the reporting protocol, missed-upload thresholds and review policy for extended pauses on the physical node. Field power calibration, sensor disconnects, LTE reliability, queue capacity and availability denominators still require [validation](../docs/validation-plan.md#non-functional-requirements).

### Dynamic configuration and simulation · 2026-12-19

**SW-02 · 07, 11 and 13 · FR-05–08/16/17 and NFR-14 preparation** · Codex on Windows, branch `feature/dynamic-device-configuration` after [15fbf25](https://github.com/Leobert-0/atlag-node-capstone/commit/15fbf25). Synthetic inputs only. The [simulated producer](../backend/simulation-feed.mjs) requests [settings](../docs/telemetry-contract.md#signed-in-actions-and-settings) over authenticated loopback HTTPS. The [monitor adapter](../backend/simulation-monitor.mjs) runs the shared C++ rules. [Migration 008](../backend/migrations/008_applied_settings.sql) preserves reported revisions separately from configuration history.

| Procedure | Verified workstation result |
|---|---|
| `npm.cmd --prefix backend test` with Git OpenSSL, `ATLAG_ZIG` pointing to Zig 0.14.1, `ATLAG_BROWSER_CHECK=1` and no board port | 33 passed, USB test skipped. Edge covered signed-in desktop and phone layouts, configured and unreported settings, reported version 0, role restrictions and evidence recovery. |
| `node --test backend/checks/live-workstation.test.mjs` with Git OpenSSL | Six passed including the additional upgrade case. The [replay](../backend/checks/live-workstation.test.mjs) preserved a legacy record after a lost receipt and left independent credentials unchanged. Older, conflicting and invalid settings were rejected. |
| `python edge/firmware/checks/build_browser.py <zig.exe>` then repeat with `--check` | Rebuilt the WebAssembly adapter with Zig 0.14.1. The byte comparison passed. |
| `python edge/firmware/checks/check_rules.py <zig.exe> c++`, `node --test dashboard/checks/simulator.test.js`, `npm.cmd --prefix contracts test`, `npm.cmd --prefix dashboard run build` | 13 portable rule checks, three simulator checks, 26 contract checks and the dashboard build passed. |

With two Clear samples at 0 and 900 seconds, 30 cm against 50 cm gave 60%. The second decision was Warning at a 50% Warning threshold and Normal at 65%. In a separate continuous run, the configured revision changed to 1 while the latest reading still reported 0. Backlog retained version 0. New measurements applied version 1. The measured state reached Normal while the held Warning remained in recovery.

An interrupted reading from deployment A survived another edit, relocation and a PostgreSQL restart with its original ID, timestamp and revision. Deployment B started at 40% using a 75 cm reference with no earlier baseline or held alert. Its next steady reading was Normal. History retained both installations and the two threshold edits remained in the audit log.

**Provisional** · Newly registered or moved simulated nodes use a steady 30 cm input. A threshold-only change preserves water history and the held alert and restarts the recovery timer. **Open** · Device synchronization, calibration, physical module replacement and field timing require separate evidence. No board was connected for these checks.

### Evidence upload status · 2026-12-19

**SW-01 · 02, 08–11 · FR-09/10/13 and NFR-09/13 preparation** · Codex on Windows, branch `feature/evidence-upload-status` after [8a89c5a](https://github.com/Leobert-0/atlag-node-capstone/commit/8a89c5a). Synthetic inputs only. The [report examples](../contracts/fixtures/evidence-status.json), [migration 007](../backend/migrations/007_evidence_reports.sql) and [Node Detail](../dashboard/src/Detail.jsx) preserve each observation and its image association across retries.

| Workstation procedure | Verified result |
|---|---|
| `npm.cmd --prefix contracts test` | 26 passed. Compact telemetry upper bound remained 507 bytes. Pending, no-photo and failed reports measured 26, 23 and 25 bytes separately. |
| `npm.cmd --prefix backend ci` then `npm.cmd --prefix backend test` with Git OpenSSL, `ATLAG_BROWSER_CHECK=1` and no board port | 30 passed, USB test skipped. [Persistent replay](../backend/checks/live-workstation.test.mjs) kept the same counts of reports, readings, images and transitions after a lost reply and PostgreSQL restart. |
| `node --test backend/checks/ingest.test.mjs` with Git OpenSSL and browser checks off | 20 passed after adding exact boundary checks. Accepted 512-byte telemetry, a 32-byte report and a 40,000-byte framed body. Rejected one extra byte in each case. [Database tests](../backend/checks/demo-reads.mjs) covered conflicts, interrupted delivery, earlier read times, JSON/CSV, purge at 720 hours and replay without restoring a JPEG. |
| `node --test dashboard/checks/simulator.test.js` and `npm.cmd --prefix dashboard run build` | All three checks and the production build passed. |
| Start `node backend/workstation-demo.mjs` and query demo Overview and Detail | Ten active nodes. Canal inlet had unknown intent. West crossing reported no new photo and kept the earlier image. North channel was pending and Footbridge failed. |

In the [three-session browser test](../backend/checks/alert-display.test.mjs), Officer and Maintenance saw Warning within 15.3 seconds and its pending photo arrived on refresh. All three saw Critical within 30.2 seconds including an 18-second pre-send wait. The reported failure left the earlier Warning photo and original time visible. A late Critical JPEG replaced it. Only a download failure offered Retry image. The Viewer had no photo access. Timings start at the simulated decision and the logged ACK now includes both telemetry and status receipts.

**Provisional** · The extra status PUT is a workstation extension. **Open** · Confirm device support, retry limits, network cost, power-loss recovery and delivery over LTE. No board or field checks were run.

### Software roadmap baseline · 2026-12-19

**Documentation · Build items 01 and 15** · Recorded baseline 1.0 in `context/software-roadmap.md` with the next action under Software handoff. On Windows, checked the Markdown with Python 3.12.5. Compared the work-order links and section IDs with SW-01 through SW-15 in sequence, confirmed all six phases and a build mapping and verification criterion for each milestone, resolved local links and headings, and checked referenced commits against Git history. Passed `git diff --check`. No application code or acceptance results changed.

### Delayed telemetry and image recovery · 2026-12-19

**11 and 12, FR-09/10/13/16, NFR-04/12 preparation** · Codex, Windows, Node 24.11.1, npm 11.6.2, embedded PostgreSQL 18.7 and Edge 159.0.4402.55. The [three-session check](../backend/checks/alert-display.test.mjs) uses the camera variant of the SIM-01 / DEMO-A trace, with the generated JPEG for both events. Officer and Maintenance open Node Detail at 1440 and 390 pixels. Viewer opens Overview at 1440 pixels. All three sessions use separate accounts and cookie stores.

Elapsed milliseconds start at the WebAssembly decision. The Critical pre-send wait measured 18,006.9 ms and is included in the acknowledgement and display times. All five permitted displays met the provisional 60-second target in this run.

| Decision | Decision UTC | PostgreSQL receipt UTC | ACK (ms) | Officer (ms) | Maintenance (ms) | Viewer (ms) |
|---|---|---|---:|---:|---:|---:|
| Warning · 25 cm | 06:01:56.891 | 06:01:56.898 | 8.2 | 15,386.4 | 15,387.3 | Excluded |
| Critical · 40 cm | 06:02:27.088 | 06:02:45.128 | 18,041.7 | 30,188.3 | 30,191.2 | 30,200.0 |

- **Evidence** · Sent each JPEG after the alert appeared. The Warning photo retained its capture time and earlier-evidence label during Critical. Submitting the escalation photo twice left one record for each event. The first implementation left a stalled download pending on retry. The final test verified request cancellation, recovery from a stalled Maintenance download and an Officer HTTP 503, successful JPEG decoding, preserved draft and Viewer HTTP 403.
- **Regression** · Ran `npm.cmd --prefix backend test` with Git OpenSSL and `ATLAG_BROWSER_CHECK=1` (29 passed, physical USB test skipped), `npm.cmd --prefix contracts test` (25/25), `node --test dashboard/checks/simulator.test.js` (3/3) and `npm.cmd --prefix dashboard run build` (passed). The [reproduction guide](../backend/README.md#measure-alert-display-time) includes a focused command.
- **Access** · Ran `node --test backend/checks/ingest.test.mjs` with Git OpenSSL, `ATLAG_BROWSER_CHECK=1` and `npm_execpath` set to npm's CLI. All 21 tests passed, including [browser responses](../backend/checks/operator-access.mjs) for a 401, 403 and 404 during the image download. A 401 returned to sign-in. Denied or missing images offered no retry and displayed no photo.

### Alert display and recovery · 2026-12-19

**11, FR-12–15, NFR-04 preparation** · Codex, Windows, Node 24.11.1, npm 11.6.2, embedded PostgreSQL 18.7, Playwright Core 1.65.2, Edge 159.0.4402.55. The [test](../backend/checks/alert-display.test.mjs) ran five [shared records](../contracts/fixtures/observations.json) for SIM-01 / DEMO-A with the compiled WebAssembly monitor, 50 cm reference and initial thresholds. The acquisition times were shifted together to end at setup. The test used a temporary database and loopback HTTPS. Both signed-in Officer views were open before each decision. Elapsed time starts at the rule result and ends at the first browser check that found the badge inside the viewport. All four checks met the provisional 60 s target in this run.

| Synthetic decision | Decision UTC | PostgreSQL receipt UTC | ACK (ms) | Overview 1440 × 900 (ms) | Detail 390 × 900 (ms) |
|---|---|---|---:|---:|---:|
| Warning · 25 cm | 05:30:00.338 | 05:30:00.344 | 7.8 | 15,077.3 | 15,071.9 |
| Critical · 40 cm | 05:30:15.424 | 05:30:15.456 | 34.1 | 15,267.2 | 15,265.7 |

- **Recovery** · After timing, advanced the browser clock to exercise a 503, manual retry, timeout, reconnect and hidden tab. The previous readings stayed hidden during failure. An unsaved note survived both failures, required review after the probe fault and disappeared on session denial. The new observation was Undetermined with Critical held. An earlier test arrangement placed the probe fault in the future. Anchoring the final sample at setup preserved the intended intervals and the existing future-record exclusion.
- **Regression** · From the root with Git OpenSSL and `ATLAG_BROWSER_CHECK=1`, ran `npm.cmd --prefix backend test` (28 passed, physical USB test skipped). Passed `npm.cmd --prefix dashboard run build`, `node --test dashboard/checks/simulator.test.js` (3/3), `npm.cmd --prefix contracts test` (25/25), `python -m unittest discover -s edge/ml` (4/4) and `python -m unittest discover -s edge/firmware/tools` (10/10). For `python -m unittest discover -s edge/firmware/checks -v` (8/8), used the bench Python 3.12.5 environment with pyserial 3.5 because the default interpreter lacked that package. No board or field connection was used.

### Collection preparation · 2026-12-13

- **06, FR-03 and NFR-01/13 preparation.** Compared the request scope, independent reviews and boundary cases with Chapter 2 §2.7.5 and Table 2.26. The first request covers handheld reference stills only. Keep public image use, equipment installation and changes of scope separate. The 10% and 50% boundary cases remain **Provisional** pending agreement on examples and the site reference.
- Verified the [private-copy procedure](../docs/collection/README.md#maintain-a-private-record) on Windows PowerShell. Python CSV checks found unique headers and no records in all three templates. Nine shared session fields match the upload validator. Each photo retains its own capture time in the app. Checked working copies with `git check-ignore`. Inspected all four pages of the unsigned local Word packet using the alternate document renderer. No identifying records belong in the repository.
- **Open.** Agree authorized sites, allowed dates, roster, storage, deadlines and deletion procedure with the responsible parties. Confirm a second physical device can join the practice session. Freeze the labeling guide with private calibration examples before studying original photographs. The workspace does not verify signatures, enforce visit dates or automate training-copy deletion.

### Photo labeling · 2026-12-13

- **06, FR-03 and NFR-01/12/13 preparation.** Ran `npm.cmd --prefix backend test` on Windows with Node 24.11.1, npm 11.6.2, Git OpenSSL, PostgreSQL 18.7, Edge, Python 3.12.5 and Pillow 12.3.0. Set `ATLAG_BROWSER_CHECK=1`, `ATLAG_DATASET_LAN_TEST=1` and `ATLAG_CHECK_TRAINING_INPUTS=1`. All 26 checks passed. The [dataset test](../backend/checks/dataset.test.mjs) used 14 synthetic PNGs, authenticated clients, a private IPv4 HTTPS listener and a temporary database. It exercised two-photo batch import, account creation and revocation, invalid input, exact and possible duplicates, independent reviews, a third-person decision, concurrent submissions, stale export rejection, deletion and restart. Reviewed layouts at 1440 and 390 pixels. No second physical device was involved.
- The exported ten completed study fixtures included nine matching pairs and one adjudicated decision. One unassessable original stayed separate from class totals. Practice and pending originals stayed out of the export. The existing manifest tool accepted the CSV, all original hashes matched and the ML loader read 96 × 96 RGB train and validation crops. These results verify the handoff only. The study dataset, measured agreement, trained release and hardware verification remain **Open**.
- Also ran `npm.cmd --prefix contracts test` (21/21), `python -m unittest discover -s edge/ml` (4/4) and `npm.cmd --prefix dashboard run build` (passed). Training-image deletion and export retention are manual. Agree handling terms and verify certificate trust on each client before collecting study originals.

### Hardware-free checks · 2026-12-12

- **Simulator.** With Zig 0.14.1, ran `python edge/firmware/checks/build_browser.py <zig.exe> --check` for a byte match, `node --test dashboard/checks/simulator.test.js` (2/2), `python edge/firmware/checks/check_rules.py <zig.exe> c++` (7/7) and `npm.cmd --prefix contracts test` (21/21). The [adapter](../edge/firmware/checks/simulator.cpp) matched all six observations. Separate checks exercised low voltage, LTE loss and backlog delivery. Ran `npm.cmd --prefix dashboard run build` and the [Edge preview workflow](../dashboard/README.md#verify-the-production-preview) at 1440 and 390 pixels, including Critical, a held alert, replay and reset.
- **Training.** Python 3.12.5, TensorFlow 2.20.0, Keras 3.16.0, NumPy 2.5.5 and Pillow 12.3.0. Ran `python -m unittest discover -s edge/ml` (4/4) and all four [training checks](../edge/ml/README.md#train-and-export) on 40 synthetic originals with held-out images removed. The 96 × 96 INT8 exports measured 11,072 bytes for CNN, 305,528 for MobileNetV1 and 622,936 for MobileNetV2 with either random or ImageNet initialization. All four produced three INT8 scores and passed changed-byte and changed-split rejection. Temporary models were discarded. These sizes describe synthetic runs only. The pinned interpreter emitted a deprecation warning.
- **Registration.** With Git OpenSSL, `ATLAG_BROWSER_CHECK=1` and `ATLAG_ZIG` set, `npm.cmd --prefix backend test` passed 24/24. The [signed-in browser check](../backend/checks/operator-access.mjs) simulated tile failure, entered coordinates, selected a new point, compared both saved values against PostgreSQL, then exercised the relocation picker at desktop width. The existing API checks verified roles, relocation and audit history.

### Foundation evidence · 2026-12-10

- **01, initial GitHub snapshot prepared (2026-12-13).** Reviewed the staged files on Windows with Git 2.52.0, Node 24.11.1, npm 11.6.2 and Python 3.12.5. Ran `npm.cmd --prefix contracts test` (21/21), `node --test dashboard/checks/simulator.test.js` (2/2), `python -m unittest discover -s edge/firmware/tools` (10/10), `python -m unittest discover -s edge/ml` (4/4) and `npm.cmd --prefix dashboard run build` (passed). These checks used synthetic inputs. Physical trials remain Open.
- **01, verified.** Initialized one local Git repository and scaffolded the four implementation areas. The handoff placed the context guides in `docs/` while AGENTS.md linked to `context/`. Moved the guides to the documented locations. Chapters and technical specifications remain under `docs/`.
- **02, verified for synthetic inputs.** From the root, ran `npm.cmd --prefix contracts ci --ignore-scripts --no-audit --no-fund` and `npm.cmd --prefix contracts test`. All 10 checks passed. Six observations exercise startup, Normal, Warning with a failed camera, Critical with degraded power, sensor loss with a held alert and a lower Maintenance Alert during the hold. Independent receipt timelines include stale/offline boundaries, old data after reconnect and a late Warning after a newer Critical. Relevant requirements are FR-05/06/08/10/13/14 and NFR-09. These checks establish expected inputs/outputs for later implementation.
- **Byte budget.** Compact samples measured 314–355 bytes. The profile's conservative bound across independent field maxima is 507 bytes. JPEG size, modem overhead, queue persistence, firmware serialization and monthly field traffic remain unmeasured.
- **Chapter discrepancy.** Chapter 1 requires qualifying elevated level and severe blockage at the observations used for a sustained rise. Chapter 2 §2.7.1 pseudocode explicitly checks the current class and two water changes. Follow Chapter 1 and the telemetry contract for the host reference. Confirm the qualifying-observation policy with the team before field calibration.

### Implementation areas

- **04/11, FR-13/15 and NFR-11, workstation map verified (2026-12-12).** On Windows, ran `npm.cmd --prefix dashboard run build`, the [fixture browser workflow](../dashboard/checks/fixture-preview.js), `npm.cmd --prefix backend test` with Git OpenSSL, `ATLAG_BROWSER_CHECK=1` and Zig 0.14.1 (24/24) and `npm.cmd --prefix contracts test` (21/21). Edge loaded eight real OpenStreetMap tiles on desktop and four on phone. The 1440 and 390 pixel checks used stubbed tiles for interaction, offline retry, list navigation, fitting distant sites and co-located marker links. The [persistent test](../backend/checks/live-workstation.test.mjs) compared each of ten new registrations and latest records to the [fixture coordinates](../contracts/fixtures/atlag.json).
- **Location discrepancy.** The earlier simulation grid near 14.85° N, 120.81° E is north of the Atlag view. Preserved saved records and gave new demos fictional coordinates near the Atlag reference in the [Malolos plan](https://maloloscity.gov.ph/wp-content/uploads/2023/05/City-of-Malolos-DRRM-Plan-2022-2026.pdf#page=87). OpenStreetMap standard tiles are **Provisional** for interactive demos. Field site coordinates, provider approval and network availability remain **Open**.

- **08–13 and 15, persistent workstation simulation (2026-12-12).** Ran `npm.cmd --prefix backend run demo:live` on Windows, set two local demo passwords, signed in on Edge at 1440 × 900 and 390 × 900, stopped with `q`, then restarted without reprovisioning. Both logins worked. The ten simulated installations remained and SIM-09 and SIM-10 advanced from reading 2 to 3. The [integration check](../backend/checks/live-workstation.test.mjs) restarted PostgreSQL 18 after a lost Critical and JPEG reply. The retry preserved reading, JPEG and transition counts and the earlier officer acknowledgement. The simulator excludes closed, non-simulated and revised installations. Verified software portions of FR-08–10/12–17 and NFR-07/12/15. Real flash, LTE, clock behavior and device settings adoption remain Open.
- **12–13, signed-in password changes (2026-12-12).** Added migration 006 and tested a wrong current password, bad origin, attempted account substitution, two simultaneous changes, old login rejection, revocation of two sessions, a single credential-free event and new login after restart. One early Edge run missed the success notice. Reused the current tab’s broadcast channel to prevent a second local expiration event. Two subsequent full runs passed. The phone workflow rejected mismatched confirmation, saved a new Maintenance password and signed in again. Forgotten-password recovery and field policy remain Open.
- **Workstation regression (2026-12-12).** Node 24.11.1, npm 11.6.2, Python 3.12.5 and Zig 0.14.1. Ran `npm.cmd --prefix backend test` with Git OpenSSL, `ATLAG_BROWSER_CHECK=1` and `ATLAG_ZIG` (24/24), `npm.cmd --prefix contracts test` (21/21), `python edge/firmware/checks/check_rules.py <zig.exe> c++` (7/7), `python -m unittest discover -s edge/firmware/tools` (10/10), `python -m unittest discover -s edge/ml` (4/4) and `npm.cmd --prefix dashboard run build` (passed). C++ replay matched the [recovery sequence](../contracts/fixtures/replay-tail.json) through a second cycle for both camera profiles. Only synthetic inputs were used.

- **15, verified planning calculations (2026-12-12).** On Windows with Node 24.11.1, ran `node contracts/evaluation/compare.mjs` and repeated with `--input contracts/evaluation/example.json`. The [report](../docs/chapter-3-comparison.md) matched Tables 3.16 and 3.22. D3 scored 82.46, D1 69.40 and duty-cycled D2 61.00. D1 led only in sensitivity run 5. The synthetic PHP 9,500 and 1.12 Wh/day scenario changed D3 to 75.76. All 21 `npm.cmd --prefix contracts test` checks passed, including changed minima, ties, missing data, mixed-source rejection and target boundaries. Scores remain planning comparisons until reviewed measurements and ratings exist.
- **NFR-16, prepared (2026-12-12).** Ran `node contracts/evaluation/compare.mjs --costs contracts/evaluation/costs.json`. All 12 hardware groups and two service charges were correctly open. The [cost tests](../contracts/evaluation/compare.test.mjs) distinguished a missing quote from an included zero-cost item and kept PHP 299.99/month separate from a PHP 7,200.60 synthetic unit. Dated supplier records and client review remain **Open**.
- **NFR-09 discrepancy.** Table 3.8 assumes 215 bytes. The v1 Normal fixture encoded to 314 bytes and the largest fixture to 355 bytes. Repeating the largest size every 15 minutes for 30 days plus 1,200 images at 40,000 bytes leaves 977,600 bytes for all other traffic. At the 512-byte limit every five minutes the same image count exceeds 50 MB by 2,423,680 bytes before overhead. Use encoded sizes for projections and count modem traffic including replies, TLS and retries in trials. The event budget stays **Provisional**. For FR-11, compare the 23.1 J active estimate separately from the similarly valued synthetic wake-to-wake trace that includes 4.45 J of sleep.
- **14–15, NFR-11 rehearsal (2026-12-12).** Ran the [timer](../contracts/evaluation/first-use.mjs) interactively with `record synthetic P901 phone 390x900`, read `summary synthetic` and confirmed a desktop retry of P901 was rejected. Removed the rehearsal record. The [tests](../contracts/evaluation/first-use.test.mjs) distinguish 30.000 from 30.001 seconds and retain wrong, assisted and incomplete attempts. Participant evidence remains **Open**.
- **Regression (2026-12-12).** With Git OpenSSL, `ATLAG_BROWSER_CHECK=1` and `ATLAG_ZIG` set to Zig 0.14.1, `npm.cmd --prefix backend test` passed 21/21 including ten identities, four roles and desktop/phone recovery. Ran `npm.cmd --prefix dashboard run build` and the [Edge preview workflow](../dashboard/README.md#verify-the-production-preview) successfully. Python 3.12.5 passed `python -m unittest discover -s edge/firmware/tools -v` (10), `python -m unittest discover -s edge/ml -v` (4) and `python edge/firmware/checks/check_rules.py <zig.exe> c++` (6). All inputs were synthetic.

- **13, verified with synthetic installations (2026-12-12).** Ran `npm.cmd --prefix backend test` on Windows with [Git OpenSSL, ATLAG_BROWSER_CHECK=1 and ATLAG_ZIG pointing to Zig 0.14.1](../backend/README.md#enable-synthetic-reads). All 21 checks passed. The [operator workflows](../backend/checks/operator-access.mjs) covered direct role and origin denials, duplicate acknowledgement retries, separate notes, reload and History, Warning to Critical review, account revocation, competing threshold changes, simulated node registration and atomic relocation. Edge exercised Officer at 1440 × 900 and Administrator at 390 × 900. Audit rows retained actor, time and affected record or revision. One host executable replayed a steady 30 cm against a 50 cm reference at 0 and 900 s. The second state changed from Warning to Normal after the authenticated settings API returned a 65% Warning threshold in place of 50%. Also passed `npm.cmd --prefix dashboard run build`, all 10 `npm.cmd --prefix contracts test` checks and all six `python edge/firmware/checks/check_rules.py $zig c++` checks. Covers workstation portions of FR-15–17 and NFR-12/14. The provisional policy requires a fresh acknowledgement after severity changes. Confirm with personnel. Device adoption and calibration remain Open.

- **12, verified with synthetic installations (2026-12-12).** Ran `npm.cmd --prefix backend test` with `ATLAG_BROWSER_CHECK=1` and Git OpenSSL on Windows. All 19 backend/browser tests passed against PostgreSQL 18.7. The [operator access checks](../backend/checks/operator-access.mjs) exercised four independent accounts over HTTPS, role-specific landing screens at desktop and phone widths, failed sign-in, reload, session expiry, cross-tab logout and account disable/re-enable. Direct requests verified 401 for missing/expired sessions, 403 for denied routes and CSV, 404 for expired evidence, and successful JPEG decoding for Officer and Maintenance. The protected build excluded the public fixture JPEG. The original fixture production build succeeded and all ten contract tests passed. The [local launcher](../backend/workstation-demo.mjs) also completed the hidden password prompt and normal shutdown. Covers the workstation read/session portions of FR-16 and NFR-12/13.
- **Viewer discrepancy and provisional decisions.** Chapter 2 Table 2.24 names escalated Critical alerts for the CDRRMO viewer. The earlier role preview included Warnings. The signed-in service limits Viewer counts, registry filters and paginated history to held Critical alerts and withholds image access. A direct filter for a Warning-only node returned no records. Held Critical is a simulation proxy pending a confirmed escalation workflow. Accounts have one role and an eight-hour absolute session lifetime. Authenticated CSV remains disabled until the team grants export rights. Field access, officer actions and administrative edits remain Open.

- **11 and 15, connected workstation evidence (2026-12-11).** On Windows, Node 24.11.1, PostgreSQL 18.7 and Edge, ran `npm.cmd --prefix backend test` with `ATLAG_BROWSER_CHECK=1` and the [documented OpenSSL setting](../backend/README.md#enable-synthetic-reads). The [database monitoring workflow](../dashboard/checks/database-monitoring.js) and [History workflow](../dashboard/checks/database-history.js) ran at 1440 × 900 and 390 × 900. Ten active LOAD identities shared deployment codes without sharing readings. The former LOAD-0 installation stayed out of monitoring. A probe failure showed Undetermined alongside the held Critical. The PHOTO screen showed the earlier 10:14:58 PHT event reference for the 10:25 reading. A 503 produced a retryable read error. On the open detail screen, backlog restored contact while the old Normal remained dated and stale. A fresh arrival restored the measured-condition display on the next refresh. The [fixture browser checks](../dashboard/checks/fixture-preview.js) also passed on the production preview. Rebuilt with `npm.cmd --prefix dashboard run build`. NFR-15's simulation has workstation evidence. Physical NFR-04/07 timing and reliability and final Chapter 3 comparisons remain Open.
- **Local demonstration (2026-12-11).** `npm.cmd --prefix backend run demo` built the connected frontend and seeded a temporary PostgreSQL database. The opening projection showed ten registered simulated nodes, eight online, two open alerts, one offline and one never seen. One online node had a stale reading. The database mode presents geographic coordinates without a basemap, private event metadata, and read-only operational views. Preview roles are local demo controls.
- **06, preparation and scoring verified on synthetic metadata (2026-12-11).** Ran `python -m unittest discover -s edge/ml -v` on Python 3.12.5. Four checks passed, including both command-line entry points. Forty synthetic originals in ten sessions gave 39 matching label pairs and one adjudication. Reordering rows preserved splits, held-out groups stayed intact, and duplicate digests and unresolved disagreements failed validation. With all severe examples rejected and other assessable examples correct, end-to-end severe recall was 0 and assessable accuracy was 2/3 despite accepted-only accuracy of 1. These are arithmetic fixtures for NFR-01. Authorized original counts, trained candidates, INT8 metrics and board profiling remain Open. [Inputs and commands](../edge/ml/README.md).
- **Host regression (2026-12-11).** `npm.cmd --prefix contracts test` passed 10 checks. `python -m unittest discover -s edge/firmware/tools -v` passed 10. `python edge/firmware/checks/check_rules.py <zig.exe> c++` passed six C++17 replay checks using Zig 0.14.1. Inputs are the shared synthetic contract, calibration, rule and outbox fixtures.
- **09/11/15, synthetic retention under NFR-13 (2026-12-11).** The final browser-enabled backend run passed 16/16 checks on PostgreSQL 18.7. Migration 003 and the [simulation maintenance CLI](../backend/README.md#exercise-retention-in-a-synthetic-database) preserve the original ingest receipt after clearing stored JPEG bytes. One millisecond before the 720-hour deadline, sweep preserved the image. At equality it purged an unheld image, while two incident holds kept another image private. Releasing the last hold cleared the bytes and recorded the disposition. An identical device retry returned the original receipt without restoring the image. The simulated-data sweep skipped a test record marked as a field node. Audit events record the maintenance database actor. Production scheduling, retention of backups, authorization and incident review remain Open.

- **10, verified for synthetic inputs (2026-12-11).** PostgreSQL 18.7 and the [demo read checks](../backend/checks/demo-reads.mjs) reproduced all five shared delivery scenarios. At 15-minute cadence, scheduler passes at exactly 37.5 and 90 minutes recorded Stale and Offline. Backlog restored Online while the reading remained stale until a fresh sample arrived. Checks covered never-seen and uncertain-clock cases, ranking equal-severity alerts by time open, recovery and reopening, and expiry of evidence references. A 251-record same-timestamp export crossed the 250-row page boundary and matched JSON order with every ID present once. The simulation reader could not read field records, JPEG bytes or node credential digests. Covers workstation portions of FR-13–15/17.
- **11, in progress (2026-12-11).** Ran `npm.cmd --prefix backend test` with `ATLAG_BROWSER_CHECK=1` and [the documented OpenSSL setup](../backend/README.md#enable-synthetic-reads). The suite reported 14/14 passing. The Officer History screen displayed the queued 40 cm / 80% Critical observation with its original timestamp and held Critical alert at 1440 × 900 and 390 × 900. Filters, archive CSV, paging and retry after a 503 passed. Rebuilt with `npm.cmd --prefix dashboard run build`, ran the [original fixture workflow](../dashboard/README.md#verify-the-production-preview) on both viewports, and reran the 10 contract and 10 Python calibration/queue checks successfully. The browser uses synthetic data. Board acquisition, LTE-to-screen timing and the remaining connected screens are open.

- **08, verified on the workstation, board implementation open (2026-12-11).** Ran `python -m unittest discover -s edge/firmware/tools -v`. All ten checks passed (five queue and five calibration). The queue replayed the shared six-record profile in integration. Host checks exercised restart-safe identity, preserved cycle energy, measurement ordering, power gating, independent JPEG eligibility/ACKs, the 40,000-byte image boundary, queue-full rollback, permanent rejection, retry and deadline. SQLite capacity counts payload bytes. ESP32 flash overhead, abrupt power loss, LTE success rate, modem overhead and transmit energy remain **Open** for FR-08–11 and NFR-07–09.
- **09, verified for synthetic ingest (2026-12-11).** Ran `npm.cmd --prefix backend ci` and `npm.cmd --prefix backend test` with the [Windows test setup](../backend/README.md). Six integration checks passed against PostgreSQL 18.7 using loopback HTTPS. A lost telemetry ACK and three lost image ACKs left seven observations, one 35,271-byte generated JPEG with its original capture time, and exactly two held-alert transitions. A new client process retried only the JPEG. Simultaneous identical requests returned identical ACKs. Conflicts returned 409, and a forced database failure rolled the observation back and returned 503. Re-ran `npm.cmd --prefix contracts test`, all ten passed. Covers workstation portions of FR-10/12 and NFR-07/12.
- **15, partial software evidence (2026-12-11).** The SQL alert-transition view follows trusted measurement order. A late Warning inserted before Critical in history and an uncertain-clock record did not alter that sequence. Ten simulated node credentials ingested independently. One node reused a record ID in a second deployment and a late Critical remained solely in the closed installation. This covers ingest isolation and part of FR-15/NFR-15. The full dashboard scale scenario remains open.
- **Storage decision.** The synthetic ingest service uses bounded private PostgreSQL binary storage for JPEGs, which commits the bytes and metadata atomically. The simulation read routes expose event metadata. Confirm the production evidence store, retention/incident handling and field credentials before real imagery.

- **05, in progress.** Python 3.12.5 on Windows. Ran `python edge/firmware/tools/calibrate.py edge/firmware/fixtures/calibration-demo.json` and `python -m unittest discover -s edge/firmware/tools -v`. Five calibration tests passed. Raw synthetic echoes reproduced all six shared heights and percentages, including probe failure. One deliberately invalid sample out of six gave 16.67% invalid. The five valid reference pairs gave MAE 0.50 cm and signed bias +0.10 cm. The synthetic 900 s load trace integrated to 23.10 J including 4.45 J during sleep. These numbers verify arithmetic only. FR-01/02/04/11 and NFR-03/08/10/14 still need applicable board and field evidence.
- **07, in progress.** Compiled the portable C++17 core with Zig 0.14.1 on Windows, using `python edge/firmware/checks/check_rules.py <path-to-zig.exe> c++`. Six rule tests passed, including replay against all six wire records, threshold equality, two non-overlapping severe-rise windows, withheld class, hold and recovery, power batching, and uncertain or duplicate sample time. The ten shared contract checks also passed. Host evidence covers portions of FR-05–07. ESP-IDF build, RTC persistence, watchdog and start-to-start timing under NFR-05/06 remain open. [Inputs, commands and integration notes](../edge/firmware/README.md).

The production-preview browser check also exercised the exact 37.5-minute stale boundary and a failed schematic image request. Keyboard/list navigation continued to work with the map unavailable. Calculated contrast from rendered text/background colors measured 5.80:1 for the overview timestamp, 8.51:1 for selected navigation, 14.12:1 for Critical badge text, 14.15:1 for Warning badge text and 5.95:1 for the maintenance link. Impeccable's detector flagged Inter as common. The project tokens explicitly select it as the available licensed fallback.

- **03–04, verified for synthetic inputs on 2026-12-10.** Ran the production build and [browser procedure](../dashboard/README.md) with Edge 158 at 1440 × 900 and 390 × 900. The workflows passed on both sizes. Checked keyboard map activation, return from evidence to the maintenance list, a Critical alert held through sensor loss and recovery, an officer acknowledgement, a closed-deployment CSV download, restored contact carrying stale readings, and role-specific entry states. Inspected rendered sign-in, overview, detail, maintenance and history screens. [Desktop capture](../dashboard/checks/screenshots/overview-desktop.png) · [Phone capture](../dashboard/checks/screenshots/overview-phone.png).
- **Scope.** FR-13–17 and NFR-11 have fixture evidence. Host checks do not establish field authorization, durable audit, private evidence handling or the 30-second first-time usability target. The preview uses fictional sites, a local schematic, one generated evidence image and locally served Inter per the UI tokens. A licensed tile source, surveyed sites and stakeholder trials remain **Open**.

| Area | Status | First evidence to record |
|---|---|---|
| `dashboard/` | Verified with fixtures and connected synthetic operations and History | Browser workflows above. First-time participant measurements pending. |
| `backend/` | Verified for synthetic ingestion, reads and image retention | Idempotent replay, contact, priority, dated evidence references, history/CSV and simulated hold/release/purge verified. Production retention and field-user access pending. |
| `edge/ml/` | Manifest, training, INT8 conversion and scoring verified with synthetic inputs | First authorized original-frame manifest, label agreement and held-out candidate evaluation pending. |
| `edge/firmware/` | In progress | Host calibration, decision core and persistent queue reference verified. Board calibration, flash and first complete cycle pending. |
| Authentication | Verified with synthetic accounts | Server-side sessions, scoped reads, protected images, audited writes and password changes exercised. Field grants and account recovery remain Open. |

## Decisions Made During Planning

- Design 3, one ESP32-S3 prototype at authorized sequential deployments. Simulate additional nodes for NFR-15.
- One repo, four implementation areas. Classifier and ordered rules run on the device. PostgreSQL stores observations and alert history. React and Leaflet present them.
- Use Chapter 2 wireframe composition and the supplied visual analysis for styles. Source design files are not required at build time.
- Device authentication belongs to ingestion. Human sign-in is a future delivery phase that precedes field-user access.
- `UNDETERMINED` represents unavailable condition, with separate health flags. Older measurements and image capture times remain visible as history.

## Open Questions

| Decision | Status and way to close it |
|---|---|
| Site geometry and ROI | **Open.** Confirm site permissions, opening/section reference, datum, H_mount/H_canal, camera pose, sensor blind zone and relocation procedure with field measurements. |
| Thresholds and timing | **Provisional.** Verify 50/80%, 1/2 cm, two non-overlapping windows, 30-minute recovery and NFR-03 repeatability. Agree history tolerance/gap, sustained-condition observations, clock recovery and Undetermined cadence. |
| Dataset and release | **Open.** Agree retention and quality limits, label boundary examples, validation cutoff, board variant, input size, tensor arena and final INT8 candidate. |
| Transport and identity | **Provisional.** Confirm wire v1 bounds, sequence persistence, evidence commit/ACK, conflict handling, clock source, queue capacity/overflow and JPEG limits. |
| Power and device status | **Provisional.** Verify resting thresholds, charging instrumentation and whether SOC/runtime can be calibrated. Confirm [simulated upload schedules](../docs/telemetry-contract.md#upload-plans-and-queued-readings), extended pause handling and offline/health row ordering for field use. |
| Website access and alerts | **Open.** Confirm session policy, account provisioning, CSV/download permissions, privacy retention/incident procedures and who receives Critical notifications by which channel. |
| UI assets and infrastructure | **Open.** Confirm optional licensed Graphik asset, approved barangay mark, tile source/terms, map availability and storage/hosting choice. |
| Evaluation | **Open.** Agree trial dates and denominators, costs, stakeholder checks and evidence for enclosure integrity. Revisit Chapter 3 estimates with results. |

## Requirement coverage

This accounts for the 17 functional and 16 non-functional requirements against the [acceptance procedures](../docs/validation-plan.md). The [testing report](../docs/testing-report.md) separates workstation, bench, participant and field results. No participant or field result exists yet. The module entries above identify the commands and fixtures. A workbench or field target stays Open until the corresponding measurement exists.

| ID | Workstation or bench evidence | Open check unless marked Verified |
|---|---|---|
| FR-01 | [Autonomous power-on trials](#power-on-clock-comparison) and [PC-assisted frame timing](#device-qa-log) on USB | Repeated accuracy under field power, field inputs and operation across unplanned resets |
| FR-02 | [OV2640 color bars](#camera-input-preparation), [synthetic shifts](#synthetic-alignment-and-image-quality) and [physical shift and restoration](#physical-screen-target-alignment) | Authorized camera pose, reference marker, versioned site crop and installation check |
| FR-03 | [Manifest checks](../edge/ml/test_manifest.py), [INT8 round trip](../edge/ml/check_training.py), [candidate comparison and release package](#model-comparison-and-release--2026-12-25) and [offline practice inference](#offline-practice-inference) | Frozen study release, quality gate and offline parity on deployment examples |
| FR-04 | [1,024 synthetic combinations and probe loss replay](#dual-usb-header-review-and-echo-replay) on the ESP32-S3 | Physical probe, calibration and blind zone |
| FR-05 | [Exact and provisional ±6 s board replay](../edge/firmware/checks/check_rules.py) with microsecond boundaries, measured wake offsets, ties and missing levels | Trusted time, field matching tolerance, timestamp audit and relocation |
| FR-06 | [Ordered rules and recovery](../edge/firmware/checks/check_rules.py) and [on-board practice fusion](#offline-practice-fusion) | Confirm sustained-rise observations with physical inputs |
| FR-07 | [15/5/2-minute bench timing](#device-qa-log), [accelerated fusion wakes](#offline-practice-fusion), [battery recovery on the host](#battery-recovery--2026-12-31) | Measured night and low-power scheduling, physical battery policy |
| FR-08 | [Autonomous journal and USB replay](#usb-journal-and-recovery), [host buffering and recovery](#battery-recovery--2026-12-31) | Field telemetry per cycle, batching and LTE |
| FR-09 | [Stored OV2640 pattern and overflow](#usb-journal-and-recovery), [host event policy](../edge/firmware/tools/test_outbox.py) | Actual event eligibility, delivery, size and timing |
| FR-10 | [USB power cut, duplicate Critical receipt and local JPEG recovery](#usb-power-interruption), [database restart after lost reply](../backend/checks/live-workstation.test.mjs) and [three outages under load](#performance-and-reliability--2026-12-25) | Field queue and capacity, interruption during a write and chronological LTE replay |
| FR-11 | [Synthetic phase integration](../edge/firmware/tools/test_calibrate.py) | Calibrated load and independent charging measurements |
| FR-12 | [HTTPS ingest and storage rollback](../backend/checks/ingest.test.mjs), [restricted logins, restore and rollback](#deployment-rehearsal--2026-12-25) | Hosted server, bench deployment and field credential provisioning |
| FR-13 | [Phone and desktop views](../dashboard/checks/database-monitoring.js) with dated evidence | Hardware readings and evidence through to display |
| FR-14 | [Contact thresholds and backlog recovery](../backend/checks/demo-reads.mjs) and [signed-in scheduler](#device-health-and-connectivity--2026-12-20) | Physical outage, batching, suspension and reconnect |
| FR-15 | [Ranking and relocation](../backend/checks/demo-reads.mjs), [officer audit](../backend/checks/operator-access.mjs) and [simulated notifications](#critical-notifications--2026-12-20) | Authorized delivery, real alert review and escalation procedure |
| FR-16 | [Four session roles, direct denials, expiry](../backend/checks/operator-access.mjs), [account races and audit](#accounts-and-access--2026-12-23), [simulated escalation](#officer-escalation--2026-12-20) and [password change with revocation](../backend/checks/live-workstation.test.mjs) | Confirmed field permissions, recovery and review policy |
| FR-17 | [Filtered archive and large CSV comparison](#history-and-csv--2026-12-23) and [persisted actions](../backend/checks/operator-access.mjs) | Approved signed-in export roles, fields and field audit review |
| NFR-01 | [Held-out scoring arithmetic](../edge/ml/test_manifest.py), [dataset releases](#dataset-reports-and-releases--2026-12-25) and [one-time held-out scoring](#model-comparison-and-release--2026-12-25) | Authorized originals, actual accuracy and severe recall |
| NFR-02 | [Practice CNN size and parity](#offline-practice-inference) and [latency and memory with camera buffers held](#practice-inference-memory-and-latency) | Released model timing, size, peak memory and energy |
| NFR-03 | [MAE, bias, invalid fraction and repeatability](../edge/firmware/tools/test_calibrate.py) | Synchronized reference levels under site conditions |
| NFR-04 | [Browser refresh after recovery](../backend/checks/dashboard-browser.mjs) and [separate dashboard and delivery timings](#critical-notifications--2026-12-20) | Synchronized calculation-to-display latency over LTE |
| NFR-05 | [Cadence traces](../edge/firmware/checks/check_rules.py) and [60 s of synthetic load](#performance-and-reliability--2026-12-25) | Agreed evaluation period, scheduled denominator and availability |
| NFR-06 | [Power loss and fresh history](#usb-power-interruption), [watchdog recovery](#device-qa-log) and [repeated injected camera failures](#camera-recovery-with-injected-failures) | Physical camera and probe disconnections and field fault reporting |
| NFR-07 | [Retry and replay](../backend/checks/ingest.test.mjs), [backlogs across a database restart](#performance-and-reliability--2026-12-25) | First-attempt LTE rate and recovery within measured capacity |
| NFR-08 | [Energy comparison](../docs/chapter-3-comparison.md) prepared | Three-day trial without solar, measured Wh/day and separate charging trials |
| NFR-09 | [Body sizes and monthly projections](../docs/chapter-3-comparison.md) | Actual device payloads and total modem traffic |
| NFR-10 | [Enclosure procedure](../docs/validation-plan.md#non-functional-requirements) specified | Assembly inspection, temperature and ingress evidence |
| NFR-11 | [Keyboard and reflow checks](../backend/checks/dashboard-accessibility.test.mjs), [original figure review](../docs/accessibility-review.md#original-figure-comparison--2026-12-31), [24 rendered text pairs](../docs/accessibility-review.md#computed-text-contrast) and [timer rehearsal](../contracts/evaluation/first-use.test.mjs) | First-time participant answers, assistance and times, live visual confirmation and remaining device and state coverage |
| NFR-12 | [Device TLS and credential isolation](../backend/checks/ingest.test.mjs), [sessions and roles](../backend/checks/operator-access.mjs), [revocation and audit rollback](#accounts-and-access--2026-12-23), [Viewer access limits](../backend/checks/escalation.mjs) and [separate database logins and log search](#deployment-rehearsal--2026-12-25) | Hosted server, field deployment and account policy review |
| NFR-13 | [Image access, hold and purge](../backend/checks/demo-reads.mjs) and [scheduled cleanup, preview expiry and restore](#privacy-and-retention--2026-12-23) | Authorized ROI, private review, backup and training-copy disposal, production retention |
| NFR-14 | [Audited settings](../backend/checks/operator-access.mjs) and [local Warning adoption](#usb-journal-and-recovery) | Authenticated field provisioning and physical replacement demonstration |
| NFR-15 | [Ten simulated identities, backfill and relocation](../backend/checks/ingest.test.mjs) through [monitoring](../dashboard/checks/database-monitoring.js) and [12 nodes under sustained load](#performance-and-reliability--2026-12-25) | **Verified** for simulation. Field scope remains one prototype. |
| NFR-16 | [Provisional parts and service prices](../docs/hardware/README.md), [itemized cost worksheet](../contracts/evaluation/README.md#cost-one-installation) and [planning range](../docs/chapter-3-comparison.md) | Dated BOM, recurring cost quotations and client review |

## Device QA Log

### Offline practice fusion

**2026-12-21 · Codex · ESP-19 · Items 05–07 · FR-03–07, NFR-06 preparation** · Windows, branch `feature/esp32-s3-offline-fusion`, base `31c39af`. USB-powered ESP32-S3 on COM5 with OV2640, 16 MiB flash and 8 MiB PSRAM. ESP-IDF 5.5.0, esp32-camera 2.1.4, esp-tflite-micro 1.4.4, ESP-NN 1.6.0 and [patch-v1](#offline-practice-inference). No field images, physical probe, battery measurement or network.

**Installation** · Saved 0.13.0-bench outside the repository and verified it against flash. From `edge/firmware` ran the bench Python with `D:\atlag-idf-bench\run_idf.py build`. Flashed and verified only the application at 0x10000 using esptool 4.14.0 at 460800 baud. Firmware 0.14.0-bench, 509,312 bytes, SHA-256 `39240a85c4eda9b1fee007ee1aaf0c7a1db4cd66177f792424cde84947205a94`.

**Procedure** · Ran [check_fusion.py COM5](../edge/firmware/README.md#check-offline-sensor-fusion) from the root with bench Python. The PC supplied fixture names, synthetic seconds and five raw echo slots for interactive traces. The board computed the classifier output, median distance, level, change, condition, held alert and next interval. Compared against workstation vectors, the Python five-echo reference and [expected rules](../docs/validation-plan.md#rule-and-replay-fixtures). Used exact 900 s windows, the synthetic 80/50 cm geometry, 50% Warning, 80% Critical and provisional 0.60 confidence cutoff. Kept voltage unknown.

**Verified on the bench** · The first 62-step run passed. The expanded run passed all 67 steps in 19 traces, including five additional boundary checks. It produced 6 Normal, 4 Maintenance Alert, 30 Warning, 6 Critical and 21 Undetermined results. All 16 invalid requests were rejected. An independent SAMPLE trace retained its original 40 cm baseline and Critical alert across interactive FUSE calls.

- Severe at 25, 27 and 29 cm at 0, 900 and 1800 s first reached Critical at 1800 s. Overlapping +2 cm changes at 1200 and 1500 s remained Warning. A missing level, rejected class or insufficient rise in the required windows prevented that escalation. One window ending at 79.9% remained Warning.
- Without imagery, a 1 cm rise or 50% water gave Warning and 80% gave Critical. Losing both inputs left the condition Undetermined with Critical held. With Maintenance Alert held, a low score left the interval at five minutes while the rendered dark target allowed 15 minutes. Valid elevated water overrode darkness.
- After Critical, the first Normal at 900 s began the recovery hold. The dark frame at 1800 s did not establish recovery. Normal at 2699 s retained Critical, then Normal at 2700 s cleared it. Probe loss left level and change unavailable. The first subsequent low reading could not establish Normal.

**Accelerated trial** · Each run issued one `FUSE QUICK` command. The ESP32-S3 restored history on five timer wakes. It reported Undetermined → Normal → Maintenance Alert → Warning → Critical → Undetermined with Critical held. Two OV2640 color-bar frames exercised the camera path. The final synthetic dark frame bypassed inference. One second represented one scheduled minute. For targets 15/15/5/5/2 s, measured USB start gaps were 15.016/15.000/5.016/5.031/2.031 s and 15.000/15.000/5.032/5.031/2.031 s. Minimum reported free stack was 1,292 bytes. Local logs under `D:\atlag-idf-bench` are `v14-fusion.log` and `v14-final.log`. Both queues stayed empty. Journal revision 6, Warning 50% and sequence 69 remained unchanged.

**Regression checks** · Alongside [99 host checks](#practice-fusion-controls--2026-12-21), ran the firmware checkers on COM5. `check_performance.py --rounds 3` passed 21 calls after warm-up. `check_inference.py` passed 25 vectors, five rejections, five patterns and 90 synthetic decisions. `check_vision.py` passed five captures per resolution. `check_alignment.py` passed the synthetic targets and rule replay. `check_board.py` passed 24/24. `check_cadence.py` passed four quick cycles with 8.035/8.021/8.015 s intervals.

**Open** · Repeat with the approved view, real quality decisions, released model and physically calibrated probe. Injected FAULT and rendered DARK cover bench behavior only. The accelerated trial measures scheduling logic separately from clock accuracy, energy, persistent delivery and field availability.

### Two-minute recovery after Critical

**2026-12-21 · ESP-19 follow-up · Items 05–07 · FR-05–07** · Same [0.14.0-bench build, branch, model and setup](#offline-practice-fusion). Ran `python edge/firmware/checks/check_fusion.py COM5` again with two additional [reference traces](../docs/validation-plan.md#rule-and-replay-fixtures). All 117 steps in 21 scenarios, 16 rejected requests and six autonomous cycles passed. Accelerated USB intervals were 15.016/15.016/5.015/5.032/2.046 s. Both queues remained empty and settings and sequence were unchanged. Local log `D:\atlag-idf-bench\v14-grid.log`. Repeated the [host commands](#practice-fusion-controls--2026-12-21) with an additional exact-window test. Firmware checks passed 39/39, tools 14/14, rule tests 14/14 and contracts 33/33.

**Verified scheduling limitation** · At synthetic minute zero, 40 cm of 50 cm established Critical with an injected camera fault. The next 30 samples had valid Clear results and 12 cm water at two-minute intervals. Every change remained unavailable, each current condition was Undetermined and Critical was still held at minute 60. Even a perfect clock cannot provide a 900 s difference using only multiples of 120 s. The closest pairs differ from the target by 60 s. The provisional ±6 s drift allowance cannot address this case.

**Comparison** · Added one simulated water reading at minute 15 with the image unavailable. The change was −28 cm and the current condition remained Undetermined. At minute 30 the 12 cm reading now had an exact baseline and zero change. Normal began the recovery hold. Further Normal readings at minutes 45 and 60 retained then cleared Critical. These two hour-long scenarios used synthetic timestamps over USB, separate from the real timer wakes.

**Provisional resolution** · Test an additional timed water reference during Critical monitoring while preserving the regular two-minute observations, exact 15-minute change and 30-minute hold. Check clock precision, missing references and the additional energy cost before adopting a schedule. Only the test supplied the extra reference. Automatic scheduling and field acceptance remain **Open**.

### Practice inference memory and latency

**2026-12-21 · Codex · ESP-18 · Items 06/14 · NFR-02 preparation** · Windows, branch `feature/esp32-s3-inference-profiling`, base `861c115`. USB-powered dual-USB ESP32-S3 on COM5, 16 MiB flash, 8 MiB octal PSRAM, attached OV2640. Same [11,072-byte practice model](#offline-practice-inference) and locked ESP-IDF 5.5.0, esp-tflite-micro 1.4.4 and esp-nn 1.6.0 with ESP-NN enabled. No site images, network, probe, study data or energy monitor.

**Installation** · Saved the previous application and verified it against flash. Built from `edge/firmware` with the bench Python and `D:\atlag-idf-bench\run_idf.py build`. Used esptool 4.14.0 at 460800 baud for `write_flash` and `verify_flash` of the application alone at 0x10000. The digest matched. 0.13.0-bench, 506,192 bytes, SHA-256 `03e11ead92728d063628d1a906013378c1487efccad408dfb8ed7ef03591f837`. Bootloader, partition table, settings and queues retained.

**Procedure** · After a short smoke test, issued RESTART before each of two [profiling runs](../edge/firmware/README.md#profile-practice-inference). From the root used bench Python with `edge/firmware/checks/check_performance.py COM5` at the default 25 rounds. Each run excluded one warm-up round of seven calls. Each call allocated and released a new workspace and interpreter. Camera order alternated between rounds. The five generated inputs had to match the workstation checksums, signed outputs and cutoff decisions. The camera paths required fresh QVGA color bars and timestamps proving the order of inference and frame cleanup. Local diagnostic logs under `D:\atlag-idf-bench` are `v13-first.log` and `v13-repeat.log`.

**Verified for practice inputs** · 250 fixed vectors, 50 captures released before Invoke and 50 held through Invoke passed. Both runs rejected all six malformed or disallowed requests. The table pools the two runs. Each row has 50 samples. Times in milliseconds are minimum / median / nearest-rank p95 / maximum. Total spans allocation through workspace release, including camera startup, capture, processing and shutdown where applicable. It excludes reporting, USB transfer and a two-tick wait before checking recovery.

| Input | Invoke (ms) | Total (ms) |
|---|---|---|
| Red | 10.242 / 10.244 / 10.248 / 10.251 | 140.760 / 140.774 / 140.782 / 140.783 |
| Green | 10.243 / 10.244 / 10.250 / 10.261 | 140.754 / 140.758 / 140.763 / 140.774 |
| Blue | 10.243 / 10.244 / 10.249 / 10.266 | 140.761 / 140.765 / 140.771 / 140.785 |
| Gray | 10.243 / 10.244 / 10.245 / 10.251 | 140.754 / 140.758 / 140.760 / 140.763 |
| Ramp | 10.417 / 10.438 / 10.461 / 10.462 | 18.062 / 18.083 / 18.106 / 18.112 |
| Camera frame released | 10.640 / 10.641 / 10.644 / 10.664 | 473.337 / 480.709 / 482.205 / 482.251 |
| Camera frame held | 10.290 / 10.300 / 10.302 / 10.303 | 473.544 / 480.077 / 481.584 / 481.639 |

**Memory** · After warm-up all 350 calls started and ended with 331,959 free internal bytes and 8,384,036 free PSRAM bytes. Largest free blocks remained 237,568 and 8,257,536 bytes respectively. Camera calls reached conservative additional heap estimates of 21,996 internal bytes and 403,728 PSRAM bytes in either mode. At Invoke the held path used 21,996 more internal bytes and 16,556 more PSRAM bytes than the released path. The 56,924 bytes used in the 98,304-byte tensor arena are already within the workspace. Minimum reported free main task stack was 1,492 bytes. The local heap monitor includes other allocation activity and sums per-region minima, which may occur at different times.

**First camera use** · Both profiling runs went from 332,063 to 331,959 free internal bytes during the first BARS warm-up. To isolate the camera path, restarted twice more. On each boot sent `MEASURE RAMP` twice, then repeated `CAMERA` followed by `MEASURE RAMP` four times. The two initial readings were 333,795 bytes. The first ordinary OV2640 color-bar capture left 333,691 bytes and the remaining three readings stayed there. This reproduces the 104-byte decrease without running inference on a camera frame. Its allocation source remains Open. See local `v13-camera-control.log`.

**Regression checks** · Alongside the [host checks](#practice-profiling-controls--2026-12-21), ran the following scripts from `edge/firmware/checks` with bench Python and COM5. `check_inference.py` passed 25 exact vectors, five rejections, five patterns and 90 synthetic decisions. `check_vision.py` passed five captures per resolution, `check_alignment.py` passed synthetic targets and rule replay, and `check_board.py` passed 24/24. `check_cadence.py` completed four quick cycles with three timer wakes and USB start intervals of 8.035, 8.019 and 8.025 s. The final journal still had revision 6, Warning 50%, sequence 69 and both queues empty.

**Open** · Results cover bounded practice runs only. Repeat with the frozen model and chosen camera configuration. Measure energy independently and reserve the authorized held-out data for the study evaluation (NFR-01). No study accuracy, long-term leak or release performance claim.

### Offline practice inference

**2026-12-21 · Codex · ESP-17 and ESP-18 preparation · Items 06/07 · FR-03/06, NFR-02** · Windows, branch `feature/esp32-s3-int8-bench`, base `55e8c03`. Dual-USB ESP32-S3 on COM5, 16 MiB flash, 8 MiB PSRAM and attached OV2640. ESP-IDF 5.5.0, esp-tflite-micro 1.4.4 and esp-nn 1.6.0 with ESP-NN enabled. Probe disabled and network off.

**Installation** · Backed up 0.11.0-bench outside Git and verified it against flash. From `edge/firmware` used the bench Python and `D:\atlag-idf-bench\run_idf.py reconfigure build` to resolve dependencies, then `build` with the practice runtime. esptool 4.14.0 on COM5 at 460800 baud wrote and verified only the application at 0x10000. The bootloader, partitions and settings were retained. Verified 0.12.0-bench, 504,544 bytes, SHA-256 `898c44515835aeab5f7f6ac5756205169dd0d8f93650606c68dd51982847ddbb`. The [patch-v1 model](../edge/firmware/fixtures/patch-v1.json) occupies 11,072 bytes, SHA-256 `063d665f1a70147f1b07ca24229727a4189aad89cf4dc3ba79578a539bf5a8cc`.

**Procedure** · After a smoke pass ran the [USB checker](../edge/firmware/README.md#check-offline-practice-inference) twice with `python edge/firmware/checks/check_inference.py COM5` from the root, restarting the board in software before the repeat. Local logs under `D:\atlag-idf-bench` are `v12-inference.log` and `v12-repeat.log`. Five rounds per run. Each invocation used a new interpreter. The four generated QVGA frames used the fixed 192 × 192 crop, bilinear resize to 96 × 96 and the exported RGB lookup. The ramp entered at 96 × 96. Input scale 0.007843137718737125, zero point −1. Softmax scale 1/256, zero point −128. Required identical input CRC32, zero output byte differences and identical decisions at the **Provisional** 0.60 cutoff.

| Artificial input | Input CRC32 | Workstation and board INT8 outputs | Practice result in all ten repetitions |
|---|---|---|---|
| Red gradient | 3ff2ab59 | 123, −124, −127 | CLEAR · 251/256 |
| Green gradient | ebc4a568 | −114, 109, −123 | PARTIAL · 237/256 |
| Blue gradient | 66fa760b | −127, −125, 125 | SEVERE · 253/256 |
| Gray gradient | be135b8b | −39, −35, −54 | LOW_CONF · 93/256, no class |
| Byte ramp | eb6fd7a9 | −36, −12, −81 | LOW_CONF · 116/256, no class |

**Verified for practice inputs** · 50/50 fixed vectors matched. Ten injected UNASSESSABLE requests skipped invocation and returned no class. Ten malformed commands were rejected. Ten additional QVGA color-bar JPEGs had ordered driver timestamps within each run and all returned LOW_CONF. There is no fixed parity vector for variable camera frames. The PC relayed each fixed case and injected rejection to SAMPLE with synthetic 12/12/40 cm at 0/900/1800 s, 50 cm reference and 3.92 V. All 180 conditions matched. Steady low water gave Normal for Clear, Maintenance Alert for Partial or Severe, and Undetermined for withheld classes. High water always gave Critical. No scene preview, field observation, journal write or upload.

**Practice timing** · Across 60 invocations, minimum/median/maximum 10.238/10.246/10.641 ms. Setup took 2.330–2.466 ms. Across the ten camera patterns the sum of setup, capture and preparation, checksum and invocation took 475.400/476.630/479.926 ms. These measurements exclude workspace allocation and serial transfer. The interpreter used 56,924 bytes of its 98,304-byte PSRAM arena. Minimum reported free task stack was 1,828 bytes. The camera stopped before Invoke. Peak system memory, energy, study accuracy, release latency and real quality rejection remain **Open**.

**Regression** · With the bench Python in `edge/firmware/checks` and COM5, `check_vision.py` passed ten color-bar profiles, `check_alignment.py` passed 22 synthetic target checks, `check_board.py` passed 24/24 in 46.266 s and `check_cadence.py` passed four quick cycles with gaps 8.032/8.020/8.027 s. Final STATUS, JOURNAL and PEEK confirmed patch-v1, revision 6 at 50%, sequence 69 and empty queues. [Host evidence](#practice-cnn-controls--2026-12-21).

### Physical screen target alignment

**2026-12-21 · Operator and Codex · ESP-14 · Items 05/06 · FR-02, NFR-13** · Windows, branch `feature/esp32-s3-camera-preprocessing-and-echo-tests`, base `0043b60`. Same [0.11.0-bench binary and USB setup](#synthetic-alignment-and-image-quality) on COM5. From the root ran `D:\atlag-idf-bench\idf-env\Scripts\python.exe edge/firmware/checks/check_alignment.py COM5 --target` with Python 3.12.5, Tk 8.6, pyserial 3.5 and Pillow 12.3.0. The operator aimed the attached OV2640 at the screen marker, shifted the view sideways and returned it to center. Each reading used a fresh 320 × 240 frame after five startup frames. The fixed crop (64, 24) to (256, 216) exclusive was resized to 96 × 96.

**Procedure and retries** · The first session ended incomplete after 15 NO_TARGET results. Added an optional local USB snapshot with the crop and nominal marker outlines. Each preview clears before a separate timed measurement. The second session returned 16 NO_TARGET results before the three consecutive readings below. Several detected boxes exceeded 60 pixels. A failed detection alone cannot establish why a marker was missed. No firmware, crop or acceptance threshold changed between trials.

| Expected and observed | Driver time since boot (µs) | Box origin (x, y) | Width × height | Center offset (px) |
|---|---:|---:|---:|---:|
| ALIGNED | 562030087 | 22, 18 | 57 × 59 | +2.5, −0.5 |
| SHIFTED | 565730087 | 9, 17 | 57 × 59 | −10.5, −1.5 |
| ALIGNED | 568000086 | 23, 14 | 58 × 60 | +4, −4 |

**Verified on the bench** · The second session ended with `PASS physical screen target` and exit 0. Replayed all 34 diagnostic lines through the [checker](../edge/firmware/checks/check_alignment.py) to verify ordered timestamps, bounds and final outcomes. Diagnostic logs under `D:\atlag-idf-bench` are `v11-target-20261221-173232.log` and `v11-target-20261221-173420.log`. No images were saved or uploaded. STATUS, JOURNAL and PEEK confirmed sequence 69, 50% Warning revision 6, empty queues, no model and network off. Bench Python ran `-m unittest discover -s edge/firmware/checks` (24/24 including preview geometry).

**Open** · This demonstrates one deliberate displacement and recovery with the **Provisional** ±5 pixel limit. The repeated framing failures limit any claim about robustness. Site permission, camera pose, versioned ROI, privacy review and field image quality remain Open.

### Synthetic alignment and image quality

**2026-12-21 · Codex · ESP-14 · Items 05/06 · FR-02, NFR-13 and FR-06 regression** · Windows, branch `feature/esp32-s3-camera-preprocessing-and-echo-tests`, base `0043b60`. Dual-USB ESP32-S3 on COM5, 16 MiB flash, 8 MiB PSRAM and attached OV2640. No probe, model or network. Initial 0.10.0-bench status reported a brownout, cause unknown. A color-bar check passed in 375 ms and ten profiles passed before the update. No unexpected reset observed during the trials.

**Build and installation** · Saved the 0.10.0-bench application outside the repo and verified it against flash. From `edge/firmware` used the bench Python with `D:\atlag-idf-bench\run_idf.py build` (ESP-IDF 5.5.0, esp32-camera 2.1.4, esp_jpeg 1.3.2). Used esptool 4.14.0 on COM5 at 460800 baud for `write_flash` and `verify_flash` of the application alone at 0x10000. Digest matched. 0.11.0-bench, `atlag_bench.bin`, 388,944 bytes, SHA-256 `963d9e7295564a5b71681101f4cdb96ddf9e2ffb91ce6cf47b682b3105bb9186`. Bootloader, partitions and configuration retained.

**Verified on USB with synthetic inputs** · Two runs of [check_alignment.py COM5](../edge/firmware/README.md#check-camera-alignment) from the root using bench Python. Per run, five malformed commands rejected and 22/22 target checks passed. The board generated full RGB frames in RAM at 320 × 240 and 640 × 480, used the same fixed crops and 96 × 96 INT8 conversion as PROFILE and returned `frame_us=0` for every fixture. No scene capture, file, upload or classification. Logs under `D:\atlag-idf-bench` include `v11-alignment.log` and `v11-repeat.log`.

| Synthetic target in crop pixels | Expected and observed at both resolutions |
|---|---|
| Center, (+5, −5), restored center | ALIGNED. A 48 × 48 box at (24, 24), (29, 19) and (24, 24) respectively. |
| (+6, 0), (0, −16) | SHIFTED. Crop stayed fixed. |
| Clipped left, solid square without opening | NO_TARGET in both cases. |
| Dark, overexposed, low contrast, box blur | DARK, BRIGHT, LOW_CONTRAST and BLUR respectively. The blurred square retained its outline with zero strong edges against 288 for the sharp center. |

**Rule replay** · For each target the PC relayed the result as the unassessable flag to SAMPLE. Synthetic Clear at 0.91, 3.92 V, 50 cm reference, seconds 0/900/1800/2700 and levels 12/12/40/12 cm. All 88 decisions per run matched. The first reading was Undetermined. At 900 s only an aligned marker allowed Normal. High water gave Critical every time. After the fall, Critical remained held with Normal for accepted views and Undetermined for rejected views.

**Regression** · From `edge/firmware/checks` with bench Python and COM5, `check_vision.py` passed 10/10 profiles, `check_board.py` passed 24/24 in 45.628 s and `check_cadence.py` passed four quick cycles with gaps 8.009/8.000/8.008 s. After RESTART and the repeat alignment run, STATUS, JOURNAL, PEEK and CAMERA confirmed 0.11.0-bench, revision 6 at 50%, sequence 69, both queues empty and a 5,813-byte color-bar JPEG in 371 ms. See [host controls](#camera-alignment-controls--2026-12-21).

**Follow-up** · The ±5 pixel tolerance and image checks are **Provisional** for this square marker. The subsequent [operator trial](#physical-screen-target-alignment) covers timestamped real frames. Field quality, privacy and classifier performance remain Open.

### Camera input preparation

**2026-12-21 · Codex · ESP-14/17 preparation · Items 05–07 · FR-02/03, NFR-02/13** · Windows, branch `feature/esp32-s3-clock-and-camera-recovery`, base `f666c0c`. USB-powered dual-USB ESP32-S3 on COM5, 16 MiB flash, 8 MiB PSRAM, attached OV2640. Probe disabled, network off, no model. ESP-IDF 5.5.0, esp32-camera 2.1.4, esp_jpeg 1.3.2.

**Application update** · Saved the previous 0.9.0-bench binary outside the repository and verified it against flash. Built 0.10.0-bench with the bench Python and `D:\atlag-idf-bench\run_idf.py build` in `edge/firmware`. Used esptool on COM5 at 460800 baud for `write_flash` and `verify_flash` of the application alone at 0x10000. Digest matched. Artifact `atlag_bench.bin`, 386,848 bytes, SHA-256 `537d03331606c1f5e091878aee4b0d2aecf061cc2a69e24d3f1b4aa5e8887ec3`. Bootloader, partition table and saved settings retained.

**Procedure** · Used the [two checker commands](../edge/firmware/README.md#check-camera-input-preparation) with Python 3.12.5, Pillow 12.3.0, NumPy 2.5.5 in the ML environment and pyserial 3.5 in the USB environment. After two exploratory pairs, alternated five QVGA/VGA pairs with JPEG quality setting 15 and two startup frames discarded per capture. Expected ordered driver timestamps and eight RGB bars. All ten produced white, yellow, cyan, green, magenta, red, blue and black at the sampled positions (high bits `76325410`). All three malformed commands were rejected. No scene preview, storage or transmission.

| Input | JPEG bytes, range | Median decode | Median crop, resize and INT8 | Median initialization through shutdown (range) | Free PSRAM before decode |
|---|---:|---:|---:|---:|---:|
| 320 × 240 | 5,585–5,852 | 112.803 ms | 88.504 ms | 465.356 ms (465.184–465.982) | 8,047,992 B |
| 640 × 480 | 13,089–13,143 | 434.452 ms | 263.411 ms | 1,055.150 ms (1,055.068–1,055.221) | 7,240,056 B |

**Verified for the two synthetic inputs** · After each capture the board replaced decoded pixels with a deterministic RGB fixture and repeated the same transformation outside the timed interval. The [workstation pipeline](../edge/ml/frames.py) used lossless copies of the fixtures. CRC32 across all 27,648 INT8 bytes matched in 5/5 runs per resolution, `938fab26` for QVGA and `bd236a7b` for VGA. The separate camera tensor CRCs varied. Center crops, scale 1/128 and zero point 0 are **Provisional**. Measurements exclude workspace allocation, serial transfer and inference. PSRAM readings are snapshots. Field quality, misalignment behavior, model parity, inference timing and peak memory remain **Open**.

**Regression checks** · From the root, `python edge/firmware/checks/check_board.py COM5` passed 24/24 in 45.730 s. `python edge/firmware/checks/check_cadence.py COM5` passed four quick cycles with start intervals of 8.010, 8.002 and 8.002 s. After RESTART, JOURNAL, PEEK, CAMERA and STATUS confirmed both queues empty, sequence 69, 50% Warning at revision 6 and a 5,595-byte QVGA pattern in 378 ms. `python -m unittest discover -s edge/firmware/checks` passed 19/19, `python -m unittest discover -s edge/firmware/tools` passed 14/14 and `npm.cmd --prefix contracts test` passed 33/33.

### Dual-USB header review and echo replay

**2026-12-21 · Codex · ESP-07/08 · Items 05, 07, 08 · FR-02/04–06/08/11 and NFR-06 preparation** · Windows, branch `feature/esp32-s3-clock-and-camera-recovery`, base `f666c0c`. Same 0.9.0-bench on COM5 via USB-UART, OV2640 attached. No firmware write, probe, model, external GPIO exercise or network. Initial power-on status gave 16 MiB flash and 8 MiB PSRAM. The first color-bar JPEG decoded in 375 ms including camera initialization and shutdown.

**ESP-07 · Provisional** · Compared both supplied photos, the [driver](../edge/firmware/main/camera.cpp) and the [reference sources and header map](../docs/hardware/bench-pins.md). The two 20-position headers match the comparison layout. The photos show no readable revision. The FireBeetle map conflicts with camera D3, D0, D4, PCLK, XCLK, D7, D6 and D5 respectively on GPIO10–13 and 15–18. Under the documented reservations only GPIO1, 14, 21, 41, 42 and 47 remain candidates. Leave modem TX, RX and power key unassigned. Check the schematic and supply paths and review a bridge or different board if the shortage remains. No wiring approved.

**ESP-08 · Verified with simulated distances** · Bench Python 3.12.5 and pyserial 3.5, from the root. The initial board suite reported 22/22 OK. PowerShell returned a nonzero pipeline status while logging unittest stderr. Reran directly with `python edge/firmware/checks/check_board.py COM5` after adding [two cases](../edge/firmware/checks/check_board.py). Passed 24/24 in 45.586 s, exit 0. Three QVGA color-bar checks took 368/375/376 ms. No scene was requested.

- Each of five slots took its assigned distance (68, 450, 67, 25, 69 cm in order), timeout, 24.99 or 450.01 cm. With the synthetic 80 cm mount and 50 cm reference, all 106 combinations with at least three valid echoes matched the Python median, height and percentage. The other 918 returned PROBE_INVALID. Counts describe constructed cases only.
- At synthetic seconds 0/900/1200/1320/2220/3120/4020/4920, the PC relayed the board's ECHO heights 12/13/40/missing/12/12/12/12 cm to SAMPLE with Clear at 0.91 and 3.92 V. A +1 cm change gave Warning. 80% gave Critical. All timeouts and then a missing baseline gave Undetermined with Critical held. Three valid Normal results released Critical only at 4920 s. The test used fixed synthetic times independent of the suggested cadence.
- Final STATUS, JOURNAL, PEEK and CAMERA confirmed a responsive board after software restart, both queues empty, sequence 69 and 50% Warning revision 6 unchanged, and a decoded 5,015-byte pattern in 370 ms. Physical pulse timing, range, repeatability, power and disconnect behavior remain **Open**.

**Host controls** · Windows Node 24.11.1 and npm 11.6.2 ran `npm.cmd --prefix contracts test` (33/33 including [map checks](../contracts/evaluation/hardware.test.mjs)). Bench Python ran `python -m unittest discover -s edge/firmware/checks` (16/16) and `python -m unittest discover -s edge/firmware/tools` (14/14).

### Camera recovery with injected failures

**2026-12-21 · Codex · ESP-04 · Items 05 and 07 · [FR-02/06 and NFR-06](../docs/validation-plan.md#functional-requirements)** · Windows COM5, USB-powered ESP32-S3 with the OV2640 attached. Branch `feature/esp32-s3-power-loss-recovery`, base `a10fe84`, unchanged [0.9.0-bench](#usb-power-interruption), esp32-camera 2.1.4, Warning 50% revision 6, 50 cm reference. Synthetic seconds, water levels, 3.92 V and Clear at 0.91 when a test pattern passed. No probe, classifier or scene preview.

**Procedure** · Confirmed the attached camera decoded QVGA color bars in 375 ms. Used bench Python 3.12.5 with pyserial 3.5 and Pillow 12.3.0. The first run used `check_journal.faults`, `check_power_photo.py COM5 prepare` and the new injected phase. Repeated from the root with `python edge/firmware/checks/check_camera_recovery.py COM5 prepare <comparison.json>` then `injected` with the same path. See the [attached control](../edge/firmware/README.md#test-physical-camera-recovery). Preparation included the shorter injected control (IDs 46–49 and 58–61). Each extended run preserved one earlier Critical JPEG and restarted once to start fresh history. No restart or separate camera command occurred between the four injected failures and the three recovery captures.

| Synthetic s | Level cm | Camera | Change cm/15 min | Expected and observed condition | Held | Next min |
|---|---:|---|---:|---|---|---:|
| 0 | 12 | INIT_INJECTED | unavailable | Undetermined | none | 15 |
| 900 | 12 | INIT_INJECTED | 0 | Undetermined | none | 15 |
| 1800 | 40 | INIT_INJECTED | +28 | Critical | Critical | 2 |
| 2700 | 12 | INIT_INJECTED | −28 | Undetermined | Critical | 2 |
| 3600 | 12 | PATTERN | 0 | Normal | Critical | 15 |
| 4500 | 12 | PATTERN | 0 | Normal | Critical | 15 |
| 5400 | 12 | PATTERN | 0 | Normal | none | 15 |

**Verified on USB** · Both traces (IDs 51–57 and 63–69) reported CAM_FAULT with no class, frame time or new photo on each failure. The first successful pattern cleared CAM_FAULT. The held alert cleared only after 1800 synthetic seconds of supported Normal. The three recovery frame times were 1240647/1650119/2090117 µs and 1250649/1660117/2100117 µs relative to each run's boot. The test scheduled samples at 900 s increments to exercise the rule window independently of the reported next interval.

**Earlier evidence** · Original ID 50 (5,843 bytes, frame 270647 µs) and ID 62 (5,883 bytes, frame 270650 µs) retained their own parent rows, NEW_ALERT reasons, timestamps and JPEG digests throughout their respective trials. The test acknowledged those images separately after confirming all eight rows in order. Local metadata and logs under `D:\atlag-idf-bench` include `v09-camera-20261221.json`, `v09-camera-injected.log`, `v09-camera-repeat-20261221.json` and `v09-camera-repeat-injected.log`. Both queues ended empty. Final camera diagnostic passed in 372 ms.

**Open** · Operator deferred physical detachment. No disconnected sensor was observed. Keep the combined ESP-04 checklist item unchecked until the separate physical phases pass. No previous test rows remain pending. Start with a new comparison file.

### Power-on clock comparison

**2026-12-21 · Codex with operator · ESP-03 · Items 05 and 07 · [FR-01/05/07](../docs/validation-plan.md#functional-requirements)** · Windows COM5, USB-powered ESP32-S3, internal RC clock, attached OV2640, branch `feature/esp32-s3-power-loss-recovery` at base `a10fe84`. No firmware change from [0.9.0-bench](#usb-power-interruption). Test patterns only. Clear at 0.91, 3.92 V and levels 12/13/12 cm are synthetic. The autonomous experiment uses a fixed timer schedule regardless of the synthetic Warning. No probe, classifier, network or field deployment.

**Procedure** · Used [check_autonomous.py](../edge/firmware/checks/check_autonomous.py) with Python 3.12.5 and pyserial 3.5. Both starts reported `reset=power_on wake=other replay_at_boot=fresh`. The new `--power-on` option preserves the operator's boot. One command armed each run. The board scheduled the captures. The PC queried the clock five times on each side of each capture to establish a new offset per boot. All six timer wakes restored the RTC snapshot, decoded a QVGA test pattern and returned the expected decision. Both runs ended in USB command mode.

- **Long run** · At 12:23:23.178 UTC+08 ran `python -u edge/firmware/checks/check_autonomous.py COM5 --full --power-on` from the root. The board was 207.903031 s into the second operator power-on from ESP-02. A 60 s settling sleep preceded the first frame. The final report arrived at 12:54:19.536. Local log `D:\atlag-idf-bench\v09-clock-20261221-122322.log`.
- **Short control** · The operator disconnected and reconnected USB again. Windows recorded 19.797 s from disappearance to stable port return, including enumeration. At 12:55:21.095 UTC+08, 2.716237 s into the new boot, the reconnect monitor called `measure(device, full=False, passive=False, power_on=True)`, equivalent to the same command without `--full`. A 5 s settling sleep preceded the first frame. Local log `D:\atlag-idf-bench\v09-clock-quick-20261221-125429.log`.

| Run and frame | Driver µs since wake boot | PC monotonic µs ± USB radius | RTC elapsed µs | Next sleep request µs | Synthetic decision / held alert |
|---|---:|---:|---:|---:|---|
| Long 1 | 510633 | 753492158302 ±2225 | 0 | 898470499 | Undetermined / none |
| Long 2 | 510641 | 754389136291 ±2243 | 900003647 | 898466842 | Warning (+1 cm) / Warning |
| Long 3 | 510629 | 755287170905 ±2246 | 1800010830 | Stop | Normal (−1 cm) / Warning |
| Short 1 | 510633 | 755355259785 ±2239 | 0 | 6470501 | Undetermined / none |
| Short 2 | 510629 | 755363248052 ±2452 | 8010218 | 6460278 | Undetermined / none |
| Short 3 | 510631 | 755371230359 ±2240 | 16010097 | Stop | Undetermined / none |

| Pair | Target s | Board elapsed s | PC elapsed s | PC error s | USB radius ms |
|---|---:|---:|---:|---:|---:|
| Long 1–2 | 900 | 900.003647 | 896.977989 | −3.022011 | 4.468 |
| Long 2–3 | 900 | 900.007183 | 898.034614 | −1.965386 | 4.489 |
| Long 1–3 | 1800 | 1800.010830 | 1795.012603 | −4.987397 | 4.471 |
| Short 1–2 | 8 | 8.010218 | 7.988267 | −0.011733 | 4.691 |
| Short 2–3 | 8 | 7.999879 | 7.982307 | −0.017693 | 4.692 |
| Short 1–3 | 16 | 16.010097 | 15.970574 | −0.029426 | 4.479 |

**Interpretation** · Recomputed the six offset intersections from 60 logged exchanges and checked every midpoint and radius. Each difference uses only its two endpoint radii. These bounds cover USB transport under a short-term constant offset assumption. They exclude oscillator calibration, exposure uncertainty and UTC error. Both long intervals were early but fully inside the **Provisional** ±6 s range. The board clock exceeded the independent PC estimate by 4.998227 s across the long run. The earlier software-started 0.6.0-bench run was 5.762459 s early against target. These trials cannot establish an improvement or a calibrated correction.

**Rule replay** · Ran four [BoardChecks](../edge/firmware/checks/check_board.py) cases on COM5 using the [shared tests](../edge/firmware/checks/check_rules.py) for the power-on traces, drift validity, subsecond bounds and adjacent windows. All four passed. Exact matching returned Undetermined with no change for every measured sample on both clocks. Only the provisional drift replay of the long run supplied +1 and −1 cm. Missing, ambiguous and uncertain baselines stayed unavailable. Restored exact mode with `RESET`. Both queues were empty. See [host controls](#power-on-timing-controls--2026-12-21).

**Open** · USB was the only supply available. The short control checks a second boot and cannot demonstrate repeatability over another 30 minutes. Repeat the full trial across field supplies and temperatures, compare a synchronized reference and measure energy before adopting any field clock policy.

### USB power interruption

**2026-12-21 · Codex with operator · ESP-02 and ESP-05 · Items 07, 08, 11 · [FR-09/10](../docs/validation-plan.md#functional-requirements), [NFR-06/09](../docs/validation-plan.md#non-functional-requirements)** · Windows COM5, USB-powered ESP32-S3 with attached OV2640, branch `feature/esp32-s3-persistent-bench-journal`, base `e6828a2`. Synthetic inputs, no deployment, probe, model or LTE. Verified and saved 0.8.0-bench. From `edge/firmware` ran `python D:\atlag-idf-bench\run_idf.py build` with ESP-IDF 5.5.0. Esptool 4.14.0 at 460800 baud wrote and verified only the app at 0x10000. **0.9.0-bench**, 385,200 bytes, SHA-256 `9e6762ff24e8ca4f93a96b41997a3ba383d33d0406b514b1402946a0e1356a27`.

**Procedure** · Followed the [USB interruption check](../edge/firmware/README.md#test-usb-power-interruption) with Python 3.12.5, pyserial 3.5, Pillow 12.3.0, Node 24.11.1 and Git OpenSSL. Ran `node --test backend/checks/board.test.mjs` against a disposable loopback HTTPS listener and PostgreSQL cluster. The relay committed SIM-01/DEMO-A Critical 000004, withheld its receipt and read all three pending bodies by offset. Before each interruption, 12 cm, Clear at 0.91, 3.92 V and a 50 cm reference at synthetic seconds 0/900 yielded Undetermined then Normal. The watchdog control with `ATLAG_BOARD_WATCHDOG=1` rebooted in 8.750 s and passed full replay.

**First power cut · ESP-05 verified for a bench pattern** · With `ATLAG_BOARD_POWER_CUT=1` the operator unplugged USB and reconnected it after several seconds. Separate journal ID 45 held a 5,868-byte QVGA color-bar JPEG, SHA-256 `f2505f94749b2f56be11b89f97f489637ad131d1a6318bdb7837f550c8e71c89`. `check_power_photo.py COM5 prepare` and `verify` with the same metadata file confirmed revision 6 at 50%, synthetic 40 cm at second 0, Critical, NEW_ALERT and boot-relative frame time 270650 µs. The premature image receipt failed. The parent receipt left identical bytes available. Only the matching local image receipt cleared the slot. The image was never uploaded.

**First relay failure** · Windows briefly listed COM5 after 0.422 s while the port was unavailable. Opening it failed and the temporary server stopped. After reconnect, STATUS reported power_on with fresh history. Manual reads of offsets 0–2 matched the original 344/355/337-byte SHA-256 digests for 000004–000006. The low readings at 1800/2700 s returned Undetermined then Normal. A new database accepted the suffix and both complete passes without duplicates. This did not compare the original database receipt. Updated the relay to wait for a stable port listing and retry failed opens within the operator timeout.

**Second power cut · ESP-02 verified on USB** · The operator disconnected and reconnected USB again with the Critical receipt withheld. The port disappeared and returned stably after 14.594 s including Windows enumeration. The device reported `reset=power_on wake=other replay_at_boot=fresh`. The same temporary database remained available. Before any ACK, all three pending bodies matched the pre-cut bytes in order. Invalid offsets and extra arguments were rejected without moving the cursor. At 1800 s, synthetic 12 cm gave Undetermined with no delta. At 2700 s, the fresh pair supported Normal with zero change. High water alone then established Critical, held through missing inputs.

| SIM-01 / DEMO-A | Bytes | SHA-256 before and after the second cut |
|---|---:|---|
| 000004 · Critical | 344 | `534f7654a38fc1ac105b8157ac86b7770fcb4b05bd297da8e2a050f741684876` |
| 000005 · Undetermined | 355 | `a8a4a58033b393e8e447b5f0788705fb2e68e2f65911c7623d108e70a946550e` |
| 000006 · Maintenance Alert | 337 | `88c4116e621054a8101bdeac8092fe8b06a221e4f41df2bcf48c82339dcdf2a1` |

The Critical retry returned the original receipt before the board advanced. Two passes left six unique observations, one Warning and one Critical transition, no stored images and no field nodes. Final checks returned `QUEUE 0` and `JOURNAL version=6 warning_pct=50 records=0 photo=0 sequence=45`. Local evidence in `D:\atlag-idf-bench` includes `v09-power-repeat.log`, `v09-power-photo.json` (metadata only), `v09-watchdog.log` and `v09-suffix.log`. Both cuts occurred while the board was idle with committed work pending. Neither tested interruption during a write, LTE or field recovery.

### USB journal and recovery

**2026-12-21 · Codex · ESP-01–06 · Build items 05, 07, 08, 11, 13 · [FR-01/02/05–10](../docs/validation-plan.md#functional-requirements), [NFR-06/09/14](../docs/validation-plan.md#non-functional-requirements)** · Windows COM5, USB-powered ESP32-S3, OV2640 test pattern, branch `feature/alert-escalation-workflow`, base `7caeab2`. No deployment, model, probe, battery or radio. On arrival 0.7.0-bench reported `reset=brownout` and an empty queue. Cause unknown. This was outside the test and supplies no controlled power-loss evidence.

Verified the prior app against flash and saved `D:\atlag-idf-bench\atlag-0.7.0-bench-cd94f013.bin`. Built from `edge/firmware` with `python D:\atlag-idf-bench\run_idf.py build` using the pinned ESP-IDF 5.5.0 environment. Used esptool 4.14.0 at 460800 baud for `write_flash 0x10000 atlag_bench.bin` and `verify_flash 0x10000 atlag_bench.bin`. Only the application was written. Final readback matched **0.8.0-bench**, 385,040 bytes, SHA-256 `459c4b89d9556dd38a54712efb47aefb5cf915ed11d06306aa60603fc948f9a1`.

**Procedure** · From the repository root with bench Python 3.12.5, pyserial 3.5 and Pillow 12.3.0 ran `python edge/firmware/checks/check_journal.py COM5`. [USB protocol](../edge/firmware/README.md#test-settings-camera-recovery-and-the-persistent-queue) and [assertions](../edge/firmware/checks/check_journal.py). Local output `D:\atlag-idf-bench\v08-journal.log`. Each row used a synthetic 50 cm reference, 3.92 V and Clear at 0.91 where valid. Seconds and levels below are simulated. No scene previews.

- **ESP-01 · Verified on USB** · The [SW-02 reference](#dynamic-configuration-and-simulation--2026-12-19) at 30 cm and seconds 0/900 gave Warning/Warning on revision 4 at 50% (IDs 29–30). Under revision 5 at 65%, the continuing trace gave Normal at 1800/2700/3600 with Warning held twice then cleared. Identical edits did not restart recovery. After software restart, IDs 34–35 at 0/900 gave Undetermined/Normal with no held alert. All five earlier rows matched byte for byte. Ten invalid, stale or conflicting edits were rejected. Eight rows fit, the ninth was refused and the original eight drained in order. Restored 50% as revision 6. Authenticated field configuration and replacement remain Open.
- **ESP-02 · Watchdog regression only** · Ran `node --test backend/checks/board.test.mjs` with Git OpenSSL, bench Python, `ATLAG_BOARD_PORT=COM5` and `ATLAG_BOARD_WATCHDOG=1`. USB stall to watchdog reboot took 8.750 s. Three pending records, identical 344-byte Critical retry, fresh history, two passes, six unique observations and two transitions in disposable PostgreSQL. Operator power interruption deferred.
- **ESP-03 · Short USB controls** · Ran `check_board.py COM5` (21/21) and short `check_cadence.py COM5`, `check_sync.py COM5` and `check_autonomous.py COM5` in the same checks directory. Start intervals were 8.015/8.001/8.000 s. PC-assisted frame gaps were 8.000352 ±0.004622 and 7.993123 ±0.004675 s. Autonomous boot-relative driver stamps were 510639 µs on each boot, giving elapsed RTC times of 0/8009348/16010312 µs. Independent USB gaps were 7.998490 ±0.004524 and 7.988251 ±0.004484 s. A separate `check_autonomous.py COM5 --passive` run completed without further host commands after arming, with wake marker gaps of 7.993708 and 7.983884 s. Bounds cover USB transport only. Neither clock produced a 15-minute change. Board replay rejected early, tied, missing and uncertain baselines. [Host controls](#esp32-host-controls--2026-12-21) cover intervals straddling the provisional ±6 s boundary. Exact remains default. Longer timer trials below use earlier builds. Cold starts, supply changes and field accuracy remain Open.
- **ESP-04 · Injected failure** · ID 37 captured a pattern at boot time 280647 µs. At seconds 900 and 1800 an injected init error withheld class and frame time and reported CAM_FAULT. Steady 12 cm with zero delta stayed Undetermined. At 40 cm the board returned Critical. The next capture at 830119 µs cleared the fault at 12 cm with Normal and held Critical. ID 37 retained its original timestamp. No camera cable was removed.
- **ESP-05 · Pattern storage** · One image slot with a provisional 8,192-byte software cap. ID 42 stored a 5,562-byte QVGA JPEG at 260637 µs, reason NEW_ALERT, SHA-256 `a653f7b0358799e68dbbf4dccd610119b7a506104bf7a075a63574e1b0daf52f`. ID 43 retained its Critical row with photo status FULL. The original JPEG and metadata matched after a restart and again after all telemetry receipts and a second restart. Premature and incorrect receipts failed. Only the matching local image receipt removed it. This measures a bench slot and local simulated receipts. Power loss, field capacity and server delivery remain Open.
- **ESP-06 · Verified accelerated cycle** · After one `RUN QUICK` command, four pattern captures and three timer sleeps produced IDs 41–44. At simulated seconds 0/900/1200/1320 the levels 12/30/40/12 cm gave Undetermined, Warning, Critical and Undetermined with Critical held. Rule intervals were 15/5/2/2 min. Real timer targets were 8/8/8 s then stop. USB record gaps were 8.055777/7.960935/8.005122 s. No host command scheduled individual captures. The run returned to command mode and both queues were empty after the tests.

**Development failures and resolution** · The first build overflowed the main task stack before its first autonomous record. Isolated monitor reset and moved staged history out of the nested call stack. The final run reported at least 4,292 free stack bytes across its four checkpoints. A subsequent host timeout left committed rows readable. Recovered and checked pending parts, then fixed the USB reader to retain partial lines across reads. The complete 16-record trial passed on the final binary.

### Earlier USB trials

**2026-12-18 · Codex · Items 07/08/11 · NFR-06, FR-05/06/10** · USB-powered ESP32-S3 on Windows COM5. Verified the saved 0.6.0-bench application against flash. From `edge/firmware` ran `python D:\atlag-idf-bench\run_idf.py build` with ESP-IDF 5.5.0. Used esptool 4.14.0 at 460800 baud for `write_flash 0x10000 atlag_bench.bin` and `verify_flash 0x10000 atlag_bench.bin`. Readback matched 0.7.0-bench, 378,176 bytes, SHA-256 `cd94f013aaa303c62c63e164c9774caf256a3d0baea8394a9a9f5c0b5cf6d722`. Only the application partition was written.

**Verified watchdog recovery** · Ran `node --test backend/checks/board.test.mjs` with [USB watchdog replay enabled](../backend/README.md#esp32-s3-usb-replay), then repeated within the backend suite. Each run used a separate temporary PostgreSQL database and loopback HTTPS server. The relay withheld the validated receipt for SIM-01/DEMO-A record 000004 after commit. With three records still pending, `STALL WATCHDOG` suspended the subscribed main task while both idle tasks could continue. No host restart followed. USB command to boot report took 8.734 s and 8.750 s including boot and serial transport. Both reports and subsequent STATUS queries showed `reset=task_wdt wdt_ms=8000 wake=other replay_at_boot=fresh`.

- **History** · Synthetic 12 cm, Clear, score 0.91 and 3.92 V at 0 and 900 s gave Undetermined then Normal before each stall. At 1800 s the first post-reset reading gave Undetermined with no change estimate. At 2700 s the new pair gave Normal and 0 cm change. At 3000 s a 40 cm level alone established Critical. At 3120 s both inputs missing gave Undetermined with Critical held. This checks volatile rule history separately from the NVS queue.
- **Delivery** · The 344-byte Critical record matched byte for byte after each stall. The duplicate PUT returned the same receipt. Only then did the board advance to 000005 and 000006. Two complete passes per database produced six unique observations, Warning then Critical once each, zero evidence rows and zero field nodes. After the second trial `PEEK` returned `QUEUE 0` and `CAMERA` passed the OV2640 color-bar decode in 375 ms. No physical sensor disconnection, hard power cut or field transmission was exercised.
- **Board controls** · Python 3.12.5 with pyserial 3.5 ran `python edge/firmware/checks/check_board.py COM5` (21/21), including nine seconds of idle UART, software reset, malformed stall commands and four timer sleeps. From the same checks directory, short runs of `check_cadence.py COM5`, `check_sync.py COM5`, `check_autonomous.py COM5` and `check_autonomous.py COM5 --passive` passed. Long timing trials remain recorded against the earlier builds below.
- **Regression** · Node 24.11.1 and npm 11.6.2 ran `npm.cmd --prefix backend test` (27/27) with Git OpenSSL, bench Python, `ATLAG_BOARD_PORT=COM5`, `ATLAG_BOARD_WATCHDOG=1`, `ATLAG_BROWSER_CHECK=1` and `ATLAG_ZIG` set to Zig 0.14.1. Passed `python edge/firmware/checks/check_rules.py <zig> c++` (13/13), `python -m unittest discover -s edge/firmware/checks -v` (8/8), `python -m unittest discover -s edge/firmware/tools` (10/10), `node --test dashboard/checks/simulator.test.js` (3/3) and `npm.cmd --prefix contracts test` (25/25). The simulator matched `python edge/firmware/checks/build_browser.py <zig> --check`.

**2026-12-18 · Codex · Items 05/07 · Autonomous FR-01/02/05 trial** · Windows COM5, USB-powered ESP32-S3, internal RTC oscillator, OV2640 test pattern. No deployment, probe, classifier, radio or backend. Saved and verified 0.5.0-bench. From `edge/firmware` ran `python D:\atlag-idf-bench\run_idf.py build` with the pinned toolchain. Used esptool 4.14.0 at 460800 baud for `write_flash 0x10000 atlag_bench.bin` and `verify_flash 0x10000 atlag_bench.bin`. App-only readback matched 0.6.0-bench, 376,144 bytes, SHA-256 `966f9d1dbbe4044442df24eb4807ec361783ae201aab8909112af7797423acc1`.

**Verified bench timing** · From the root with the bench Python, ran `python edge/firmware/checks/check_autonomous.py COM5`, then repeated with `--full`. The short control measured 7.994861 and 7.984607 s on the PC. The full run started at 20:31:50.967 UTC+08 with a 60 s settling sleep and three timer wakes. On each wake the board captured and decoded one test pattern, evaluated synthetic Clear at 0.91 and 3.92 V with the frame's local elapsed time and reported the next sleep. The PC queried the clock during fixed observation windows. It supplied no capture commands, timestamps or decisions. The [autonomous schedule](../edge/firmware/main/autonomous.cpp) kept two fixed 900 s targets through the synthetic Warning for comparison with the PC-assisted run. Logs are `D:\atlag-idf-bench\auto-quick.log` and `auto-full.log`.

| Frame | Wake marker gap (s) | Board frame gap (s) | PC frame gap (s) | PC error (s) | USB radius (ms) | Next sleep request (s) | Synthetic level and decision |
|---|---:|---:|---:|---:|---:|---:|---|
| 1 | — | — | — | — | — | 898.477948 | 12 cm, Undetermined |
| 2 | 896.057494 | 900.000337 | 896.057557 | −3.942443 | 4.511 | 898.477597 | 13 cm, +1 cm, Warning |
| 3 | 898.180230 | 899.999808 | 898.179984 | −1.820016 | 4.501 | Stop | 12 cm, −1 cm, Normal with Warning held |

Both USB timing ranges fell inside the provisional per-window limit. The board and independent midpoint estimates gave the same decisions. The RTC elapsed time was 1800.000145 s and the PC estimated 1794.237541 s across the three frames. The USB radius excludes oscillator calibration and exposure uncertainty. This single run cannot establish long-term stability, improved clock accuracy, power consumption or NFR-05 availability.

**Controls and regression** · `python edge/firmware/checks/check_autonomous.py COM5 --passive` completed three frames without further commands after arming. USB wake marker gaps were 7.998888 and 7.981558 s. Short controls with `check_cadence.py COM5` and `check_sync.py COM5` passed. `python edge/firmware/checks/check_board.py COM5` passed 20/20. Host checks passed `python -m unittest discover -s edge/firmware/checks -v` (8/8), `python edge/firmware/checks/check_rules.py <zig> c++` (13/13), `python -m unittest discover -s edge/firmware/tools` (10/10), `node --test dashboard/checks/simulator.test.js` (3/3) and `npm.cmd --prefix contracts test` (25/25). `python edge/firmware/checks/build_browser.py <zig> --check` matched with Zig 0.14.1.

**2026-12-18 · Codex · Items 05/07 · FR-01/02/05** · Windows COM5, USB-powered ESP32-S3, OV2640, no deployment, physical sensor input, classifier, radio or backend. Saved and verified the previous application. From `edge/firmware` ran `python D:\atlag-idf-bench\run_idf.py build` with the pinned toolchain. Used esptool 4.14.0 at 460800 baud for `write_flash 0x10000 atlag_bench.bin` and `verify_flash 0x10000 atlag_bench.bin`. App-only readback matched 0.5.0-bench, 374,032 bytes, SHA-256 `8682be6eeff28be822c8806eb7bed55a5d7439b12d7c8dc45165dcb0e8e60938`.

**Verified PC-assisted run** · With the bench Python from the root, ran `python edge/firmware/checks/check_sync.py COM5` and repeated with `--full`. The short control measured 8.002901 and 8.002562 s. Each run began with a software restart, then two timer wakes restored synthetic history. The full run used fixed PC deadlines and two 880 s sleep requests. The [clock check](../edge/firmware/README.md#compare-synchronized-camera-timestamps) mapped driver frame timestamps from each boot to the PC monotonic clock. Local logs are `D:\atlag-idf-bench\sync-quick.log` and `sync-full.log`. Each frame was a QVGA test pattern. No scene was retained.

| Frame | Wake lead (s) | Elapsed frame time (µs) | Interval (s) | Error vs 900 s (ms) | USB interval radius (ms) | Synthetic level and decision |
|---|---:|---:|---:|---:|---:|---|
| 1 | — | 0 | — | — | — | 12 cm, Undetermined |
| 2 | 24.805639 | 900008141 | 900.008141 | +8.141 | 4.680 | 13 cm, +1 cm, Warning |
| 3 | 21.570597 | 1800003275 | 899.995134 | −4.866 | 4.791 | 12 cm, −1 cm, Normal with Warning held |

The interval radius covers the USB exchange under the short-term constant-offset assumption. It excludes oscillator calibration and exposure timing. Each synthetic sample used Clear, 0.91 and 3.92 V with `RESET DRIFT`. The fixed PC schedule continued through the synthetic Warning. Autonomous scheduling and physical water measurements require separate tests.

The separate autonomous short control, `python edge/firmware/checks/check_cadence.py COM5`, measured USB start intervals of 8.005, 7.994 and 7.992 s. All four color-bar captures passed. The board ended in command mode with an empty queue.

**Regression** · Replayed the previous adaptive log's five measured intervals on COM5 with [replay_adaptive](../edge/firmware/checks/check_cadence.py). The microsecond replay correctly withheld the +13 cm change for 893.615 s and retained +15 cm for 897.828 s. The same trace rounded to seconds gave both changes. `python edge/firmware/checks/check_board.py COM5` passed 20/20. `python edge/firmware/checks/check_rules.py <zig> c++` passed 13/13. `python -m unittest discover -s edge/firmware/checks -v` passed 4/4, `python -m unittest discover -s edge/firmware/tools` 10/10 and `npm.cmd --prefix contracts test` 25/25. Rebuilt with `python edge/firmware/checks/build_browser.py <zig>` (Zig 0.14.1), verified with `--check`, passed `node --test dashboard/checks/simulator.test.js` 3/3 and built with `npm.cmd --prefix dashboard run build`.

**2026-12-18 · Codex · Items 05/07 · Adaptive schedule and FR-01/05/07 replay** · Windows COM5, same ESP32-S3, internal RTC oscillator, USB power, OV2640 color bars, synthetic 50 cm reference, Clear at 0.91 and 3.92 V. No field deployment, model, probe, backend or radio. Saved and verified 0.3.0-bench before building with `python D:\atlag-idf-bench\run_idf.py build` in `edge/firmware`. Used esptool 4.14.0 at 460800 baud for `write_flash 0x10000 atlag_bench.bin` and `verify_flash 0x10000 atlag_bench.bin`. The 373,248-byte 0.4.0-bench application matched, SHA-256 `3071db3bb793a5eb1731204accdd5469f15a95b8e54f3c2e5804f5d0d086cb11`.

From the root with the bench Python ran `python edge/firmware/checks/check_cadence.py COM5`, then repeated with `--adaptive`. The 8 s controls measured 8.007, 8.000 and 7.994 s. **Verified** adaptive software restart, five timer wakes with restored history, six successful camera decodes and return to command mode. The monitor selected each sleep from synthetic inputs at minutes 0/15/20/25/30/32. PC receipt times are UTC+08. Local logs are `D:\atlag-idf-bench\cadence-v04-quick.log` and `cadence-adaptive.log`.

| Cycle | USB start | USB end | Previous target (s) | Measured (s) | Error (s) | Synthetic cm | Current state | Next target (s) |
|---|---|---|---:|---:|---:|---:|---|---:|
| 1 | 19:00:48.533 | 19:00:48.921 | — | — | — | 12 | Undetermined | 900 |
| 2 | 19:15:42.148 | 19:15:42.523 | 900 | 893.615 | −6.385 | 25 | Warning | 300 |
| 3 | 19:20:41.518 | 19:20:41.898 | 300 | 299.370 | −0.630 | 26 | Warning | 300 |
| 4 | 19:25:40.791 | 19:25:41.181 | 300 | 299.272 | −0.728 | 27 | Warning | 300 |
| 5 | 19:30:39.977 | 19:30:40.356 | 300 | 299.186 | −0.814 | 40 | Critical | 120 |
| 6 | 19:32:39.698 | 19:32:40.079 | 120 | 119.721 | −0.279 | 12 | Undetermined | Stop |

**Measured-time replay** · Replayed rounded elapsed seconds 0/894/1193/1492/1791/1911 on the board. Exact matching returned six unavailable changes. The provisional mode returned +13 cm at cycle 2 and +15 cm at cycle 5. Both modes held Critical at cycle 6. Repeating the replay from the logged intervals with the rounding diagnostic flagged cycles 1–2 (893.615 s encoded as 894 s). Cycles 2–5 spanned 897.828 s encoded as 897 s. With a separate synthetic 12 to 13 cm rise, 893 s returned Undetermined and 894 s returned Warning. Field tolerance remains **Open**.

**Regression** · `python edge/firmware/checks/check_board.py COM5` passed 17/17 including timer restoration of drift mode and exit via RESET. `python edge/firmware/checks/check_rules.py <zig> c++` passed 11/11, `python -m unittest discover -s edge/firmware/tools` 10/10 and `npm.cmd --prefix contracts test` 25/25. Rebuilt with `python edge/firmware/checks/build_browser.py <zig>` using Zig 0.14.1, verified with `--check`, passed `node --test dashboard/checks/simulator.test.js` 3/3 and built with `npm.cmd --prefix dashboard run build`. The simulator retains exact matching.

**2026-12-18 · Codex · Items 05/07 · FR-01/05/07** · Windows COM5, USB-powered ESP32-S3, internal RTC oscillator, OV2640, no deployment, model, physical probe, radio or backend. Verified the previous application against the saved 0.2.0-bench binary. From `edge/firmware` ran `python D:\atlag-idf-bench\run_idf.py build` with the pinned ESP-IDF toolchain. Used esptool 4.14.0 at 460800 baud for `write_flash 0x10000 atlag_bench.bin` and `verify_flash 0x10000 atlag_bench.bin`. App-only readback matched 0.3.0-bench, 372,752 bytes, SHA-256 `71ffef36629767b8cc75cc0d4d7b86c590bd131392f00d39c279c1f0343273a9`.

**Verified bench run** · From the root with the bench Python, ran `python edge/firmware/checks/check_cadence.py COM5 --full`. A fresh software restart preceded the first start. Each subsequent boot reported timer wake with restored history. Four color-bar JPEGs passed QVGA decode and camera shutdown. The board stopped as scheduled and cleared test history. The PC measured START receipt intervals with its performance counter. Times below are UTC+08. The [test](../edge/firmware/README.md#measure-start-to-start-timing) used a **Provisional** 640 ms boot and serial allowance. The synthetic rule clock used exact 900 s steps.

| Cycle | USB start | USB end | Board active (ms) | Previous interval (s) | Error vs 900 s | Synthetic state | Next target (s) |
|---|---|---|---:|---:|---:|---|---:|
| 1 | 17:57:37.704 | 17:57:38.092 | 373.700 | — | — | Undetermined | 900 |
| 2 | 18:12:32.255 | 18:12:32.635 | 379.234 | 894.551 | −5.449 | Normal | 900 |
| 3 | 18:27:30.672 | 18:27:31.051 | 379.237 | 898.417 | −1.583 | Normal | 900 |
| 4 | 18:42:29.309 | 18:42:29.689 | 379.239 | 898.637 | −1.363 | Normal | Stop |

The final accelerated repeat without `--full` measured 8.008, 7.999 and 7.992 s for 8 s targets. Local logs are `D:\atlag-idf-bench\cadence-full.log` and `cadence-quick-final.log`. With `python edge/firmware/checks/check_board.py COM5`, 13/13 passed. The [offset regression](../edge/firmware/checks/check_board.py) replayed 12 cm, Clear, score 0.91, 3.92 V at rounded elapsed seconds 0/895/1793/2692. All four were Undetermined with no delta. At 0/900/1800/2700 the same input produced three Normal decisions with zero delta after startup. **Open** for clock recovery and acceptable timing error.

Host checks passed `python edge/firmware/checks/check_rules.py <zig> c++` (7/7), `python -m unittest discover -s edge/firmware/tools -v` (10/10) and `npm.cmd --prefix contracts test` (25/25). `python edge/firmware/checks/build_browser.py <zig> --check` matched with Zig 0.14.1.

**2026-12-16 · Codex USB bench update** · With the same ESP-IDF toolchain, rebuilt using `python D:\atlag-idf-bench\run_idf.py build` in `edge/firmware` and updated the app at 0x10000 on COM5. The 371,648-byte 0.2.0-bench binary matched esptool readback. SHA-256 `3179514b583498ba06869221892098758e54ff7b4229f713baffab903094d9ab`. The [12 board checks](../edge/firmware/checks/check_board.py) passed. Host checks passed 7/7 for rules, 10/10 for firmware tools and 25/25 for contracts. The browser adapter matched the Zig 0.14.1 rebuild with `checks/build_browser.py <zig> --check`.

The first preview client occasionally lost frame bytes. The revised client keeps port settings stable during transfer and requests a 64 KiB receive buffer on Windows. The first RTS-only reset attempts had no confirmed boot message and were excluded. With `RESTART`, waited for the boot banner and confirmed the same pending body, then called `read_frame` eight times after each of three restarts. The Tk preview passed a pause/resume check. Tested with Pillow 12.3.0 and pyserial 3.5.

From the root, `npm.cmd --prefix backend test` with `ATLAG_BOARD_PORT=COM5`, the bench Python environment and Git OpenSSL passed 25/25. The [USB test](../backend/checks/board.test.mjs) sent six records twice, including a retry after a lost receipt. All agreed with the shared fixtures. The [launcher](../backend/workstation-demo.mjs) served the temporary dashboard. Checked the overview, deployment and History API responses. Receipt and contact times follow the synthetic clock.

**2026-12-16 · Codex USB bench session** · From `edge/firmware`, ran `python D:\atlag-idf-bench\run_idf.py build`. The first install used esptool `write_flash --erase-all @flash_args` on COM5. The RTC update replaced the application only. Final `atlag_bench.bin` is 328,544 bytes, SHA-256 `d473972dd1c7f2f845c78c8c5854d502be67c13b0c5df575c25c8cefe1464559`. The esptool `verify_flash 0x10000 atlag_bench.bin` digest matched. Ran `python checks/check_board.py COM5` with the [local toolchain](../edge/firmware/README.md#run-the-board-checks) before and after the verification reset. Local output is in `D:\atlag-idf-bench\bench-results.txt`. Host regression from the root passed `python edge/firmware/checks/check_rules.py zig c++` (Zig 0.14.1 by executable path, 7/7), `python -m unittest discover -s edge/firmware/tools` (10/10) and `npm.cmd --prefix contracts test` (25/25).

| Date / deployment | Device, firmware, model and config | Test and expected behavior | Result / evidence |
|---|---|---|---|
| 2026-12-16 · USB preview | 0.2.0-bench, OV2640, model disabled | [FR-02/09 preparation](../docs/validation-plan.md#functional-requirements). Validate size, CRC, JPEG markers and RGB decode across restarts. | **Verified** 24/24 QVGA frames, 3,138–6,313 bytes. Eight frames took 6.55, 6.17 and 6.16 s per run. No image retention or field ROI evaluation. |
| 2026-12-16 · SIM-01 / DEMO-A | 0.2.0-bench, synthetic inputs, flash and loopback relay | [FR-08/10/12–15 preparation](../docs/validation-plan.md#functional-requirements). Reject bad replies, reboot and retry. Check duplicate batch and held alert. | **Verified** 314–355 bytes per record. Four invalid receipts rejected. Six unique rows, two transitions, empty queue, zero images and zero field nodes. Last synthetic observation 24.5 cm, 49%, −0.5 cm/15 min. |
| 2026-12-16 · USB bench, no deployment | ESP32-S3, ROM bootloader, existing firmware unchanged, no model tested | Windows, esptool 5.7.0, `python -m esptool --port COM5 --baud 115200 --no-stub flash-id`. Check the planned 16 MB flash and 8 MB PSRAM. | **Verified** chip identification and reported capacities. QFN56 v0.2, dual core up to 240 MHz, 40 MHz crystal, 8 MB embedded PSRAM (AP_3v3), 16 MB quad flash (ID 68/4018). [FR-01 wake timing](../docs/validation-plan.md#functional-requirements) and [NFR-02 runtime memory and inference](../docs/validation-plan.md#non-functional-requirements) remain **Open**. |
| 2026-12-16 · Photo and serial review, no deployment | ESP32-S3 camera board, existing firmware version unknown | Compare both supplied photos with the pin plan. Listen on COM5 at 115200 baud without sending commands. | **Verified** attached camera, microSD socket, USB-UART and USB-OTG markings. Output included `SENSOR_ERROR`, distance −1.0 cm, AI unknown and server disconnected. Treat the displayed 0.0 cm as invalid. [FR-02–04](../docs/validation-plan.md#functional-requirements) remain **Open**. |
| 2026-12-16 · USB bench, final run | 0.1.0-bench, OV2640 PID 0x26, no ML model or network | [FR-02/09 preparation](../docs/validation-plan.md#functional-requirements). Three driver starts, test pattern, JPEG decode to 320 × 240 RGB in PSRAM and deinit. | **Verified** 3/3. 5,099 / 5,063 / 5,035 bytes and 370 / 376 / 376 ms for the respective checks. No retained frame or site assessment. |
| 2026-12-16 · Synthetic USB replay, final run | 0.1.0-bench, SIM-01 / DEMO-A fixtures, 50 cm reference | [FR-04–07](../docs/validation-plan.md#functional-requirements). Compare five-echo reductions with six golden levels, run host assertions on device and reject malformed commands. | **Verified** all 12 board tests passed, including invalid level, held Critical, two-window rise, change of cadence, low confidence and low battery. No physical probe readings. |
| 2026-12-16 · Short sleep, final run | 0.1.0-bench, RTC snapshot, synthetic clock | [FR-01/05/06 preparation](../docs/validation-plan.md#functional-requirements). Request three 5 s sleeps, restore history each time, replay a fall from 40 to 12 cm at synthetic seconds 900/1800/2700. | **Verified** 3/3 timer wakes. USB command through next sample reply took 5.641 / 5.656 / 5.640 s. Deltas −28 / 0 / 0 cm. Held Critical twice then cleared. No real 30-minute hold or power-cut test. |

## Notes

Keep field results, bench measurements and ten-node simulations identifiable in every entry. Link the relevant row in the [validation plan](../docs/validation-plan.md) when recording a result.
