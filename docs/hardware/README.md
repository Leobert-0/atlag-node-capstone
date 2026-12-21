# Design 3 · One prototype

**Provisional · 13 December 2026** · Workstation review for [build items 05, 08, 14 and 15](../../context/build-plan.md). Use this list to request quotes. Hold purchasing until the parts, delivered price and power design are confirmed. No site, hardware or supplier acceptance is implied.

**₱12,733.23 for one node** is **₱2,733.23 over** the ₱10,000 ceiling before freight and additional tax. The total combines ₱9,263.23 in public price references and ₱3,470.00 in unquoted allowances. The paper's ₱8,000 midpoint remains the [comparison baseline](../chapter-3-comparison.md).

- [Dual-USB bench board](bench-pins.md) covers the photographed ESP32-S3, its working camera and the unresolved modem pins. Keep external devices disconnected during the review.
- [FireBeetle wiring diagrams, header map and bench tests](wiring.md) cover the conditional board choice, changes from Chapter 2 and the checks needed before deployment.
- [Price inputs](plan.json) and the [proposed pin assignments](pins.json) are public planning data. Keep quotes, supplier contacts and completed worksheets under the ignored `private/` directory.
- The local `private/hardware/Atlag-BOM.xlsx` has **Budget**, **Parts**, **Records** and **Sources** sheets. Edit the blue inputs in a copy. Records holds group totals for the actual quantities. Changing a spreadsheet scenario leaves the repository snapshot unchanged.

## Where to reduce cost

