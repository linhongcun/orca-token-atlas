"""Opt-in Cursor IDE user requests. Local messages do not establish usage."""
import json
import re
import sqlite3
from contextlib import closing
from datetime import datetime

from records import Call

UNAVAILABLE = '无法读取 Cursor 的本地请求，请检查数据库和读取权限。'
# Most of the database is large assistant or tool bubbles. Use headers only
# to exclude known replies. Branches and older conversations may have user
# messages missing from the header list, but still present in the key index.
_REPLIES = """
    SELECT substr(c.key,14), json_extract(h.value,'$.bubbleId')
    FROM cursorDiskKV c,
         json_each(CASE WHEN json_valid(c.value) THEN c.value END,
                   '$.fullConversationHeadersOnly') h
    WHERE c.key GLOB 'composerData:*' AND h.type='object'
      AND json_extract(h.value,'$.type')=2"""
# Never bring message text, project names or the account table into Python.
_METADATA = """
    SELECT CASE WHEN json_valid(value) THEN
        json_extract(value,'$.type','$.createdAt','$.requestId','$.modelInfo.modelName')
        END
    FROM cursorDiskKV WHERE rowid=?"""


def _requests(db):
    replies = {'bubbleId:' + sid + ':' + bid for sid, bid in db.execute(_REPLIES)
               if isinstance(sid, str) and isinstance(bid, str)}
    # The key index covers rowid. Visit candidate values in physical order.
    keys = db.execute("SELECT rowid,key FROM cursorDiskKV WHERE key GLOB 'bubbleId:*'")
    candidates = sorted((rowid, key.split(':', 2)[1]) for rowid, key in keys
                        if isinstance(key, str) and key not in replies and key.count(':') == 2)
    del replies
    seen = set()
    for rowid, sid in candidates:
        if not sid or len(sid) > 256:
            continue
        data, = db.execute(_METADATA, (rowid,)).fetchone()
        if not data:
            continue
        try:
            kind, created, request, model = json.loads(data)
            if (type(kind) is not int or kind != 1 or not isinstance(created, str) or
                    not isinstance(request, str) or not request.strip() or
                    len(request) > 256 or request in seen):
                continue
            # macOS Python 3.9 does not accept every fractional second length.
            iso = re.sub(r'\.\d+(?=Z|[+-])', '', created).replace('Z', '+00:00')
            stamp = datetime.fromisoformat(iso)
            if stamp.tzinfo is None:
                continue
            ts = int(stamp.timestamp())
        except (ValueError, OverflowError, OSError, RecursionError):
            continue
        seen.add(request)
        if not isinstance(model, str) or not re.fullmatch(r'[\w.+:/-]{1,75}', model):
            model = ''
        # Discard request IDs after de-duplication. The existing native index
        # turns the session into a keyed digest before either cache is written.
        yield Call(ts, 'cursor', model, 0, 0, session=sid, status='仅请求')


def _scan(path, wal, live):
    before = path.stat()
    uri = path.as_uri() + ('?mode=ro' if live else '?mode=ro&immutable=1')
    with closing(sqlite3.connect(uri, uri=True, timeout=0.2)) as db:
        db.execute('PRAGMA query_only=ON')
        db.execute('PRAGMA trusted_schema=OFF')
        db.execute('BEGIN')
        if not db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='cursorDiskKV'").fetchone():
            raise ValueError('schema')
        yield from _requests(db)
    if not live:
        after = path.stat()
        if (before.st_ino != after.st_ino or before.st_mtime_ns != after.st_mtime_ns or
                before.st_size != after.st_size or (wal.exists() and wal.stat().st_size)):
            raise ValueError('changed')


def read(home, cached):
    path = home/'Library/Application Support/Cursor/User/globalStorage/state.vscdb'
    wal, shm, journal = (path.with_name(path.name+s) for s in ('-wal','-shm','-journal'))
    try:
        if (not path.is_file() or path.resolve() != path or
                any(p.is_symlink() for p in (wal, shm, journal))):
            raise ValueError('path')
        live = wal.is_file() and shm.is_file()
        if (not live and wal.exists() and wal.stat().st_size) or (journal.exists() and journal.stat().st_size):
            raise ValueError('pending transaction')
        # A committed write in either the DB or its WAL invalidates the cache.
        # Cache all dates together so 30-day scans can later expand to a year.
        yield from cached('cursor', path, lambda: _scan(path, wal, live), extra=(wal,))
    except (sqlite3.Error, OSError, ValueError, RuntimeError):
        cached.warn(UNAVAILABLE)
