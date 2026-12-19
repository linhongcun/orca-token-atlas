"""Read Codex usage events without retaining chat or tool content.

Format references: yetone/magpie's internal/sessions/{codex,codex_usage,
calls,orca_homes}.go. Metric names and the clocks of the two event families
are intentionally kept separate; thread and legacy counters can diverge.
"""
from datetime import datetime
import json
from itertools import chain
import os
from pathlib import Path
import re
import struct
import subprocess
from threading import Thread

from records import Call


class _Zstd:
    """Reuse Orca's Node for all .zst files. No extra packages or PATH lookup."""
    child = None

    def close(self):
        child, self.child = self.child, None
        if child:
            if child.poll() is None:
                child.kill()
            child.wait()
            child.stdin.close()
            child.stdout.close()

    def blocks(self, stream):
        if self.child is None:
            node = os.environ.get('ATLAS_NODE', '')
            if not os.path.isabs(node):
                raise OSError('zstd unavailable')
            self.child = subprocess.Popen(
                [node, str(Path(__file__).with_name('reader_zstd.mjs'))],
                stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                env={'ELECTRON_RUN_AS_NODE': '1'})
        child = self.child
        length = os.fstat(stream.fileno()).st_size
        if not length:
            raise OSError('empty archive')

        # Feed the decoder independently, avoiding deadlock when both pipes fill.
        def send():
            remaining = length
            try:
                child.stdin.write(struct.pack('<Q', length))
                while remaining:
                    data = stream.read(min(remaining, 256 * 1024))
                    if not data:
                        raise OSError('short read')
                    child.stdin.write(data)
                    remaining -= len(data)
                child.stdin.flush()
            except OSError:
                child.kill()

        feeder = Thread(target=send, daemon=True)
        feeder.start()
        complete = False
        try:
            while True:
                header = child.stdout.read(4)
                if len(header) != 4:
                    raise OSError('decode failed')
                size, = struct.unpack('<I', header)
                if not size:
                    complete = True
                    break
                if size > 4 * 1024 * 1024:
                    raise OSError('chunk too large')
                block = child.stdout.read(size)
                if len(block) != size:
                    raise OSError('short chunk')
                yield block
        finally:
            # A broken archive terminates the helper. poll() can still report
            # it as alive immediately after EOF, so always reap it before
            # deciding whether to reuse the pipe for the next archive.
            if not complete:
                child.kill()
            feeder.join()
            if not complete or child.poll() is not None:
                self.close()


_MAX_LINE = 8 * 1024 * 1024
_EVENTS = re.compile(br'"type"\s*:\s*"(?:token_usage_record|token_count|compacted|'
                     br'turn_context|task_started|task_complete|session_meta|thread_settings_applied)"')


_COMPACTION = re.compile(br'"type"\s*:\s*"compacted"')
_PAYLOAD = re.compile(br'"payload"\s*:\s*\{')
_COMPACTION_ID = re.compile(br'"compaction_response_id"\s*:')


def _events(blocks, warn):
    # Bound memory for lines holding images or replacement history. Large
    # compactions carry the call identity and metrics at the end of payload.
    pending, head = bytearray(), None
    for block in chain(blocks, (None,)):
        final = block is None
        if final:
            block = b'\n'
        lines = block.split(b'\n')
        for part in lines[:-1]:
            if pending:
                pending.extend(part)
                part, pending = pending, bytearray()
            if head is not None:
                prefix, head = head, None
                if not _EVENTS.search(prefix):
                    continue
                left = _PAYLOAD.search(prefix)
                right = _COMPACTION_ID.search(part)
                if not (_COMPACTION.search(prefix) and left and right):
                    warn('部分 Codex 用量事件过大，已跳过。')
                    continue
                # Drop the whole replacement_history array, retaining only
                # complete trailing fields. Null snapshots contain no call.
                part = prefix[:left.end()] + part[right.start():]
            if _EVENTS.search(part, 0, 512):
                try:
                    line = json.loads(part)
                    if isinstance(line, dict) and isinstance(line.get('payload'), dict):
                        yield line
                except (ValueError, RecursionError):
                    if not final:
                        warn('部分 Codex 用量事件格式异常，已跳过。')
        pending.extend(lines[-1])
        if len(pending) > _MAX_LINE:
            if head is None:
                head = pending[:512]
            pending = pending[-256*1024:]


def _time(raw):
    try:
        # Python 3.9 accepts precisely 3 or 6 fractional digits. Some clients
        # also emit micro/nanosecond precision without trailing zeroes.
        if not isinstance(raw, str) or len(raw) > 64:
            return 0
        if raw[19:20] == '.' and raw[23:24] not in ('Z', '+', '-'):
            raw = re.sub(r'\.(\d+)', lambda m: '.' + m[1][:3].ljust(3, '0'), raw, count=1)
        value = datetime.fromisoformat(raw.replace('Z', '+00:00'))
        return int(value.timestamp() * 1000) if value.tzinfo is not None else 0
    except (AttributeError, ValueError, OverflowError, OSError):
        return 0


