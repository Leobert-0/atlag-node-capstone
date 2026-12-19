"""Display one QVGA frame per USB request without a server, storage or telemetry."""
import argparse
from concurrent.futures import ThreadPoolExecutor
from io import BytesIO
import time
import zlib

from PIL import Image

from bench_usb import command, connect


def read_frame(port):
    header = command(port, "FRAME", timeout=12).split()
    if len(header) != 3 or header[0] != "FRAME":
        raise RuntimeError("Camera did not supply a frame")
    length = int(header[1])
    if not 4 <= length <= 40_000:
        raise ValueError("Unexpected frame size")
    # Keep the UART settings unchanged while the JPEG is already in flight.
    deadline = time.monotonic() + 5
    data = bytearray()
    while len(data) < length and time.monotonic() < deadline:
        data.extend(port.read(length - len(data)))
    if len(data) != length or zlib.crc32(data) != int(header[2], 16):
        raise ValueError("Incomplete or corrupted frame")
    if not data.startswith(b"\xff\xd8") or not data.endswith(b"\xff\xd9"):
        raise ValueError("Invalid JPEG markers")
    with Image.open(BytesIO(data), formats=["JPEG"]) as image:
        if image.size != (320, 240):
            raise ValueError("Unexpected frame dimensions")
        return image.convert("RGB"), length


def preview(port):
    import tkinter as tk
    from PIL import ImageTk

    root = tk.Tk()
    root.title("Atlag   /   Camera bench")
    root.configure(bg="#fefdfc", padx=24, pady=20)
    title = tk.Label(root, text="Camera preview", font=("Segoe UI", 19, "bold"),
                     bg="#fefdfc", fg="#25221e")
    title.grid(row=0, column=0, sticky="w")
    tk.Label(root, text=f"OV2640    /    {port.port}    /    320 × 240",
             bg="#fefdfc", fg="#6f6c69", font=("Segoe UI", 10)).grid(row=0, column=1, sticky="e")
    canvas = tk.Canvas(root, width=640, height=480, bg="#25221e", highlightthickness=0)
    canvas.grid(row=1, column=0, columnspan=2, pady=16)
    picture = canvas.create_image(0, 0, anchor="nw")
    message = canvas.create_text(320, 240, fill="white", font=("Segoe UI", 14))
    note = tk.Label(root, text="USB only. No frames saved.", bg="#fefdfc", fg="#6f6c69",
                    font=("Segoe UI", 11))
    note.grid(row=2, column=0, sticky="w")
    toggle = tk.Button(root, bg="#bb3629", fg="white", font=("Segoe UI", 11, "bold"),
                       relief="flat", padx=16, pady=9)
    toggle.grid(row=2, column=1, sticky="e")
    active = False
    pending = None
    frames = 0

    def switch():
        nonlocal active
        active = not active
        toggle.configure(text="Pause" if active else "Resume")
        canvas.itemconfigure(message, text="Connecting…" if active else "Preview paused")
        canvas.itemconfigure(picture, image="")
        canvas.photo = None
        note.configure(text="USB only. No frames saved.")

    def update():
        nonlocal pending, frames
        if pending and pending.done():
            try:
                image, size = pending.result()
                if active:
                    frames += 1
                    canvas.photo = ImageTk.PhotoImage(image.resize((640, 480)))
                    canvas.itemconfigure(picture, image=canvas.photo)
                    canvas.itemconfigure(message, text="")
                    note.configure(text=f"Frame {frames}    ·    {size:,} bytes    ·    USB only, no recording")
            except (OSError, RuntimeError, ValueError):
                if active:
                    switch()
                canvas.itemconfigure(message, text="Frame unavailable. Check USB and resume.")
            pending = None
        if active and pending is None:
            pending = worker.submit(read_frame, port)
        root.after(50, update)

    with ThreadPoolExecutor(max_workers=1) as worker:
        toggle.configure(command=switch)
        switch()
        update()
        root.mainloop()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("port")
    parser.add_argument("--check", action="store_true", help="Verify five frames and exit without a window")
    args = parser.parse_args()
    with connect(args.port) as device:
        if args.check:
            for i in range(5):
                start = time.monotonic()
                frame, length = read_frame(device)
                print(f"Frame {i+1} RGB {frame.size} {length} bytes CRC OK {time.monotonic()-start:.3f}s")
        else:
            preview(device)
