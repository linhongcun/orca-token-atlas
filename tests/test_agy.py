"""Synthetic Antigravity CLI transcripts and protobuf metadata."""
import json
import os
import sqlite3
import unittest
from contextlib import closing
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

import native_cache
import reader_agy


def varint(n):
    b = bytearray()
    while n > 127:
        b.append(128 | (n & 127))
        n >>= 7
    b.append(n)
    return bytes(b)


def field(key, value):
    if isinstance(value, int):
        return varint(key << 3) + varint(value)
    return varint((key << 3) | 2) + varint(len(value)) + value


def generated(name, previous):
    pair = field(1, b'last_step_index') + field(2, str(previous).encode())
    return field(1, field(19, name) + field(20, pair))


class AntigravityCLI(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.home = Path(tmp.name).resolve()
        self.profile = self.home / 'orca'
        self.root = self.home / '.gemini/antigravity-cli'
        self.start = 1735689600
        self.warnings = []
        self.db = self.root / 'conversations/session.db'

    def transcript(self, *rows, root=None):
        path = (root or self.root) / 'brain/session/.system_generated/logs/transcript_full.jsonl'
        path.parent.mkdir(parents=True, exist_ok=True)
        with path.open('w') as stream:
            for row in rows:
                step = dict(step_index=1, source='MODEL', input_tokens=23, output_tokens=9,
                            created_at='2025-01-01T00:00:00Z', cache_read_tokens=10, content='not retained')
                step.update(row)
                stream.write(json.dumps(step) + '\n')
            stream.write('{"output_tokens":')
        return path

    def scan(self, begin=None, end=None):
        start = self.start if begin is None else begin
        stop = self.start + 10 if end is None else end
        with native_cache.index(self.home / 'index', start, stop, self.warnings.append) as cached:
            return list(reader_agy.read(self.home, self.profile, start, stop, cached.warn, cached))

    def test_latest_complete_step_counts_once(self):
        self.transcript({}, dict(source='USER_EXPLICIT'), dict(input_tokens=-2),
                        dict(step_index=2, input_tokens=False), dict(step_index=3, output_tokens=None),
                        dict(step_index=4, created_at='2025-01-01T00:00:20Z'), dict(step_index=5, input_tokens=0,
                        output_tokens=0, cache_read_tokens=0), dict(step_index=6, created_at='bad'),
                        dict(output_tokens=14, created_at='2025-01-01T08:00:00.999999999+08:00'))
        call, = self.scan(end=self.start)
        self.assertEqual((call.ts, call.input, call.output, call.read, call.model), (self.start, 23, 14, 10, ''))
        self.assertNotIn('not retained', repr(call))
        self.assertTrue(self.warnings)

    def test_complete_file_cached_across_ranges(self):
        self.transcript({}, dict(step_index=4, created_at='2025-01-01T00:00:20Z'))
        self.assertEqual(len(self.scan(end=self.start)),1)
        # The cache holds complete files even when a query selects one day.
        with patch.object(reader_agy, '_load', side_effect=AssertionError('cache miss')):
            later, = self.scan(self.start + 20, self.start + 20)
            self.assertEqual(later.ts, self.start + 20)

    def test_orca_canonical_and_resumed_copy(self):
        old = self.transcript({}, dict(step_index=2))
        os.utime(old, (self.start, self.start))
        self.transcript(dict(output_tokens=17), root=self.profile / 'agy-sessions' / ('a' * 32))
        self.assertEqual(sorted(r.output for r in self.scan()), [9, 17])

    def test_db_metadata_and_live_wal_invalidate_cache(self):
        self.transcript(dict(model='gemini-4-neon-high'), dict(step_index=2), dict(step_index=3))
        native = self.scan()[0]
        self.assertEqual((native.model, native.effort), ('gemini-4-neon', 'high'))
        self.db.parent.mkdir(parents=True)
        with closing(sqlite3.connect(self.db)) as db:
            db.execute('PRAGMA journal_mode=WAL')
            db.execute('CREATE TABLE gen_metadata (idx INTEGER PRIMARY KEY, data BLOB)')
            db.execute('CREATE TABLE steps (idx INTEGER PRIMARY KEY, metadata BLOB)')
            db.executemany('INSERT INTO gen_metadata VALUES (?,?)', [
                (0, generated(b'gemini-4-neon-d', 0)), (1, generated(b'other', 1)),
                (2, generated(b'fallback', 2)), (3, b'\x0a\xff')])
            stamp = field(1, self.start)
            clock = (field(1, stamp + field(2, 100_000_000)) + field(6, stamp + field(2, 300_000_000))
                     + field(7, field(1, self.start + 1)))
            db.executemany('INSERT INTO steps VALUES (?,?)', [
                (1, field(20, b'') + clock), (2, field(20, field(3, 1))), (3, b'\xff')])
            db.commit()
            one, two, three = self.scan()
            self.assertEqual((one.model, one.first, one.duration), ('gemini-4-neon', 200, 900))
            self.assertEqual(one.effort, 'high')
            self.assertEqual((two.model, three.model), ('other', 'fallback'))
            db.execute('UPDATE gen_metadata SET data=? WHERE idx=1', (generated(b'new', 1),))
            db.commit()
            self.assertEqual(self.scan()[1].model, 'new')
        self.assertEqual(self.warnings, [])

    def test_corrupt_database_keeps_token_counts(self):
        self.transcript({})
        self.db.parent.mkdir(parents=True)
        self.db.write_bytes(b'invalid')
        row, = self.scan()
        self.assertEqual((row.model, row.input, row.first), ('', 23, 0))
        self.assertTrue(self.warnings)
        self.assertNotIn(str(self.home), str(self.warnings))

    def test_transient_model_failure_does_not_poison_the_index(self):
        self.transcript({})
        def unavailable(path, wal, calls, warn):
            warn('temporary failure')
            return {}, {}
        with patch.object(reader_agy, '_metadata', side_effect=unavailable):
            self.assertEqual(self.scan()[0].model,'')
        with patch.object(reader_agy, '_metadata', return_value=({1:'gemini-4-neon'},{})):
            self.assertEqual(self.scan()[0].model,'gemini-4-neon')

    def test_invalid_timing(self):
        stamp = field(1, self.start)
        data = field(1, stamp) + field(6, field(1, self.start + 2)) + field(7, stamp)
        self.assertEqual(reader_agy._step(data), (None, 0, 1))
        self.assertEqual(reader_agy._step(field(1, stamp)), (None, 0, 0))

    def test_different_served_model_does_not_inherit_requested_effort(self):
        self.transcript(dict(model='gemini-4-neon-xhigh'))
        with patch.object(reader_agy, '_metadata', return_value=({1: 'other'}, {})):
            row, = self.scan()
            self.assertEqual((row.model, row.effort), ('other', ''))

    def test_skip_linked_transcript(self):
        path = self.transcript({})
        actual = path.rename(self.home / 'elsewhere')
        path.symlink_to(actual)
        self.assertEqual(self.scan(), [])
