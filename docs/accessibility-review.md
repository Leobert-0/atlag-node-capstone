# Dashboard usability and accessibility review

**SW-09 · 2026-12-23 · Items 03, 04 and 14 · FR-13–17 and NFR-11**

The [UI rules](../context/ui-rules.md), [tokens](../context/ui-tokens.md) and [component registry](../context/ui-registry.md) supply the Chapter 2 criteria below. The workstation checks used synthetic data.

## Original figure comparison · 2026-12-31

Compared the five figures embedded in the local Chapter 2 manuscript with the [recorded screen review](#screen-review) and browser test results. The comparison covers navigation, content and layout. A fresh side-by-side visual check remains **Open** because the interactive browser was unavailable.

| Original figure | Comparison and remaining questions |
|---|---|
| 2.19 · Flow | The figure routes users to detail from both Overview and Maintenance. It also draws a direct path from Maintenance to acknowledgement and notes. The documented Officer workflow opens detail from a row. Verify that route with an Officer. Keep Administration role-limited and signed-in CSV disabled pending the export decision. |
| 2.20 · Login | The centered card, locality, two labeled fields and primary sign-in action match the recorded arrangement. The plate's logo circle is a placeholder. The UI rules omit it pending an approved mark. |
| 2.21 · Overview | The four summary tiles, left map and legend, and right priority list correspond to the desktop review. The plate includes a Normal example in Active tasks. Use measured alert and health priority for that list and retain access to normal sites on the map and site list. The phone layout puts tasks first. |
| 2.22 · Detail | The plate shows status and acknowledgement above the trend, readings and image, with history below. The drawing labels 50% and 80% guides. The accompanying text also calls for 30%. The review records 30% as a neutral reference. Preserve the independent image time and configured warning and critical levels. |
| 2.23 · Maintenance | The seven columns, offline entry, history fallback and dispatch reminder match the review. On phones, stacked labels preserve the meaning of each field. The reminder in the paper leaves dispatch with officials. |

## Rendered layout checks · 2026-12-31

The [Edge test](../backend/checks/dashboard-accessibility.test.mjs) measures a fresh build with synthetic data at 1440, 390 and 320 CSS pixels wide, 900 high. The original figures and saved workstation screenshots informed the checks. Automated placement checks passed. A new side-by-side visual review and first-use timing remain **Open**.

| Figure | What the test checks |
|---|---|
| 2.20 | The signed-out card is centered. Username, password and sign-in button follow one another vertically. |
| 2.21 | The four summary labels follow the paper's order. Tiles sit above the map and tasks. Desktop puts the larger map on the left. Phones put tasks first. The legend stays below the map. |
| 2.22 | The Officer review control is in the status strip above the trend. Evidence sits to the right on desktop and below the trend on phones. History follows both. |
| 2.23 | Rows retain seven labels with dispatch guidance below the table. At double text size on the 320 px display, the last letter of Maintenance wrapped separately. Reducing narrow page headings to 1.5 rem kept the word intact. |

## Maintenance to Officer review · 2026-12-31

Figure 2.19 shows two routes. Open the site for the complete readings, or use **Review alert** in the alert cell for direct access to the Officer form. Both use the same detail page. The shortcut names the site, node and deployment and shows the held alert and measurement time near the note. Opening the form does not save anything.

The [keyboard test](../backend/checks/dashboard-accessibility.test.mjs) covers focus, acknowledgement, the unchanged held Critical and return to Maintenance. The [signed-in test](../backend/checks/operator-access.mjs) covers the Officer link, saved action, evidence path and absence of the shortcut for Maintenance users. These are synthetic trials. Participant timing remains Open.

## Screen review

| Chapter 2 reference | Built dashboard and checks |
|---|---|
| 2.19 · Flow | The header exposes permitted destinations, marks the current destination and keeps account controls available. The four preview roles land on permitted views. The skip link, active task, map bypass, site list, detail return and Maintenance shortcuts work by keyboard. History retains date and deployment filters. |
| 2.20 · Sign in | One centered card with the dashboard and locality names, labeled username and password, autocomplete on the session form, keyboard submission, pending and generic failure feedback. No unapproved logo. The synthetic role preview remains distinct. |
| 2.21 · Overview | Nodes online, active alerts, stale/offline and last update precede the desktop map at left and tasks at right. On phones the ranked tasks precede the map, matching keyboard order. High water shows Canal inlet and Critical in the first task within the initial 900 px viewport. Tile failure leaves the site list and retry available. |
| 2.22 · Detail | Site, deployment, measured state, held alert, age and Officer review precede the trend, readings, verification image and history. The chart names the configured guides and neutral 30% reference in text. Expand **View chart readings** for individual Philippine timestamps, percentages and unavailable samples. The sensor outage keeps Critical held while the measurement becomes Undetermined. The missing photo has a camera explanation. West crossing retains the earlier capture time. |
| 2.23 · Maintenance | Seven fields retain priority, site/node, alert or health, timing, level, blockage and evidence. Narrow rows retain labels. The site and deployment distinguish repeated link names. Evidence and history shortcuts focus their destination headings. The dispatch reminder remains visible. |

Loading and failed reads use status and alert messages. The browser check holds a monitoring request, returns 503 and reaches retry by keyboard. A separate [refresh and evidence test](../backend/checks/alert-display.test.mjs) checks hidden old readings, draft recovery and failed uploads. Backlog upload keeps recent contact separate from a stale measurement. Missed contact labels device health. Empty registry distinguishes no active deployment from no open alerts. Empty History disables the preview export.

## Reproduce the workstation check

Install the locked dashboard and backend dependencies and use Edge. From the repository root in PowerShell run

```powershell
$env:ATLAG_BROWSER_CHECK = '1'
node --test backend/checks/dashboard-accessibility.test.mjs
```

The [test](../backend/checks/dashboard-accessibility.test.mjs) builds temporary preview and session bundles, uses loopback, intercepts map tiles and simulates session and monitoring responses. It checks 1440, 390 and 320 CSS pixels at 900 px height, including a doubled root size (15 to 30 px) for text reflow. The session form and loading/error sequence run at 320 px with enlarged text. No participant records are created.

## Computed text contrast

Edge 159.0.4402.72 returned the following unique foreground/background pairs across the sampled views, including links, interactive states, stacked cell labels, badges, SVG axis text, map labels and attribution. The check follows transparent ancestors to a solid background, calculates sRGB relative luminance and compares the unrounded lighter/darker ratio with **4.5:1**. It flags unsupported translucent surfaces for review. Ratios below are rounded.

| Text | Background and ratio |
|---|---|
| `#000000` | `#ffffff` 21.00 |
| `#0f66ae` | `#fefdfc` 5.85 · `#ffffff` 5.95 |
| `#25221e` | `#ebf5f0` 14.21 · `#f0efef` 13.80 · `#f0f6df` 14.29 · `#f3f8f4` 14.74 · `#f9f7f4` 14.81 · `#fdf0e4` 14.15 |
| `#25221e` | `#fefdfc` 15.59 · `#ffefe5` 14.12 · `#fff5db` 14.58 · `#fff5ef` 14.75 · `#ffffff` 15.83 |
| `#284d3b` | `#ebf5f0` 8.51 |
| `#664920` | `#fefdfc` 8.14 |
| `#67645f` | `#f0efef` **5.13** · `#f3f8f4` 5.48 · `#f9f7f4` 5.51 · `#fefdfc` 5.80 · `#fff5ef` 5.49 · `#ffffff` 5.89 |
| `#ffffff` | `#a82d22` 6.86 · `#bb3629` 5.72 |

All 24 sampled pairs passed. The minimum is the pending or disabled button label. The measurement covers rendered application text in these states. Browser-native popups, tile artwork, photos, other browsers, assistive technology and physical field readability still need separate review.

## First use remains Open

Use the [first-use procedure](../contracts/evaluation/README.md#time-the-first-use-task) with a different first-time barangay user for each measurement on phone and desktop. Keep this review and the answer key out of sight. Give the same orientation, reveal Officer → Overview → High water and time the first complete answer. Record the anonymous code, viewport, device, answer, elapsed time and assistance. Retain incorrect, incomplete, assisted and late attempts. Report the number correct within 30 seconds and the unassisted count separately. Keep synthetic rehearsals separate from participant results. No human timing result follows from viewport visibility.
