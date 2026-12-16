# Validation Plan

Chapter 2 Tables 2.1–2.3 define the requirement IDs. Table 1.1 and Tables 2.21 and 2.28 supply rule and classifier cases. Chapter 3 compares design alternatives using estimates. Numerical targets below are the paper's provisional acceptance targets. The [progress tracker](../context/progress-tracker.md) identifies procedures already exercised with fixtures and the device or field evidence still outstanding.

---

## Test Setup and Evidence

Use deterministic host fixtures for boundaries, a workstation for dataset evaluation, the selected ESP32-S3 for actual resource and power measurements, and one authorized field unit deployed sequentially. Use simulated nodes for the scalability test. Label synthetic, bench and field evidence separately.

Each run records requirement ID, date, operator, firmware/model/backend/dashboard revisions, deployment/configuration, fixture or dataset version, method, expected and observed outcomes, sample count, evidence location and pass/fail/blocked status. Remove identifying imagery and credentials from shared evidence. Record unavailable tests and repeat after the relevant change.

For the workstation portion of FR-08–10/12 and NFR-07/09/12/15, run the [outbox checks](../edge/firmware/README.md) and [HTTPS/PostgreSQL integration suite](../backend/README.md). Use the shared six measurements plus a usable low-confidence frame. Drop the first telemetry reply and all three image replies after server commit. Reopen the queue in a new process. Expect seven measurements, one timestamped JPEG, two alert transitions and an empty local queue. Also exercise a pre-commit database failure, mismatched credentials, ten simulated identities and a late upload after relocation. Record LTE, board persistence and resource results separately.

## Functional Requirements

