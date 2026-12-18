// Schema 2: T, D, input, output, read, write, first, duration, S, cost.
// D indexes a per-snapshot dimension table. S=0 is anonymous; other sessions
// have a 96-bit HMAC of [source, session] supplied by the local collector.
import { validDimensions } from './editor/bridge.js'

const day = 86400
const uint = n => Number.isInteger(n) && n >= 0 && n <= 0xffffffff
const strings = a => Array.isArray(a) && a.every(v => typeof v === 'string')
function requireValid(ok) {
  if (!ok) throw new Error('快照无法安全合并，需重新采集历史用量。')
}

function indexSlice({header:h, columns:c}, start, sources, sessionOwners) {
  requireValid(h.schema === 2 && uint(h.n) && uint(h.at) && uint(h.begin) &&
    strings(h.sources) && strings(h.agents) && h.sources.length === h.agents.length &&
    new Set(h.sources).size === h.sources.length && uint(h.orca) && h.orca <= h.sources.length &&
    strings(h.warnings) && validDimensions(h) && Array.isArray(c) && c.length === 10)
  for (const col of c) requireValid(col instanceof Uint32Array && col.length === h.n)
  const keys = h.sessionKeys === undefined ? [''] : h.sessionKeys
  requireValid(strings(keys) && keys[0] === '' && new Set(keys).size === keys.length)
  for (let i = 1; i < keys.length; i++) requireValid(/^[0-9a-f]{24}$/.test(keys[i]))
  const sourceMap = []
  for (const [i, name] of h.sources.entries()) {
    const agent = h.agents[i], managed = i < h.orca
    requireValid(name && agent)
    if (!sources.has(name)) sources.set(name, {name, agent, managed, used:false})
    const source = sources.get(name)
    requireValid(source.agent === agent && source.managed === managed)
    sourceMap.push(source)
  }
  for (const d of h.dims) requireValid(d[1])
  // Drop dimensions and session IDs used solely by superseded rows.
  const usedDims = new Uint8Array(h.dims.length), usedKeys = new Uint8Array(keys.length)
  const owner = new Array(keys.length)
  let skip = 0, previous = h.at
  for (let i = 0; i < h.n; i++) {
    const t = c[0][i], dim = c[1][i], sid = c[8][i]
    requireValid(t <= previous && t >= h.begin && dim < h.dims.length && sid < keys.length)
    previous = t
    const src = sourceMap[h.dims[dim][0]]
    if (sid && owner[sid] !== src) {
      const key = keys[sid]
      requireValid(!sessionOwners.has(key) || sessionOwners.get(key) === src)
      sessionOwners.set(key,src)
      owner[sid] = src
    }
    if (t >= start) { skip++; continue }
    src.used = true
    usedDims[dim] = 1
    usedKeys[sid] = 1
  }
  return {h,c,keys,skip,sourceMap,usedDims,usedKeys}
}

// Replace the entire Beijing day, not a prefix of "newer" timestamps:
// requests may share timestamps and existing prices or model labels may change.
export function mergeToday(full, today, patch) {
  const a = full.header, b = today.header, start = b.begin
  requireValid([29,364].includes((start-a.begin)/day) && (start+28800)%day === 0 &&
    a.at >= start && a.at <= b.at && b.at < start+day)
  const sources = new Map(), sessionOwners = new Map()
  const old = indexSlice(full,start,sources,sessionOwners)
  const fresh = indexSlice(today,start+day,sources,sessionOwners)
  const n = a.n - old.skip + b.n
  requireValid(uint(n) && (!old.skip || b.n))
  const active = [...sources.values()].filter(s => s.used)
    .sort((x,y) => Number(y.managed) - Number(x.managed))
  active.forEach((s,i) => { s.id=i })
  const header = {
    schema:2, begin:a.begin, at:b.at, n, orca:active.filter(s => s.managed).length,
    sources:active.map(s => s.name), agents:active.map(s => s.agent),
    warnings:[...new Set([...a.warnings,...b.warnings])], dims:[], sessionKeys:['']
  }
  if (b.native) header.native = b.native
  if (b.sourceKey) header.sourceKey = b.sourceKey
  const columns = Array.from({length:10}, () => new Uint32Array(n))
  const dimIds = new Map(), sessionIds = new Map()
  function copy({h,c,keys,skip,sourceMap,usedDims,usedKeys}, offset) {
    const dims = new Uint32Array(h.dims.length), sessions = new Uint32Array(keys.length)
    for (let i=0; i<h.dims.length; i++) if (usedDims[i]) {
      const [source,...labels] = h.dims[i]
      const row = [sourceMap[source].id,...labels], key = JSON.stringify(row)
      if (!dimIds.has(key)) dimIds.set(key,header.dims.push(row)-1)
      dims[i] = dimIds.get(key)
    }
    for (let i=1; i<keys.length; i++) if (usedKeys[i]) {
      const key = keys[i]
      if (!sessionIds.has(key)) sessionIds.set(key,header.sessionKeys.push(key)-1)
      sessions[i] = sessionIds.get(key)
    }
    for (const j of [0,2,3,4,5,6,7,9]) columns[j].set(c[j].subarray(skip),offset)
    for (let i=skip, j=offset; i<h.n; i++,j++) {
      columns[1][j] = dims[c[1][i]]
      columns[8][j] = sessions[c[8][i]]
    }
    // A client holding the previous revision can reuse all historical rows.
    // Send numeric remaps only. Never put the session HMACs into the patch.
    if (patch && h === a) {
      patch.skip = skip
      patch.dims = Array.from(dims)
      patch.sessions = Array.from(sessions)
    }
  }
  copy(old,b.n)
  copy(fresh,0)
  if (a.bots || b.bots) {
    // Keep the fresh directory, including idle Bots. If an archived Bot has
    // disappeared, retain its label only while historical rows reference it.
    const bots = new Map(b.bots ?? a.bots)
    const historical = new Map(a.bots)
    for (const d of header.dims) {
      if (d[5] && !bots.has(d[5])) bots.set(d[5],historical.get(d[5]))
    }
    header.bots = [...bots]
  }
  requireValid(validDimensions(header))
  return {header,columns}
}
