"""Antigravity CLI usage from model steps and optional local timing metadata.

Format references: yetone/magpie (MIT), internal/sessions/{calls_agy,
antigravity_app,orca_homes}.go. Only the transcript supplies token counts.
"""
import json
import re
import sqlite3
from contextlib import closing
from datetime import datetime
from pathlib import Path

from records import Call


_MAX_LINE = 16 * 1024 * 1024
_MODEL = re.compile(r'[A-Za-z0-9][A-Za-z0-9_.:+/-]{0,74}')
_VARIANT = re.compile(r'((?:gemini|claude|gpt|swe)-.+)-(minimal|low|medium|high|xhigh|max)')
_FRACTION = re.compile(r'\.\d+(?=[+-])')
_DAMAGED = (IndexError, TypeError, ValueError, OverflowError)


def _varint(data, pos):
    n = 0
    for shift in range(0, 70, 7):
        b = data[pos]
        pos += 1
        n |= (b & 127) << shift
        if b < 128:
            return n, pos
    raise ValueError('varint')


def _fields(data, wanted):
    """Read selected protobuf scalars/slices without copying other fields."""
    if not isinstance(data, memoryview):
        data = memoryview(data)
    pos = 0
    while pos < len(data):
        tag, pos = _varint(data, pos)
        key, wire = tag >> 3, tag & 7
        if not key:
            raise ValueError('tag')
        if wire == 0:
            value, pos = _varint(data, pos)
            if key in wanted:
                yield key, value
        elif wire in (1, 2, 5):
            if wire == 2:
                size, pos = _varint(data, pos)
            else:
                size = 8 if wire == 1 else 4
            if size > len(data) - pos:
                raise ValueError('length')
            if wire == 2 and key in wanted:
                yield key, data[pos:pos + size]
            pos += size
        else:
            raise ValueError('wire')


def _model(raw):
    if not isinstance(raw, str) or not _MODEL.fullmatch(raw):
        return ''
    # A Gemini deployment can append a single routing letter to a model ID.
    return re.sub(r'-[a-z]$', '', raw) if raw.startswith('gemini-') else raw


def _generator(data, fallback):
    message = dict(_fields(data, {1})).get(1, b'')
    names, previous = {}, None
    for key, value in _fields(message, {19, 20, 21, 22}):
        if isinstance(value, int):
            continue
        if key == 20:
            if fallback:
                pair = dict(_fields(value, {1, 2}))
                number = pair.get(2)
                if pair.get(1) == b'last_step_index' and isinstance(number, memoryview) and len(number) <= 12:
                    digits = bytes(number).strip()
                    if digits.isdigit():
                        previous = int(digits)
        elif len(value) <= 128:
            names[key] = _model(bytes(value).decode('ascii', 'replace').strip())
    name = names.get(19) or names.get(21) or names.get(22)
    return name, previous + 1 if previous is not None else None


def _timestamp(data):
    if data is None:
        return None
    timestamp = dict(_fields(data, {1, 2}))
    seconds, nanos = timestamp.get(1, 0), timestamp.get(2, 0)
    if 0 < seconds <= 0xffffffff and nanos < 1_000_000_000:
        return seconds * 1_000_000_000 + nanos


