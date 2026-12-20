"""Optional Claude Code history from CC Switch's daily session rollups only."""
from contextlib import closing
from datetime import datetime
import re
import sqlite3

from reader_jsonl import claude_model
from records import Call

_UNAVAILABLE = '无法读取 CC Switch 的 Claude Code 日汇总，请检查安装、版本和读取权限。'
_INVALID = '部分 CC Switch 日汇总格式异常或数值超限，已跳过。'
_MAX = 0xffffffff
_QUERY = """
    SELECT date, model, request_count, success_count, input_tokens, output_tokens,
           cache_read_tokens, cache_creation_tokens
    FROM usage_daily_rollups
    WHERE app_type='claude' AND provider_id='_session' AND date>=? AND date<?"""


def _rows(path, start, end):
    # A dormant database must stay dormant. For an active writer, include
    # committed WAL entries only when both SQLite sidecars are present.
    wal, shm, journal = (path.with_name(path.name+s) for s in ('-wal','-shm','-journal'))
    if (path.parent.is_symlink() or not path.is_file() or
            any(p.is_symlink() for p in (path,wal,shm,journal))):
        raise ValueError('path')
    live = wal.is_file() and shm.is_file()
    if (not live and wal.exists() and wal.stat().st_size) or (journal.exists() and journal.stat().st_size):
        raise ValueError('pending transaction')
    before = path.stat()
    uri = path.as_uri() + ('?mode=ro' if live else '?mode=ro&immutable=1')
    with closing(sqlite3.connect(uri, uri=True, timeout=0.2)) as db:
        db.execute('PRAGMA query_only=ON')
        db.execute('PRAGMA trusted_schema=OFF')
        db.execute('BEGIN')
        if not db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='usage_daily_rollups'").fetchone():
            raise ValueError('schema')
        yield from db.execute(_QUERY, (start, end))
    # An immutable connection does not track a concurrent writer. Discard
    # the buffered rollups if CC Switch started changing a dormant database.
    if not live:
        after = path.stat()
        if (before.st_ino != after.st_ino or before.st_mtime_ns != after.st_mtime_ns or
                before.st_size != after.st_size or (wal.exists() and wal.stat().st_size)):
            raise ValueError('changed')


def read(home, begin, midnight, zone, covered, normalize, warn):
    """Group aliases by local date. A day/model with detail is never topped up."""
    start, end = (datetime.fromtimestamp(t, zone).date().isoformat() for t in (begin, midnight))
    totals = {}
    try:
        for day, raw, *numbers in _rows(home/'.cc-switch/cc-switch.db', start, end):
            try:
                stamp = datetime.strptime(day, '%Y-%m-%d').replace(tzinfo=zone)
                if stamp.date().isoformat() != day or not isinstance(raw, str):
                    raise ValueError
                model = claude_model(raw)
                if not re.fullmatch(r'[a-zA-Z0-9][\w.:+/-]{0,74}', model):
                    raise ValueError
                model = normalize(model)
                if model == '未知模型':
                    raise ValueError
            except (TypeError, ValueError):
                warn(_INVALID)
                continue
            key = int(stamp.timestamp()), model
            if key in covered:
                continue
            if (not all(type(n) is int and 0 <= n <= _MAX for n in numbers)
                    or not numbers[0] or numbers[1] > numbers[0]):
                warn(_INVALID)
                continue
            if not any(numbers[2:]):
                continue
            # A CC Switch migration can leave multiple rows per model/day.
            # The four disjoint token counters already have matching semantics.
            group = totals.setdefault(key, [0]*6)
            for i, n in enumerate(numbers):
                group[i] += n
            if len(totals) > 50000:
                raise ValueError('size')
    except (OSError, ValueError, sqlite3.Error):
        warn(_UNAVAILABLE)
        return
    for (ts, model), values in totals.items():
        if max(values) > _MAX:
            warn(_INVALID)
            continue
        count, success, *tokens = values
        yield Call(ts, 'claude', model, *tokens), (count, success)
