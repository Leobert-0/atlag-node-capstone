# Telemetry Contract

**Status — proposed wire format.** Chapter 1 `1.3, Tables 1.1 and 2.20–2.22, and FR-01–17 govern the meanings below. Table 2.20 supplies compact field names. The extra identifiers, validity fields, interval and delivery conventions below make the Chapter 1 requirements explicit. Freeze a version using shared fixtures before implementing producers and consumers.

---

## Message from the device

### Implemented fixture profile

Build-plan item 02 uses [a JSON Schema](../contracts/telemetry-v1.schema.json), [compact encoder](../contracts/fixture-wire.mjs) and [golden records](../contracts/fixtures/observations.json). These bounds are **Provisional** for device integration. Node and deployment identifiers allow 1–8 ASCII letters, digits, underscores or hyphens. Record IDs allow 1–12 of the same characters. Timestamps have whole seconds and an explicit offset or Z. Numeric tokens are limited to 11 ASCII characters after compact serialization. Unsupported precision fails validation. Choose sensor precision explicitly at acquisition. The fixture fault list is closed and each code occurs at most once per record.

The 512-byte limit applies to each compact wire object. The fixture files use whitespace for readability. Delivery metadata stays outside the wire object in [independent delivery scenarios](../contracts/fixtures/delivery.json). Observation IDs in each receipt are scoped by the scenario's node and deployment. The 15-minute startup interval and 5-minute interval during an Undetermined reading with a held Critical are synthetic test inputs. Production cadence in these cases remains **Open**.

One record describes one scheduled observation at one deployment. Send compact UTF-8 JSON over HTTPS with a credential unique to the node. JPEG bytes travel separately and link to the same record. The limit is **512 bytes per serialized telemetry payload**, including keys, timestamps, nulls and flags. Test the longest supported identifiers and fault combinations.

| Field | Type / unit | Meaning and validation |
|---|---|---|
| `v`, `node_id`, `dep`, `id` | Version integer, node string, deployment string, record string | Proposed v1. Allocate a stable record ID before enqueue. The tuple `(node_id, dep, id)` survives retry and reboot. Credential must match the registered node and the deployment at measurement time. |
| `ts` | ISO 8601 timestamp with offset | Measurement time. Device examples use Philippine time (+08:00). Store as an instant. Preserve acquisition time during backlog upload. |
| `lat`, `lon` | Decimal degrees | Registered deployment coordinates, latitude −90…90, longitude −180…180. Illustrative fixture locations carry no claim of a surveyed site. |
| `blockage`, `conf` | `CLEAR`, `PARTIAL`, `SEVERE` or null, score 0…1 or null | Only report a usable class for fusion. A low score can be retained with null class and a quality flag. An unassessable frame has no valid class. “Fully/Severely Blocked” is the paper's longer name for `SEVERE`. |
| `level_cm`, `level_pct` | Numbers or null, cm and % | Height above the deployment datum and percent of the selected reference height. Both null for an invalid level. Permit legitimately above-reference values. |
| `rate_cm15` | Number or null, cm per fixed 15-minute window | Signed change. Zero is a measured value. Null indicates missing/invalid history or current sample. |
| `state` | Condition code | `CRITICAL`, `WARNING`, `MAINTENANCE_ALERT`, `NORMAL` or `UNDETERMINED`. The last code means insufficient valid inputs. A device fault is recorded separately. |
| `alert` | Severity code or null | Proposed device-held drainage alert after applying the recovery hold. May remain open during a lower or undetermined sample. Null means no active drainage alert. |
| `q` | Array of quality/fault codes | Empty means no reported fault. Proposed codes include `IMG_DARK`, `LOW_CONF`, `CAM_FAULT`, `PROBE_INVALID`, `NO_HISTORY` and `CLOCK_UNCERTAIN`. Multiple causes may coexist. |
| `batt_v`, `e_cycle_j` | Numbers or null, V and J | Battery measurement and energy estimate for the identified cycle. Mark missing measurements explicitly. Document measurement point and integration boundary before using energy totals. |
| `comm` | Device-reported link status | Proposed `OK`, `NO_LINK` or `UNKNOWN`, as observed by the device. Server last contact is tracked independently. |
| `next_min`, `degraded` | Positive number, minutes, and boolean | Actual expected start-to-start monitoring interval and whether power policy has curtailed operation. |
| `charging` | Boolean or null | Only report when charging is independently measurable. System-load current alone does not establish charging. |

**Illustrative v1 record.** Water at 62% is sufficient for Warning. The single-line body below is 319 UTF-8 bytes without a trailing newline. Any event image travels as a separate part.

```json
{"v":1,"node_id":"A-01","dep":"D-01","id":"000042","ts":"2026-11-03T10:15:00+08:00","lat":14.85,"lon":120.81,"blockage":"PARTIAL","conf":0.91,"level_cm":31,"level_pct":62,"rate_cm15":1.4,"state":"WARNING","alert":"WARNING","q":[],"batt_v":3.92,"e_cycle_j":23.1,"comm":"OK","next_min":5,"degraded":false,"charging":null}
```

**Incomplete observation.** With the same envelope, use `blockage:null`, `conf:null`, `q:["CAM_FAULT","NO_HISTORY"]` and `rate_cm15:null` for a failed camera on startup. At a valid 83% the node still reports `CRITICAL`. At 24%, without a valid class or change, it reports `UNDETERMINED`. The Table 2.20 example allows `FAULT` in the state column. This contract follows Chapter 1 and `2.7.1 by carrying fault information alongside the condition.

