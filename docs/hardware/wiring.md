# Design 3 · Wiring review

**Board scope** · This plan applies to the proposed DFR0975 V1.0.0. The [dual-USB bench board](../../edge/firmware/README.md#esp32-s3-bench-firmware) has a working OV2640 on a different pin map. Its camera occupies GPIO 10–13 and 15–18, which this plan assigns to external devices. Keep those devices disconnected pending a board-specific wiring and power review.

**Provisional** for one removable field prototype. These are connection diagrams for review against Chapter 2 Figure 2.8 and Tables 2.11–2.12. Power protection, final schematic, PCB layout, enclosure fit and electrical tests are **Open**. Do not connect a pack or deploy from this drawing alone. Use the [parts list](README.md) and [machine-readable GPIO plan](pins.json) together.

## Power and measurement

```mermaid
flowchart TD
  PV["6 V / 5 W panel"] --> IP["Panel INA219 · 0x41"]
  IP --> CH["CN3791 · 6 V variant"]
  CH --> PATH["Charge and load path under review"]
  BAT["Protected 1S2P pack"] <--> F["Pack fuse and isolation"]
  F <--> PATH
  PATH --> IL["Load INA219 · 0x40 · external shunt"]
  IL --> SYS["Load rail · nominal 3.7 V"]
  SYS --> MAIN["S9V11E2F5 · always-on 5 V"]
  MAIN --> MCU["DFR0975 V1.0 · P3.1"]
  MAIN --> S1["SW1 · GPIO10"]
  S1 --> JSN["5 V probe"]
  MCU --> CAM["AXP313A camera rails · P1"]
  MCU --> MON["3.3 V for both INA219 boards"]
  SYS --> S2["SW2 · GPIO11"]
  S2 --> BOOST["U3V70F5 · dedicated 5 V"]
  BOOST --> HAT["A7670E HAT · P6.1"]
```

The arrows show positive supply paths. Use a common return through the approved protected pack output. Keep high-current returns out of probe and logic wiring. Use separate regulated 5 V branches. Never tie their outputs together. Leave the FireBeetle J1 battery socket empty. Isolate external power before connecting either USB supply. Confirm polarity, continuity and pin 1 on the actual boards.

| Path | Design decision and outstanding check |
|---|---|
| Panel → charger → pack | Select raw DC. Obtain open-circuit voltage, operating point and short-circuit current across expected temperatures. Check the [CN3791](https://cdn-pdf.rptronics.com/cn3791.pdf) board's actual input divider, current setting and single-cell 4.2 V termination against the pack. A 5 W panel cannot sustain 2 A at 4.2 V. Verify reverse leakage, weak sunlight, charge termination with the system running and hardware charge-temperature inhibit. Require a reviewed power path or a replacement charger if simultaneous load disrupts termination. |
| Pack and wiring | Request a preassembled protected 3.7 V, 6 Ah pack with documented 6 A continuous capability, peak limits, cutoff, temperature protection and matched charger. Size protection and the entire harness to the weakest rated part. Capacity alone is inadequate. For example, the [Himax 6 Ah spec, p. 3](https://www.himaxbattery.com/wp-content/uploads/2024/11/1277-Spe-Li-ion-3.7V-6000mAh.pdf) limits continuous discharge to 1.5 A. Exclude that model. |
| Controller and SW1 | The paper uses a 3.3 V rail. This board takes regulated 5 V at VCC and makes 3.3 V onboard. The [S9V11E2F5](https://www.pololu.com/product/5713) needs 3 V to start and limits startup current to about 700 mA. Test camera start, sleep overhead and voltage droop. Keep the probe off during startup. |
| SW2 and modem | Replace direct battery feed to a bare module with a dedicated [U3V70F5](https://www.pololu.com/product/2891) for the 5 V HAT. A provisional 5 V, 2 A load step at 3.4 V and 85% efficiency draws **3.46 A** upstream before controller demand. The regulator's typical 6 A figure describes input. Test inrush, attach, transmit, low voltage and heating. Size local capacitors from measured droop. |
| Load switches | SW1 and SW2 use separate [TPS22975](https://www.ti.com/lit/ds/symlink/tps22975.pdf) ICs on a rated carrier. Proposed VIN and VBIAS are both 5 V for SW1 and both the load rail for SW2. Active-high ON with 100 kΩ pull-down per switch. Review CT slew time, bypass capacitors, peak current, discharge, thermal layout and protection before fabrication. A switch alone provides no fuse. |
| Enclosure | Keep electronics inside the clear-lid enclosure with sealed cable entries. Check the nominal 187 × 122 × 90 mm external size against an internal layout with battery, clearances, cable bends and service access. Put the camera close to the window with a glare hood. Mount the transducer vertically, marker in frame, panel independently aimed and antenna clear. Check the completed assembly for ingress, heat and condensation. |

### Measurement boundaries

Power both [INA219](https://www.ti.com/product/INA219) boards and their I²C pull-ups at 3.3 V. Confirm address straps, effective parallel pull-ups and polarity. Use short, separate sense leads. Include both boards in the measured system load.

- **Load, 0x40** — Put IN+ toward the source and IN− toward all loads. A common 0.1 Ω shunt reaches 320 mV at 3.2 A. Use a rated external 10 mΩ, 1%, ≥1 W four-terminal shunt instead, with the stock shunt removed and the high current routed outside the breakout. Recalculate calibration and check saturation. At 4 A the shunt drops 40 mV and dissipates 0.16 W. At 1 mA the 10 µV signal is only one nominal ADC step. Compare sleep and fast LTE peaks with suitable calibrated instruments.
- **Panel, 0x41** — Set A0 high and A1 low per the actual breakout. Sense panel current into the charger. Confirm the installed shunt and trace ratings. Panel production can coexist with pack discharge. Keep `charging` null until a separate signed battery measurement supports it.
- **Telemetry** — Validate a resting pack measurement before activating loads. Compare load-side bus voltage plus signed shunt drop with pack terminals under each charge condition. A regulated or isolated load rail may require a separate pack monitor. Leave `batt_v` null if unqualified. Keep the [3.70/3.60 V policies](../telemetry-contract.md) provisional. Integrate load-side V × I from wake to next wake for cycle energy. Record phase times, active-only joules and sleep separately, avoiding double counting.

## Signal wiring

```mermaid
flowchart LR
  M["FireBeetle 2 ESP32-S3"]
  M <-->|"P1 · DVP and SCCB"| C["OV2640 flex"]
  M -->|"IO10 / IO11"| SW["SW1 / SW2 enables"]
  M -->|"IO12 · TRIG"| P["JSN-SR04T V3.0"]
  P -->|"ECHO · confirm 5 V"| R["10 kΩ series"]
  R --> N(("tap"))
  N -->|"IO13"| M
  N --> G["15 kΩ to GND"]
  M <-->|"IO15 / IO16 · I2C"| I["Load and panel monitors"]
  M -->|"IO17 TX to P6.3 RXD"| H["Waveshare 20049"]
  H -->|"P6.4 TXD to IO18 RX"| M
  M -->|"IO14 to P1.7 · PWR control"| H
```

Use the schematic connector designators below. GPIO numbers refer to the ESP32-S3. All controller I/O is 3.3 V logic. The HAT and FireBeetle each have their own P1.

| Signal | GPIO | FireBeetle | Other end |
|---|---:|---|---|
| SW1 | 10 | P3.6 | Probe switch ON |
| SW2 | 11 | P3.5 | Modem switch ON |
| TRIG | 12 | P3.12 | Probe trigger, buffer if required |
| ECHO | 13 | P3.13 | Divider tap |
| PWR | 14 | P3.14 | HAT P1 physical pin 7, net P4 |
| SDA | 15 | P4.12 | Both monitor data pins |
| SCL | 16 | P4.11 | Both monitor clocks |
| TX | 17 | P4.13 | HAT P6.3 RXD |
| RX | 18 | P4.6 | HAT P6.4 TXD |
| VCC / GND | — | P3.1 / P4.14 or P4.15 | Controller 5 V / common return |
| 3V3 | — | P4.16 or P4.17 | Monitor supply output only |

### Camera and flash

Use the non-U **DFR0975 V1.0.0**, ESP32-S3-WROOM-1-N16R8, 16 MB flash and 8 MB PSRAM. [DFRobot's revision notes](https://wiki.dfrobot.com/dfr0975/) distinguish AXP313A through V1.1 from the later supply circuits. The [manufacturer schematic archive](https://dfimg.dfrobot.com/wiki/20529/DFR0975_firebeetle-esp32-s3-ai-acceleration-board_schematics_V1.3.zip) includes V1.0.0 and V1.3. Check any substituted revision anew. V1.3 does not provide the same PMIC switching path.

Use the supplied flex in the documented orientation. D0–D7 (Y2–Y9) map in order to GPIO **39, 40, 41, 4, 7, 8, 46, 48**. XCLK 45, VSYNC 6, HREF 42, PCLK 5. SDA 1 and SCL 2 share the PMIC bus. RESET is pulled up and PWDN down. Neither has a host GPIO. Keep the monitor bus separate.

For the paper's SW3 function, test AXP313A ALDO1 and DLDO1 control of the 1.5 V and 2.8 V camera rails. Preserve DCDC1 for the MCU. Test repeated cold starts, off-state leakage and pull-up backfeed. GPIO45/46 are [strapping pins](https://docs.espressif.com/projects/esp-hardware-design-guidelines/en/latest/esp32s3/schematic-checklist.html) already used by the camera. Add no loads there, on 0/3, USB 19/20 or memory 26–37. Leave GDI disconnected.

Prefer internal flash to a separate SD card. A provisional 4 MiB queue holds at most 103 pairs of 512-byte telemetry and 40,000-byte JPEGs before metadata. Measure the real partition after firmware, model, OTA and filesystem overhead. Test wear, power loss and full-queue behavior before relying on it.

### Probe and LTE

- **JSN-SR04T V3.0** — Confirm pulse mode 0 and measure ECHO unloaded first. For a 5 V output, use 1% 10 kΩ above and 15 kΩ below the tap. Nominally 5 V becomes 3.0 V and 5.25 V becomes 3.15 V. This adds margin over the paper's 1 kΩ / 2 kΩ divider. Re-evaluate for 3.3 V ECHO. Verify TRIG thresholds or fit a switched 5 V AHCT buffer. Compare the paper's 10 µs trigger with the [V3.0 supplier guidance](https://protosupplies.com/product/jsn-sr04t-v3-0-waterproof-ultrasonic-range-finder/) of 20 µs. Keep the highest water beyond 25 cm plus tested margin and the empty reference within 450 cm.
- **Waveshare A7670E Cat-1 HAT 20049** — Check the [HAT schematic](https://files.waveshare.com/upload/d/de/A7670X_Cat-1_HAT.pdf) and [jumper guide](https://www.waveshare.com/wiki/A7670E_Cat-1_HAT) against the delivered PCB. P6.1 takes regulated 5 V and P6.2 ground. Leave P6.5–8 unused pending DTR testing. Set H4 2–3 for 3.3 V UART and 5–6 for host control. Confirm continuity before applying power. P1.7 high drives Q2 to assert the module's active-low PWRKEY. Verify pulse timing and orderly shutdown with the matching firmware guide. Disconnect UART drives when powered off to prevent backfeed.
- **Coverage** — The [HAT band list](https://www.waveshare.com/product/iot-communication/long-range-wireless/4g-gsm-gprs/a7670e-cat-1-hat.htm) includes LTE FDD 1/3/5/7/8/20 and omits 28. Confirm the selected SIM's serving bands at each authorized site, antenna feedthrough compatibility and TLS 1.2+ with certificate and clock validation. Change the modem choice if the site requires an unsupported band.

## Acceptance sequence

1. **Before purchase** — Resolve the [quote checklist](README.md#what-to-request-from-suppliers), approve the final protected power path and verify the mechanical layout. Preserve part markings, document revisions and prices privately.
2. **Bench first** — With the battery and panel disconnected, check polarity and off states. Use a current-limited supply and suitable test loads to verify each rail, startup, reset, droop and thermal margins. Test charging separately with proper battery test equipment. Require qualified review before connecting the protected pack.
3. **FR-01–07, NFR-01–03** — Check camera cycling, clear ROI, class rejection and model memory. Time every inference against 3 s. Collect five echoes per reading, require three valid, then compare medians with the marker across ripples, foam and 1 cm steps. Check MAE ≤1.5 cm and invalid samples ≤5%. Replay missing-input and persistence cases.
4. **FR-08–11, NFR-04/07–09** — Exercise HTTPS, missing acknowledgements, power cuts and chronological recovery. Check first-attempt delivery ≥95%, complete replay without duplicates, eligible alerts displayed within 60 s and actual monthly traffic ≤50 MB. Log phase energy and run ≥72 h at normal cadence with solar disconnected, then separate charge trials.
5. **NFR-10/14/16** — Check seals after fittings, verify temperatures, independently replace each module and reconcile receipts and service costs. Use the [validation plan](../validation-plan.md) for final acceptance.

The paper's 23.1 J active × 96 cycles/day plus a full-day 1 mA standby allowance at 3.7 V gives about 0.705 Wh/day before conversion losses. At 85% efficiency that is about 0.83 Wh/day at the pack. The 22.2 Wh nominal pack at 80% usable gives about 21.4 days on paper. A 5 W panel × 3 equivalent sun hours × 60% yields 9 Wh/day before charging limits. Recalculate from measured 15, 5 and 2 minute runs. The HAT, dual regulators and standby current can materially change these estimates.
