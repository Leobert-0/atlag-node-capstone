"""ESP-14. Synthetic USB checks by default. Only --target requests real frames."""
import argparse

from check_journal import command, connect, fields, require, status, supported
from check_vision import CASES

# Expected result and, for intact high-contrast targets, exact crop coordinates.
TRIALS = [
    ("CENTER", "ALIGNED", (24, 24)),
    ("LIMIT", "ALIGNED", (29, 19)),
    ("RIGHT", "SHIFTED", (30, 24)),
    ("UP", "SHIFTED", (24, 8)),
    ("CLIPPED", "NO_TARGET", None),
    ("DARK", "DARK", None),
    ("BRIGHT", "BRIGHT", None),
    ("FLAT", "LOW_CONTRAST", None),
    ("BLUR", "BLUR", None),
    ("SOLID", "NO_TARGET", None),
    ("CENTER", "ALIGNED", (24, 24)),
]


def validate(reply, mode, source, previous_end):
    row = fields(reply, "ALIGN")
    require(row["source"] == source and
            (int(row["width"]), int(row["height"])) == CASES[mode][:2], "Wrong input")
    start, frame, end = (int(row[k]) for k in ("start_us", "frame_us", "end_us"))
    require(previous_end < start < end, "Clock went backwards or board restarted")
    require(start <= frame < end if source == "TARGET" else frame == 0, "Invalid frame time")
    low, high = int(row["low"]), int(row["high"])
    require(0 <= low <= high <= 255, "Invalid exposure range")
    x, y, w, h = (int(row[k]) for k in ("x", "y", "w", "h"))
    require(0 <= x <= x + w <= 96 and 0 <= y <= y + h <= 96, "Outside crop")
    require(row["result"] in {result for _, result, _ in TRIALS}, "Unknown result")
    if row["result"] in ("ALIGNED", "SHIFTED"):
        require(high - low >= 60, "Insufficient contrast")
        require(36 <= w <= 60 and 36 <= h <= 60 and abs(w - h) <= 6 and
                int(row["edges"]) >= w + h, "Invalid marker")
        centered = max(abs(x + w / 2 - 48), abs(y + h / 2 - 48)) <= 5
        require(centered == (row["result"] == "ALIGNED"), "Position disagrees with result")
    return end, row


def replay(port, usable):
    # Exercise the existing monitor with a deliberately confident synthetic Clear.
    # A rejected crop must suppress it even with a known steady low baseline.
    require(command(port, "RESET") == "SYNTHETIC RESET", "Reset failed")
    flag = int(not usable)
    for sec, cm, expected in [
        (0, 12, "UNDETERMINED - - 15"),
        (900, 12, "NORMAL - 0 15" if usable else "UNDETERMINED - 0 15"),
        (1800, 40, "CRITICAL CRITICAL 28 2"),
        (2700, 12, "NORMAL CRITICAL -28 15" if usable else "UNDETERMINED CRITICAL -28 2"),
    ]:
        reply = command(port, f"SAMPLE {sec} {cm} CLEAR 3.92 {flag} 0.91")
        require(reply == f"SYNTHETIC {expected} no send", f"Unexpected decision at {sec}: {reply}")


def synthetic(port):
    for bad in ("ALIGN", "ALIGN QVGA", "ALIGN UXGA CENTER", "ALIGN VGA UNKNOWN",
                "ALIGN QVGA CENTER EXTRA"):
        require(command(port, bad) == "REJECT", "Malformed command accepted")
    end = 0
    for mode in CASES:
        for source, expected, origin in TRIALS:
            reply = command(port, f"ALIGN {mode} {source}", timeout=10)
            print(reply, flush=True)
            end, row = validate(reply, mode, source, end)
            require(row["result"] == expected, f"Expected {expected}")
            if origin:
                box = tuple(int(row[k]) for k in ("x", "y", "w", "h"))
                require(box == (*origin, 48, 48), "Wrong target box")
            replay(port, row["result"] == "ALIGNED")
    require(command(port, "RESET") == "SYNTHETIC RESET", "Final reset failed")


def framing_guide(image):
    from PIL import ImageDraw

    # The cyan outline marks the exact exclusive QVGA crop. Green is the
    # desired outer marker at its nominal scale inside that crop.
    draw = ImageDraw.Draw(image)
    draw.rectangle((64, 24, 255, 215), outline="cyan", width=2)
    draw.rectangle((112, 72, 207, 167), outline="lime", width=2)
    return image


def framing_tip(w, h):
    if max(w, h) > 60 and min(w, h) >= 36:
        return "Check the cyan border. If it is white, move back a little."
    if 0 < max(w, h) < 36:
        return "Move closer and keep all four corners visible."
    return "Aim straight at the full square with a white margin."