## Measurement and rule ownership

1. Measure `H_mount` from the fixed site datum to the probe's acoustic reference, and positive `H_canal` from that datum to a documented bank, crown or equivalent reference feature. Recheck after relocation. Store the method, geometry and valid range per deployment.
2. Take five readings and require at least three valid echoes before taking their median (provisional). Check the purchased revision's range and blind zone. The paper's candidate is 25–450 cm. Compare against a staff gauge/physical reference. Foam or floating debris can produce plausible echoes.
3. `level_cm = H_mount − median_distance_cm`. `level_pct = 100 × level_cm / H_canal`. `rate_cm15 = H(t) − H(t−15 min)` uses valid timestamped history from the same deployment. A 5- or 2-minute cycle still uses a 15-minute window. **Open:** timestamp tolerance, interpolation, allowable gap and clock recovery. Until set, exact-window fixtures are valid and unsupported windows return null.
4. Use only observations with assessable images and scores at or above the configured confidence cutoff for class-dependent rules. Run the following rules **on the ESP32-S3**, in order. If a branch lacks an input, evaluate the next eligible branch.

| Priority | Condition using provisional thresholds | Current state |
|---|---|---|
| 1 | Valid level ≥80%, independently of image and change | `CRITICAL` |
| 2 | Level ≥50% and valid severe blockage at qualifying observations, with rises ≥2 cm in each of two adjacent, non-overlapping 15-minute windows. Requires three valid water observations spanning 30 minutes. | `CRITICAL` |
| 3 | Valid level ≥50% or valid 15-minute change ≥1 cm | `WARNING` |
| 4 | Valid level <50%, valid change <1 cm and valid partial or severe blockage | `MAINTENANCE_ALERT` |
| 5 | Valid level <50%, valid change <1 cm and valid Clear classification | `NORMAL` |
| Fallback | No rule established by valid observations | `UNDETERMINED` |

Chapter 1 requires elevated level and severe blockage at the valid observations used for the sustained assessment. Use this in persistence fixtures and confirm the precise observation policy when calibrating the site. Never treat overlapping five-minute samples as two qualifying windows. The 30% line mentioned in the chart description is a visual reference only.

