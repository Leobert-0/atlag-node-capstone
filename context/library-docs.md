# Library Docs

Use this index when selecting a dependency or checking an API. Chapter 2 Table 2.19 specifies the technologies by layer. Exact releases and auxiliary packages are open until the repository is scaffolded.

---

## Authority Order

1. Use Chapters 1–3 and the [architecture](architecture.md) for required behavior and boundaries.
2. For API signatures and compatibility, check the installed toolchain, lockfile, included examples and matching official documentation.
3. Use this file for the capstone's integration conventions. Update it when an API choice has been verified.

## Before Using Any Library

Identify the executing layer, hardware or runtime version, input/output contract and failure behavior. Confirm the installed version and exercise the smallest relevant integration on the correct target. Record the command, environment and outcome in the [tracker](progress-tracker.md).

## Versions and Integration Notes

The fixture dashboard uses React and React DOM 19.3.1 with Vite 8.4.2. Leaflet 1.9.4 uses geographic coordinates and [OpenStreetMap tiles](../dashboard/README.md#atlag-street-map). Each marker and its matching list entry resolve the same deployment. See the [dashboard manifest](../dashboard/package.json) and [browser checks](../dashboard/checks/fixture-preview.js).

The ingest service uses Express 5.3.0 raw-body middleware after device authentication. The service and contract checks share one v1 validator. The pg 8.23.1 integration suite exercises PostgreSQL 18.7 transactions, deployment exclusion constraints and parameterized UTC-aware queries. See the [backend manifest](../backend/package.json) and [integration checks](../backend/checks/ingest.test.mjs).

| Technology | Where | What to verify at adoption |
|---|---|---|
| React and React DOM | `dashboard/` | Version pairing, component lifecycle, data-fetch cancellation and keyboard-accessible loading states |
| Leaflet | `dashboard/` | Map container sizing, marker lifecycle, labeled legend, keyboard/list alternative, tile attribution and approved tile provider |
| Node.js and Express | `backend/` | Supported runtime, middleware ordering, JSON size checks versus actual 512-byte payload test, authentication and explicit ingest errors |
| PostgreSQL and selected driver | `backend/` | Parameter binding, UTC-aware timestamps, migrations, unique record IDs, transaction rollback and correct temporal ordering |
| ESP-IDF 5.5.0 / FreeRTOS | [ESP32-S3 bench](../edge/firmware/README.md#esp32-s3-bench-firmware) | [Locked drivers](../edge/firmware/dependencies.lock) esp32-camera 2.1.4 and esp_jpeg 1.3.2 exercised with OV2640, octal PSRAM and USB-UART. Verify external sensors, field cadence, watchdog and peak heap separately. |
| TFLite Micro / Espressif kernels | `edge/firmware/` | [esp-tflite-micro 1.4.4](https://components.espressif.com/components/espressif/esp-tflite-micro/versions/1.4.4) and esp-nn 1.6.0 in the [lockfile](../edge/firmware/dependencies.lock). [Practice checks](../edge/firmware/README.md#check-offline-practice-inference) cover Conv2D, Mean, FullyConnected and Softmax. Verify each release's operators, quantization, memory, latency and power. |
| TensorFlow / Keras | `edge/ml/` | Reproducible preprocessing, representative calibration inputs, export to integer-only flatbuffer and validation/test isolation |
| Edge Impulse | Alternative training/runtime route in the paper | Evaluate only if selected. Preserve the same split, preprocessing, INT8, class ordering and board targets. |
| LTE modem and power monitor | `edge/firmware/` | Purchased LTE Cat-1 revision, TLS support, timeouts, INA219 measurement point, units and charging observability |

## Recipes and Known Pitfalls

The [training environment](../edge/ml/requirements.txt) exercised TensorFlow 2.20.0, Keras 3.16.0, NumPy 2.5.5 and Pillow 12.3.0 on Python 3.12.5. The synthetic runs verified integer conversion and validation inference through the bundled TensorFlow Lite interpreter. That interpreter emits a deprecation warning. Repeat the [round trip](../edge/ml/check_training.py) and operator inventory checks when changing runtimes.

- A Leaflet marker and a maintenance row must resolve the same deployment. If tiles fail, keep the list and timestamps operational.
- SQL timestamp ordering for “latest” uses measurement time within the deployment. Receipt time measures service contact and ingestion delay.
- Keep an evidence metadata row and an authorized image retrieval path. Store access-controlled JPEG bytes outside public frontend assets.
- Use converter metadata for INT8 scaling and zero point. A float workstation result gives no board memory or latency evidence.
- Distinguish inferred charging from a measured charging channel. Retain unknown values while instrumentation is undecided.
- Frontend scaffolder, chart library, ORM, test runner, authentication library, session store and host remain open. Select them against actual requirements and pin what is adopted.

## Official Documentation Entry Points

| Layer | Reference |
|---|---|
| Dashboard | [React](https://react.dev/) · [Leaflet](https://leafletjs.com/reference.html) |
| Backend | [Node.js](https://nodejs.org/docs/latest/api/) · [Express](https://expressjs.com/) · [PostgreSQL](https://www.postgresql.org/docs/) |
| Firmware | [ESP-IDF for ESP32-S3](https://docs.espressif.com/projects/esp-idf/en/stable/esp32s3/) · [ESP-NN](https://github.com/espressif/esp-nn) |
| Model | [TensorFlow](https://www.tensorflow.org/) · [TensorFlow Lite Micro](https://github.com/tensorflow/tflite-micro) |

Choose documentation matching the installed release when relying on a signature or version-specific feature.