def physical(port):
    import tkinter as tk

    phases = [("Center the square", "ALIGNED"), ("Shift slightly sideways", "SHIFTED"),
              ("Return to center", "ALIGNED")]
    step = end = 0
    root = tk.Tk()
    root.attributes("-fullscreen", True)
    root.bind("<Escape>", lambda _: root.destroy())
    canvas = tk.Canvas(root, bg="white", highlightthickness=0)
    canvas.pack(fill="both", expand=True)
    cx, cy = root.winfo_screenwidth() // 2, root.winfo_screenheight() // 2
    for radius, color in ((cy * 3 // 10, "black"), (cy * 3 // 20, "white")):
        canvas.create_rectangle(cx-radius, cy-radius, cx+radius, cy+radius, fill=color, outline="")
    title = canvas.create_text(cx, cy * .09, text="1 / 3    Center the square", font=("Segoe UI", 18))
    detail = canvas.create_text(cx, cy * 1.78, text="Aim at the square only. Esc to exit.",
                                font=("Segoe UI", 13))
    picture = canvas.create_image(cx // 4, cy)
    canvas.create_text(cx // 4, cy * .53, text="Match the square to green.\nKeep the cyan border on white.",
                       font=("Segoe UI", 11), justify="center")

    def clear_preview():
        canvas.itemconfigure(picture, image="")
        canvas.photo = None
        root.update_idletasks()

    def preview():
        from PIL import ImageTk
        from preview import read_frame

        clear_preview()
        try:
            image, _ = read_frame(port)
            guide = framing_guide(image)
            width = min(400, cx * 9 // 20, cy)
            canvas.photo = ImageTk.PhotoImage(guide.resize((width, width * 3 // 4)))
            canvas.itemconfigure(picture, image=canvas.photo)
            canvas.itemconfigure(detail, text="Local snapshot only. Adjust position, then click Capture one frame.")
        except (TimeoutError, OSError, ValueError, RuntimeError):
            canvas.itemconfigure(detail, text="Preview failed. Press Esc and check the USB connection.")
            guide_button.config(state="disabled")
            button.config(state="disabled")

    def capture():
        nonlocal step, end
        button.config(state="disabled")
        guide_button.config(state="disabled")
        clear_preview()
        try:
            reply = command(port, "ALIGN QVGA TARGET", timeout=10)
            end, row = validate(reply, "QVGA", "TARGET", end)
        except (TimeoutError, OSError, ValueError, KeyError, RuntimeError) as error:
            print(f"Target check failed: {error}", flush=True)
            canvas.itemconfigure(detail, text="Capture failed. Press Esc and check the USB connection.")
            return
        print(reply, flush=True)
        x, y, w, h = (int(row[k]) for k in ("x", "y", "w", "h"))
        guidance = {
            "DARK": "Increase screen brightness.",
            "BRIGHT": "Check framing and reduce glare.",
            "LOW_CONTRAST": "Check that the entire square is visible.",
            "BLUR": "Hold still and check focus.",
            "NO_TARGET": f"Box {w} × {h}. {framing_tip(w, h)}",
        }
        offset = f"Size {w} × {h} (aim for 48)    Offset {x+w/2-48:+g}, {y+h/2-48:+g}"
        message = f"{row['result']}    {guidance.get(row['result'], offset)}    Esc to exit"
        canvas.itemconfigure(detail, text=message)
        if row["result"] == phases[step][1]:
            step += 1
        if step == len(phases):
            canvas.itemconfigure(title, text="All three checks passed. Press Esc to finish.")
        else:
            canvas.itemconfigure(title, text=f"{step+1} / 3    {phases[step][0]}")
            button.config(state="normal")
            guide_button.config(state="normal")

    guide_button = tk.Button(root, text="Preview once on PC", command=preview, font=("Segoe UI", 12))
    canvas.create_window(cx // 4, cy * 1.48, window=guide_button)
    button = tk.Button(root, text="Capture one frame", command=capture, font=("Segoe UI", 12))
    canvas.create_window(cx, cy * 1.91, window=button)
    root.mainloop()
    require(step == len(phases), "Physical alignment trial incomplete")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("port")
    parser.add_argument("--target", action="store_true", help="Show target and enable manual captures")
    args = parser.parse_args()
    with connect(args.port) as device:
        boot = command(device, "STATUS")
        require(supported(boot, 11) and "model=none network=off" in boot, "Use 0.11.0-bench")
        before = status(device)
        if args.target:
            physical(device)
        else:
            synthetic(device)
        require(status(device) == before and command(device, "STATUS") == boot, "Board state changed")
        print("PASS", "physical screen target" if args.target else "synthetic targets and rule replay")
