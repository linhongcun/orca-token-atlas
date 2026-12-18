#!/usr/bin/python3
"""Read a local Magpie CSV export and return one Token Atlas schema-2 payload."""
from array import array
import base64, csv, gzip, json, io, os, re, subprocess, sys, tempfile
from datetime import datetime, timedelta, timezone
from decimal import Decimal, DecimalException, ROUND_HALF_UP
from functools import lru_cache
from operator import itemgetter
import argparse, signal, time, hmac
from pathlib import Path
from struct import pack
from threading import Event, Thread

HOME = Path.home()
APP = Path('/Applications/magpie.app/Contents/MacOS/magpie')
PROFILE = Path(os.environ.get('ORCA_USER_DATA_PATH') or HOME / 'Library/Application Support/orca')
ORCA = PROFILE / 'managed-data-accounts/devin'
ZONE = timezone(timedelta(hours=8))
UNPRICED = 0xffffffff
MICRO_USD = Decimal('0.000001')
USD_NUMBER = re.compile(r'\+?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?')
AGENTS = {'devin':'Devin','agy':'Antigravity CLI','codex':'Codex','antigravity':'Antigravity',
          'claude':'Claude Code','t3code':'T3 Code','pi':'Pi','opencode':'OpenCode','gemini':'Gemini CLI',
          'grok':'Grok','droid':'Droid','cursor':'Cursor','hermes':'Hermes Agent'}
NAMES = {'swe-2-1':'SWE-2.1','swe-2-flash':'SWE-2 Flash','swe-2':'SWE-2','compactor':'Compactor',
         'claude-opus-5-5':'Claude Opus 5.5','claude-fable-5-2':'Claude Fable 5.2','codex-auto-review':'Codex Auto Review'}

@lru_cache(maxsize=256)
def readable_model(s):
    s = s.lower().split('/')[-1]
    s = re.sub(r'^(swe-2[-.]1|claude-opus-5-5)-(high|medium|low|max|xhigh)$', r'\1', s)
    if s in NAMES:
        return NAMES[s]
    if s == 'swe-2.1':
        return 'SWE-2.1'
    if re.fullmatch('gpt-6[-.][0-9]+-[a-z]+', s):
        s = 'gpt-6.' + s[6:]
    if s.startswith(('gpt-', 'gemini-')):
        words = s.split('-')
        return (('GPT-' if words[0]=='gpt' else 'Gemini ') + words[1] + ' ' + ' '.join(w.title() for w in words[2:])).strip()
    return s or '未知模型'

def safe(s):
    # Keep potentially large CSV fields out of the short-lived label cache.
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
    # Ordinary fixed-point exports can be converted exactly without Decimal.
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

# Only these errors may appear on stderr. Never forward raw CLI output, account names or paths.
class ScanError(Exception):
    pass


class ScanArguments(argparse.ArgumentParser):
    def error(self, message):
        raise ScanError('不支持的采集参数。')


PARENT = os.getppid()
TIMEOUT = 150
# Only the fixed calendar presets are supported by the worker. Magpie --days
# uses a rolling window, so the collector trims the extra partial day below.
WINDOWS = {1: ('today',), 30: ('30d',), 365: ('--days', '365')}
MAX_RAW = 96 * 1024 * 1024
MAX_HEADER = 32 * 1024 * 1024
MAX_COMPRESSED = 64 * 1024 * 1024
TOO_LARGE = '用量记录超出单次快照容量，请切换为单一数据来源或缩短查询范围。'
FIELDS = ('time', 'agent', 'served_model', 'model', 'requested_model', 'input_tokens',
          'output_tokens', 'cache_read_tokens', 'cache_write_tokens', 'ttft_ms',
          'duration_ms', 'source', 'status', 'error', 'rejected', 'session', 'effort')


def cancelled(*args):
    raise ScanError('采集已取消。')


def csv_rows(stream):
    reader = csv.reader(stream, strict=True)
    header = next(reader, [])
    col = {field: i for i, field in enumerate(header)}
    if not set(FIELDS) <= col.keys() or len(header) != len(col):
        raise ScanError('Magpie 导出字段不完整，请检查版本。')
    fields = FIELDS + (('cost_usd',) if 'cost_usd' in col else ())
    select = itemgetter(*(col[name] for name in fields))
    has_cost = 'cost_usd' in col
    for row in reader:
        if not row:
            continue
        if len(row) != len(header):
            raise ScanError('Magpie 用量记录不完整，已取消更新。')
        yield select(row) if has_cost else select(row) + ('',)


