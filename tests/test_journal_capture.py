"""Synthetic capture-time association, precision and durable image-record checks."""
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'src'))
from journal_capture import JournalIndex
from screenshot_companion import ScreenshotQueue, Settings, ImageRefusal
from tests.test_planner import synthetic_bmp, decode_test_png_rgba_header
from image_planner import bmp_to_png

STAMP = '2026-01-02T12:30:00Z'
SECONDS = datetime.fromisoformat(STAMP.replace('Z', '+00:00')).timestamp()


def event(name='Screenshot_0001.bmp', stamp=STAMP, **fields):
    return {'timestamp': stamp, 'event': 'Screenshot', 'Filename': '_Screenshots/' + name,
            'Width': 73, 'Height': 29, 'System': 'Synthetic System', 'Body': 'Synthetic Body',
            'Latitude': 12.345678901234, 'Longitude': -23.456789012345, **fields}


def line(value):
    return (json.dumps(value) + '\n').encode()


def image_record(name='Screenshot_0001.bmp', seconds=SECONDS, sha='a' * 64):
    return {'name': name, 'mtimeNs': int(seconds * 1e9), 'sourceWidth': 73,
            'sourceHeight': 29, 'sha256': sha}


class JournalTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        self.journal = self.root / 'Journal.260102123000.01.log'
        self.index = JournalIndex(self.root)

    def tearDown(self):
        self.temp.cleanup()

    def test_exact_capture_fields_ignore_later_position_and_preserve_lexemes(self):
        raw = ('{"event":"Screenshot","timestamp":"' + STAMP + '",'
               '"Filename":"_Screenshots/Screenshot_0001.bmp","Width":73,"Height":29,'
               '"System":"Synthetic System","Body":"Synthetic Body",'
               '"Latitude":12.345678901234567890,"Longitude":-23.000000000000000001}\n').encode()
        self.journal.write_bytes(raw + line({'event': 'Location', 'StarSystem': 'Elsewhere',
                                            'Latitude': 0, 'Longitude': 0}))
        before = self.journal.read_bytes()
        self.index.scan()
        result = self.index.associate(image_record())
        self.assertEqual(result['status'], 'Matched')
        self.assertEqual(result['event']['system'], 'Synthetic System')
        self.assertEqual(result['event']['latitudeText'], '12.345678901234567890')
        self.assertEqual(result['event']['longitudeText'], '-23.000000000000000001')
        self.assertEqual(result['event']['source']['lineSha256'], hashlib.sha256(raw).hexdigest())
        self.assertEqual(self.journal.read_bytes(), before)

    def test_incomplete_event_then_completed_append(self):
        raw = line(event())
        self.journal.write_bytes(raw[:-9])
        self.index.scan()
        self.assertEqual(self.index.associate(image_record())['status'], 'No journal match')
        with self.journal.open('ab') as handle:
            handle.write(raw[-9:])
        self.index.scan()
        self.assertEqual(self.index.associate(image_record())['status'], 'Matched')

    def test_journal_before_image_and_duplicate_derivative_event(self):
        self.journal.write_bytes(line(event()))
        (self.root / 'Journal.copy.02.log').write_bytes(line(event()))
        self.index.scan()
        result = self.index.associate(image_record())
        self.assertEqual(result['status'], 'Matched')
        self.assertEqual(len(result['event']['sources']), 2)
        self.assertEqual(len(self.index.events), 1)

    def test_reused_names_need_time_and_dimensions(self):
        self.journal.write_bytes(line(event(stamp='2025-01-02T12:30:00Z')) + line(event()))
        self.index.scan()
        result = self.index.associate(image_record())
        self.assertEqual(result['event']['captureTime'], STAMP)
        wrong = image_record(seconds=SECONDS + 10000, sha='b' * 64)
        self.assertEqual(self.index.associate(wrong)['status'], 'Needs review')
        wrong['mtimeNs'] = int(SECONDS * 1e9)
        wrong['sourceWidth'] = 74
        self.assertEqual(self.index.associate(wrong)['status'], 'Needs review')

    def test_ambiguous_nearby_name_does_not_choose_nearest(self):
        self.journal.write_bytes(line(event()) + line(event(stamp='2026-01-02T12:30:02Z', Body='Other Body')))
        self.index.scan()
        result = self.index.associate(image_record(seconds=SECONDS + 1))
        self.assertEqual(result['status'], 'Needs review')
        self.assertIsNone(result['event'])
        self.assertEqual(len(result['candidates']), 2)

    def test_renamed_without_known_content_never_uses_latest_position(self):
        self.journal.write_bytes(line(event()))
        self.index.scan()
        self.assertEqual(self.index.associate(image_record(name='renamed.bmp'))['status'], 'No journal match')
        self.index.associate(image_record())
        renamed = self.index.associate(image_record(name='renamed.bmp', seconds=SECONDS + 5000))
        self.assertEqual(renamed['status'], 'Matched')
        self.assertEqual(renamed['method'], 'known-image-content')

    def test_same_bytes_supported_by_two_captures_remain_ambiguous(self):
        self.journal.write_bytes(line(event()) + line(event('Screenshot_0002.bmp',
                                                         stamp='2026-01-02T12:31:00Z', Body='Other Body')))
        self.index.scan()
        self.index.associate(image_record())
        second = self.index.associate(image_record('Screenshot_0002.bmp', SECONDS + 60))
        self.assertEqual(second['status'], 'Needs review')
        self.assertEqual(self.index.associate(image_record())['status'], 'Needs review')

    def test_new_session_continuation_invalid_lines_and_missing_coordinates(self):
        self.journal.write_bytes(line({'event': 'Fileheader', 'timestamp': STAMP}) + b'not-json\n' +
                                 line(event(Latitude=None, Longitude=None)))
        self.index.scan()
        result = self.index.associate(image_record())
        self.assertEqual(result['status'], 'Matched')
        self.assertIsNone(result['event']['latitude'])
        self.assertEqual(result['event']['source']['line'], 3)
        self.assertEqual(result['event']['source']['session'], STAMP)
        continuation = self.root / 'Journal.260102123000.02.log'
        continuation.write_bytes(line(event('Screenshot_0002.bmp', stamp='2026-01-02T12:31:00Z')))
        self.index.scan()
        self.assertEqual(self.index.associate(image_record('Screenshot_0002.bmp', SECONDS + 60, 'b' * 64))['status'], 'Matched')

    def test_truncated_and_replaced_journal_is_reindexed(self):
        self.journal.write_bytes(line(event()) + line({'event': 'Location', 'Body': 'unused'}))
        self.index.scan()
        self.journal.write_bytes(line(event('Screenshot_0002.bmp')))
        self.index.scan()
        self.assertEqual(self.index.associate(image_record('Screenshot_0002.bmp', sha='b' * 64))['status'], 'Matched')


class CaptureWorkflowTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        self.images = self.root / 'images'
        self.journals = self.root / 'journals'
        self.images.mkdir()
        self.journals.mkdir()
        self.settings = Settings(self.root / 'config' / 'settings.json')
        self.tick = 0
        self.wall = SECONDS
        self.queue = self.make_queue()

    def make_queue(self):
        return ScreenshotQueue(self.settings, self.images, clock=lambda: self.tick,
                               journal_folder=self.journals, wall_clock=lambda: self.wall)

    def tearDown(self):
        self.temp.cleanup()

    def add(self, name, variant=0, seconds=None):
        data = bytearray(synthetic_bmp())
        data[-1] = variant
        path = self.images / name
        path.write_bytes(data)
        stamp = self.wall if seconds is None else seconds
        os.utime(path, ns=(int(stamp * 1e9), int(stamp * 1e9)))
        return path

    def settle(self):
        self.queue.scan()
        self.tick += 1.1
        self.queue.scan()
        return {item['name']: item for item in self.queue.state()['images']}

    def test_pml_at_arrival_survives_delayed_match_changes_and_restart(self):
        self.queue.save_current_pml('4')
        self.add('A.bmp', 1)
        self.add('B.bmp', 2)
        self.queue.scan()  # snapshot PML before complete image decode
        self.queue.save_current_pml('7')
        self.add('C.bmp', 3)
        items = self.settle()
        self.assertEqual([items[name]['pmlSnapshot']['value'] for name in ('A.bmp', 'B.bmp', 'C.bmp')], [None, None, None])
        (self.journals / 'Journal.synthetic.01.log').write_bytes(b''.join(line(event(name)) for name in ('A.bmp', 'B.bmp', 'C.bmp')))
        self.queue.scan()
        items = {item['name']: item for item in self.queue.state()['images']}
        self.assertEqual([items[name]['pmlSnapshot']['value'] for name in ('A.bmp', 'B.bmp', 'C.bmp')], ['4', '4', '7'])
        items = self.queue.state()['images']
        first = next(item for item in items if item['name'] == 'A.bmp')
        self.assertEqual(first['journalMatch']['status'], 'Matched')
        self.assertEqual(first['pmlSnapshot']['value'], '4')
        self.settings = Settings(self.settings.path)
        self.queue = self.make_queue()
        items = self.settle()
        self.assertEqual(items['A.bmp']['pmlSnapshot']['value'], '4')
        self.assertEqual(self.queue.state()['currentPml'], '7')

    def test_initial_history_and_copied_old_mtime_do_not_acquire_default(self):
        self.add('old.bmp', seconds=SECONDS - 5000)
        self.queue.save_current_pml('7')
        self.queue = self.make_queue()
        self.add('copied.bmp', variant=1, seconds=SECONDS - 5000)
        items = self.settle()
        for item in items.values():
            self.assertIsNone(item['pmlSnapshot']['value'])
            self.assertFalse(item['newCapture'])

    def test_partial_image_writes_keep_first_seen_pml(self):
        self.queue.save_current_pml('4')
        path = self.images / 'partial.bmp'
        path.write_bytes(synthetic_bmp()[:40])
        os.utime(path, ns=(int(self.wall * 1e9), int(self.wall * 1e9)))
        self.queue.scan()
        self.queue.save_current_pml('7')
        self.wall += 1
        self.add('partial.bmp')
        (self.journals / 'Journal.synthetic.01.log').write_bytes(line(event('partial.bmp')))
        items = self.settle()
        self.assertEqual(items['partial.bmp']['pmlSnapshot']['value'], '4')

    def test_old_copy_with_new_filesystem_time_never_acquires_current_pml(self):
        self.queue.save_current_pml('7')
        self.add('old-copy.bmp')
        (self.journals / 'Journal.synthetic.01.log').write_bytes(line(event('old-copy.bmp', stamp='2025-01-02T12:30:00Z')))
        item = self.settle()['old-copy.bmp']
        self.assertEqual(item['journalMatch']['status'], 'Needs review')
        self.assertFalse(item['newCapture'])
        self.assertIsNone(item['pmlSnapshot']['value'])

    def test_atomic_replacement_of_completed_initial_filename_snapshots_original_pml(self):
        original = self.add('Screenshot_0001.bmp', seconds=SECONDS - 60)
        self.queue = self.make_queue()  # The name belongs to the historical initial listing.
        first = self.settle()['Screenshot_0001.bmp']
        self.assertFalse(first['newCapture'])
        self.queue.save_current_pml('4')
        self.wall += 60
        replacement = self.add('replacement.bmp', variant=1)
        self.assertNotEqual(original.stat().st_ino, replacement.stat().st_ino)
        os.replace(replacement, original)
        self.queue.scan()  # The replacement inherits this first-seen PML, not the later one.
        self.queue.save_current_pml('7')
        (self.journals / 'Journal.synthetic.01.log').write_bytes(
            line(event(stamp='2026-01-02T12:31:00Z')))
        current = self.settle()['Screenshot_0001.bmp']
        self.assertNotEqual(current['id'], first['id'])
        self.assertEqual(current['journalMatch']['status'], 'Matched')
        self.assertTrue(current['newCapture'])
        self.assertEqual(current['pmlSnapshot']['value'], '4')
        self.assertEqual(self.queue.state()['currentPml'], '7')
        self.assertEqual(current['filesystemTimeNs'], str(int(self.wall * 1e9)))
        self.assertEqual(self.queue.image(current['id'])['filesystemTimeNs'], current['filesystemTimeNs'])

    def test_old_copy_replacing_completed_filename_still_requires_new_capture_event(self):
        original = self.add('Screenshot_0001.bmp', seconds=SECONDS - 60)
        self.queue = self.make_queue()
        self.settle()
        self.queue.save_current_pml('4')
        self.wall += 60
        replacement = self.add('replacement.bmp', variant=1)
        os.replace(replacement, original)
        (self.journals / 'Journal.synthetic.01.log').write_bytes(
            line(event(stamp='2025-01-02T12:30:00Z')))
        current = self.settle()['Screenshot_0001.bmp']
        self.assertEqual(current['journalMatch']['status'], 'Needs review')
        self.assertFalse(current['newCapture'])
        self.assertIsNone(current['pmlSnapshot']['value'])

    def test_renamed_known_content_survives_restart_with_its_capture_time(self):
        path = self.add('Screenshot_0001.bmp')
        (self.journals / 'Journal.synthetic.01.log').write_bytes(line(event()))
        original = self.settle()['Screenshot_0001.bmp']
        self.assertEqual(original['journalMatch']['status'], 'Matched')
        path.rename(self.images / 'renamed.bmp')
        self.settings = Settings(self.settings.path)
        self.queue = self.make_queue()
        renamed = self.settle()['renamed.bmp']
        self.assertNotEqual(renamed['id'], original['id'])
        self.assertEqual(renamed['journalMatch']['status'], 'Matched')
        self.assertEqual(renamed['journalMatch']['method'], 'known-image-content')
        self.assertEqual(renamed['captureTime'], STAMP)

    def test_recovery_is_per_image_atomic_and_survives_restart(self):
        a = 'a' * 64
        b = 'b' * 64
        project = {'schema': 'rig-layout-project', 'version': 3, 'image': {'sha256': a},
                   'metadata': {'pml': '4'}, 'rig': {}}
        self.queue.save_recovery(a, project)
        self.queue.save_current_pml('7')
        self.settings = Settings(self.settings.path)
        self.queue = self.make_queue()
        self.assertEqual(self.queue.recovery(a)['project'], project)
        self.assertIsNone(self.queue.recovery(b)['project'])
        project['metadata']['pml'] = '5'
        self.queue.save_recovery(a, project)
        self.assertEqual(self.queue.state()['currentPml'], '7')
        self.assertEqual(self.queue.recovery(a)['project']['metadata']['pml'], '5')
        self.assertEqual(list(self.images.iterdir()), [])
        self.assertEqual(list(self.journals.iterdir()), [])
        for bad in ('../outside', '', 'http://example.invalid', 'A' * 64):
            with self.assertRaises(ImageRefusal):
                self.queue.recovery(bad)

    def test_journal_source_cannot_contain_settings_or_recovery_writes(self):
        with self.assertRaises(ImageRefusal):
            self.queue.set_journal_folder(self.settings.path.parent)

    def test_full_resolution_bmp_conversion_does_not_skip_thin_pixels(self):
        raw = bytearray(synthetic_bmp(2050, 2))
        raw[54:57] = bytes((255, 0, 255))
        png, w, h, ow, oh = bmp_to_png(raw)
        self.assertEqual((w, h, ow, oh), (2050, 2, 2050, 2))
        header, pixels = decode_test_png_rgba_header(png)
        self.assertEqual(header[:2], (2050, 2))
        self.assertIn(bytes((255, 0, 255)), pixels)


if __name__ == '__main__':
    unittest.main()
