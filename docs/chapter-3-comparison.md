# Chapter 3 comparison for Design 3

**Open.** No prototype measurements or revised team ratings have been supplied.

## Planning estimates and supplied evidence

Tables 3.3–3.6, 3.8 and 3.14 give planning values. Differences are supplied values minus estimates. A dash means no comparable value.

| Requirement | Metric | Plan | Supplied | Difference | Provisional target | Evidence |
|---|---|---:|---:|---:|---|---|
| NFR-16 | Complete unit (PHP) | 8000 | — | — | 6000–10000 | Open |
| FR-01–17 | Performance (1–5) | 4 | — | — | — | Open |
| NFR-05–07 | Reliability (1–5) | 4 | — | — | — | Open |
| FR-11, NFR-08 | Normal load including sleep (Wh/day) | 0.71 | — | — | — | Open |
| NFR-14/15 | Maintainability and scalability (1–5) | 4 | — | — | — | Open |
| FR-11 | Active cycle excluding standby (J) | 23.1 | — | — | — | Open |
| NFR-08 | Normal operation without solar input (h) | 513.6 | — | — | ≥72 | Open |
| NFR-02 | Capture and inference (s) | 6 | — | — | — | Open |
| FR-08 | LTE session (s) | 25 | — | — | — | Open |
| FR-08/12 | Wake to backend receipt (s) | 31 | — | — | — | Open |
| NFR-09 | Normal telemetry body (bytes) | 215 | — | — | — | Open |
| NFR-09 | Largest telemetry body (bytes) | — | — | — | ≤512 | Open |
| NFR-09 | Largest event JPEG (bytes) | — | — | — | ≤40000 | Open |
| NFR-02 | Longest single inference (s) | — | — | — | ≤3 | Open |
| NFR-04 | Longest eligible calculation to display (s) | — | — | — | ≤60 | Open |
| NFR-09 | Total modem traffic per node (bytes/month) | — | — | — | ≤50000000 | Open |

The target column checks individual numbers only. Review recurring costs separately from the PHP 8,000 midpoint. The 21.4-day autonomy estimate becomes 513.6 hours. An ongoing trial gives a lower bound only.

Time individual inference separately from capture. For Warning and Critical, time calculation to first display separately from wake to backend receipt. The 23.1 J active estimate excludes standby. The synthetic calibration trace includes sleep in its 23.1 J total.

## NFR-09 · Synthetic payloads and 30-day projections

The 6 compact v1 samples span 314–355 bytes. The generated JPEG is 35,271 bytes. Table 3.8 assumes 215 bytes per record.

Each row projects a fixed cadence for one node. The last column subtracts telemetry and 1,200 images of 40,000 bytes each from 50,000,000 bytes. A negative balance exceeds the budget even before headers, replies, TLS and retries.

| Basis | Bytes/record | Interval (min) | Records | Telemetry (MB) | Balance (bytes) |
|---|---:|---:|---:|---:|---:|
| Table 3.8 | 215 | 15 | 2880 | 0.6192 | 1,380,800 |
| Normal fixture | 314 | 15 | 2880 | 0.9043 | 1,095,680 |
| Largest fixture | 355 | 15 | 2880 | 1.0224 | 977,600 |
| Wire limit | 512 | 15 | 2880 | 1.4746 | 525,440 |
| Wire limit | 512 | 5 | 8640 | 4.4237 | -2,423,680 |
| Wire limit | 512 | 2 | 21600 | 11.0592 | -9,059,200 |

Use measured modem totals to evaluate the monthly target. The 1,200 images are a stress assumption, beyond what some event patterns would trigger.

## Published assumptions · Tables 3.12–3.16 and 3.19–3.22

Design 3 leads the main comparison and nine of ten sensitivity runs. In run 5, Design 1 leads by 0.34 points out of 40.

Weights follow cost, performance, reliability, daily load, then maintainability and scalability. The two resource scores use the lowest value divided by each design’s value. Ratings use the team’s Table 3.13 score divided by five. Round each ratio to two decimals before weighting.

| Normalized score | D1 | D2 | D3 |
|---|---:|---:|---:|
| Complete unit (PHP) | 1.00 | 0.46 | 0.91 |
| Performance (1–5) | 0.40 | 1.00 | 0.80 |
| Reliability (1–5) | 0.60 | 0.40 | 0.80 |
| Normal load including sleep (Wh/day) | 1.00 | 0.40 | 0.82 |
| Maintainability and scalability (1–5) | 1.00 | 0.40 | 0.80 |

| Run | Weights | D1 | D2 | D3 | Ranking | Lead |
|---|---|---:|---:|---:|---|---:|
| Main / 100 pts | 20–33–27–13–7 | 69.40 | 61.00 | 82.46 | D3 > D1 > D2 | 13.06 |
| 1 / 40 pts | 10–9–8–7–6 | 31.40 | 22.00 | 33.24 | D3 > D1 > D2 | 1.84 |
| 2 / 40 pts | 6–7–8–9–10 | 32.60 | 20.56 | 32.84 | D3 > D1 > D2 | 0.24 |
| 3 / 40 pts | 6–8–10–7–9 | 31.20 | 21.16 | 32.80 | D3 > D1 > D2 | 1.60 |
| 4 / 40 pts | 9–7–10–8–6 | 31.80 | 20.74 | 33.15 | D3 > D1 > D2 | 1.35 |
| 5 / 40 pts | 8–7–6–9–10 | 33.40 | 20.68 | 33.06 | D1 > D3 > D2 | 0.34 |
| 6 / 40 pts | 10–9–6–7–8 | 32.20 | 22.00 | 33.24 | D3 > D1 > D2 | 1.04 |
| 7 / 40 pts | 7–9–8–6–10 | 31.40 | 21.82 | 32.89 | D3 > D1 > D2 | 1.49 |
| 8 / 40 pts | 8–6–9–10–7 | 32.80 | 20.08 | 33.08 | D3 > D1 > D2 | 0.28 |
| 9 / 40 pts | 9–10–8–6–7 | 30.80 | 22.54 | 33.11 | D3 > D1 > D2 | 2.31 |
| 10 / 40 pts | 7–10–9–6–8 | 30.40 | 22.42 | 32.89 | D3 > D1 > D2 | 2.49 |
