import unittest
from event_tracker import EventTracker


def box(x=0):
    return {'x1': x, 'y1': 0, 'x2': x + 100, 'y2': 100}


class TrackerTests(unittest.TestCase):
    def test_confirmation_and_persistent_suppression(self):
        tracker = EventTracker()
        self.assertFalse(tracker.analyze([box()], 0))
        self.assertFalse(tracker.analyze([box(2)], 1))
        self.assertTrue(tracker.analyze([box(3)], 2))
        for timestamp in range(3, 200):
            self.assertFalse(tracker.analyze([box(4)], timestamp))

    def test_different_regions_do_not_share_confirmation(self):
        tracker = EventTracker()
        for timestamp in range(10):
            self.assertFalse(tracker.analyze([box(500 if timestamp % 2 else 0)], timestamp))

    def test_clear_and_cooldown(self):
        tracker = EventTracker(clear_frames=2)
        for timestamp in range(3):
            result = tracker.analyze([box()], timestamp)
        self.assertTrue(result)
        tracker.analyze([], 3)
        tracker.analyze([], 4)
        for timestamp in range(5, 61):
            self.assertFalse(tracker.analyze([box()], timestamp))
        self.assertTrue(tracker.analyze([box()], 62))

    def test_gap_breaks_consecutive_frames(self):
        tracker = EventTracker()
        tracker.analyze([box()], 0)
        tracker.analyze([], 1)
        self.assertFalse(tracker.analyze([box()], 2))
        self.assertFalse(tracker.analyze([box()], 3))
        self.assertTrue(tracker.analyze([box()], 4))

    def test_disconnect_does_not_inherit_old_confirmation(self):
        tracker = EventTracker()
        tracker.analyze([box()], 0)
        tracker.analyze([box()], 1)
        self.assertFalse(tracker.analyze([box()], 60))
        self.assertFalse(tracker.analyze([box()], 61))
        self.assertTrue(tracker.analyze([box()], 62))


if __name__ == '__main__':
    unittest.main()
