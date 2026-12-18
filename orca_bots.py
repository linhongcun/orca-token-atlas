"""Join Orca's local Bot roster and dispatch metadata to native usage.

No prompts, conversation titles, messages, project paths or credentials are
selected. Native handles only meet the reader index as keyed digests.
"""
import hashlib
import json
import re
import sqlite3
from collections import defaultdict
from contextlib import closing, contextmanager
from pathlib import Path

PROVIDERS = {'antigravity': 'agy', 'agy': 'agy', 'devin': 'devin', 'codex': 'codex',
             'claude': 'claude', 'claude-code': 'claude', 'pi': 'pi'}
UNAVAILABLE = '部分 Orca Bot 关联信息无法读取，未确认的用量列入未归属。'
_ERRORS = (sqlite3.Error, OSError, ValueError, TypeError, RecursionError)


@contextmanager
def _read(path):
    # Include committed WAL frames, but never create files in a dormant profile.
    wal, shm = (Path(str(path) + suffix) for suffix in ('-wal', '-shm'))
    if path.is_symlink() or wal.is_symlink() or shm.is_symlink() or not path.is_file():
        raise ValueError('unsafe metadata path')
    live = wal.exists() and shm.exists()
    if not live and wal.exists() and wal.stat().st_size:
        raise ValueError('unstable WAL')
    uri = path.as_uri() + ('?mode=ro' if live else '?mode=ro&immutable=1')
    with closing(sqlite3.connect(uri, uri=True, timeout=0.2)) as db:
        db.execute('PRAGMA query_only = ON')
        db.execute('PRAGMA trusted_schema = OFF')
        yield db


def _registry(root):
    profile = 'local-default'
    index = root / 'orca-profile-index.json'
    if index.is_symlink():
        raise ValueError('invalid profile')
    if index.is_file():
        data = json.loads(index.read_text(encoding='utf-8'))
        profile = data.get('activeProfileId') if isinstance(data, dict) else None
        if not isinstance(profile, str) or not re.fullmatch(r'[\w-]{1,128}', profile):
            raise ValueError('invalid profile')
    path = root / 'profiles' / profile / 'profile-state.db'
    if path.parent.is_symlink() or path.parent.parent.is_symlink():
        raise ValueError('invalid profile directory')
    if not path.exists():
        return []
    with _read(path) as db:
        return db.execute("""
            SELECT json_extract(b.value,'$.id'), json_extract(b.value,'$.name'),
                   json_extract(b.value,'$.folderWorkspaceId'), json_extract(b.value,'$.chatSessionId')
            FROM profile_state_documents p, json_each(p.payload) b
            WHERE p.domain='bots' AND b.type='object'
              AND coalesce(json_extract(b.value,'$.hostId'),'local')='local'
            LIMIT 2049""").fetchall()


def _sessions(root, selected):
    # Reading just these fields keeps lastTurn and its text out of Python.
    aliases = [name for name, agent in PROVIDERS.items() if agent in selected]
    with _read(root / 'agent-session-domain.db') as db:
        return db.execute("""
            SELECT session_id,
                   CASE WHEN json_extract(record_json,'$.location.workspaceId') LIKE 'folder:%'
                        THEN json_extract(record_json,'$.location.workspaceId') END,
                   json_extract(record_json,'$.provider'), json_extract(record_json,'$.createdAt'),
                   CASE WHEN json_extract(record_json,'$.provider') IN (SELECT value FROM json_each(?))
                        THEN json_extract(record_json,'$.providerHandleChain') END
            FROM agent_session_records WHERE json_valid(record_json)
              AND json_extract(record_json,'$.location.executionHostId') = 'local'
              AND json_extract(record_json,'$.location.wslDistro') IS NULL""", (json.dumps(aliases),)).fetchall()


