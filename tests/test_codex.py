"""Synthetic usage events only. No installed agent or real session data."""
import json
import os
from pathlib import Path
import shutil
import subprocess
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

import reader_codex as codex
from native_cache import index


def event(kind, sec=0, **fields):
    return dict(type=kind, timestamp=f'2025-01-01T00:00:{sec:02d}.125Z', payload=fields)


def usage(total=100, output=10, cached=30, written=4):
    return dict(input_tokens=total, output_tokens=output, cached_input_tokens=cached,
                cache_write_input_tokens=written, reasoning_output_tokens=3)


def count(sec, total, last=None):
    return event('event_msg', sec, type='token_count',
                 info={'total_token_usage':total, 'last_token_usage':last})


def response(sec, key, tokens=None):
    return event('token_usage_record', sec, response_id=key, usage=tokens or usage())


def encode(*rows):
    return b'\n'.join(json.dumps(r).encode() for r in rows)


META = event('session_meta', id='example-thread', session_id='example-session')
CTX = event('turn_context', turn_id='first', model='gpt-example', effort='high')
EPOCH = 1735689600


class Codex(unittest.TestCase):
    def setUp(self):
        folder = TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.home = Path(folder.name)
        self.profile = self.home / 'orca'
        self.root = self.home / '.codex/sessions/2025/01/01'
        self.root.mkdir(parents=True)
        self.warnings = []

    def scan(self, start=EPOCH, end=EPOCH+59):
        with index(self.home/'cache', start, end, self.warnings.append) as cached:
            return list(codex.read(self.home, self.profile, start, end, cached.warn, cached))

    def test_dual_format_same_usage_twice_is_two_calls(self):
        rows = codex._parse([META, CTX, response(1, 'a'), count(1, usage(), usage()),
                             count(2, usage(200, 20, 60, 8), usage()), response(2, 'b'),
                             response(3, 'b')], '')
        self.assertEqual([c.request for c in rows], ['a', 'b'])
        self.assertEqual(rows[0].session, 'example-session')
        self.assertEqual((rows[0].model, rows[0].effort), ('gpt-example', 'high'))
        self.assertEqual([c[3:7] for c in rows], [(66, 10, 30, 4)]*2)
        self.assertEqual([c.ts for c in rows], [EPOCH+1, EPOCH+2])

    def test_legacy_deltas_counter_reset_and_zero_snapshot(self):
        total = usage(1000, 100, 300, 40)
        rows = codex._parse([META, CTX,
                             count(1, total, usage(0,0,0,0)),
                             count(2, usage(1100,110,330,44)),
                             count(3, usage(1100,110,330,44)),
                             count(4, usage(50,4,10,0)),
                             count(5, usage(500,90,50,1), usage())], '')
        self.assertEqual([c[3:7] for c in rows],
                         [(66,10,30,4),(40,4,10,0),(66,10,30,4)])

    @staticmethod
    def checkpoints():
        first = usage(), usage()
        second = usage(230, 22, 65, 9), usage(130, 12, 35, 5)
        third = usage(380, 37, 105, 15), usage(150, 15, 40, 6)
        return first, second, third

    def fork_files(self, relation, parent_at=1, copied=None):
        parent, child = self.root/'rollout-parent.jsonl', self.root/'rollout-child.jsonl'
        first, second, third = self.checkpoints()
        parent.write_bytes(encode(META, CTX, count(parent_at, *first),
                                  count(parent_at+1, *second), count(parent_at+2, *third)))
        # Fork history has new timestamps and turn IDs. Even a matching third
        # checkpoint after the child selects its own model is a real call.
        prefix = (first, second) if copied is None else copied
        child.write_bytes(encode(
            event('session_meta', 10, id='child-thread', session_id='child-session', **relation),
            event('event_msg', 10, type='task_started', turn_id='rewritten'),
            *(count(11+i, *pair) for i, pair in enumerate(prefix)),
            event('turn_context', 14, turn_id='new', model='child-model'),
            count(15, *third)))
        return parent, child

    def test_fork_dedup_is_independent_of_read_order_and_cache(self):
        for parent_first in (False, True):
            with self.subTest(parent_first=parent_first):
                relation = dict(forked_from_id='example-session')
                if parent_first:
                    relation['parent_thread_id'] = 'example-session'
                parent, child = self.fork_files(relation)
                paths = [parent, child] if parent_first else [child, parent]
                with patch.object(codex, '_files', return_value=paths):
                    rows = self.scan()
                    with patch.object(codex, '_load', side_effect=AssertionError('cache miss')):
                        self.assertEqual(self.scan(), rows)
                self.assertCountEqual([(r.ts-EPOCH, r.model, r[3:7]) for r in rows], [
                    (1, 'gpt-example', (66, 10, 30, 4)), (2, 'gpt-example', (90, 12, 35, 5)),
                    (3, 'gpt-example', (104, 15, 40, 6)), (15, 'child-model', (104, 15, 40, 6))])
                self.assertFalse(self.warnings)

    def test_fork_retains_unmatched_checkpoint_even_after_two_matches(self):
        first, second, _ = self.checkpoints()
        changed = usage(280, 27, 80, 10), usage(50, 5, 15, 1)
        self.fork_files(dict(forked_from_id='example-session'), copied=[first, second, changed])
        rows = self.scan()
        self.assertEqual(sorted(r.ts-EPOCH for r in rows), [1, 2, 3, 13, 15])
        self.assertEqual([r[3:7] for r in rows if not r.model], [(34, 5, 15, 1)])

    def test_fork_matches_parent_dual_format_in_both_orders(self):
        first, second, _ = self.checkpoints()
        parent, _ = self.fork_files(dict(forked_from_id='example-session'))
        parent.write_bytes(encode(META, CTX, response(1, 'a', first[1]), count(1, *first),
                                  count(2, *second), response(2, 'b', second[1])))
        self.assertEqual(sorted(r.ts-EPOCH for r in self.scan()), [1, 2, 15])
        # A short window without the originals cannot justify dropping a copy.
        self.assertEqual(sorted(r.ts-EPOCH for r in self.scan(EPOCH+10)), [11, 12, 15])

    def test_late_context_supersedes_unrelated_turn_and_old_index(self):
        path = self.root/'rollout-late.jsonl'
        snapshot = dict(response(2, 'copy')['payload'], turn_id='second')
        lines = [META, CTX, event('compacted', 2, compaction_response_id='copy',
                 latest_token_usage_record=snapshot),
                 event('turn_context', 3, turn_id='second', model='new-model')]
        path.write_bytes(encode(*lines))
        with index(self.home/'cache', EPOCH, EPOCH+59, self.warnings.append) as cached:
            old = codex._parse(lines, '')[0]._replace(model='')
            list(cached('codex', path, lambda:[old], key='v2'))
        self.assertEqual([r.model for r in self.scan()], ['new-model'])
        with patch.object(codex, '_load', side_effect=AssertionError('cache miss')):
            self.assertEqual([r.model for r in self.scan()], ['new-model'])

    def test_direct_count_model_and_response_revision(self):
        direct = count(1, usage(), usage())
        direct['payload']['info']['model'] = 'counter-model'
        explicit = response(2, 'revision')
        explicit['payload']['model'] = 'response-model'
        revised = response(3, 'revision', usage(200))
        rows = codex._parse([META, direct, explicit, revised], '')
        self.assertEqual([(c.model, c.input) for c in rows],
                         [('response-model', 166)])
        self.assertEqual(codex._parse([META, direct], '')[0].model, 'counter-model')

    def test_forks_sharing_parent_session_need_two_matches_per_child_thread(self):
        first, second, _ = self.checkpoints()
        parent = self.root/'rollout-parent.jsonl'
        parent.write_bytes(encode(META, CTX, count(1, *first), count(2, *second)))

        def fork(thread, start, *pairs):
            # These forks keep the parent's session_id, but have distinct thread IDs.
            rows = [event('session_meta', start, id=thread, session_id='example-session',
                          forked_from_id='example-session', parent_thread_id='example-session')]
            for i, pair in enumerate(pairs, 1):
                rows.append(event('event_msg', start+i, type='task_started', turn_id=f'{thread}-{i}'))
                rows.append(count(start+i, *pair))
            path = self.root/f'rollout-{thread}.jsonl'
            path.write_bytes(encode(*rows))
            return path

        a, b = fork('child-a', 10, first), fork('child-b', 20, second)
        with patch.object(codex, '_files', return_value=[a, parent, b]):
            self.assertEqual(sorted(r.ts-EPOCH for r in self.scan()), [1, 2, 11, 21])
        c = fork('child-c', 30, first, second)
        with patch.object(codex, '_files', return_value=[c, b, a, parent]):
            rows = self.scan()
            self.assertCountEqual([(r.ts-EPOCH, r.model) for r in rows],
                                  [(1, 'gpt-example'), (2, 'gpt-example'), (11, ''), (21, '')])
            with patch.object(codex, '_load', side_effect=AssertionError('cache miss')):
                self.assertEqual(self.scan(), rows)
            for raw_id in ('child-a', 'child-b', 'example-session'):
                self.assertNotIn(raw_id, repr(rows))

    def test_fork_needs_related_earlier_parent_and_two_matching_checkpoints(self):
        linked = dict(forked_from_id='example-session')
        first, (total, last), _ = self.checkpoints()
        cases = [
            ('no parent', linked, None, None),
            ('unrelated', {}, 1, None),
            ('conflicting relationship', dict(linked, parent_thread_id='different'), 1, None),
            ('later parent', linked, 20, None),
            ('single coincidence', linked, 1, [first]),
            ('different total', linked, 1, [first, (dict(total, input_tokens=231), last)]),
            ('different last', linked, 1, [first, (total, dict(last, output_tokens=13))]),
        ]
        for name, relation, parent_at, copied in cases:
            with self.subTest(case=name):
                parent, child = self.fork_files(relation, parent_at or 1, copied)
                paths = [child, parent] if parent_at else [child]
                with patch.object(codex, '_files', return_value=paths):
                    rows = self.scan()
                expected = [(11, ''), (15, 'child-model')]
                if copied is None or len(copied) > 1:
                    expected.append((12, ''))
                if parent_at:
                    expected.extend((parent_at+i, 'gpt-example') for i in range(3))
                self.assertCountEqual([(r.ts-EPOCH, r.model) for r in rows], expected)

    def test_compaction_uses_only_unambiguous_matching_late_context(self):
        context = event('turn_context', 2, turn_id='first', model='gpt-example')
        other = event('turn_context', 3, turn_id='other', model='different')
        conflicting = event('turn_context', 3, turn_id='first', model='different')
        for name, fields, contexts, expected in [
                ('same turn', {'turn_id':'first'}, [context, other], 'gpt-example'),
                ('different turn', {'turn_id':'first'}, [other], ''),
                ('no turn id', {}, [context], ''),
                ('conflict', {'turn_id':'first'}, [context, conflicting], ''),
                ('explicit model', {'turn_id':'first', 'model':'own'}, [context], 'own')]:
            with self.subTest(case=name):
                snapshot = dict(response(1, 'compaction')['payload'], **fields)
                compacted = event('compacted', 1, compaction_response_id='compaction',
                                  latest_token_usage_record=snapshot)
                row, = codex._parse([META, compacted, *contexts], '')
                self.assertEqual((row.ts, row.model, row.request, row[3:7]),
                                 (EPOCH+1, expected, 'compaction', (66, 10, 30, 4)))

    def test_compaction_identity_and_explicit_revision(self):
        snapshot = response(1, 'compaction')['payload']
        events = [META, CTX,
                  event('compacted', 1, compaction_response_id='compaction', latest_token_usage_record=snapshot),
                  response(2, 'compaction'), response(3, 'turn'),
                  response(4, 'turn', usage(150)), response(2, 'turn'),
                  event('compacted', 5, compaction_response_id='other', latest_token_usage_record=snapshot)]
        rows = codex._parse(events, '')
        self.assertEqual([(c.request, c.ts, c.input) for c in rows],
                         [('compaction', EPOCH+1, 66), ('turn', EPOCH+3, 116)])

    def test_large_compaction_history_keeps_only_real_usage(self):
        def snapshot(request):
            return event('compacted', 2, replacement_history=['x'*650000],
                         compaction_response_id=request,
                         latest_token_usage_record=response(2, request)['payload'] if request else None)
        (self.root/'rollout-compacted.jsonl').write_bytes(
            encode(META, CTX, snapshot(None), snapshot('compaction')))
        with patch.object(codex, '_MAX_LINE', 300000):
            row, = self.scan()
        self.assertEqual(row[3:7], (66,10,30,4))
        self.assertFalse(self.warnings)

    def test_turn_times_only_for_single_call(self):
        done = event('event_msg',4,type='task_complete',turn_id='first',
                     duration_ms=3540,time_to_first_token_ms=305)
        events = [META, CTX, response(1, 'a')]
        row, = codex._parse(events + [done], '')
        self.assertEqual((row.duration,row.first), (3540,305))
        self.assertTrue(all(c.first == 0 for c in codex._parse(events+[response(2, 'b'),done], '')))

    def test_merged_orca_homes_dedup_and_date_cache(self):
        original = self.root/'rollout-x.jsonl'
        original.write_bytes(encode(META, CTX, response(1, 'a'), response(5,'b')))
        linked = self.profile/'codex-runtime-home/home/sessions'
        linked.mkdir(parents=True)
        os.link(original, linked/original.name)
        archive = self.profile/'codex-accounts/local/home/archived_sessions'
        archive.mkdir(parents=True)
        (archive/'rollout-y.jsonl').write_bytes(encode(META, CTX, response(5,'b'), response(9,'c')))
        self.assertEqual(len(self.scan(EPOCH+4, EPOCH+6)), 1)
        with patch.object(codex, '_load', side_effect=AssertionError('cache miss')):
            rows = self.scan()
        self.assertEqual(sorted(c.ts for c in rows), [EPOCH+1,EPOCH+5,EPOCH+9])
        self.assertFalse(self.warnings)
        self.assertNotIn('example-session', repr(rows))

    def test_malformed_and_torn_last_line(self):
        path = self.root/'rollout-x.jsonl'
        prefix = encode(META, CTX, response(1, 'a')) + b'\n'
        extra = encode(response(2,'b'))
        path.write_bytes(prefix + extra[:-3])
        self.assertEqual(len(self.scan()),1)
        path.write_bytes(prefix + extra)
        self.assertEqual(len(self.scan()),2)
        self.assertFalse(self.warnings)
        self.assertEqual(codex._time('2025-01-01T00:00:00.123456789Z'), EPOCH*1000+123)

    def test_symlink_and_non_rollout_are_ignored(self):
        source = self.home/'test.jsonl'
        source.write_bytes(encode(META, CTX, response(1, 'a')))
        (self.root/'rollout-link.jsonl').symlink_to(source)
        (self.root/'unrelated.jsonl').write_bytes(source.read_bytes())
        self.assertEqual(self.scan(),[])

    def test_missing_zstd_only_affects_archives(self):
        (self.root/'rollout-a.jsonl.zst').write_bytes(b'compressed')
        (self.root/'rollout-b.jsonl').write_bytes(encode(META, CTX, response(1,'a')))
        with patch.dict(os.environ, {'ATLAS_NODE':''}):
            self.assertEqual(len(self.scan()),1)
        self.assertTrue(any('Zstandard' in w for w in self.warnings))

    def test_multiple_zstd_frames_and_damaged_archive(self):
        node = shutil.which('node')
        if not node or subprocess.run([node, '-e',
            "process.exit(require('node:zlib').zstdCompressSync ? 0 : 1)"]).returncode:
            self.skipTest('Node lacks Zstandard')
        for sec in (1,2):
            blob = encode(META, CTX, response(sec,f'request-{sec}'))
            packed = subprocess.check_output([node, '-e',
                "process.stdout.write(require('node:zlib').zstdCompressSync(require('fs').readFileSync(0)))"],
                input=b'{}\n'*100000 + blob)
            (self.root/f'rollout-{sec}.jsonl.zst').write_bytes(packed)
        bad = self.root/'rollout-bad.jsonl.zst'
        bad.write_bytes(b'invalid compressed input')
        # Force a damaged stream between two valid ones, independent of
        # filesystem traversal order and the decoder's shutdown scheduling.
        paths = [self.root/'rollout-1.jsonl.zst', bad, self.root/'rollout-2.jsonl.zst']
        with patch.dict(os.environ, {'ATLAS_NODE':node}), patch.object(codex, '_files', return_value=paths):
            self.assertEqual(sorted(c.ts for c in self.scan()),[EPOCH+1,EPOCH+2])
        self.assertEqual(len(self.warnings),1)
        self.assertNotIn('rollout-bad',self.warnings[0])
