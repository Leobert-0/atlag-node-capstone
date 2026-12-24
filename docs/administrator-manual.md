# Administrator manual

For the project team that runs the simulation and prepares staging. Use the [user manual](user-manual.md) for the dashboard screens and the [deployment guide](deployment.md) for a server. Field operation is not approved.

## Set up a workstation

Install Node 24, Python 3.12 and Git for Windows. From the repository root:

```powershell
npm.cmd --prefix contracts ci
npm.cmd --prefix dashboard ci
npm.cmd --prefix backend ci
npm.cmd --prefix backend run demo:live
```

Choose separate passwords for `officer` and `administrator` on the first start. Open the printed address. Type `q` and press Enter to stop. Data stays in `$HOME/.atlag-capstone/simulation`. Keep that folder private and never copy it while the simulation runs.

| Command after `npm.cmd --prefix backend run` | Use |
|---|---|
| `demo` | Ten sites without sign-in. Discarded on exit |
| `demo:signin` | One account at a time on fixed examples. Discarded on exit |
| `demo:escalation` | Officer and Viewer exercise. Discarded on exit |
| `demo:live` | Continuous simulation that keeps its data |
| `dataset` | Photo labeling. See the [labeling guide](photo-labeling.md) |

## Manage accounts

1. Sign in as `administrator`. Under **Accounts**, select **Create an account**. Give each person their own username, role and an initial password of at least 12 characters.
2. Send the password privately and ask the person to change it.
3. To change a role or stop access, select the account, edit **Role** or **Access** and save. That person's sessions end at once.
4. Check **Recent changes** for the person, time and result. Passwords are never shown.

You cannot edit your own account there. If two administrators edit the same account, the second must refresh and try again. There is no forgotten-password reset. The team must first agree who may approve one and how identity is checked.

## Manage simulated sites

| Task | Steps | Check |
|---|---|---|
| Register a node | Select **Register a new node**, enter IDs, site, position, mount and reference height, ROI and datum references. Copy the device token when it appears, because it is shown once | The site appears as never seen until its first reading |
| Change warning levels | Select the installation, edit the percentages and choose **Save thresholds** | After the next reading, **Refresh registry** shows the configured and applied revisions as equal |
| Move a node | Open **Relocate this node**, use a new deployment ID and enter the new position and geometry | The old installation closes and keeps its history. The new one starts with no history or alert |

A changed threshold applies to later readings only. A real move also needs calibration, a new camera crop and written site permission.

## Care for data

- **Photos** expire 30 days after capture (**Provisional**). Use the [retention commands](../backend/README.md#exercise-retention-in-a-synthetic-database) to hold simulated evidence for an incident.
- **Backups** still contain expired photos. Give them an expiry and protect them like the original.
- **Restores** follow the [deployment guide](deployment.md#back-up-and-restore). Run cleanup before giving anyone access.
- **Study photos** need site permission first. Follow the [collection guide](collection/README.md).

## Recover from a failure

| Problem | Action |
|---|---|
| Dashboard shows Storage unavailable | Check PostgreSQL. The service reconnects by itself when the database returns |
| Service does not start | Run the [preflight](deployment.md#install) and correct each line marked `FAIL` |
| A device is offline | Check its last contact, power and signal. Its unsent readings arrive in order after reconnection |
| A device has contact but old readings | It is sending its backlog. Wait for the queue to reach zero |
| Configured and applied revisions differ | The device has not reported a reading with the new settings. Check contact before changing them again |
| Database damaged | Stop the service. Restore into a new folder. Keep the damaged copy |
| New release fails | [Roll back](deployment.md#upgrade-and-roll-back) to the point before the upgrade |
| Suspected leaked device token or password | Replace the token or disable the account, then review recent changes |

## Check the software

Run `node scripts/verify.mjs --browser` before saving or presenting a change. See [Verify the software](../README.md#verify-the-software). A skipped check has no result.

## Limits to explain to users

- All dashboard sites are simulated. No message leaves the workstation.
- There is no trained model for Atlag photos, calibrated water sensor, LTE link or battery result yet.
- Signed-in file export, forgotten-password recovery and external Critical notifications are off until the team decides on them.
- Open decisions are in the [software handoff](../context/progress-tracker.md#software-handoff). Requirement results are in the [testing report](testing-report.md).
