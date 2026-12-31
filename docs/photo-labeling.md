# Photo labeling on a shared network

Build item 06 gives the research team a private photo library. One Windows computer hosts it. Reviewers open the same HTTPS address on their own devices. Monitoring accounts, simulated nodes and study records stay separate. No ESP32 or cloud upload is needed.

## Start the host

Use Node 24, Python 3.12 and Git for Windows with OpenSSL. Run these commands once in PowerShell from the repository root on a fresh checkout. An existing [training environment](../edge/ml/README.md#train-and-export) already includes Pillow.

```powershell
npm.cmd --prefix contracts ci
npm.cmd --prefix dashboard ci
npm.cmd --prefix backend ci
python -m venv edge/ml/.venv
edge/ml/.venv/Scripts/python.exe -m pip install pillow==12.3.0
```

The server looks for the ML virtual environment before trying Python on PATH. Set `ATLAG_IMAGE_PYTHON` to override the interpreter or `OPENSSL_BIN` to specify OpenSSL.

On a trusted private network, run

```powershell
npm.cmd --prefix backend run dataset -- --lan
```

1. On first launch, choose a unique password of 12 or more characters for `administrator`. The prompt hides your input. Keep it private. The tool has no forgotten-password recovery.
2. If the host has several private network addresses, choose the Wi-Fi adapter's address from the list. For example, use `npm.cmd --prefix backend run dataset -- --lan 192.168.1.10` with your host's address.
3. Open the printed HTTPS URL on the host and the other devices on the same network. The port can change at each start. PostgreSQL stays on the host. This tool does not configure firewall rules or routers. Check network isolation and private network permissions if a peer cannot connect. Keep the service off public networks.
4. The default LAN certificate is self-signed and specific to the selected IP. For a synthetic rehearsal, compare its SHA-256 fingerprint on each client against the host terminal before entering credentials. If the browser cannot verify the certificate, use a certificate trusted by the devices. For real study data, supply a trusted certificate covering the selected IP using `TLS_CERT_FILE` and `TLS_KEY_FILE` on the host. Never share a private key. The generated certificate lasts 90 days. To renew it, stop the service, move the matching lan-IP .crt and .key pair into protected storage and restart. Verify the new fingerprint.
5. Keep the terminal running. Type `q` and press Enter to stop. Relaunch with the same command to resume work. For a rehearsal on the host alone, omit `-- --lan` to use the loopback address.

## Run the first session

Follow the [site decision checklist](collection/README.md#decide-whether-to-collect) before the first visit and each later batch. The workspace accepts a permission reference as a declaration. The custodian checks the signed terms and keeps the three registers outside Git.

1. As administrator, open **Reviewers** and create a separate account for each person. Use opaque IDs such as `reviewer-01` and distinct temporary passwords. Give each person their own credentials privately. They can change the password from the account menu. Disable accounts when access ends. Reviewers have access to the review crops in both collections. Restrict membership to people authorized for the entire library.
2. Start in **Practice**. Use a generated image such as [the demo JPEG](../dashboard/public/evidence-demo.jpg) to rehearse a disagreement. Use **Atlag study** only after agreeing site permissions, framing, handling and deletion terms. Reviewers must select the same collection as the importer. The workspace opens in Practice after sign-in.
3. Under **Library → Import photos**, select a batch from one session. Use opaque site, deployment, session, permission and ROI codes. Record the actual Philippine capture time for each original. Copy the first time only when the other photos have that same time. Choose **Handheld reference** or **Installed camera**. Split batches if conditions or camera settings change.
4. Use opaque JPEG or PNG images up to 16 MiB and 32 megapixels each. Use the full frame only if the whole frame is the approved region of interest. For a crop, enter integer pixels on the upright photo. Right and bottom are exclusive. Use a new ROI version for a change in site, deployment, dimensions or framing. The upload preserves original bytes, including any EXIF location data. Check privacy before import. Reviewers see a resized JPEG crop without source metadata.
5. Imports commit one photo at a time. Correct failed items and retry them. Exact SHA-256 matches are rejected across both collections. The **Check quality** filter surfaces possible duplicates and exposure issues. Compare suggested pairs and remove unwanted originals before review. A difference hash within four bits, mean grayscale below 35 or above 225, and standard deviation below 12 are **Provisional** hints. They never determine a class. Human near-duplicate and image quality checks remain necessary. See [Compare possible duplicates](#compare-possible-duplicates).
6. On separate devices, choose **Start review**. Each person selects one label and saves before moving on. Keys 1 through 4 also select labels. The first two decisions are independent and locked. A match completes the photo. If they differ, a third person selects **Resolve** in the queue filter, inspects the same crop and saves the final decision. The original reviewers cannot resolve their own pair. Refresh the library to see new work from another device. Follow the [labeling protocol](edge-ai-spec.md#labeling-protocol).
7. The administrator can inspect both labels, final decisions and agreement. Completed study photos advance the three class counters. Unassessable photos are counted separately. Review handheld and installed-camera results separately during evaluation.

## Compare possible duplicates

Each photo shows at most one suggestion, the closest earlier photo in the same collection. Open it as administrator from **Library → Check quality** and choose **Compare possible duplicate**.

| What you see | Action |
|---|---|
| The same moment, a burst frame or a re-saved copy | Keep the better original and use **Delete photo** on the other |
| The same waste and water from another moment or visit | **Keep together**. Their whole sessions, or sites with a site split, go to the same split |
| The same fixed view with changed waste or water | **Different scenes** |

A fixed camera produces many similar frames, so a suggestion alone never moves a photo. A pair with no decision is exported as `UNREVIEWED`. Only the closest earlier photo is suggested, so also check bursts and repeated visits by eye.

## Read the dataset report

**Report** covers the selected collection. It shows completeness by status and session, class totals with the sessions behind them, gaps by site, camera source, lighting, weather and water context, initial agreement, compared duplicates and quality flags. Agreement uses the first two labels, including Unassessable. Kappa adjusts for matches expected by chance. A dash means that no value can be calculated. The study report also counts photos still needed for 600 per class. The agreement level the study will accept is **Open**.

## Export a reviewed dataset

Open **Export** as administrator. Verify the originals and near duplicates before confirming. Only complete study reviews are included. A change in completed photos requires another confirmation. The tool creates a fresh folder under `$HOME/.atlag-capstone/dataset/exports` with the original files under their SHA-256 names in `images/`, plus `originals.csv`, `rois.json` and `release.json`.

Each release gets its own dataset version. A failed export can skip a number. `release.json` records that version, SHA-256 digests of the CSV and ROI file, crop definitions with their site and image size, reviewed pairs, quality flags and the report at that moment. Treat a release as fixed. Export again after any change.

Before preparing a split, the review lead can [record the reason for each final Unassessable decision](../edge/ml/README.md#record-quality-rejections) in a separate private log. The workspace exports labels and automated flags. The review lead supplies the reasons.

Use the displayed folder name in place of `study-…`. Run from the repository root.

```powershell
$release = Join-Path $HOME '.atlag-capstone/dataset/exports/study-…'
python edge/ml/prepare_manifest.py "$release/originals.csv" "$release/split.json" --dataset "$release/release.json" --group-by session --seed 1
```

The tool stops if the CSV or crop definitions changed since export. Check `unreviewed_across_splits` in its output. Compare those pairs and export again before training.

Keep at least three assessable session groups and check all three classes in both training and validation. The CSV includes unassessable examples for evaluating rejection. Follow [Train and export](../edge/ml/README.md#train-and-export) with the new paths. The **Model results** panel opens a training report or a saved prediction evaluation JSON locally in the browser. A successful export establishes neither model performance nor field readiness.

## Private storage and retention

The host stores the database, cluster credentials, TLS material and exports in `$HOME/.atlag-capstone/dataset`, outside Git. Protect the host account and disk, including backups. Stop the service before backup. Do not share this directory. The browser receives previews only. Administrators with host access can read the exported originals.

**Delete photo** permanently removes the database entry, preview and associated reviews after confirmation. The tool records the deletion event. Exports, original source files, PostgreSQL recovery data and backups have separate lifecycles. Purge those copies under the approved retention procedure. There is no automated training-image expiry. The monitoring service's retention job does not cover this workspace.

The [synthetic deletion exercise](../backend/checks/dataset.test.mjs) checks the deleted preview, the stale export request and a new export. Earlier exports still contain the original. When reviewing a deletion, identify affected exports by the image ID in each private `originals.csv` and the corresponding hash in `images/`. Include derived training copies and backups in the review. Keep the identifiers and paths private. Training-copy retention and disposal authority remain **Open**.

## Reproduce the synthetic checks

For the optional training input check, install the [ML requirements](../edge/ml/requirements.txt) in the ML environment and set `$env:ATLAG_CHECK_TRAINING_INPUTS='1'`. This checks that the prepared train and validation crops load as 96 × 96 RGB tensors.

Run `node --test backend/checks/dataset.test.mjs` after installation. Set `$env:ATLAG_BROWSER_CHECK='1'` for Edge desktop and phone layouts. Set `$env:ATLAG_DATASET_LAN_TEST='1'` only on a trusted network with one private interface to exercise a temporary HTTPS listener. The automated clients run on the host. Verify a second physical device separately by signing in with another reviewer account, labeling the same practice photo and checking the saved pair on the host.