def _text(value):
    return value if isinstance(value, str) and len(value) <= 512 else ''


def _usage(obj):
    if not isinstance(obj, dict):
        return None
    nums = (obj.get('input_tokens'), obj.get('output_tokens'), obj.get('cached_input_tokens', 0),
            obj.get('cache_write_input_tokens', 0))
    if all(type(v) is int and v >= 0 for v in nums):
        return nums


def _parse(lines, fallback):
    session = model = effort = turn = ''
    fork = counter_owner = ''
    explicit_models, unresolved = {}, {}
    contexts, responses, timings, turns = {}, {}, {}, {}
    rows = []
    last_ms = start_ms = 0
    counter = pending = None
    for line in lines:
        kind, p = line.get('type'), line['payload']
        if kind == 'session_meta':
            if not session:
                session = _text(p.get('session_id')) or _text(p.get('id')) or fallback
                model = _text(p.get('model'))
                parent = _text(p.get('forked_from_id'))
                # Forks can retain the parent's session_id. Only their thread
                # id identifies the child and its own subsequent counters.
                counter_owner = (_text(p.get('id')) if parent or p.get('parent_thread_id') else session)
                if parent and parent != counter_owner and p.get('parent_thread_id') in (None, '', parent):
                    fork = parent
            continue
        sub = p.get('type') if kind == 'event_msg' else ''
        if sub == 'thread_settings_applied':
            settings = p.get('thread_settings')
            if isinstance(settings, dict):
                fork = ''
                model = _text(settings.get('model')) or model
            continue
        if kind == 'turn_context' or sub == 'task_started':
            new_turn = _text(p.get('turn_id')) or turn
            if turn != new_turn:
                pending = None
            turn = new_turn
            if sub == 'task_started':
                start_ms = _time(line.get('timestamp'))
            else:
                fork = ''
                declared = _text(p.get('model'))
                if declared and _text(p.get('turn_id')):
                    explicit_models.setdefault(turn, set()).add(declared)
                model = declared or model
                effort = _text(p.get('effort'))
            contexts[turn] = model, effort
            continue
        if sub == 'task_complete':
            first, duration = p.get('time_to_first_token_ms'), p.get('duration_ms')
            timings[_text(p.get('turn_id')) or turn] = (
                first if type(first) is int and 0 < first <= 0xffffffff else 0,
                duration if type(duration) is int and 0 < duration <= 0xffffffff else 0)
            continue
        if kind not in ('compacted', 'token_usage_record') and sub != 'token_count':
            continue
        ms = _time(line.get('timestamp'))
        if not ms:
            continue
        is_count = sub == 'token_count'
        checkpoint = parent_checkpoint = ''
        if is_count:
            info = p.get('info')
            if not isinstance(info, dict):
                continue
            total = _usage(info.get('total_token_usage'))
            usage = _usage(info.get('last_token_usage'))
            if total is None or total == counter:
                continue
            if usage is not None and any(usage) and counter_owner:
                # Old forks can replay counters under a new turn ID and clock.
                # Only compare complete checkpoints with the declared parent.
                checkpoint = repr((counter_owner, total, usage))
                if fork and not model:
                    parent_checkpoint = repr((fork, total, usage))
            if usage is None:
                # On old clients a monotonic cumulative counter is the only
                # signal. A lower total indicates a new counter epoch.
                usage = total
                if counter and all(x >= y for x, y in zip(total, counter)):
                    usage = tuple(x-y for x, y in zip(total, counter))
            counter = total
            if not any(usage):
                continue
            # Copied turns in a fork can carry the same legacy checkpoint
            # under a new session ID. Preserve unrelated sessions without IDs.
            active = _text(p.get('turn_id')) or turn
            request = 'checkpoint:' + repr((active or session or fallback, ms, total))
            label, level = contexts.get(active, ('', '')) if active != turn else (model, effort)
            label = _text(p.get('model')) or _text(info.get('model')) or label
        else:
            if kind == 'compacted':
                entry = p.get('latest_token_usage_record')
                if not isinstance(entry, dict) or entry.get('response_id') != p.get('compaction_response_id'):
                    continue
                p = entry
            request = _text(p.get('response_id'))
            usage = _usage(p.get('usage'))
            if not request or not usage or not any(usage):
                continue
            active = _text(p.get('turn_id')) or turn
            label, level = contexts.get(active, (model, effort) if active == turn else ('', ''))
            label = _text(p.get('model')) or label
        inp, out, cached, written = usage
        if max(usage) > 0xffffffff:
            continue
        duration = ms - max(last_ms, start_ms)
        call = Call(ms // 1000, 'codex', label, max(0, inp-cached-written), out, cached, written,
                    duration=duration if 0 < duration < 7200000 else 0,
                    session=session or fallback, effort=level, request=request,
                    checkpoint=checkpoint, parent_checkpoint=parent_checkpoint)
        # Newer Codex emits both a response and a legacy counter. Only pair
        # complementary observations; equal usage on two responses is valid.
        if not is_count and request in responses:
            index, revision = responses[request]
            if ms > revision:
                old = rows[index]
                rows[index] = call._replace(ts=old.ts, duration=old.duration, model=call.model or old.model,
                                            checkpoint=old.checkpoint if old[3:7] == call[3:7] else '')
                if active and not rows[index].model:
                    unresolved[index] = active
                responses[request] = index, ms
            continue
        if pending and kind != 'compacted' and pending[:3] == (active, usage, not is_count):
            # Preserve the response identity and the counter evidence in
            # either event order. An identified response is not a fork copy.
            response, count = (rows[-1], call) if is_count else (call, rows[-1])
            rows[-1] = response._replace(duration=rows[-1].duration, model=response.model or count.model,
                                         checkpoint=count.checkpoint)
            if active and not rows[-1].model:
                unresolved[len(rows)-1] = active
            if not is_count:
                responses[request] = len(rows)-1, ms
                last_ms = ms
            pending = None
            continue
        pending = (active, usage, is_count) if kind != 'compacted' else None
        if not is_count:
            responses[request] = len(rows), ms
        if active and not call.model:
            unresolved[len(rows)] = active
        turns[active] = None if active in turns else len(rows)
        rows.append(call)
        last_ms = ms
    # A compaction snapshot may precede its own turn_context. Never borrow
    # the next turn's model, or resolve a turn with conflicting declarations.
    for index, active in unresolved.items():
        declared = explicit_models.get(active)
        if not rows[index].model and declared and len(declared) == 1:
            rows[index] = rows[index]._replace(model=next(iter(declared)))
    for active, (first, duration) in timings.items():
        # Per-turn time to first token is attributable only for a sole call.
        index = turns.get(active)
        if index is not None:
            old = rows[index]
            rows[index] = old._replace(first=first, duration=duration or old.duration)
    return rows


