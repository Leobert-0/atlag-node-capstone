# Barangay Atlag drainage monitoring

One relocatable ESP32-S3 prototype is planned to report visible blockage and water level to a dashboard for barangay personnel. The [dashboard preview](dashboard/README.md) runs locally with synthetic observations. The shared telemetry fixture suite can be run independently.

Use the [software roadmap](context/software-roadmap.md) for the 15 planned milestones and the [software handoff](context/progress-tracker.md#software-handoff) for the next task, latest verified change and open decisions.

The [testing report](docs/testing-report.md) shows what is verified and what is still open. The [user manual](docs/user-manual.md), [administrator manual](docs/administrator-manual.md), [deployment guide](docs/deployment.md) and [demonstration sequence](docs/demonstration.md) use synthetic data.

For board work, follow the [ESP32 roadmap](context/esp32-roadmap.md) from bench checks through field evaluation. The [ESP32 handoff](context/progress-tracker.md#esp32-handoff) identifies the next objective and latest device evidence.

## Try the physical ESP32-S3

With [bench firmware 0.2.0](edge/firmware/README.md#esp32-s3-bench-firmware) and USB-UART connected, use the development PC's PowerShell from the repository root. Adjust COM5 if Windows reassigns it. Aim at a non-sensitive test target.

```powershell
$env:PYTHON = 'D:\atlag-idf-bench\idf-env\Scripts\python.exe'
& $env:PYTHON edge/firmware/tools/preview.py COM5
```

Close the preview to release the port. In the same terminal run `npm.cmd --prefix backend run demo:board -- COM5`. Open the printed local URL. The [USB demonstration](backend/README.md#esp32-s3-usb-replay) shows one simulated installation with six decisions calculated on the ESP32. The preview stays local and separate. Press `q` then Enter to stop the demo.

## Run the ten-node demo without a device

From the repository root on the tested Windows workstation, run:

```powershell
npm.cmd --prefix contracts ci
npm.cmd --prefix dashboard ci
npm.cmd --prefix backend ci
npm.cmd --prefix backend run demo
```

Open the localhost URL printed in the terminal. On later runs only the last command is needed. The launcher builds the dashboard and starts a temporary PostgreSQL database. Open the first inspection task to see how a held Critical alert appears after a probe failure. North channel shows a pending photo upload and Footbridge shows a reported upload failure. West crossing has an earlier evidence reference, Meadow culvert has recent contact with an old reading, and History includes a former installation. Times and coordinates belong to the simulation. To close the demo, type `q` in its terminal and press Enter.

The [street map](dashboard/README.md#atlag-street-map) opens on Barangay Atlag. Select **All sites** to include saved deployments outside the initial view. Demo pins are illustrative. Street tiles require an internet connection, and the monitored sites list remains available without them.

## Label photos together

Start with the [site permission and collection guide](docs/collection/README.md). It includes a request letter, private register templates, session checks and provisional examples for reviewer calibration.

The [photo labeling guide](docs/photo-labeling.md) covers setup, HTTPS on a shared network, separate reviewer accounts and export to the Python ML tools. After the three package installs above and the Pillow install in the guide, start the host with

```powershell
npm.cmd --prefix backend run dataset -- --lan
```

Sign in as `administrator` using the password chosen on first launch. Create three reviewer accounts and rehearse with **Practice**. Import a batch from one session, then review one crop at a time. Use **Atlag study** only with approved originals. Omit `-- --lan` for a single-computer rehearsal.

## Run the persistent simulation

After the three package installs above, use the following command to keep accounts, officer actions and observations between runs. This mode uses Node 24, embedded PostgreSQL 18 and OpenSSL. On Windows it checks the Git OpenSSL installation. See the [workstation guide](backend/README.md#continuous-workstation-simulation) for storage and setup.

```powershell
npm.cmd --prefix backend run demo:live
```

On first launch choose separate passwords of at least 12 characters for `officer` and `administrator`. Open the printed local URL and sign in as `officer`. The simulator sends ten synthetic streams on the workstation clock. Overview, Maintenance and Node Detail check for updates 15 seconds after each response while the tab is visible. Watch **West crossing** for a Warning escalating to Critical about 30 seconds into the first run. **Canal inlet** initially holds a Critical through a probe failure.

Select the account name in the header to change its password. This signs the account out everywhere. Type `q` and press Enter in the terminal to stop the server. Run the same command again to continue with the saved accounts and a newly printed URL. The temporary demos use separate databases.

In the persistent demo, sign in as `administrator` to register or relocate a simulated node. New installations use a steady 30 cm input. With a 50 cm reference this gives 60%. Change Warning from 50% to 65% and use **Refresh registry** after the next reading to compare the configured and applied revisions. A steady reading needs a valid 15-minute baseline to establish Normal. The held alert follows its separate recovery timer. See the [simulation procedure](backend/README.md#continuous-workstation-simulation).

## Try the signed-in dashboard

To try account sign-in on the same ten simulated nodes, run the following from the repository root after installing the packages above:

```powershell
npm.cmd --prefix backend run demo:signin
```

Choose a temporary password of at least 12 characters at the terminal prompt, open the printed URL and sign in as `officer`. Open **Canal inlet → Review officer actions**, enter a note and click **Acknowledge alert**. Refresh the page, then filter History by **SIM-01**. The acknowledgement and note should remain beside the original observation. The held Critical alert stays open.

Open **South inlet → Device health** to compare 15-minute sampling with 30-minute batched uploads and one earlier reading queued at measurement. **West drain** reports suspended uploads. Expand **Recent health changes** to see when the scheduler checked each site. Both examples use synthetic data with no voltage measurement.

In **Canal inlet → Alert history**, expand **Simulated Critical notifications**. The first attempt failed at 10:20:00 PHT and the simulator confirmed the retry at 10:20:05. The Officer acknowledgement is separate. No messages leave the workstation.

To try both roles in the same database, start the demo with `npm.cmd --prefix backend run demo:signin -- Administrator` instead.

1. Sign in as `administrator`. In **Accounts**, create an `officer` account with the **Officer** role and a temporary password.
2. Select **SIM-01** under **Active installation**, change the Warning level to 65% and save. Check **Recent changes** for the actor, time and revision.
3. Sign out, sign in as `officer` and open Canal inlet. Look for the updated chart guides. The simulation preserves all earlier readings.

Use synthetic notes and credentials. Type `q` and press Enter in the terminal to close the demo and discard the temporary database, including all changes. The [operator access contract](docs/telemetry-contract.md#signed-in-operator-api) lists permissions for all four roles.

### Try the escalation simulation

Run `npm.cmd --prefix backend run demo:escalation` for a separate [two-account exercise](backend/README.md#rehearse-officer-escalation). Choose different temporary passwords and sign in as `officer` and `viewer` in separate browser profiles. The Viewer starts with an empty list. As Officer, open **Canal inlet → Review officer actions**, acknowledge the alert, select **Review simulated escalation**, enter a private reason and choose **Escalate to Viewer**. Refresh the Viewer overview and open Canal inlet to see the shared reading. No message or dispatch leaves the demo.

## Plan the field prototype

The [Design 3 parts list](docs/hardware/README.md) includes public price references, monthly costs and a supplier checklist. Review the [power and signal diagrams](docs/hardware/wiring.md) before selecting a board revision. Run `node contracts/evaluation/parts.mjs` for the provisional estimate. Physical compatibility and delivered prices remain open.

## Compare Design 3 and rehearse the first-use trial

After installing the contract dependencies, run these commands from the repository root.

```powershell
node contracts/evaluation/compare.mjs
node contracts/evaluation/compare.mjs --input contracts/evaluation/example.json
node contracts/evaluation/compare.mjs --costs contracts/evaluation/costs.json
```

The [Chapter 3 comparison](docs/chapter-3-comparison.md) reproduces the design ranking and ten sensitivity runs, projects data use from the compact fixtures and identifies missing measurements. The example exercises changed costs, power and timing with simulated values. The [cost worksheet](contracts/evaluation/README.md#cost-one-installation) keeps monthly fees separate from the prototype. The [facilitator guide](contracts/evaluation/README.md#time-the-first-use-task) explains how to time the Officer priority task on desktop or phone and retain anonymous results locally.

## Verify the software

After the three `npm.cmd --prefix ... ci` installs above, run every software check from the repository root:

```powershell
$env:ATLAG_ZIG = 'C:/path/to/zig.exe'
node scripts/verify.mjs --browser
```

The [verification command](scripts/verify.mjs) runs the documentation, contract, simulator, dashboard build, edge host, firmware rule, ML metadata and backend checks. Independent checks run together. Each log prints when its check finishes, followed by a summary. A failed check gives a nonzero exit code. Allow about two minutes with `--browser`.

| Option | Effect |
|---|---|
| `--browser` | Include the desktop and phone workflows. Needs Microsoft Edge. |
| `--training` | Also train on artificial patches and check the practice model. Needs the [ML environment](edge/ml/README.md#train-and-export). |
| `--only rules,contracts` | Run selected checks. `--list` prints the names. |
| `--strict` | Fail if a required tool is missing. Used by GitHub Actions. |

You need Node 24.11.1 and Python 3.12 with Pillow 12.3.0. The backend checks need OpenSSL and find the Git for Windows copy. The rule checks need Zig 0.14.1 on PATH or in `ATLAG_ZIG`. One way to get it is `python -m pip install ziglang==0.14.1`. A missing tool is listed as skipped with its reason. Board and field checks are always listed as skipped because they need equipment and separate procedures.

[GitHub Actions](.github/workflows/software-checks.yml) runs the same command with `--strict --browser` for each push and pull request to `main`, using synthetic inputs and no secrets. To include training, start the workflow manually and select the training option.

## Run the foundation checks

From the repository root, using Node.js 24.11.1 and npm 11.6.2 on Windows:

```powershell
npm.cmd --prefix contracts ci
npm.cmd --prefix contracts test
```

The suite checks the compact v1 payload, synthetic fixed-window observations and expected delivery outcomes. Every record in [the fixture set](contracts/fixtures/) belongs to a simulated installation. Its reference height is 50 cm. Each delivery scenario starts independently and specifies its own receipt timeline and review time.

See the [progress tracker](context/progress-tracker.md) for verified work and the [build plan](context/build-plan.md) for the next milestone.

The [edge software checks](edge/firmware/README.md) replay raw ultrasonic echoes and power intervals, then exercise the portable device decision rules against the shared dashboard fixtures.

The [local ingest checks](backend/README.md) run the persistent workstation queue against Express and PostgreSQL over HTTPS. They cover dropped acknowledgements, partial image delivery, concurrent duplicates and replay after relocation using synthetic data.

The [connected dashboard](dashboard/README.md#open-database-backed-history) displays simulated records from PostgreSQL. Its [end-to-end check](backend/README.md#enable-synthetic-reads) exercises queue replay, priority, dated evidence and contact recovery on desktop and phone. Try the [device simulator and map registration](dashboard/README.md#device-simulator) or run the [workstation training and INT8 export checks](edge/ml/README.md#train-and-export).
