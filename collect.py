#!/usr/bin/python3
"""Read explicitly selected local tools into one Token Atlas schema-2 payload."""
from array import array
import argparse, base64, gzip, hmac, io, json, os, re, signal, sys, time
from datetime import datetime, timedelta, timezone
from decimal import Decimal, DecimalException, ROUND_HALF_UP
from functools import lru_cache
from pathlib import Path
from threading import Thread

# Python -I deliberately omits the script directory. Only import readers
# from this trusted installation, never from a project or working directory.
sys.path.insert(0, str(Path(__file__).resolve().parent))
from native_cache import index
import orca_bots

AGENTS = {'devin': 'Devin', 'codex': 'Codex', 'agy': 'Antigravity CLI', 'claude': 'Claude Code', 'pi': 'Pi',
          'cursor': 'Cursor'}
READERS = (*AGENTS, 'ccswitch')
HOME = Path.home()
PROFILE = Path(os.environ.get('ORCA_USER_DATA_PATH') or HOME / 'Library/Application Support/orca')
ZONE = timezone(timedelta(hours=8))
UNPRICED = 0xffffffff
MICRO_USD = Decimal('0.000001')
USD_NUMBER = re.compile(r'\+?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?')
NAMES = {'swe-2-1':'SWE-2.1','swe-2-flash':'SWE-2 Flash','swe-2':'SWE-2','compactor':'Compactor',
         'claude-opus-5-5':'Claude Opus 5.5','claude-fable-5-2':'Claude Fable 5.2','codex-auto-review':'Codex Auto Review'}

@lru_cache(maxsize=256)
def readable_model(s):
    s = s.lower().split('/')[-1]
    s = re.sub(r'^(swe-2[-.]1|claude-opus-5-5)-(high|medium|low|max|xhigh)$', r'\1', s)
    if s in NAMES:
        return NAMES[s]
    composer = re.fullmatch(r'composer-(\d+(?:\.\d+)?)(-fast)?', s)
    if composer:
        return 'Composer ' + composer[1] + (' Fast' if composer[2] else '')
    if s == 'swe-2.1':
        return 'SWE-2.1'
    if re.fullmatch('gpt-6[-.][0-9]+-[a-z]+', s):
        s = 'gpt-6.' + s[6:]
    claude = re.fullmatch(r'claude-(opus|sonnet|fable|haiku)-(\d)(?:[.-](\d))?(?:-\d{8})?',s)
    if claude:
        return 'Claude ' + claude[1].title() + ' ' + claude[2] + ('.'+claude[3] if claude[3] else '')
    if s.startswith(('gpt-', 'gemini-')):
        words = s.split('-')
        return (('GPT-' if words[0]=='gpt' else 'Gemini ') + words[1] + ' ' + ' '.join(w.title() for w in words[2:])).strip()
    return s or '未知模型'

def safe(s):
    # Keep potentially large fields out of the short-lived label cache.
    if not s or len(s) > 75:
        return ''
    return safe_label(s)

@lru_cache(maxsize=256)
def safe_label(s):
    if re.search(r'(^[/~]|://|(?:^|/)users/|sk-|[a-z0-9]{32,})', s, re.I):
        return ''
    return s if re.fullmatch(r'[a-zA-Z0-9\u3400-\u9fff._+/: -]{1,75}',s) else ''

def cost_micros(raw):
    # 先按十进制舍入，再转为微美元。0 是有效价格，最大无符号整数专用于未计价。
    value = (raw or '').strip()
    if not value or not USD_NUMBER.fullmatch(value):
        return UNPRICED
    # Ordinary fixed-point prices can be converted exactly without Decimal.
    # Keep the Decimal path for exponents, leading signs and unusual formats.
    whole, point, part = value.partition('.')
    if point and 1 <= len(whole) <= 4 and whole.isdigit() and part.isdigit():
        micros = int(whole) * 1_000_000 + int(part[:6].ljust(6, '0'))
        if part[6:7] >= '5':
            micros += 1
        return micros if micros < UNPRICED else UNPRICED
    try:
        usd = Decimal(value).quantize(MICRO_USD, rounding=ROUND_HALF_UP)
        micros = int(usd * 1_000_000)
    except (DecimalException, ValueError, OverflowError):
        return UNPRICED
    return micros if 0 <= micros < UNPRICED else UNPRICED

