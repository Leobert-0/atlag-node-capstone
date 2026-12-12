# UI Rules

Chapter 2 Figures 2.19–2.23 define the user flow, information and placement. Use the warm canvas, white bordered panels, Graphik/Inter hierarchy, compact actions and pastel selections in [UI tokens](ui-tokens.md). Consult the [UI registry](ui-registry.md) before adding a component.

---

## Fonts, Shells and Layout

The signed-in desktop shell has one horizontal header with the screen or site title at left, navigation and account/sign-out at right. Use the shared canvas and dividers. Keep a heading, status and observation time near the top. The sign-in page uses its own centered layout. Model the wireframes' proportions without copying their navy theme or sample data.

On a field phone, let navigation wrap or collapse with the active destination visible. Stack cards in reading order. Keep measured units, state, age and evidence links visible at narrow widths and at text zoom. The map and chart need textual alternatives. The responsive layout is an adaptation of the desktop wireframes.

## Navigation and Permissions

Overview, Maintenance and History are the main destinations shown in Figure 2.19. A map marker, an active task or a maintenance row opens permitted detail. The administrator sees the administration area. After sign-in, land each role on a permitted view. Preserve the return path across drill-down. Share account identity and sign-out across authenticated screens.

The signed-in simulation uses the server account and role. The standalone fixture preview labels its local role selector. Expired sessions return to sign-in. Enforce access on the server for direct reads, images, exports, officer actions and administrative changes. Show the revision and effective time of current provisional chart guides. Keep earlier observations and their reported conditions intact.

## Screen Specifications

| Screen | Desktop composition from the paper | Field behavior |
|---|---|---|
| **Sign in** · Fig. 2.20 | One centered card with space for an approved mark, “Drainage Condition Dashboard,” “Barangay Atlag, City of Malolos,” labeled Username and Password inputs and full-width Sign in. | Fit one column. Support keyboard submit, password manager, pending and generic failed sign-in feedback. Omit logo placeholder until an approved mark exists. |
| **Overview** · Fig. 2.21 | Four tiles in order: nodes online, active alerts, stale/offline, last update. Below, large Leaflet map and labeled legend at left, narrower active tasks list at right. Each task shows node, site, state and duration. Include “Open maintenance list.” | Tiles wrap. Keep priority accessible near the top. List remains usable when tiles or geodata fail. Mark simulated or historical deployments separately. |
| **Node detail** · Fig. 2.22 | Node/site title, condition strip with “since,” last seen and the authorized Acknowledge action. Trend and reading strip on the left, latest verification image at right, full-width alert history below. | Show condition, ages and action first, then trend/readings, evidence and history. Show full date/time when “since” or an image spans days. |
| **Maintenance list** · Fig. 2.23 | Columns: Priority, Node/site, State, Since/duration, Level, Blockage, Evidence. Include offline units and links to history when evidence is unavailable. Footer reminds operators who decides dispatch. | Use labeled stacked rows where necessary. Preserve rank, state, duration and access to evidence. Officer actions can open in row detail. |

History/CSV and administration appear in the flow diagram without full-page wireframes. **Proposed:** use the same shell, node/deployment and date filters for history, and clearly labeled configuration forms for administrators. Confirm export permissions and configuration fields before implementation.

## Cards, Buttons and Inputs

Use one clear primary action where the paper gives the operator a decision, such as Sign in or Acknowledge. Use links for navigation and evidence. An acknowledged alert shows the actor and time and retains its measured severity. Display validation beside its input and keep labels visible. Use separate pending, success and failure feedback for note submission.

## Charts, Evidence and Device Status

- Chart **water level as % of site reference height** against Philippine time. Show configured Warning and Critical guides, initially 50% and 80%. The prose also specifies a 30% reference, absent from the plotted example. Use a neutral labeled guide for 30%. It has no rule or severity. Keep invalid intervals as gaps.
- The readings strip shows level (cm and %), signed 15-minute change (cm/15 min), battery voltage, and measurable solar/charging and link status. Keep sensor faults, expected interval, degraded power and last successful contact accessible. Display battery % or time remaining only after calibration.
- Verification images show the event's own capture time, class and confidence when available. Mark an older image as earlier evidence. Preserve the ROI aspect ratio. The example annotation in Figure 2.22 illustrates evidence placement. The baseline model produces one image class, so do not render a fabricated detection box.
- A stale or offline node carries the health label and last measurement time wherever it appears. When prior state is shown, label it “Last valid” with its time. An alert can remain open through an undetermined observation.

## Lists, Copy and Language

Order open drainage alerts by severity then longest duration. Show device-health entries distinctly. State “Inspection priority only. Barangay or CDRRMO personnel decide whether to dispatch.” Give water-level concerns and visible obstruction separate descriptions. Do not describe a site as flood-safe or infer that waste caused a rise. Use plain-language labels, explicit units and Asia/Manila timestamps.

## Empty, Loading and Error States

| Situation | Present |
|---|---|
| Loading / no deployed node | Loading indicator, then “No active deployment” when confirmed |
| Current reading unavailable | “Undetermined” and the available reason. Distinguish an unassessable image from a failed probe. |
| No open alerts | “No open drainage alerts.” Keep device-health issues visible. |
| Missing image or map | “Awaiting evidence,” “No image for this event” or “Image expired,” as applicable. Preserve the list if map tiles fail. |
| Old, delayed or offline | Separate contact status from measurement age. Preserve time and site. Distinguish failed dashboard refresh from confirmed device outage. |

## Accessibility and Review

Every map symbol, chip and chart band has a text equivalent. Target 4.5:1 text contrast in all states, visible keyboard focus, descriptive control names and large field touch targets. Offer a table/list route for keyboard users and a text description or data table for the chart. Check with the paper's 30-second first-time priority task, on both desktop and phone.
