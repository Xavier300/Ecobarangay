"""Exercise the actual TorchScript worker protocol with a JPEG or a blank frame."""
import argparse
import json
import os
import struct
import subprocess
import sys
from pathlib import Path

import cv2
import numpy as np

parser = argparse.ArgumentParser()
parser.add_argument('--image', type=Path, help='Optional image containing visible trash')
args = parser.parse_args()
frame = cv2.imread(str(args.image)) if args.image else np.zeros((540, 960, 3), dtype=np.uint8)
if frame is None:
    raise SystemExit('Could not read the test image')
ok, encoded = cv2.imencode('.jpg', frame)
assert ok
jpeg = encoded.tobytes()
packet = struct.pack('>I', len(jpeg)) + jpeg
env = {**os.environ, 'AI_DEVICE': 'cpu', 'AI_MIN_CONFIRMED_FRAMES': '3'}
result = subprocess.run([sys.executable, str(Path(__file__).with_name('garbage_detector.py')), 'cam-01'],
                        input=packet * 3, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                        env=env, timeout=120)
if result.returncode:
    sys.stderr.buffer.write(result.stderr)
    raise SystemExit(result.returncode)
messages = [json.loads(line) for line in result.stdout.decode().splitlines()]
assert messages[0]['type'] == 'ready'
predictions = [m for m in messages if m['type'] == 'prediction']
assert len(predictions) == 3, messages
for prediction in predictions:
    assert prediction['camera_id'] == 'cam-01'
    assert (prediction['width'], prediction['height']) == (frame.shape[1], frame.shape[0])
    for box in prediction['detections']:
        assert box['class'] == 'trash' and 0.4 <= box['confidence'] <= 1
        assert 0 <= box['x1'] < box['x2'] <= frame.shape[1]
        assert 0 <= box['y1'] < box['y2'] <= frame.shape[0]
assert not any('evidence' in p for p in predictions[:2])
print(f"PASS actual TorchScript warmup and 3-frame worker protocol; boxes: {[len(p['detections']) for p in predictions]}; evidence events: {sum('evidence' in p for p in predictions)}")