def _step(data):
    # 20.3 points to gen_metadata.idx. Protobuf omits an index of zero.
    step = dict(_fields(data, {1, 6, 7, 20}))
    gen = dict(_fields(step[20], {3})).get(3, 0) if 20 in step else None
    start, first, end = (_timestamp(step.get(k)) for k in (1, 6, 7))
    if start is None or end is None or not start <= end <= start + 0xffffffff * 1_000_000:
        return gen, 0, 0
    ttft = max(1, (first - start) // 1_000_000) if first is not None and start <= first <= end else 0
    return gen, ttft, max(1, (end - start) // 1_000_000)


def _rows(db, calls):
    # Use the primary key to avoid reading tool and user step metadata. Bound
    # each query below the SQLite parameter limit on older macOS releases.
    ids = list(calls)
    for offset in range(0, len(ids), 500):
        batch = ids[offset:offset+500]
        params = ','.join('?' for _ in batch)
        yield from db.execute('SELECT idx, metadata FROM steps WHERE idx IN (' + params +
                              ') AND length(metadata) BETWEEN 1 AND 16777216', batch)


def _details(db, calls):
    # Resolve by step, never by the nearest time or the conversation default.
    refs, timings, models = {}, {}, {}
    try:
        for idx, data in _rows(db, calls):
            try:
                gen, first, duration = _step(data)
            except _DAMAGED:
                continue
            if isinstance(gen, int):
                refs[idx] = gen
            if duration:
                timings[idx] = (first, duration)
    except sqlite3.OperationalError as exc:
        # Some databases contain generators but not the corresponding steps.
        if 'no such table' not in str(exc):
            raise
    generators = {}
    fallback = len(refs) < len(calls)
    rows = db.execute('SELECT idx, data FROM gen_metadata WHERE length(data) BETWEEN 1 AND 16777216')
    for idx, data in rows:
        try:
            model, step = _generator(data, fallback)
        except _DAMAGED:
            continue
        if model:
            generators[idx] = model
            if step in calls:
                models[step] = model
    for step, gen in refs.items():
        if gen in generators:
            models[step] = generators[gen]
    return models, timings


def _metadata(path, wal, calls, warn):
    if not path.is_file():
        return {}, {}
    shm = Path(str(path) + '-shm')
    if any(p.is_symlink() for p in (path.parent, path, wal, shm)):
        return {}, {}
    try:
        # Open live WALs read-only. Avoid creating SQLite sidecars for an
        # inactive database when it has no shared memory / log pair.
        uri = path.as_uri() + '?mode=ro'
        if not (wal.is_file() and shm.is_file()):
            if wal.is_file() and wal.stat().st_size:
                raise sqlite3.DatabaseError('incomplete WAL')
            uri += '&immutable=1'
        with closing(sqlite3.connect(uri, uri=True, timeout=0)) as db:
            db.execute('PRAGMA query_only=ON')
            db.execute('PRAGMA trusted_schema=OFF')
            db.execute('BEGIN')
            return _details(db, calls)
    except (sqlite3.Error, OSError):
        warn('部分 Antigravity CLI 会话暂时无法读取模型和耗时，已保留日志中的用量。')
        return {}, {}


def _entry(line):
    step = json.loads(line)
    if not isinstance(step, dict) or step.get('source') != 'MODEL':
        return None
    idx = step.get('step_index')
    metrics = (step.get('input_tokens'), step.get('output_tokens'), step.get('cache_read_tokens', 0))
    if not all(type(x) is int and 0 <= x <= 0xffffffff for x in (idx, *metrics)) or not any(metrics):
        return None
    time = step.get('created_at')
    if not isinstance(time, str) or len(time) > 64:
        return None
    dt = datetime.fromisoformat(_FRACTION.sub('', time.replace('Z', '+00:00')))
    if dt.tzinfo is None:
        return None
    return idx, int(dt.timestamp()), metrics, _model(step.get('model'))


def _load(path, sid, db, wal, warn):
    calls = {}
    with path.open('rb', buffering=256 * 1024) as stream:
        while True:
            line = stream.readline(_MAX_LINE + 1)
            if not line:
                break
            if len(line) > _MAX_LINE:
                while line and not line.endswith(b'\n'):
                    line = stream.readline(_MAX_LINE + 1)
                warn('已跳过过大的 Antigravity CLI 日志行。')
                continue
            if b'"output_tokens"' not in line:
                continue
            try:
                row = _entry(line)
            except (ValueError, RecursionError, OverflowError, OSError):
                if line.endswith(b'\n'):
                    warn('已跳过无法解析的 Antigravity CLI 日志行。')
                continue
            if row:
                # A partial step can be emitted a second time when it finishes.
                calls[row[0]] = row[1:]
    if not calls:
        return
    models, timings = _metadata(db, wal, calls, warn)
    for idx, (ts, metrics, requested) in calls.items():
        first, duration = timings.get(idx, (0, 0))
        variant = _VARIANT.fullmatch(requested)
        model = models.get(idx) or (variant[1] if variant else requested)
        effort = variant[2] if variant and variant[1] == model else ''
        yield Call(ts, 'agy', model, *metrics, first=first, duration=duration,
                   session=sid, request=f'agy:{sid}:{idx}', effort=effort)


def _folders(home, profile):
    yield home / '.gemini/antigravity-cli'
    yield home / '.gemini/antigravity-acp'
    for legacy in ('antigravity-agy-chat', 'antigravity-chat'):
        yield profile / legacy / 'antigravity-acp'
    for slot in (profile / 'agy-sessions').glob('*'):
        if re.fullmatch('[0-9a-f]{32}', slot.name):
            yield slot
    for state in ('userdata', 'dev'):
        yield from (home / '.t3' / state / 'providers/antigravity').glob('*/antigravity-acp')


def read(home, profile, begin, end, warn, cached):
    # Orca can move a conversation between its chat slot and a canonical
    # folder. Prefer the newer file for a repeated step, keeping older history.
    files, copies = [], {}
    for folder in _folders(home.resolve(), profile.resolve()):
        if folder.is_symlink() or (folder / 'brain').is_symlink():
            continue
        for path in folder.glob('brain/*/.system_generated/logs/transcript_full.jsonl'):
            try:
                if not path.is_file() or path.resolve() != path:
                    continue
                sid = path.parents[2].name
                if not re.fullmatch(r'[A-Za-z0-9_-]{1,128}', sid):
                    continue
                files.append((path.stat().st_mtime_ns, path, sid, folder / 'conversations' / (sid + '.db')))
                copies[sid] = copies.get(sid, 0) + 1
            except (OSError, RuntimeError):
                warn('部分 Antigravity CLI 会话不可访问。', incomplete=True)
    seen = set()
    for _, path, sid, db in sorted(files, reverse=True):
        wal = Path(str(db) + '-wal')
        try:
            for call in cached('agy', path, lambda: _load(path, sid, db, wal, warn), extra=(db, wal)):
                if not begin <= call.ts <= end:
                    continue
                if copies[sid] > 1:
                    if call.request in seen:
                        continue
                    seen.add(call.request)
                yield call
        except OSError:
            warn('部分 Antigravity CLI 日志读取失败。', incomplete=True)