# Only these errors may appear on stderr. Never forward account names, raw records or paths.
class ScanError(Exception):
    pass


class ScanArguments(argparse.ArgumentParser):
    def error(self, message):
        raise ScanError('不支持的采集参数。')


PARENT = os.getppid()
WINDOWS = (1, 30, 365)
MAX_RAW = 96 * 1024 * 1024
MAX_HEADER = 32 * 1024 * 1024
MAX_COMPRESSED = 64 * 1024 * 1024
TOO_LARGE = '用量记录超出单次快照容量，请减少所选工具或缩短查询范围。'


def cancelled(*args):
    raise ScanError('采集已取消。')


def orca_databases(warn):
    # Invoked only after explicit consent to read Devin sessions.
    root = PROFILE / 'managed-data-accounts/devin'
    if not root.is_dir():
        return []
    index = root / 'accounts.json'
    if index.is_file():
        # Restrict discovery to the accounts still registered by Orca.
        accounts = json.loads(index.read_text(encoding='utf-8'))['accounts']
        names = [a['id'] for a in accounts]
        if any(not isinstance(n, str) or not n or n in ('.', '..') or '/' in n for n in names):
            raise ScanError('无法核实 Orca 账号目录。')
    else:
        names = sorted(p.parent.name for p in root.glob('*/data'))
    seen, dbs = set(), []
    for ident in names:
        path = root / ident / 'data'
        db = path / 'devin/cli/sessions.db'
        if path.is_symlink() or root.resolve() not in path.resolve().parents:
            warn('已跳过不在托管目录内的 Devin 来源。')
            continue
        try:
            target = db.parent if (db.parent/'sessions').is_dir() else db
            stat = target.stat()
        except FileNotFoundError:
            warn('部分 Orca 账号尚无 Devin 会话库。')
            continue
        key = stat.st_dev, stat.st_ino
        if key in seen:
            continue
        seen.add(key)
        suffix = ident[-6:]
        label = 'Orca · ' + (suffix if re.fullmatch('[a-fA-F0-9]{6}', suffix) else str(len(dbs)+1))
        if any(existing == label for _, existing in dbs):
            label += f' ({len(dbs)+1})'
        dbs.append((path, label))
    return dbs


def encode(head, columns):
    header = json.dumps(head, ensure_ascii=False, separators=(',', ':')).encode()
    prefix = header + b'\n' + bytes(-(len(header) + 1) % 4)
    if len(header) > MAX_HEADER or len(prefix) + head['n'] * 40 > MAX_RAW:
        raise ScanError(TOO_LARGE)

    # Sort once by timestamp, retaining arrival order for equal seconds.
    # Gzip one column at a time to avoid another full copy of a year of rows.
    times = columns[0]
    order = None
    if any(times[i] > times[i - 1] for i in range(1, len(times))):
        order = array('I', sorted(range(len(times)), key=times.__getitem__, reverse=True))
    buf = io.BytesIO()
    with gzip.GzipFile(fileobj=buf, mode='wb', compresslevel=5, mtime=0) as stream:
        stream.write(prefix)
        for values in columns:
            if order is not None:
                values = array('I', map(values.__getitem__, order))
            if sys.byteorder != 'little':
                values.byteswap()
            stream.write(memoryview(values).cast('B'))
    if buf.tell() > MAX_COMPRESSED:
        raise ScanError(TOO_LARGE)
    return base64.b64encode(buf.getbuffer())


