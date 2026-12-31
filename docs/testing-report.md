# Testing report

**Position on 2027-01-01.** The software works with synthetic data on a workstation and on GitHub's Windows runners. Parts of the firmware work on a USB-powered ESP32-S3 with test patterns. **Only NFR-15 is verified, for simulated nodes.** The other 32 requirements still need the evidence listed below. There is no field installation, study model, calibrated water sensor, LTE measurement, battery trial or first-time participant result.

## Kinds of evidence

| Kind | What it can show | What it cannot show |
|---|---|---|
| Workstation | Software behavior with synthetic inputs, and timing on that computer | Radio, sensor, power or user performance |
| Hosted | The same checks from a clean checkout | Timing for this project |
| Bench | Firmware on the USB-powered board with patterns and simulated levels | Field power, calibrated water level or real scenes |
| Participant | First-time use of the dashboard | None collected |
| Field | Operation at an authorized site | None collected |

## How to repeat the software tests

```powershell
$env:ATLAG_ZIG = 'C:/path/to/zig.exe'
node scripts/verify.mjs --strict --browser --training
```

On 2026-12-25 all 16 checks passed with these documents. The backend part ran 63 tests. 62 passed and the physical USB test was skipped. The [tracker](../context/progress-tracker.md#module-status) records the commands, versions and earlier failures for each milestone.

### Practice model · 2026-12-31

The [workstation exercise](../context/progress-tracker.md#synthetic-mobilenetv2-practice--2026-12-31) used generated drainage scenes and scripted labels. The selected INT8 model classified eight of nine validation views and all nine reserved synthetic views correctly. Among 90 external UK photos, it called a completely obscured view Clear with a score of 0.996. The exposure check missed this failure. The external labels use different categories, so these photos provide no three-class accuracy estimate. FR-03 and NFR-01/02 remain **Open**.

On the [same nine synthetic validation views](../context/progress-tracker.md#practice-model-comparison--2026-12-31), the INT8 CNN and MobileNetV1 each classified five correctly and withheld four decisions. MobileNetV2 classified eight correctly. These results use a single generated sheet and scripted labels. No further test scoring took place.

## Results by requirement

**Verified** means that the acceptance procedure has a recorded result. **Open** means that part of it is missing, even when software checks pass. Targets and procedures are in the [validation plan](validation-plan.md). The [coverage matrix](../context/progress-tracker.md#requirement-coverage) links the detailed evidence.

| ID | Requirement in short | Evidence so far | Status and missing evidence |
|---|---|---|---|
| FR-01 | Scheduled sensing | [Bench](../context/progress-tracker.md#power-on-clock-comparison) · Timed wakes over USB | Open · Field power and unplanned resets |
| FR-02 | Fixed drainage view | [Bench target](../context/progress-tracker.md#physical-screen-target-alignment) · Shift and return detected. [Workstation](../context/progress-tracker.md#released-camera-crops--2026-12-31) · Rejected mismatched crop and frame size | Open · Approved site view and crop |
| FR-03 | Blockage class on the device | [Bench](../context/progress-tracker.md#offline-practice-inference) · 50 of 50 artificial inputs matched. [Workstation](../context/progress-tracker.md#visibility-diagnostics--2026-12-31) · Obscured external practice view passed exposure and scored Clear | Open · Study model and quality gate |
| FR-04 | Water level | [Bench](../context/progress-tracker.md#dual-usb-header-review-and-echo-replay) · Synthetic echoes | Open · Physical probe and calibration |
| FR-05 | 15-minute change | [Workstation](../edge/firmware/checks/check_rules.py) and board replay | Open · Trusted field time and tolerance. A two-minute schedule [cannot provide an exact 15-minute pair](../context/progress-tracker.md#two-minute-recovery-after-critical) |
| FR-06 | Condition rules | [Bench](../context/progress-tracker.md#offline-practice-fusion) · Synthetic traces through every condition | Open · Physical inputs |
| FR-07 | Adaptive schedule | [Bench](../context/progress-tracker.md#offline-practice-fusion) · Accelerated 15, 5 and 2-minute steps | Open · Night, battery and full-length schedule |
| FR-08 | Telemetry each cycle | [Workstation battery recovery](../context/progress-tracker.md#battery-recovery--2026-12-31), [ingest](../backend/checks/ingest.test.mjs) and [USB replay](../context/progress-tracker.md#usb-journal-and-recovery) | Open · Physical batching and LTE |
| FR-09 | Event photo | [Bench](../context/progress-tracker.md#usb-journal-and-recovery) · Test-pattern JPEG. [Workstation](../context/progress-tracker.md#interrupted-image-replay--2026-12-31) · Interrupted JPEG and lost receipts | Open · Real events and delivery |
| FR-10 | Queue and replay | [Bench](../context/progress-tracker.md#usb-power-interruption) · Power cut over USB. Workstation · [Three outages](../context/progress-tracker.md#performance-and-reliability--2026-12-25) and [relocation with pending records](../context/progress-tracker.md#interrupted-image-replay--2026-12-31) | Open · Field capacity, power loss during a write and LTE replay |
| FR-11 | Energy monitoring | Workstation · [Load integration](../edge/firmware/tools/test_calibrate.py) and [synthetic solar trial](../context/progress-tracker.md#solar-trial-replay--2026-12-31) | Open · Calibrated panel, load and battery measurements |
| FR-12 | Secure ingest and storage | [Workstation](../backend/checks/ingest.test.mjs) and [deployment rehearsal](../context/progress-tracker.md#deployment-rehearsal--2026-12-25) | Open · Hosted server and field credentials |
| FR-13 | Dashboard readings and photos | [Workstation](../dashboard/checks/database-monitoring.js) · Desktop and phone | Open · Device readings through to display |
| FR-14 | Contact and freshness | [Scheduler](../context/progress-tracker.md#device-health-and-connectivity--2026-12-20) and [signed-in screens](../context/progress-tracker.md#health-and-evidence-timing--2027-01-01) · Simulated outages, batching and backlog | Open · Physical outage and reconnection |
| FR-15 | Alert priority and officer action | [Workstation](../backend/checks/operator-access.mjs) · Ranking, actions, [Maintenance to Officer review](../context/progress-tracker.md#maintenance-alert-review--2026-12-31) and simulated notices | Open · Recipients, channel and escalation procedure |
| FR-16 | Accounts and roles | [Workstation](../context/progress-tracker.md#accounts-and-access--2026-12-23) · Four roles and direct denials | Open · Field permissions and recovery policy |
| FR-17 | History and export | [Workstation](../context/progress-tracker.md#history-and-csv--2026-12-23) · Filtered history matched CSV | Open · Who may export and which fields |
| NFR-01 | Accuracy ≥85%, severe recall ≥90% | Workstation · [Review exclusions](../context/progress-tracker.md#quality-rejection-log--2026-12-31), [scoring and one-time held-out tools](../context/progress-tracker.md#model-comparison-and-release--2026-12-25) | Open · Authorized photos and a study model |
| NFR-02 | Classification ≤3 s | [Bench](../context/progress-tracker.md#practice-inference-memory-and-latency) · 10.7 ms at most for the practice model | Open · Released model, memory and energy |
| NFR-03 | Level error ≤1.5 cm | [Workstation](../edge/firmware/tools/test_calibrate.py) · Calculation only | Open · Physical reference levels |
| NFR-04 | Alert shown ≤60 s | [Workstation](../context/progress-tracker.md#health-and-evidence-timing--2027-01-01) · Critical in 15.29 s, or up to 30.34 s with an 18 s delay | Open · Device to screen over LTE |
| NFR-05 | Completed cycles and availability ≥95% | [Workstation](../context/progress-tracker.md#performance-and-reliability--2026-12-25) · Load for 60 s | Open · Agreed period and field log |
| NFR-06 | Fault recovery | [Bench](../context/progress-tracker.md#usb-power-interruption) · Watchdog, USB power cut and injected camera faults | Open · Physical camera and probe disconnection |
| NFR-07 | First delivery ≥95%, full replay | [Workstation](../context/progress-tracker.md#performance-and-reliability--2026-12-25) · 5,760 of 5,760 readings stored once and in order | Open · LTE first-attempt rate |
| NFR-08 | Three days without sun | [Plan](chapter-3-comparison.md) · Calculation only | Open · 72-hour trial |
| NFR-09 | Data limits | [Workstation](chapter-3-comparison.md) · Fixtures of 314–355 bytes and a 35,271-byte image | Open · Modem totals for a month |
| NFR-10 | Enclosure protection | [Procedure](validation-plan.md#non-functional-requirements) only | Open · Assembly, heat and water tests |
| NFR-11 | First use within 30 s | [Workstation](../context/progress-tracker.md#usability-and-accessibility--2026-12-23) · Contrast of 5.13:1 or higher in 24 pairs and [rendered layout checks](accessibility-review.md#rendered-layout-checks--2026-12-31) | Open · First-time participants and live visual comparison |
| NFR-12 | Protected access | [Workstation](../context/progress-tracker.md#deployment-rehearsal--2026-12-25) · TLS, roles, separate logins and log search | Open · Hosted server and account policy |
| NFR-13 | Privacy and retention | [Workstation](../context/progress-tracker.md#privacy-and-retention--2026-12-23) · Expiry, holds and restored copies | Open · Site approval, backup expiry and incident authority |
| NFR-14 | Configurable and maintainable | [Workstation](../backend/checks/operator-access.mjs) and [bench](../context/progress-tracker.md#usb-journal-and-recovery) · A changed Warning level altered the decision | Open · Replacing parts on the assembled device |
| NFR-15 | Ten or more nodes | [Workstation](../context/progress-tracker.md#performance-and-reliability--2026-12-25) · 12 simulated nodes and one move | Verified for simulation. The field scope is one prototype |
| NFR-16 | Cost | [Worksheet](../contracts/evaluation/README.md#cost-one-installation) and [price references](hardware/README.md) | Open · Dated quotations and client review |

## Chapter 3 estimates and current measurements

The [Chapter 3 comparison](chapter-3-comparison.md) has no prototype results yet, so the design ranking is unchanged. These early values come from different conditions and must not replace its estimates.

| Metric | Plan or target | Available value | Why it is not a result yet |
|---|---|---|---|
| Capture and inference | 6 s | 0.48 s median on the bench | An 11 KB practice model and test patterns. No study model or photo upload |
| Longest single inference | ≤3 s | 0.011 s on the bench | Same practice model |
| Calculation to display | ≤60 s | 14.8 s, or 30.3 s with an 18 s simulated delay | Workstation network and simulated readings |
| Normal telemetry body | 215 bytes | 314 bytes in the fixture | A larger record than planned. Needs a device message |
| Largest telemetry body | ≤512 bytes | 355 bytes in the fixtures | Synthetic records |
| Largest event image | ≤40,000 bytes | 35,271 bytes | A generated image |
| Unit cost | PHP 8,000 | [Provisional price references](hardware/README.md) | No dated quotations |
| Load, active energy, autonomy, LTE session, monthly data | See the comparison | None | Needs the assembled device |

**Unmet assumption** · The fixture message is about 46% larger than the 215-byte estimate. At 512 bytes per message, sampling every 5 minutes or faster for a whole month would exceed the 50 MB budget in the comparison's image scenario. Measure real modem traffic before changing the schedule.

## Failures found by testing

| Finding | Result |
|---|---|
| A database restart stopped the service | Fixed and repeated under load in SW-13 |
| A queued escalation waited another 15 minutes after voltage recovered | Fixed in the ESP-12 host trace. The first eligible cycle now requests transmission. Board and LTE checks remain Open. |
| Overview took 14.0 s before the database had statistics | Fixed in SW-13. The same data takes 0.38 s |
| Equal validation scores kept the least confident model | Fixed in SW-11 |
| A nightly backup lacks readings acknowledged after it | Reduced with continuous archiving in SW-14. The latest unarchived readings can still be lost |
| The first hosted SW-13 run failed and the next passed with the same service code | Cause unknown. Failed hosted runs now name the failing test |
| A later hosted run failed in a browser test | Fixed in SW-15. The test looked for a status label before the site page had opened. The dashboard was not at fault |
| Critical sampling every two minutes cannot form an exact 15-minute change | Open. Needs a decision on an extra timed reading |

## What is needed to finish

| Needed from | Item | How to accept it |
|---|---|---|
| Barangay | Written permission, camera view and handling terms for each site | [Collection guide](collection/README.md) |
| Barangay and team | Export roles, account recovery, escalation authority, notice recipients, retention and incident authority | Decisions recorded, then the SW-04 to SW-08 checks repeated |
| Team | Labeled Atlag photos with 600 per class, a quality gate and one held-out score | [NFR-01](validation-plan.md#non-functional-requirements) and the [release steps](../edge/ml/README.md#package-a-release) |
| Team | Hosting, domain, map provider and budget | [Deployment guide](deployment.md#choices-the-team-still-needs-to-make) |
| Hardware | Probe calibration, camera recovery, power, LTE and enclosure trials | [ESP32 roadmap](../context/esp32-roadmap.md) and the validation plan |
| Participants | First-time phone and desktop task | [Facilitator guide](../contracts/evaluation/README.md#time-the-first-use-task) |
| Field unit | At least 72 hours without solar input, monthly data and an availability log | [NFR-05, 08 and 09](validation-plan.md#non-functional-requirements) |

Record a missed target as missed. Do not replace it with a workstation value.
