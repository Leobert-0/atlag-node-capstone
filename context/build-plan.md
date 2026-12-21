# Build Plan

This is the planned order for one repository. Item numbers also appear in the [progress tracker](progress-tracker.md). For each item, use its requirement IDs to select the procedure and evidence in the [validation plan](../docs/validation-plan.md).

For software work, follow the [software roadmap](software-roadmap.md) and resume from the [software handoff](progress-tracker.md#software-handoff). Each SW milestone maps to the original build items below.

For ESP32-S3 work, follow the [ESP32 roadmap](esp32-roadmap.md) and resume from the [ESP32 handoff](progress-tracker.md#esp32-handoff). ESP-01 through ESP-30 break down edge, integration and evaluation work across phases 2, 3 and 5.

---

## Core Principle

Start the dashboard with the paper's wireframes and labeled synthetic observations. In parallel, collect the local evidence that determines whether the classifier, sensor and energy budget work. Integrate the two paths through one versioned telemetry contract. Implement website authentication before opening field data, event images or real operator actions to users.

## Phase Overview

| Phase | Items | Outcome |
|---|---|---|
| 0 · Foundation | 01–02 | Repo boundaries and cross-layer fixtures agreed |
| 1 · Dashboard with fixtures | 03–04 | Four planned layouts and role-specific navigation reviewed |
| 2 · Edge prototype | 05–08 | Calibrated measurements, versioned INT8 model, fusion and durable queue on hardware |
| 3 · Backend and integration | 09–11 | Authenticated device ingest, history, priority and device status tested end to end |
| 4 · Future website authentication | 12–13 | Role-protected field views, audited acknowledgements and administration |
| 5 · Evaluation | 14–15 | Field, usability, resource and scalability evidence linked to the paper |

## Phase 0 · Foundation

**01 — Establish boundaries.** Scaffold the four implementation directories when implementation starts. Record real build commands and versions. Identify site/ROI, power, connectivity and dataset dependencies.

**02 — Freeze an initial fixture contract.** Agree identity, deployment, timestamp, class codes, units, validity, condition, held alert and next interval. Create golden examples for Normal, high water without imagery, degraded power, backlog and offline reporting. Check the maximum serialized size. Covers FR-05/06/08/10/13/14 and NFR-09.

## Phase 1 · Dashboard with Fixtures

**03 — Build the shared shell and visual vocabulary.** Implement tokens, badges, timestamps, navigation and the Fig. 2.20 sign-in layout as a non-authenticating preview. Review palette contrast and role-specific entry states. Covers FR-13/16, NFR-11.

**04 — Assemble operational screens.** Build Overview, Node Detail and Maintenance from Figs. 2.21–2.23. Add fixture-backed history/CSV preview, event evidence, stale/degraded states and accessible map/list equivalents. Covers FR-13–15/17. Record components only when built.

## Phase 2 · Edge Prototype

**05 — Instrument and calibrate.** Establish authorized site geometry and camera ROI, check blind zone, calibrate ultrasonic readings against physical measurements, log sleep and active energy. Covers FR-01/02/04/11 and NFR-03/08/10/14.

**06 — Train and release the model.** Collect and label original images, group splits by session/site, compare candidates, quantize and profile the release on the actual ESP32-S3. Covers FR-03, NFR-01/02/13. Dataset work may start as soon as site access and collection terms are established.

**07 — Implement rules and scheduler.** Replay fixed-window, persistence, hysteresis, validity and battery traces. Connect the exported model and sensor paths. Verify the node computes each state without a network. Covers FR-05–07 and NFR-05/06.

**08 — Implement LTE and persistent buffering.** Enqueue records and eligible JPEGs, record energy, cap retries, recover after resets and delete only acknowledged parts. Covers FR-08–11, NFR-07–09.

## Phase 3 · Backend and Integration

**09 — Store and acknowledge.** Build the deployment registry, migrations, per-node credential validation, immutable record identity and private evidence storage. Test duplicate, interrupted and late submissions. Covers FR-10/12, NFR-07/12/13/15.

**10 — Project alert history and health.** Maintain open alerts, durations and priority, calculate contact and freshness, serve filterable history/CSV and private evidence references. Test prior deployments and same-severity ties. Covers FR-13–15/17.

**11 — Join the paths.** Use synthetic records for the dashboard and a controlled bench deployment for the ingest path. Compare one record at the node, in PostgreSQL and on the screen. Exercise image lag and dropped connection. Covers FR-08–15, NFR-04/07/09.

## Phase 4 · Future Website Authentication

**12 — Establish user sessions.** Implement username/password sign-in, password hashing, expiry/logout and API-enforced Officer, Maintenance, Viewer and Administrator access. Replace the sign-in preview. Protect history, CSV, image retrieval and direct URLs. Confirm the permission matrix before enabling real operator access. Covers FR-16 and NFR-12/13.

**13 — Enable role-specific operations.** Enable officer acknowledgements and notes and administrator node, account and threshold configuration. Record actor, timestamp, record version and deployment. Confirm protected actions independently of whether a control is visible. Covers FR-15–17, NFR-12/14.

## Phase 5 · Evaluation

**14 — Evaluate one physical node.** Run controlled and authorized sequential field trials, document calibration, severe recall, delivery, energy, availability, durability, privacy, usability and costs. Review thresholds with the barangay. Covers NFR-01–14/16.

**15 — Verify scale and reconcile the paper.** Test at least ten simulated nodes, reconcile all 33 requirements, compare actuals to Chapter 3 trade-offs and log unresolved limits. Covers NFR-15 and overall acceptance.

## Phase Checkpoints

| After | Demonstration or evidence |
|---|---|
| 0 | Shared fixtures pass schema, byte-budget and expected-rule review. |
| 1 | A reviewer finds the priority site on phone and desktop and distinguishes old evidence and loss of contact. |
| 2 | One device completes a measured cycle offline and retains a record across restart. |
| 3 | A replay after a lost acknowledgement produces one stored observation and one alert transition. |
| 4 | Each role is exercised using a real session. Denied reads/writes and audited officer actions behave as specified. |
| 5 | The requirements matrix links results to measured evidence, with blocked or unmet targets visible. |
