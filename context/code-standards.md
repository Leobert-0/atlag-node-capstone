# Code Standards

Engineering rules for the four implementation areas. Apply them when implementation starts. The [telemetry contract](../docs/telemetry-contract.md) defines shared meanings and the [validation plan](../docs/validation-plan.md) defines the evidence needed for completion.

---

## Engineering Mindset

Read the owning requirements before changing code. Treat uncertain calibration, missing data and broken connectivity as supported inputs. Use the same time-stamped examples for firmware, ingest and UI. Keep constants with units and effective deployment versions.

## Repository Conventions

| Area | Boundaries |
|---|---|
| `dashboard/` | Pages compose reusable components. Put API mapping, timestamps, semantic aliases and accessible formatting in shared modules. |
| `backend/` | Separate request authentication/validation, persistence, projections, evidence access and the health scheduler. Migrations belong with this service. |
| `edge/ml/` | Split dataset handling, transforms, training, evaluation and export. Record data, split, code and model provenance for each run. |
| `edge/firmware/` | Isolate board I/O, sensing, inference, fusion, scheduling, persistent queue and modem transport. Keep rule evaluation testable on a host. |

Choose file extensions and linting when each area is scaffolded. Reuse existing project patterns. Keep measured values in unit-bearing fields (`level_cm`, `rate_cm15`, `batt_v`). Preserve nullability at each boundary. Format for display only after validation and storage.

## React Conventions and Styling

Use shared components and tokens. Express request loading, no data, failure, stale observation and insufficient inputs independently. Release map instances, event listeners and polling timers when views unmount. Preserve focus when a background update changes a table or badge. Expose the same priority list without the map. Avoid calculating alert rules in display code.

## Sensor, Vision and Timing Code

- Use elapsed time for durations and a reliable time source for dated records. Handle restart, old history and unsynchronized time explicitly. Keep history within one deployment and calibration revision.
- Record a quality flag for a failed camera, invalid echo or missing baseline. A model score below cutoff withholds the class. Keep valid water evidence available to the rule engine.
- Store model tensor details and class order with the artifact. Test inference on known input bytes. Gate peripheral power and account for capture, inference, modem activity and sleep in energy reporting.
- Keep scheduling start-to-start. Persist enough state to prevent duplicate identities after reboot. Validate retry limits and remaining storage before assuming replay is possible.

## API and Database Standards

Authenticate before accepting node data. Validate field types, length bounds, finite numbers, enums, ranges, deployment identity and cross-field validity. Use parameterized SQL, constrained columns, explicit migrations and idempotent writes. Keep measurement, receipt, capture and acknowledgement timestamps distinct.

Coordinate image storage and PostgreSQL writes so a crash cannot return an ACK for missing bytes. Enforce unique record identity and one event per triggering transition. Late records append to history. Scope latest queries, alert writes, exports and evidence lookup by authorized deployment and role. Mark unhandled formats and permanent ingest errors clearly.

## Logging, Security and Privacy

Log record IDs, rejection reason, elapsed time, queue depth and observed faults. Keep passwords, tokens, session identifiers and raw JPEGs out of logs. Store secrets outside source control. Restrict evidence access, hash passwords, enforce HTTPS and apply retention/incident policy. Enforce role checks server-side. Store operator identity, time and note as an audit event separate from device state.

## Testing Standards

Use deterministic traces for wire-format round trips, sensor edge cases, ordering, persistence and hysteresis. Use negative authorization tests for direct API access, including images and CSV. Profile model memory, timing and energy on hardware. Mark simulated, workstation, bench and field results separately. Run applicable tests and record limits.

## Git Conventions and Dependencies

Group related producer, consumer, migration and documentation changes together. Check actual installed versions before relying on APIs. Preserve unrelated changes. Exclude generated build outputs, private imagery and secret configuration. Record reproducible model releases by immutable version/checksum.

## Definition of Done

- [ ] The change satisfies its named build-plan item and mapped requirement IDs.
- [ ] Producers, stored values and UI agree on units, nulls, time and identity.
- [ ] Relevant valid, failure, retry and recovery cases have evidence.
- [ ] UI changes match the paper layout and tokens on phone and desktop, including labels, focus and text contrast.
- [ ] Update the contract, registry or model spec where behavior changed. Record outcomes and pending device/field verification in the progress tracker.