def native_calls(selected, dbs, begin, at, cached):
    import reader_jsonl
    for agent in AGENTS:
        if agent not in selected:
            continue
        try:
            args = (HOME, PROFILE, begin, at, cached.warn, cached)
            if agent == 'devin':
                import reader_devin
                yield from reader_devin.read(*args, dbs, True)
            elif agent == 'cursor':
                import reader_cursor
                yield from reader_cursor.read(HOME.resolve(), cached)
            elif agent == 'agy':
                import reader_agy
                yield from reader_agy.read(*args)
            elif agent == 'codex':
                import reader_codex
                yield from reader_codex.read(*args)
            else:
                yield from reader_jsonl.read(agent, *args)
        except ScanError:
            raise
        except Exception:
            raise ScanError(AGENTS[agent]+' 读取失败，请检查会话权限或稍后重试。') from None


def scan(days=30, *, native=None, force=False):
    if days not in WINDOWS:
        raise ScanError('不支持的采集参数。')
    if not native or any(agent not in READERS for agent in native):
        raise ScanError('请选择要读取的本地来源。')
    salt = os.environ.get('ATLAS_SESSION_SALT')
    if salt is not None and not re.fullmatch('[a-fA-F0-9]{64}', salt):
        raise ScanError('匿名会话密钥无效。')
    now = datetime.now(ZONE)
    begin = int((now.replace(hour=0, minute=0, second=0, microsecond=0)
                 - timedelta(days=days-1)).timestamp())
    at = int(now.timestamp())
    sources, agents, warnings, source_ids = [], [], [], {}
    # Fixed-width columns take 40 bytes per request instead of retaining a
    # tuple and up to ten boxed Python integers for every request.
    columns = [array('I') for _ in range(10)]
    spec, dims, ids = {}, [], {}

    def warn(message):
        if message not in warnings:
            warnings.append(message)

    supplement = 'ccswitch' in native and days > 1
    covered = set()

    def add(row, bot, daily=None):
        tool = AGENTS[row.agent]
        src = row.source or tool
        metrics = row[3:9]
        if min(metrics) < 0 or max(metrics) > 0xffffffff:
            raise ScanError('用量数值超出可记录范围。')
        if src not in source_ids:
            if len(sources) >= 2048:
                raise ScanError(TOO_LARGE)
            source_ids[src] = len(sources)
            sources.append(src)
            agents.append(tool)
        if daily:
            # The timestamp is a calendar key. No individual event, session,
            # Bot, speed, or per-request price can be inferred from this row.
            slot = (source_ids[src], row.model, '', '日汇总', 'CC Switch', '', *daily)
        else:
            model = readable_model(safe(row.model))
            if row.agent == 'cursor' and model in ('premium', 'auto'):
                model = 'Cursor ' + model.title()
            if supplement and row.agent == 'claude' and any(metrics[:4]):
                covered.add((row.ts - (row.ts + 28800) % 86400, model))
            slot = (source_ids[src], model, safe(row.effort), row.status, '本地会话')
            if bot:
                slot += (bot,)
        if slot not in spec:
            if len(dims) >= 50000:
                raise ScanError(TOO_LARGE)
            spec[slot] = len(dims)
            dims.append(slot)
        sess = ids.setdefault((src, row.session), len(ids)+1) if row.session else 0
        # Each keyed session also needs 24 hex digits and JSON delimiters.
        key_bytes = 27 * len(ids) if salt else 0
        if key_bytes > MAX_HEADER or (len(columns[0]) + 1) * 40 + key_bytes > MAX_RAW:
            raise ScanError(TOO_LARGE)
        for column, value in zip(columns, (row.ts, spec[slot], *metrics, sess, cost_micros(row.cost))):
            column.append(value)

    try:
        dbs = orca_databases(warn) if 'devin' in native else []
    except (OSError, ValueError, KeyError, TypeError, AttributeError):
        raise ScanError('无法读取 Orca 账号清单。') from None
    scan_state = {}
    managed = {label for _,label in dbs}
    with index(os.environ.get('ATLAS_INDEX_DIR'), begin, at, warn, force) as cached:
        midnight = at - (at + 28800) % 86400
        bot_links, bot_version = {}, ''
        if any(agent in AGENTS and agent != 'cursor' for agent in native):
            bots, bot_links, bot_version = orca_bots.load(PROFILE, native, cached.session_digest, midnight, warn)
            if bots:
                scan_state['bots'] = bots
        for r in native_calls(native, dbs, begin, at, cached):
            if begin <= r.ts <= at:
                add(r, bot_links.get((r.agent, r.session)))
        if supplement:
            import reader_ccswitch
            for row, daily in reader_ccswitch.read(HOME.resolve(), begin, midnight, ZONE, covered,
                                                   lambda raw: readable_model(safe(raw)), warn):
                add(row, None, daily)
        if cached.incomplete:
            scan_state['incomplete'] = True
    # Managed sources must form the prefix expected by mergeToday.
    order = sorted(range(len(sources)), key=lambda i: sources[i] not in managed)
    remap = {old:new for new,old in enumerate(order)}
    sources, agents = [sources[i] for i in order], [agents[i] for i in order]
    dims = [(remap[i],*rest) for i,*rest in dims]
    count = len(managed.intersection(sources))
    if not columns[0] and days != 1:
        raise ScanError(warnings[0] if warnings else f'近 {days} 天暂无调用。请核对已选来源或查询近一年。')
    if datetime.now(ZONE).date() != now.date():
        raise ScanError('读取过程中跨过午夜，请重新刷新。')
    head = dict(schema=2, at=at, begin=begin, sources=sources, agents=agents, dims=dims,
                n=len(columns[0]), orca=count, warnings=warnings, native=list(native), **scan_state)
    if salt:
        # S remains a local dictionary index. A keyed digest lets the worker merge
        # sessions across midnight without persisting account names or raw IDs.
        key = bytes.fromhex(salt)
        # Changes to account or Bot ownership invalidate historical labels.
        # Use a keyed comparison across scans without exporting paths.
        coverage = json.dumps([(str(p), label) for p, label in dbs]).encode()
        head['sourceKey'] = hmac.digest(key, b'sources:' + coverage + bot_version.encode(), 'sha256')[:12].hex()
        head['sessionKeys'] = [''] + [
            hmac.digest(key, json.dumps(pair, ensure_ascii=False, separators=(',', ':')).encode(),
                        'sha256')[:12].hex() for pair in ids
        ]
    ids.clear()
    return encode(head, columns)