For items 05/07/08/11, run the [ESP32-S3 bench checks](../edge/firmware/README.md#run-the-board-checks), the [local preview check](../edge/firmware/README.md#local-camera-preview) on a non-sensitive test target and the [USB replay test](../backend/README.md#esp32-s3-usb-replay). Compare all six compact device bodies with the shared observations. Verify rejection of incorrect receipts and identical replay on restart. Count observations and transitions after duplicate delivery. Record the preview frame sizes and integrity results separately from sensor calibration, field image eligibility, physical power cuts and LTE trials.

For item 06, exercise [photo labeling and export](photo-labeling.md#reproduce-the-synthetic-checks) using synthetic originals. Check independent votes, third-person resolution, competing submissions, blocked access, duplicate detection, private export and restart. Compare the CSV, ROI coordinates and image hashes against the ML manifest. Verify the shared address from a second device before a group session. These checks prepare FR-03 and NFR-01/12/13. Approval, real reviewer agreement, model quality and board performance require separate evidence.

For the continuous workstation portion of items 08–13 and 15, run the [persistent replay check](../backend/checks/live-workstation.test.mjs) with the backend suite. Verify all six shared records, two passes through recovery with the [firmware check](../edge/firmware/checks/check_rules.py), and the fixed-window deltas over 100 records. Lose the reply after committing a Critical and its JPEG. Restart PostgreSQL, resend and check unchanged observation, image and transition counts. Confirm a saved acknowledgement, password revision and audit entry survive. Exclude closed, changed and non-simulated installations from subsequent replay. Verify invalid password inputs, cross-origin denial, competing changes, session revocation and the new login on phone. These are synthetic FR-08–10/12–17 and NFR-07/12/15 checks.

For items 11 and 15, run the backend suite with `ATLAG_BROWSER_CHECK=1`. The [monitoring workflow](../dashboard/checks/database-monitoring.js) opens the same simulated installations in Overview, Maintenance and Node Detail at 1440 and 390 pixels. Check ten independently identified nodes, an active relocation, a never-seen node, an uncertain clock, a held Critical through sensor failure and an earlier evidence timestamp. While detail stays open, send historical backlog and then a fresh sample through ingest and advance the browser refresh timer. Contact should recover on the first refresh and the reading on the second. For item 06, `python -m unittest discover -s edge/ml -v` checks manifest handling and metric denominators with synthetic inputs. An actual NFR-01 evaluation needs a frozen model and authorized held-out originals.

For the workstation portion of FR-13–15/17, run the [synthetic read checks](../backend/checks/demo-reads.mjs) with the backend suite. Replay all five shared delivery timelines, including both exact age thresholds. Recover first with backlog and then with a current sample. Check episode ordering, clock faults, closed deployments and matching JSON/CSV results across a page boundary. Enable the [database History browser check](../backend/README.md#enable-synthetic-reads) to compare the queued 40 cm Critical record with the displayed acquisition time, level and held alert on desktop and phone. Record device, LTE and field-user evidence separately.

| Paper ID | Procedure and fixture | Acceptance evidence |
|---|---|---|
| FR-01 | Configure a 15-minute schedule, collect wake logs across several deep sleeps and one restart. | A complete scheduled cycle has start/end markers and a next wake time. Report observed start-to-start intervals. |
| FR-02 | Align camera with the marked drainage ROI, capture at each installation, then deliberately misalign a bench fixture. | Timestamped sample confirms the intended crop. The site reference and changed-view limitation are documented. |
| FR-03 | Load the INT8 artifact on the ESP32-S3. Replay labeled frames for all three classes and a low-confidence example with network disconnected. | Board returns class/score or appropriate validity flag. Vectors match the released class map and parity tolerance. |
| FR-04 | Use known datum/reference heights. Inject five echoes including outliers, blind-zone values and fewer than three valid readings. | Median of valid echoes yields the expected cm and %. Insufficient valid echoes produce nulls/fault. |
| FR-05 | Replay timestamped levels at 15-, 5- and 2-minute cadence, startup, a gap and relocation. | Only same-deployment valid fixed-window pairs yield signed ΔH₁₅. Missing history is unavailable. Record the time matching policy tested. |
| FR-06 | Run every case in the rule fixture table below, including equality, missing inputs and hold transitions. | Device-reported current condition, held alert and validity match the expected trace at every timestamp. |
| FR-07 | Exercise Normal, Maintenance Alert, Warning, Critical, recovery, a dark maintenance scene and low battery. | Expected provisional 15/5/5/2-minute schedule, night exception and power limits are applied. Record severity and actual interval separately. |
| FR-08 | Observe one complete cycle at each severity and both provisional low-power limits. | One compact record per cycle. Send when allowed, batch degraded Normal, buffer below the transmit limit. |
| FR-09 | Capture new alert, escalation, repeated stable alert, usable low-confidence review and unusable image. | Only eligible events with usable evidence produce a linked size-bounded JPEG. Repeated retries reuse its identity and capture time. |
| FR-10 | Disconnect LTE, queue multiple records and an image, restart, restore connection and lose one ACK. | Queue survives reset and drains chronologically within capacity. One durable copy per identity, including image, and no historical overwrite. |
| FR-11 | Log load voltage and current through capture, inference, modem and sleep. Compare integration with a calibrated reference where available. | Report phase/cycle joules, daily Wh and uncertainty including sleep consumption. State whether independent charging measurement exists. |
| FR-12 | Submit valid, malformed and unknown-credential records, mismatched deployment and a storage failure before ACK. | Accepted observation/evidence is durable. Invalid/auth failures have no stored side effects. Failed storage receives no success ACK. |
| FR-13 | Render a complete observation, partial sensor failure, older event image, stale reading and empty deployment on phone and desktop. | Site, blockage, level, change, state, battery/link status, measurement time and independently dated evidence are shown accurately. |
| FR-14 | Advance scheduler across both thresholds, send only historical backlog, then a fresh sample. | Stale and offline appear by the next scheduler pass. Backlog can show restored contact while old data remains visibly aged. |
| FR-15 | Mix severities, same-severity alerts with different start times, and an offline unit. Retire one deployment. | Highest drainage severity then longest duration comes first. Device-health entries remain visible and retired sites appear only in history. |
| FR-16 | Run the [operator access checks](../backend/checks/operator-access.mjs) with `ATLAG_BROWSER_CHECK=1`. Exercise all four roles, expiry, logout, direct API requests, concurrent acknowledgement retries, escalation, access revocation, competing edits and failed relocation. | Reads and writes follow the role matrix. One acknowledgement survives retries and reload. Escalation requires a new review. Notes have actor, time and observation identity. Administrative changes preserve audit history, reject stale versions and exclude credentials. |
| FR-17 | Query successive deployments by node and time range. Export authorized history with an invalid sample and late upload. | History and CSV agree on ordering, units, deployment, timestamps, nulls, state and event history. Audit trail is preserved. |

## Non-Functional Requirements

| Paper ID | Measurement | Provisional target or acceptance evidence |
|---|---|---|
| NFR-01 | Evaluate frozen INT8 model against independently labeled, session/site-held-out test data. Retain confusion matrix, per-class counts, macro-F1 and rejection rates. | Overall accuracy ≥85%, severe recall ≥90%. Include rejected severe images in an end-to-end sensitivity report and state all denominators. |
| NFR-02 | Time individual inferences on the chosen ESP32-S3, under the planned camera/buffer configuration. Record model bytes, memory peaks and latency distribution. | Each measured classification ≤3 s. Model and peak working memory fit available flash/RAM/PSRAM without allocation failures. |
| NFR-03 | Across the valid range, compare synchronized node readings against physical reference levels. Include still water, ripples, foam and controlled steps. | MAE ≤1.5 cm and invalid readings ≤5% of samples. Also report RMSE, repeatability, signed bias and ability to distinguish a 1 cm rise from noise. |
| NFR-04 | Synchronize clocks. Timestamp node condition calculation, receipt and first visible Warning/Critical on a connected dashboard. | Calculation-to-display ≤60 s when LTE and power policy permit. Report detection interval, persistence delay, outages and suspended transmission separately. |
| NFR-05 | Compare valid scheduled-cycle logs against the expected schedule during the agreed evaluation period. Track operational time and downtime separately. | Completed/scheduled cycles ≥95% **and** operational availability ≥95%. Define observation period, denominator and allowed exclusions before the run. |
| NFR-06 | Stall a bench firmware task, disconnect camera and probe separately, and reboot with missing history. | Watchdog restores operation. Device reports the fault, preserves queued work and cannot infer Normal from missing inputs. |
| NFR-07 | Count first-attempt deliveries under representative LTE conditions. Simulate outage within measured queue capacity and retry after reconnect. | ≥95% delivered on first attempt. 100% of buffered records delivered chronologically after recovery, with no duplicate effects. Report intentional power batching separately. |
| NFR-08 | Run normal cadence without solar input for at least 72 hours. Measure daily load including sleep. Log separate solar-charge trials and any degraded periods. | ≥3 days without solar input at normal cadence, with average Wh/day reported. Estimates from Chapter 3 cannot substitute for the trial. |
| NFR-09 | Measure longest serialized JSON and actual event JPEGs. Count modem data including TLS overhead, retries and event rates over an explicitly identified period. | ≤512 bytes/telemetry payload, ≤40 KB/event image, ≤50 MB/month/node average. Label projections, assumptions and measured traffic distinctly. |
| NFR-10 | Inspect enclosure rating and seals after fitting windows/glands, document an appropriate ingress check and log internal temperatures in operating conditions. | Evidence addresses at least IP65 and operation within component ratings. Document assembly test limits and any unresolved protection claim. |
| NFR-11 | After short orientation, time first-time barangay users locating the highest-priority node and naming its state on field/office layouts. Inspect text labels and computed contrast. | Correct site and state within 30 s. Every state has a text label and all text meets 4.5:1. Record individual times and unsuccessful attempts. |
| NFR-12 | Inspect node/user transport, per-node credential isolation, password storage and role checks, including evidence/CSV and expired sessions. | HTTPS with TLS ≥1.2, distinct node credentials, hashed passwords and enforced role permissions. Keep secrets out of test reports. |
| NFR-13 | Review camera framing and transmissions, exercise image expiry plus a documented incident hold and release. | Authorized drainage ROI, no audio or continuous video. Initial 30-day image retention, longer only for incidents under review. Expired evidence is inaccessible. |
| NFR-14 | Set `ATLAG_ZIG` per the [backend procedure](../backend/README.md#enable-synthetic-reads). Replay 30 cm of a 50 cm reference at 0 and 900 seconds with clear imagery. Change the Warning threshold from 50% to 65%. Separately demonstrate device adoption and independent replacement of camera, probe, modem, battery and panel. | The same host binary changes the second decision from Warning to Normal using the settings API. Verify revision and actor. Obtain separate hardware logs for configuration adoption and replacement. |
| NFR-15 | Simulate at least 10 independently identified nodes, mixed network conditions, historical backfill and one redeployment. | API/schema support all nodes without redesign. Dashboard and history correctly isolate records and alerts. Report simulation separately from field deployment. |
| NFR-16 | Total itemized actual BOM plus mounting/power components, and estimate recurring mobile data and hosting from records/quotations. | Compare the complete unit with the PHP 6,000–10,000 planning range and confirm sustainable recurring costs with the client. Record deviations and quotations. |

## Rule and Replay Fixtures

Unless specified, the deployment is active, the link is healthy, measurements are valid, the image is assessable and confidence qualifies. Inputs are intentionally synthetic. **P** is percent of reference height. **Δ** is signed cm over the preceding 15 minutes.

| Input trace | Expected result |
|---|---|
| P=49.9, Δ=0.9, Clear / Partial / Severe | Normal / Maintenance Alert / Maintenance Alert |
| P=50.0, Δ=0, missing image | Warning. |
| P=22, Δ=1.0, Clear | Warning from rise alone. |
| P=80.0, Δ unavailable, image unavailable | Critical at once. |
| P=79.9, severe, one qualifying 2 cm window only | Warning. Sustained-rise Critical needs both windows. |
| At 0/15/30 min, H=25/27/29 cm with H_canal=50 cm, severe and elevated at all three observations | Two adjacent +2 cm windows. First sustained-rise Critical at minute 30. |
| Same trace with a missing middle observation or low-confidence severe at the current time | No sustained-rise Critical. Valid elevated water still yields Warning. |
| P=24, Δ unavailable or image unavailable, with no qualifying higher rule | Undetermined. Prior valid result remains in history. |
| Open Warning, then lower valid readings across the hold, with one Undetermined between them | Record each current result. Undetermined neither resets nor confirms the hold. Apply the 30-minute hold with at least two supporting valid observations before lowering the alert. |
| Backfill yesterday's Critical after today's fresh Normal | Yesterday's event is historical. Today's current display and alert timeline remain correctly ordered. |
| Simulated link lost after last Normal | Stale/offline and data age are prominent. The last Normal is identified by its historical timestamp. |

## UI Fidelity and Decision Gates

For the NFR-11 first-use trial, open the Officer overview in the **High water** fixture. Give the same short navigation orientation on each device without showing the answer. Start timing when the participant sees the overview and ask, “Which site would you inspect first, and what condition is reported there?” Stop on the first complete answer. The scorer checks **Canal inlet, Critical** and records device/viewport, elapsed seconds, answer, assistance and completion within 30 s. Use a fresh participant or a different validated task for subsequent first-use measurements to avoid counting a memorized answer. Participation and timings are still **Open**.

The [facilitator timer](../contracts/evaluation/README.md#time-the-first-use-task) records anonymous attempts in separate rehearsal and participant directories. Check the first answer at exactly 30 seconds, a later answer, assistance, a missing answer and a repeated code across layouts with `npm.cmd --prefix contracts test`. Keep first-use results and assistance counts separate from automated checks.

Compare all four screens with Figures 2.20–2.23 and the navigation with Figure 2.19. Test keyboard access, chart/table equivalents, map/list cross-navigation, missing evidence, time-zone rendering, read-only roles and a narrow phone layout. Record contrast for actual foreground/background pairs, including primary buttons and state chips.

Before field testing, resolve time-window tolerance, image-quality gates, threshold calibration, queue capacity, permissions and site geometry. Confirm the 1 cm trigger against repeatability and ordinary site variation. Table 2.21 refers to “NFR-03c”; Table 2.3 lists NFR-03. Track that clarification under NFR-03. Record realistic false alerts, missed alerts and time to detect qualifying conditions alongside the headline targets. When the team selects a Critical notification channel and recipient, exercise a real test notification, check delivery time and document failure reporting.

For FR-13/15 and NFR-11, check the [Atlag map](../dashboard/README.md#atlag-street-map) at 1440 and 390 pixels. Verify the attribution is readable, **All sites** brings off-screen sites into view, **Atlag** restores the starting area and Enter opens a marker or a list of co-located sites. Compare sample coordinates to the simulated registry. Stub tile success and failure in automated checks. On failure, retry, then check access from the table during a second outage. Keep field geometry and actual network availability Open until measured.

## Chapter 3 comparison

Reproduce the [planning baseline](chapter-3-comparison.md) using `node contracts/evaluation/compare.mjs`. The contract suite checks the three main totals and all ten sensitivity rows against Tables 3.16 and 3.22. It also checks ties, changed minima and byte deficits. Table 3.8 uses decimal MB and a 30-day month. Compare the current serializer and actual modem counters separately.

At closeout, follow the [evaluation input guide](../contracts/evaluation/README.md#reproduce-the-comparison) for measured cost, daily energy, inference, communication timing and data use. Revisit the three judged ratings with the team using Table 3.13. Review every open row in the [tracker](../context/progress-tracker.md) and sign off field evidence separately from synthetic or bench results.
