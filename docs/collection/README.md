# Drainage photo collection and permissions

**Build item 06 · Provisional guide v0.1 · Authorization Open**

Use this guide with [Chapter 2, §2.7.5 and Table 2.26 as summarized in the AI specification](../edge-ai-spec.md) and the [labeling workspace](../photo-labeling.md). The first visit is a handheld reference pilot. No field installation, staged obstruction or public photo release is included in this request.

## Prepare a site request

The Group 5 representative can use the following text in the school's preferred letter format. Add the date, project title, team contact and adviser details privately. Include a proposed site and time window with the request.

> Dear Barangay Officials,
>
> We are Group 5, Computer Engineering students at Bulacan State University. We request permission to photograph the drainage opening at [site] from [viewpoint] during [dates and hours in Philippine time]. We would use handheld still photos to label visible solid waste, train and evaluate a classifier and report aggregate findings for our capstone.
>
> We will exclude identifying views, audio and video. We will leave the drainage channel unchanged. Only the agreed research team will have access to the approved images. We will follow the agreed storage and deletion schedule. We will seek separate permission for any installation or publication of images.
>
> Please confirm the permitted viewpoint, access times, restrictions, local contact and any further approvals. Please record your decision and the agreed handling terms for each site. We will wait for written authorization before taking study photos.
>
> Respectfully,
> [Team representative and contact]

Use one signed record per site. Record the decision, representative's name and authority, signature and date, permitted section, viewpoint, schedule, purpose, restrictions, stop contact, other permissions, authorized team, devices, storage, deletion deadlines and method. Record the team's acknowledgment. Keep exact locations and contact details with the signed copy.

## Maintain a private record

The three CSVs in this directory are **empty templates**. Keep filled records on the protected host. From the repository root, these commands prepare local copies without replacing any existing work.

```powershell
New-Item -ItemType Directory -Force private/collection | Out-Null
foreach ($name in 'permissions.csv','sessions.csv','disposition.csv') {
    $target = Join-Path 'private/collection' $name
    if (!(Test-Path -LiteralPath $target)) { Copy-Item -LiteralPath (Join-Path 'docs/collection' $name) -Destination $target }
}
```

| Record | Owner and use |
|---|---|
| [Permissions](permissions.csv) | The team lead assigns an opaque reference per signed scope. Keep prior decisions when renewing. Record the scope and references to the private signed record, handling plan, reviewer roster and any separate clearance. |
| [Sessions](sessions.csv) | The collector records one row per visit and view. Repeat the session code across related batches from that visit. The review lead adds the guide version, reviewer IDs and counts after review. Keep individual votes in the workspace. |
| [Disposition](disposition.csv) | The custodian creates one row per copy or group of copies sharing a deadline, records the action and has a second person check the outcome. Keep evidence references free of image bytes. |

Use PHT timestamps with the UTC offset, such as `2026-01-01T09:00:00+08:00` (illustrative only). Keep the same `authorization_ref`, `site`, `deployment`, `session` and `roi_version` in the logs and the applicable workspace fields. Use opaque codes such as `AT01`, `PILOT01`, `S01` and `AT01-V1`. An example code grants no access. For a handheld visit use a pilot deployment code and the **Handheld reference** source. Never register a simulated deployment as a study site.

## Decide whether to collect

| Situation | Team action |
|---|---|
| Pending, declined, missing or expired decision | Keep collection on hold. Rehearse in **Practice** with the [generated demo image](../../dashboard/public/evidence-demo.jpg). |
| Signed approval with unresolved terms | Record the open condition. Resolve the specific gap before capture. |
| Approved and current | Match the intended site, view, hours, purpose, roster and devices to the signed record. Check all copy deadlines and any access restrictions. Record who checked and when. |
| Scope changes or permission is withdrawn | Stop affected work. Alert the custodian, restrict access, identify affected sessions, releases and copies, and record the agreed disposition. Obtain an updated decision before resuming. |

The permission reference and confirmation box in **Atlag study** are manual declarations. The app does not read these CSVs or validate a signature, a visit date or a withdrawal. Reviewers can see crops across both collections. Only give access to people cleared for the entire library. If permissions differ, keep the incompatible material out of that workspace.

## Run the pilot

1. Rehearse over the shared network on a second device with the generated example. Check sign-in, separate votes and third-person resolution. Confirm that HTTPS is trusted on every device before study use.
2. At the agreed position, identify which edges define the drainage opening. For an open channel, agree on a repeatable section and reference edges first. Record the height, distance, direction and reference privately. An unresolved reference leaves the site on hold.
3. Check the clock, still-photo mode and camera privacy settings. Avoid location tags and automatic uploads. Exclude people, identifiable homes, plates and personal details from the entire original. A cropped preview can conceal details that remain in the original. If a capture includes identifying information, withhold it from import and follow the agreed deletion procedure.
4. Cover varied conditions across independent visits. Avoid bursts and staged waste. Record the actual capture time for each image. Put different lighting, weather, water context or camera settings into separate batches while keeping related frames in the same session. Give a changed view or image size a new ROI version. Specify the crop on the upright frame with right and bottom edges excluded.
5. Import one session batch at a time. The workspace accepts opaque JPEG or PNG photos up to 16 MiB and 32 megapixels. Check suggested duplicates visually. Resolve retries and reconcile the counts at handoff. **Taken = excluded before import + imported + pending.** Record later removals separately.
6. Before expanding collection, review whether the opening stayed identifiable, the permissions matched the workflow, the two reviewers applied the same guide and the custodian can account for every copy. Keep unresolved questions visible in the private study log.