**Provisional USB and host drift test (FR-05).** The [first timer run](../context/progress-tracker.md#device-qa-log) showed up to 5.449 s of error. The explicit `RESET DRIFT` replay (host argument `DRIFT`) and the [autonomous camera trial](../edge/firmware/README.md#measure-autonomous-camera-timing) test a ±6 s allowance. Select the unique closest timestamp to 900 s earlier within 894–906 s inclusive. A tie, missing level at the chosen timestamp, invalid current level or uncertain time leaves the change unavailable. Preserve the original times and subtract the two levels directly. For sustained rise, match each adjacent window from its own endpoint and require the full span to be within 1794–1806 s too. The 1800 s recovery hold is unchanged. Default replay, the browser and wire fixtures retain exact matching. Field tolerance remains **Open**.

The [interactive workstation simulator](../dashboard/README.md#device-simulator) runs the same C++ monitor on synthetic inputs with a 50 cm reference. Its clock measures minutes from the start of the experiment. Its local delivery count assumes success on a connected, permitted send. No wire records, acknowledgements or database events are produced by this mode.

**Bench timestamp precision.** Version 0.5.0-bench accepts `SAMPLE_US` on USB and the host replay accepts `--us`. The monitor compares integer microseconds before any display rounding, including for the two adjacent windows and the recovery hold. For example, 893.615 s is outside the provisional 894–906 s range even though it rounds to 894 s. The [synchronized camera test](../edge/firmware/README.md#compare-synchronized-camera-timestamps) uses relative frame times as inputs to synthetic level replay. Those times have no UTC origin. The v1 whole-second wire profile and exact default remain unchanged. Field time synchronization and how to retain subsecond timing for audit remain **Open**.

## Scheduling and alert lifecycle

All values in this section are **provisional** (Table 2.21). Start to start, Normal is 15 minutes, Maintenance Alert and Warning are 5, and Critical is 2. An open Maintenance Alert during unassessable imagery may return to 15 minutes. A valid higher water-based condition still takes precedence. Define the standalone Undetermined cadence before field release.

Escalate when an eligible rule is satisfied. Current observations change immediately. A held alert moves down only after a 30-minute hold with the lower condition present at each valid observation (at least two). Undetermined observations neither confirm nor reset the hold. Keep the historical last valid state and time distinct from current evidence. Server alert records follow device-confirmed transitions. An officer's acknowledgement changes the audit history, never the observation or recovery timer.

Below a proposed 3.70 V resting threshold, flag degraded monitoring, batch Normal transmissions every second cycle, limit sampling to intervals of at least 5 minutes and send escalations promptly when transmission is permitted. Below 3.60 V, sense and buffer only. Base final thresholds on the measured discharge curve. Preserve observed severity under both policies.

**Provisional workstation rule** · When low or unknown power prevents sending a new or escalated alert, request a send on the first power-permitted observation, even if its measured condition is now Normal. Resume ordinary batching after this opportunity. The [battery recovery trace](../edge/firmware/fixtures/power-recovery.json) distinguishes this decision from the held alert. Only the outbox processes delivery receipts. The monitor remembers the deferral within its current replay history. Recovery after a cold boot still needs a check against the durable queue.

## Transport, evidence and replay

**Item 07 workstation profile.** The [portable rule core](../edge/firmware/core/monitor.hpp) applies the provisional scheduling values above. For an Undetermined sample, the test configuration uses the held alert cadence when available, the maintenance dark-scene exception where applicable, and otherwise 15 minutes. A change between distinct lower conditions restarts the candidate recovery hold. Missing resting voltage returns a host-side unknown power decision. This requires an adapter policy before conversion to the v1 boolean power flag. These fixture choices and thresholds remain **Provisional**.

| Case | Proposed behavior |
|---|---|
| Routine cycle | Queue durable JSON. Send in measurement order over LTE when policy permits. Use three attempts with backoff and a 60-second session cap as initial candidates. |
| New alert, escalation or new usable image requiring review | Link one compressed event JPEG (≤40 KB) by record identity with its own capture time and event reason. Repeated unchanged conditions do not automatically send another image. **Open:** deduplication cooldown, quotas and exact byte convention. Test size conservatively at ≤40,000 bytes pending agreement. |
| Accepted | Return HTTP 200 identifying the durably accepted record/part. Remove only acknowledged parts from nonvolatile storage. On partial image failure retain the image and association for retry. An observation can be shown with evidence pending. |
| Lost ACK or reboot | Resend the same identity. Identical content returns the original success without duplicating observations, images or alert events. Conflicting content under the same identity is rejected and logged. |
| Rejection | Unknown node credential → 401. Invalid schema, geometry or values → 400 with a reason. Reject mismatched identity before storage. Separate permanent rejections from retryable outages so a bad message cannot block all later data. |
| Historical upload | Keep original measurement/capture times and deployment. Append to history and reconcile historical events in observation order. Older measurements cannot drive latest values, close a newer alert or reopen an old one as live. |

### Item 08–09 workstation delivery profile

**Provisional.** PUT each part to `/v1/nodes/{node_id}/deployments/{dep}/records/{id}/{part}` over TLS 1.2 or newer with the registered device's Bearer token. Use `telemetry` and `application/json` for the original compact UTF-8 body (≤512 bytes). Use `evidence` and `image/jpeg` for the original JPEG (≤40,000 bytes), with `X-Captured-At` in the same timestamp format and `X-Event-Reason` set to `NEW_ALERT`, `ESCALATION` or `LOW_CONF`. Commit telemetry first. The queue stores serialized bytes once and retries those exact bytes.

A 200 reply contains `node_id`, `dep`, `id`, `part` and `sha256` (lowercase hexadecimal SHA-256 of the part body). Match all five values before deleting that part. Repeating identical bytes and evidence metadata returns the same acknowledgement. Conflicting reuse returns 409. A missing evidence parent returns 424. Malformed data, an unsupported media type and an excessive body return 400, 415 and 413 respectively. Invalid node credentials return 401. A failed database write returns 503. Closed deployments accept trusted observations from their original half-open installation interval. Uncertain-clock records require matching registered identity and coordinates, establish contact and are excluded from time-dependent alert projections.

The host queue allocates a persistent decimal sequence across the node's deployments. It sends telemetry in measurement order before pending images, with up to three attempts per part per session, 1 s then 2 s backoff and a shared 60 s deadline. Permanent content errors quarantine the affected part and its dependent image. A usable low-confidence frame starts one review event at the beginning of a low-confidence run. A new held alert or escalation takes precedence if both apply. A bad, missing or oversized image leaves telemetry deliverable.

**Open before production.** Confirm this envelope, field bounds, sequence provisioning after storage replacement, handling of quarantined data, upload cadence under batching, time sync, flash capacity/overflow and local retention. Demonstrate recovery after physical loss of power and an LTE outage within measured capacity.

### Upload plans and queued readings

**Provisional · SW-03 workstation simulation.** The device may attach two independent headers to the telemetry PUT. Preserve both original values or omissions across retries. Include the reported fields in the ACK and check them before advancing the queue. Missing headers leave the ACK unchanged. An invalid value or a report on another part returns 400. Conflicting retries return 409. The original body, digest and 512-byte limit are unchanged. Measure header overhead separately.

| `X-Upload-Plan` → `upload_plan` | Expected upload interval after contact |
|---|---|
| `EACH` | One sampling interval (`next_min`) |
| `BATCH_2` | Two sampling intervals, valid for degraded Normal only |
| `SUSPENDED` | No deadline, valid for degraded operation only. A device may announce the pause before it stops sending. |
| Omitted | Assume one sampling interval for compatibility. The plan remains unreported. |

`X-Queued-Readings` → `queued_readings` counts earlier telemetry records still awaiting acknowledgement at measurement time. Accept canonical decimal integers 0–2147483647. Zero is an explicit report. Omission leaves the count unknown. This snapshot excludes JPEGs and can be old by the time personnel see it. Do not infer a queue, suspension, remaining charge or runtime from voltage, link status, degraded mode, delay or silence. An unannounced interruption ages according to the last known schedule.

### Evidence upload status

**Provisional · SW-01 workstation simulation.** After the telemetry ACK, a device can PUT a separate `evidence-status` part to the same record path with the same authentication and receipt checks. The [examples](../contracts/fixtures/evidence-status.json) show the three allowed JSON bodies. The legacy example omits the request entirely. Send only `v` (1) and `status` as UTF-8 `application/json` within 32 bytes. Account for this extra request separately. The 512-byte telemetry and 40,000-byte JPEG limits and their original digests stay unchanged.

| Device report or server receipt | Read status for that record |
|---|---|
| No report or JPEG | `UNKNOWN` · intent is unknown, including older v1 records |
| `NONE` | `UNAVAILABLE` · no photo planned |
| `PENDING` | `PENDING` · the device plans to upload a photo |
| `FAILED` | `FAILED` · the device explicitly reports it has stopped trying to send this photo |
| Accepted JPEG | `AVAILABLE` · supersedes pending or failed reports even after delayed delivery |
| Capture plus 720 hours | `EXPIRED` · the original receipt remains and the reference is withheld |

Only a usable alert or low-confidence frame can be pending or failed. Silence, a retryable interruption and browser download errors never establish failure. Store each report once by node, deployment, record and status. Exact retries are safe. A different body for the same status, or combining `NONE` with any other report or JPEG, returns 409. Reports may arrive out of order. A pending replay cannot undo a failure, and no report can undo a JPEG receipt or expiry. Device reporting, retry policy and LTE costs remain Open.

### ESP32-S3 USB bench replay

Items 08 and 11 use the [unchanged six example records](../contracts/fixtures/observations.json). The [bench firmware](../edge/firmware/main/demo_queue.cpp) computes levels from five synthetic echo slots, runs the same monitor and encodes the resulting decisions. It reuses the synthetic node SIM-01, deployment DEMO-A, fixed IDs and fixture timestamps only in a disposable test database. All battery, energy, image-class, communication and location inputs in this mode are fixtures. The bench camera preview is isolated.

The device retains compact bodies in internal flash. A trusted USB-UART relay forwards the oldest unchanged bytes to the existing loopback HTTPS endpoint and validates the full receipt before passing its five fields to the device. A missing or mismatched receipt leaves the record pending. The device confirms the identifiers, part and SHA-256 before advancing. Reset replay tests cover telemetry only. The USB channel has no device authentication, and the workstation owns the temporary HTTPS credential. Keep it separate from field provisioning and LTE evaluation.

The [watchdog trial](../edge/firmware/README.md#test-watchdog-recovery) withholds the receipt for Critical record `000004` after the server commits it. The device reports `reset=task_wdt` over USB and must offer the identical pending bytes again. The relay verifies the retry receipt before sending the acknowledgement. The separate volatile SAMPLE history starts fresh. Reset diagnostics stay on USB and do not change the v1 observation or trigger an alert transition.

**0.8.0-bench · USB journal** · The [settings and storage check](../edge/firmware/README.md#test-settings-camera-recovery-and-the-persistent-queue) uses a separate synthetic sequence. Each local row preserves its applied Warning percentage and revision, simulated elapsed seconds, camera result, current condition, held alert and schedule. A saved color-bar JPEG retains its original record and boot-relative frame time after the telemetry receipt. The local row and test receipt formats are confined to USB. The v1 body, device HTTPS settings and SIM-01 replay remain unchanged.

**0.9.0-bench · USB power trial** · A [read-only queue offset](../edge/firmware/README.md#usb-commands) exposes pending SIM-01 records by position so the relay can compare the entire outstanding batch before and after power removal. Only the existing matching receipt for the oldest record advances the cursor. The local pattern journal has its own identity and receipt path. No wire fields change.

**Uptime check.** `GET /v1/health` needs no credential. It returns 200 with `{"status":"ok"}` when the ingest database answers and 503 otherwise. It carries no node, account or version details.

## Backend read model and dashboard mapping

| Backend projection | Dashboard meaning |
|---|---|
| Registered node and active deployment, site, latest eligible observation, `measured_at` | Map location, latest class/confidence, level, fixed-window change, **current** condition and data age. Closed deployments appear in history. |
| `received_at` for each record, `last_contact_at`, expected interval | Distinguish delayed records, last successful transmission and missed contact. A fresh contact carrying old data leaves the measurement visibly old. Times display in Asia/Manila. |
| Contact status, reading freshness, reported faults and degraded flag | Indicators for online/stale/offline, age, power, camera/probe faults and last valid state with time. Never-seen devices show “Awaiting first reading.” |
| Open alert severity, start time, duration, reason and acknowledgements | Rank Critical, Warning, Maintenance Alert, longest open first within each severity. Keep a visible device-health entry for stale/offline units. Their rank relative to drainage alerts is open. |
| Linked evidence with capture time, availability and expiry | Show the [upload status](#evidence-upload-status) of the latest measurement separately from any earlier photo. The image may predate the current measurement. |
| Time-filtered observations and events | Historical charts and CSV retain node, deployment, timestamps, units, nulls and fault/quality labels. |

Every minute, compare time since successful contact with `expected_upload_min`. The **Provisional** stale and offline boundaries are inclusive at 2.5× and 6×. For 15-minute sampling, the [timelines](../contracts/fixtures/delivery.json) give 37.5 and 90 minutes for routine uploads or 75 and 180 minutes for two-cycle batches. A scheduler pass can follow up to a minute later. Reading freshness always uses 2.5× the sampling interval (`expected_interval_min`) since measurement.

Use the [upload plan](#upload-plans-and-queued-readings) and queue count of the latest trusted observation. Older or uncertain observations can restore contact while leaving those reports and the measured condition dated. With only uncertain timestamps, assume the last received sampling interval for contact and keep the reading unavailable. Before a deployment receives telemetry it is `NEVER_SEEN`. During a reported pause, show `SUSPENDED` separately from online and missed-contact counts, suppress `current_condition` and keep the original measurement time and held alert. A newer trusted observation replaces the plan. **Open** · Confirm field reporting, missed-upload thresholds and when personnel should review an extended pause.

A device with an uncertain clock can still report its fault and establish contact. Quarantine its time-dependent projections until measurement order is trustworthy. Do not use an uncertain timestamp to advance the 15-minute rule, close an alert or replace a newer observation. **Open:** define the recovery and reconciliation procedure.

Keep model, rule and calibration revisions traceable by deployment and effective time. A proposed revision key can be added to v1 if those versions change within a deployment. Verify the maximum byte budget after each schema change.

### Synthetic read API

The opt-in loopback `/v1/demo` routes read simulated nodes from PostgreSQL. JSON envelopes identify the source as `SIMULATED`. Field-user authorization, image downloads and officer actions belong to later milestones.

| GET route | Result |
|---|---|
| `/overview` | Active simulated deployments, counts, ordered priority keys and device-health keys. Each key contains both node ID and deployment. The latest trusted observation, its age, last valid state and time, last received flags, physical node contact and held alert are independent fields. |
| `/deployments` | Registry entries for the filters, including previously closed installations and installations awaiting a first observation. |
| `/deployments/:node/:dep` | Active simulated installation in one database snapshot. Returns `evaluated_at`, the deployment projection with measured-condition `state_since`, and up to 50 trusted samples and 50 alert changes, each oldest first. Evidence includes the originating frame's class and confidence when known. Uncertain-clock arrivals remain visible in last-received flags and History. Unknown, field and closed installations return 404. |
| `/history` | Observations with original wire fields, receipt and measurement instants, clock validity, alert transition and evidence metadata. Optional filters are `node`, `dep`, `from` (inclusive) and `until` (exclusive). Timestamps use whole seconds with an offset. Order is descending by measurement instant, node, deployment and record ID. Follow `next_cursor` with the same filters. The default page has 250 rows, maximum 1,000. |
| `/history.csv` | The same filters, order and transitions over the entire result in one database snapshot. Nulls become empty cells, quality codes use a vertical bar and dates retain explicit time zones. Text that spreadsheets could interpret as a formula receives a leading apostrophe. |

The projected `current_condition` is available for a fresh trusted reading with online contact. Stale readings retain their measured state and original time. A new uncertain-clock record can establish contact and report faults while awaiting a trusted measurement. `opened_at` marks the first held alert of the current episode and survives escalation until a device-confirmed closure. An evidence UUID and capture time identify a separate image. The reference expires at 720 hours from capture under the provisional 30-day rule. `evidence_status` describes the latest trusted record in Overview and Detail, or the individual record in History and demo CSV. `evidence` prefers the matching image, otherwise the most recent earlier capture with its own record ID and status. With no image, its status matches `evidence_status`. Viewer responses suppress upload status and image metadata. The [synthetic retention procedure](../backend/README.md#exercise-retention-in-a-synthetic-database) clears expired, unheld JPEG bytes. The original digest, record association and disposition survive. An identical retry returns its original durable receipt and cannot recreate the purged JPEG. Incident holds preserve private bytes while the normal reference still expires.

The [scheduler](../backend/health-scheduler.mjs) checks active simulated deployments at startup and every minute in both signed-in and public services. Detail returns the latest 50 `health_events`, newest check first, scoped to this installation through the evaluation time. Record the initial state and changes in contact, freshness, quality flags, last received flags, power mode, schedule or queue count. Preserve `checked_at`, `last_contact_at` and `measured_at` separately. Identical states leave no duplicate event. Events before migration 009 lack the extra context. The scheduler describes observed changes and cannot reconstruct interruptions between checks. Viewer responses omit the delivery reports and have no detail route.

**Provisional dashboard refresh for item 11.** The connected Overview, Maintenance and Node Detail screens request the latest projection 15 seconds after the previous request finishes, with a 10-second timeout. Hidden tabs pause polling and hide previous readings until a successful refresh on return. Reconnection also triggers a read when idle. Failed refreshes hide readings and offer a retry. A dashboard read failure alone establishes no device outage. These browser timings leave part of the [NFR-04](validation-plan.md#non-functional-requirements) budget for delivery and rendering. They do not change the monitoring cadence, contact thresholds or health scheduler.

### History filters and CSV

**SW-08 · Synthetic database** · From and Through are inclusive Philippine calendar dates. The dashboard sends the start of From and the midnight after Through, using UTC+08:00 or equivalent UTC instants. The API compares the original measurement instant with the inclusive lower and exclusive upper bounds. A late reading stays under its original deployment and measurement date. Its receipt time remains separate. An uncertain clock is flagged and cannot contribute an alert transition.

History requires whole-second timestamps with an explicit offset. Reject year zero, leap seconds, offsets of 16 hours or more, malformed cursors and empty or reversed time intervals with 400. A single calendar day spans two distinct midnight boundaries. A deployment filter alone matches that code across simulated nodes. Combine it with the node ID for a single installation.

The dashboard reads 50 rows at a time. Each cursor tracks the last measurement time, node, deployment and record ID. The demo CSV uses the same filters without a cursor or page limit. It reads 250-row chunks in a single repeatable-read transaction. Each dashboard page is a separate read. Repeat the search to include new arrivals when comparing with an export.

`ts` preserves the device offset. `measured_at` and `received_at` give normalized instants. Level uses cm and percent, and `rate_cm15` is the signed change in cm over 15 minutes. A blank numeric cell represents a missing value. Revision zero and a zero change remain numeric. `alert_changed` marks an opening, change or release based on trusted observations across the full deployment, including rows outside the selected range. `prior_alert` is populated only for a transition from an existing alert. Viewer History omits these two fields. Signed-in CSV stays denied pending agreement on roles and fields.

### Simulated evidence retention

**SW-07 · Provisional** · At capture plus 720 hours, Detail, Overview, History and demo CSV withhold the image reference. An authorized JPEG request returns 404 even if cleanup is delayed or an incident hold is active. The [retention worker](../backend/README.md#exercise-retention-in-a-synthetic-database) checks unheld simulated images at startup and once per minute. Clearing a JPEG and recording the purge commit together. A purged record remains expired even if a replay evaluates it at an earlier time. Its original capture time and receipt remain available.

Signed-in Detail calculates the remaining preview time from `expires_at` minus `evaluated_at`, starting at the browser's request time. At expiry it cancels outstanding image work and releases the local image URL without waiting for the next poll. A hidden tab or failed monitoring refresh also drops the preview. A fresh authorized read is required to reload it.

### Signed-in operator API

The signed-in simulation mounts `/v1/operator` on a separate service configuration from the public fixture API. `POST /session` accepts JSON username and password, sets a Secure, HttpOnly, SameSite=Strict host cookie, and returns username, role and absolute expiry. `GET /session` restores the session and `DELETE /session` revokes it. Sign-in and logout require the same Origin as the service. Session expiry uses wall time independently of the simulation clock. Protected reads require a valid enabled account. An absent or expired session returns 401, and a disallowed role returns 403.

| Role | Permitted GET routes below `/v1/operator` | Scope in the simulation |
|---|---|---|
| Officer | `/overview`, `/maintenance`, `/deployments`, `/deployments/:node/:dep`, `/history`, `/evidence/:ref` | Simulated installations and their available event images |
| Maintenance | `/maintenance`, `/deployments/:node/:dep`, `/evidence/:ref` | Inspection priority, active installation detail and available event images |
| Viewer | `/overview`, `/deployments`, `/history` | Active held Critical alerts and trusted Critical-alert observations, including historical installations. The [escalation exercise](#simulated-officer-escalation) narrows these to explicitly shared alerts. Counts, filter options and pagination follow the same scope. |
| Administrator | `/administration/deployments` | Simulated registry including closed installations, current settings, account IDs, roles, access, versions and last 50 administrative events |

The image route checks the simulation boundary, disposal state and capture-based deadline before sending JPEG bytes. The protected frontend build excludes the public fixture JPEG. Authenticated CSV requests return 403 for every role pending a decision on exports. The default Viewer scope uses held Critical as a provisional simulation proxy for Table 2.24's escalated Critical alert. Actual escalation authority and notification delivery require separate evidence.

Node Detail treats the protected JPEG download separately from the monitoring read. A new evidence reference replaces the old photo immediately, with its own record ID and capture time. **Provisional** browser timeout is 10 seconds. A failed or stalled download offers **Retry image** for the same reference. Each retry requires the current session. HTTP 401 returns the user to sign-in. HTTP 403 or 404 shows the image as unavailable without a retry control. The browser releases the local image URL on replacement or unmount. An image download failure does not signal a camera fault or change the alert.

An authenticated user of any role can `POST /v1/operator/password` with only `current_password` and `new_password`. Require the same origin and a different new password of at least 12 characters and at most 512 bytes. The session determines the account. Invalid fields return 400, an expired session returns 401 and an incorrect current password returns 403. The provisional limit is five password submissions per account per minute in one server process. Excess attempts return 429. A successful 204 clears the cookie, rotates the account session epoch, increments its revision and records a password event without credentials. All devices must sign in again. Forgotten-password recovery is disabled pending agreement on authority and identity verification.

#### Account edits and audit

In the signed-in simulation, an Administrator can create an account with an initial password. Edits to an existing account reject any password field. The submitted version must be an integer from 0 through 2,147,483,646 so the next revision fits the database column. See the [account request fields](#signed-in-actions-and-settings).

Two administrators editing the same revision receive one success and one 409 conflict. When editing each other, the service locks both accounts in username order and rechecks the writer's session. A writer whose session was revoked receives 401. Re-enabling an account never restores old sessions.

Each successful account write through the operator API records the actor, database time, subject and resulting version in the same transaction. The `account` event's `changes` contains only the resulting role and enabled flag. A `password` event has the same actor and subject and an empty `changes` object. [Migration 012](../backend/migrations/012_account_audit.sql) enforces these shapes. Initial accounts provisioned outside the API by the CLI or simulation launcher have no signed-in actor or administrative event.

### Simulated Critical notifications

**Provisional · SW-04 workstation profile.** The [simulation](../backend/critical-notifications.mjs) queues one notification per uninterrupted device-held Critical episode. Require an active simulated deployment, a newly inserted trusted observation, both `state` and `alert` equal to `CRITICAL`, and age at receipt from zero up to but excluding 2.5 sampling intervals. It must be the latest eligible observation by measurement time then ID. A first fresh confirmation after stale backlog can qualify. Replays, future or uncertain timestamps, older arrivals, a lower or unknown condition with a held Critical, and field installations cannot create notifications. Migration does not send historical alerts.

Save the intent atomically with the observation. Its key is the original node, deployment and triggering record ID, even when backfill changes the historical transition list. A later trusted latest record with `alert` below Critical or null ends the episode. An earlier release arriving out of order cannot split it. Device ACKs cover committed telemetry only. Evidence, officer acknowledgements, escalation and dispatch have independent workflows.

The signed-in service checks up to 20 due records on startup and every second. Each row is locked during the local transaction. Pending attempts stop if the installation becomes inactive, the alert ends or the triggering measurement becomes stale. A simulated provider stores at most one inbox row per key. These checks exercise local database behavior only.

| Result | Stored status and next step |
|---|---|
| Accepted locally | `DELIVERED`. Keep the first inbox time across retries. |
| Unavailable or confirmation lost | `RETRY` after 5 then 15 seconds. A retry can confirm the previous inbox entry without sending again. |
| Rejection or three attempts without acceptance | `FAILED`. No automatic retries remain. |
| Final reply lost | `UNCONFIRMED`. Hide delivery time until confirmed. |
| Inactive installation, ended Critical or stale reading before delivery | `CANCELLED` with the reason. |

Officer deployment detail includes `notifications`, up to 20 newest first, with the triggering ID, measurement and queue times, status, retry deadline, cancellation reason, delivery time and ordered attempts. Each attempt records its number, time, outcome and failure reason. `latency_ms` measures telemetry receipt to first simulated delivery. Confirmation may arrive later. Measure calculation-to-screen latency separately for NFR-04. Public demo reads and other roles omit the notification log.

**Open** · The team must select recipients and a channel before an authorized test of real delivery. There is no external provider, message destination or automatic dispatch in this release.

### Signed-in actions and settings

The Administrator map proposes six-decimal coordinates for a new installation. Manual entry remains available. Only explicit submission calls the existing deployment endpoint. All selected locations are simulated.

These JSON POST routes are relative to `/v1/operator`. They require a same-origin request and an enabled account in the indicated role. The server derives the actor from the session. Each change and its audit record commit together. Audit timestamps use database wall time. Deployment and threshold effective times follow the simulation clock. Invalid input returns 400, unavailable installations return 404 and conflicting versions or duplicate changes return 409. Refresh and review conflicts before submitting again.

| Role | POST route | Body and result |
|---|---|---|
| Officer | `/deployments/:node/:dep/actions` | Send a UUID `request_id`, latest held-alert change ID `transition_id`, latest trusted observation ID `record_id`, Boolean `acknowledged` and string `note` up to 300 characters. Require an open alert and either an acknowledgement or a nonblank note. Returns the stored action with severity, actor, deployment and time. |
| Administrator | `/administration/accounts` | Send `username`, `role`, `enabled` and `version`. Creation uses version 0, enabled access and an initial `password`. Editing another account requires its current version. Role or access changes invalidate prior sessions. |
| Administrator | `/administration/deployments` | Send `node_id`, new `dep`, `site`, `lat`, `lon`, `roi_reference`, `datum_reference`, `mount_cm`, `reference_cm` and `previous_dep`. A null previous deployment registers a simulated node and returns its token once. The persistent workstation derives this token from the cluster key and node ID so the local producer can reconnect. Other modes issue a random token. An existing active ID closes that deployment and opens the new one atomically. Prior observations stay under their original identity. |
| Administrator | `/administration/deployments/:node/:dep/thresholds` | Send current `version`, `warning_pct`, `critical_pct`, `warning_rise_cm` and `critical_rise_cm`. Require 0 < Warning level < Critical level ≤ 100 and 0 < Warning rise ≤ Critical rise over 15 minutes. Save a new revision on the active deployment. |

An identical Officer retry returns its saved action while the deployment remains active. Each transition permits one acknowledgement and additional notes. A change in held severity requires a fresh acknowledgement. Actions are visible to Officers in detail and beside the reviewed observation in History. They leave device-reported severity, episode duration, priority and closure unchanged. Administrative events include the subject, resulting version, applicable deployment and changed configuration. Credentials are excluded.

### Simulated Officer escalation

**Provisional · SW-05** · Only the [two-account exercise](../backend/README.md#rehearse-officer-escalation) and its synthetic tests enable this workflow. A device severity increase, a simulated notification and an Officer acknowledgement each leave Viewer access unchanged in this exercise. No action sends a message or modifies telemetry, recovery timing or dispatch.

Officer detail adds `escalation_simulation: true` and `shared_with_viewer`. A signed-in Officer may submit a separate action to the same deployment actions route with `escalated: true`, `acknowledged: false`, a nonblank private reason in `note`, a new request UUID and both current IDs. Omitting `escalated` defaults to false. The service checks the latest trusted observation and transition under the active installation lock. Require an acknowledged Critical transition, a current Critical condition and held Critical. A prior Warning acknowledgement is insufficient. A newer observation requires reviewing the new record before committing. A new Critical transition requires its own acknowledgement.

The audit retains the session actor, wall time, node, deployment, transition, reviewed observation, severity and reason. Follow-up notes use separate actions. A changed request under the same UUID, a competing escalation, stale data or a changed target returns 409. An identical retry returns the saved action while the installation is active. Escalation requests outside this exercise or by other roles return 403.

Viewer overview and history identify `viewer_scope` as `HELD` by default or `ESCALATED` for the exercise. The [scoped view](../backend/migrations/011_simulated_escalation.sql) starts at the reviewed record and includes subsequent trusted readings while the device holds Critical, even when the measured condition changes. A release ends sharing in measurement order. Backfill before the reviewed record stays private. A late release can shorten the visible history. Closed deployments remain in authorized history only. Apply scope before overview counts, deployment filters and pagination. Viewer requests for detail, maintenance, images and CSV remain forbidden. Viewer history omits officer actions, previous severity and transition flags.

**Open** · Confirm escalation authority, whether acknowledgement is required, which observations may be shared and which changes require a fresh review before enabling an operational workflow.

### Device settings and applied revisions

On the HTTPS ingest service, `GET /v1/nodes/:node/deployments/:dep/settings` requires that node's Bearer token and an active simulated deployment. The response includes the installation reference height, configuration ID, threshold version, effective time and four limits. Version 0 starts with **Provisional** 50% and 80% levels and 1 and 2 cm rises. Officer and Maintenance detail also include the current settings for chart guides. These are configured limits. The optional `at` query uses a whole-second v1 timestamp to fetch the highest revision effective by the scheduled observation time, capped at server time. The installation must still be active. Unknown deployments and times before installation return 404.

**SW-02 · Provisional workstation profile.** Before each new sample the [producer](../backend/simulation-feed.mjs) checks the installation, configuration ID, reference height, effective time, revision order and numeric limits. Invalid, older or conflicting responses leave the cursor in place. The [portable rule engine](../backend/simulation-monitor.mjs) retains same-deployment history and held alerts across threshold changes and restarts the candidate recovery timer. A relocation starts new history. The scripted 30 cm input represents a level already measured from the datum. Compute percent against the registered reference and round the reported percentage to six decimal places. Use unrounded values for decisions.

A simulated device may send `X-Settings-Version` with its telemetry PUT. Use a canonical nonnegative decimal integer up to 2147483647. The version must be effective for this deployment at the trusted measurement time. Reject an invalid version, uncertain clock or a header on another part with HTTP 400. Include the same numeric `applied_version` in the successful receipt and verify it along with the original five acknowledgement fields. The v1 JSON body and its digest remain unchanged. A retry must preserve the reported version, including its absence. Save the original message before sending and finish any pending delivery under the original deployment even after a move.

Administration and signed-in Node Detail pair configured `version` with `applied_version` from the latest trusted observation. History and demo CSV carry the reported revision per record. Viewer responses omit it. A missing report remains unknown, including on legacy observations. It cannot establish version 0 or confirm an edit. The [USB trial](../context/progress-tracker.md#usb-journal-and-recovery) covers local Warning revisions. Authenticated field synchronization, adoption of the complete settings response and calibration remain **Open**.
