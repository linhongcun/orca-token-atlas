"""Read Devin CLI response metrics from SQLite and the optional file store.

Format references: yetone/magpie internal/sessions/calls_devin.go and
internal/provider/devin.go (MIT). No Devin login or gateway is needed.
"""
import json
import re
import sqlite3
from contextlib import closing
from datetime import datetime
from pathlib import Path

from records import Call


_VARIANT = re.compile(r'(.+)[-_](none|low|medium|high|xhigh|minimal|min|max)([-_](?:fast|priority))?', re.I)
_FRACTION = re.compile(r'\.\d+(?=Z|[+-])')
_FIELDS = ('request_id', 'created_at', 'generation_model')
_METRICS = ('input_tokens', 'output_tokens', 'cache_read_tokens', 'cache_creation_tokens',
            'ttft_ms', 'total_time_ms')
_PATHS = ', '.join("'$.metadata." + field + "'" for field in
                   (*_FIELDS, *('metrics.' + key for key in _METRICS)))
# Limit SQLite's output to the nine fields used by the reader. In particular,
# never pass message bodies or working directories through the plugin cache.
_ROWS = f"""SELECT json_extract(chat_message, {_PATHS})
            FROM message_nodes
            WHERE session_id = ? AND row_id <= ? AND json_valid(chat_message)
              AND json_extract(chat_message, '$.role') = 'assistant'
              AND json_type(chat_message, '$.metadata.metrics') = 'object'
            ORDER BY row_id"""


def _call(sid, request, created, model, inp, out, read, write, first, duration):
    if not isinstance(request, str) or not request or not isinstance(created, str):
        return None
    try:
        # Python 3.9 fromisoformat only accepts certain subsecond precisions.
        stamp = datetime.fromisoformat(_FRACTION.sub('', created).replace('Z', '+00:00'))
        if stamp.tzinfo is None:
            return None
        ts = int(stamp.timestamp())
    except (ValueError, OverflowError, OSError):
        return None
    counts = (inp, out, read or 0, write or 0)
    if not all(type(n) is int and 0 <= n <= 0xffffffff for n in counts) or not any(counts):
        return None
    times = (v if type(v) is int and 0 < v <= 0xffffffff else 0 for v in (first, duration))
    model = model if isinstance(model, str) else ''
    effort = ''
    match = _VARIANT.fullmatch(model)
    if match:
        model = match[1] + (match[3] or '')
        effort = match[2].lower()
        if effort == 'min':
            effort = 'minimal'
    return Call(ts, 'devin', model, *counts, *times, session=sid, effort=effort, request=request)


def _messages(db, sid, last):
    # Two nodes can be written for one response. Avoid caching both copies.
    seen = set()
    for (data,) in db.execute(_ROWS, (sid, last)):
        call = _call(sid, *json.loads(data))
        if call and call.request not in seen:
            seen.add(call.request)
            yield call


def _database(path, cached):
    wal, shm = (Path(str(path) + suffix) for suffix in ('-wal', '-shm'))
    if wal.is_symlink() or shm.is_symlink():
        raise sqlite3.DatabaseError('Devin 会话库辅助文件异常。')
    # For a live WAL use an ordinary read-only connection so committed frames
    # are visible. Never let SQLite create its own sidecars in a dormant store.
    live = wal.exists() and shm.exists()
    if not live and wal.exists() and wal.stat().st_size:
        raise sqlite3.DatabaseError('Devin 会话库正在切换，请稍后刷新。')
    before = path.stat()
    uri = path.as_uri() + ('?mode=ro' if live else '?mode=ro&immutable=1')
    with closing(sqlite3.connect(uri, uri=True, timeout=0)) as db:
        db.execute('PRAGMA query_only = ON')
        db.execute('PRAGMA trusted_schema = OFF')
        # Use the session index rather than touching all chat messages on
        # every update. Release the cursor between sessions and bound reads by
        # the observed row id so a concurrent append is indexed on the next poll.
        sessions = db.execute("""
            SELECT s.id, COUNT(*), MAX(m.row_id), s.last_activity_at
            FROM sessions s JOIN message_nodes m ON s.id = m.session_id
            GROUP BY s.id""").fetchall()
        for sid, count, last, activity in sessions:
            if isinstance(sid, str) and sid:
                yield from cached('devin', path, lambda s=sid, n=last: _messages(db, s, n),
                                  key=sid, version=(count, last, activity))
    if not live:
        after = path.stat()
        if ((after.st_ino, after.st_mtime_ns, after.st_size) !=
                (before.st_ino, before.st_mtime_ns, before.st_size) or
                (wal.exists() and wal.stat().st_size)):
            raise sqlite3.DatabaseError('Devin 会话库正在更新，请稍后刷新。')


def _log(path, warn):
    sid = path.parent.name
    limit = 32 * 1024 * 1024
    with path.open('rb') as stream:
        while line := stream.readline(limit):
            if len(line) == limit and not line.endswith(b'\n'):
                while line and not line.endswith(b'\n'):
                    line = stream.readline(limit)
                warn('已跳过过大的 Devin 会话记录。')
                continue
            if b'"request_id"' not in line:
                continue
            try:
                entry = json.loads(line)
                if entry.get('kind') != 'node':
                    continue
                msg = entry['node']['message']
                if msg.get('role') != 'assistant':
                    continue
                data = msg.get('metadata') or {}
                metrics = data.get('metrics') or {}
                call = _call(sid, *(data.get(k) for k in _FIELDS),
                             *(metrics.get(k) for k in _METRICS))
            except (ValueError, TypeError, AttributeError, KeyError, RecursionError):
                if line.endswith(b'\n'):
                    warn('已跳过无法解析的 Devin 会话记录。')
                continue
            if call:
                yield call


def _store(root, warn, cached):
    cli = root / 'devin/cli'
    if not cli.is_dir() or not cli.resolve().is_relative_to(root.resolve()):
        return
    db = cli / 'sessions.db'
    if db.is_file() and not db.is_symlink():
        yield from _database(db, cached)
    logs = cli / 'sessions'
    if logs.is_dir() and not logs.is_symlink():
        for path in sorted(logs.glob('*/log.jsonl')):
            if not path.parent.is_symlink() and not path.is_symlink() and path.is_file():
                yield from cached('devin', path, lambda p=path: _log(p, warn))


def read(home, profile, begin, end, warn, cached, dbs, include_default):
    # The same request may occur in a migrated JSONL store, a copied database
    # or a conversation fork. Keep the managed account's attribution first.
    stores = list(dbs)
    if include_default:
        stores.append((home / '.local/share', 'Devin Local'))
    seen = set()
    for root, label in stores:
        for call in _store(root, warn, cached):
            if begin <= call.ts <= end and call.request not in seen:
                seen.add(call.request)
                yield call._replace(source=label)
