"""Offline Devin checks against synthetic session databases and file stores."""
import json
import sqlite3
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

import native_cache
import reader_devin


TIME = 1704067200


def message(request='first', model='swe-2-1-max', role='assistant', **metrics):
    return {
        'role': role, 'content': 'private test content',
        'metadata': {
            'request_id': request, 'created_at': '2024-01-01T08:00:00.123456789+08:00',
            'generation_model': model,
            'metrics': dict({'input_tokens': 13, 'output_tokens': 2, 'cache_read_tokens': 105,
                             'cache_creation_tokens': 0, 'ttft_ms': 20, 'total_time_ms': 80},
                            **metrics)
        }
    }


def insert(db, data, sid='session'):
    db.execute('INSERT INTO message_nodes(session_id, chat_message) VALUES (?, ?)',
               (sid, json.dumps(data)))
    db.commit()


class Devin(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.home = Path(tmp.name)
        self.local = self.home / '.local/share'
        self.one, self.two = self.home / 'one/data', self.home / 'two/data'
        self.warnings = []

    def database(self, root, *messages, wal=False):
        folder = root / 'devin/cli'
        folder.mkdir(parents=True, exist_ok=True)
        con = sqlite3.connect(folder / 'sessions.db')
        if wal:
            con.execute('PRAGMA journal_mode=WAL')
            self.addCleanup(con.close)
        con.executescript("""
            CREATE TABLE sessions (id TEXT PRIMARY KEY, last_activity_at INTEGER, model TEXT);
            INSERT INTO sessions VALUES ('session', 1704067200, 'irrelevant-model');
            CREATE TABLE message_nodes
                (row_id INTEGER PRIMARY KEY, session_id TEXT, chat_message TEXT);
        """)
        for data in messages:
            insert(con, data)
        if wal:
            return con
        con.close()

    def files(self, root, *messages):
        folder = root / 'devin/cli/sessions/session'
        folder.mkdir(parents=True, exist_ok=True)
        log = folder / 'log.jsonl'
        with log.open('w') as stream:
            for data in messages:
                print(json.dumps({'kind': 'node', 'node': {'message': data}}), file=stream)
        return log

    def scan(self, start=TIME, end=TIME, local=True, force=False):
        warn = self.warnings.append
        with native_cache.index(self.home / 'cache', start, end, warn, force=force) as cached:
            return list(reader_devin.read(self.home, self.home / 'orca', start, end, warn,
                                          cached, [(self.one, 'Orca · 1'), (self.two, 'Orca · 2')],
                                          local))

    def test_two_managed_stores_and_local(self):
        self.database(self.one, message(), message(), message(request='', output_tokens=1000),
                      message('user', role='user'), message('bad', input_tokens=-2))
        self.database(self.two, message('other', model='gpt-6-sol-xhigh-priority'))
        self.database(self.local, message(), message('mine', model='swe-1-6-fast'))
        before = {p: p.read_bytes() for p in self.home.rglob('sessions.db*')}
        rows = self.scan()
        self.assertEqual([(r.source, r.model, r.effort) for r in rows],
                         [('Orca · 1', 'swe-2-1', 'max'),
                          ('Orca · 2', 'gpt-6-sol-priority', 'xhigh'),
                          ('Devin Local', 'swe-1-6-fast', '')])
        self.assertEqual(rows[0][:9], (TIME, 'devin', 'swe-2-1', 13, 2, 105, 0, 20, 80))
        self.assertEqual(self.scan(local=False), rows[:2])
        self.assertEqual({p: p.read_bytes() for p in self.home.rglob('sessions.db*')}, before)
        self.assertFalse(self.warnings)

    def test_partial_jsonl_and_migration(self):
        self.database(self.one, message())
        log = self.files(self.one, message(), message('second', model='claude-haiku-5-5-low',
                                                     cache_creation_tokens=91))
        with log.open('a') as stream:
            stream.write('{"request_id":')
        self.assertEqual(self.scan(start=TIME+1, end=TIME+2), [])
        rows = self.scan()
        self.assertEqual(len(rows), 2)
        self.assertEqual((rows[1].write, rows[1].model, rows[1].effort), (91, 'claude-haiku-5-5', 'low'))
        self.assertFalse(self.warnings)
        self.files(self.one, message('third', model=None))
        self.assertEqual([r.model for r in self.scan()], ['swe-2-1', ''])

    def test_wal_and_per_session_cache(self):
        writer = self.database(self.local, message(), wal=True)
        writer.execute("INSERT INTO sessions VALUES ('next', ?, '')", (TIME,))
        insert(writer, message('next'), sid='next')
        original = self.scan()
        self.assertEqual(len(original), 2)
        with patch.object(reader_devin, '_messages', wraps=reader_devin._messages) as loader:
            self.assertEqual(self.scan(), original)
            self.assertEqual(loader.call_count, 0)
            insert(writer, message('new'))
            self.assertEqual(len(self.scan()), 3)
            self.assertEqual(loader.call_count, 1)
            self.assertEqual(len(self.scan(force=True)), 3)
            self.assertEqual(loader.call_count, 3)
        self.assertFalse(self.warnings)

    def test_wal_append_during_scan_arrives_on_next_refresh(self):
        writer = self.database(self.local, message(), wal=True)

        def concurrent_read(agent, path, loader, **kwargs):
            insert(writer, message('arriving'))
            return loader()

        during = list(reader_devin.read(self.home, self.home / 'orca', TIME, TIME,
                                        self.warnings.append, concurrent_read, [], True))
        self.assertEqual(len(during), 1)
        self.assertEqual(len(self.scan()), 2)

    def test_does_not_follow_external_database_or_log(self):
        elsewhere = self.home / 'outside'
        self.database(elsewhere, message())
        self.files(elsewhere, message('second'))
        cli = self.local / 'devin/cli'
        cli.mkdir(parents=True)
        (cli / 'sessions.db').symlink_to(elsewhere / 'devin/cli/sessions.db')
        (cli / 'sessions').symlink_to(elsewhere / 'devin/cli/sessions')
        self.assertEqual(self.scan(), [])

    def test_invalid_database_fails_the_scan(self):
        cli = self.local / 'devin/cli'
        cli.mkdir(parents=True)
        (cli / 'sessions.db').write_bytes(b'not a session database')
        with self.assertRaises(sqlite3.DatabaseError):
            self.scan()


if __name__ == '__main__':
    unittest.main()
