"""Bounded COM port operations for the bench firmware. Never log serial contents."""
from contextlib import contextmanager
import time


def command(port, line, timeout=4):
    port.write((line + "\n").encode("ascii"))
    return read_reply(port, timeout)


def read_reply(port, timeout=4):
    deadline = time.monotonic() + timeout
    # A camera reply may start just before a serial timeout. Keep the prefix
    # until newline, and discard an oversized line including its suffix.
    pending = bytearray()
    oversized = False
    while time.monotonic() < deadline:
        data = port.read_until(b"\n", size=600)
        if len(pending) + len(data) > 600:
            oversized = True
        if not oversized:
            pending.extend(data)
        if data.endswith(b"\n"):
            if not oversized and pending.startswith(b"ATLAG "):
                return pending[6:].decode("ascii").strip()
            pending.clear()
            oversized = False
    raise TimeoutError("No reply from the Atlag bench firmware")


LATEST_MINOR = 13


def supported(status, minimum=2):
    minor = next((v for v in range(minimum, LATEST_MINOR + 1)
                  if status.startswith(f"BENCH version=0.{v}.0-bench ")), None)
    if minor is None:
        return False
    if "model=" in status:
        model = "patch-v1" if minor >= 12 else "none"
        return status.endswith(f"probe=disabled model={model} network=off")
    return True


@contextmanager
def connect(name):
    import serial

    port = serial.Serial(port=None, baudrate=115200, timeout=0.4, write_timeout=2)
    port.dtr = port.rts = False
    port.port = name
    with port:
        if hasattr(port, "set_buffer_size"):
            port.set_buffer_size(rx_size=65536, tx_size=4096)
        time.sleep(0.9)
        port.reset_input_buffer()
        if not supported(command(port, "STATUS")):
            raise RuntimeError("Check the USB-UART port and install the matching Atlag bench firmware")
        yield port
