"""Length-prefixed JPEG input; JSON predictions and annotated event evidence output."""
import base64
import json
import os
import struct
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

from event_tracker import EventTracker


def emit(value):
    print(json.dumps(value), flush=True)


def read_exact(size):
    data = bytearray()
    while len(data) < size:
        chunk = sys.stdin.buffer.read(size - len(data))
        if not chunk:
            return None
        data.extend(chunk)
    return bytes(data)


def main():
    # Ultralytics logs go to stderr; stdout is exclusively the bridge protocol.
    protocol = sys.stdout
    sys.stdout = sys.stderr
    import cv2
    import numpy as np
    from ultralytics import YOLO
    model = YOLO(os.environ.get('AI_MODEL_PATH', str(Path(__file__).parent / 'models/eco-aidetection.torchscript')), task='detect')
    threshold = float(os.environ.get('AI_CONFIDENCE_THRESHOLD', '0.40'))
    tracker = EventTracker(int(os.environ.get('AI_MIN_CONFIRMED_FRAMES', '3')),
                           float(os.environ.get('AI_EVENT_COOLDOWN_SECONDS', '60')),
                           int(os.environ.get('AI_CLEAR_FRAMES', '5')),
                           max(30, 3 / float(os.environ.get('AI_INFERENCE_FPS', '1'))))
    camera_id = sys.argv[1]
    # Warm up and validate the supplied model before reporting readiness.
    model.predict(np.zeros((640, 640, 3), dtype=np.uint8), conf=threshold, verbose=False,
                  device=os.environ.get('AI_DEVICE', 'cpu'), imgsz=640)
    sys.stdout = protocol
    emit({'type': 'ready'})
    while True:
        header = read_exact(4)
        if header is None:
            return
        size = struct.unpack('>I', header)[0]
        if not 0 < size <= 8_000_000:
            return
        jpeg = read_exact(size)
        if jpeg is None:
            return
        timestamp = datetime.now(timezone.utc).isoformat()
        try:
            frame = cv2.imdecode(np.frombuffer(jpeg, dtype=np.uint8), cv2.IMREAD_COLOR)
            if frame is None:
                raise ValueError('Invalid JPEG frame')
            sys.stdout = sys.stderr
            result = model.predict(frame, conf=threshold, classes=[0], verbose=False,
                                   device=os.environ.get('AI_DEVICE', 'cpu'), imgsz=640)[0]
            sys.stdout = protocol
            boxes = []
            for box in result.boxes:
                x1, y1, x2, y2 = box.xyxy[0].tolist()
                boxes.append({'class': 'trash', 'confidence': float(box.conf[0]),
                              'x1': x1, 'y1': y1, 'x2': x2, 'y2': y2,
                              'camera_id': camera_id, 'detected_at': timestamp})
            message = {'type': 'prediction', 'camera_id': camera_id, 'detected_at': timestamp,
                       'width': frame.shape[1], 'height': frame.shape[0], 'detections': boxes}
            if tracker.analyze(boxes, time.monotonic()):
                evidence = frame.copy()
                for box in boxes:
                    a = (int(box['x1']), int(box['y1']))
                    b = (int(box['x2']), int(box['y2']))
                    cv2.rectangle(evidence, a, b, (0, 255, 180), 2)
                    cv2.putText(evidence, f"Trash {box['confidence']:.0%}", (a[0], max(20, a[1] - 6)),
                                cv2.FONT_HERSHEY_SIMPLEX, 0.6, (0, 255, 180), 2)
                ok, encoded = cv2.imencode('.jpg', evidence, [cv2.IMWRITE_JPEG_QUALITY, 85])
                if ok:
                    message['evidence'] = base64.b64encode(encoded).decode('ascii')
            emit(message)
        except Exception:
            sys.stdout = protocol
            # Never emit model/camera/config details to the browser.
            emit({'type': 'error'})


if __name__ == '__main__':
    main()
