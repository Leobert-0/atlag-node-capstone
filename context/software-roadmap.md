# Software roadmap

Barangay Atlag drainage monitoring · Design 3 · **Baseline 1.0 · 2026-12-19**

**Resume work from the [software handoff](progress-tracker.md#software-handoff).** The [SW-09 workstation checks](progress-tracker.md#usability-and-accessibility--2026-12-23) cover synthetic dashboard views. The [original figures](../docs/accessibility-review.md#original-figure-comparison--2026-12-31) have been compared with the recorded review. First-time trials and live visual confirmation remain Open. [SW-12](progress-tracker.md#automated-checks-and-ci--2026-12-25) has local and hosted results. [SW-13](progress-tracker.md#performance-and-reliability--2026-12-25) has workstation results. [SW-10](progress-tracker.md#dataset-reports-and-releases--2026-12-25) has synthetic results. [SW-11](progress-tracker.md#model-comparison-and-release--2026-12-25) tools have synthetic results. [SW-14](progress-tracker.md#deployment-rehearsal--2026-12-25) has a synthetic staging rehearsal. [SW-15](progress-tracker.md#validation-and-documentation--2026-12-25) has the testing report and manuals. The remaining work needs [approvals, people or equipment](../docs/testing-report.md#what-is-needed-to-finish).

This file preserves the agreed software sequence, scope and completion checks. The [build plan](build-plan.md) covers the whole prototype. Its item 11, for example, covers integration, while **SW-11** below covers model evaluation. The [progress tracker](progress-tracker.md) holds results, limitations and the next action. The [validation plan](../docs/validation-plan.md) defines study acceptance. Engineering improvements below support the study without adding paper requirements.

## Work order

Follow the main sequence from SW-01 through SW-09, then SW-12 through SW-15. SW-10 and SW-11 form the parallel AI work, in that order. Use synthetic data for software work until the relevant approvals and inputs exist.

Unchecked tasks are **planned** unless the handoff marks them **in progress** or **blocked**. Checked tasks have evidence for the stated scope. A milestone can have verified software checks while the corresponding field requirement remains Open.

| Milestone | Phase | Priority | What can proceed now | What remains Open |
|---|---|---|---|---|
| [SW-01 Evidence upload status](#sw-01-evidence-upload-status) | 1 · Monitoring | High | Contract examples and simulated uploads | Device reporting and field delivery |
| [SW-02 Dynamic configuration and simulation](#sw-02-dynamic-configuration-and-simulation) | 1 | High | Simulated settings and relocation | Board adoption and calibration |
| [SW-03 Device health and connectivity](#sw-03-device-health-and-connectivity) | 1 | High | Contact, batching and recovery traces | Upload policy and field behavior |
| [SW-04 Critical notifications](#sw-04-critical-notifications) | 2 · Alerts | High | Simulated delivery and retries | Recipients and channel |
| [SW-05 Escalation and officer workflow](#sw-05-escalation-and-officer-workflow) | 2 | High | Role and event simulations | Escalation authority and Viewer scope |
| [SW-06 Accounts and access](#sw-06-accounts-and-access) | 3 · Administration | Medium | Synthetic account, audit and session checks verified | Field access policy and recovery |
| [SW-07 Privacy and retention](#sw-07-privacy-and-retention) | 3 | Medium | Synthetic expiry, holds and restore verified | Incident, backup and collection terms |
| [SW-08 History and CSV](#sw-08-history-and-csv) | 4 · Reporting | Medium | Synthetic History and CSV comparison verified | Signed-in export grants and fields |
| [SW-09 Usability and accessibility](#sw-09-usability-and-accessibility) | 4 | Medium | Synthetic checks and original figure review recorded | First-time participants and live visual comparison |
| [SW-10 Dataset management](#sw-10-dataset-management) | 5 · AI | Parallel | Synthetic imports, labels and splits | Site permission and approved originals |
| [SW-11 Model evaluation and release](#sw-11-model-evaluation-and-release) | 5 | Parallel | Candidate comparison and release tooling | Study dataset and board profiling |
| [SW-12 Automated checks and CI](#sw-12-automated-checks-and-ci) | 6 · Delivery | Medium | One command and first hosted run verified | Hosted training run |
| [SW-13 Performance and reliability](#sw-13-performance-and-reliability) | 6 | Medium | Synthetic load, outages and restore verified | Physical LTE and availability evidence |
| [SW-14 Production deployment preparation](#sw-14-production-deployment-preparation) | 6 | Finalization | Synthetic staging, restore and rollback rehearsed | Hosting, budget and field approval |
| [SW-15 Validation and documentation](#sw-15-validation-and-documentation) | 6 | Finalization | Report, manuals and demonstration written | Outstanding acceptance evidence |

## How to preserve progress

1. Read the [software handoff](progress-tracker.md#software-handoff), the linked milestone and its build items. Inspect the current branch and existing work before editing. Start at the first unfinished task that can proceed.
2. Check a box only when the tracker links to a result or artifact. A checked synthetic task establishes that scope only. Use **Provisional** for candidate values, **Open** for unresolved decisions and **Verified** for recorded outcomes.
3. In the same change, update the checklist and handoff. Record the SW ID, build items, requirement IDs, date, branch, artifact or commit, command, input, result and remaining limits in the tracker. Link affected contracts, tests and UI registry entries. Keep private data out of shared evidence.
4. If a dependency blocks a task, leave it unchecked. Record what would unblock it and continue independent software work. Keep a return point for the blocked task.
5. Keep the milestone IDs, order and intended outcomes stable. Record an agreed change of scope, priority or sequence in the [plan history](#plan-history) with its reason and affected IDs. Routine progress updates do not change the baseline. If the paper or an owning specification conflicts with the plan, record the discrepancy and proposed resolution in the tracker.

The planned first five branches are `feature/evidence-upload-status`, `feature/dynamic-device-configuration`, `feature/device-health-and-connectivity`, `feature/critical-alert-notifications` and `feature/alert-escalation-workflow`, respectively. Record the branch actually used for each milestone. When saving a milestone, describe the change, reason, checks and limitations in the commit.

## Phase 1 — Monitoring

### SW-01 Evidence upload status

Build items 02, 08–11 · FR-09, FR-10, FR-13, NFR-09, NFR-13

The [workstation profile](../docs/telemetry-contract.md#evidence-upload-status) adds an optional status report after telemetry. Existing v1 records without a photo or report retain unknown intent. See the [workstation results](progress-tracker.md#evidence-upload-status--2026-12-19).

- [x] Verify independent delivery, original capture time, duplicate upload handling and authorized download retry on the workstation. See [8a89c5a](https://github.com/Leobert-0/atlag-node-capstone/commit/8a89c5a).
- [x] [Compare the shutter time](progress-tracker.md#health-and-evidence-timing--2027-01-01) with a different measurement time after simulated late delivery.
- [x] Extend the [shared fixtures](../contracts/fixtures/) and contract to distinguish an expected photo, no planned photo and an older record with unknown intent. Define which event establishes failure and how a later successful upload changes it.
- [x] Carry the status through the simulated producer, validation, storage, read API and dashboard. Support pending, available, failed, unavailable and expired evidence. Keep a failed browser download separate from an upload failure.
- [x] Test interrupted delivery, restart, duplicate receipts, late success and expiry. Recheck the 512-byte telemetry limit and the provisional 40,000-byte JPEG bound.

**Verify** that the alert appears before its JPEG, the matching photo appears on refresh without a reload, and earlier evidence keeps its original record and time. An absent legacy reference alone cannot establish pending or failed delivery.

### SW-02 Dynamic configuration and simulation

Build items 07, 11, 13 · FR-05–08, FR-16, FR-17, NFR-14

- [x] Verify [versioned settings and host rule replay](../backend/checks/operator-access.mjs) for a 30 cm level against a 50 cm reference.
- [x] Let simulated devices retrieve [settings](../docs/telemetry-contract.md#signed-in-actions-and-settings), validate revisions and report the applied revision separately from the configured revision. Keep the portable device rule engine responsible for decisions.
- [x] Continue the [workstation simulation](../backend/README.md#continuous-workstation-simulation) after a settings change. Support newly registered simulated nodes and relocation with fresh history and the new site's calibration.
- [x] Preserve earlier observations, configuration history and pending record identities. Test invalid or older revisions and restart.

**Verify** that the second steady reading changes from Warning to Normal when the Warning threshold changes from 50% to 65%. A relocated node cannot reuse the previous deployment's water baseline.

### SW-03 Device health and connectivity

Build items 07, 08, 10, 11 · FR-13, FR-14, NFR-05–07

- [x] Specify [expected upload timing](../docs/telemetry-contract.md#upload-plans-and-queued-readings) separately from sampling cadence. Replay normal, batched and suspended transmissions without inventing a battery estimate.
- [x] Show camera and probe faults, queued readings, reconnection and recovery using only reported facts. Retain [contact and health history](../dashboard/src/Detail.jsx).
- [x] Verify [scheduler operation in the signed-in service](progress-tracker.md#device-health-and-connectivity--2026-12-20), including empty, never-seen, stale, offline and uncertain-clock cases.
- [x] [Check the corresponding phone and desktop displays](progress-tracker.md#health-and-evidence-timing--2027-01-01) for backlog, batching, suspension and recovery.

**Verify** with [delivery timelines](../contracts/fixtures/delivery.json) that backlog restores contact while the old measurement stays dated. Confirm field power policy and missed-upload thresholds separately.

## Phase 2 — Alert management

### SW-04 Critical notifications

Build items 10, 11, 13 · FR-15, FR-16, NFR-04, NFR-12 · [Notification decision](../docs/validation-plan.md#ui-fidelity-and-decision-gates)

- [x] Define [eligible Critical events](../docs/telemetry-contract.md#simulated-critical-notifications) and record notification attempts, times, delivery outcomes and failure reasons.
- [x] Use a [simulated provider](../backend/checks/critical-notifications.test.mjs) to test retries, duplicate telemetry, restart and late historical records. Keep notification delivery separate from the device receipt and officer acknowledgement. See [workstation results](progress-tracker.md#critical-notifications--2026-12-20).
- [ ] Once the team confirms authorized recipients and channel, integrate the selected provider and document an authorized delivery test.

**Verify** one intended notification per eligible event across retries. Report notification latency separately from calculation-to-dashboard timing. Keep real delivery disabled until recipients and channel are agreed.

### SW-05 Escalation and officer workflow

Build items 10, 12, 13 · FR-15, FR-16, NFR-04, NFR-12

- [x] Verify audited acknowledgements, separate notes and concurrent retries with [synthetic accounts](../backend/checks/operator-access.mjs).
- [x] Rehearse [simulated Officer escalation](../docs/telemetry-contract.md#simulated-officer-escalation) with a private reason and follow-up notes. Verify the actor, time, deployment, reviewed observation, concurrency and Viewer access in the [workstation checks](progress-tracker.md#officer-escalation--2026-12-20).
- [ ] Confirm who may escalate, what the Viewer may see and when a fresh review is required. The default simulation uses held Critical as a proxy. The separate exercise requires explicit sharing.
- [ ] Apply the confirmed rules to the escalation audit, response history, lists, detail, history and direct requests. Repeat the role checks against the agreed policy.

**Verify** that competing updates preserve one audit trail. Acknowledgement, notification and formal escalation leave the measured condition, held alert and recovery timer intact. Personnel retain dispatch authority.

## Phase 3 — Administration and privacy

### SW-06 Accounts and access

Build items 12, 13 · FR-16, NFR-12, NFR-13

- [x] Verify sign-in, expiry, role restrictions, account revocation and [signed-in password changes](../backend/checks/live-workstation.test.mjs) in simulation.
- [x] Review [account audit coverage](../docs/telemetry-contract.md#account-edits-and-audit) and test revoked sessions, unauthorized direct requests, competing edits and rollback with [synthetic accounts](../backend/checks/accounts.mjs). See [workstation results](progress-tracker.md#accounts-and-access--2026-12-23).
- [ ] Agree field roles, overlapping grants, provisioning, session duration, recovery authority and identity verification.
- [ ] Implement and test forgotten-password recovery separately from a signed-in password change. Keep it disabled pending agreement.

**Verify** that a recovered account can sign in, stale credentials and invalidated sessions fail, and audit records contain no passwords or tokens.

### SW-07 Privacy and retention

Build items 06, 09, 12, 13 · NFR-12, NFR-13

- [x] Exercise [simulated image expiry, holds, release and purge](../backend/README.md#exercise-retention-in-a-synthetic-database).
- [ ] Agree incident authority, private review, backup expiry and [training-copy retention](../docs/photo-labeling.md#private-storage-and-retention). Keep dataset and monitoring storage separate.
- [x] Schedule simulated expiry and record deletion outcomes. Verify preview expiry, incident holds, synthetic exports and [backup restoration](../backend/checks/retention.test.mjs). See [workstation results and limits](progress-tracker.md#privacy-and-retention--2026-12-23).

**Verify** that normal access expires at the agreed boundary, a hold preserves only authorized review material, and replay or restore cannot silently republish expired evidence. Keep the initial 30-day rule provisional.

## Phase 4 — History and usability

### SW-08 History and CSV

Build items 04, 10, 12, 13 · FR-16, FR-17, NFR-12

- [x] Verify [fixture CSV and paged History](../dashboard/checks/database-history.js) with historical deployments and filters.
- [ ] Confirm export roles and permitted fields. Keep authenticated export denied until approved. Enforce scope in the API and reflect it in the UI.
- [x] Review filters, alert transitions, data-quality fields and time zones. Compare a [large synthetic export](../backend/checks/history-export.mjs) with the same permitted demo History query across page boundaries. See [workstation evidence](progress-tracker.md#history-and-csv--2026-12-23).

**Verify** matching order, counts, deployment IDs, timestamps, units and nulls. Include rejected access, relocation and late records in the checks.

### SW-09 Usability and accessibility

Build items 03, 04, 14 · FR-13–17, NFR-11

- [x] Review the documented requirements for Figures 2.19–2.23 against the [UI rules](ui-rules.md), [tokens](ui-tokens.md) and [built components](ui-registry.md). [Check phone navigation, text zoom, keyboard focus and chart and map alternatives](../backend/checks/dashboard-accessibility.test.mjs).
- [x] Compare the [recorded screen review with the original Chapter 2 plates](../docs/accessibility-review.md#original-figure-comparison--2026-12-31). A fresh live visual comparison remains Open.
- [x] Measure [rendered layout and narrow heading reflow](progress-tracker.md#chapter-layout-checks--2026-12-31) on synthetic desktop and phone screens.
- [x] Exercise the [Officer review shortcut](progress-tracker.md#maintenance-alert-review--2026-12-31) with keyboard navigation, synthetic roles and saved notes.
- [x] [Record contrast](../docs/accessibility-review.md#computed-text-contrast) across actual text and background pairs against 4.5:1. Review loading, empty, error, stale and missing-evidence states.
- [ ] Run the [first-use task](../contracts/evaluation/README.md#time-the-first-use-task) with first-time participants. Keep rehearsal results separate.

**Verify** the highest-priority site and condition can be identified within the paper's 30-second target. Retain incorrect, assisted and incomplete attempts in the report.

## Phase 5 — Parallel AI work

### SW-10 Dataset management

Build item 06 · FR-03, NFR-01, NFR-13

- [x] Exercise [independent review, adjudication and export](../backend/checks/dataset.test.mjs) with synthetic originals.
- [x] Improve [completeness, class distribution, reviewer agreement and duplicate reports](../docs/photo-labeling.md#read-the-dataset-report). Review near-duplicates and document [borderline examples and image-quality rejection](../docs/collection/README.md#calibrate-the-reviewers).
- [x] Version the dataset, crop definitions and split manifest. Keep related originals and derived images together. Verify that practice photos stay outside study exports. See the [synthetic results](progress-tracker.md#dataset-reports-and-releases--2026-12-25).
- [x] [Check crop definitions through model input](progress-tracker.md#released-camera-crops--2026-12-31) against oriented image sizes from the labeling workspace.
- [x] [Check a private quality rejection log](progress-tracker.md#quality-rejection-log--2026-12-31) against the final labels in a synthetic export.

**Verify** reproducible splits and no session or site leakage under the selected grouping. Use [authorized Atlag originals](../docs/collection/README.md) for study results only after collection and retention terms are settled.

### SW-11 Model evaluation and release

Build items 06, 07 · FR-03, NFR-01, NFR-02, NFR-13 · Depends on the SW-10 split for study evaluation.

- [x] Run [training and INT8 export](../edge/ml/README.md#train-and-export) on synthetic patches for CNN, MobileNetV1 and MobileNetV2.
- [x] Compare [synthetic MobileNetV2 runs and inspect external camera responses](progress-tracker.md#synthetic-mobilenetv2-practice--2026-12-31). The obscured view passed the provisional exposure check. Visibility testing remains Open.
- [x] [Investigate the obscured view](progress-tracker.md#visibility-diagnostics--2026-12-31) and count unassessable validation examples before choosing a quality gate.
- [x] Compare [CNN, MobileNetV1 and MobileNetV2 on the same generated validation views](progress-tracker.md#practice-model-comparison--2026-12-31). Study selection remains Open.
- [x] Automate [candidate comparison on validation data](../edge/ml/README.md#compare-candidates). Compare float and INT8 accuracy, confusion matrices, per-class support, macro-F1, severe recall and rejected inputs.
- [ ] Freeze the selected model, preprocessing and quality gate. Package hashes, class order, tensor details, environment and parity vectors for firmware. The [packaging tool](../edge/ml/README.md#package-a-release) has [synthetic results](progress-tracker.md#model-comparison-and-release--2026-12-25). The study model and quality gate remain Open.
- [ ] Evaluate the frozen release once on authorized held-out data. Record board parity, memory and latency separately.

**Verify** release reproducibility and denominators, including rejected severe images. Compare study results with the [AI specification](../docs/edge-ai-spec.md#evaluation-and-release-decision) and validation targets of 85% accuracy and 90% severe recall.

## Phase 6 — Reliability and delivery

### SW-12 Automated checks and CI

Build items 01, 02, 11, 15 · Engineering support for the [validation suite](../docs/validation-plan.md#test-setup-and-evidence).

- [x] Provide [one documented software verification command](../README.md#verify-the-software) while keeping each project's commands independently runnable.
- [x] Configure [GitHub Actions](../.github/workflows/software-checks.yml) for contract checks, frontend builds, backend and database integration, simulator tests and ML utilities. Document runtime versions, browser dependencies and optional training checks. See the [local and hosted results](progress-tracker.md#automated-checks-and-ci--2026-12-25).
- [x] Keep board and field checks separately selectable. Report skipped checks explicitly and exclude credentials and private data.

**Verify** a clean checkout runs the software suite and a failing check produces a visible failure. Record local and hosted runs separately.

### SW-13 Performance and reliability

Build items 08–11, 15 · NFR-04, NFR-05, NFR-07, NFR-15

- [x] Verify [ten simulated identities, backfill and relocation](../backend/checks/ingest.test.mjs) and [three concurrent role sessions with delayed delivery](../backend/checks/alert-display.test.mjs).
- [x] Run [sustained multi-node traffic](../backend/README.md#exercise-sustained-load-and-recovery) with concurrent sessions, long outages, large backlogs and a relocation. Record test duration, workload and API and database timings.
- [x] Exercise database restart and backup restoration. Check chronological recovery, durable acknowledgements, image retention, duplicate effects and live counts. See the [workstation results and limits](progress-tracker.md#performance-and-reliability--2026-12-25).

**Verify** every expected identity and transition against the input trace. Separate connected timing from outage recovery. Keep physical LTE reliability and operational availability Open until measured.

### SW-14 Production deployment preparation

Build items 09–13, 15 · FR-12, FR-16, NFR-12, NFR-13, NFR-16

- [ ] Confirm hosting, domain, map provider, storage and recurring costs. Document environment configuration and secret handling. The [configuration and secrets guide](../docs/deployment.md#configuration-and-secrets) is ready. The [team choices](../docs/deployment.md#choices-the-team-still-needs-to-make) remain Open.
- [ ] Prepare isolated staging with HTTPS, PostgreSQL, private evidence storage, migrations, backups, monitoring and logs. Separate simulation and authorized field data at the service and database boundaries. The [workstation rehearsal](../docs/deployment.md#rehearse) covers these parts without a hosted server.
- [ ] Rehearse installation, upgrade, restore and rollback. [Rehearsed with synthetic data](progress-tracker.md#deployment-rehearsal--2026-12-25). Apply the access and retention decisions from SW-06 through SW-08 before real-data operation.

**Verify** a fresh deployment and rollback using synthetic inputs. Demonstrate that simulation credentials cannot access field records and that logs contain no private imagery or credentials.

### SW-15 Validation and documentation

Build items 14, 15 · All 17 functional and 16 non-functional requirements.

- [x] Reconcile the [33-row coverage matrix](progress-tracker.md#requirement-coverage) against current artifacts. Separate workstation, bench, participant and field results. [Record](progress-tracker.md#validation-and-documentation--2026-12-25).
- [x] Prepare the [testing report](../docs/testing-report.md), [user manual](../docs/user-manual.md), [administrator manual](../docs/administrator-manual.md) and [capstone demonstration sequence](../docs/demonstration.md). Include setup, role workflows, failure recovery and limitations.
- [x] Revisit the [Chapter 3 comparison](../docs/chapter-3-comparison.md) with [available measurements](../docs/testing-report.md#chapter-3-estimates-and-current-measurements). List missing approvals, hardware and field trials alongside their acceptance procedures.

**Verify** each requirement links to a reproducible result or identifies the specific missing evidence. Preserve unmet targets and unresolved decisions in the final report.

## Plan history

| Date | Version | Decision and reason |
|---|---|---|
| 2026-12-19 | 1.0 | Recorded the six phases and SW-01–SW-15 in their agreed order after commit `8a89c5a`. Kept the original build-plan numbering and separated verified software work from open field acceptance. |
