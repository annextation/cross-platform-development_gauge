import argparse
import re
from itertools import combinations
from pathlib import Path
from tkinter import Tk, filedialog
from ultralytics import YOLO
from rapidocr import RapidOCR
import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

parser = argparse.ArgumentParser()
parser.add_argument("photo", nargs="?")
args = parser.parse_args()
photo = args.photo
if not photo:
    window = Tk()
    window.withdraw()
    photo = filedialog.askopenfilename(parent=window, title="Select gauge photo")
    window.destroy()
if not photo:
    raise SystemExit("No photo selected")

model = YOLO(str(Path(__file__).with_name("best.pt")))
result = model.predict(photo, imgsz=640, conf=0.15, device="cpu", verbose=False)[0]
gauges = [box for box in result.boxes if result.names[int(box.cls.item())].lower() == "gauge"]
if not gauges:
    raise SystemExit("Gauge not detected")
box = max(gauges, key=lambda item: item.conf.item())
x1, y1, x2, y2 = box.xyxy[0].tolist()
dx, dy = (x2-x1)*0.05, (y2-y1)*0.05
image = result.orig_img
height, width = image.shape[:2]
left, top = max(0, int(x1-dx)), max(0, int(y1-dy))
crop = image[top:min(height,int(y2+dy+1)),
             left:min(width,int(x2+dx+1))].copy()
