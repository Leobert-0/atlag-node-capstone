# Workstation evaluation

These item 15 tools use Node 24 and the [contract dependencies](../package-lock.json). Run commands from the repository root after `npm.cmd --prefix contracts ci`. The [validation plan](../../docs/validation-plan.md) defines the trials and [tracker](../../context/progress-tracker.md#requirement-coverage-before-the-device-arrives--2026-12-12) records their status.

## Reproduce the comparison

```powershell
node contracts/evaluation/compare.mjs
node contracts/evaluation/compare.mjs --input contracts/evaluation/example.json
npm.cmd --prefix contracts test
```

The first command reproduces the [checked-in comparison](../../docs/chapter-3-comparison.md). Tests check the published totals and the current compact serializer and JPEG against that report. The second command uses invented numbers to exercise a revised scenario. The example deliberately exceeds the 60-second target. Its main Design 3 score changes from 82.46 to 75.76.

For a later evaluation, prepare a separate JSON array in private storage. Use `node contracts/evaluation/compare.mjs --input private/evidence.json --output private/comparison.md`. The output path must be new. Omitting `--output` prints Markdown. Publish only the reviewed, de-identified summary.

Use one object per metric, following [the example](example.json). Supply a numeric `value`, evidence `date` (YYYY-MM-DD), opaque `ref` and positive integer sample count `n`. Keep the full procedure, observer code, time window, equipment, revisions, calculation, units and exclusions with the referenced evidence. Omit missing metrics. Use `synthetic` for every entry in a rehearsal. For actual records, use the sources below.

| Metric | Source | What to supply |
|---|---|---|
| `cost_php` | cost-record | Itemized total for one complete unit with mounting and power. Keep dated quotations and recurring data and hosting costs separately. |
| `performance`, `reliability`, `maintainability_scalability` | review | Team ratings from 1 through 5 using Table 3.13, with the rationale for each decision. |
| `load_wh_day`, `active_j`, `no_sun_hours` | bench or field | Average daily load including sleep, mean active-cycle energy excluding standby, and elapsed normal operation to exhaustion without solar input. For a stopped trial, report the observed lower bound separately and leave exhaustion time open. |
| `capture_inference_s`, `lte_session_s`, `wake_receipt_s` | bench or field | Mean seconds for each interval at normal cadence. Use synchronized clocks for receipt. |
| `inference_max_s`, `alert_max_s` | bench or field | Longest single inference and longest calculation-to-display delay among eligible connected Warning/Critical observations. Record outages and missing displays separately. |
| `telemetry_bytes`, `telemetry_max_bytes`, `jpeg_max_bytes` | bench or field | One representative Normal compact record, largest encoded body and largest event image in bytes. |
| `monthly_bytes` | bench or field | One node’s complete modem count for an identified month including overhead, replies and retries. Retain period and event counts. |

Only the first five criteria of Table 3.14 affect the ranking. A changed cost or daily load can change every design’s normalized score. Missing criteria retain the published assumptions in the revised scenario. Individual target checks leave the wider requirement open for review. An incomplete observation period or a missing alert cannot establish compliance.

## Cost one installation

The [blank cost file](costs.json) splits Table 2.11 into twelve purchase groups plus monthly mobile data and hosting. Keep supplier and client details in private storage.

```powershell
New-Item -ItemType Directory -Force private
if (!(Test-Path private/costs.json)) { Copy-Item contracts/evaluation/costs.json private/costs.json }
node contracts/evaluation/compare.mjs --costs private/costs.json
```

Use a fresh destination and preserve the blank template. Leave unknown amounts as `null`. Replace each known amount with an object like the following, using the total for the quantities needed for one prototype. This example is synthetic.

```json
{"php": 600.05, "basis": "quote", "date": "2026-12-12", "ref": "DEMO-01"}
```

Set the file's `source` to `synthetic` for rehearsals. Use `cost-record` for dated quotes and receipts, setting each line's `basis` to `quote` or `receipt`. Keep quantity, unit price, supplier and supporting details under each opaque reference. For a bundle, record its cost once and reference the same evidence for the included zero-cost lines. Enter monthly equivalents for the services.

The report withholds each incomplete total. A complete hardware list replaces the planning midpoint in the revised ranking. Its date is the latest hardware record date. A total containing a quotation stays marked as such. Monthly fees have their own total for client review. To include other metrics, add `--input private/evidence.json` and omit `cost_php` from that file.

## Time the first-use task

1. Run `npm.cmd --prefix dashboard run dev`. Prepare the standalone **Officer → Overview → High water** fixture on the test display. Keep it hidden during orientation. Use the same short orientation for every first-time operator. Keep the facilitator terminal and answer key out of view.
2. In a second terminal, run the command below with a fresh anonymous code, device type and actual CSS viewport. Rehearse with `synthetic`. For a real participant replace `synthetic` with `participant`. Use a different person for each first-use measurement. Use the same workstation for recording both layouts.
3. Ask the question shown in the terminal. Reveal the overview and press Enter together. Press Enter again at the first complete answer or when the attempt ends. Do not coach the participant or restart for a wrong answer. Record the site, condition and assistance. Select **No answer** for either missing part. The timer stops before scoring.
4. Review the summary for the selected source. It counts correct responses at or below 30 seconds and also reports unassisted successes. Wrong, late, assisted and incomplete attempts remain visible. The 30-second target concerns the participant’s answer. Check text contrast and labels separately.

```powershell
node contracts/evaluation/first-use.mjs record synthetic P001 phone 390x900
node contracts/evaluation/first-use.mjs record synthetic P002 desktop 1440x900
node contracts/evaluation/first-use.mjs summary synthetic
```

Each completed attempt creates one file under `private/first-use/officer-high-water-v1/<source>/`. The tool rejects repeated codes within that collection, including across layouts. Keep the directory access-controlled. Git ignores it. Preserve the session date, facilitator code, orientation, dashboard revision, deviations and any interrupted attempts in the private study log. Manual key presses introduce timing uncertainty. No names, free-form responses or images are needed by the tool.
