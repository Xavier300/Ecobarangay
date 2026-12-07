"""Spatial confirmation and persistent-region suppression, independent of YOLO."""


def iou(a, b):
    intersection = max(0, min(a['x2'], b['x2']) - max(a['x1'], b['x1'])) * max(
        0, min(a['y2'], b['y2']) - max(a['y1'], b['y1']))
    area = lambda box: (box['x2'] - box['x1']) * (box['y2'] - box['y1'])
    return intersection / max(1, area(a) + area(b) - intersection)


class EventTracker:
    def __init__(self, confirmed_frames=3, cooldown=60, clear_frames=5, max_gap_seconds=30):
        self.confirmed_frames = confirmed_frames
        self.cooldown = cooldown
        self.clear_frames = clear_frames
        self.tracks = []
        self.last_event = float('-inf')
        self.last_analyzed = None
        self.max_gap_seconds = max_gap_seconds

    def analyze(self, boxes, now):
        if self.last_analyzed is not None and now - self.last_analyzed > self.max_gap_seconds:
            for track in self.tracks:
                track['count'] = 0
        self.last_analyzed = now
        # One-to-one matches; a different pile cannot inherit confirmation.
        unmatched = list(boxes)
        for track in self.tracks:
            matches = [(iou(track['box'], box), index) for index, box in enumerate(unmatched)]
            overlap, index = max(matches, default=(0, -1))
            if overlap >= 0.3:
                track['box'] = unmatched.pop(index)
                track['count'] += 1
                track['missing'] = 0
            else:
                track['missing'] += 1
                track['count'] = 0
        self.tracks = [t for t in self.tracks if t['missing'] < self.clear_frames]
        self.tracks.extend({'box': b, 'count': 1, 'missing': 0, 'emitted': False} for b in unmatched)
        eligible = [t for t in self.tracks if not t['emitted'] and t['count'] >= self.confirmed_frames]
        if not eligible or now - self.last_event < self.cooldown:
            return False
        for track in eligible:
            track['emitted'] = True
        self.last_event = now
        return True