def _load(path, decoder, warn):
    with os.fdopen(os.open(path, os.O_RDONLY | os.O_NOFOLLOW), 'rb') as stream:
        blocks = decoder.blocks(stream) if path.suffix == '.zst' else iter(lambda: stream.read(256*1024), b'')
        # Parse valid final records without a newline. A torn final append
        # will be re-read and re-indexed when the source grows.
        return _parse(_events(blocks, warn), path.name.split('.jsonl')[0])


def _files(home, profile, begin):
    home, profile = home.resolve(), profile.resolve()
    roots = [home/'.codex', profile/'codex-runtime-home/home']
    roots.extend(sorted((profile/'codex-accounts').glob('*/home')))
    seen = set()
    for root in roots:
        for directory in ('sessions', 'archived_sessions'):
            base = root / directory
            # The runtime home commonly points back to ~/.codex. Also avoid
            # walking unexpected links outside these explicitly selected homes.
            if base.is_symlink() or not base.is_dir() or base.resolve() != base:
                continue
            for path in base.rglob('rollout-*.jsonl*'):
                if not path.name.endswith(('.jsonl','.jsonl.zst')) or path.is_symlink() or not path.is_file():
                    continue
                try:
                    st = path.stat()
                except FileNotFoundError:
                    continue
                key = st.st_dev, st.st_ino
                if key not in seen and max(st.st_mtime, st.st_ctime) >= begin - 86400:
                    seen.add(key)
                    yield path


def read(home, profile, begin, end, warn, cached):
    decoder = _Zstd()
    seen = set()
    originals, forks = {}, []
    try:
        for path in _files(home, profile, begin):
            if path.suffix == '.zst' and not os.environ.get('ATLAS_NODE'):
                warn('当前 Node 不支持 Zstandard，部分 Codex 归档未计入。')
                continue
            try:
                candidates = []
                for call in cached('codex', path, lambda: _load(path, decoder, warn), key='v3'):
                    if not begin <= call.ts <= end or call.request in seen:
                        continue
                    if call.parent_checkpoint and not call.model:
                        candidates.append(call)
                        continue
                    if call.checkpoint and call.model:
                        originals[call.checkpoint] = min(call.ts, originals.get(call.checkpoint, call.ts))
                    seen.add(call.request)
                    yield call
                if candidates:
                    forks.append(candidates)
            except FileNotFoundError:
                warn('部分 Codex 记录正在迁移，请稍后刷新。', incomplete=True)
            except OSError:
                warn('部分 Codex 会话无法读取，请检查权限及压缩格式。', incomplete=True)
        # The parent may sort after the child. A single coincident counter
        # is not enough evidence of replay, especially on the first request.
        for candidates in forks:
            matches = {r.parent_checkpoint for r in candidates
                       if originals.get(r.parent_checkpoint, end+1) <= r.ts}
            for call in candidates:
                if len(matches) >= 2 and originals.get(call.parent_checkpoint, end+1) <= call.ts:
                    continue
                if call.request not in seen:
                    seen.add(call.request)
                    yield call
    finally:
        decoder.close()