The [clear-lid enclosure](https://ph.rs-online.com/web/p/general-purpose-enclosures/1972011) and [LTE converter](https://www.pololu.com/product/2891) together cost ₱4,607.39. **Target ₱1,874.16 combined or less** if other lines stay fixed. Reserve additional room for delivery. Ask for a compliant enclosure and a 1S converter with documented 5 V load curves first.

For comparison, a [Tibox marketplace listing](https://www.lazada.com.ph/tag/transparent-polycarbonate-enclosure-box/) shows ₱1,073.78 for a 200 × 200 × 130 mm box. That would still leave the prototype at ₱10,862.16 and allow just ₱800.38 for the converter. Its ABS body differs from the specified polycarbonate enclosure. Keep it outside the baseline pending material approval, fit, outdoor rating and ingress evidence. No lower-price combination has been qualified.

## Parts for one installation

Chapter 2 Tables 2.11–2.12 and Figure 2.8 set the scope. The [BSP bulletin for 11 December](https://www.bsp.gov.ph/Lists/RERB/Attachments/2416/11Dec2026.pdf) gives ₱64.0670 per USD. Round each extended line to centavos. A listing is a price reference for the closest configuration found. Recheck variant, quantity, included accessories, taxes and stock before ordering.

| Part | Qty | Each | Line PHP | Price basis |
|---|---:|---:|---:|---|
| DFR0975 V1.0 · FireBeetle 2 ESP32-S3 | 1 | ₱1226.84 | 1226.84 | [DigiKey PH · SKU stocked, revision open](https://www.digikey.ph/en/products/detail/dfrobot/DFR0975/20500154) |
| OV2640 + flex · DFR0975 bundle | 1 | ₱0.00 | 0.00 | Included with processor |
| JSN-SR04T V3.0 + transducer | 1 | ₱220.00 | 220.00 | [Fu-Labs · stock listed, variant open](https://fulabs.ph/products/1pcs-waterproof-ultrasonic-module-jsn-sr04t-aj-sr04m-water-proof-integrated-distance-measuring-transducer-sensor-for-arduino) |
| Graduated water reference | 1 | ₱120.00 | 120.00 | Allowance |
| A7670E Cat-1 HAT 20049 + antenna | 1 | $29.99 | 1921.37 | [Waveshare · import](https://www.waveshare.com/product/iot-communication/long-range-wireless/4g-gsm-gprs/a7670e-cat-1-hat.htm) |
| Antenna feedthrough + RF adapter | 1 | ₱200.00 | 200.00 | Allowance |
| Prepaid SIM only | 1 | ₱50.00 | 50.00 | Allowance |
| WELIBA 6 V / 5 W raw DC panel | 1 | ₱264.00 | 264.00 | [Lazada PH · marketplace lead](https://www.lazada.com.ph/tag/6v-5w-solar-panel/) |
| CN3791 6 V input · 1S charger | 1 | ₱161.00 | 161.00 | [Fu-Labs · confirm 6 V stock](https://fulabs.ph/products/cn3791-mppt-solar-panel-3-7v-4-2v-dc-dc-regulator-controller-module-6v-9v-12v-2a) |
| Protected 1S2P pack · 6 Ah, 6 A target | 1 | ₱1400.00 | 1400.00 | Allowance |
| Pololu S9V11E2F5 · logic rail | 1 | $4.95 | 317.13 | [Pololu · import](https://www.pololu.com/product/5713) |
| Pololu U3V70F5 · LTE rail | 1 | $25.95 | 1662.54 | [Pololu · import](https://www.pololu.com/product/2891) |
| TPS22975DSGT switch IC · alternate | 2 | ₱72.75 | 145.50 | [DigiKey PH · alternate packaging](https://www.digikey.ph/en/products/detail/texas-instruments/TPS22975DSGR/6137293) |
| Carrier PCB, assembly + passives | 1 | ₱500.00 | 500.00 | Allowance |
| Fuse, connectors + rated harness | 1 | ₱280.00 | 280.00 | Allowance |
| INA219 · load and panel | 2 | ₱200.00 | 400.00 | [Makerlab PH · confirm quantity](https://makerlab.ph/products/ina219-high-side-dc-current-sensor-breakout-2) |
| External 10 mΩ load shunt + terminals | 1 | ₱120.00 | 120.00 | Allowance |
| Internal flash · DFR0975 bundle | 1 | ₱0.00 | 0.00 | Included with processor |
| RS PRO 197-2011 · clear lid, IP65 | 1 | ₱2944.85 | 2944.85 | [RS PH · listed with VAT](https://ph.rs-online.com/web/p/general-purpose-enclosures/1972011) |
| Glands, seals + standoffs | 1 | ₱250.00 | 250.00 | Allowance |
| Box, probe and panel brackets + hood | 1 | ₱550.00 | 550.00 | Allowance |
| **One node** | | | **12733.23** | **Provisional** |

The DigiKey switch page showed no stock of the DSGR reel option. The budget uses the DSGT price under **Alternate Packaging**. Confirm availability for two pieces. The carrier allowance covers switch assembly, logic conditioning, decoupling, surge capacitance and board fabrication. The pack allowance assumes supplier-installed protection and temperature safeguards. Reprice any extra power-path controller, sensing hardware or engineering work after review. Tools, bench reference meters, labor for installation, spares and any extra import charges remain outside this parts estimate. Record all required installation components and actual delivered costs for NFR-16.

Avoid double counting the camera and flash. Confirm the flex and antenna in the box. The [standalone Waveshare OV2640](https://www.waveshare.com/product/ov2640-camera-board.htm) is discontinued. The [₱950 A7670E listing](https://e-gizmo.net/gizmoshop/index.php?path=66_106&product_id=1645&route=product%2Fproduct) describes an LGA module. The estimate uses a carrier with regulation and UART level conversion.

## Monthly services for one node

| Service | Assumption | PHP/month |
|---|---|---:|
| [Smart Magic Data 99](https://store.smart.com.ph/smart-prepaid/magic-data-99/1600822229.html) | ₱99 for 2 GB, no expiry. At the 50 MB/month target and 2,000 MB per pack, usage costs 99 × 50 / 2,000. | 2.48 |
| [DigitalOcean Basic](https://www.digitalocean.com/pricing/droplets) | $6/month, 1 GiB memory, 25 GiB disk. One self-managed host for this scenario. | 384.40 |
| **Usage equivalent** | **Provisional** | **386.88** |

Budget **₱483.40** for a month with one full pack purchase and the server. Confirm prepaid balance, activation, SIM validity, local signal and promo terms. The 50 MB includes TLS, retries and images. Test actual traffic and server capacity. Price backups, domain, administration, tax and any extra storage separately. Obtain client review before claiming affordability.

## What to request from suppliers

1. **Board and sensor** — Photo of the PCB revision, module marking and included OV2640 with flex. Ask for the exact JSN board version, mode, pulse timing and ECHO voltage. A mixed JSN/AJ listing is insufficient.
2. **Power** — Signed pack specifications covering current, temperature limits, protection, connector and charge profile. Request panel curves, charger settings, termination under load, switch assembly and regulator curves at low cell voltage. See [power review](wiring.md#power-and-measurement).
3. **LTE and enclosure** — Confirm HAT SKU, antenna connector, SIM size, logic jumper options, supported bands, clear dimensions, gland thread sizes and outdoor rating. Obtain drawings to check bracket clearance and lens field of view.
4. **Price** — Request quantity-one delivered PHP amounts with date, validity, stock, lead time, VAT, delivery and bundle contents. Keep identifying records private. Confirm any recurring service fees separately.

## Reproduce and replace the estimate

Run from the repository root with the [tested Node version](../../context/progress-tracker.md#pinned-versions).

```powershell
node contracts/evaluation/parts.mjs
npm.cmd --prefix contracts test
```

The tests check the price snapshot, group coverage, separation of estimates from evidence, and pin conflicts. For dated quotations or receipts, follow [Cost one installation](../../contracts/evaluation/README.md#cost-one-installation). Use the same reference for the processor and its included zero-cost camera and storage. The evaluation report withholds incomplete totals. Leave the tracked blank template intact.
