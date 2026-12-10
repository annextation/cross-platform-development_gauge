import argparse
import logging
import math
import re
from pathlib import Path


parser = argparse.ArgumentParser()
parser.add_argument("photo", type=Path, nargs="?")
parser.add_argument("minimum", type=float, nargs="?")
parser.add_argument("maximum", type=float, nargs="?")
args = parser.parse_args()
if args.photo is None:
    from tkinter import Tk, filedialog

    picker = Tk()
    picker.withdraw()
    photo = filedialog.askopenfilename(parent=picker, title="Выберите фото манометра")
    picker.destroy()
    if not photo:
        raise SystemExit("Фото не выбрано.")
    args.photo = Path(photo)
if not args.photo.is_file():
    parser.error(f"Image not found: {args.photo}")

class FlashAttentionNoticeFilter(logging.Filter):
    def filter(self, record):
        return not record.getMessage().startswith(
            "FlashAttention is not available on this device."
        )


logging.getLogger("ultralytics.nn.modules.block").addFilter(FlashAttentionNoticeFilter())

from ultralytics import YOLO

model = YOLO(str(Path(__file__).with_name("best.pt")))
threshold = 0.15
result = model.predict(str(args.photo), imgsz=640, conf=threshold, device="cpu", verbose=False)[0]
required = {"center", "tip", "min", "max"}
def group_detections(detections):
    gauges = sorted(
        (xyxy for name, _, _, xyxy in detections if name == "gauge"),
        key=lambda rect: (rect[1], rect[0]),
    )
    groups = [[] for _ in gauges]
    for name, confidence, (x, y), _ in detections:
        if name not in required:
            continue
        matches = []
        for index, (left, top, right, bottom) in enumerate(gauges):
            if left <= x <= right and top <= y <= bottom:
                dx = (x - (left + right) / 2) / max(1, right - left)
                dy = (y - (top + bottom) / 2) / max(1, bottom - top)
                matches.append((dx*dx + dy*dy, index))
        if matches:
            groups[min(matches)[1]].append((name, confidence, [x, y]))
    return list(zip(gauges, groups))


def crop_bounds(gauge):
    height, width = result.orig_img.shape[:2]
    x1, y1, x2, y2 = gauge
    pad = 0.05 * max(x2-x1, y2-y1)
    return (max(0, int(x1-pad)), max(0, int(y1-pad)),
            min(width, math.ceil(x2+pad)), min(height, math.ceil(y2+pad)))


def show_preview(gauge, points, number, reading=None):
    from tkinter import Tk, Frame, Label
    from PIL import Image, ImageDraw, ImageTk

    detections = Image.fromarray(result.plot()[:, :, ::-1])
    needle = Image.fromarray(result.orig_img[:, :, ::-1])
    if "center" in points and "tip" in points:
        ImageDraw.Draw(needle).line(
            [tuple(points["center"][1]), tuple(points["tip"][1])],
            fill="red",
            width=4,
        )
        needle_caption = "Направление стрелки"
    else:
        needle_caption = "Стрелка: не найден центр или кончик"

    bounds = crop_bounds(gauge)
    detections = detections.crop(bounds)
    needle = needle.crop(bounds)
    window = Tk()
    title = f"Манометр {number}"
    window.title(title if reading is None else f"{title} — показание: {reading:.3f}")
    size = (int(window.winfo_screenwidth() * 0.46),
            int(window.winfo_screenheight() * 0.80))
    pictures = []
    for column, (image, caption) in enumerate((
        (detections, "Что нашла модель"),
        (needle, needle_caption),
    )):
        panel = Frame(window)
        panel.grid(row=0, column=column, padx=8, pady=8, sticky="n")
        Label(panel, text=caption).pack()
        image.thumbnail(size)
        picture = ImageTk.PhotoImage(image, master=window)
        pictures.append(picture)
        Label(panel, image=picture).pack()
    result_text = (
        "Не удалось вычислить показание"
        if reading is None
        else f"Показание манометра: {reading:.3f}"
    )
    Label(window, text=result_text, font=("Segoe UI", 16, "bold")).grid(
        row=1, column=0, columnspan=2, pady=(4, 12)
    )
    window.mainloop()


