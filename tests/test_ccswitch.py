"""Opt-in Claude Code history tests with a synthetic CC Switch database."""
from contextlib import closing
from datetime import datetime
import json
import os
import sqlite3
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import collect
from records import Call
from test_collector import parse, UNKNOWN


class Clock(datetime):
    @classmethod
    def now(cls, tz):
        return cls(2026, 7, 1, 7, 30, tzinfo=tz)


class History(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.home = Path(temp.name).resolve()
        self.profile = self.home/'orca'
        self.path = self.home/'.cc-switch/cc-switch.db'
        self.path.parent.mkdir()
        for ctx in (patch.multiple(collect, HOME=self.home, PROFILE=self.profile, datetime=Clock),
                    patch.dict(os.environ, {'ATLAS_SESSION_SALT':'be'*32,
                                           'ATLAS_INDEX_DIR':str(self.home/'cache')}, clear=True)):
            ctx.start()
            self.addCleanup(ctx.stop)

    def store(self, *rows):
        with closing(sqlite3.connect(self.path)) as db:
            db.execute("""CREATE TABLE IF NOT EXISTS usage_daily_rollups (
                date TEXT, model TEXT, app_type TEXT, provider_id TEXT, request_count INTEGER,
                success_count INTEGER, input_tokens INTEGER, output_tokens INTEGER,
                cache_read_tokens INTEGER, cache_creation_tokens INTEGER,
                input_token_semantics INTEGER, extra TEXT)""")
            for row in rows:
                fields = dict(date='2026-06-30', model='claude-opus-4-8', app_type='claude',
                              provider_id='_session', request_count=2, success_count=1,
                              input_tokens=10, output_tokens=3, cache_read_tokens=100,
                              cache_creation_tokens=5, input_token_semantics=0, extra='PRIVATE')
                fields.update(row)
                db.execute('INSERT INTO usage_daily_rollups VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
                           tuple(fields.values()))
            db.commit()

    def log(self, model, day='2026-06-30', tokens=99):
        p = self.home/'.claude/projects/project/log.jsonl'
        p.parent.mkdir(exist_ok=True,parents=True)
        with p.open('a') as file:
            print(json.dumps(dict(type='assistant',timestamp=day+'T03:10:00+08:00',
                                  isApiErrorMessage=not tokens,
                                  message=dict(model=model, id=model+day,
                                               usage=dict(input_tokens=tokens)))),file=file)

    def scan(self, *selected, days=30):
        return parse(collect.scan(days, native=selected))

    def test_opt_in_only_and_no_daily_lookup_for_incremental_today(self):
        self.log('claude-opus-4-7')
        self.store({})
        with patch('reader_ccswitch.read',side_effect=AssertionError):
            self.assertEqual(self.scan('claude')[0]['n'],1)
            self.assertEqual(self.scan('claude','ccswitch',days=1)[0]['n'],0)
        with patch('reader_jsonl.read',side_effect=AssertionError), \
             patch('orca_bots.load',side_effect=AssertionError):
            head, _ = self.scan('ccswitch')
        self.assertEqual((head['native'],head['n']),(['ccswitch'],1))

    def test_combines_valid_completed_days_without_making_up_sessions_or_times(self):
        self.store({},dict(input_token_semantics=2,model='claude-opus-4-8[1m]'),
                   dict(model='anthropic/claude-opus-4-8-20260501'),
                   dict(date='2026-06-02'),dict(date='2026-06-01'),dict(date='2026-07-01'),
                   dict(date='2025-07-01'),dict(date='2025-07-02'),
                   dict(provider_id='proxy'),dict(app_type='claude-desktop'),dict(app_type='codex'))
        before = self.path.read_bytes()
        h,c = self.scan('ccswitch')
        self.assertEqual((h['n'],h['agents'],h['sources'],h['warnings']),
                         (2,['Claude Code'],['Claude Code'],[]))
        self.assertEqual(c[0], [h['begin']+28*86400,h['begin']])
        self.assertEqual(h['dims'][c[1][0]],[0,'Claude Opus 4.8','','日汇总','CC Switch','',6,3])
        self.assertEqual([col[0] for col in c[2:]], [30,9,300,15,0,0,0,UNKNOWN])
        self.assertEqual(h['sessionKeys'],[''])
        self.assertNotIn('PRIVATE',json.dumps(h))
        self.assertEqual(self.scan('ccswitch',days=365)[0]['n'],4)
        self.assertEqual(self.path.read_bytes(),before)
        self.assertEqual(list(self.path.parent.iterdir()),[self.path])

    def test_same_beijing_day_real_usage_wins_even_across_aliases_and_warm_scans(self):
        self.store({},dict(date='2026-06-29'),dict(model='claude-haiku-4-5-20251001'),
                   dict(model='claude-opus-4-7'))
        self.log('claude-opus-4-8[1m]')
        self.log('claude-haiku-4-5')
        self.log('claude-opus-4-7',tokens=0)
        # Another agent's use of the same model is independent.
        with patch('reader_agy.read',return_value=[Call(1782712800, 'agy','claude-opus-4-8',20,2)]):
            for _ in range(2):
                h,c = self.scan('ccswitch','claude','agy')
                daily = [(h['dims'][d][1],t) for d,t in zip(c[1],c[0]) if h['dims'][d][3]=='日汇总']
                self.assertEqual(daily,[('Claude Opus 4.7',h['begin']+28*86400),
                                        ('Claude Opus 4.8',h['begin']+27*86400)])
                self.assertEqual(h['n'],6)
                self.assertNotIn('未知模型',str(h['dims']))

    def test_malformed_or_overflowing_data_never_wraps_or_leaks(self):
        self.store(dict(model='valid'),dict(model='/Users/PRIVATE/model'),dict(model='sk-PRIVATE'),
                   dict(output_tokens=-1),dict(request_count=0),dict(request_count=1,success_count=2),
                   dict(date='2026-06-31'),dict(date='2026-06-03',input_tokens=None),
                   dict(date='2026-06-04',output_tokens=1.5),dict(date='2026-06-05',input_tokens=1<<32),
                   dict(date='2026-06-06',cache_read_tokens=(1<<32)-1),dict(date='2026-06-06'),
                   dict(date='2026-06-07',input_tokens=0,output_tokens=0,cache_read_tokens=0,cache_creation_tokens=0))
        h,c = self.scan('ccswitch')
        self.assertEqual((h['n'],c[2]),(1,[10]))
        self.assertTrue(h['warnings'])
        self.assertNotIn('PRIVATE',str(h))

    def test_restoring_a_transcript_replaces_the_whole_model_day(self):
        self.store({})
        h,c = self.scan('claude','ccswitch')
        self.assertEqual((h['n'],c[2]),(1,[10]))
        self.log('claude-opus-4-8-20260529')
        h,c = self.scan('claude','ccswitch')
        self.assertEqual((h['n'],c[2]),(1,[99]))
        self.assertEqual(h['dims'],[[0,'Claude Opus 4.8','','正常','本地会话']])
        h,c = self.scan('ccswitch')
        self.assertEqual((h['n'],c[2]),(1,[10]))

    def test_missing_or_invalid_history_keeps_native_data_and_ignores_links(self):
        self.log('claude-opus-4-7')
        def check():
            h,c = self.scan('claude','ccswitch')
            self.assertEqual((h['n'],c[2]),(1,[99]))
            self.assertIn('CC Switch',str(h['warnings']))
            self.assertNotIn(str(self.home),str(h))
        check()
        self.assertFalse(self.path.exists())
        with closing(sqlite3.connect(self.path)) as db:
            db.execute('CREATE TABLE incompatible (a)')
        check()
        self.store({})
        wal = self.path.with_name('cc-switch.db-wal')
        wal.symlink_to(self.home/'absent')
        check()
        wal.unlink()
        wal.write_bytes(b'unpaired')
        check()
        wal.unlink()
        other = self.path.rename(self.home/'external')
        self.path.symlink_to(other)
        check()
        self.path.unlink()
        other.rename(self.path)
        folder = self.path.parent.rename(self.home/'linked')
        self.path.parent.symlink_to(folder,target_is_directory=True)
        check()

    def test_live_wal_sees_only_committed_rows(self):
        self.store({})
        with closing(sqlite3.connect(self.path)) as db:
            self.assertEqual(db.execute('PRAGMA journal_mode=WAL').fetchone()[0],'wal')
            db.execute('UPDATE usage_daily_rollups SET input_tokens=300')
            db.commit()
            db.execute('UPDATE usage_daily_rollups SET input_tokens=400')
            self.assertEqual(self.scan('ccswitch')[1][2],[300])
