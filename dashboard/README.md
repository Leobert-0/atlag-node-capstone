# Dashboard

The React and Leaflet preview uses [synthetic observations](../contracts/fixtures/) and the Chapter 2 layouts. From the repository root, run:

```powershell
npm.cmd --prefix dashboard ci
npm.cmd --prefix dashboard run dev
```

Open the local URL printed by Vite. The preview starts on the Officer overview. Select a role in the header, or use the sign-out control to open the sign-in preview. The snapshot selector changes the fixture time. **Sensor outage** shows an Undetermined observation with a held Critical alert. **Backlog upload** shows recent contact carrying an older measurement.

All mapped sites are simulated. The pictured channel is generated demo imagery. Officer acknowledgements last only in preview memory, and CSV downloads contain the filtered fixture rows.

## Atlag street map

Overview opens near Barangay Atlag at 14.8293° N, 120.8210° E. This is an illustrative view near the Atlag school listed in the [City of Malolos plan, page 87](https://maloloscity.gov.ph/wp-content/uploads/2023/05/City-of-Malolos-DRRM-Plan-2022-2026.pdf#page=87). No official boundary or surveyed installation is implied. **Atlag** returns to the neighborhood. **All sites** fits the visible deployments permitted for the signed-in role. Select a marker to open its record or choose from multiple sites at the same point.

The [demo coordinates](../contracts/fixtures/atlag.json) apply to the fixture preview, temporary demos and newly initialized simulations. Existing PostgreSQL installations keep their saved coordinates, which may be outside this view. Use **All sites** to see them.

Leaflet loads [OpenStreetMap](https://www.openstreetmap.org/copyright) tiles directly in the browser. No API key is needed. The tile service sees requests for the visible area, including the browser IP and referrer. Sensor readings, marker labels, images and account credentials stay separate from tile requests. The map requires internet access. If tiles fail, use **Retry map** or the monitored sites list.

Follow the [OpenStreetMap tile policy](https://operations.osmfoundation.org/policies/tiles/) for light interactive use. Keep attribution visible and normal browser caching enabled. Do not prefetch maps or download tiles for offline use. Automated tests stub the tile requests. Review availability, privacy and provider terms before field deployment.

## Try account sign-in

For [persistent monitoring](../README.md#run-the-persistent-simulation), use `npm.cmd --prefix backend run demo:live`. In either signed-in mode, select your account name, enter your current password, enter the new password twice and choose **Save password**. Sign in again after the confirmation. Other sessions for that account also expire.

From the repository root, run `npm.cmd --prefix backend run demo:signin`. The launcher builds and serves the signed-in dashboard. Choose a temporary password at the prompt and sign in as `officer`. The header displays the account and role returned by the server. Officer and Maintenance detail views load protected event images and show current provisional chart guides. Officers can acknowledge an open alert, add notes and see saved actions in History. Viewer site links open the permitted Critical history. Sessions survive refresh, and signing out closes the session in other open tabs of the same origin.

For account access, simulated node registration, relocation and threshold changes, follow the [administrator walkthrough](../README.md#try-the-signed-in-dashboard). The confirmation shows a new simulated device token once. Compare the configured revision with the revision reported by the latest trusted reading. Use **Refresh registry** after a new sample to check adoption. Node Detail labels the configured chart guides and the latest applied revision separately. History retains each reported revision. The temporary launcher serves the browser API only. Device settings retrieval is exercised on the [separate HTTPS backend](../backend/README.md). [Role matrix and routes](../docs/telemetry-contract.md#signed-in-operator-api).

## Open database-backed History

For a populated, temporary ten-node database, use the [workstation demo](../README.md#run-the-ten-node-demo-without-a-device). To use a separately configured database, start the backend with [synthetic reads enabled](../backend/README.md#enable-synthetic-reads). Set the following in the dashboard terminal. Use the HTTPS origin that matches the service certificate. If it uses a local CA, set `NODE_EXTRA_CA_CERTS` to that CA's PEM file before starting Node.

```powershell
$env:DEMO_API_ORIGIN = 'https://127.0.0.1:8443'
$env:VITE_DEMO_OPERATIONS = 'database'
npm.cmd --prefix dashboard run dev
```

Officer Overview, Maintenance, Node Detail and History read the simulation database. The Maintenance preview shares the connected inspection list and detail. Operational views identify each installation by both node and deployment. Co-located markers open a site list. The detail screen shows the originating event's evidence metadata, capture time and availability. Viewer and Administrator use the original fixture preview. The older `VITE_DEMO_HISTORY=database` setting still selects History alone. The [monitoring](checks/database-monitoring.js) and [History](checks/database-history.js) browser checks run with the backend suite.

In **History**, select a node and deployment to isolate a visit. **From** and **Through** include both selected dates in Philippine time. A reading received late stays on the day it was measured. Check the record ID and both timestamps when readings share a time. The held alert column labels openings, changes and releases when the API provides them. Quality flags describe missing inputs independently of the measured condition.

**Export demo CSV** downloads every matching row across pages in the unsigned simulation. The signed-in service keeps export disabled for every role pending approval. See the [History contract](../docs/telemetry-contract.md#history-filters-and-csv) for units, timestamps and missing values.

Overview, Maintenance and Node Detail check for updates 15 seconds after each request finishes. Hidden tabs pause monitoring and hide the previous snapshot until the next successful read. Returning to the tab or reconnecting triggers a fresh read if one is not already in progress. The dashboard stops waiting after 10 seconds and offers **Retry monitoring data**. A failed refresh hides the readings until the next successful read. The node's contact status still comes from the server.

An Officer note stays in memory through a temporary connection or server failure on the same detail page. If the record changes, review the new reading before using the draft. Leaving the page, reloading or losing access discards unsaved notes.

In **Node Detail**, the verification image has its own capture time and record ID. **Earlier evidence** retains its own ID and time while the latest record shows pending, failed, no photo planned, or unknown upload status. Unknown includes older readings without a report. The temporary database demo shows pending at North channel, a reported failure at Footbridge and an earlier image at West crossing. If the linked photo fails to load or takes longer than 10 seconds, use **Retry image**. This reloads only that photo, preserving the current reading and any officer draft. Image access remains limited to Officer and Maintenance accounts.

## Device simulator

Open **Device simulator** in the synthetic data strip or go to `#simulator` on the preview. On the signed-in service, use the Administrator account. The simulated node starts with two 12 cm readings 15 minutes apart. The default step advances 15 minutes to make fixed-window experiments easy. Choose **Scheduled** to follow the node's next interval instead. A missing exact baseline leaves the change unavailable.

1. Leave the water steady, select **Partially blocked** and take a reading to see Maintenance Alert.
2. Enter 42 cm, select **Camera fault** and disconnect LTE. Take a reading. The node reports Critical and queues the sample.
3. Reconnect LTE and select **Invalid echo**. Take another reading. The current condition becomes Undetermined, the alert stays Critical and two records are counted as sent.
4. Use **Reset** for a fresh baseline or **Replay example** for the six shared observations.

The browser runs the [compiled firmware rules](../edge/firmware/checks/simulator.cpp). Delivery is an in-memory count of samples waiting for a permitted, connected send. Leaving this view clears the experiment. The ten-node replay, actual queue, accounts and stored alerts are independent.

## Register a simulated site

In the signed-in Administrator registry, choose **Register a new node** or select an existing node and expand **Relocate this node**. Click or tap a location on the Atlag map. Review the blue pin and the coordinates. You can also type latitude and longitude directly when offline or using a keyboard. Supply the installation identifiers and references, then submit. Relocation closes the prior installation. In the persistent simulation, new and relocated sites automatically start a steady 30 cm trace with a fresh baseline. In the disposable sign-in demo, registration alone produces no readings. The preview role selector cannot save registrations.

## Check keyboard access, zoom and contrast

With Edge and both projects' locked dependencies installed, run from the repository root in PowerShell

```powershell
$env:ATLAG_BROWSER_CHECK = '1'
node --test backend/checks/dashboard-accessibility.test.mjs
```

The [review](../docs/accessibility-review.md) records the synthetic scenarios and measured text pairs. This test builds both dashboard modes locally. Use the [first-use procedure](../contracts/evaluation/README.md#time-the-first-use-task) separately for the timed participant task.

## Verify the production preview

```powershell
npm.cmd --prefix dashboard run build
npm.cmd --prefix dashboard run preview -- --port 4173
```

With that server running, execute the browser workflow in another terminal from the repository root:

```powershell
npx.cmd --yes --package @playwright/cli@0.1.25 playwright-cli -s=atlag open http://127.0.0.1:4173 --browser msedge
npx.cmd --yes --package @playwright/cli@0.1.25 playwright-cli -s=atlag run-code --filename dashboard/checks/fixture-preview.js
```

The [browser check](checks/fixture-preview.js) exercises keyboard drill-down, held alerts, earlier evidence, acknowledgements, filtered CSV export, stale readings, empty data and role entry points. The [desktop](checks/screenshots/overview-desktop.png) and [phone](checks/screenshots/overview-phone.png) captures show the initial synthetic snapshot.
