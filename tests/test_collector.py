"""Synthetic, offline collector checks. No Magpie or Orca process is used."""
from array import array
import base64, csv, gzip, hmac, io, json, os, runpy, subprocess, sys, time, unittest
from contextlib import redirect_stdout
from datetime import datetime
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch, MagicMock

WORK = Path(__file__).resolve().parent
SCRIPT = WORK.parent / 'collect.py'
UNKNOWN = 0xffffffff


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
        self.tmp = Path(tmp.name)
        self.g = runpy.run_path(str(SCRIPT))['scan'].__globals__
        self.g.update(HOME=self.tmp, APP=Path(sys.executable), ORCA=self.tmp/'orca')
        self.stamp = datetime.now(self.g['ZONE']).replace(microsecond=0).isoformat()
        self.scan = self.g['scan']
        self.error = self.g['ScanError']
        env = patch.dict('os.environ', {'ATLAS_SESSION_SALT': 'ab'*32}, clear=True)
        env.start()
        self.addCleanup(env.stop)
        self.quiet = redirect_stdout(io.StringIO())
        self.stdout = self.quiet.__enter__()
        self.addCleanup(self.quiet.__exit__, None, None, None)

    def tearDown(self):
        self.assertEqual('', self.stdout.getvalue())

    def row(self, cost='0', sid='private', agent='codex'):
        return [self.stamp, agent, '', 'Dummy-1', '', '30', '2', '100', '7', '123',
                '789', 'log', '0', 'false', 'false', sid, 'high', cost]

    def csv(self, header, rows, rc=0, days=1):
        text = io.StringIO()
        csv.writer(text).writerows([header, *rows])
        proc = MagicMock()
        proc.__enter__.return_value = proc
        proc.stdout = io.BytesIO(text.getvalue().encode('utf-8-sig'))
        proc.wait.return_value = rc
        proc.poll.return_value = rc
        with patch.object(self.g['subprocess'], 'Popen', return_value=proc) as start:
            result = parse(self.scan(days, orca=False))
            window = {1: ['today'], 30: ['30d'], 365: ['--days', '365']}[days]
            self.assertEqual(['usage', '--csv', *window], start.call_args[0][0][1:])
            self.assertNotIn('ATLAS_SESSION_SALT', start.call_args[1]['env'])
            self.assertEqual('1', start.call_args[1]['env']['MAGPIE_NO_ACCOUNTS'])
            return result

    def test_year_uses_365_beijing_calendar_days_and_stable_time_order(self):
        class Clock(datetime):
            @classmethod
            def now(cls, tz):
                return cls(2025, 2, 27, 9, 20, tzinfo=tz)
        self.g['datetime'] = Clock
        rows = []
        for i, stamp in enumerate([
            '2024-02-28T15:59:59.999Z',  # before the first midnight
            '2024-02-28T16:00:00Z',      # 2024-02-29 00:00 Beijing
            '2025-02-27T01:20:00Z',      # scan time
            '2024-12-31T23:59:59+08:00',
            '2025-02-27T09:20:01+08:00', # after scan time
            '2024-02-29T00:00:00+08:00', # same second as index 1
        ]):
            row = self.row(f'0.00000{i}')
            row[0] = stamp
            row[5] = str(50 + i)
            rows.append(row)
        fields = [*self.g['FIELDS'], 'cost_usd']
        h, cols = self.csv(fields, rows, days=365)
        self.assertEqual(h['begin'], int(datetime.fromisoformat('2024-02-29T00:00:00+08:00').timestamp()))
        self.assertEqual((h['at'] - h['begin']) // 86400, 364)
        self.assertEqual(h['n'], 4)
        self.assertEqual(cols[0], sorted(cols[0], reverse=True))
        self.assertEqual(cols[2], [52, 53, 51, 55])
        self.assertEqual(cols[9], [2, 3, 1, 5])
        self.assertEqual(self.csv(fields, rows, days=30)[1][9], [2])

    def test_year_all_sources_and_deduplication(self):
        self.g['orca_databases'] = lambda warn, default: [(self.tmp / 'one', 'Orca · 1')]
        calls = []
        def read(env, days):
            managed = 'XDG_DATA_HOME' in env
            calls.append((managed, days))
            yield self.row('0.01', agent='devin')
            if not managed:
                other = self.row('0.02', agent='devin')
                other[5] = '31'
                yield other
                yield self.row('0.03')
        self.g['read_calls'] = read
        h, cols = parse(self.scan(365))
        self.assertEqual(calls, [(True, 365), (False, 365)])
        self.assertEqual(h['sources'], ['Orca · 1', 'Devin Local', 'Codex'])
        self.assertEqual(cols[9], [10000, 20000, 30000])
        self.assertNotIn('private', json.dumps(h))
        self.assertNotIn(str(self.tmp), json.dumps(h))

    def test_year_overflow_has_no_partial_result(self):
        self.g['read_calls'] = lambda env, days: [self.row()]
        # Check both early limits and the exact final size including JSON.
        for key, size in [('MAX_RAW', 40), ('MAX_RAW', 80), ('MAX_HEADER', 20),
                          ('MAX_HEADER', 70), ('MAX_COMPRESSED', 1)]:
            with self.subTest(key=key, size=size), patch.dict(self.g, {key: size}):
                with self.assertRaisesRegex(self.error, '快照容量'):
                    self.scan(365, orca=False)
        self.g['read_calls'] = lambda env, days: []
        with self.assertRaisesRegex(self.error, '365 天暂无调用'):
            self.scan(365, orca=False)
        with self.assertRaisesRegex(self.error, '不支持'):
            self.scan(366, orca=False)

    def test_contract(self):
        calls = [self.row(c) for c in ('0', '', '0.0123455', '-0.1', 'nan', '4e-4', '4294.967295')]
        fields = list(self.g['FIELDS'])
        h, columns = self.csv(fields + ['cost_usd'], calls)
        legacy, old = self.csv(fields, [r[:-1] for r in calls])
        self.assertEqual((h['schema'], h['n'], legacy['n']), (2, len(calls), len(calls)))
        self.assertEqual(columns[:9], old[:9])
        self.assertEqual([col[0] for col in columns[1:9]], [0,30,2,100,7,123,789,1])
        self.assertEqual(columns[9], [0,UNKNOWN,12346,UNKNOWN,UNKNOWN,400,UNKNOWN])
        self.assertEqual(old[9], [UNKNOWN]*len(calls))
        self.assertNotIn('private', json.dumps(h))
        self.assertNotIn('ab'*32, json.dumps(h))
        self.assertEqual(h['sessionKeys'], ['', hmac.digest(bytes.fromhex('ab'*32),
                            b'["Codex","private"]', 'sha256')[:12].hex()])
        _, reordered = self.csv(['cost_usd'] + fields, [[r[-1], *r[:-1]] for r in calls])
        self.assertEqual(reordered, columns)
        self.assertEqual(h['begin'] % 86400, 16*3600)

    def test_sources(self):
        self.g['orca_databases'] = lambda warn, default: [(self.tmp/'a','Orca · 000001'), (self.tmp/'b','Orca · 000002')]
        def read(env, days):
            if 'XDG_DATA_HOME' in env:
                yield self.row('0.1234565', agent='devin')
                yield self.row('50')
            else:
                yield self.row('0.999', agent='devin')
                yield self.row('0', sid='other', agent='devin')
                yield self.row('', sid='')
                denied = self.row('86')
                denied[14] = 'true'
                yield denied
        self.g['read_calls'] = read
        h, cols = parse(self.scan())
        self.assertEqual(h['n'], 4)
        self.assertEqual(cols[9], [123457,123457,0,UNKNOWN])
        self.assertEqual(sum(sum(col) for col in cols[2:6]), 4*139)
        self.assertEqual(cols[8], [1,2,3,0])
        self.assertEqual(len(set(h['sessionKeys'])), 4)
        self.assertEqual(h['sessionKeys'], parse(self.scan(1))[0]['sessionKeys'])
        self.assertEqual(parse(self.scan(magpie=False))[0]['n'], 2)
        self.assertEqual(parse(self.scan(orca=False))[0]['n'], 3)

    def test_boundaries(self):
        self.g['read_calls'] = lambda env, days: []
        with self.assertRaises(self.error):
            self.scan()
        h, cols = parse(self.scan(1))
        self.assertEqual((h['n'], h['sessionKeys'], cols[9]), (0, [''], []))
        self.assertEqual(h['warnings'], [])
        with self.assertRaises(self.error):
            self.scan(1, orca=False, magpie=False)
        with self.assertRaises(self.error):
            self.scan(1, magpie=False)
        os.environ.pop('ATLAS_SESSION_SALT')
        self.assertNotIn('sessionKeys', parse(self.scan(1))[0])
        os.environ['ATLAS_SESSION_SALT'] = 'bad'
        with self.assertRaises(self.error):
            self.scan(1)

    def test_magpie_required_in_every_mode(self):
        self.g['APP'] = self.tmp / 'missing'
        for args in [{}, {'magpie': False}, {'orca': False}]:
            with self.assertRaisesRegex(self.error, 'Magpie'):
                self.scan(**args)

    def test_optional_managed_accounts(self):
        self.g['read_calls'] = lambda env, days: [self.row()]
        index = self.g['ORCA'] / 'accounts.json'
        index.parent.mkdir()
        index.write_text('{"accounts":[]}')
        h, _ = parse(self.scan())
        self.assertEqual(h['warnings'], [])
        self.assertEqual(h['sources'], ['Codex'])
        with self.assertRaisesRegex(self.error, '未发现'):
            self.scan(magpie=False)
        index.write_text('{"accounts":[{"id":"sample"}]}')
        missing, _ = parse(self.scan())
        self.assertIn('未授权', missing['warnings'][0])
        with self.assertRaisesRegex(self.error, '未授权'):
            self.scan(magpie=False)

    def test_account_key_stable_across_days_and_private(self):
        self.g['read_calls'] = lambda env, days: [self.row(agent='devin')]
        accounts = [(self.tmp / 'one', 'Orca · 1')]
        self.g['orca_databases'] = lambda warn, default: accounts
        h, _ = parse(self.scan())
        self.assertNotIn(str(self.tmp), json.dumps(h))
        self.assertEqual(h['sourceKey'], parse(self.scan(1))[0]['sourceKey'])
        accounts[0] = (self.tmp / 'two', 'Orca · 1')
        self.assertNotEqual(h['sourceKey'], parse(self.scan(1))[0]['sourceKey'])

    def test_no_partial(self):
        fields = list(self.g['FIELDS'])
        with self.assertRaises(self.error):
            self.csv(fields, [self.row()[:-1]], rc=1)
        with self.assertRaises(self.error):
            self.csv(fields, [self.row()[:-2]])
        self.g['orca_databases'] = lambda warn, default: [(self.tmp/'a','Orca · 000001'), (self.tmp/'b','Orca · 000002')]
        def read(env, days):
            if env.get('XDG_DATA_HOME', '').endswith('/b'):
                raise self.error('error')
            yield self.row('0.05', agent='devin')
        self.g['read_calls'] = read
        with self.assertRaises(self.error):
            self.scan()

    def test_permissions(self):
        directory = self.g['ORCA']
        index = directory/'accounts.json'
        cfg = self.tmp/'.config/magpie/settings.json'
        cfg.parent.mkdir(parents=True)
        db = directory/'a/data/devin/cli/sessions.db'
        db.parent.mkdir(parents=True)
        db.touch()
        index.write_text('{"accounts":[{"id":"a"}]}')
        f = self.g['orca_databases']
        disabled = '{"sessionReads":{"agents":{"devin":false}}}'
        cfg.write_text(disabled)
        warnings = []
        self.assertEqual(f(warnings.append, True), [])
        self.assertTrue(warnings)
        self.assertEqual(cfg.read_text(), disabled)
        cfg.write_text('{"sessionReads":{"agents":{"devin":true}}}')
        self.assertEqual(len(f(warnings.append, True)), 1)
        default = self.tmp/'.local/share/devin/cli/sessions.db'
        default.parent.mkdir(parents=True)
        os.link(db, default)
        self.assertEqual(len(f(warnings.append, True)), 0)
        self.assertEqual(len(f(warnings.append, False)), 1)

    def test_cli_sanitized(self):
        for args in [['--no-orca','--no-magpie'], ['--days','private']]:
            res = subprocess.run([sys.executable, '-I', '-B', str(SCRIPT), *args], capture_output=True)
            self.assertNotEqual(res.returncode, 0)
            self.assertNotIn(b'private', res.stderr)
            self.assertNotIn(b'Traceback', res.stderr)
            self.assertEqual(b'', res.stdout)

    def test_cancel_terminates_blocking_export(self):
        marker = self.tmp/'pid'
        fake = self.tmp/'mock-export'
        fake.write_text(
            '#!/usr/bin/python3\nimport os,time\n'
            f'with open({str(marker)!r},"w") as out: print(os.getpid(),file=out)\n'
            'time.sleep(12)\n'
        )
        fake.chmod(0o700)
        launcher = """
from pathlib import Path
import runpy,sys
g = runpy.run_path(sys.argv[1])['main'].__globals__
g['APP'] = Path(sys.argv[2])
sys.argv = ['collect', '--no-orca']
try:
    g['main']()
except g['ScanError']:
    sys.exit(1)
"""
        with subprocess.Popen([sys.executable, '-I', '-B', '-c', launcher, str(SCRIPT), str(fake)],
                              stdout=subprocess.PIPE, stderr=subprocess.PIPE) as proc:
            try:
                for _ in range(150):
                    if marker.exists() and marker.stat().st_size:
                        break
                    time.sleep(.03)
                self.assertTrue(marker.exists())
                child_pid = int(marker.read_text())
                proc.terminate()
                self.assertEqual(proc.communicate(timeout=3), (b'', b''))
                self.assertEqual(proc.returncode, 1)
                with self.assertRaises(ProcessLookupError):
                    os.kill(child_pid, 0)  # Existence probe, never signals another process.
            finally:
                if proc.poll() is None:
                    proc.terminate()

if __name__ == '__main__':
    unittest.main(verbosity=2)
