# Backend

The item 09 service accepts telemetry, [optional evidence reports](../docs/telemetry-contract.md#evidence-upload-status) and event JPEGs for registered nodes over HTTPS. The [migration](migrations/001_ingest.sql) records installation dates and geometry, measurement and receipt times, and a distinct per-node contact time. Its alert transition view follows device-held alert changes in trusted measurement order, including backfill.

## Run the synthetic integration checks

The [dataset checks](checks/dataset.test.mjs) use Python with Pillow 12.3.0 for synthetic originals and authenticated crops. See the [labeling guide](../docs/photo-labeling.md) for setup and optional LAN and training-input checks. The dataset launcher uses a dedicated PostgreSQL cluster and its own schema. The monitoring service does not serve dataset routes.

From the repository root, use Node 24, Python 3.12 on PATH and OpenSSL on PATH or set `OPENSSL_BIN` to the executable. On the tested Windows workstation:

```powershell
$env:OPENSSL_BIN = 'C:/Program Files/Git/usr/bin/openssl.exe'
npm.cmd --prefix backend ci
npm.cmd --prefix backend test
```

The suite creates a temporary PostgreSQL cluster and loopback TLS server on available ports, registers simulated devices, generates one-day test credentials and removes its temporary files on exit. It uses the shared six observations and the dashboard's generated JPEG. It exercises real commits, rollback, competing retries, relocation and cross-process queue recovery. The [root verification command](../README.md#verify-the-software) runs the same files as three parallel parts, `test:services`, `test:display` and `test:delayed`. Set `PYTHON` to select a different Python executable if needed.

### Compare History and CSV

For SW-08 run `node --test backend/checks/ingest.test.mjs` with the prerequisites above. The [comparison](checks/history-export.mjs) uses Python's standard CSV reader on the full synthetic export. It checks all 34 columns against the same [History filters](../docs/telemetry-contract.md#history-filters-and-csv) with repeated timestamps and a late observation after relocation. Run the browser-enabled npm suite to exercise the desktop and phone controls. Signed-in CSV requests remain forbidden.

## ESP32-S3 USB replay

Use the [bench board](../edge/firmware/README.md#esp32-s3-bench-firmware), Node 24, OpenSSL and the dependency installs from the root README. Close other serial clients first. From the repository root on the development PC run

```powershell
$env:PYTHON = 'D:\atlag-idf-bench\idf-env\Scripts\python.exe'
npm.cmd --prefix backend run demo:board -- COM5
```

The dashboard shows **ESP32-S3 USB bench** as one synthetic installation. Its clock starts at the final fixture timestamp. Expect 24.5 cm, a Maintenance Alert condition and a held Critical alert. There is no stream after the batch. The readings age normally. Type `q` and press Enter to stop and discard the temporary cluster.

The [launcher](board-demo.mjs) registers a temporary simulated node, runs a restricted HTTPS ingest listener on loopback and supplies the local [USB relay](../edge/firmware/tools/board_relay.py) with a temporary token and trusted certificate. The relay checks the actual bytes against the six shared records before uploading and verifies the returned digest. It has no camera commands. The dashboard uses synthetic receipt and contact times. This test cannot establish network performance or latency.

For a repeatable physical test, set `$env:ATLAG_BOARD_PORT = 'COM5'` and run `node --test backend/checks/board.test.mjs` in the same terminal. The test withholds a receipt, tries invalid acknowledgements, restarts the board, compares the pending bytes, completes the batch and repeats it. Expect six unique observations, two transitions, no images and no field nodes. Remove the environment setting with `Remove-Item Env:ATLAG_BOARD_PORT` when finished. Without it the normal backend suite skips this hardware test.

To include [watchdog recovery](../edge/firmware/README.md#test-watchdog-recovery) on bench versions 0.7 through 0.9, run the following from the repository root. This deliberately stalls the firmware once during the first pass. Keep USB connected. The host waits for an automatic reboot with three records pending, compares the Critical bytes and checks the duplicate receipt before advancing. The interactive dashboard demo never requests a stall.

```powershell
$env:PYTHON = 'D:\atlag-idf-bench\idf-env\Scripts\python.exe'
$env:ATLAG_BOARD_PORT = 'COM5'
$env:ATLAG_BOARD_WATCHDOG = '1'
try {
    node --test backend/checks/board.test.mjs
} finally {
    Remove-Item Env:ATLAG_BOARD_PORT, Env:ATLAG_BOARD_WATCHDOG
}
```

For an [operator-controlled power test](../edge/firmware/README.md#test-usb-power-interruption) on 0.9.0-bench, set `ATLAG_BOARD_POWER_CUT=1` in place of the watchdog option. The first replay allows up to 15 minutes for the port to disappear and return. The relay checks every pending body before acknowledging the retried Critical record. Both options are disabled during the interactive dashboard demo.

## Continuous workstation simulation

Run `npm.cmd --prefix backend run demo:live` after the root README installs. The [launcher](workstation-demo.mjs) serves a signed-in dashboard on loopback HTTP and uses a separate loopback HTTPS device listener. The local simulator pins the temporary certificate generated at startup. Use `OPENSSL_BIN` if OpenSSL is outside PATH and the standard Git for Windows installation. Relaunch before the 30-day development certificate expires.

The first run prompts for two different passwords, each at least 12 characters and at most 512 bytes. The two accounts and the initial registry are created in one transaction. Subsequent starts reuse them. Choose the account name to change your own password. The [password route](../docs/telemetry-contract.md#signed-in-operator-api) rechecks the current password and invalidates prior sessions. Use demo-only credentials and synthetic notes. The sign-in cookie uses the loopback host, so use separate browser profiles if comparing signed-in demos on different ports.

The cluster lives in `$HOME/.atlag-capstone/simulation` outside the repository. Treat the entire directory as private. It includes `pg`, the cluster key and a PostgreSQL log. Keep them together. Stop with `q` before moving or backing up the directory. Only one process can own this database. A missing key or incompatible cluster stops startup. The dashboard build and temporary TLS files are removed after shutdown. The database and simulation progress remain. Sessions expire on wall time. This mode is for the local workstation only.

The [feed](simulation-feed.mjs) uses the shared six records and a [recovery sequence](../contracts/fixtures/replay-tail.json). Three sites replay changing levels and faults. Seven repeat steady clear readings. SIM-02 and SIM-03 have usable event imagery during escalation. A pass every five seconds sends due records in order, up to 24 per node. The next timestamp advances by the recorded 2, 5 or 15 minutes. After a stop, missed simulated cycles arrive as backlog with the original scheduled times. The cursor advances after matching telemetry, evidence status and any required image receipt. The cameras declare pending before sending the JPEG. Other cycles explicitly declare no photo. A failed delivery retries on a later pass with the same identity. This exercises deterministic replay separately from the [edge queue](../edge/firmware/README.md#workstation-outbox).

The [simulated producer](simulation-monitor.mjs) runs the portable C++ rules through the bundled WebAssembly adapter. It requests the revision effective at each scheduled measurement over device-authenticated HTTPS. The [settings contract](../docs/telemetry-contract.md#signed-in-actions-and-settings) defines the independent applied revision. Replaying earlier backlog uses the earlier thresholds. Pending frames keep their original identity and revision through a restart or relocation.

Registrations in `demo:live` use a per-node token derived from the private cluster key. The simulator discovers new active installations on its next pass. Newly registered or relocated nodes replay a steady 30 cm Clear input using the site's own reference height, coordinates and fresh water history. These fixtures start with whole-second timestamps at or after installation. Raw probe distances, calibration and camera inference remain outside this simulation. Older manually provisioned nodes with independent credentials retain their external source.

On startup the launcher upgrades existing cursors to one per deployment. It restores rule history from trusted earlier inputs and their recorded revisions. Only pending frames can finish delivery for a closed deployment. An older unversioned replay uses the original defaults for reconstruction and remains unreported in History. Health and JPEG expiry checks run every minute. History and audit rows persist, so monitor disk space on long runs.

The continuous replay reports one upload per sample with zero earlier readings pending. Its cursor waits for the previous receipt. The disposable signed-in demo and the [delivery timelines](../contracts/fixtures/delivery.json) exercise batching, suspension and unknown counts. The [health scheduler](health-scheduler.mjs) runs independently of the replay loop and the browser.

## Simulate Critical notifications

The [notification worker](critical-notifications.mjs) runs in `demo:signin`, `demo:live` and the standalone service with signed-in reads. Its only destination is a local PostgreSQL table. It has no external delivery channel or recipient settings. The [eligibility rules](../docs/telemetry-contract.md#simulated-critical-notifications) use the device's current condition and held alert. The worker can continue while the browser is closed.

Run `npm.cmd --prefix backend run demo:signin` and open **Canal inlet → Alert history → Simulated Critical notifications** as Officer. The seeded example replays a temporary failure and a successful retry five simulated seconds later. In `demo:live`, fresh Critical readings use the one-second worker. A delivery time measures the interval from telemetry receipt to the simulated inbox. Check the alert display timer separately.

From the root, run `node --test backend/checks/critical-notifications.test.mjs` for deterministic failures, a lost confirmation, a PostgreSQL restart, concurrent retries, backfill and retirement. The [HTTPS check](checks/ingest.test.mjs) verifies that notification retries leave the original device receipt unchanged. The [browser check](checks/alert-display.test.mjs) measures simulated delivery separately from dashboard latency.

## Rehearse Officer escalation

From the root, run `npm.cmd --prefix backend run demo:escalation`. This disposable simulation uses [migration 011](migrations/011_simulated_escalation.sql). Apply it to existing databases with the regular migration command before upgrading the service. The launcher grants its own temporary reader access to the scoped view. The standalone service and other demos keep escalation disabled.

1. Enter distinct temporary passwords of at least 12 characters each for `officer` and `viewer`. In unattended tests use `ATLAG_NEW_PASSWORD` and `ATLAG_VIEWER_PASSWORD`. Open the printed loopback address in separate browser profiles.
2. Check that the Viewer sees no tasks. As Officer, review **Canal inlet → Alert history**. The sample clock starts at 10:25 PHT, five minutes after Critical observation 000004. This exercise stops before the next probe fault. The sample becomes stale at 10:32:30 PHT. Restart the demo to repeat the exercise.
3. Acknowledge the alert. Refresh the Viewer page and check it is still empty. Select **Review simulated escalation**, enter a synthetic reason and confirm **Escalate to Viewer**. Add a separate follow-up note. Both actions appear in Officer History beside the reviewed reading.
4. Refresh the Viewer overview. Open Canal inlet and check that only the Critical reading appears. Officer names, reasons, notes, notifications and images stay private. Type `q` and press Enter to discard the database.

The [API exercise](checks/escalation.mjs) runs with `node --test backend/checks/ingest.test.mjs`. For the [two-browser exercise](checks/alert-display.test.mjs), set `ATLAG_BROWSER_CHECK=1` with the same prerequisites as the [timing check](#measure-alert-display-time) and run `node --test --test-name-pattern="SW-05" backend/checks/alert-display.test.mjs`. The [provisional rules](../docs/telemetry-contract.md#simulated-officer-escalation) require team confirmation before field use.

## Run the local ingest service

For staging, follow the [deployment guide](../docs/deployment.md). Its installer applies the migrations and all grants listed in this file.

Supply `DATABASE_URL` for a dedicated PostgreSQL database, plus `TLS_CERT_FILE` and `TLS_KEY_FILE` for a certificate and its private key. Run `npm.cmd --prefix backend run migrate` with a database role able to install `btree_gist`. Use a separate role for the listener. The [integration test](checks/ingest.test.mjs) contains the exercised grants, including a column-level update grant for the deployment row lock and metadata-only reads on the evidence table. Keep the database, SSL key and plaintext credentials private.

For SW-01, run `npm.cmd --prefix backend ci` to refresh the locally packaged contract, apply [migration 007](migrations/007_evidence_reports.sql) and grant `SELECT, INSERT ON evidence_reports` to the device-ingest role. Apply [migration 008](migrations/008_applied_settings.sql) and grant the ingest role `SELECT ON simulation_revisions` for SW-02. The simulation launchers apply migrations automatically. The existing read views continue to restrict access to simulated deployments.

For SW-03, apply [migration 009](migrations/009_device_health.sql) and grant the configured reader `SELECT, INSERT ON demo_health_events`. This also applies to existing signed-in services. The [optional delivery reports](../docs/telemetry-contract.md#upload-plans-and-queued-readings) use the existing observation grants.

For SW-04, apply [migration 010](migrations/010_critical_notifications.sql) before starting the service. Replace the example roles below with the configured logins. The standalone service runs its simulation worker on the ingest pool when `OPERATOR_DATABASE_URL` is set. A standalone ingest process without the worker needs only the first of these grants. The launcher configures its own roles.

```sql
GRANT SELECT, INSERT, UPDATE(ended_at) ON critical_notifications TO device_ingest;
GRANT UPDATE(status, next_attempt_at, cancelled_reason) ON critical_notifications TO device_ingest;
GRANT SELECT, INSERT ON notification_attempts, simulated_deliveries TO device_ingest;
```

For a fresh fixture database, set `DEMO_DEVICE_TOKEN` to a random 32-byte base64url token and run `npm.cmd --prefix backend run register:demo` once. The command registers SIM-01 / DEMO-A, stores the token digest and rejects an existing registration. Run `npm.cmd --prefix backend start`. The HTTPS listener binds to 127.0.0.1 on port 8443, overridable with `PORT`. Send the device token as a Bearer credential. The exact paths, headers and acknowledgement fields are in the [telemetry contract](../docs/telemetry-contract.md).

**Provisional storage choice.** For bounded synthetic JPEGs, a private PostgreSQL `bytea` column keeps bytes and metadata in one durable write. Field-image retention, incident exceptions, protected operator access and the eventual deployment storage choice remain open.

## Exercise retention in a synthetic database

The [SW-07 checks](checks/retention.test.mjs) run with `node --test backend/checks/retention.test.mjs` from the root using the [integration prerequisites](#run-the-synthetic-integration-checks). The test copies a stopped, disposable PostgreSQL cluster with synthetic JPEGs into a second temporary directory. Both directories are removed at teardown.

Apply migrations through [013](migrations/013_simulated_retention.sql) with `npm.cmd --prefix backend run migrate` as the owner of the dedicated simulation database. Existing maintenance accounts need access to the new view for both purge and final release. The live workstation launcher migrates automatically and runs cleanup separately from its telemetry loop.

For the standalone service, grant the following privileges to a separate trusted cleanup login in the same simulation database. Replace `demo_cleanup` with the configured role. Keep these grants separate from the dashboard and device logins.

```sql
GRANT SELECT(evidence_ref,captured_at), UPDATE(jpeg,removed_at)
  ON simulated_purge_candidates TO demo_cleanup;
GRANT INSERT(evidence_ref,action,recorded_at)
  ON evidence_retention_events TO demo_cleanup;
```

Supply that connection in `DEMO_RETENTION_DATABASE_URL` and set `DEMO_RETENTION_SCHEDULE=1` to enable the worker with `npm.cmd --prefix backend start`. By default the standalone service leaves it off. A startup sweep must succeed before the listener opens. Later sweeps run every minute, skip overlap and retry on the next tick after a failure. The worker can update unheld simulation rows through the view. The service checks the 720-hour deadline. The restricted login cannot read JPEGs or manage holds.

For one-time operations, the maintenance CLI uses `DEMO_RETENTION_DATABASE_URL` independently of scheduling. Use a separate authorized simulation maintenance connection for holds and releases. The cleanup grants above cover purge only.

```powershell
npm.cmd --prefix backend run retention:demo -- hold <evidence-uuid> <opaque-incident-id>
npm.cmd --prefix backend run retention:demo -- release <evidence-uuid> <opaque-incident-id>
npm.cmd --prefix backend run retention:demo -- purge
```

The brackets denote arguments to replace. Put holds on simulated images before their **Provisional** 720-hour capture deadline. Multiple incidents may be open. Purge clears eligible simulated JPEG bytes and records the time, evidence reference and database actor atomically. Releasing the last hold on an expired image clears its bytes in the same transaction. Zero changed rows means no eligible record changed. A hold preserves the stored image while normal read references still expire.

For a restore rehearsal, keep the restored simulation isolated, check its clock and compare holds and releases with records made since the backup. Run migrations and cleanup before reopening access. Verify expired references are absent from History and CSV, old image URLs return 404 and held bytes survive only until final release. Database cleanup leaves earlier backups, transaction logs and [training exports](../docs/photo-labeling.md#private-storage-and-retention) under their own retention procedures. Backup expiry, incident authority, private review and production policy remain **Open**.

## Enable synthetic reads

### Signed-in operator service

For the disposable local demonstration run `npm.cmd --prefix backend run demo:signin`. It starts a loopback server and a temporary PostgreSQL database with simulated records, prompts for the selected account's password and discards the account on normal shutdown. The separate HTTPS service supports the same operator API with a persistent database.

For SW-06, run `npm.cmd --prefix backend run migrate` with the database owner's `DATABASE_URL` for an existing simulation database. [Migration 012](migrations/012_account_audit.sql) checks existing and new account and password audit entries. The workstation launchers apply migrations automatically. The [account exercise](checks/accounts.mjs) runs with `node --test backend/checks/ingest.test.mjs` from the repository root using the [synthetic check prerequisites](#run-the-synthetic-integration-checks). It uses disposable accounts and requires no board. Forgotten-password recovery stays disabled.

1. Apply migrations with the database owner. Use `npm.cmd --prefix backend run provision:operator -- officer Officer` with the provisioning connection in `DATABASE_URL`. The CLI prompts for a password with input hidden. For unattended tests it accepts `ATLAG_NEW_PASSWORD` from the environment. An existing username causes the insert to fail.
2. For the HTTP service, set `DATABASE_URL` to the device-ingest connection and `OPERATOR_DATABASE_URL` to a separate restricted login for the same database. Omit `DEMO_READ_DATABASE_URL`. Grant the operator login the following privileges, replacing `operator_web` with its database role:

   ```sql
   GRANT SELECT ON demo_deployments, demo_observations, demo_alert_transitions,
       demo_evidence, operator_simulated_images, operator_accounts TO operator_web;
   GRANT SELECT, INSERT, DELETE ON operator_sessions TO operator_web;
   GRANT SELECT, INSERT ON demo_health_events TO operator_web;
   GRANT SELECT ON demo_critical_notifications TO operator_web;
   GRANT UPDATE(salt, scrypt_v1, version) ON operator_accounts TO operator_web;
   GRANT INSERT ON operator_accounts, simulation_nodes, site_thresholds TO operator_web;
   GRANT SELECT, UPDATE(role, enabled, version) ON managed_accounts TO operator_web;
   GRANT SELECT, INSERT, UPDATE(end_at) ON simulation_sites TO operator_web;
   GRANT SELECT ON simulation_settings TO operator_web;
   GRANT SELECT, INSERT ON officer_actions, administration_events TO operator_web;
   ```

3. Grant the device-ingest login `SELECT ON simulation_settings, simulation_revisions` in addition to the ingest grants. Build the dashboard with `VITE_OPERATOR_SESSION=1` and `npm.cmd --prefix dashboard run build`. Set `OPERATOR_DASHBOARD_DIR` to the absolute path of the resulting `dashboard/dist`. Supply the existing TLS key/certificate settings and run `npm.cmd --prefix backend start`. Load the dashboard from that HTTPS origin. Use a dedicated simulation database for these accounts and deployments.

Passwords use salted scrypt with N=32768, r=8 and p=3. The service stores session-token digests in PostgreSQL. A password, role or enabled-status change invalidates prior sessions. The provisional lifetime is eight hours. Each sign-in attempt counts toward a single-process limit of 20 per source address per minute, with at most four concurrent password checks. Field provisioning, account recovery, external deployment and the final session policy remain Open. [OWASP password-storage parameters](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html#scrypt) · [OWASP session management](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html).

### Public fixture service

The [workstation demo](../README.md#run-the-ten-node-demo-without-a-device) starts a temporary database and a read-only loopback dashboard with ten synthetic installations. The steps below apply to an existing backend database.

Run the migrations, then set `DEMO_READ_DATABASE_URL` to a separate login for the same database before starting the service. Without that setting the listener serves device ingest only. Give the demo login the following grants (replace `demo_reader` with its name):

```sql
GRANT SELECT ON demo_deployments, demo_observations, demo_alert_transitions, demo_evidence TO demo_reader;
GRANT SELECT, INSERT ON demo_health_events TO demo_reader;
```

The read views select registered simulations and evidence metadata. The browser supplies no device token. Read routes cover overview, registry, active deployment detail and history/CSV. The backend calculates contact and freshness on request. A scheduler also records changes at startup and every minute. See the [read contract](../docs/telemetry-contract.md#synthetic-read-api) for route names, filters, ordering, alert duration and expiry.

To exercise the full queue-to-screen path on Windows with Microsoft Edge installed, run the following from the repository root. The test starts Vite and PostgreSQL on temporary ports and uses the pinned Playwright CLI:

```powershell
npm.cmd --prefix dashboard ci
$env:OPENSSL_BIN = 'C:/Program Files/Git/usr/bin/openssl.exe'
$env:ATLAG_BROWSER_CHECK = '1'
npm.cmd --prefix backend test
```

For the optional configuration replay, also set `$env:ATLAG_ZIG` to the full path of Zig 0.14.1's executable before running the tests. The [operator checks](checks/operator-access.mjs) compile the host C++ adapter once and run the same 60% trace with two versions fetched over the device API. An omitted variable skips this C++ comparison. All device and account credentials belong to the temporary test database.

## Exercise sustained load and recovery

For SW-13, run the following from the repository root with the [integration prerequisites](#run-the-synthetic-integration-checks). It takes about a minute and needs no board or browser.

```powershell
npm.cmd --prefix backend run reliability -- --seconds 60 --interval 125
```

The [exercise](checks/reliability.mjs) starts the real [service](server.mjs) in its own process with a temporary PostgreSQL cluster. Twelve simulated nodes each send a reading every 125 ms, with images for eligible events. Officer, Maintenance and Viewer sessions read at the same time.

1. Every tenth reading loses its reply after the server commits it. The node sends it again.
2. Three nodes lose contact for half the run and then send their backlog in order. One of them moves to a new installation while offline.
3. PostgreSQL stops while the backlog is draining. The stopped cluster is copied as a backup, then restarted on the same port. The service process stays up and returns 503 until the database answers.
4. The stored readings, receipt order, alert transitions, image bytes and live counts are compared with the input trace. The backup is then opened and checked.

The JSON report separates connected delivery, backlog recovery, operator reads and database statement times. Add `--output <file>` to save it to a new file. Use `--nodes`, `--seconds` and `--interval` to change the load. Close other heavy programs before recording timings. The backend suite includes a 25-second version.

**A backup alone can lose acknowledged readings.** A node deletes a reading once the server acknowledges it. Restoring an older copy therefore loses everything acknowledged after that copy. The report counts these readings. [Continuous archiving](../docs/deployment.md#back-up-and-restore) shortens this gap and is needed before field data.

## Measure alert display time

With the same dependencies, OpenSSL and Edge installed, run the [item 11 check](checks/alert-display.test.mjs) from the repository root. The browser-enabled backend suite also includes this test.

```powershell
$env:ATLAG_BROWSER_CHECK = '1'
node --test backend/checks/alert-display.test.mjs
```

The first test creates a temporary database and signs in as an Officer. One of ten simulated installations runs the first five [shared observations](../contracts/fixtures/observations.json) through the compiled firmware rules on the workstation. The measurement clock preserves the fixture intervals and ends at test setup. Decision, receipt and browser timing use the workstation clock. No USB device or existing simulation database is needed.

For Warning and Critical, the output gives decision and PostgreSQL receipt times in UTC, followed by elapsed milliseconds from the decision to the HTTPS acknowledgement of the status report following telemetry and to the first browser check that sees each badge inside the viewport. The desktop task and phone detail checks use real timers without a manual refresh. The separate recovery test advances the browser clock. These loopback results exclude sensing, physical display response, LTE and field power policy.

The second test uses the replay feed's camera profile and three separate browser sessions. An Officer and a Maintenance user open the same deployment. A Viewer watches Overview. The test holds the Critical message for 18 seconds before sending it over HTTPS. This deliberate delay crosses a dashboard refresh interval and counts toward the 60-second target. The acknowledgement time includes the delay. The delay is a synthetic test input. Radio performance remains Open.

Both JPEGs follow their alerts. In this test each simulated shutter time precedes its measurement by two seconds. The dashboard and PostgreSQL must preserve that time even after retry. The Warning shows pending while the Critical upload is explicitly reported failed before late delivery. The test uploads the Critical image twice and interrupts one image read for each authorized account. It checks that the earlier capture stays dated, the new photo can be retried independently and Viewer access stays restricted to Critical with no image access. To run only this scenario with the same environment, use `node --test --test-name-pattern="delayed telemetry" backend/checks/alert-display.test.mjs`.
