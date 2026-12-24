# AGENTS.md

Read this first when working on the Barangay Atlag drainage-monitoring capstone. This is one repository for one field prototype and its dashboard. These files describe the planned build.

<!-- BEGIN:atlag-agent-rules -->

## Do Not Assume You Know This Stack

Check the manifest, lockfile, board configuration or model metadata for the part you change. Versions, commands and physical results become verified only when someone records evidence. The selected architecture is Design 3 in Chapter 3.

<!-- END:atlag-agent-rules -->

---

## What the System Does

The ESP32-S3 captures a fixed drainage view, classifies visible waste locally, measures water level and applies the condition rules. Express stores the node's observations, manages alert records and tracks contact. React and Leaflet help barangay personnel decide which authorized site needs inspection. Officers retain dispatch authority.

## Read Order

All paths below are relative to the repository root.

| When | Read |
|---|---|
| Every session | [Project overview](context/project-overview.md), [progress tracker](context/progress-tracker.md), then the active item in the [build plan](context/build-plan.md) |
| ESP32-S3 work | Read the [ESP32 roadmap](context/esp32-roadmap.md) and resume from the [ESP32 handoff](context/progress-tracker.md#esp32-handoff). Keep the ESP-01–30 order stable and update the checklist, handoff and dated evidence together. |
| Software work | Read the [software roadmap](context/software-roadmap.md) and resume the SW milestone in the [software handoff](context/progress-tracker.md#software-handoff). Keep its checklist and handoff current alongside the dated evidence. |
| Before changing a boundary, dependency or implementation | [Architecture](context/architecture.md), [code standards](context/code-standards.md) and the relevant entry in [library docs](context/library-docs.md) |
| `dashboard/` | [UI rules](context/ui-rules.md), [UI tokens](context/ui-tokens.md), [component registry](context/ui-registry.md) and the read model in the [telemetry contract](docs/telemetry-contract.md). Match Chapter 2, Figures 2.19–2.23. |
| `backend/` | [Telemetry contract](docs/telemetry-contract.md), architecture sections on data and access, and FR-08 through FR-17 in the [validation plan](docs/validation-plan.md) |
| `edge/ml/` | [Edge AI specification](docs/edge-ai-spec.md), telemetry class/validity fields, and NFR-01/02/13 in the validation plan |
| `edge/firmware/` | Edge AI specification for preprocessing and inference, telemetry contract for measurement, fusion, scheduling and delivery, and FR-01 through FR-11 in the validation plan |
| Authentication and administration | Overview role table, architecture access boundaries, UI rules for sign-in, and validation rows FR-12/16 and NFR-12/13 |
| Cross-layer changes | Read both sides of the telemetry contract, update the affected test cases and reuse the same examples across producers and consumers. |

### Which file wins

Chapters 1–3 govern study scope, rules and evaluation. The user-selected repo layout and authentication phase govern delivery order. Chapter 2 wireframes govern screen contents and placement. The UI tokens and rules specify styling. The three files in `docs/` own field definitions, model behavior and test targets respectively. Record any material discrepancy and its proposed resolution in the tracker.

## Session Workflow

1. Pick a numbered item from the build plan and identify its requirement IDs.
2. Read the owning documents. Check the actual tree for existing work before creating files.
3. Work in the relevant directory. Start UI work with clearly identified fixtures. Use reference sensor traces before interpreting a field observation.
4. Run the checks available for the change. Record the command or procedure, input, result and any outstanding hardware or field check.
5. Update the progress tracker and any affected contract or registry entry in the same change.

## Golden Rules

- The node owns the measured condition. Keep blockage, condition, alert lifecycle, data validity, evidence time and device health distinct all the way to the screen.
- A missing input may leave a rule undecidable. Evaluate rules supported by the remaining valid inputs. Label prior results with their original times.
- Store one physical node's visits under distinct deployments. Keep simulated nodes and past installations out of live counts.
- Use **Provisional** for a candidate value, **Open** for a choice awaiting evidence, and **Verified** only with a recorded result. Preserve those labels in demos, charts and reports as appropriate.

## Git Hygiene and Pull Requests

Keep related contract, consumer and test changes together. Review the diff before committing. Exclude credentials, raw site images, local datasets and identifying field notes. Use the repository's configured branch conventions once established.

## Repository Map

| Directory | Responsibility |
|---|---|
| `context/` | Project, engineering and UI guidance |
| `docs/` | Telemetry contract, edge AI specification and validation plan |
| `dashboard/` | React screens and Leaflet map |
| `backend/` | Node.js, Express, PostgreSQL access and evidence storage |
| `edge/ml/` | Workstation dataset, training, evaluation and INT8 export workflow |
| `edge/firmware/` | ESP-IDF firmware, sensor calibration, inference, fusion, queue and power policy |
| `scripts/` | Repository-wide [software verification](README.md#verify-the-software), also run by GitHub Actions |

## Commands and Environment Notes

Run all software checks with `node scripts/verify.mjs --browser`. See the [root README](README.md#verify-the-software) for prerequisites and options. Discover other commands from the relevant project's manifests or ESP-IDF configuration when that part is scaffolded. Record working commands and tested versions in the tracker. Keep workstation training, firmware compilation, SQL migrations and frontend builds independently runnable.

## When Unsure

Consult the cited paper table or figure. A wireframe value is an example. A planning estimate is a test input until the team measures it. If a missing detail affects field interpretation, keep the behavior explicit and log the question before treating a result as current or verified.
