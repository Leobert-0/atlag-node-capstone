"""Bounded COM port operations for the bench firmware. Never log serial contents."""
from contextlib import contextmanager
import time

import serial


def command(port, line, timeout=4):
    port.write((line + "\n").encode("ascii"))
    return read_reply(port, timeout)


def read_reply(port, timeout=4):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        data = port.read_until(b"\n", size=600)
        if data.startswith(b"ATLAG ") and data.endswith(b"\n"):
            return data[6:].decode("ascii").strip()
    raise TimeoutError("No reply from the Atlag bench firmware")


@contextmanager
def connect(name):
    port = serial.Serial(port=None, baudrate=115200, timeout=0.4, write_timeout=2)
    port.dtr = port.rts = False
    port.port = name
    with port:
        if hasattr(port, "set_buffer_size"):
            port.set_buffer_size(rx_size=65536, tx_size=4096)
        time.sleep(0.9)
        port.reset_input_buffer()
        if not command(port, "STATUS").startswith(("BENCH version=0.2.0-bench ",
                                                   "BENCH version=0.3.0-bench ",
                                                   "BENCH version=0.4.0-bench ",
                                                   "BENCH version=0.5.0-bench ",
                                                   "BENCH version=0.6.0-bench ",
                                                   "BENCH version=0.7.0-bench ")):
            raise RuntimeError("Check the USB-UART port and install the matching Atlag bench firmware")
        yield port
