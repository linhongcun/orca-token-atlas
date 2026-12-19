"""Native-only integration tests. Use a private synthetic home and no external apps."""
import os
import json
import sqlite3
import subprocess
import sys
import tempfile
import unittest
import zlib
from pathlib import Path
from datetime import datetime, timezone, timedelta
from unittest.mock import patch

from test_collector import parse, SCRIPT, UNKNOWN
import collect
import native_cache
import reader_jsonl
from records import Call


class Native(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.home = Path(tmp.name).resolve()
        self.profile = self.home/'orca'
        self.root = self.home/'cache'
        self.at = datetime.now(timezone.utc).replace(microsecond=0)
        self.env = dict(HOME=str(self.home), ORCA_USER_DATA_PATH=str(self.profile),
                        ATLAS_INDEX_DIR=str(self.root), ATLAS_SESSION_SALT='ab'*32)

    def write(self, name, *rows):
        file = self.home/name
        file.parent.mkdir(parents=True, exist_ok=True)
        file.write_text(''.join(json.dumps(r)+'\n' for r in rows))
        return file

    def run_scan(self, *readers):
        proc = subprocess.run([sys.executable, '-I', '-B', str(SCRIPT), '--days','30','--native',*readers],
                              env=self.env, capture_output=True)
        self.assertEqual(proc.returncode,0,proc.stderr)
        return parse(proc.stdout)

    def pi(self, **updates):
        return dict(type='message', id='private-id', timestamp=self.at.isoformat(),
                    message=dict(role='assistant',model='gemini-4-neon',content='PRIVATE CONTENT',
                                 usage=dict(input=100, output=3, cacheRead=300, cacheWrite=0,
                                            cost={'total':.001234}), **updates))

    def test_native_has_no_magpie_dependency_and_only_reads_the_selection(self):
        self.write('.pi/agent/sessions/test/chat.jsonl', self.pi())
        self.write('.claude/projects/proj/other.jsonl', dict(type='assistant',
                   timestamp=self.at.isoformat(),message={'model':'claude-opus-5-5',
                   'usage':{'input_tokens':9,'output_tokens':1},'id':'only-in-claude'}))
        self.write('orca/managed-data-accounts/devin/accounts.json', {'accounts':None})
        self.write('.config/magpie/settings.json', {'sessionReads':False})
        h,c = self.run_scan('pi')
        self.assertEqual(h['native'],['pi'])
        self.assertEqual((h['agents'], h['n'], c[9]),(['Pi'],1,[1234]))
        self.assertEqual(self.run_scan('claude','pi')[0]['n'],2)
        dbfile=self.root/'readers-v2.sqlite'
        self.assertEqual(dbfile.stat().st_mode & 0o077,0)
        db=sqlite3.connect(dbfile)
        try:
            data=b''.join(zlib.decompress(row[0]) for row in db.execute('select data from files'))
        finally:
            db.close()
        for token in (b'PRIVATE CONTENT',b'private-id',b'only-in-claude',bytes(self.home)):
            self.assertNotIn(token,data+dbfile.read_bytes()+json.dumps(h).encode())

    def test_pi_fork_and_cost_metadata(self):
        old=self.pi()
        old['timestamp']=(self.at-timedelta(seconds=1)).isoformat()
        session=dict(type='session', id='private-session',parentSession='another',
                     timestamp=self.at.isoformat())
        self.write('.pi/agent/sessions/test/chat.jsonl',session,old,self.pi(stopReason='error'))
        h,c=self.run_scan('pi')
        self.assertEqual(h['n'],1)
        self.assertEqual(h['dims'][0][3],'失败')
        self.assertEqual([v[0] for v in c[2:6]],[100,3,300,0])

    def test_large_jsonl_line_does_not_hide_following_usage(self):
        path=self.write('large.jsonl',{'image':'x'*5000},self.pi())
        warnings=[]
        with patch.object(reader_jsonl, '_MAX_LINE', 512):
            rows=list(reader_jsonl.pi(path,warnings.append))
        self.assertEqual([r.input for r in rows],[100])
        self.assertEqual(len(warnings),1)

    def test_pi_does_not_follow_linked_parent_or_log(self):
        path=self.write('.pi/agent/sessions/test/a.jsonl',self.pi())
        other=self.write('elsewhere/projects/other.jsonl',dict(type='assistant',
            timestamp=self.at.isoformat(),message={'usage':{'input_tokens':12}}))
        (self.home/'.claude').symlink_to(other.parents[1],target_is_directory=True)
        path.with_name('alias.jsonl').symlink_to(self.write('outside.jsonl',dict(self.pi(),id='other')))
        h,_=self.run_scan('pi','claude')
        self.assertEqual((h['n'],h['agents']),(1,['Pi']))

    def test_claude_usage_repeats_and_retries(self):
        def row(req,out):
            return dict(type='assistant',timestamp=self.at.isoformat(),requestId=req,
                        message=dict(model='claude-opus-4-7',id='response',usage=dict(
                            input_tokens=8, output_tokens=out,cache_creation_input_tokens=10,
                            cache_read_input_tokens=20)))
        self.write('.claude/projects/test/a.jsonl',row('',1),row('A',1),row('A',4),row('B',7))
        self.write('orca/claude-profiles/test/home/projects/b.jsonl',row('A',4))
        h,c=self.run_scan('claude')
        self.assertEqual((h['n'],h['dims'][0][1]),(2,'Claude Opus 4.7'))
        self.assertEqual(sorted(c[3]),[4,7])
        self.assertEqual(c[9],[UNKNOWN]*2)

    def test_claude_local_auth_error_retains_failure_and_zero_usage(self):
        def failure(mid, model, tokens=0, **extras):
            return dict(type='assistant', timestamp=self.at.isoformat(), isApiErrorMessage=True,
                        error='authentication_failed', message=dict(id=mid, model=model,
                        usage=dict(input_tokens=tokens, output_tokens=0)), **extras)
        self.write('.claude/projects/test/auth.jsonl',
                   failure('local','<synthetic>'), failure('known','claude-opus-4-7'),
                   failure('billable','<synthetic>',5), failure('sent','<synthetic>',requestId='sent'))
        h,c=self.run_scan('claude')
        self.assertEqual(h['n'],4)
        self.assertEqual(sum(c[2]),5)
        self.assertCountEqual([h['dims'][i][1] for i in c[1]],
                              ['认证失败 未调用模型','Claude Opus 4.7','未知模型','未知模型'])
        self.assertTrue(all(d[3]=='失败' for d in h['dims']))

    def test_no_implicit_cli_reader_and_no_subprocess_for_pi(self):
        proc=subprocess.run([sys.executable,'-I','-B',str(SCRIPT)],env=self.env,capture_output=True)
        self.assertNotEqual(proc.returncode,0)
        self.assertNotIn(b'Magpie',proc.stderr)
        self.write('.pi/agent/sessions/test/chat.jsonl',self.pi())
        with patch.dict(os.environ,self.env), patch.object(collect,'HOME',self.home), \
             patch.object(collect,'PROFILE',self.profile), patch.object(subprocess,'Popen',side_effect=AssertionError):
            self.assertEqual(parse(collect.scan(native=['pi']))[0]['n'],1)

    def test_unavailable_index_has_stable_anonymous_keys(self):
        call=Call(10,'pi','model',1,2,session='private')
        def attempt():
            with native_cache.index(self.root,0,20,lambda message:None) as cached:
                return list(cached('pi', self.home/'entry', lambda:[call]))[0].session
        with patch.dict(os.environ,self.env),patch.object(sqlite3,'connect',side_effect=sqlite3.OperationalError):
            self.assertEqual(attempt(),attempt())
            self.assertNotEqual(attempt(),'private')
