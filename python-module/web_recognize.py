import argparse
import contextlib
import json
import math
import sys
from pathlib import Path


def pressure_from_points(points, minimum, maximum):
    cx, cy = points['center']

    def angle(name):
        x, y = points[name]
        if math.hypot(x - cx, y - cy) <= 1:
            raise ValueError('Не удалось определить направление стрелки или границы шкалы.')
        return math.degrees(math.atan2(y - cy, x - cx)) % 360

    start = angle('min')
    span = (angle('max') - start) % 360
    offset = (angle('tip') - start) % 360
    if span < 1 or span > 359:
        raise ValueError('Границы шкалы расположены слишком близко.')
    if offset > span:
        distance_to_min = 360 - offset
        distance_to_max = offset - span
        tolerance = min(5.0, (360 - span) / 4)
        if min(distance_to_min, distance_to_max) <= tolerance:
            offset = 0.0 if distance_to_min < distance_to_max else span
        else:
            raise ValueError('Стрелка находится вне распознанной дуги шкалы.')
    return minimum + (maximum - minimum) * offset / span


def recognize(photo, minimum, maximum):
    from PIL import Image
    from ultralytics import YOLO

    Image.MAX_IMAGE_PIXELS = 25_000_000
    with Image.open(photo) as image:
        if image.format not in ('JPEG', 'PNG'):
            raise ValueError('Поддерживаются только PNG и JPEG.')
        if image.width * image.height > 25_000_000:
            raise ValueError('Изображение слишком большое: максимум 25 мегапикселей.')
        image.verify()
    model = YOLO(str(Path(__file__).with_name('best.pt')))
    result = model.predict(str(photo), imgsz=640, conf=0.15, device='cpu', verbose=False)[0]
    detections = [(result.names[int(box.cls.item())].lower(), float(box.conf.item()),
                   box.xywh[0, :2].tolist(), box.xyxy[0].tolist()) for box in result.boxes]
    gauges = sorted((box for name, _, _, box in detections if name == 'gauge'), key=lambda b: (b[1], b[0]))
    groups = [[] for _ in gauges]
    for name, confidence, point, _ in detections:
        if name not in {'center', 'tip', 'min', 'max'}:
            continue
        matches = []
        for index, (left, top, right, bottom) in enumerate(gauges):
            if left <= point[0] <= right and top <= point[1] <= bottom:
                distance = ((point[0] - (left + right) / 2) / max(1, right - left)) ** 2
                distance += ((point[1] - (top + bottom) / 2) / max(1, bottom - top)) ** 2
                matches.append((distance, index))
        if matches:
            groups[min(matches)[1]].append((name, confidence, point))
    readings, warnings = [], []
    if not gauges:
        warnings.append('Манометр на изображении не обнаружен.')
    for index, (box, parts) in enumerate(zip(gauges, groups), 1):
        selected = {}
        for name, confidence, point in parts:
            if name not in selected or confidence > selected[name][0]:
                selected[name] = (confidence, point)
        if {'center', 'tip', 'min', 'max'} - selected.keys():
            warnings.append(f'Манометр {index}: не распознаны все опорные точки. Нужен более чёткий снимок или ручное уточнение границ в настольном модуле.')
            continue
        points = {name: value[1] for name, value in selected.items()}
        try:
            value = pressure_from_points(points, minimum, maximum)
            readings.append({'pressure': value, 'confidence': min(value[0] for value in selected.values()), 'box': box, 'points': points})
        except ValueError as error:
            warnings.append(f'Манометр {index}: {error}')
    height, width = result.orig_img.shape[:2]
    return {'readings': readings, 'warnings': warnings, 'width': width, 'height': height}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('photo', type=Path)
    parser.add_argument('minimum', type=float)
    parser.add_argument('maximum', type=float)
    args = parser.parse_args()
    if not math.isfinite(args.minimum) or not math.isfinite(args.maximum) or args.minimum >= args.maximum:
        raise ValueError('Некорректная шкала манометра.')
    with contextlib.redirect_stdout(sys.stderr):
        result = recognize(args.photo, args.minimum, args.maximum)
    print(json.dumps(result, ensure_ascii=True, allow_nan=False))


if __name__ == '__main__':
    try:
        main()
    except Exception:
        print(json.dumps({'message': 'Не удалось обработать изображение. Проверьте файл, модель и зависимости Python.'}))
        sys.exit(1)