## Calibrate the reviewers

Judge **visible waste in the agreed opening**. Water height, alert priority and the amount of sky, road or wall in the original frame do not determine the label. Use the following invented cases in a separate rehearsal. Freeze the guide with approved example references and a date before labeling study photos.

| Practice observation | Provisional decision | Reason |
|---|---|---|
| A few isolated pieces cover roughly 5% | Clear | Below about 10% with no screen |
| Exactly 10% or 50% covered, passage remains | Partially blocked | Proposed convention includes both boundaries |
| A narrow strip of refuse covers 8% but forms a partial screen | Partially blocked | The visible screen matters even below 10% |
| Waste covers about two thirds or hides the opening | Severely blocked | Above 50% or effectively obstructed by waste |
| Glare or a blurred frame prevents judging coverage | Unassessable | A quality exclusion, outside the three-class head |
| High water, opening visible, no qualifying waste | Clear | Judge visible waste separately from water level |
| No agreed reference edges for the open channel | Hold for clarification | Fix the view definition before assigning a label |

| Waste looks close to 10% or 50% and you hesitate | Estimate against the agreed edges, then label | Leave the disagreement visible. A third person decides |
| Plants or silt narrow the opening without solid waste | Judge the solid waste only and note the case | The study class covers visible solid waste. Treatment of plants is **Open** |
| Floating waste drifts in front of an open passage | Judge the coverage in this frame | One frame cannot show whether waste will pass |

### Reject an image for quality

Choose **Unassessable** when two careful reviewers could not judge coverage from the crop. Keep the photo. It tests whether the system rejects poor images.

| Frame | Decision |
|---|---|
| Too dark or washed out to find the opening edges | Unassessable |
| Dark or bright, edges and waste still visible | Assign a class |
| Motion or focus blur hides the edge of the waste | Unassessable |
| Slight blur, coverage still clear | Assign a class |
| Lens covered by water, dirt, a leaf or a person across the opening | Unassessable. Withhold any identifying photo from import |
| Lens partly covered away from the opening | Assign a class |
| High water covers the opening completely | Unassessable. Record the water context |
| Wrong direction or the opening is cut off | Unassessable. Check the ROI version before the next batch |

The **Dark**, **Bright** and **Low contrast** flags are **Provisional** prompts to look again. A flagged photo can still receive a class. These examples are invented. Replace them with approved Atlag references before labeling study photos.

Two people save independent decisions without discussing a frame. A third person resolves conflicts. Preserve the two first votes. Compute initial agreement as matching pairs divided by all completed pairs, including quality votes, before adjudication. For example, 8 matches out of 10 pairs give 80% agreement even if a third person later resolves both conflicts. With no pairs report **Open**. The acceptance threshold for agreement still needs team review.

### Record quality rejection reasons

After independent review and adjudication, the review lead can use the [private reason log](../../edge/ml/README.md#record-quality-rejections) to account for every final **Unassessable** image in an export. Keep both original votes. If the third reviewer settles on a waste class, exclude that frame from the rejection log. Do not import a withheld identifying image to account for it here. Use the session's pre-import exclusion count.

Choose the main reason the opening could not be judged. These codes are **Provisional** until the team agrees on the guide. If none fits, review the guide before recording a reason. Do not infer the cause from an automatic flag.

| Code | What prevented review |
|---|---|
| `DARK` | Insufficient light hid the opening or waste |
| `GLARE` | Reflections or overexposure hid the details |
| `BLUR` | Motion or focus obscured the edges |
| `OCCLUDED` | Something blocked the view, such as dirt on the lens |
| `WATER` | High water hid the entire opening |
| `FRAMING` | The opening was missing or cut off |

## Close a session and manage copies

Before export, check permissions again and remove near duplicates. Keep the original source, first two votes, any third decision and ROI mapping. The [ML guide](../../edge/ml/README.md) explains grouped splits. Keep related originals together. Report handheld and installed-camera results separately. Count unique, completed, assessable Atlag originals toward 600 per class, with 1,000 per class as the stretch goal. Exclude practice files, transformations and quality exclusions from class targets.

For every session, track phone copies, host originals, previews, derived crops, private exports and backup or recovery copies. Agree on a date, method, custodian and verifier for each applicable copy type. The monitoring evidence policy does not set the training schedule. Deleting a workspace photo also removes its reviews. It leaves separate exports and backups untouched. Follow the signed terms for permitted non-image records, confirm each deletion and record outstanding exceptions. Never mark all copies removed based on one database action.