def read_calls(env, days):
    if os.getppid() != PARENT:
        cancelled()
    cmd = [str(APP), 'usage', '--csv', *WINDOWS[days]]
    with subprocess.Popen(cmd, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                          stderr=subprocess.DEVNULL, env=env) as proc:
        done = Event()
        deadline = time.monotonic() + (2 * TIMEOUT if days == 365 else TIMEOUT)

        def monitor():
            # Orca can unload/kill the worker without letting it run any cleanup.
            while not done.wait(0.75):
                if os.getppid() != PARENT or time.monotonic() >= deadline:
                    proc.kill()
                    break

        try:
            Thread(target=monitor, daemon=True).start()
            csv.field_size_limit(4 * 1024 * 1024)
            with io.TextIOWrapper(proc.stdout, encoding='utf-8-sig', newline='') as stream:
                yield from csv_rows(stream)
            if proc.wait():
                if time.monotonic() >= deadline:
                    raise ScanError('Magpie 导出超时，请稍后重试。')
                raise ScanError('Magpie 导出未完成，请稍后重试。')
        finally:
            done.set()
            if proc.poll() is None:
                proc.kill()


def orca_databases(warn, include_default):
    # Do not enable or bypass the user's Magpie session permissions.
    if not ORCA.is_dir():
        if not include_default:
            warn('未发现 Orca 托管的 Devin 来源。')
        return []

    index = ORCA / 'accounts.json'
    if index.is_file():
        # Restrict discovery to the accounts still registered by Orca.
        accounts = json.loads(index.read_text(encoding='utf-8'))['accounts']
        names = [a['id'] for a in accounts]
        if any(not isinstance(n, str) or not n or n in ('.', '..') or '/' in n for n in names):
            raise ScanError('无法核实 Orca 账号目录。')
    else:
        names = sorted(p.parent.name for p in ORCA.glob('*/data'))
    if not names:
        if not include_default:
            warn('未发现 Orca 托管的 Devin 来源。')
        return []
    settings = HOME / '.config/magpie/settings.json'
    reads = (json.loads(settings.read_text(encoding='utf-8')).get('sessionReads') or {}
             if settings.is_file() else {})
    if not (reads.get('all') is True or (reads.get('agents') or {}).get('devin') is True):
        warn('Magpie 未授权读取 Devin 会话，未采集 Orca 托管来源。')
        return []
    default = HOME / '.local/share/devin/cli/sessions.db'
    seen, dbs = set(), []
    if include_default and default.is_file():
        s = default.stat()
        seen.add((s.st_dev, s.st_ino))
    for ident in names:
        path = ORCA / ident / 'data'
        db = path / 'devin/cli/sessions.db'
        try:
            stat = db.stat()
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
    if not dbs and not include_default:
        warn('没有可单独读取的 Orca 托管来源。')
    return dbs


FRACTION = re.compile(r'\.\d+(?=Z|[+-])')

def stamp(text):
    value = FRACTION.sub('', text) if '.' in text else text
    dt = datetime.fromisoformat(value.replace('Z', '+00:00'))
    if dt.tzinfo is None:
        raise ScanError('用量记录缺少时区。')
    return int(dt.timestamp())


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


