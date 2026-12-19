import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { frontPage, adminPage } from './pages'

type Bindings = { DB: D1Database; R2: R2Bucket }

const app = new Hono<{ Bindings: Bindings }>()
app.use('/api/*', cors())

// ---------- pages ----------
app.get('/', (c) => c.html(frontPage))
app.get('/admin', (c) => c.html(adminPage))
app.get('/favicon.ico', (c) => c.redirect('/static/logo.png'))

const CHUNK = 20000
const MAX_TOTAL = 100000
const MAX_DRAW_PER_SESSION = 500

// ---------- helpers ----------
async function getSetting(db: D1Database, key: string): Promise<string> {
  const r = await db.prepare('SELECT value FROM settings WHERE key=?').bind(key).first<{ value: string }>()
  return r?.value ?? ''
}
async function setSetting(db: D1Database, key: string, value: string) {
  await db.prepare('INSERT INTO settings (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').bind(key, value).run()
}

// buffered crypto random int in [0, n)
function makeRand() {
  let buf = new Uint32Array(4096)
  let pos = buf.length
  return (n: number): number => {
    if (n <= 1) return 0
    const limit = Math.floor(0x100000000 / n) * n
    while (true) {
      if (pos >= buf.length) { crypto.getRandomValues(buf); pos = 0 }
      const v = buf[pos++]
      if (v < limit) return v % n
    }
  }
}

function shuffle(arr: Uint16Array) {
  const rand = makeRand()
  for (let i = arr.length - 1; i > 0; i--) {
    const j = rand(i + 1)
    const t = arr[i]; arr[i] = arr[j]; arr[j] = t
  }
}

async function loadChunkMap(db: D1Database, oripaId: number, chunkNos: number[]): Promise<Map<number, number[]>> {
  const map = new Map<number, number[]>()
  for (const no of chunkNos) {
    const r = await db.prepare('SELECT data FROM ticket_chunks WHERE oripa_id=? AND chunk_no=?').bind(oripaId, no).first<{ data: string }>()
    if (r) map.set(no, JSON.parse(r.data))
  }
  return map
}

function prizeIdxOf(map: Map<number, number[]>, number: number): number {
  const chunkNo = Math.floor((number - 1) / CHUNK)
  const idx = (number - 1) % CHUNK
  const arr = map.get(chunkNo)
  return arr ? arr[idx] : -1
}

// query drawn numbers among a list (chunked IN to respect param limits)
async function findDrawn(db: D1Database, oripaId: number, numbers: number[]): Promise<Set<number>> {
  const drawn = new Set<number>()
  for (let i = 0; i < numbers.length; i += 80) {
    const part = numbers.slice(i, i + 80)
    const ph = part.map(() => '?').join(',')
    const rs = await db.prepare(`SELECT number FROM drawn_numbers WHERE oripa_id=? AND number IN (${ph})`).bind(oripaId, ...part).all<{ number: number }>()
    for (const row of rs.results) drawn.add(row.number)
  }
  return drawn
}