def main():
    signal.signal(signal.SIGTERM, cancelled)
    signal.signal(signal.SIGHUP, cancelled)
    # Explicit choices only. Invalid input is never echoed back to Orca.
    parser = ScanArguments(add_help=False, allow_abbrev=False)
    parser.add_argument('--days', choices=tuple(map(str, WINDOWS)), default='30')
    parser.add_argument('--native', choices=READERS, nargs='+')
    parser.add_argument('--force', action='store_true')
    args = parser.parse_args()
    if not args.native:
        raise ScanError('请选择要读取的本地来源。')

    def watch_parent():
        while True:
            time.sleep(1)
            if os.getppid() != PARENT:
                os.kill(os.getpid(), signal.SIGTERM)
                return

    Thread(target=watch_parent, daemon=True).start()
    payload = scan(int(args.days), native=args.native, force=args.force)
    sys.stdout.buffer.write(payload)
    sys.stdout.buffer.flush()


if __name__ == '__main__':
    try:
        main()
    except ScanError as exc:
        print(str(exc), file=sys.stderr)
        sys.exit(1)
    except KeyboardInterrupt:
        sys.exit(130)
    except Exception:
        print('读取本机用量失败，请检查会话权限及数据格式。', file=sys.stderr)
        sys.exit(1)
