# Deployment preparation

**SW-14 · Items 09–13 and 15 · Synthetic staging only.** Hosting, domain, map provider, budget and field approval are **Open**. This guide prepares a staging server that the team can rehearse now. It does not authorize field data.

## Choices the team still needs to make

| Decision | What it affects |
|---|---|
| Hosting provider and region | Where images and accounts are stored, who administers the server, recurring cost for NFR-16 |
| Domain and certificate | `PUBLIC_HOST`, device trust and renewal |
| Map tiles | Public OpenStreetMap tiles suit light use. Check the provider's current terms and cost before a public launch |
| Managed or self-hosted PostgreSQL | Managed hosting should provide point-in-time recovery. Self-hosting can use the archive described below |
| Acceptable loss after a failure | How often the archive closes a segment and where the second copy lives |
| Backup expiry | SW-07 leaves this open. Backups keep images after the monitoring period |

## Layout

Use one server process per environment, each with its own database and logins.

| Part | Rule |
|---|---|
| Simulation and field data | Separate databases, role prefixes, passwords, backups and service processes. Never point the simulation service at the field database |
| Owner login | Installs and upgrades only. The service never receives it |
| `ingest` login | Device readings, settings and simulated notifications. Cannot read images or accounts |
| `operator` login | Signed-in dashboard through restricted views. Cannot read device credentials or raw tables |
| `cleanup` login | Clears expired simulated images. Cannot read them |
| Network | The service listens on 127.0.0.1. A reverse proxy on the same host must use HTTPS to reach it and pass the original `Host` header. Behind a proxy, all users share the limit of 20 sign-in attempts per minute |

The current operator views show simulated installations only. A field dashboard needs the role and retention decisions from SW-05 to SW-08 first.

## Configuration and secrets

Copy [staging.env.example](../backend/deploy/staging.env.example) outside the repository. Restrict the file to the account that runs the service. Keep the owner connection in a second file.

- Generate each password with `node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"`. Use a different one for each login and environment.
- To replace a login password, change it in the owner file, run the installer again, update the service file and restart.
- To replace a device token, store the new token on the node and its SHA-256 digest in `nodes.token_hash` together. Until both match, the node keeps its readings queued.
- Changing a dashboard password ends that user's sessions.
- Never commit either file, private keys, backups or logs.

## Install

Use Node 24 and PostgreSQL 18. Run from the repository root.

```powershell
npm.cmd --prefix contracts ci
npm.cmd --prefix dashboard ci
npm.cmd --prefix backend ci
$env:VITE_OPERATOR_SESSION = '1'
npm.cmd --prefix dashboard run build
Set-Location backend
node --env-file=C:/private/owner.env deploy/install.mjs
node --env-file=C:/private/owner.env provision-operator.mjs officer Officer
node --env-file=C:/private/staging.env deploy/preflight.mjs
node --env-file=C:/private/staging.env server.mjs
```

The installer applies migrations, creates the three logins, sets their grants and removes public access to the database. It can be repeated. The [preflight](../backend/deploy/preflight.mjs) checks required settings, the certificate, privileges, schema version and image cleanup. It prints check names and outcomes without values. Start the service only when every line says `OK`.

## Watch the service

| Check | Expected | Act when |
|---|---|---|
| `GET /v1/health` | 200 with `{"status":"ok"}` | 503 or no answer for two checks. The database or service is down |
| `node deploy/archive.mjs status` | Exit code 0 and a recent `last_archived_time` | Failed archiving means new readings have no second copy, and the disk can fill |
| Disk space | Room for the database, archive and one more base backup | Below 20% free (**Provisional**) |
| Preflight, daily | All `OK` | The certificate has less than 14 days left |

The service writes connection and startup errors to its error stream. It does not log requests. PostgreSQL logs failed statements without parameter values. Keep both logs private and set an expiry.

## Back up and restore

A node deletes a reading after the server acknowledges it. A nightly copy alone can lose a day of readings. [Continuous archiving](../backend/deploy/archive.mjs) reduces that to readings since the last archived segment, normally up to 60 seconds. Copy the archive and base backups to another machine. One disk failure can otherwise remove both.

Run these from `backend` with the owner file, for example `node --env-file=C:/private/owner.env deploy/archive.mjs status`. The account that runs PostgreSQL must be able to read and write the folders.

1. Run `enable <archive folder>` once and restart PostgreSQL.
2. Run `backup <data folder> <new backup folder>` on a schedule. The service keeps running.
3. To restore, run `prepare-restore <backup folder> <archive folder> <new folder>`. Start PostgreSQL on the `pg` folder inside it, then run `finish-restore`. Never restore over the damaged directory.
4. Follow the [retention restore steps](../backend/README.md#exercise-retention-in-a-synthetic-database) before reopening access, so expired images stay unavailable.
5. Enable archiving to a new folder and take a new base backup. A restored server starts with archiving off.

These commands need a PostgreSQL server on the same host. For managed hosting, use the provider's point-in-time recovery and repeat the same rehearsal.

## Upgrade and roll back

1. Read the new migrations. Test the release on staging first.
2. Take a base backup and create a named restore point with `SELECT pg_create_restore_point('before_upgrade')`.
3. Stop the service. Nodes keep readings queued while it is down.
4. Install the new release, run the installer, then the preflight, and start the service.
5. If the release fails, stop it and run `prepare-restore` with `before_upgrade` as the last argument. Start the previous release on that copy.

Migrations have no reverse scripts, so rollback means restoring. Readings acknowledged after the upgrade are absent from that copy and nodes no longer hold them. Decide on a rollback soon after an upgrade, before many readings arrive. Keep the failed database until the team has reviewed those readings.

## Rehearse

```powershell
npm.cmd --prefix backend run deploy:rehearse
```

The [rehearsal](../backend/checks/deployment.mjs) takes about 20 seconds in temporary folders with synthetic nodes. It installs the previous schema, sends readings, takes a backup while the service runs, upgrades, stops PostgreSQL abruptly, restores from the archive, continues the service and rolls back. It checks that simulation and field logins cannot open each other's database, and searches the service and database logs for passwords, tokens, sessions and image bytes.

It rolls back the schema and data. It does not start an older copy of the program, use a real certificate authority, or measure a hosted server.
