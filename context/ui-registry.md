# UI Registry

Check this registry before creating a dashboard component. It identifies reusable parts of the Chapter 2 wireframes, where each belongs and states to review. The registry distinguishes the fixture implementation from future integration work.

---

## How to Use

1. Search by responsibility. Extend the existing component if the new case has the same data meaning.
2. Consult [UI rules](ui-rules.md), [UI tokens](ui-tokens.md) and the [telemetry contract](../docs/telemetry-contract.md).
3. After implementation, move the entry to Built Components. Record its actual path, public inputs, shared tokens, supported states and verification evidence.

## Built Components

The [browser workflow](../dashboard/checks/fixture-preview.js) exercises the shared preview at desktop and phone widths. Components use the [shared styles](../dashboard/src/style.css) for type, focus, surfaces and semantic colors.

| Implementation | Inputs | Behavior in previews and signed-in simulation |
|---|---|---|
| [Dataset workspace](../dashboard/src/dataset/main.jsx) | Separate signed-in administrator and reviewer sessions, practice or study collection | Reuses OperatorSession, PasswordChange and shared tokens in a standalone build. [Import](../dashboard/src/dataset/Import.jsx) handles session batches and retry. [Library](../dashboard/src/dataset/Library.jsx) shows counts, comparisons, blind review and adjudication. [Management](../dashboard/src/dataset/Management.jsx) handles accounts, export and local reports. [Synthetic checks](../backend/checks/dataset.test.mjs) |
| [Simulator](../dashboard/src/Simulator.jsx) | Synthetic level, probe, class, score, voltage, LTE link and time step | Runs [firmware adapter](../edge/firmware/checks/simulator.cpp) locally. Shared panels and badges show current condition, held alert, sample interval and simulated queue. Preview or Administrator. [Trace tests](../dashboard/checks/simulator.test.js) |
| [SiteCoordinates](../dashboard/src/SiteMap.jsx) | Draft latitude and longitude in Administrator installation form | Shares the Atlag Leaflet layer, attribution and retry behavior. Pin selection and manual fields precede explicit submission. [Registration checks](../backend/checks/operator-access.mjs) |
| [App, SignIn, RoleSelect](../dashboard/src/main.jsx) | Role, hash route, selected snapshot | Responsive header, active destination, role landing page, sign-out and sample account |
| [OperatorSession, Login](../dashboard/src/OperatorSession.jsx) | Same-origin session, account and expiry | Credential entry, pending/error feedback, session restoration, role landing, expiry and cross-tab sign-out. Officer and Maintenance detail renders protected JPEGs and current chart guides. [HTTPS browser checks](../backend/checks/operator-access.mjs) |
| [PasswordChange](../dashboard/src/OperatorSession.jsx) | Signed-in account and current password | Header account button opens a modal for the current and new credentials. Checks confirmation, reports failure, cancels with Escape and returns to sign-in on success. All four roles. |
| [OfficerActions, ActionText](../dashboard/src/OfficerActions.jsx) | Active deployment, transition, observation and saved actions | Acknowledge a held severity or save a note separately. Display pending, success, conflict, actor and time. History reuses the action text. [Officer workflow](../backend/checks/operator-access.mjs) |
| [NotificationHistory](../dashboard/src/Detail.jsx) | Up to 20 simulated Critical notifications in Officer detail | Alert history disclosure uses shared link, event and timestamp styles. Shows queued, retry, delivered, unconfirmed, failed and cancelled states, reasons, attempts in Philippine time to the second and receipt-to-simulator latency. Separate from officer actions. [Desktop and phone workflow](../backend/checks/alert-display.test.mjs) |
| [OperatorRegistry](../dashboard/src/OperatorRegistry.jsx) | Administrator session, accounts, installations, settings and change history | Register a simulated node, relocate it, change a versioned threshold or manage another account. Shows configured and applied revisions, registry refresh, validation errors, one-time device token and recent changes. [Phone workflow](../backend/checks/operator-access.mjs) |
| [Badge, Time, SiteName, SiteLink, Panel, flagText](../dashboard/src/ui.jsx) | Condition or health code, quality flags, ISO time, deployment, panel contents | Shape and text labels including suspended uploads, readable camera and probe faults, Philippine time, map/list destination identity |
| [Overview, SummaryTile, Tasks, Maintenance](../dashboard/src/Overview.jsx) | Deployment views, snapshot time, role | Four summary tiles, ranked open alerts, device-health rows, last valid labels, empty state |
| [SiteMap](../dashboard/src/SiteMap.jsx) | Visible active deployments and Atlag view center | Leaflet street map with OpenStreetMap attribution, Atlag and All sites controls, off-screen count, keyboard markers, shared-location links, tile retry and equivalent site list |
| [Detail, Trend and EvidenceImage](../dashboard/src/Detail.jsx) | Deployment history, alert, evidence metadata, role, in-memory acknowledgement | Percent trend with configured guides, latest applied revision, gaps and textual readings, independent capture time, [latest upload status](../docs/telemetry-contract.md#evidence-upload-status), earlier or expired image, [protected photo retry](../backend/checks/alert-display.test.mjs), power and contact, alert events, officer note |
| [Detail and HealthHistory](../dashboard/src/Detail.jsx) | Sampling interval, expected upload interval, reported plan and queue, latest 50 scheduler events | Device health shows assumed or reported timing, suspended uploads and queue count at measurement. Expand Recent health changes for contact restoration, fresh readings and faults with separate check, contact and measurement times. Uses shared panel, disclosure, event rows, ink and link colors. [Officer and Maintenance checks](../backend/checks/operator-access.mjs) |
| [History](../dashboard/src/History.jsx) | Deployments, snapshot cutoff, role | Node/deployment/date filters, closed installations, empty result and filtered synthetic CSV |
| [DatabaseHistory](../dashboard/src/DatabaseHistory.jsx) | Opt-in simulated read API, Officer preview | Reuses the History filters and table. Adds receipt times, clock validity, reported settings revision, paged reads, full filtered CSV, and distinct loading, failure, retry and empty states. [Browser procedure](../dashboard/checks/database-history.js) |
| [DatabaseOperations](../dashboard/src/DatabaseOperations.jsx) | Simulated overview or active node/deployment detail, Officer or Maintenance preview | Reuses Overview, Maintenance, Detail and SiteMap with server-ranked priorities and a 15-second wait between reads in visible tabs. Shows unavailable readings, separate contact and measurement age, per-record upload status and separately dated evidence metadata, grouped geographic markers and explicit read errors. Keeps an unsaved note hidden with the last detail view during a temporary failure. [Timing and recovery](../backend/checks/alert-display.test.mjs) · [Browser procedure](../dashboard/checks/database-monitoring.js) |
| [Fixture projections](../dashboard/src/data.js) | Wire observations, delivery timeline, snapshot | Independent contact and reading freshness, held-alert priority and scoped chronological history |

## Gallery

Use preview fixtures for a fresh Warning, high water with a failed camera, low-confidence partial result withheld from fusion, Critical on degraded power, lost contact after Normal, stale evidence and a closed deployment. Check selected, focused, loading and failure states at phone and desktop sizes. A preview fixture can be fabricated if clearly labeled. Record actual build and test evidence only in Built Components.
