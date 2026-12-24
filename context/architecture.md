# Architecture

Design 3 places sensing, INT8 inference and condition rules on the ESP32-S3. The service receives decisions that already have a measurement time and deployment. Chapter 2, Tables 2.19–2.22 and Figures 2.11–2.18 describe these boundaries.

---

## Stack

| Layer | Selected technology | Responsibility |
|---|---|---|
| Dashboard | React and Leaflet | Render REST data, trends, map, evidence, inspection list and device status |
| Backend | Node.js and Express | Authenticate, validate, store, acknowledge, track open alerts and serve authorized queries |
| Persistence | PostgreSQL plus private evidence file store | Store structured records and image metadata. Link event JPEGs by opaque identifier. |
| Transport | LTE Cat-1, HTTPS with TLS 1.2+, JSON and event JPEG | Per-node credentials and store-and-forward |
| Model development | TensorFlow/Keras on a workstation, Edge Impulse alternative | Train, quantize, evaluate and release a versioned model |
| Firmware | ESP-IDF C/C++, FreeRTOS, TFLite Micro with ESP-NN candidate kernels | Schedule, measure, classify, fuse, persist, transmit and sleep |

## Folder Structure

```text
AGENTS.md
context/         project overview, architecture, build plan, tracker and engineering/UI guides
docs/            telemetry-contract.md, edge-ai-spec.md, validation-plan.md
dashboard/       React application and Leaflet presentation
backend/         Express API, PostgreSQL migrations, evidence access and status scheduler
edge/ml/         local collection manifests, split logic, training, export and evaluation tools
edge/firmware/   board configuration, sensing, inference, rules, storage, LTE and sleep control
```

The four implementation directories have been scaffolded. The shared `contracts/` package contains synthetic v1 wire records, delivery timelines and host checks.

## Package Responsibilities and Dependency Rules

The training workflow releases a flatbuffer and manifest to firmware. Firmware and backend meet at the wire contract. Dashboard code reads backend views. Neither backend nor browser imports training code or recalculates field severity. Backend ingest credentials are bound to a node. Human sessions and device credentials have distinct routes and permissions.

## System Overview and Data Flows

1. Restore deployment calibration, rule parameters and valid time history. Capture a fixed ROI, read the probe, profile power and run the INT8 model on the node.
2. Apply ordered conditions to valid inputs, record current condition and the planned next interval. Append the record and any event image to persistent storage before transmission.
3. The backend validates identity, deployment and payload, persists observations and linked evidence, reconciles alert transitions, and acknowledges durable writes. Retry the same record after lost acknowledgement.
4. A scheduler evaluates last contact and expected cadence. The API presents measurement age separately. A connected modem may be uploading old data.
5. An authorized dashboard user opens an alert, compares chart and image times, and adds an acknowledgement or note if permitted. Keep user actions separate from device acknowledgements.

## Data Layer

| Store | Key relationships and invariants |
|---|---|
| Node and deployment registry | One physical node may have several successive deployments. A deployment has a site, coordinates, ROI, datum, reference height, effective dates and configuration version. Historical records retain that association. |
| Telemetry | One immutable observation per deployment and record identity, with measurement and receipt time, numeric readings, explicit validity and source versions where available. |
| Evidence | Link to originating record, capture time, event reason, private storage key and retention/incident status. A missing or expired image leaves its observation intact. |
| Alert and device-health events | Persist observed transitions, open time, severity, acknowledgement and resolution. Distinguish observation time, time personnel could see it, and loss of contact. |
| Users, roles and audit | Link acknowledgements, notes and [simulated escalations](../docs/telemetry-contract.md#simulated-officer-escalation) to actor, deployment, transition and reviewed observation. Keep configuration change history and effective deployment version. |

Write a new observation and its alert-side effects idempotently. A replayed observation may fill history but cannot replace a newer latest observation. Only a newly applicable transition may change the active alert. Keep current reads and historical ordering scoped by deployment. Upload/storage failure must leave the node able to retry missing parts. Open service connections through the [shared pool](../backend/database.mjs) so that a database restart returns 503 and leaves the process running.

## Backend and Dashboard Interfaces

**Proposed route families.** Device ingest handles JSON and the associated JPEG. Read endpoints expose overview, deployment detail, chronological history/CSV, open alerts/priority and authorized evidence. Write endpoints handle officer acknowledgements/notes and administrator configuration. See the [contract](../docs/telemetry-contract.md) before fixing names, response types or retry semantics.

The status scheduler runs once per minute (Table 2.21). Show last successful contact, sample age, expected next interval, battery voltage, measurable charging state and faults. Remaining charge/time requires calibration. Handle an empty registry, a never-seen node, a closed deployment and an unavailable map service explicitly.

## Security and Privacy

The [dataset workspace](../docs/photo-labeling.md) runs separately from monitoring. The host builds a dedicated React entry point and starts an Express listener with a separate PostgreSQL cluster, account table and session cookie. Optional shared access uses HTTPS bound to one private IPv4 address. The browser receives metadata-free previews. A bounded Pillow decoder handles uploads. Only an administrator can create a study export on the host. The existing ML scripts consume the CSV, original hashes and crop boxes. Training data never enters telemetry or the monitoring evidence store.

Device credentials authenticate ingestion. The signed-in workstation service stores salted password hashes and opaque session-token digests in PostgreSQL. Operator routes enforce account and role checks before serving synthetic monitoring data or images. The [operator contract](../docs/telemetry-contract.md#signed-in-operator-api) records the implemented read permissions and expiry behavior. Field access, account recovery, export grants and audited operational writes remain open.

Limit imagery to authorized drainage infrastructure. The initial image retention period is 30 days, with a recorded incident-review exception. Apply the same policy to thumbnails and access paths. Record a deletion outcome without retaining a copy of the image in logs.

## Testing Strategy and Invariants

Shared fixtures exercise all layer boundaries, including replay after outage and invalid inputs. The [validation plan](../docs/validation-plan.md) distinguishes host tests, ESP32-S3 measurements, supervised field trials and simulated multi-node load. Chapter 3 estimates such as 0.71 Wh/day and 21.4 days without sun are comparison inputs. The acceptance test for autonomy uses measured operation.