def confirm_scale(gauge, points, scale_candidates, number):
    from tkinter import Tk, Entry, Label, Button, messagebox
    from PIL import Image, ImageTk
    import cv2
    import numpy as np

    source = result.orig_img
    left, top, right, bottom = crop_bounds(gauge)
    crop = source[top:bottom, left:right]
    center = points["center"][1]

    def direction(point):
        return math.degrees(math.atan2(point[1]-center[1], point[0]-center[0])) % 360

    bounds = {name: (points[name][1], "YOLO") for name in ("min", "max") if name in points}
    numbers = []
    radius = min(crop.shape[:2]) / 2
    try:
        from rapidocr import RapidOCR

        engine = RapidOCR()
        gray = cv2.cvtColor(crop, cv2.COLOR_BGR2GRAY)
        contrast = cv2.createCLAHE(clipLimit=3.0).apply(gray)
        for image in (crop, cv2.cvtColor(contrast, cv2.COLOR_GRAY2BGR)):
            output = engine(image)
            if output.boxes is None:
                continue
            for polygon, text, score in zip(output.boxes, output.txts, output.scores):
                text = text.strip().replace("−", "-").replace(",", ".")
                if not re.fullmatch(r"[+-]?[0-9]{1,4}(?:\.[0-9]{1,3})?", text):
                    continue
                x, y = np.asarray(polygon).mean(axis=0) + [left, top]
                if 0.35 <= math.dist((x, y), center)/radius <= 0.90:
                    numbers.append((float(text), (float(x), float(y)), score))
    except Exception as error:
        print(f"OCR unavailable: {error}")

    if len(bounds) == 1:
        known = next(iter(bounds))
        first = bounds[known][0]
        alternatives = [
            point for label, point in scale_candidates
            if label == known and math.dist(point, first) > 1
            and abs((direction(point)-direction(first)+180)%360-180) >= 15
            and left <= point[0] < right and top <= point[1] < bottom
        ]
        if len(alternatives) == 1:
            second = alternatives[0]
            needle = direction(points["tip"][1])
            for minimum, maximum in ((first, second), (second, first)):
                start = direction(minimum)
                span = (direction(maximum)-start) % 360
                if (needle-start) % 360 <= span:
                    bounds = {"min": (minimum, "YOLO"), "max": (maximum, "YOLO")}
                    print("Recovered scale endpoints from two YOLO boxes using the needle arc.")
                    break

    suggested = {}
    for name, (point, _) in bounds.items():
        nearby = [
            (abs((direction(position)-direction(point)+180)%360-180), -score, number)
            for number, position, score in numbers
        ]
        if nearby and min(nearby)[0] <= 12:
            suggested[name] = min(nearby)[2]

    if len(bounds) == 1 and suggested:
        known = next(iter(bounds))
        missing = "max" if known == "min" else "min"
        candidates = [
            (value, position, score) for value, position, score in numbers
            if (value > suggested[known] if missing == "max" else value < suggested[known])
        ]
        if candidates:
            sign = 1 if missing == "max" else -1
            value, position, _ = max(candidates, key=lambda row: (sign*row[0], row[2]))
            bounds[missing] = (position, "OCR")
            suggested[missing] = value

    missing_bounds = {"min", "max"} - bounds.keys()
    if missing_bounds:
        print("Missing scale marks: " + ", ".join(sorted(missing_bounds)), flush=True)
        show_preview(gauge, points, number)
        raise SystemExit(1)

    window = Tk()
    window.title(f"Манометр {number} — подтверждение шкалы")
    preview = Image.fromarray(crop[:, :, ::-1])
    preview.thumbnail((int(window.winfo_screenwidth() * 0.8),
                       int(window.winfo_screenheight() * 0.65)))
    picture = ImageTk.PhotoImage(preview, master=window)
    photo_label = Label(window, image=picture)
    photo_label.grid(row=0, column=0, columnspan=3, padx=8, pady=8)
    status = Label(window, text="Сверьте числа на фото: OCR может ошибаться.")
    status.grid(row=1, column=0, columnspan=3, padx=8)

    fields = {}
    for row, name, provided in ((2, "min", args.minimum), (3, "max", args.maximum)):
        Label(window, text="Минимум" if name == "min" else "Максимум").grid(
            row=row, column=0, padx=8, pady=4
        )
        field = Entry(window)
        field.grid(row=row, column=1)
        value = provided if provided is not None else suggested.get(name)
        if value is not None:
            field.insert(0, f"{value:g}")
        fields[name] = field

    accepted = []

    def accept():
        entered = tuple(fields[name].get() for name in ("min", "max"))
        try:
            low, high = (float(value.replace(",", ".")) for value in entered)
            if not (math.isfinite(low) and math.isfinite(high)):
                raise ValueError
            auto_swap = low > high
            if auto_swap:
                low, high = high, low
            if low >= high:
                raise ValueError
        except ValueError:
            messagebox.showerror("Диапазон", "Введите числа, минимум должен быть меньше максимума.", parent=window)
            return
        if auto_swap:
            bounds["min"], bounds["max"] = bounds["max"], bounds["min"]
            print("Позиции рисок и значения шкалы поменяны местами.")
        else:
            start = direction(bounds["min"][0])
            end = direction(bounds["max"][0])
            span = (end - start) % 360
            offset = (direction(points["tip"][1]) - start) % 360
            tolerance = min(5.0, (360 - span) / 4)
            if 1 <= span < 180 and span + tolerance < offset < 360 - tolerance:
                bounds["min"], bounds["max"] = bounds["max"], bounds["min"]
                print("Позиции рисок исправлены по рабочей дуге; числа сохранены.")
        accepted.append((low, high))
        window.destroy()

    Button(window, text="Подтвердить", command=accept).grid(
        row=4, column=0, columnspan=3, pady=8
    )
    window.mainloop()
    if not accepted:
        raise SystemExit("Расчёт отменён.")
    for name, (point, _) in bounds.items():
        points[name] = (None, point)
    return accepted[0]


