"""Read-only, bounded Screenshot-event indexing. Never reads a current-position feed.

Field contract follows Frontier's Player Journal manual, Screenshot event:
https://hosting.zaonce.net/community/journal/v34/Journal_Manual_v34.pdf
Filename/time/dimensions corroborate an association; a filename alone does not.
"""
from __future__ import annotations

from datetime import datetime
from decimal import Decimal
import hashlib
import json
import os
from pathlib import Path
import stat

from image_planner import unsafe_image_entry

MAX_JOURNALS = 2048
MAX_READ_PER_POLL = 8 * 1024 * 1024
MAX_LINE = 256 * 1024
MAX_EVENTS = 10000
MATCH_SECONDS = 3


def timestamp_seconds(value):
    try:
        parsed = datetime.fromisoformat(value.replace('Z', '+00:00'))
        return parsed.timestamp() if parsed.tzinfo is not None else None
    except (ValueError, TypeError, AttributeError, OverflowError):
        return None


def basename(value):
    return value.replace('\\', '/').rsplit('/', 1)[-1].casefold() if isinstance(value, str) else ''


def coordinate(value, limit):
    if isinstance(value, bool) or not isinstance(value, (int, Decimal)):
        return None, None
    number = Decimal(value)
    if not number.is_finite() or abs(number) > limit:
        return None, None
    return float(number), str(value)


def no_match(reason='No matching Screenshot event is available.'):
    return {'status': 'No journal match', 'reason': reason, 'method': None,
            'event': None, 'candidates': []}


