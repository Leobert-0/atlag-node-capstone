"""Exercise the Atlag ESP32-S3 bench firmware over USB-UART, without flashing."""
import argparse
from itertools import product
import json
import sys
import time
import unittest

import serial

import check_rules

sys.path.insert(0, str(check_rules.FIRMWARE / "tools"))
from calibrate import water_reading
from bench_usb import supported


class BoardChecks(check_rules.RuleReplay):
    """Reuse every host rule assertion with the physical monitor as the adapter."""

    def reply(self, command=None, timeout=3):
        if command is not None:
            self.port.write((command + "\n").encode("ascii"))
        until = time.monotonic() + timeout
        while time.monotonic() < until:
            line = self.port.readline()
            if line.startswith(b"ATLAG "):
                return line.decode("ascii").strip().removeprefix("ATLAG ")
        self.fail(f"Missing bench reply to {command or 'timer wake'}")

    def replay(self, lines, *args, micros=False):
        self.assertEqual(self.reply(" ".join(("RESET", *args))), "SYNTHETIC RESET")
        rows = []
        for line in lines:
            result = self.reply(("SAMPLE_US " if micros else "SAMPLE ") + line)
            if result != "REJECT":
                self.assertTrue(result.startswith("SYNTHETIC "), result)
            rows.append(result.removeprefix("SYNTHETIC ").split())
        return rows

    def test_board(self):
        status = self.reply("STATUS")
        print(status, flush=True)
        self.assertTrue(supported(status))
        for field in ("flash_bytes=16777216", "psram_bytes=8388608", "model="):
            self.assertIn(field, status)

    def test_camera(self):
        for _ in range(3):
            result = self.reply("CAMERA", timeout=15)
            print(result, flush=True)
            self.assertTrue(result.startswith("CAMERA PASS sensor=OV2640 pid=0x26"), result)
            self.assertIn("decoded_qvga=1", result)

    def test_watchdog_allows_idle_uart(self):
        boot = self.reply("RESTART", timeout=8)
        self.assertIn("reset=software wdt_ms=8000 wake=other replay_at_boot=fresh", boot)
        before = int(self.reply("CLOCK").removeprefix("CLOCK boot_us="))
        time.sleep(9)
        after = int(self.reply("CLOCK").removeprefix("CLOCK boot_us="))
        self.assertGreater(after - before, 8_000_000)
        self.assertEqual(self.reply("STATUS"), boot)

    def test_echoes(self):
        session = json.loads((check_rules.FIRMWARE / "fixtures/calibration-demo.json").read_text())
        golden = json.loads(check_rules.GOLDEN.read_text())
        self.assertEqual(session["source"], "synthetic")
        for observation, expected in zip(session["observations"], golden, strict=True):
            self.assertEqual(observation["id"], expected["id"])
            slots = " ".join("-" if x is None else str(x) for x in observation["echo_cm"])
            reading = self.reply("ECHO " + slots)
            if expected["level_cm"] is None:
                self.assertEqual(reading, "ECHO SYNTHETIC PROBE_INVALID")
            else:
                self.assertTrue(reading.startswith("ECHO SYNTHETIC "))
                _, _, distance, level, pct = reading.split()
                self.assertAlmostEqual(float(level), expected["level_cm"])
                self.assertAlmostEqual(float(pct), expected["level_pct"])
                self.assertAlmostEqual(float(distance), session["geometry"]["mount_cm"] - float(level))
        self.assertEqual(self.reply("ECHO 25 25 25 450 450"), "ECHO SYNTHETIC 25 55 110")
        self.assertEqual(self.reply("ECHO 25 26 28 29 -"), "ECHO SYNTHETIC 27 53 106")

    def test_echo_slot_combinations(self):
        """Compare the board's median with the Python reference for every slot order."""
        session = json.loads((check_rules.FIRMWARE / "fixtures/calibration-demo.json").read_text())
        self.assertEqual(session["source"], "synthetic")
        # One valid distance per position, including both range endpoints.
        slots = [(cm, None, 24.99, 450.01) for cm in (68, 450, 67, 25, 69)]
        valid = invalid = 0
        for echoes in product(*slots):
            expected = water_reading(list(echoes), session["geometry"])
            line = "ECHO " + " ".join("-" if cm is None else str(cm) for cm in echoes)
            result = self.reply(line)
            if expected["level_cm"] is None:
                self.assertEqual(result, "ECHO SYNTHETIC PROBE_INVALID", line)
                invalid += 1
            else:
                fields = result.split()
                self.assertEqual(fields[:2], ["ECHO", "SYNTHETIC"], line)
                self.assertEqual(list(map(float, fields[2:])), [
                    expected["distance_cm"], expected["level_cm"], expected["level_pct"]
                ], line)
                valid += 1
        self.assertEqual((valid, invalid), (106, 918))
        print(f"Synthetic echo combinations: {valid} valid, {invalid} unavailable", flush=True)

    def test_echo_loss_and_recovery(self):
        """Feed the board's own ECHO results back through SAMPLE at synthetic times."""
        self.assertEqual(self.reply("RESET"), "SYNTHETIC RESET")
        for sec, echoes, level, decision in [
            (0,    "68 68 68 - -",      "12", "UNDETERMINED - - 15"),
            (900,  "67 67 67 25 450",   "13", "WARNING WARNING 1 5"),
            (1200, "40 40 40 24 451",   "40", "CRITICAL CRITICAL - 2"),
            (1320, "- - - - -",         "-",  "UNDETERMINED CRITICAL - 2"),
            (2220, "68 68 68 24 451",   "12", "UNDETERMINED CRITICAL - 2"),
            (3120, "68 68 68 - -",      "12", "NORMAL CRITICAL 0 15"),
            (4020, "68 68 68 - -",      "12", "NORMAL CRITICAL 0 15"),
            (4920, "68 68 68 - -",      "12", "NORMAL - 0 15"),
        ]:
            echo = self.reply("ECHO " + echoes)
            actual = "-" if echo == "ECHO SYNTHETIC PROBE_INVALID" else echo.split()[3]
            self.assertEqual(actual, level, sec)
            result = self.reply(f"SAMPLE {sec} {actual} CLEAR 3.92 0 0.91")
            self.assertEqual(result, f"SYNTHETIC {decision} no send", sec)

    def test_invalid_lines(self):
        self.replay(["0 12 CLEAR 4 0"])
        for bad in ("RESET -1", "CADENCE", "CADENCE 0", "CADENCE FULL EXTRA",
                    "AUTO", "AUTO 0", "AUTO FULL EXTRA", "STALL", "STALL WATCHDOG EXTRA", "STALL 1",
                    "SLEEP SYNC EXTRA", "STAMP 1", "CLOCK 1", "SAMPLE_US 1.2 12 CLEAR 4 0",
                    "ECHO - -", "SAMPLE 900 nan CLEAR 4 0",
                    "SAMPLE 900 40 FAKE 4 0", " " * 170 + "RESET"):
            self.assertEqual(self.reply(bad), "REJECT")
        self.assertEqual(self.reply("SAMPLE 900 12 CLEAR 4 0"), "SYNTHETIC NORMAL - 0 15 no send")

    def test_frame_timestamp(self):
        before = self.reply("CLOCK")
        stamp = self.reply("STAMP", timeout=15)
        after = self.reply("CLOCK")
        self.assertRegex(stamp, r"^STAMP pattern=1 start_us=\d+ frame_us=\d+ end_us=\d+$")
        times = [int(before.removeprefix("CLOCK boot_us="))]
        times.extend(int(field.split("=")[1]) for field in stamp.split()[2:])
        times.append(int(after.removeprefix("CLOCK boot_us=")))
        self.assertEqual(times, sorted(set(times)))

    def test_sleep_retains_history_and_alert(self):
        self.assertEqual(self.replay(["0 40 - 4 1"])[0][:2], ["CRITICAL", "CRITICAL"])
        for sample, expected in [
            ("900 12 CLEAR 4 0", "NORMAL CRITICAL -28 15 no send"),
            ("1800 12 CLEAR 4 0", "NORMAL CRITICAL 0 15 no send"),
            ("2700 12 CLEAR 4 0", "NORMAL - 0 15 no send"),
        ]:
            start = time.monotonic()
            self.assertIn("SLEEP timer_s=5", self.reply("SLEEP"))
            wake = self.reply(timeout=12)
            self.assertIn("reset=deep_sleep wdt_ms=8000 wake=timer replay_at_boot=restored", wake)
            result = self.reply("SAMPLE " + sample)
            print(f"USB round trip {time.monotonic() - start:.3f}s, {result}", flush=True)
            self.assertEqual(result, "SYNTHETIC " + expected)

    def test_sleep_retains_deferred_escalation(self):
        self.assertEqual(self.replay(["0 40 CLEAR 3.59 0"])[0],
                         ["CRITICAL", "CRITICAL", "-", "5", "yes", "buffer"])
        self.assertIn("SLEEP timer_s=5", self.reply("SLEEP"))
        self.assertIn("wake=timer replay_at_boot=restored", self.reply(timeout=12))
        self.assertEqual(self.reply("SAMPLE 900 12 CLEAR 3.60 0"),
                         "SYNTHETIC NORMAL CRITICAL -28 15 yes send")
        self.assertEqual(self.reply("SAMPLE 1800 12 CLEAR 3.60 0"),
                         "SYNTHETIC NORMAL CRITICAL 0 15 yes buffer")

    def test_drift_mode_sleep_and_reset(self):
        self.replay(["0 12 CLEAR 4 0"], "DRIFT")
        self.assertIn("SLEEP timer_s=5", self.reply("SLEEP"))
        self.assertIn("wake=timer replay_at_boot=restored", self.reply(timeout=12))
        self.assertEqual(self.reply("SAMPLE 895 12 CLEAR 4 0"), "SYNTHETIC NORMAL - 0 15 no send")
        self.assertEqual(self.replay(["0 12 CLEAR 4 0", "895 12 CLEAR 4 0"])[1][:3],
                         ["UNDETERMINED", "-", "-"])


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("port", help="USB-UART port of the flashed board")
    args = parser.parse_args()
    port = serial.Serial(port=None, baudrate=115200, timeout=0.2, write_timeout=2)
    port.dtr = port.rts = False
    port.port = args.port
    with port:
        time.sleep(1)
        port.reset_input_buffer()
        port.write(b"STATUS\n")
        if not port.read_until(b"\n").startswith(b"ATLAG BENCH "):
            raise SystemExit("No Atlag bench response. Check the port and firmware.")
        BoardChecks.port = port
        suite = unittest.defaultTestLoader.loadTestsFromTestCase(BoardChecks)
        success = unittest.TextTestRunner(verbosity=2).run(suite).wasSuccessful()
        port.write(b"RESET\n")
        port.flush()
    raise SystemExit(0 if success else 1)
