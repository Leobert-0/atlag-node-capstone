# Dual-USB ESP32-S3 camera board · ESP-07

**Provisional · 21 December 2026** · Keep external devices disconnected. The bench firmware uses the OV2640 and USB-UART. It does not configure the proposed external signals in [bench-pins.json](bench-pins.json). The [FireBeetle plan](pins.json) is for a different PCB.

## Identify the board

The front reads ESP32-S3, the camera flex reads OV2640, and the back has a microSD socket and separate USB-OTG and USB-UART labels. The [USB trial](../../context/progress-tracker.md#dual-usb-header-review-and-echo-replay) confirmed a working camera, 16 MiB flash and 8 MiB PSRAM. Neither photo shows a readable PCB revision. A chip revision or USB bridge ID cannot supply it.

The header order and camera signals agree with the Freenove FNK0085 [pinout](https://github.com/Freenove/Freenove_ESP32_S3_WROOM_Board/blob/main/ESP32S3_Pinout.png) and [camera and SD notes](https://docs.freenove.com/projects/fnk0085/en/latest/fnk0085/codes/Python/Preface.html). This is a comparison board. Its branding and flash specification differ. Confirm the actual board from the order listing and matching schematic or trace the relevant nets with power removed.

## Header reference

View the camera side with the antenna above and USB connectors below. L and R count from the antenna. The [camera driver](../../edge/firmware/main/camera.cpp) uses D0–D7 in the order shown by the signal labels. It leaves RESET and PWDN unassigned. The table combines photo labels with the comparison pinout. **Candidate** means a position to investigate. No header continuity or electrical tests have been run.

| Row | Left pin | Left use | Right pin | Right use |
|---:|---|---|---|---|
| 1 | 3V3 | Power | TX / 43 | Console |
| 2 | EN | Reset | RX / 44 | Console |
| 3 | 4 | Camera SDA | 1 | Candidate ECHO |
| 4 | 5 | Camera SCL | 2 | Possible LED |
| 5 | 6 | Camera VSYNC | 42 | Candidate monitor SCL |
| 6 | 7 | Camera HREF | 41 | Candidate monitor SDA |
| 7 | 15 | Camera XCLK | 40 | Possible SD data |
| 8 | 16 | Camera D7 | 39 | Possible SD clock |
| 9 | 17 | Camera D6 | 38 | Possible SD command |
| 10 | 18 | Camera D5 | 37 | Octal memory |
| 11 | 8 | Camera D2 | 36 | Octal memory |
| 12 | 3 | Boot strap | 35 | Octal memory |
| 13 | 46 | Boot strap | 0 | BOOT |
| 14 | 9 | Camera D1 | 45 | Boot strap |
| 15 | 10 | Camera D3 | 48 | Possible RGB LED |
| 16 | 11 | Camera D0 | 47 | Candidate TRIG |
| 17 | 12 | Camera D4 | 21 | Candidate SW2 |
| 18 | 13 | Camera PCLK | 20 | USB D+ |
| 19 | 14 | Candidate SW1 | 19 | USB D− |
| 20 | 5V | Power | GND | Ground |

## What fits

The [ESP-IDF 5.5 GPIO table](https://docs.espressif.com/projects/esp-idf/en/v5.5/esp32s3/api-reference/peripherals/gpio.html) and [bench configuration](../../edge/firmware/sdkconfig.defaults) guide the exclusions. Reserve boot straps, GPIO26–37 for flash and octal PSRAM, both USB paths, the camera, possible SD lines and both LED pins. Of 36 header GPIOs, six remain under these assumptions. The nine external functions in the FireBeetle proposal would overlap eight camera signals on this board.

| Subsystem | Provisional allocation | Evidence needed before connection |
|---|---|---|
| Probe | R16 TRIG, R3 ECHO | Confirm probe model, operating mode, supply, trigger threshold and ECHO amplitude. Review level conversion against the measured output before connecting ECHO. |
| Load and charge monitors | R6 SDA, R5 SCL | Confirm both signals can be used without external JTAG. Check monitor addresses, logic rail, pull-ups and shunt placement. |
| Probe and modem switch enables | L19 SW1, R17 SW2 | These GPIOs have RTC support. Verify switch polarity, hardware default-off behavior, sleep and startup on the actual board. |
| Modem TX, RX and power key | **Open** · No direct pins left | Preserve the console. Identify the carrier, supply, peak load, signal levels and power-key circuit. Resolve all three signals before LTE integration. |
| Board and camera power | USB-UART only in this trial | Trace regulator, USB isolation and camera power control. The FireBeetle PMIC and power assumptions do not transfer. |

**Open design choice** · If all reservations hold, compare a shared I²C UART bridge with GPIO for the modem power key, such as the [SC16IS750](https://www.nxp.com/docs/en/brochure/SIPAAANFCA1UPUBR.pdf), against a board with more exposed pins. Check bus addresses, interrupt requirements, throughput, reset behavior, power and cost before selecting hardware. No part has been added to the bill of materials.

Run `npm.cmd --prefix contracts test` from the repository root. The [hardware checks](../../contracts/evaluation/hardware.test.mjs) compare the map with the camera source, check the eight conflicts and verify the candidate allocation against the exclusions. They do not exercise any physical pins.
