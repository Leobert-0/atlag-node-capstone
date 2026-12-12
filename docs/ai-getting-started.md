# Getting started with INT8 for Barangay Atlag

**The next step is permission to collect and label drainage photos in Barangay Atlag.** You can start a pilot with a smartphone before the ESP32-S3 arrives. The team can prepare the labeling rules and assign reviewers while waiting for permission.

## Which locations count?

Chapter 2, section 2.7.5, Dataset Description, specifies [original images from Barangay Atlag](edge-ai-spec.md#image-collection-and-provenance). You can use multiple authorized canals, culverts and other drainage sections within Atlag. The main source is the prototype camera at its fixed angle. Keep smartphone images identified as handheld references and evaluate the installed camera separately.

Photos from elsewhere that you have permission to use can help you practice labeling, test the software or prepare a clearly labeled demo. Keep them in a separate collection. Under the current plan, count only Atlag originals toward the 600 per class and use held-out Atlag photos for the reported test results. If you want to mix outside images into formal training, discuss that change with your adviser and document the revised method first.

## What INT8 means

The classifier looks at a fixed part of a drainage photo and estimates how much visible waste blocks the opening. The water probe measures level separately. The node combines the available readings to determine the condition.

We train the classifier on a computer. Then we convert its weights and intermediate values to 8-bit integers so the model can run with less memory on the ESP32-S3. This conversion is called **quantization**. The exported model is a `.tflite` file.

**Verified on the workstation** · A small CNN, MobileNetV1 and MobileNetV2 completed training and INT8 export using artificial color patches. We still need real images to learn how accurately the model recognizes waste in Atlag.

## Before the first photo session

Use the [collection guide and blank registers](collection/README.md) to prepare each request, document the site decision and rehearse the boundary cases. Keep completed records private.

- [ ] Get permission for each site and agree who can access the photos, how long to keep originals and crops, and how to delete them.
- [ ] Choose a repeatable camera angle and distance close to the planned installation. Mark the **region of interest (ROI)**, the part of the image reviewers will judge. Agree what counts as the visible opening.
- [ ] Assign two independent reviewers and a third person to resolve disagreements. Agree on examples near the 10% and 50% boundaries before labeling.
- [ ] Prepare private storage and a [photo log using the project CSV format](../edge/ml/README.md#prepare-a-split). Keep photos and identifying notes out of Git.

## What to collect

Frame only the drainage area and exclude identifying images. Record the site, session, time, camera source, weather, lighting, water context and ROI version. Mark smartphone photos as handheld references. Collect across different sessions, waste types and lighting conditions. Keep near-duplicate shots out of the counts.

| Label | Provisional guide for the visible opening | Original photo target |
|---|---|---:|
| Clear | No qualifying waste or less than about 10% covered | 600 |
| Partially Blocked | About 10–50% covered, or waste forms a partial screen with visible passage | 600 |
| Severely Blocked | More than about 50% covered, or waste effectively hides the opening | 600 |
| Unassessable | Darkness, blur or an obstruction prevents a judgment | Record separately |

The study targets **1,800 original photos** and aims for **3,000** if feasible. Crops and altered copies do not count. A smaller pilot can reveal problems with framing and labeling before the full collection effort.

Each reviewer labels the same photos independently. Keep both labels and the third reviewer's decision when needed. An unassessable photo is a quality issue and stays outside the three training classes.

## From photos to a model

1. **Split by session or site.** Aim for 70% training, 15% validation and 15% final testing. Keep related photos together. The tools require at least three independent groups with assessable photos and all three classes in both training and validation.
2. **Train and compare candidates.** Train on the first group of photos. Use validation results to choose the model and confidence cutoff. Apply artificial variations only to training photos.
3. **Export INT8.** Use representative training photos to calibrate the conversion. Compare the original and INT8 models on the same validation photos.
4. **Evaluate the final model.** Once the model and decision rules are fixed, evaluate once on the reserved test photos. The targets are **at least 85% overall accuracy** and **at least 90% severe recall**. That means identifying at least 90 out of every 100 genuinely severe examples, counting missed or rejected severe photos as misses.
5. **When the hardware arrives**, evaluate photos from the installed camera separately. Compare the computer and board outputs on the same inputs, check memory and power use, and verify the target of **3 seconds or less per classification**.

## Where to go next

The [progress tracker](../context/progress-tracker.md#hardware-free-priorities) records completed checks. The [training guide](../edge/ml/README.md#train-and-export) has the commands. The [edge AI specification](edge-ai-spec.md) defines the study requirements for build item 06, including FR-03 and NFR-01, NFR-02 and NFR-13.

Use the [shared photo labeling tool](photo-labeling.md) to import a session, record independent reviews on separate devices and export originals, crop coordinates and the CSV for the same Python workflow. Rehearse with Practice before an authorized Atlag session.
