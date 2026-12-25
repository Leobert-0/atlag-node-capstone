# Capstone demonstration

About 15 minutes on one Windows workstation with synthetic data. No hardware is needed. Say at the start that sites, readings and photos are simulated.

## Prepare

1. The day before, complete the [workstation setup](administrator-manual.md#set-up-a-workstation) and run `node scripts/verify.mjs --browser`. Keep the summary.
2. Close other heavy programs. Check the projector at 100% zoom. Street tiles need internet. The site list works without them.
3. Open three terminals in the repository root. Choose temporary passwords that you will not reuse.

## Sequence

| Minutes | Show | Point to make |
|---|---|---|
| 0–2 | The problem and Design 3 in the [Chapter 3 comparison](chapter-3-comparison.md) | One movable node reports blockage and water level. People decide on dispatch |
| 2–5 | `npm.cmd --prefix backend run demo:signin`, sign in as `officer`. Overview, then **Canal inlet** | The probe failed after Critical. The condition is Undetermined and the Critical alert stays open |
| 5–7 | **Review officer actions**. Add a note and acknowledge. Reload, then open History for SIM-01 | The action is stored with a name and time. The reading and alert do not change |
| 7–8 | **South inlet** and **West drain → Device health** | Battery saving, queued readings and suspended uploads are separate from the drainage condition |
| 8–9 | Narrow the window to phone width | The same priority, labels and time remain readable |
| 9–11 | Second terminal: `npm.cmd --prefix backend run demo:escalation`. Officer and Viewer in separate browser profiles | The Viewer sees nothing until the Officer shares the Critical alert |
| 11–13 | Third terminal: `npm.cmd --prefix backend run deploy:rehearse` | It upgrades, loses and restores a database in about 20 seconds. Explain `acknowledged_but_lost` |
| 13–15 | The [testing report](testing-report.md) | What is verified, what is open and what the field trial needs |

Type `q` and press Enter in each demo terminal when finished. The temporary accounts and records are removed.

## If something fails

| Problem | Alternative |
|---|---|
| No internet | Use the site list. Everything else works locally |
| A demo does not start | Read the message, close other demos and start it again. If it fails again, use `npm.cmd --prefix backend run demo`, which needs no sign-in |
| Escalation shows a stale reading | The sample becomes stale after 7.5 minutes. Restart that demo |
| Not enough time | Show Canal inlet, the acknowledgement and the testing report |

## Questions to expect

| Question | Answer |
|---|---|
| How accurate is the image model? | Not measured. The checks use artificial color patches. The study model needs authorized Atlag photos |
| Does it meet the 60-second target? | On the workstation, yes, including a simulated 18-second delay. LTE has not been tested |
| Does it dispatch anyone? | No. It ranks inspections and records officer actions |
| What happens without signal? | The device decides locally and queues readings. Replay was tested with simulated nodes and over USB |
| Is it ready to install? | No. It needs site permission, calibration, power and LTE trials, and decisions on accounts, retention and hosting |

The browser steps passed on [2026-12-25](../context/progress-tracker.md#validation-and-documentation--2026-12-25). The timing has not been rehearsed with a speaker.

The separate [ESP32-S3 demonstration](../README.md#try-the-physical-esp32-s3) needs the board and an operator. Rehearse it on its own.