engine = RapidOCR(params={
    "Det.thresh": 0.20,
    "Det.box_thresh": 0.35,
    "Global.text_score": 0.30,
})
def recognize(ocr_image, label, rows):
    print(f"\n{label}")
    preview = Image.fromarray(ocr_image[:, :, ::-1])
    draw = ImageDraw.Draw(preview)
    font = ImageFont.load_default(size=max(18, preview.width // 42))
    if rows:
        for polygon, text, score in rows:
            polygon = np.asarray(polygon)
            normalized = text.strip().replace("\u2212", "-").replace(",", ".")
            numeric = bool(re.fullmatch(r"[+-]?[0-9]+(?:\.[0-9]+)?", normalized))
            points = [tuple(point) for point in polygon.tolist()]
            color = "lime" if numeric else "orange"
            draw.line(points + [points[0]], fill=color, width=3)
            x = max(0, min(point[0] for point in points))
            y = max(0, min(point[1] for point in points) - font.size - 4)
            caption = f"{text} ({score:.0%})"
            bounds = draw.textbbox((x, y), caption, font=font)
            draw.rectangle(bounds, fill="black")
            draw.text((x, y), caption, fill=color, font=font)
            print(f"{text!r}: {score:.1%}, {polygon.mean(axis=0).round().astype(int).tolist()}")
    else:
        print("No text recognized")
    return preview

gray = cv2.cvtColor(crop, cv2.COLOR_BGR2GRAY)
contrast = cv2.createCLAHE(clipLimit=3.0, tileGridSize=(8, 8)).apply(gray)
contrast = cv2.cvtColor(contrast, cv2.COLOR_GRAY2BGR)

def rapid_rows(image):
    output = engine(image)
    if output.boxes is None or output.txts is None:
        return []
    return list(zip(output.boxes, output.txts, output.scores))


def find_point(name):
    candidates = []
    for detection in result.boxes:
        if result.names[int(detection.cls.item())].lower() != name:
            continue
        x, y = detection.xywh[0, :2].tolist()
        if x1 <= x <= x2 and y1 <= y <= y2:
            candidates.append((detection.conf.item(), (x-left, y-top)))
    return max(candidates)[1] if candidates else None


def estimate(rows, center, tip):
    radius = min(x2-x1, y2-y1) / 2
    candidates = []
    for polygon, text, score in sorted(rows, key=lambda row: row[2], reverse=True):
        text = text.strip().replace("\u2212", "-").replace(",", ".")
        if not re.fullmatch(r"[+-]?[0-9]{1,4}(?:\.[0-9]{1,3})?", text):
            continue
        vector = np.asarray(polygon).mean(axis=0) - center
        distance = np.linalg.norm(vector) / radius
        if not 0.35 <= distance <= 0.85:
            continue
        direction = np.degrees(np.arctan2(vector[1], vector[0])) % 360
        if any(abs((direction-other+180) % 360-180) < 5 for other, _ in candidates):
            continue
        candidates.append((direction, float(text)))

    if len(candidates) < 3:
        return None

    angles, values = np.asarray(sorted(candidates)).T
    gap = np.argmax(np.diff(np.r_[angles, angles[0]+360]))
    start = angles[(gap+1) % len(angles)]
    angles = (angles-start) % 360
    vector = np.asarray(tip)-center
    if np.linalg.norm(vector) <= 1:
        return None
    needle = (np.degrees(np.arctan2(vector[1], vector[0]))-start) % 360

    fits = []
    for i, j in combinations(range(len(values)), 2):
        slope = (values[j]-values[i]) / (angles[j]-angles[i])
        if slope <= 0:
            continue
        intercept = values[i]-slope*angles[i]
        errors = abs((values-intercept)/slope-angles)
        inliers = errors <= 5
        if inliers.sum() < max(3, len(values)//2+1):
            continue
        if not angles[inliers].min() <= needle <= angles[inliers].max():
            continue
        fits.append((int(inliers.sum()), errors[inliers].mean(), inliers))

    if not fits:
        return None
    _, _, keep = min(fits, key=lambda fit: (-fit[0], fit[1]))
    order = np.argsort(angles[keep])
    used_angles, used_values = angles[keep][order], values[keep][order]
    if np.any(np.diff(used_values) <= 0):
        return None
    return (float(np.interp(needle, used_angles, used_values)),
            used_values.tolist(), (used_angles[[0, -1]] + start) % 360)


width, height = crop.shape[1], crop.shape[0]
comparison = Image.new("RGB", (width * 2, height + 64), "white")
labels = ImageDraw.Draw(comparison)
font = ImageFont.load_default(size=max(18, width // 45))
all_rows = []
for column, (variant, image) in enumerate((("Original", crop), ("Contrast", contrast))):
    rows = rapid_rows(image)
    all_rows.extend(rows)
    title = f"RapidOCR | {variant}"
    labels.text((column * width + 8, 4), title, fill="black", font=font)
    comparison.paste(recognize(image, title, rows), (column * width, 32))

for name, color in (("min", "#3fe8ff"), ("max", "#ff76e8")):
    point = find_point(name)
    if point is None:
        print(f"YOLO {name}: not detected")
        continue
    x, y = point
    print(f"YOLO {name}: ({x:.0f}, {y:.0f})")
    for column in range(2):
        px, py = column * width + x, y + 32
        labels.ellipse((px-9, py-9, px+9, py+9), outline=color, width=4)
        caption = f"YOLO {name}"
        origin = (px + 12, py)
        labels.rectangle(labels.textbbox(origin, caption, font=font), fill="black")
        labels.text(origin, caption, fill=color, font=font)

center, tip = find_point("center"), find_point("tip")
reading = estimate(all_rows, center, tip) if center is not None and tip is not None else None
if reading is None:
    summary = "No reading: missing needle points or consistent scale labels around it."
else:
    value, used, endpoints = reading
    for direction, endpoint in zip(endpoints, (used[0], used[-1])):
        for column in range(2):
            cx, cy = center[0] + column * width, center[1] + 32
            radians = np.radians(direction)
            length = min(x2-x1, y2-y1) * 0.30
            px, py = cx + length*np.cos(radians), cy + length*np.sin(radians)
            labels.line((cx, cy, px, py), fill="yellow", width=4)
            labels.text((px, py), f"OCR {endpoint:g}", fill="yellow",
                        font=font, stroke_width=2, stroke_fill="black")
    summary = f"Reading: {value:.3g} | OCR interval: {used[0]:g} to {used[-1]:g}"
    print(f"Scale labels used: {used}")
print(summary)
labels.text((8, height + 36), summary, fill="black", font=font)
comparison.show()
