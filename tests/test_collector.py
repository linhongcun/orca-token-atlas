"""Synthetic, offline collector checks. No external app or real profile is used."""
from array import array
import base64, gzip, hmac, io, json, os, subprocess, sys, time, unittest
from contextlib import redirect_stdout
from datetime import datetime
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

WORK = Path(__file__).resolve().parent
SCRIPT = WORK.parent / 'collect.py'
UNKNOWN = 0xffffffff

if __name__ == '__main__':
    sys.path.insert(0, str(SCRIPT.parent))
import collect
from records import Call


def parse(payload):
    data = gzip.decompress(base64.b64decode(payload, validate=True))
    line = data.split(b'\n', 1)[0]
    header = json.loads(line)
    numbers = array('I', data[(len(line)+4)//4*4:])
    if sys.byteorder != 'little':
        numbers.byteswap()
    n = header['n']
    assert len(numbers) == n*10
    return header, [numbers[i*n:(i+1)*n].tolist() for i in range(10)]


class Collector(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.tmp = Path(tmp.name).resolve()
        self.profile = self.tmp/'orca'
        self.managed = self.profile/'managed-data-accounts/devin'
        self.stamp = int(datetime.now(collect.ZONE).timestamp())
        self.env = dict(HOME=str(self.tmp), ORCA_USER_DATA_PATH=str(self.profile), ATLAS_SESSION_SALT='ab'*32)
        for item in (patch.dict(os.environ, self.env, clear=True),
                     patch.multiple(collect, HOME=self.tmp, PROFILE=self.profile)):
            item.start()
            self.addCleanup(item.stop)
        quiet = redirect_stdout(io.StringIO())
        self.stdout = quiet.__enter__()
        self.addCleanup(quiet.__exit__, None, None, None)

    def tearDown(self):
        self.assertEqual('', self.stdout.getvalue())

    def row(self, cost='0', **updates):
        return Call(self.stamp, 'codex', 'Dummy-1', 30, 2, 100, 7, 123, 789,
                    session='private', effort='high', cost=cost)._replace(**updates)

    def scan(self, rows, days=30, readers=('codex',)):
        with patch.object(collect, 'native_calls', return_value=rows):
            return parse(collect.scan(days, native=readers))

    def test_year_uses_365_beijing_calendar_days_and_stable_time_order(self):
        class Clock(datetime):
            @classmethod
            def now(cls, tz):
                return cls(2025, 2, 27, 9, 20, tzinfo=tz)
        rows = []
        for i, stamp in enumerate([
            '2024-02-28T15:59:59.999+00:00',  # before the first midnight
            '2024-02-28T16:00:00+00:00',      # 2024-02-29 00:00 Beijing
            '2025-02-27T01:20:00+00:00',      # scan time
            '2024-12-31T23:59:59+08:00',
            '2025-02-27T09:20:01+08:00',      # after scan time
            '2024-02-29T00:00:00+08:00',      # same second as index 1
        ]):
            ts = int(datetime.fromisoformat(stamp).timestamp())
            rows.append(self.row(f'0.00000{i}', ts=ts, input=50+i))
        with patch.object(collect, 'datetime', Clock):
            h, cols = self.scan(rows, days=365)
            self.assertEqual(self.scan(rows, days=30)[1][9], [2])
        self.assertEqual(h['begin'], int(datetime.fromisoformat('2024-02-29T00:00:00+08:00').timestamp()))
        self.assertEqual((h['at'] - h['begin']) // 86400, 364)
        self.assertEqual(h['n'], 4)
        self.assertEqual(cols[0], sorted(cols[0], reverse=True))
        self.assertEqual(cols[2], [52, 53, 51, 55])
        self.assertEqual(cols[9], [2, 3, 1, 5])

    def test_year_managed_and_local_devin_deduplication(self):
        def store(root, requests):
            folder = root/'devin/cli/sessions/private'
            folder.mkdir(parents=True)
            with (folder/'log.jsonl').open('w') as stream:
                for request, count in requests:
                    meta = dict(request_id=request, generation_model='swe-2-1-max',
                                created_at=datetime.fromtimestamp(self.stamp, collect.ZONE).isoformat(),
                                metrics=dict(input_tokens=count, output_tokens=2))
                    msg = dict(role='assistant', metadata=meta)
                    print(json.dumps(dict(kind='node', node=dict(message=msg))), file=stream)
        store(self.managed/'one/data', [('shared', 30)])
        store(self.tmp/'.local/share', [('shared', 30), ('local', 31)])
        h, cols = parse(collect.scan(365, native=['devin']))
        self.assertEqual(h['sources'], ['Orca · 1', 'Devin Local'])
        self.assertEqual(h['orca'], 1)
        self.assertEqual(cols[2], [30, 31])
        self.assertEqual(h['dims'][0][1:], ['SWE-2.1', 'max', '正常', '本地会话'])
        self.assertNotIn('private', json.dumps(h))
        self.assertNotIn(str(self.tmp), json.dumps(h))

    def test_year_overflow_has_no_partial_result(self):
        # Check both early limits and the exact final size including JSON.
        for key, size in [('MAX_RAW', 40), ('MAX_RAW', 80), ('MAX_HEADER', 20),
                          ('MAX_HEADER', 70), ('MAX_COMPRESSED', 1)]:
            with self.subTest(key=key, size=size), patch.object(collect, key, size):
                with self.assertRaisesRegex(collect.ScanError, '快照容量'):
                    self.scan([self.row()], 365)
        with self.assertRaisesRegex(collect.ScanError, '365 天暂无调用'):
            self.scan([], 365)
        with self.assertRaisesRegex(collect.ScanError, '不支持'):
            self.scan([], 366)

    def test_contract(self):
        calls = [self.row(c) for c in ('0', '', '0.0123455', '-0.1', 'nan', '4e-4', '4294.967295')]
        h, columns = self.scan(calls)
        self.assertEqual((h['schema'], h['n'], h['native']), (2, len(calls), ['codex']))
        self.assertEqual([col[0] for col in columns[1:9]], [0,30,2,100,7,123,789,1])
        self.assertEqual(columns[9], [0,UNKNOWN,12346,UNKNOWN,UNKNOWN,400,UNKNOWN])
        self.assertNotIn('private', json.dumps(h))
        self.assertNotIn('ab'*32, json.dumps(h))
        self.assertEqual(h['sessionKeys'], ['', hmac.digest(bytes.fromhex('ab'*32),
                            b'["Codex","private"]', 'sha256')[:12].hex()])
        self.assertEqual(h['begin'] % 86400, 16*3600)

    def test_sources(self):
        accounts = [(self.tmp/'a','Orca · 000001'), (self.tmp/'b','Orca · 000002')]
        calls = [self.row('0', agent='devin', source='Devin Local'), self.row('', session='')]
        calls.extend(self.row('0.1234565', agent='devin', source=name) for _, name in accounts)
        with patch.object(collect, 'orca_databases', return_value=accounts):
            h, cols = self.scan(calls, readers=['devin', 'codex'])
            self.assertEqual(h['sessionKeys'], self.scan(calls, 1, ['devin','codex'])[0]['sessionKeys'])
        self.assertEqual(h['n'], 4)
        self.assertEqual(h['sources'], ['Orca · 000001', 'Orca · 000002', 'Devin Local', 'Codex'])
        self.assertEqual([d[0] for d in h['dims']], [2,3,0,1])
        self.assertEqual(cols[9], [0,UNKNOWN,123457,123457])
        self.assertEqual(sum(sum(col) for col in cols[2:6]), 4*139)
        self.assertEqual(cols[8], [1,0,2,3])
        self.assertEqual(len(set(h['sessionKeys'])), 4)

    def test_boundaries(self):
        with self.assertRaises(collect.ScanError):
            self.scan([])
        h, cols = self.scan([], 1)
        self.assertEqual((h['n'], h['sessionKeys'], cols[9]), (0, [''], []))
        self.assertEqual(h['warnings'], [])
        os.environ.pop('ATLAS_SESSION_SALT')
        self.assertNotIn('sessionKeys', self.scan([], 1)[0])
        os.environ['ATLAS_SESSION_SALT'] = 'bad'
        with self.assertRaises(collect.ScanError):
            self.scan([], 1)

    def test_only_explicit_valid_selection_may_access_profiles_or_index(self):
        with patch.object(collect, 'orca_databases') as accounts, patch.object(collect, 'index') as index:
            for args in [{}, {'native':[]}, {'native':['devin', 'unknown']}, {'native':['magpie']}]:
                with self.subTest(args=args), self.assertRaisesRegex(collect.ScanError, '请选择'):
                    collect.scan(**args)
            accounts.assert_not_called()
            index.assert_not_called()

    def test_optional_managed_accounts(self):
        index = self.managed / 'accounts.json'
        index.parent.mkdir(parents=True)
        index.write_text('{"accounts":[]}')
        h, _ = self.scan([self.row()], readers=['codex','devin'])
        self.assertEqual(h['warnings'], [])
        self.assertEqual(h['sources'], ['Codex'])
        index.write_text('{"accounts":[{"id":"sample"}]}')
        missing, _ = self.scan([self.row()], readers=['codex','devin'])
        self.assertIn('尚无 Devin', missing['warnings'][0])
        index.write_text('{"accounts":null}')
        self.assertEqual(self.scan([self.row()])[0]['warnings'], [])
        with self.assertRaisesRegex(collect.ScanError, '无法读取 Orca 账号清单'):
            collect.scan(native=['devin'])

    def test_account_key_stable_across_days_and_private(self):
        calls = [self.row(agent='devin', source='Orca · 1')]
        accounts = [(self.tmp / 'one', 'Orca · 1')]
        with patch.object(collect, 'orca_databases', return_value=accounts):
            h, _ = self.scan(calls, readers=['devin'])
            self.assertNotIn(str(self.tmp), json.dumps(h))
            self.assertEqual(h['sourceKey'], self.scan(calls, 1, ['devin'])[0]['sourceKey'])
            accounts[0] = (self.tmp / 'two', 'Orca · 1')
            self.assertNotEqual(h['sourceKey'], self.scan(calls, 1, ['devin'])[0]['sourceKey'])

    def test_no_partial(self):
        with self.assertRaisesRegex(collect.ScanError, '超出可记录范围'):
            self.scan([self.row(), self.row(input=-1)])
        with patch('reader_codex.read', return_value=[self.row()]), \
             patch('reader_jsonl.read', side_effect=OSError('private')):
            with self.assertRaisesRegex(collect.ScanError, '^Pi 读取失败，请检查会话权限或稍后重试。$'):
                collect.scan(native=['codex', 'pi'])

    def test_managed_accounts_are_registered_unique_and_confined(self):
        db = self.managed/'a/data/devin/cli/sessions.db'
        db.parent.mkdir(parents=True)
        db.touch()
        for ident in ('b', 'removed'):
            other = self.managed/ident/'data/devin/cli/sessions.db'
            other.parent.mkdir(parents=True)
            if ident == 'b':
                os.link(db, other)
            else:
                other.touch()
        (self.managed/'link').mkdir()
        (self.managed/'link/data').symlink_to(self.tmp, target_is_directory=True)
        index = self.managed/'accounts.json'
        index.write_text('{"accounts":[{"id":"a"},{"id":"b"},{"id":"link"}]}')
        warnings = []
        self.assertEqual(collect.orca_databases(warnings.append), [(self.managed/'a/data', 'Orca · 1')])
        self.assertIn('已跳过', warnings[0])
        index.write_text('{"accounts":[{"id":"../outside"}]}')
        with self.assertRaisesRegex(collect.ScanError, '无法核实'):
            collect.scan(native=['devin'])

    def test_cli_rejects_legacy_flags_and_sanitizes_errors(self):
        for args in [['--legacy'], ['--no-orca'], ['--no-magpie'], ['--native','pi','--legacy'],
                     ['--native','private'], ['--days','private']]:
            with self.subTest(args=args):
                res = subprocess.run([sys.executable, '-I', '-B', str(SCRIPT), *args],
                                     env=self.env, capture_output=True)
                self.assertNotEqual(res.returncode, 0)
                self.assertEqual(res.stderr.decode().strip(), '不支持的采集参数。')
                self.assertEqual(b'', res.stdout)

    def test_cancel_terminates_blocking_reader(self):
        marker = self.tmp/'started'
        launcher = """
from pathlib import Path
import runpy,sys,time
g = runpy.run_path(sys.argv[1])['main'].__globals__
marker = Path(sys.argv[2])
def blocked(*args):
    marker.touch()
    time.sleep(12)
    return []
g['native_calls'] = blocked
sys.argv = ['collect', '--native', 'pi']
try:
    g['main']()
except g['ScanError']:
    sys.exit(1)
"""
        with subprocess.Popen([sys.executable, '-I', '-B', '-c', launcher, str(SCRIPT), str(marker)],
                              stdout=subprocess.PIPE, stderr=subprocess.PIPE, env=self.env) as proc:
            try:
                for _ in range(150):
                    if marker.exists():
                        break
                    time.sleep(.03)
                self.assertTrue(marker.exists())
                proc.terminate()
                self.assertEqual(proc.communicate(timeout=3), (b'', b''))
                self.assertEqual(proc.returncode, 1)
            finally:
                if proc.poll() is None:
                    proc.terminate()

if __name__ == '__main__':
    unittest.main(verbosity=2)