def read_meter(gauge, detections, number):
    points = {}
    scale_candidates = []
    for name, confidence, point in detections:
        if name in {"min", "max"}:
            scale_candidates.append((name, point))
        if name not in points or confidence > points[name][0]:
            points[name] = confidence, point

    missing = {"center", "tip"} - points.keys()
    if missing:
        print("Missing detections: " + ", ".join(sorted(missing)), flush=True)
        show_preview(gauge, points, number)
        raise SystemExit(1)

    minimum, maximum = confirm_scale(gauge, points, scale_candidates, number)
    cx, cy = points["center"][1]

    def angle(name):
        x, y = points[name][1]
        if math.hypot(x - cx, y - cy) <= 1:
            print(f"Invalid direction: {name}", flush=True)
            show_preview(gauge, points, number)
            raise SystemExit(1)
        return math.degrees(math.atan2(y - cy, x - cx)) % 360

    start = angle("min")
    span = (angle("max") - start) % 360
    offset = (angle("tip") - start) % 360
    if span < 1 or span > 359:
        print("Scale endpoints are too close", flush=True)
        show_preview(gauge, points, number)
        raise SystemExit(1)
    if offset > span:
        distance_to_min = 360 - offset
        distance_to_max = offset - span
        edge_tolerance = min(5.0, (360 - span) / 4)
        if min(distance_to_min, distance_to_max) <= edge_tolerance:
            offset = 0.0 if distance_to_min < distance_to_max else span
        else:
            print(
                f"Needle is outside the detected scale arc"
                f"(min: {distance_to_min:.2f} deg, max: {distance_to_max:.2f} deg)",
                flush=True,
            )
            show_preview(gauge, points, number)
            raise SystemExit(1)

    value = minimum + (maximum - minimum) * offset / span
    print(f"Reading: {value:.3f}")
    print(f"Needle: {offset:.2f} deg from minimum; scale span: {span:.2f} deg")
    show_preview(gauge, points, number, value)


detections = [
    (result.names[int(box.cls.item())].lower(), box.conf.item(),
     box.xywh[0, :2].tolist(), box.xyxy[0].tolist())
    for box in result.boxes
]
meters = group_detections(detections)
print(f"Манометров найдено: {len(meters)}")
if not meters:
    raise SystemExit("Манометр на фото не найден.")
for number, (gauge, parts) in enumerate(meters, 1):
    print(f"\nМанометр {number}/{len(meters)}", flush=True)
    try:
        read_meter(gauge, parts, number)
    except SystemExit as error:
        if isinstance(error.code, str):
            print(error.code)