// 演出ランク正規化: 0=白(ハズレ演出) / 2〜6=あたり演出。kind はランクから導出
const normRank = (r: any) => { const n = Number(r) || 0; return n <= 1 ? 0 : Math.min(6, n) }
const kindOf = (rank: number) => (rank >= 2 ? 'win' : 'lose')
const normPoints = (p: any) => Math.max(0, Math.floor(Number(p) || 0))
const normBool = (v: any, def = 1) => (v === undefined || v === null ? def : (v ? 1 : 0))
// ラストワン賞の入力正規化
const normLastOne = (b: any) => ({
  enabled: normBool(b?.last_one_enabled, 0),
  name: String(b?.last_one_name ?? '').trim().slice(0, 100) || null,
  image: b?.last_one_image ? String(b.last_one_image) : null,
  points: normPoints(b?.last_one_points),
  exchangeable: normBool(b?.last_one_exchangeable, 1)
})
// ---------- キリ番賞 ----------
// ルール: type='at'   → counts の各口数(累計消化口数)に達したら排出
//         type='every' → from〜until(両端含む・未指定は1〜最後)の範囲で every の倍数口数ごとに排出
const KIRI_MAX_RULES = 30
const KIRI_MAX_COUNTS = 200
const normKiriRules = (raw: any, total: number): { rules: any[]; error?: string } => {
  let arr: any[] = []
  if (Array.isArray(raw)) arr = raw
  else if (typeof raw === 'string' && raw.trim()) { try { arr = JSON.parse(raw) } catch { return { rules: [], error: 'キリ番賞の設定が不正です' } } }
  if (!Array.isArray(arr)) return { rules: [], error: 'キリ番賞の設定が不正です' }
  if (arr.length > KIRI_MAX_RULES) return { rules: [], error: `キリ番賞のルールは最大${KIRI_MAX_RULES}件までです` }
  const rules: any[] = []
  const ids = new Set<string>()
  for (const [i, r] of arr.entries()) {
    const no = i + 1
    let id = String(r?.id ?? '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24)
    if (!id || ids.has(id)) id = 'r' + crypto.randomUUID().replace(/-/g, '').slice(0, 10)
    ids.add(id)
    const name = String(r?.name ?? '').trim().slice(0, 100)
    if (!name) return { rules: [], error: `キリ番賞 ルール${no}: 景品名を入力してください` }
    const base = { id, name, image: r?.image ? String(r.image) : null, points: normPoints(r?.points), exchangeable: normBool(r?.exchangeable, 1) }
    if (r?.type === 'every') {
      const every = Math.floor(Number(r?.every) || 0)
      const from = r?.from === '' || r?.from == null ? null : Math.floor(Number(r.from) || 0)
      const until = r?.until === '' || r?.until == null ? null : Math.floor(Number(r.until) || 0)
      if (every < 1) return { rules: [], error: `キリ番賞 ルール${no}: 「○口ごと」の口数を1以上で入力してください` }
      if (from !== null && from < 1) return { rules: [], error: `キリ番賞 ルール${no}: 開始口数は1以上で入力してください` }
      if (until !== null && until < 1) return { rules: [], error: `キリ番賞 ルール${no}: 終了口数は1以上で入力してください` }
      if (from !== null && until !== null && until < from) return { rules: [], error: `キリ番賞 ルール${no}: 終了口数は開始口数以上にしてください` }
      const anchor = r?.anchor === 'from' && from !== null ? 'from' : 'zero'
      if (kiriHits({ type: 'every', every, from, until, anchor }, 1, total).length === 0) return { rules: [], error: `キリ番賞 ルール${no}: 総口数(${total})の範囲内に対象となる口数がありません` }
      rules.push({ ...base, type: 'every', every, from, until, anchor })
    } else {
      const src = Array.isArray(r?.counts) ? r.counts : String(r?.counts ?? '').split(/[,、\s]+/)
      const counts = [...new Set(src.map((x: any) => Math.floor(Number(x))).filter((x: number) => Number.isFinite(x) && x >= 1))].sort((a: any, b: any) => a - b) as number[]
      if (counts.length === 0) return { rules: [], error: `キリ番賞 ルール${no}: 排出する口数を入力してください(例: 100, 500)` }
      if (counts.length > KIRI_MAX_COUNTS) return { rules: [], error: `キリ番賞 ルール${no}: 指定口数は最大${KIRI_MAX_COUNTS}個までです` }
      const over = counts.filter(x => x > total)
      if (over.length) return { rules: [], error: `キリ番賞 ルール${no}: ${over.slice(0, 5).join(',')}口 は総口数(${total})を超えています` }
      rules.push({ ...base, type: 'at', counts })
    }
  }
  return { rules }
}
// 区間 [lo, hi] に含まれるルールの対象口数
function kiriHits(rule: any, lo: number, hi: number): number[] {
  const out: number[] = []
  if (hi < lo) return out
  if (rule.type === 'every') {
    const n = Number(rule.every) || 0
    if (n < 1) return out
    const b = Math.min(hi, rule.until ?? hi)
    if (rule.anchor === 'from' && rule.from) {
      // 開始口数から数える: from+n, from+2n, …
      const a = Math.max(lo, rule.from + n)
      for (let c = rule.from + Math.ceil((a - rule.from) / n) * n; c <= b; c += n) out.push(c)
    } else {
      // 0から数える(nの倍数): 開始口数以上の n, 2n, 3n …
      const a = Math.max(lo, rule.from ?? 1)
      for (let c = Math.ceil(a / n) * n; c <= b; c += n) out.push(c)
    }
  } else {
    for (const c of rule.counts || []) if (c >= lo && c <= hi) out.push(c)
  }
  return out
}
// ---------- 演出の種類(オリパごと) ----------
// 'video' = 動画演出(従来) / 'dq' = ドパドパクエスト。ドパクエは50pt未満の景品を表示できないため、景品構成に50pt未満があれば選べない
const DQ_MIN_POINTS = 50
const normFxMode = (v: any) => (v === 'dq' ? 'dq' : 'video')
async function dqBlockers(db: D1Database, oripaId: number): Promise<number> {
  const r = await db.prepare('SELECT COUNT(*) AS n FROM oripa_prizes WHERE oripa_id=? AND points<?').bind(oripaId, DQ_MIN_POINTS).first<any>()
  return Number(r?.n ?? 0)
}
const dqErr = (n: number) => `ドパドパクエストは${DQ_MIN_POINTS}pt未満の景品を表示できません(${DQ_MIN_POINTS}pt未満の景品が${n}種類あります)。動画演出を選ぶか、景品のポイントを見直してください`
const parseJson = (s: any, def: any) => { if (!s) return def; try { return JSON.parse(s) } catch { return def } }
// タグ: 配列 or カンマ/空白区切り文字列 → 正規化したカンマ区切り(重複除去・最大20個・各30文字)
const normTags = (t: any): string => {
  const arr = Array.isArray(t) ? t : String(t ?? '').split(/[,、\s]+/)
  const out: string[] = []
  for (const raw of arr) { const v = String(raw).trim().replace(/^#/, '').slice(0, 30); if (v && !out.includes(v)) out.push(v); if (out.length >= 20) break }
  return out.join(',')
}

async function adminAuth(c: any): Promise<boolean> {
  const pass = c.req.header('x-admin-pass') || ''
  return pass !== '' && pass === (await getSetting(c.env.DB, 'admin_password'))
}

// ---------- auth ----------
app.post('/api/auth/verify', async (c) => {
  const { password, scope } = await c.req.json()
  const key = scope === 'admin' ? 'admin_password' : 'draw_password'
  const ok = String(password ?? '') === (await getSetting(c.env.DB, key))
  return c.json({ ok })
})

app.post('/api/admin/password', async (c) => {
  if (!(await adminAuth(c))) return c.json({ error: 'unauthorized' }, 401)
  const { newAdmin, newDraw } = await c.req.json()
  if (newAdmin) await setSetting(c.env.DB, 'admin_password', String(newAdmin))
  if (newDraw) await setSetting(c.env.DB, 'draw_password', String(newDraw))
  return c.json({ ok: true })
})

// ---------- 当選チケット印刷システム連携 ----------
// APIキーはD1の settings(サーバー側)にのみ保持。ブラウザへは「設定済みか否か」しか返さない
const TICKET_DEFAULT_BASE = 'https://b89b0aaf-7065-4a42-a042-31b1eae60006.vip.gensparksite.com'
const TICKET_DEFAULT_PRINTER = 'store1-reg1'
async function ticketConfig(db: D1Database, env: any) {
  const base = (await getSetting(db, 'ticket_api_base')) || TICKET_DEFAULT_BASE
  const key = (env?.TICKET_API_KEY as string) || (await getSetting(db, 'ticket_api_key'))
  const printer = (await getSetting(db, 'ticket_printer_id')) || TICKET_DEFAULT_PRINTER
  const enabled = (await getSetting(db, 'ticket_enabled')) !== '0'
  return { base: base.replace(/\/+$/, ''), key, printer, enabled }
}
app.get('/api/admin/ticket-config', async (c) => {
  if (!(await adminAuth(c))) return c.json({ error: 'unauthorized' }, 401)
  const cfg = await ticketConfig(c.env.DB, c.env)
  return c.json({ base: cfg.base, printer: cfg.printer, enabled: cfg.enabled, hasKey: !!cfg.key, keyFromEnv: !!(c.env as any).TICKET_API_KEY })
})
app.put('/api/admin/ticket-config', async (c) => {
  if (!(await adminAuth(c))) return c.json({ error: 'unauthorized' }, 401)
  const b = await c.req.json()
  if (b.base !== undefined) await setSetting(c.env.DB, 'ticket_api_base', String(b.base || '').trim())
  if (b.printer !== undefined) await setSetting(c.env.DB, 'ticket_printer_id', String(b.printer || '').trim())
  if (b.enabled !== undefined) await setSetting(c.env.DB, 'ticket_enabled', b.enabled ? '1' : '0')
  if (typeof b.key === 'string' && b.key.trim() !== '') await setSetting(c.env.DB, 'ticket_api_key', b.key.trim())
  if (b.clearKey) await setSetting(c.env.DB, 'ticket_api_key', '')
  return c.json({ ok: true })
})
// テスト印刷用: ブラウザから直接印刷APIを呼ぶための接続情報(管理者のみ)
app.get('/api/admin/ticket-config/connection', async (c) => {
  if (!(await adminAuth(c))) return c.json({ error: 'unauthorized' }, 401)
  const cfg = await ticketConfig(c.env.DB, c.env)
  if (!cfg.key) return c.json({ error: 'APIキーが設定されていません' }, 400)
  return c.json({ base: cfg.base, printer: cfg.printer, key: cfg.key })
})
// 実施画面: チケット印刷の接続情報(ブラウザから印刷APIを直接呼ぶ方式)
// ※ 同一ホスティング基盤上のサイト同士はサーバー間通信がブロックされるため、ブラウザ経由で発行する(店舗オーナーの判断で許可済み)
app.get('/api/tickets/available', async (c) => {
  const cfg = await ticketConfig(c.env.DB, c.env)
  const available = cfg.enabled && !!cfg.key
  return c.json(available ? { available, base: cfg.base, printer: cfg.printer, key: cfg.key } : { available: false })
})
// ① 発行内容の確定+ロック(1セッション1回)。ブラウザはこの items をそのまま印刷APIへ送る
// body: { exchangeNumbers: number[], exchangeLastOne: boolean }
//  - 選択された(ポイント交換する)景品 → 合計ptを「割引チケット」(等級=割引チケット / 景品名=○点分)1枚にまとめる
//  - それ以外の景品 → 1つずつチケット
app.post('/api/sessions/:id/tickets/prepare', async (c) => {
  const id = Number(c.req.param('id'))
  const body = await c.req.json().catch(() => ({}))
  const s = await c.env.DB.prepare('SELECT * FROM draw_sessions WHERE id=?').bind(id).first<any>()
  if (!s) return c.json({ error: 'not found' }, 404)
  if (s.tickets) {
    const t = JSON.parse(s.tickets)
    if (t.pending && Date.now() - (t.at || 0) < 3 * 60 * 1000) return c.json({ error: '印刷処理中です。しばらくお待ちください' }, 409)
    if (!t.pending) return c.json({ tickets: t, already: true })
    // 3分以上 pending のまま → ブラウザ側で中断したとみなしロック解除して続行
  }
  const cfg = await ticketConfig(c.env.DB, c.env)
  if (!cfg.enabled || !cfg.key) return c.json({ error: 'チケット印刷が設定されていません(管理画面 > 設定)' }, 400)
  const results: any[] = JSON.parse(s.results)
  const prizes = (await c.env.DB.prepare('SELECT idx,points,exchangeable FROM oripa_prizes WHERE oripa_id=?').bind(s.oripa_id).all<any>()).results
  const byIdx = new Map<number, any>(prizes.map((p: any) => [p.idx, p]))
  for (const r of results) { const p = byIdx.get(r.prizeIdx); if (r.points === undefined) r.points = p?.points ?? 0; if (r.exchangeable === undefined) r.exchangeable = p?.exchangeable ?? 1 }
  let lastOne: any = null
  if (s.last_one) { try { lastOne = JSON.parse(s.last_one) } catch { } }
  const exNums = new Set<number>((Array.isArray(body.exchangeNumbers) ? body.exchangeNumbers : []).map(Number))
  const exLast = !!body.exchangeLastOne && !!lastOne
  const isEx = (r: any) => Number(r.exchangeable ?? 1) === 1 && Number(r.points) > 0
  const kiriList: any[] = (() => { const k = parseJson(s.kiri, []); return Array.isArray(k) ? k : [] })()
  const exKiri = new Set<number>((Array.isArray(body.exchangeKiri) ? body.exchangeKiri : []).map(Number).filter((i: number) => kiriList[i] && isEx(kiriList[i])))
  const lottery = String(s.oripa_name || '').slice(0, 40)
  const items: any[] = []
  const meta: any[] = []
  const exchanged = results.filter(r => exNums.has(Number(r.number)) && isEx(r))
  let total = exchanged.reduce((a, r) => a + Number(r.points || 0), 0)
  const names = exchanged.map(r => String(r.name))
  if (exLast && isEx(lastOne)) { total += Number(lastOne.points || 0); names.push(`ラストワン賞 ${lastOne.name}`) }
  for (const i of exKiri) { total += Number(kiriList[i].points || 0); names.push(`キリ番賞 ${kiriList[i].name}`) }
  const exCount = exchanged.length + (exLast && isEx(lastOne) ? 1 : 0) + exKiri.size
  if (exCount > 0) {
    items.push({ prize_rank: '割引チケット', prize_name: `${exCount}点分`, points: total, lottery_name: lottery, external_ref: `oripa-s${id}-points`, note: names.join('、').slice(0, 100) })
    meta.push({ kind: 'points', name: `割引チケット(${exCount}点分)`, points: total, count: exCount, numbers: exchanged.map(r => Number(r.number)), lastOne: exLast && isEx(lastOne), kiri: [...exKiri] })
  }
  for (const r of results) {
    if (exNums.has(Number(r.number)) && isEx(r)) continue
    const rankLabel = r.kind === 'win' ? ({ 2: '青', 3: '緑', 4: '赤', 5: '金', 6: '虹' } as any)[r.rank] || '' : ''
    items.push({ prize_rank: rankLabel || undefined, prize_name: String(r.name || '景品').slice(0, 60), points: isEx(r) ? Number(r.points) : null, lottery_name: lottery, external_ref: `oripa-s${id}-n${r.number}`, note: `No.${r.number}` })
    meta.push({ kind: 'prize', number: r.number, name: r.name, points: isEx(r) ? Number(r.points) : null })
  }
  if (lastOne && !(exLast && isEx(lastOne))) {
    items.push({ prize_rank: 'ラストワン賞', prize_name: String(lastOne.name || '').slice(0, 60), points: isEx(lastOne) ? Number(lastOne.points) : null, lottery_name: lottery, external_ref: `oripa-s${id}-lastone` })
    meta.push({ kind: 'lastone', name: lastOne.name, points: isEx(lastOne) ? Number(lastOne.points) : null })
  }
  kiriList.forEach((k, i) => {
    if (exKiri.has(i)) return
    items.push({ prize_rank: 'キリ番賞', prize_name: String(k.name || '').slice(0, 60), points: isEx(k) ? Number(k.points) : null, lottery_name: lottery, external_ref: `oripa-s${id}-kiri${i}`, note: `${k.count}口目` })
    meta.push({ kind: 'kiri', name: k.name, count: k.count, points: isEx(k) ? Number(k.points) : null })
  })
  // ロック(pending)。tickets が NULL か 古いpending のときだけ
  const lockVal = JSON.stringify({ pending: true, at: Date.now(), items: meta })
  const lock = await c.env.DB.prepare("UPDATE draw_sessions SET tickets=? WHERE id=? AND (tickets IS NULL OR tickets LIKE '{\"pending\":true%')").bind(lockVal, id).run()
  if ((lock.meta.changes ?? 0) === 0) return c.json({ error: 'すでに印刷済み、または処理中です' }, 409)
  return c.json({ items, meta, base: cfg.base, printer: cfg.printer, key: cfg.key })
})
// ② 発行結果の記録(成功) / ロック解除(失敗)
// body: { ok: boolean, results?: [{code, duplicated}] }
app.post('/api/sessions/:id/tickets/complete', async (c) => {
  const id = Number(c.req.param('id'))
  const body = await c.req.json().catch(() => ({}))
  const s = await c.env.DB.prepare('SELECT tickets FROM draw_sessions WHERE id=?').bind(id).first<any>()
  if (!s) return c.json({ error: 'not found' }, 404)
  let t: any = null
  try { t = s.tickets ? JSON.parse(s.tickets) : null } catch { }
  if (!t) return c.json({ error: '印刷が開始されていません' }, 400)
  if (!t.pending) return c.json({ tickets: t, already: true })
  if (!body.ok) {
    await c.env.DB.prepare("UPDATE draw_sessions SET tickets=NULL WHERE id=?").bind(id).run()
    return c.json({ ok: true, released: true })
  }
  const meta: any[] = t.items || []
  const rs: any[] = Array.isArray(body.results) ? body.results : []
  rs.forEach((r: any, i: number) => { if (meta[i]) { meta[i].code = r?.code ?? null; meta[i].duplicated = !!r?.duplicated } })
  const tickets = { printed_at: new Date().toISOString(), items: meta, count: meta.length }
  await c.env.DB.prepare('UPDATE draw_sessions SET tickets=? WHERE id=?').bind(JSON.stringify(tickets), id).run()
  return c.json({ tickets })
})

// ---------- catalog ----------
app.get('/api/admin/catalog', async (c) => {
  if (!(await adminAuth(c))) return c.json({ error: 'unauthorized' }, 401)
  const kind = c.req.query('kind')
  const q = kind
    ? c.env.DB.prepare('SELECT * FROM catalog_items WHERE kind=? ORDER BY id DESC').bind(kind)
    : c.env.DB.prepare('SELECT * FROM catalog_items ORDER BY id DESC')
  const rs = await q.all()
  return c.json({ items: rs.results })
})

app.post('/api/admin/catalog', async (c) => {
  if (!(await adminAuth(c))) return c.json({ error: 'unauthorized' }, 401)
  const { name, image, default_rank, points, tags, exchangeable } = await c.req.json()
  if (!name) return c.json({ error: '景品名は必須です' }, 400)
  const rank = normRank(default_rank)
  const r = await c.env.DB.prepare('INSERT INTO catalog_items (kind,name,image,default_rank,points,tags,exchangeable) VALUES (?,?,?,?,?,?,?)')
    .bind(kindOf(rank), String(name).slice(0, 100), image || null, rank, normPoints(points), normTags(tags), normBool(exchangeable)).run()
  return c.json({ id: r.meta.last_row_id })
})

app.put('/api/admin/catalog/:id', async (c) => {
  if (!(await adminAuth(c))) return c.json({ error: 'unauthorized' }, 401)
  const id = Number(c.req.param('id'))
  const { name, image, default_rank, points, tags, exchangeable } = await c.req.json()
  const rank = default_rank === undefined || default_rank === null ? null : normRank(default_rank)
  await c.env.DB.prepare('UPDATE catalog_items SET name=COALESCE(?,name), image=COALESCE(?,image), default_rank=COALESCE(?,default_rank), kind=COALESCE(?,kind), points=COALESCE(?,points), tags=COALESCE(?,tags), exchangeable=COALESCE(?,exchangeable) WHERE id=?')
    .bind(name ?? null, image ?? null, rank, rank === null ? null : kindOf(rank), points === undefined || points === null ? null : normPoints(points), tags === undefined || tags === null ? null : normTags(tags), exchangeable === undefined || exchangeable === null ? null : (exchangeable ? 1 : 0), id).run()
  return c.json({ ok: true })
})

app.delete('/api/admin/catalog/:id', async (c) => {
  if (!(await adminAuth(c))) return c.json({ error: 'unauthorized' }, 401)
  await c.env.DB.prepare('DELETE FROM catalog_items WHERE id=?').bind(Number(c.req.param('id'))).run()
  return c.json({ ok: true })
})

// ---------- oripas (admin) ----------
app.get('/api/admin/oripas', async (c) => {
  if (!(await adminAuth(c))) return c.json({ error: 'unauthorized' }, 401)
  const rs = await c.env.DB.prepare(`
    SELECT o.*, (SELECT COUNT(*) FROM drawn_numbers d WHERE d.oripa_id=o.id) AS drawn_count
    FROM oripas o ORDER BY o.id DESC`).all()
  return c.json({ oripas: rs.results })
})

app.post('/api/admin/oripas', async (c) => {
  if (!(await adminAuth(c))) return c.json({ error: 'unauthorized' }, 401)
  const body = await c.req.json()
  const { name, thumbnail, price_per_ticket, total_tickets } = body
  const total = Number(total_tickets) || 0
  if (!name) return c.json({ error: 'オリパ名は必須です' }, 400)
  if (total < 1 || total > MAX_TOTAL) return c.json({ error: `総口数は1〜${MAX_TOTAL}で指定してください` }, 400)
  const lo = normLastOne(body)
  if (lo.enabled && !lo.name) return c.json({ error: 'ラストワン賞の景品名を入力してください' }, 400)
  const kiriEnabled = normBool(body.kiri_enabled, 0)
  const kr = normKiriRules(body.kiri_rules, total)
  if (kiriEnabled && kr.error) return c.json({ error: kr.error }, 400)
  if (kiriEnabled && kr.rules.length === 0) return c.json({ error: 'キリ番賞が「あり」ですがルールが未設定です' }, 400)
  const r = await c.env.DB.prepare('INSERT INTO oripas (name,thumbnail,price_per_ticket,total_tickets,status,last_one_enabled,last_one_name,last_one_image,last_one_points,last_one_exchangeable,kiri_enabled,kiri_rules,fx_mode) VALUES (?,?,?,?,\'draft\',?,?,?,?,?,?,?,?)')
    .bind(name, thumbnail || null, Number(price_per_ticket) || 0, total, lo.enabled, lo.name, lo.image, lo.points, lo.exchangeable, kiriEnabled, kr.error ? null : JSON.stringify(kr.rules), normFxMode(body.fx_mode)).run()
  return c.json({ id: r.meta.last_row_id })
})

app.put('/api/admin/oripas/:id', async (c) => {
  if (!(await adminAuth(c))) return c.json({ error: 'unauthorized' }, 401)
  const id = Number(c.req.param('id'))
  const o = await c.env.DB.prepare('SELECT * FROM oripas WHERE id=?').bind(id).first<any>()
  if (!o) return c.json({ error: 'not found' }, 404)
  const body = await c.req.json()
  const { name, thumbnail, price_per_ticket, total_tickets } = body
  if (total_tickets !== undefined && o.status !== 'draft' && Number(total_tickets) !== o.total_tickets) return c.json({ error: '公開確定後は総口数を変更できません' }, 400)
  const total = total_tickets !== undefined ? Number(total_tickets) : o.total_tickets
  if (total < 1 || total > MAX_TOTAL) return c.json({ error: `総口数は1〜${MAX_TOTAL}` }, 400)
  const stmts = [c.env.DB.prepare('UPDATE oripas SET name=COALESCE(?,name), thumbnail=COALESCE(?,thumbnail), price_per_ticket=COALESCE(?,price_per_ticket), total_tickets=? WHERE id=?')
    .bind(name ?? null, thumbnail ?? null, price_per_ticket ?? null, total, id)]
  // ラストワン賞(引き切り前は確定後でも変更可。すでに渡された後は変更不可)
  if (body.last_one_enabled !== undefined) {
    if (o.last_one_session_id) return c.json({ error: 'ラストワン賞はすでに確定しているため変更できません' }, 400)
    const lo = normLastOne(body)
    if (lo.enabled && !lo.name) return c.json({ error: 'ラストワン賞の景品名を入力してください' }, 400)
    stmts.push(c.env.DB.prepare('UPDATE oripas SET last_one_enabled=?, last_one_name=?, last_one_image=?, last_one_points=?, last_one_exchangeable=? WHERE id=?')
      .bind(lo.enabled, lo.name, lo.image, lo.points, lo.exchangeable, id))
  }
  // キリ番賞(確定後も変更可。達成済みの口数は再排出されない)
  if (body.kiri_enabled !== undefined) {
    const kiriEnabled = normBool(body.kiri_enabled, 0)
    const kr = normKiriRules(body.kiri_rules, total)
    if (kiriEnabled && kr.error) return c.json({ error: kr.error }, 400)
    if (kiriEnabled && kr.rules.length === 0) return c.json({ error: 'キリ番賞が「あり」ですがルールが未設定です' }, 400)
    stmts.push(c.env.DB.prepare('UPDATE oripas SET kiri_enabled=?, kiri_rules=? WHERE id=?').bind(kiriEnabled, kr.error ? o.kiri_rules ?? null : JSON.stringify(kr.rules), id))
  } else if (total !== o.total_tickets && o.kiri_enabled) {
    // 総口数変更時、既存ルールが範囲外にならないか確認
    const kr = normKiriRules(o.kiri_rules, total)
    if (kr.error) return c.json({ error: kr.error }, 400)
  }
  // 演出の種類(確定後も変更可)
  if (body.fx_mode !== undefined) {
    const mode = normFxMode(body.fx_mode)
    if (mode === 'dq') { const n = await dqBlockers(c.env.DB, id); if (n > 0) return c.json({ error: dqErr(n) }, 400) }
    stmts.push(c.env.DB.prepare('UPDATE oripas SET fx_mode=? WHERE id=?').bind(mode, id))
  }
  await c.env.DB.batch(stmts)
  return c.json({ ok: true })
})

app.delete('/api/admin/oripas/:id', async (c) => {
  if (!(await adminAuth(c))) return c.json({ error: 'unauthorized' }, 401)
  const id = Number(c.req.param('id'))
  await c.env.DB.batch([
    c.env.DB.prepare('DELETE FROM oripa_prizes WHERE oripa_id=?').bind(id),
    c.env.DB.prepare('DELETE FROM ticket_chunks WHERE oripa_id=?').bind(id),
    c.env.DB.prepare('DELETE FROM drawn_numbers WHERE oripa_id=?').bind(id),
    c.env.DB.prepare('DELETE FROM kiri_awards WHERE oripa_id=?').bind(id),
    c.env.DB.prepare('DELETE FROM oripas WHERE id=?').bind(id)
  ])
  return c.json({ ok: true })
})

// duplicate oripa (as draft, with prizes; drawn counters reset)
app.post('/api/admin/oripas/:id/duplicate', async (c) => {
  if (!(await adminAuth(c))) return c.json({ error: 'unauthorized' }, 401)
  const id = Number(c.req.param('id'))
  const o = await c.env.DB.prepare('SELECT * FROM oripas WHERE id=?').bind(id).first<any>()
  if (!o) return c.json({ error: 'not found' }, 404)
  const body = await c.req.json().catch(() => ({}))
  const name = String(body?.name || `${o.name} のコピー`).slice(0, 100)
  const r = await c.env.DB.prepare("INSERT INTO oripas (name,thumbnail,price_per_ticket,total_tickets,status,last_one_enabled,last_one_name,last_one_image,last_one_points,last_one_exchangeable,kiri_enabled,kiri_rules,fx_mode) VALUES (?,?,?,?,'draft',?,?,?,?,?,?,?,?)")
    .bind(name, o.thumbnail, o.price_per_ticket, o.total_tickets, o.last_one_enabled ?? 0, o.last_one_name ?? null, o.last_one_image ?? null, o.last_one_points ?? 0, o.last_one_exchangeable ?? 1, o.kiri_enabled ?? 0, o.kiri_rules ?? null, normFxMode(o.fx_mode)).run()
  const newId = r.meta.last_row_id as number
  const prizes = (await c.env.DB.prepare('SELECT * FROM oripa_prizes WHERE oripa_id=? ORDER BY idx').bind(id).all<any>()).results
  if (prizes.length) {
    const stmts = prizes.map((p: any) => c.env.DB.prepare('INSERT INTO oripa_prizes (oripa_id,idx,kind,name,image,rank,quantity,points,tags,exchangeable) VALUES (?,?,?,?,?,?,?,?,?,?)')
      .bind(newId, p.idx, p.kind, p.name, p.image, p.rank, p.quantity, p.points ?? 0, p.tags ?? '', p.exchangeable ?? 1))
    await c.env.DB.batch(stmts)
  }
  return c.json({ id: newId })
})

// prizes composition (draft only)
app.get('/api/admin/oripas/:id/prizes', async (c) => {
  if (!(await adminAuth(c))) return c.json({ error: 'unauthorized' }, 401)
  const rs = await c.env.DB.prepare('SELECT * FROM oripa_prizes WHERE oripa_id=? ORDER BY idx').bind(Number(c.req.param('id'))).all()
  return c.json({ prizes: rs.results })
})

app.put('/api/admin/oripas/:id/prizes', async (c) => {
  if (!(await adminAuth(c))) return c.json({ error: 'unauthorized' }, 401)
  const id = Number(c.req.param('id'))
  const o = await c.env.DB.prepare('SELECT * FROM oripas WHERE id=?').bind(id).first<any>()
  if (!o) return c.json({ error: 'not found' }, 404)
  if (o.status !== 'draft') return c.json({ error: '公開確定後は構成を変更できません' }, 400)
  const { prizes } = await c.req.json() as { prizes: any[] }
  if (!Array.isArray(prizes)) return c.json({ error: 'invalid' }, 400)
  const stmts = [c.env.DB.prepare('DELETE FROM oripa_prizes WHERE oripa_id=?').bind(id)]
  prizes.forEach((p, i) => {
    const rank = normRank(p.rank)
    stmts.push(c.env.DB.prepare('INSERT INTO oripa_prizes (oripa_id,idx,kind,name,image,rank,quantity,points,tags,exchangeable) VALUES (?,?,?,?,?,?,?,?,?,?)')
      .bind(id, i, kindOf(rank), String(p.name || ''), p.image || null, rank, Math.max(0, Number(p.quantity) || 0), normPoints(p.points), normTags(p.tags), normBool(p.exchangeable)))
  })
  // ドパドパクエストを選んでいるのに50pt未満の景品が入った → 動画演出に戻して知らせる
  let fxReverted = false
  if (normFxMode(o.fx_mode) === 'dq' && prizes.some(p => normPoints(p.points) < DQ_MIN_POINTS)) {
    stmts.push(c.env.DB.prepare("UPDATE oripas SET fx_mode='video' WHERE id=?").bind(id))
    fxReverted = true
  }
  await c.env.DB.batch(stmts)
  return c.json({ ok: true, fxReverted, warning: fxReverted ? `${DQ_MIN_POINTS}pt未満の景品があるため、演出を「動画演出」に戻しました` : undefined })
})

// publish: fix number assignment
app.post('/api/admin/oripas/:id/publish', async (c) => {
  if (!(await adminAuth(c))) return c.json({ error: 'unauthorized' }, 401)
  const id = Number(c.req.param('id'))
  const o = await c.env.DB.prepare('SELECT * FROM oripas WHERE id=?').bind(id).first<any>()
  if (!o) return c.json({ error: 'not found' }, 404)
  if (o.status !== 'draft') return c.json({ error: 'すでに確定済みです' }, 400)
  const prizes = (await c.env.DB.prepare('SELECT * FROM oripa_prizes WHERE oripa_id=? ORDER BY idx').bind(id).all<any>()).results
  if (prizes.length === 0) return c.json({ error: '景品が設定されていません' }, 400)
  const sum = prizes.reduce((s: number, p: any) => s + p.quantity, 0)
  if (sum !== o.total_tickets) return c.json({ error: `景品口数の合計(${sum})が総口数(${o.total_tickets})と一致しません` }, 400)
  if (o.last_one_enabled && !o.last_one_name) return c.json({ error: 'ラストワン賞が「あり」ですが景品名が未設定です' }, 400)
  if (o.kiri_enabled) {
    const kr = normKiriRules(o.kiri_rules, o.total_tickets)
    if (kr.error) return c.json({ error: kr.error }, 400)
    if (kr.rules.length === 0) return c.json({ error: 'キリ番賞が「あり」ですがルールが未設定です' }, 400)
  }

  // build & shuffle assignment
  const arr = new Uint16Array(o.total_tickets)
  let pos = 0
  prizes.forEach((p: any) => { for (let k = 0; k < p.quantity; k++) arr[pos++] = p.idx })
  shuffle(arr)

  const stmts = []
  for (let cno = 0; cno * CHUNK < arr.length; cno++) {
    const part = Array.from(arr.slice(cno * CHUNK, (cno + 1) * CHUNK))
    stmts.push(c.env.DB.prepare('INSERT INTO ticket_chunks (oripa_id,chunk_no,data) VALUES (?,?,?)').bind(id, cno, JSON.stringify(part)))
  }
  stmts.push(c.env.DB.prepare("UPDATE oripas SET status='published', published_at=CURRENT_TIMESTAMP WHERE id=?").bind(id))
  await c.env.DB.batch(stmts)
  return c.json({ ok: true })
})

app.post('/api/admin/oripas/:id/status', async (c) => {
  if (!(await adminAuth(c))) return c.json({ error: 'unauthorized' }, 401)
  const id = Number(c.req.param('id'))
  const { status } = await c.req.json()
  if (!['published', 'hidden', 'finished'].includes(status)) return c.json({ error: 'invalid' }, 400)
  const o = await c.env.DB.prepare('SELECT status FROM oripas WHERE id=?').bind(id).first<any>()
  if (!o || o.status === 'draft') return c.json({ error: '未確定のオリパは公開できません' }, 400)
  await c.env.DB.prepare('UPDATE oripas SET status=? WHERE id=?').bind(status, id).run()
  return c.json({ ok: true })
})

// admin: キリ番賞の達成履歴
app.get('/api/admin/oripas/:id/kiri-awards', async (c) => {
  if (!(await adminAuth(c))) return c.json({ error: 'unauthorized' }, 401)
  const rs = await c.env.DB.prepare('SELECT rule_id,count_at,session_id,name,points,created_at FROM kiri_awards WHERE oripa_id=? ORDER BY count_at, id').bind(Number(c.req.param('id'))).all()
  return c.json({ awards: rs.results })
})

// admin: number assignment inspection (paginated)
app.get('/api/admin/oripas/:id/numbers', async (c) => {
  if (!(await adminAuth(c))) return c.json({ error: 'unauthorized' }, 401)
  const id = Number(c.req.param('id'))
  const o = await c.env.DB.prepare('SELECT * FROM oripas WHERE id=?').bind(id).first<any>()
  if (!o) return c.json({ error: 'not found' }, 404)
  if (o.status === 'draft') return c.json({ error: '未確定です' }, 400)
  const offset = Math.max(0, Number(c.req.query('offset')) || 0)
  const limit = Math.min(2000, Number(c.req.query('limit')) || 1000)
  const from = offset + 1
  const to = Math.min(o.total_tickets, offset + limit)
  if (from > o.total_tickets) return c.json({ numbers: [], total: o.total_tickets })
  const chunkNos = new Set<number>()
  for (let n = from; n <= to; n += CHUNK) chunkNos.add(Math.floor((n - 1) / CHUNK))
  chunkNos.add(Math.floor((to - 1) / CHUNK))
  const map = await loadChunkMap(c.env.DB, id, [...chunkNos])
  const drawnRs = await c.env.DB.prepare('SELECT number FROM drawn_numbers WHERE oripa_id=? AND number BETWEEN ? AND ?').bind(id, from, to).all<{ number: number }>()
  const drawnSet = new Set(drawnRs.results.map(r => r.number))
  const numbers = []
  for (let n = from; n <= to; n++) numbers.push({ n, p: prizeIdxOf(map, n), d: drawnSet.has(n) ? 1 : 0 })
  return c.json({ numbers, total: o.total_tickets })
})

// ---------- front APIs ----------
app.get('/api/oripas', async (c) => {
  const rs = await c.env.DB.prepare(`
    SELECT o.id, o.name, o.thumbnail, o.price_per_ticket, o.total_tickets,
      (SELECT COUNT(*) FROM drawn_numbers d WHERE d.oripa_id=o.id) AS drawn_count
    FROM oripas o WHERE o.status='published' ORDER BY o.id DESC`).all()
  return c.json({ oripas: rs.results })
})

app.get('/api/oripas/:id', async (c) => {
  const id = Number(c.req.param('id'))
  const o = await c.env.DB.prepare("SELECT * FROM oripas WHERE id=? AND status IN ('published','hidden','finished')").bind(id).first<any>()
  if (!o) return c.json({ error: 'not found' }, 404)
  const prizes = (await c.env.DB.prepare('SELECT idx,kind,name,image,rank,quantity,drawn,points,exchangeable FROM oripa_prizes WHERE oripa_id=? ORDER BY idx').bind(id).all()).results
  const drawn = await c.env.DB.prepare('SELECT COUNT(*) AS cnt FROM drawn_numbers WHERE oripa_id=?').bind(id).first<any>()
  return c.json({ oripa: o, prizes, drawn_count: drawn?.cnt ?? 0 })
})

// drawn numbers within range (for selection grid)
app.get('/api/oripas/:id/range', async (c) => {
  const id = Number(c.req.param('id'))
  const from = Math.max(1, Number(c.req.query('from')) || 1)
  const to = Math.min(MAX_TOTAL, Number(c.req.query('to')) || from + 999)
  const rs = await c.env.DB.prepare('SELECT number FROM drawn_numbers WHERE oripa_id=? AND number BETWEEN ? AND ?').bind(id, from, to).all<{ number: number }>()
  return c.json({ drawn: rs.results.map(r => r.number) })
})

// random pick of remaining numbers
app.post('/api/oripas/:id/random', async (c) => {
  const id = Number(c.req.param('id'))
  const { count, exclude } = await c.req.json()
  const need = Math.min(MAX_DRAW_PER_SESSION, Math.max(1, Number(count) || 1))
  const o = await c.env.DB.prepare('SELECT total_tickets FROM oripas WHERE id=?').bind(id).first<any>()
  if (!o) return c.json({ error: 'not found' }, 404)
  const total = o.total_tickets
  const excludeSet = new Set<number>((exclude || []).map(Number))
  const rand = makeRand()
  const picked = new Set<number>()
  // phase 1: random sampling
  for (let iter = 0; iter < 12 && picked.size < need; iter++) {
    const cand: number[] = []
    const candSet = new Set<number>()
    const want = (need - picked.size) * 3 + 10
    let guard = 0
    while (cand.length < want && guard++ < want * 20) {
      const n = rand(total) + 1
      if (!candSet.has(n) && !picked.has(n) && !excludeSet.has(n)) { candSet.add(n); cand.push(n) }
    }
    if (cand.length === 0) break
    const drawnSet = await findDrawn(c.env.DB, id, cand)
    for (const n of cand) {
      if (!drawnSet.has(n)) picked.add(n)
      if (picked.size >= need) break
    }
  }
  // phase 2: range scan fallback (when almost sold out)
  if (picked.size < need) {
    const rangeCount = Math.ceil(total / 5000)
    const order = Array.from({ length: rangeCount }, (_, i) => i)
    for (let i = order.length - 1; i > 0; i--) { const j = rand(i + 1); const t = order[i]; order[i] = order[j]; order[j] = t }
    for (const r of order) {
      if (picked.size >= need) break
      const from = r * 5000 + 1
      const to = Math.min(total, (r + 1) * 5000)
      const rs = await c.env.DB.prepare('SELECT number FROM drawn_numbers WHERE oripa_id=? AND number BETWEEN ? AND ?').bind(id, from, to).all<{ number: number }>()
      const drawnSet = new Set(rs.results.map(x => x.number))
      const remain: number[] = []
      for (let n = from; n <= to; n++) if (!drawnSet.has(n) && !picked.has(n) && !excludeSet.has(n)) remain.push(n)
      for (let i = remain.length - 1; i > 0; i--) { const j = rand(i + 1); const t = remain[i]; remain[i] = remain[j]; remain[j] = t }
      for (const n of remain) { picked.add(n); if (picked.size >= need) break }
    }
  }
  return c.json({ numbers: [...picked] })
})

// the draw
app.post('/api/oripas/:id/draw', async (c) => {
  const id = Number(c.req.param('id'))
  const { password, numbers } = await c.req.json()
  if (String(password ?? '') !== (await getSetting(c.env.DB, 'draw_password'))) return c.json({ error: 'パスワードが違います' }, 401)
  if (!Array.isArray(numbers) || numbers.length === 0) return c.json({ error: '番号が選択されていません' }, 400)
  if (numbers.length > MAX_DRAW_PER_SESSION) return c.json({ error: `1回の抽選は最大${MAX_DRAW_PER_SESSION}口までです` }, 400)
  const nums: number[] = numbers.map(Number)
  if (new Set(nums).size !== nums.length) return c.json({ error: '番号が重複しています' }, 400)
  const o = await c.env.DB.prepare("SELECT * FROM oripas WHERE id=? AND status IN ('published','hidden')").bind(id).first<any>()
  if (!o) return c.json({ error: 'オリパが見つかりません' }, 404)
  for (const n of nums) if (!Number.isInteger(n) || n < 1 || n > o.total_tickets) return c.json({ error: `無効な番号: ${n}` }, 400)
  const already = await findDrawn(c.env.DB, id, nums)
  if (already.size > 0) return c.json({ error: `番号 ${[...already].slice(0, 10).join(',')} はすでに引かれています。選び直してください。`, conflict: [...already] }, 409)

  // resolve prizes
  const chunkNos = [...new Set(nums.map(n => Math.floor((n - 1) / CHUNK)))]
  const map = await loadChunkMap(c.env.DB, id, chunkNos)
  const prizes = (await c.env.DB.prepare('SELECT * FROM oripa_prizes WHERE oripa_id=? ORDER BY idx').bind(id).all<any>()).results
  const byIdx = new Map<number, any>(prizes.map((p: any) => [p.idx, p]))
  const results = nums.map(n => {
    const p = byIdx.get(prizeIdxOf(map, n))
    return { number: n, prizeIdx: p?.idx ?? -1, kind: p?.kind ?? 'lose', name: p?.name ?? '?', image: p?.image ?? null, rank: p?.rank ?? 0, points: p?.points ?? 0, exchangeable: p?.exchangeable ?? 1 }
  })
  const bestRank = results.reduce((m, r) => Math.max(m, r.kind === 'win' ? r.rank : 0), 0)

  // record session
  const resultsLite = results.map(r => ({ number: r.number, prizeIdx: r.prizeIdx, kind: r.kind, name: r.name, rank: r.rank, points: r.points, exchangeable: r.exchangeable }))
  const sr = await c.env.DB.prepare('INSERT INTO draw_sessions (oripa_id,oripa_name,ticket_count,numbers,results,best_rank) VALUES (?,?,?,?,?,?)')
    .bind(id, o.name, nums.length, JSON.stringify(nums), JSON.stringify(resultsLite), bestRank).run()
  const sessionId = sr.meta.last_row_id as number

  try {
    // D1は1クエリあたり最大100バインドのため 30行×3=90バインドに制限
    const stmts = []
    for (let i = 0; i < nums.length; i += 30) {
      const part = nums.slice(i, i + 30)
      const values = part.map(() => '(?,?,?)').join(',')
      const binds: number[] = []
      part.forEach(n => binds.push(id, n, sessionId))
      stmts.push(c.env.DB.prepare(`INSERT INTO drawn_numbers (oripa_id,number,session_id) VALUES ${values}`).bind(...binds))
    }
    // per-prize drawn counters
    const cntByIdx = new Map<number, number>()
    results.forEach(r => cntByIdx.set(r.prizeIdx, (cntByIdx.get(r.prizeIdx) || 0) + 1))
    for (const [pidx, cnt] of cntByIdx) {
      stmts.push(c.env.DB.prepare('UPDATE oripa_prizes SET drawn=drawn+? WHERE oripa_id=? AND idx=?').bind(cnt, id, pidx))
    }
    await c.env.DB.batch(stmts)
  } catch (e: any) {
    await c.env.DB.prepare('DELETE FROM drawn_numbers WHERE session_id=?').bind(sessionId).run()
    await c.env.DB.prepare('DELETE FROM draw_sessions WHERE id=?').bind(sessionId).run()
    const msg = String(e?.message ?? e)
    if (msg.includes('UNIQUE') || msg.includes('constraint')) {
      return c.json({ error: '他の抽選と競合しました。番号を選び直してください。' }, 409)
    }
    return c.json({ error: `抽選処理エラー: ${msg}` }, 500)
  }

  // mark finished if all drawn / ラストワン賞の付与(最後の1口を含むセッションに1回だけ)
  let lastOne: any = null
  const cnt = await c.env.DB.prepare('SELECT COUNT(*) AS cnt FROM drawn_numbers WHERE oripa_id=?').bind(id).first<any>()
  if ((cnt?.cnt ?? 0) >= o.total_tickets) {
    await c.env.DB.prepare("UPDATE oripas SET status='finished' WHERE id=?").bind(id).run()
    if (o.last_one_enabled && o.last_one_name) {
      // 競合しても一度だけ付与されるよう last_one_session_id IS NULL 条件で更新
      const up = await c.env.DB.prepare('UPDATE oripas SET last_one_session_id=? WHERE id=? AND last_one_session_id IS NULL').bind(sessionId, id).run()
      if ((up.meta.changes ?? 0) > 0) {
        lastOne = { name: o.last_one_name, image: o.last_one_image ?? null, points: o.last_one_points ?? 0, exchangeable: o.last_one_exchangeable ?? 1 }
        await c.env.DB.prepare('UPDATE draw_sessions SET last_one=? WHERE id=?').bind(JSON.stringify({ ...lastOne, image: undefined }), sessionId).run()
      }
    }
  }

  // キリ番賞: このセッションが担当する累計口数の区間 (prev, prev+n] に対象口数が含まれれば付与
  // 区間はセッションID順で決定(同時抽選でも重複しないよう UNIQUE(oripa_id,rule_id,count_at) で一度だけ)
  let kiri: any[] = []
  try {
    if (o.kiri_enabled) {
      const rules = parseJson(o.kiri_rules, [])
      if (Array.isArray(rules) && rules.length) {
        // 先に開始した(IDが小さい)同オリパの抽選がまだ番号登録中なら、登録完了を最大4秒待つ
        // (同時抽選でキリ番の口数がずれるのを防ぐ。失敗した抽選はセッションごと削除されるので待ちは解消される)
        for (let w = 0; w < 20; w++) {
          const pend = await c.env.DB.prepare("SELECT COUNT(*) AS cnt FROM draw_sessions s WHERE s.oripa_id=? AND s.id<? AND s.created_at > datetime('now','-60 seconds') AND NOT EXISTS (SELECT 1 FROM drawn_numbers d WHERE d.oripa_id=s.oripa_id AND d.session_id=s.id)").bind(id, sessionId).first<any>()
          if (!(pend?.cnt > 0)) break
          await new Promise(r => setTimeout(r, 200))
        }
        const before = await c.env.DB.prepare('SELECT COUNT(*) AS cnt FROM drawn_numbers WHERE oripa_id=? AND session_id<?').bind(id, sessionId).first<any>()
        const prev = Number(before?.cnt ?? 0)
        const hi = Math.min(o.total_tickets, prev + nums.length)
        const cands: any[] = []
        for (const rule of rules) {
          for (const cnt of kiriHits(rule, prev + 1, hi)) {
            cands.push({ ruleId: rule.id, count: cnt, number: nums[cnt - prev - 1] ?? null, name: rule.name, image: rule.image ?? null, points: rule.points ?? 0, exchangeable: rule.exchangeable ?? 1 })
          }
        }
        cands.sort((a, b) => a.count - b.count)
        for (let i = 0; i < cands.length; i += 50) {
          const part = cands.slice(i, i + 50)
          const rs = await c.env.DB.batch(part.map(k => c.env.DB.prepare('INSERT OR IGNORE INTO kiri_awards (oripa_id,rule_id,count_at,session_id,name,points,exchangeable) VALUES (?,?,?,?,?,?,?)')
            .bind(id, k.ruleId, k.count, sessionId, k.name, k.points, k.exchangeable)))
          part.forEach((k, j) => { if ((rs[j]?.meta?.changes ?? 0) > 0) kiri.push(k) })
        }
        if (kiri.length) await c.env.DB.prepare('UPDATE draw_sessions SET kiri=? WHERE id=?').bind(JSON.stringify(kiri), sessionId).run()
      }
    }
  } catch (e) { kiri = [] }

  // ドパドパクエスト: この回の合計ポイント・景品名(一番高い景品。複数なら「＋α」)・画像・種(seed)をここで確定して記録
  let dq: any = null
  try {
    if (normFxMode(o.fx_mode) === 'dq' && !prizes.some((p: any) => normPoints(p.points) < DQ_MIN_POINTS)) {
      const items: any[] = [
        ...results.map(r => ({ name: r.name, image: r.image, points: Number(r.points) || 0, rank: r.rank })),
        ...(lastOne ? [{ name: `ラストワン賞 ${lastOne.name}`, image: lastOne.image, points: Number(lastOne.points) || 0, rank: 0 }] : []),
        ...kiri.map(k => ({ name: `キリ番賞 ${k.name}`, image: k.image, points: Number(k.points) || 0, rank: 0 }))
      ]
      const points = items.reduce((a, x) => a + x.points, 0)
      if (points >= DQ_MIN_POINTS && points <= 9999999) {
        const top = [...items].sort((a, b) => b.points - a.points || (b.rank || 0) - (a.rank || 0))[0]
        const seed = crypto.getRandomValues(new Uint32Array(1))[0]
        const nm = String(top?.name || '景品')
        dq = { points, seed, name: (items.length > 1 ? `${nm.slice(0, 76)}＋α` : nm.slice(0, 80)), image: top?.image || null, count: items.length }
        await c.env.DB.prepare('UPDATE draw_sessions SET dq=? WHERE id=?').bind(JSON.stringify(dq), sessionId).run()
      }
    }
  } catch (e) { dq = null }

  return c.json({ sessionId, results, bestRank, oripaName: o.name, lastOne, kiri, dq })
})

// ---------- 演出動画(FX videos) ----------
const FX_RANKS = [0, 2, 3, 4, 5, 6]
const FX_MAX_SIZE = 200 * 1024 * 1024 // 200MB
const FX_PART_SIZE = 8 * 1024 * 1024  // 8MB/part(R2マルチパートは5MB以上必須)
const FX_ALLOWED_TYPES = ['video/mp4', 'video/webm', 'video/quicktime', 'video/x-m4v']
const safeExt = (name: string) => {
  const m = /\.([a-z0-9]{1,5})$/i.exec(name || '')
  return m ? m[1].toLowerCase() : 'mp4'
}

// ---------- 画像(サムネイル・景品画像)を R2 に保存 ----------
const IMG_MAX_SIZE = 15 * 1024 * 1024
const IMG_TYPES: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }
app.post('/api/admin/images', async (c) => {
  if (!(await adminAuth(c))) return c.json({ error: 'unauthorized' }, 401)
  const ct = (c.req.header('content-type') || '').split(';')[0].trim()
  const ext = IMG_TYPES[ct]
  if (!ext) return c.json({ error: '画像形式は JPEG/PNG/WebP のみ対応です' }, 400)
  const body = await c.req.arrayBuffer()
  if (body.byteLength === 0) return c.json({ error: '画像が空です' }, 400)
  if (body.byteLength > IMG_MAX_SIZE) return c.json({ error: '画像は15MB以下にしてください' }, 400)
  const key = `img/${Date.now()}-${Math.random().toString(36).slice(2, 10)}.${ext}`
  await c.env.R2.put(key, body, { httpMetadata: { contentType: ct, cacheControl: 'public, max-age=31536000, immutable' } })
  return c.json({ url: `/api/img/${key.slice(4)}` })
})
app.get('/api/img/:name', async (c) => {
  const name = c.req.param('name')
  if (!/^[a-z0-9-]+\.(jpg|png|webp)$/i.test(name)) return c.notFound()
  const obj = await c.env.R2.get(`img/${name}`)
  if (!obj) return c.notFound()
  return new Response(obj.body, {
    headers: {
      'Content-Type': obj.httpMetadata?.contentType || 'image/jpeg',
      'Cache-Control': 'public, max-age=31536000, immutable',
      'ETag': obj.httpEtag
    }
  })
})

// 公開: 有効な動画一覧(フロントが演出選択に使用)
app.get('/api/fx/videos', async (c) => {
  const rs = await c.env.DB.prepare('SELECT id,rank,title,content_type,size,duration,poster FROM fx_videos WHERE enabled=1 ORDER BY rank, sort_order, id').all()
  return c.json({ videos: rs.results })
})

// 公開: 動画ストリーム配信(Rangeリクエスト対応)
app.get('/api/fx/videos/:id/stream', async (c) => {
  const id = Number(c.req.param('id'))
  const v = await c.env.DB.prepare('SELECT * FROM fx_videos WHERE id=?').bind(id).first<any>()
  if (!v) return c.text('not found', 404)
  const rangeHeader = c.req.header('range')
  const headers: Record<string, string> = {
    'Accept-Ranges': 'bytes',
    'Content-Type': v.content_type || 'video/mp4',
    'Cache-Control': 'public, max-age=31536000, immutable'
  }
  if (rangeHeader) {
    const m = /bytes=(\d*)-(\d*)/.exec(rangeHeader)
    if (m) {
      const total = Number(v.size)
      let start = m[1] === '' ? undefined : Number(m[1])
      let end = m[2] === '' ? undefined : Number(m[2])
      let range: R2Range
      if (start === undefined && end !== undefined) { range = { suffix: end } ; start = Math.max(0, total - end); end = total - 1 }
      else if (start !== undefined) {
        if (end === undefined || end >= total) end = total - 1
        if (start >= total) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${total}` } })
        range = { offset: start, length: end - start + 1 }
      } else { range = { offset: 0 } ; start = 0; end = total - 1 }
      const obj = await c.env.R2.get(v.r2_key, { range })
      if (!obj) return c.text('not found', 404)
      headers['Content-Range'] = `bytes ${start}-${end}/${total}`
      headers['Content-Length'] = String((end as number) - (start as number) + 1)
      return new Response(obj.body, { status: 206, headers })
    }
  }
  const obj = await c.env.R2.get(v.r2_key)
  if (!obj) return c.text('not found', 404)
  headers['Content-Length'] = String(obj.size)
  return new Response(obj.body, { status: 200, headers })
})

// 管理: 全動画一覧(無効含む)
app.get('/api/admin/fx/videos', async (c) => {
  if (!(await adminAuth(c))) return c.json({ error: 'unauthorized' }, 401)
  const rs = await c.env.DB.prepare('SELECT * FROM fx_videos ORDER BY rank, sort_order, id').all()
  return c.json({ videos: rs.results })
})

// 管理: マルチパートアップロード開始
app.post('/api/admin/fx/upload/init', async (c) => {
  if (!(await adminAuth(c))) return c.json({ error: 'unauthorized' }, 401)
  const { rank, filename, content_type, size } = await c.req.json()
  const r = Number(rank)
  if (!FX_RANKS.includes(r)) return c.json({ error: '無効な演出ランクです' }, 400)
  const sz = Number(size) || 0
  if (sz <= 0 || sz > FX_MAX_SIZE) return c.json({ error: `動画サイズは1本あたり最大${FX_MAX_SIZE / 1024 / 1024}MBまでです` }, 400)
  const ct = String(content_type || 'video/mp4').toLowerCase()
  if (!FX_ALLOWED_TYPES.includes(ct) && !ct.startsWith('video/')) return c.json({ error: '動画ファイル(MP4/WebM)を選択してください' }, 400)
  const key = `fx/rank${r}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${safeExt(String(filename))}`
  const mp = await c.env.R2.createMultipartUpload(key, { httpMetadata: { contentType: ct } })
  return c.json({ key, uploadId: mp.uploadId, partSize: FX_PART_SIZE })
})

// 管理: パートアップロード(body=バイナリ)
app.put('/api/admin/fx/upload/part', async (c) => {
  if (!(await adminAuth(c))) return c.json({ error: 'unauthorized' }, 401)
  const key = c.req.query('key') || ''
  const uploadId = c.req.query('uploadId') || ''
  const partNumber = Number(c.req.query('partNumber'))
  if (!key.startsWith('fx/') || !uploadId || !partNumber) return c.json({ error: 'invalid' }, 400)
  const mp = c.env.R2.resumeMultipartUpload(key, uploadId)
  const body = await c.req.arrayBuffer()
  const part = await mp.uploadPart(partNumber, body)
  return c.json({ partNumber: part.partNumber, etag: part.etag })
})

// 管理: マルチパート完了 → DB登録
app.post('/api/admin/fx/upload/complete', async (c) => {
  if (!(await adminAuth(c))) return c.json({ error: 'unauthorized' }, 401)
  const { key, uploadId, parts, rank, title, content_type, size, duration, poster } = await c.req.json()
  if (!String(key || '').startsWith('fx/') || !uploadId || !Array.isArray(parts) || parts.length === 0) return c.json({ error: 'invalid' }, 400)
  const r = Number(rank)
  if (!FX_RANKS.includes(r)) return c.json({ error: '無効な演出ランクです' }, 400)
  const mp = c.env.R2.resumeMultipartUpload(key, uploadId)
  try {
    await mp.complete(parts.map((p: any) => ({ partNumber: Number(p.partNumber), etag: String(p.etag) })))
  } catch (e: any) {
    return c.json({ error: `アップロード完了に失敗しました: ${String(e?.message ?? e)}` }, 500)
  }
  const maxOrder = await c.env.DB.prepare('SELECT COALESCE(MAX(sort_order),0) AS m FROM fx_videos WHERE rank=?').bind(r).first<any>()
  const res = await c.env.DB.prepare('INSERT INTO fx_videos (rank,title,r2_key,content_type,size,duration,poster,enabled,sort_order) VALUES (?,?,?,?,?,?,?,1,?)')
    .bind(r, String(title || 'untitled').slice(0, 100), key, String(content_type || 'video/mp4'), Number(size) || 0, duration != null ? Number(duration) : null, poster || null, (maxOrder?.m ?? 0) + 1).run()
  return c.json({ id: res.meta.last_row_id })
})

// 管理: マルチパート中止
app.post('/api/admin/fx/upload/abort', async (c) => {
  if (!(await adminAuth(c))) return c.json({ error: 'unauthorized' }, 401)
  const { key, uploadId } = await c.req.json()
  if (String(key || '').startsWith('fx/') && uploadId) {
    try { await c.env.R2.resumeMultipartUpload(key, uploadId).abort() } catch { }
  }
  return c.json({ ok: true })
})

// 管理: 更新(タイトル/有効・無効/ランク移動/ポスター)
app.put('/api/admin/fx/videos/:id', async (c) => {
  if (!(await adminAuth(c))) return c.json({ error: 'unauthorized' }, 401)
  const id = Number(c.req.param('id'))
  const { title, enabled, rank, poster } = await c.req.json()
  if (rank !== undefined && !FX_RANKS.includes(Number(rank))) return c.json({ error: '無効な演出ランクです' }, 400)
  await c.env.DB.prepare('UPDATE fx_videos SET title=COALESCE(?,title), enabled=COALESCE(?,enabled), rank=COALESCE(?,rank), poster=COALESCE(?,poster) WHERE id=?')
    .bind(title ?? null, enabled === undefined ? null : (enabled ? 1 : 0), rank === undefined ? null : Number(rank), poster ?? null, id).run()
  return c.json({ ok: true })
})

// 管理: 削除(R2実体も削除)
app.delete('/api/admin/fx/videos/:id', async (c) => {
  if (!(await adminAuth(c))) return c.json({ error: 'unauthorized' }, 401)
  const id = Number(c.req.param('id'))
  const v = await c.env.DB.prepare('SELECT r2_key FROM fx_videos WHERE id=?').bind(id).first<any>()
  if (!v) return c.json({ error: 'not found' }, 404)
  try { await c.env.R2.delete(v.r2_key) } catch { }
  await c.env.DB.prepare('DELETE FROM fx_videos WHERE id=?').bind(id).run()
  return c.json({ ok: true })
})

// ---------- sessions / history ----------
app.get('/api/sessions', async (c) => {
  const oripaId = c.req.query('oripa_id')
  const offset = Math.max(0, Number(c.req.query('offset')) || 0)
  const limit = Math.min(100, Number(c.req.query('limit')) || 30)
  const q = oripaId
    ? c.env.DB.prepare('SELECT id,oripa_id,oripa_name,ticket_count,best_rank,created_at FROM draw_sessions WHERE oripa_id=? ORDER BY id DESC LIMIT ? OFFSET ?').bind(Number(oripaId), limit, offset)
    : c.env.DB.prepare('SELECT id,oripa_id,oripa_name,ticket_count,best_rank,created_at FROM draw_sessions ORDER BY id DESC LIMIT ? OFFSET ?').bind(limit, offset)
  const rs = await q.all()
  return c.json({ sessions: rs.results })
})

app.get('/api/sessions/:id', async (c) => {
  const s = await c.env.DB.prepare('SELECT * FROM draw_sessions WHERE id=?').bind(Number(c.req.param('id'))).first<any>()
  if (!s) return c.json({ error: 'not found' }, 404)
  const results = JSON.parse(s.results)
  // enrich images from oripa_prizes
  const prizes = (await c.env.DB.prepare('SELECT idx,image,points,exchangeable FROM oripa_prizes WHERE oripa_id=?').bind(s.oripa_id).all<any>()).results
  const byIdx = new Map<number, any>(prizes.map((p: any) => [p.idx, p]))
  for (const r of results) { const p = byIdx.get(r.prizeIdx); r.image = p?.image ?? null; if (r.points === undefined) r.points = p?.points ?? 0; if (r.exchangeable === undefined) r.exchangeable = p?.exchangeable ?? 1 }
  let lastOne: any = null
  if (s.last_one) {
    try { lastOne = JSON.parse(s.last_one) } catch { lastOne = null }
    if (lastOne) { const o = await c.env.DB.prepare('SELECT last_one_image FROM oripas WHERE id=?').bind(s.oripa_id).first<any>(); lastOne.image = o?.last_one_image ?? null }
  }
  let tickets: any = null
  if (s.tickets) { try { tickets = JSON.parse(s.tickets); if (tickets.pending) tickets = null } catch { tickets = null } }
  const kiri = parseJson(s.kiri, [])
  const dq = parseJson(s.dq, null)
  return c.json({ session: { ...s, results, lastOne, tickets, kiri: Array.isArray(kiri) ? kiri : [], dq } })
})

export default app
