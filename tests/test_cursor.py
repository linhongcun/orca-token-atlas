"""Synthetic Cursor IDE request activity, independent of billed usage."""
from contextlib import closing
from datetime import datetime
import json
import os
from pathlib import Path
import sqlite3
import tempfile
import unittest
from unittest.mock import patch
import zlib

import collect
from records import Call
from test_collector import parse, UNKNOWN


class Clock(datetime):
    @classmethod
    def now(cls, tz):
        return cls(2026, 6, 1, 9, 0, tzinfo=tz)


class Cursor(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.home = Path(tmp.name).resolve()
        self.path = self.home / 'Library/Application Support/Cursor/User/globalStorage/state.vscdb'
        self.path.parent.mkdir(parents=True)
        for ctx in (patch.multiple(collect, HOME=self.home, PROFILE=self.home/'orca', datetime=Clock),
                    patch.dict(os.environ, {'ATLAS_SESSION_SALT':'bb'*32,
                                           'ATLAS_INDEX_DIR':str(self.home/'cache')}, clear=True)):
            ctx.start()
            self.addCleanup(ctx.stop)

    def store(self, *pairs):
        with closing(sqlite3.connect(self.path)) as db:
            db.execute('CREATE TABLE IF NOT EXISTS cursorDiskKV(key TEXT UNIQUE ON CONFLICT REPLACE,value BLOB)')
            for key, obj in pairs:
                value = obj if isinstance(obj, bytes) else json.dumps(obj).encode()
                db.execute('INSERT INTO cursorDiskKV VALUES(?,?)', (key, value))
            db.commit()

    def bubble(self, ident, model='composer-2', sid='PRIVATE-session', **opts):
        row = dict(type=1, requestId='PRIVATE-request-'+ident, text='PRIVATE-message',
                   modelInfo=dict(modelName=model), createdAt='2026-05-28T16:15:00.123Z',
                   tokenCount=dict(inputTokens=300, outputTokens=22))
        row.update(opts)
        return 'bubbleId:'+sid+':'+ident, row

    def scan(self, days=30, readers=('cursor',), force=False):
        return parse(collect.scan(days, native=readers, force=force))

    def test_mixed_headers_orphans_dedup_privacy_and_known_unknowns(self):
        self.store(('composerData:PRIVATE-session', dict(
            fullConversationHeadersOnly=[dict(type=1,bubbleId='a'),dict(type=2,bubbleId='b')],
            modelConfig=dict(modelName='gpt-5.5'), contextTokensUsed=12345)),
            self.bubble('a'), self.bubble('b',type=2), self.bubble('c',type=2),
            self.bubble('copy', sid='another',requestId='PRIVATE-request-a'),
            self.bubble('d','composer-2.5'), self.bubble('e','premium',sid='other'),
            self.bubble('f','auto'), self.bubble('g','claude-opus-4-8'),
            self.bubble('h',None), self.bubble('i','sk-PRIVATE'),
            self.bubble('j','composer-2.5-fast'))
        before = self.path.read_bytes()
        with patch('orca_bots.load',side_effect=AssertionError):
            h,c = self.scan()
        self.assertEqual((h['sources'],h['agents'],h['n'],h['warnings']),(['Cursor'],['Cursor'],8,[]))
        self.assertEqual([h['dims'][i][1] for i in c[1]],
                         ['Composer 2','Composer 2.5','Cursor Premium','Cursor Auto',
                          'Claude Opus 4.8','未知模型','未知模型','Composer 2.5 Fast'])
        self.assertTrue(all(dim[2:]==['','仅请求','本地会话'] for dim in h['dims']))
        self.assertFalse(any(any(col) for col in c[2:8]))
        self.assertEqual(c[8],[1,1,2,1,1,1,1,1])
        self.assertEqual(c[9],[UNKNOWN]*8)
        self.assertNotIn('PRIVATE',json.dumps(h))
        with closing(sqlite3.connect(self.home/'cache/readers-v2.sqlite')) as db:
            data, = db.execute('SELECT data FROM files').fetchone()
            self.assertNotIn(b'PRIVATE',zlib.decompress(data))
        self.assertEqual(self.path.read_bytes(),before)
        self.assertEqual(list(self.path.parent.iterdir()),[self.path])

    def test_ignores_malformed_bubbles_and_missing_request_ids(self):
        self.store(('composerData:a',b'bad'),('bubbleId:a:b',b'bad'),('unrelated',b'bad'),
                   self.bubble('1',requestId=''),self.bubble('2',createdAt='bad'),
                   self.bubble('3',createdAt='2026-05-25T20:00:00'),
                   self.bubble('4',type=True),self.bubble('5',requestId=[]),
                   self.bubble('6',createdAt=None),self.bubble('7'))
        self.assertEqual(self.scan()[0]['n'],1)

    def test_day_boundaries_and_reusable_index(self):
        self.store(self.bubble('1',createdAt='2026-05-31T15:59:59.999999Z'),
                   self.bubble('2',createdAt='2026-06-01T00:00:00+08:00'),
                   self.bubble('3',createdAt='2026-06-01T09:00:01+08:00'),
                   self.bubble('4',createdAt='2026-02-01T00:00:00+08:00'))
        h,c = self.scan(1)
        self.assertEqual(c[0],[h['begin']])
        with patch('reader_cursor._scan',side_effect=AssertionError):
            self.assertEqual(self.scan()[0]['n'],2)
            self.assertEqual(self.scan(365)[0]['n'],3)
        self.store(self.bubble('5'))
        self.assertEqual(self.scan()[0]['n'],3)
        self.assertEqual(self.scan(force=True)[0]['n'],3)

    def test_missing_broken_or_linked_database_isolated_from_other_sources(self):
        with patch('reader_agy.read',return_value=[Call(1780243200,'agy','gpt-5.5',12,3)]):
            with patch('reader_cursor.read',side_effect=AssertionError):
                self.assertEqual(self.scan(readers=['agy'])[0]['n'],1)
            def check():
                h,c = self.scan(readers=['agy','cursor'])
                self.assertEqual((h['n'],c[2]),(1,[12]))
                self.assertIn('Cursor',str(h['warnings']))
                self.assertNotIn(str(self.home),str(h))
            check()
            self.assertFalse(self.path.exists())
            self.path.write_bytes(b'malformed database')
            check()
            self.path.unlink()
            self.store(self.bubble('a'))
            self.assertEqual(self.scan()[0]['n'],1)
            wal = self.path.with_name(self.path.name+'-wal')
            wal.symlink_to(self.home/'PRIVATE-missing')
            check()
            wal.unlink()
            wal.write_bytes(b'unpaired')
            check()
            wal.unlink()
            other = self.path.rename(self.home/'PRIVATE-moved')
            self.path.symlink_to(other)
            check()

    def test_live_wal_invalidation_and_uncommitted_edits(self):
        self.store(self.bubble('a'))
        with closing(sqlite3.connect(self.path)) as db:
            self.assertEqual(db.execute('PRAGMA journal_mode=WAL').fetchone()[0],'wal')
            self.assertEqual(self.scan()[0]['n'],1)
            key,row = self.bubble('b')
            db.execute('INSERT INTO cursorDiskKV VALUES(?,?)',(key,json.dumps(row)))
            self.assertEqual(self.scan()[0]['n'],1)
            db.commit()
            self.assertEqual(self.scan()[0]['n'],2)