def scan(days=30, magpie=True, orca=True):
    if days not in WINDOWS:
        raise ScanError('不支持的采集参数。')
    if not orca and not magpie:
        raise ScanError('请至少开启一个用量来源。')
    if not APP.is_file() or not os.access(APP, os.X_OK):
        raise ScanError('所有来源均需 Magpie。请将 Magpie 安装到应用程序文件夹后刷新。')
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
    spec, dims, ids, shadows = {}, [], {}, set()

    def warn(message):
        if message not in warnings:
            warnings.append(message)

    def collect(env, managed=''):
        for record in read_calls(env, days):
            (t, agent, served, model, req, inp, out, cr, cw, first, duration, route,
             status, error, rejected, sid, effort, cost) = record
            if rejected == 'true' or (managed and (agent != 'devin' or route != 'log')):
                continue
            ts = stamp(t)
            if not begin <= ts <= at:
                continue
            metrics = (int(inp or 0), int(out or 0), int(cr or 0), int(cw or 0),
                       max(0, int(first or 0)), max(0, int(duration or 0)))
            if min(metrics) < 0 or max(metrics) > 0xffffffff:
                raise ScanError('用量数值超出可记录范围。')
            name = readable_model(safe(served) or safe(model) or safe(req))
            tool = AGENTS.get(agent.lower()) or safe(agent) or '未知来源'
            local = agent == 'devin' and route == 'log'
            if local and sid and magpie and (managed or shadows):
                # Use a compact exact key only when overlapping sources exist.
                # Sanitized model names never contain a NUL separator.
                key = pack('<5I', ts, *metrics[:4]) + sid.encode() + b'\0' + name.encode()
                if managed:
                    shadows.add(key)
                elif key in shadows:
                    continue
            src = managed or ('Devin Local' if local else tool)
            if src not in source_ids:
                if len(sources) >= 2048:
                    raise ScanError(TOO_LARGE)
                source_ids[src] = len(sources)
                sources.append(src)
                agents.append(tool)
            code = '取消' if status == '499' else '失败' if error == 'true' else '正常'
            path = '本地会话' if route == 'log' else 'Magpie 网关'
            slot = (source_ids[src], name, safe(effort), code, path)
            if slot not in spec:
                if len(dims) >= 50000:
                    raise ScanError(TOO_LARGE)
                spec[slot] = len(dims)
                dims.append(slot)
            sess = ids.setdefault((src, sid), len(ids)+1) if sid else 0
            # Each keyed session also needs 24 hex digits and JSON delimiters.
            key_bytes = 27 * len(ids) if salt else 0
            if key_bytes > MAX_HEADER or (len(columns[0]) + 1) * 40 + key_bytes > MAX_RAW:
                raise ScanError(TOO_LARGE)
            for column, value in zip(columns, (ts, spec[slot], *metrics, sess, cost_micros(cost))):
                column.append(value)

    try:
        dbs = orca_databases(warn, magpie) if orca else []
    except (OSError, ValueError, KeyError, TypeError, AttributeError):
        raise ScanError('无法读取 Orca 账号清单或 Magpie 的会话读取设置。') from None
    if not magpie and not dbs:
        raise ScanError(warnings[0] if warnings else '未找到可读取的 Orca 托管来源。')
    env = dict(MAGPIE_NO_ACCOUNTS='1', PATH='/usr/bin:/bin:/usr/sbin:/sbin',
               TZ='Asia/Shanghai', LANG='en_US.UTF-8')
    for p, label in dbs:
        # Each independent export sees only one managed data directory, in a temporary home.
        # Any failed export fails the scan rather than replacing a complete report with a partial.
        with tempfile.TemporaryDirectory(prefix='atlas-') as tmp:
            cfg = Path(tmp)/'.config/magpie'
            cfg.mkdir(parents=True)
            (cfg/'settings.json').write_text('{"sessionReads":{"asked":true,"agents":{"devin":true}}}')
            collect(dict(env, HOME=tmp, TMPDIR=tmp, XDG_DATA_HOME=str(p)), label)
    count = len(sources)
    if magpie:
        collect(dict(env, HOME=str(HOME), TMPDIR=tempfile.gettempdir()))
    shadows.clear()
    if not columns[0] and days != 1:
        raise ScanError(warnings[0] if warnings else f'近 {days} 天暂无调用。请在 Magpie 检查用量记录和会话读取权限。')
    if datetime.now(ZONE).date() != now.date():
        raise ScanError('读取过程中跨过午夜，请重新刷新。')
    head = dict(schema=2, at=at, begin=begin, sources=sources, agents=agents, dims=dims,
                n=len(columns[0]), orca=count, warnings=warnings)
    if salt:
        # S remains a local dictionary index. A keyed digest lets the worker merge
        # sessions across midnight without persisting account names or raw IDs.
        key = bytes.fromhex(salt)
        # A changed account set invalidates yesterday's source labels even if
        # there were no calls on one of the accounts today. Never export paths.
        coverage = json.dumps([(str(p), label) for p, label in dbs]).encode()
        head['sourceKey'] = hmac.digest(key, b'sources:' + coverage, 'sha256')[:12].hex()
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
    parser.add_argument('--no-orca', action='store_true')
    parser.add_argument('--no-magpie', action='store_true')
    parser.add_argument('--days', choices=tuple(map(str, WINDOWS)), default='30')
    args = parser.parse_args()
    payload = scan(int(args.days), not args.no_magpie, not args.no_orca)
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
        print('读取本机用量失败，请检查 Magpie 导出及数据格式。', file=sys.stderr)
        sys.exit(1)
