"""Only synthetic Orca metadata and synthetic, locally indexed usage."""
import json
import os
import sqlite3
import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path
from unittest.mock import patch

from test_collector import parse
import collect
import orca_bots


class Bots(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.home = Path(tmp.name).resolve()
        self.profile = self.home / 'orca'
        self.config = self.profile / 'profiles/active/profile-state.db'
        self.config.parent.mkdir(parents=True)
        (self.profile/'orca-profile-index.json').write_text('{"activeProfileId":"active"}')
        self.db = self.open(self.config)
        self.db.execute('CREATE TABLE profile_state_documents(domain,payload)')
        self.roster = [
            dict(name='研发', id='secret-owner', hostId='local', folderWorkspaceId='home-a',
                 chatSessionId='private-chat', slack='never-export'),
            dict(name='研发', id='second', hostId='local', folderWorkspaceId='home-b'),
            dict(name='remote', id='remote', hostId='other', folderWorkspaceId='remote')]
        self.save()
        self.sessions = self.open(self.profile/'agent-session-domain.db')
        self.sessions.execute('CREATE TABLE agent_session_records(session_id,record_json)')
        self.dispatch = self.open(self.profile/'orchestration.db')
        self.dispatch.execute('CREATE TABLE dispatch_contexts(id,assignee_orca_session_id,creator_orca_session_id)')
        self.work = self.open(self.profile/'bot-work.sqlite')
        self.work.execute('CREATE TABLE bot_work(dispatch_id,bot_id,host)')
        for conn in (self.sessions,self.dispatch,self.work):
            conn.commit()
        self.now = datetime.now(timezone.utc)
        self.pi = '12345678-1234-1234-1234-000000000000'

    def open(self, path):
        db = sqlite3.connect(path)
        db.execute('PRAGMA journal_mode=WAL')
        self.addCleanup(db.close)
        return db

    def save(self):
        with self.db:
            self.db.execute('DELETE FROM profile_state_documents')
            self.db.execute('INSERT INTO profile_state_documents VALUES(?,?)',('bots',json.dumps(self.roster)))

    def session(self, sid, ws, agent, *handles, created=1, host='local'):
        def entry(v):
            if agent=='codex':
                return dict(handle=dict(provider=agent,threadId=v))
            return dict(handle=dict(agent=agent,nativeId=v))
        row = dict(location=dict(workspaceId=ws,executionHostId=host),provider=agent,
                   createdAt=created,lastTurn=dict(prompt='PRIVATE PROMPT'),
                   providerHandleChain=[entry(v) for v in handles])
        with self.sessions:
            self.sessions.execute('INSERT INTO agent_session_records VALUES(?,?)',(sid,json.dumps(row)))

    def lookup(self, warnings=None):
        warnings=[] if warnings is None else warnings
        return orca_bots.load(self.profile,collect.READERS,lambda s:s.encode().hex(),100,warnings.append)

    def test_provider_history_dispatch_and_shared_native_ids(self):
        self.session('a','folder:home-a','codex','first','current','current')
        self.session('b','folder:home-b','devin','current')
        self.session('c','repo::path','antigravity','worker')
        self.session('d','repo::path','claude','job')
        self.session('e','folder:home-b','codex','first')
        self.session('remote','folder:home-b','codex','remote',host='remote')
        self.session('ordinary','repo::path','devin','personal')
        with self.dispatch:
            self.dispatch.executemany('INSERT INTO dispatch_contexts VALUES(?,?,?)',
                                      [('spawn','c','a'),('archived','d','not-present')])
        with self.work:
            self.work.execute("INSERT INTO bot_work VALUES('archived','second','local')")
        labels, links, _ = self.lookup()
        self.assertEqual([x[1] for x in labels],['研发','研发'])
        a,b = (v[0] for v in labels)
        self.assertNotEqual(a,b)
        self.assertEqual(links,{(agent,handle.encode().hex()):owner for agent,handle,owner in
                         [('codex','current',a),('devin','current',b),('agy','worker',a),('claude','job',b)]})

    def test_conflicting_dispatches_and_non_bot_handles_stay_unassigned(self):
        self.session('a','folder:home-a','codex','overlap')
        self.session('other','work','codex','overlap')
        self.session('b','work','devin','ambiguous')
        with self.dispatch:
            self.dispatch.execute("INSERT INTO dispatch_contexts VALUES('dispatch','b','a')")
        with self.work:
            self.work.execute("INSERT INTO bot_work VALUES('dispatch','second','local')")
        self.assertEqual(self.lookup()[1],{})

    def test_renaming_and_changed_history_invalidate_only_relevant_days(self):
        self.session('a','folder:home-a','devin','ancient')
        key,_,baseline = self.lookup()
        self.session('new','folder:home-a','devin','today',created=120000)
        self.assertEqual(self.lookup()[2],baseline)
        self.session('more','folder:home-a','devin','last-week')
        before = self.lookup()[2]
        self.assertNotEqual(before,baseline)
        self.roster[0]['name']='新名字'
        self.save()
        now,_,after = self.lookup()
        self.assertEqual(now[0][0],key[0][0])
        self.assertEqual(now[0][1],'新名字')
        self.assertNotEqual(after,before)

    def scan(self):
        with patch.multiple(collect,HOME=self.home,PROFILE=self.profile), patch.dict(os.environ,
             ATLAS_INDEX_DIR=str(self.home/'index'),ATLAS_SESSION_SALT='be'*32):
            return parse(collect.scan(native=['pi']))

    def test_cached_rows_are_reassigned_without_changing_totals_or_exporting_ids(self):
        log = self.home/'.pi/agent/sessions/sample/message.jsonl'
        log.parent.mkdir(parents=True)
        meta = dict(type='session',id=self.pi)
        row = dict(type='message',id='msg',timestamp=self.now.isoformat(),message=dict(
            role='assistant',model='gemini-4-neon',usage=dict(input=80,output=2,cacheRead=200)))
        log.write_text(json.dumps(meta)+'\n'+json.dumps(row)+'\n')
        h,c = self.scan()
        self.assertEqual(len(h['dims'][0]),5)
        self.session('private-chat','other','pi','/dummy/session_2026_'+self.pi+'.jsonl')
        current,cols = self.scan()
        self.assertEqual(h['n'],current['n'])
        self.assertEqual(c,cols)
        self.assertEqual(current['dims'][0][5],current['bots'][0][0])
        self.assertNotEqual(h['sourceKey'],current['sourceKey'])
        raw=json.dumps(current)+str((self.home/'index/readers-v2.sqlite').read_bytes())
        for secret in [self.pi,'secret-owner','private-chat','never-export','PRIVATE PROMPT','/dummy/']:
            self.assertNotIn(secret,raw)
        self.roster=[]
        self.save()
        empty,cols=self.scan()
        self.assertNotIn('bots',empty)
        self.assertEqual(c,cols)

    def test_directory_is_read_only_and_unavailable_metadata_is_optional(self):
        for loc in [self.profile/'orca-profile-index.json',self.config]:
            data=loc.read_bytes()
            loc.rename(loc.with_suffix('.backup'))
            loc.symlink_to(loc.with_suffix('.backup'))
            warnings=[]
            self.assertEqual(self.lookup(warnings),([],{},''))
            self.assertIn(orca_bots.UNAVAILABLE,warnings)
            loc.unlink()
            loc.with_suffix('.backup').rename(loc)
            self.assertEqual(loc.read_bytes(),data)
        with self.sessions:
            self.sessions.execute("INSERT INTO agent_session_records VALUES('bad','bad')")
        self.assertEqual(self.lookup()[1],{})
