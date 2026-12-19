"""Per-file metadata index, private to an installation. No raw IDs or paths."""
import hashlib
import json
import os
import re
import sqlite3
import zlib

from contextlib import contextmanager
from pathlib import Path
from records import Call

# Bump when changing the interpretation of previously read files.
FORMAT = 2


def _stat(path):
    try:
        s = path.stat()
        return s.st_dev, s.st_ino, s.st_size, s.st_mtime_ns, s.st_ctime_ns
    except FileNotFoundError:
        return ()


@contextmanager
def index(root, begin, end, warn, force=False):
    # Create in a private folder. A cache miss or a broken index can always
    # fall back to parsing; failed reads never write a partial entry.
    db = None
    runtime_salt = os.environ.get('ATLAS_SESSION_SALT','')
    salt = bytes.fromhex(runtime_salt) if re.fullmatch(r'[0-9a-fA-F]{64}',runtime_salt) else os.urandom(32)
    if root:
        try:
            path = Path(root) / 'readers-v2.sqlite'
            path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
            fd = os.open(path, os.O_CREAT | os.O_RDWR | os.O_NOFOLLOW, 0o600)
            os.close(fd)
            db = sqlite3.connect(path, timeout=0.3)
            db.execute('CREATE TABLE IF NOT EXISTS config (id INTEGER PRIMARY KEY, salt BLOB)')
            db.execute('INSERT OR IGNORE INTO config VALUES(1, ?)', (os.urandom(32),))
            db.execute('CREATE TABLE IF NOT EXISTS files (id BLOB PRIMARY KEY, signature BLOB, first INTEGER, last INTEGER, data BLOB)')
            salt = db.execute('SELECT salt FROM config WHERE id=1').fetchone()[0]
            db.commit()
        except (OSError, sqlite3.Error):
            if db:
                db.close()
            db = None
            warn('本地索引暂不可用，本次直接读取会话。')

    def digest(value):
        return hashlib.blake2b(value.encode(), key=salt, digest_size=16).hexdigest() if value else ''

    def clean(r):
        # Readers pass only metadata. Model and effort are restricted here too
        # so a malformed upstream record cannot smuggle text into the index.
        def label(v):
            return v if isinstance(v, str) and re.fullmatch(r'[\w.+:/ -]{1,75}', v) and not re.search(r'(^[/~]|://|/users/|sk-|[a-z0-9]{32,})',v,re.I) else ''
        return r._replace(session=digest(r.session), request=digest(r.request),
                          checkpoint=digest(r.checkpoint), parent_checkpoint=digest(r.parent_checkpoint),
                          model=label(r.model), effort=label(r.effort),
                          cost=str(r.cost) if re.fullmatch(r'[+0-9.eE-]{1,32}',str(r.cost)) else '')

    problems = 0
    def report(message, *, incomplete=False):
        nonlocal problems
        problems += 1
        if incomplete:
            cached.incomplete = True
        warn(message)

    def cached(agent, path, loader, extra=(), key='', version=None):
        # For session-granularity SQLite entries the reader supplies a version
        # from its consistent read transaction. A WAL append in another session
        # should not invalidate every entry in the database.
        def signature():
            info = (_stat(path)[:2],version) if version is not None else tuple(_stat(p) for p in (path,*extra))
            return digest(repr(info))
        tag = digest(repr((FORMAT,agent, str(path), key)))
        sig = signature()
        if db and not force:
            try:
                record = db.execute('SELECT first,last,CASE WHEN first<=? AND last>=? THEN data END FROM files WHERE id=? AND signature=?',
                                    (end,begin,tag,sig)).fetchone()
                if record:
                    if record[2] is None:
                        return
                    rows = json.loads(zlib.decompress(record[2]))
                    parsed = [Call(*r) for r in rows if begin <= r[0] <= end]
                    yield from parsed
                    return
            except (ValueError, IndexError, TypeError, zlib.error, sqlite3.Error):
                pass
        prior = problems
        rows = [clean(row) for row in loader()]
        # A temporarily unavailable model database may have the very same
        # signature once its lock is released. Retry on the next refresh.
        if db and prior == problems and sig == signature():
            try:
                times = [r.ts for r in rows]
                payload = zlib.compress(json.dumps(rows, separators=(',',':')).encode(), 2)
                with db:
                    db.execute('INSERT OR REPLACE INTO files VALUES(?,?,?,?,?)',
                               (tag,sig,min(times, default=0),max(times, default=0),payload))
            except sqlite3.Error:
                warn('部分会话未能写入本地索引。')
        yield from (r for r in rows if begin <= r.ts <= end)

    cached.session_digest = digest
    cached.warn = report
    cached.incomplete = False
    try:
        yield cached
    finally:
        if db:
            db.close()
