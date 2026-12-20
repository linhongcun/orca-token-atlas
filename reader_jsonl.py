"""Claude Code and Pi local JSONL metadata. Never retain text or tool payloads."""
from datetime import datetime
import json
import os
import re
from records import Call

_MAX_LINE = 32 * 1024 * 1024


def timestamp(value):
    if not isinstance(value, str):
        return 0
    value = re.sub(r'\.(\d{1,9})(?=Z|[+-])', '', value)
    try:
        t = datetime.fromisoformat(value.replace('Z','+00:00'))
        return int(t.timestamp()) if t.tzinfo else 0
    except (ValueError, OverflowError, OSError):
        return 0


def events(path, warn):
    with os.fdopen(os.open(path, os.O_RDONLY | os.O_NOFOLLOW), 'rb') as f:
        while line := f.readline(_MAX_LINE):
            # An input image or tool result can occupy a very large single
            # line. Drain the rest of that line before looking for usage.
            if len(line) == _MAX_LINE and not line.endswith(b'\n'):
                while line and not line.endswith(b'\n'):
                    line = f.readline(_MAX_LINE)
                warn('部分会话行过大，已跳过。')
                continue
            if not (b'"usage"' in line or b'"session"' in line or b'"model_change"' in line):
                continue
            try:
                row = json.loads(line)
            except (ValueError, RecursionError):
                if line.endswith(b'\n'):
                    warn('部分会话行格式异常，已跳过。')
                continue
            if isinstance(row, dict):
                yield row


def metrics(data, keys):
    if not isinstance(data, dict):
        return None
    values = tuple(data.get(k) or 0 for k in keys)
    return values if all(type(x) is int and 0 <= x <= 0xffffffff for x in values) else None


def ms(value):
    return round(value) if isinstance(value,(float,int)) and 0 < value <= 0xffffffff else 0


def pi(path, warn):
    session, since, model = path.stem, 0, ''
    for row in events(path, warn):
        kind = row.get('type')
        at = timestamp(row.get('timestamp'))
        if kind == 'session':
            session = row.get('id') or session
            if row.get('parentSession'):
                since = at
            continue
        if kind == 'model_change':
            model = row.get('modelId') or row.get('model') or ''
            continue
        if kind == 'message':
            m = row.get('message')
            if not isinstance(m,dict) or m.get('role') != 'assistant':
                continue
        elif kind in ('usage', 'model_usage', 'compaction', 'branch_summary'):
            m = row
        else:
            continue
        model = m.get('model') or model
        u = m.get('usage')
        counts = metrics(u, ('input','output','cacheRead','cacheWrite'))
        if not counts or not any(counts) or not at or at < since:
            continue
        reason = m.get('stopReason')
        state = '失败' if reason == 'error' else '取消' if reason == 'aborted' else '正常'
        # Some extensions emit all-zero costs as a placeholder for unknown prices.
        total = (u.get('cost') or {}).get('total') if isinstance(u.get('cost'),dict) else None
        price = str(total) if isinstance(total,(float,int)) and total > 0 else ''
        key = str(row['id']) + ':' + row['timestamp'] if row.get('id') else ''
        yield Call(at, 'pi', model, *counts, ms(m.get('ttftMs')),
                   ms(m.get('durationMs') or m.get('duration')), str(session),
                   m.get('thinkingLevel') or '', state, price, request=key)


def claude_model(value):
    # Claude Code's context-window marker is not part of the model ID.
    return re.sub(r'\[1m\]$', '', value, flags=re.I) if isinstance(value, str) else ''


def claude(path, warn):
    # A streaming response is often repeated in several content blocks.
    # A request can also be replayed in a forked transcript.
    replies, by_message = {}, {}
    for row in events(path, warn):
        if row.get('type') != 'assistant':
            continue
        m = row.get('message')
        if not isinstance(m,dict):
            continue
        at = timestamp(row.get('timestamp'))
        counts = metrics(m.get('usage'), ('input_tokens','output_tokens',
                        'cache_read_input_tokens','cache_creation_input_tokens'))
        failed = row.get('isApiErrorMessage') is True
        if not at or not counts or (not failed and (not any(counts) or m.get('model') == '<synthetic>')):
            continue
        mid = str(m.get('id') or '')
        request = str(row.get('requestId') or '')
        model = claude_model(m.get('model'))
        # Preserve the failed attempt without attributing a local error
        # placeholder to a provider model.
        if (failed and model == '<synthetic>' and not request and not any(counts)
                and row.get('error') == 'authentication_failed'):
            model = '认证失败 未调用模型'
        if mid and request:
            by_message.setdefault(mid,set()).add(request)
        key = mid or str(row.get('uuid') or request or len(replies))
        k = (key,request)
        replies[k] = Call(at, 'claude', model, *counts,
                          session=str(row.get('sessionId') or path.stem),
                          effort=row.get('perTurnEffort') or '', status='失败' if failed else '正常',
                          request=key+'|'+request)
    for (key, rid), call in replies.items():
        if not rid and key in by_message:
            continue
        yield call


def read(agent, home, profile, begin, end, warn, cached):
    home, profile = home.resolve(), profile.resolve()
    if agent == 'claude':
        roots = [home/'.claude/projects', *profile.glob('claude-profiles/*/home/projects')]
        loader = claude
    else:
        roots = [home/'.pi/agent/sessions']
        loader = pi
    seen, visited = set(), set()
    for root in roots:
        if not root.is_dir() or root.resolve() != root:
            continue
        for path in sorted(root.rglob('*.jsonl')):
            if path.is_symlink() or not path.is_file():
                continue
            stat = path.stat()
            identity = (stat.st_dev,stat.st_ino)
            if identity in visited:
                continue
            visited.add(identity)
            for call in cached(agent, path, lambda: loader(path,warn), key='v3' if agent == 'claude' else ''):
                if call.request:
                    if call.request in seen:
                        continue
                    seen.add(call.request)
                yield call