def _dispatches(root, direct, known, warn):
    # A dispatch can outlive its originating chat. Prefer explicit dispatch
    # evidence over guesses from the assignee's project or shared account.
    work = defaultdict(set)
    if (root / 'bot-work.sqlite').exists():
        try:
            with _read(root / 'bot-work.sqlite') as db:
                for task, bot in db.execute("SELECT dispatch_id,bot_id FROM bot_work WHERE host='local'"):
                    if task and bot:
                        work[task].add(known.get(bot))
        except _ERRORS:
            work.clear()
            warn(UNAVAILABLE)
    workers = defaultdict(set)
    if (root / 'orchestration.db').exists():
        try:
            with _read(root / 'orchestration.db') as db:
                for task, worker, creator in db.execute("""
                    SELECT id,assignee_orca_session_id,creator_orca_session_id
                    FROM dispatch_contexts WHERE assignee_orca_session_id IS NOT NULL"""):
                    workers[worker].update(work.get(task, ()))
                    workers[worker].update(direct.get(creator, ()))
        except _ERRORS:
            workers.clear()
            warn(UNAVAILABLE)
    return workers


def _native_ids(chain, agent):
    for link in chain:
        h = link.get('handle') if isinstance(link, dict) else None
        if not isinstance(h, dict):
            continue
        provider = h.get('agent') or h.get('provider')
        if not isinstance(provider, str) or PROVIDERS.get(provider) != agent:
            continue
        value = h.get('nativeId') or h.get('threadId') or h.get('sessionId')
        if not isinstance(value, str) or not value or len(value) > 4096:
            continue
        if agent == 'pi' and value.endswith('.jsonl'):
            # Pi uses a timestamp_UUID.jsonl handle. Never open that path.
            match = re.fullmatch(r'.+_([0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12})', Path(value).stem)
            if not match:
                continue
            value = match[1]
        if value and '/' not in value:
            yield value


def load(root, selected, digest, midnight, warn):
    """Return display metadata, unique associations, and a history fingerprint."""
    try:
        roster = _registry(root)
        if not roster:
            return [], {}, ''
        if len(roster) > 2048:
            raise ValueError('roster too large')
        known, labels = {}, []
        folders, direct = defaultdict(set), defaultdict(set)
        for bot, name, folder, chat in roster:
            if not isinstance(bot, str) or not bot or bot in known:
                raise ValueError('invalid Bot id')
            key = known[bot] = 'bot-' + digest('bot:' + bot)[:16]
            label = ' '.join(name.split())[:128] if isinstance(name, str) else ''
            label = ''.join(ch for ch in label if ch.isprintable()).strip()
            labels.append((key, label or '未命名 Bot'))
            if isinstance(folder, str) and folder:
                folders['folder:' + folder.removeprefix('folder:')].add(key)
            if isinstance(chat, str) and chat:
                direct[chat].add(key)
        records = _sessions(root, selected)
        for sid, workspace, *_ in records:
            if workspace in folders:
                direct[sid].update(folders[workspace])
        workers = _dispatches(root, direct, known, warn)
        links, historical = defaultdict(set), set()
        for sid, _, provider, created, encoded in records:
            agent = PROVIDERS.get(provider)
            if agent not in selected or not encoded:
                continue
            owners = direct.get(sid, set()) | workers.get(sid, set())
            if not isinstance(encoded, str) or not encoded.startswith('['):
                continue
            chain = json.loads(encoded)
            for value in _native_ids(chain, agent):
                pair = (agent, digest(value))
                # Same provider thread shared by multiple owners is ambiguous.
                links[pair].update(owners or {None})
                if not isinstance(created, (int, float)) or created < midnight * 1000:
                    historical.add(pair)
        unique = {pair: next(iter(ids)) for pair, ids in links.items()
                  if len(ids) == 1 and None not in ids}
        # Only a change to the roster or a historic session invalidates past
        # days. Starting a new chat today keeps the incremental refresh cheap.
        state = [sorted(labels), sorted((pair, unique[pair]) for pair in historical if pair in unique)]
        version = hashlib.sha256(json.dumps(state).encode()).hexdigest()
        return labels, unique, version
    except _ERRORS:
        warn(UNAVAILABLE)
        return [], {}, ''