class JournalIndex:
    def __init__(self, folder=None):
        self.folder = Path(folder) if folder else None
        self.files = {}
        self.events = {}
        self.known_content = {}
        self.notice = 'Choose a journal folder to attach capture positions.' if not folder else ''

    def scan(self):
        if self.folder is None:
            return
        try:
            if any(unsafe_image_entry(p.lstat()) for p in (self.folder, *self.folder.parents)):
                raise OSError('Linked journal directory')
            paths = []
            with os.scandir(self.folder) as entries:
                for count, item in enumerate(entries):
                    if count >= MAX_JOURNALS:
                        self.notice = 'Journal folder exceeds the bounded scan. Choose a smaller journal folder.'
                        return
                    if item.name.startswith('Journal.') and item.name.endswith('.log'):
                        paths.append(self.folder / item.name)
            budget = MAX_READ_PER_POLL
            self.notice = ''
            for path in sorted(paths):
                if budget <= 0:
                    self.notice = 'Journal indexing is still in progress.'
                    break
                budget -= self._read(path, budget)
        except OSError:
            self.notice = 'Journal folder is unavailable. Capture associations already saved remain visible.'

    def _read(self, path, budget):
        try:
            info = path.lstat()
            if unsafe_image_entry(info) or not stat.S_ISREG(info.st_mode):
                return 0
            key = (info.st_dev, info.st_ino)
            state = self.files.get(path.name)
            if state is None or state['key'] != key or info.st_size < state['offset']:
                state = {'key': key, 'offset': 0, 'line': 0, 'session': None}
                self.files[path.name] = state
            if info.st_size == state['offset']:
                return 0
            flags = os.O_RDONLY | getattr(os, 'O_BINARY', 0) | getattr(os, 'O_NOFOLLOW', 0)
            with os.fdopen(os.open(path, flags), 'rb') as handle:
                opened = os.fstat(handle.fileno())
                if (opened.st_dev, opened.st_ino) != key or unsafe_image_entry(opened):
                    return 0
                handle.seek(state['offset'])
                data = handle.read(min(budget, info.st_size - state['offset']))
            after = path.lstat()
            if (after.st_dev, after.st_ino) != key or after.st_size < info.st_size or unsafe_image_entry(after):
                return len(data)
            # An incomplete final line is never parsed. Its bytes are read again next poll.
            end = data.rfind(b'\n') + 1
            if not end:
                if len(data) >= MAX_LINE:
                    self.notice = 'An oversized or incomplete journal line needs review.'
                return len(data)
            offset = state['offset']
            for raw in data[:end].splitlines(keepends=True):
                state['line'] += 1
                if len(raw) <= MAX_LINE:
                    self._line(raw, path.name, state, offset)
                else:
                    self.notice = 'An oversized journal line was not indexed.'
                offset += len(raw)
            state['offset'] = offset
            return len(data)
        except (OSError, ValueError):
            self.notice = 'Some journal bytes are temporarily unavailable; indexing will retry.'
            return 0

    def _line(self, raw, filename, state, offset):
        try:
            data = json.loads(raw.decode('utf-8-sig'), parse_float=Decimal,
                              parse_constant=lambda _: None)
        except (ValueError, UnicodeError):
            return
        if not isinstance(data, dict):
            return
        if data.get('event') == 'Fileheader':
            state['session'] = data.get('timestamp')
        if data.get('event') != 'Screenshot':
            return
        capture_time = data.get('timestamp')
        if timestamp_seconds(capture_time) is None or not basename(data.get('Filename')):
            return
        width, height = data.get('Width'), data.get('Height')
        if type(width) is not int or type(height) is not int or min(width, height) < 1:
            return
        latitude, latitude_text = coordinate(data.get('Latitude'), 90)
        longitude, longitude_text = coordinate(data.get('Longitude'), 180)
        event = {'filename': data['Filename'], 'captureTime': capture_time,
                 'system': data.get('System') if isinstance(data.get('System'), str) else None,
                 'body': data.get('Body') if isinstance(data.get('Body'), str) else None,
                 'latitude': latitude, 'longitude': longitude,
                 'latitudeText': latitude_text, 'longitudeText': longitude_text,
                 'width': width, 'height': height}
        # Copies of the same event are one association, with all source references retained.
        event_id = hashlib.sha256(json.dumps(event, sort_keys=True).encode()).hexdigest()
        source = {'journalFile': filename, 'line': state['line'], 'byteOffset': offset,
                  'lineSha256': hashlib.sha256(raw).hexdigest(), 'session': state['session']}
        if event_id in self.events:
            if source not in self.events[event_id]['sources']:
                self.events[event_id]['sources'].append(source)
            return
        if len(self.events) >= MAX_EVENTS:
            self.notice = 'Screenshot-event index is full. Choose a smaller journal folder.'
            return
        self.events[event_id] = {'id': event_id, **event, 'source': source, 'sources': [source]}

    def associate(self, record):
        if self.folder is None:
            return no_match()
        stamp = record.get('mtimeNs', 0) / 1e9
        named = [event for event in self.events.values()
                 if basename(event['filename']) == basename(record.get('name'))]
        matches = [event for event in named
                   if (event['width'], event['height']) == (record.get('sourceWidth'), record.get('sourceHeight'))
                   and abs(timestamp_seconds(event['captureTime']) - stamp) <= MATCH_SECONDS]
        known_ids = self.known_content.get(record.get('sha256'), set())
        if len(matches) > 1 or len(known_ids) > 1:
            return {'status': 'Needs review', 'reason': 'More than one capture could identify these image bytes.',
                    'method': None, 'event': None,
                    'candidates': sorted({event['id'] for event in matches} | known_ids)}
        if len(matches) == 1:
            event = matches[0]
            method = 'filename-time-dimensions'
            if known_ids and event['id'] not in known_ids:
                self.known_content.setdefault(record['sha256'], set()).add(event['id'])
                return self.associate(record)
            self.known_content.setdefault(record['sha256'], set()).add(event['id'])
        elif len(known_ids) == 1:
            event = self.events.get(next(iter(known_ids)))
            if event is None:
                return no_match()
            method = 'known-image-content'
        elif named:
            return {'status': 'Needs review',
                    'reason': 'Filename found, but capture time or image dimensions do not corroborate it.',
                    'method': None, 'event': None, 'candidates': sorted(event['id'] for event in named)}
        else:
            return no_match()
        return {'status': 'Matched', 'reason': 'Capture position comes from the associated Screenshot event.',
                'method': method, 'event': event, 'candidates': [event['id']]}
