// ===== 設定画面(管理) =====
(() => {
  const app = document.getElementById('app')
  let PASS = sessionStorage.getItem('admin_pass') || ''
  const api = axios.create()
  api.interceptors.request.use(cfg => { cfg.headers['x-admin-pass'] = PASS; return cfg })

  const state = { oripas: [], catalog: [], current: null, prizes: [], view: 'list' }
  const yen = n => Number(n || 0).toLocaleString('ja-JP')
  const esc = s => String(s ?? '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]))
  // 演出ランク: 0=白(ハズレ演出) 2=青 3=緑 4=赤 5=金 6=虹。あたり/ハズレの区別はランクで表現(0=ハズレ)
  const RANKS = { 0: ['白(ハズレ)', '#94a3b8'], 2: ['青', '#3b82f6'], 3: ['緑', '#10b981'], 4: ['赤', '#ef4444'], 5: ['金', '#f59e0b'], 6: ['虹', '#a855f7'] }
  const RANK_ORDER = [6, 5, 4, 3, 2, 0]
  const rankOf = r => { const n = Number(r) || 0; return n <= 1 ? 0 : Math.min(6, n) }
  const rankLabel = r => RANKS[rankOf(r)]?.[0] || '白(ハズレ)'
  const rankColor = r => RANKS[rankOf(r)]?.[1] || '#94a3b8'
  const isWinRank = r => rankOf(r) >= 2
  const pt = n => Number(n || 0).toLocaleString('ja-JP')
  const pct = (a, b) => b > 0 ? (a / b * 100) : 0
  const rankSelect = (cls, value, extra = '') => `<select class="${cls}" ${extra}>${RANK_ORDER.map(r => `<option value="${r}" ${rankOf(value) === r ? 'selected' : ''}>演出:${RANKS[r][0]}</option>`).join('')}</select>`
  // 検索・並び替えの共通ユーティリティ
  // 検索用正規化: 小文字化・全角半角統一・ひらがな→カタカナ(かな違いでもヒット)
  const norm = s => String(s ?? '').toLowerCase().normalize('NFKC').replace(/[\u3041-\u3096]/g, ch => String.fromCharCode(ch.charCodeAt(0) + 0x60))
  const SORTS = {
    new: ['登録が新しい順', (a, b) => (b.id || 0) - (a.id || 0)],
    old: ['登録が古い順', (a, b) => (a.id || 0) - (b.id || 0)],
    name: ['名前順', (a, b) => String(a.name).localeCompare(String(b.name), 'ja')],
    rank_desc: ['演出ランク 高→低', (a, b) => rankOf(b.default_rank ?? b.rank) - rankOf(a.default_rank ?? a.rank) || (b.points || 0) - (a.points || 0)],
    rank_asc: ['演出ランク 低→高', (a, b) => rankOf(a.default_rank ?? a.rank) - rankOf(b.default_rank ?? b.rank) || (a.points || 0) - (b.points || 0)],
    pt_desc: ['ポイント 高→低', (a, b) => (b.points || 0) - (a.points || 0)],
    pt_asc: ['ポイント 低→高', (a, b) => (a.points || 0) - (b.points || 0)]
  }
  const tagList = t => String(t || '').split(',').map(x => x.trim()).filter(Boolean)
  const tagsHtml = (t, cls = '') => tagList(t).map(x => `<span class="tag-chip ${cls}">${esc(x)}</span>`).join('')
  const sortSelect = (id, cur) => `<select id="${id}" class="px-3 py-2 rounded-lg border font-bold text-sm">${Object.entries(SORTS).map(([k, [l]]) => `<option value="${k}" ${cur === k ? 'selected' : ''}>${l}</option>`).join('')}</select>`
  const filterItems = (items, q, sortKey, rankFilter = 'all') => {
    const nq = norm(q).trim()
    // 検索: 空白区切りで複数語 AND。名前・タグが対象
    const words = nq.split(/\s+/).filter(Boolean)
    const hay = it => norm(it.name) + ' ' + norm(it.tags || '').replace(/,/g, ' ')
    let out = items.filter(it => (words.length === 0 || words.every(w => hay(it).includes(w))) && (rankFilter === 'all' || rankOf(it.default_rank ?? it.rank) === Number(rankFilter)))
    const fn = SORTS[sortKey]?.[1]; if (fn) out = [...out].sort(fn)
    return out
  }
  const STATUS = { draft: ['下書き', 'bg-slate-200 text-slate-700'], published: ['公開中', 'bg-emerald-100 text-emerald-700'], hidden: ['非公開', 'bg-amber-100 text-amber-700'], finished: ['完売', 'bg-red-100 text-red-700'] }

  function toast(text, isErr = false) {
    const t = document.createElement('div')
    t.className = `fixed top-6 left-1/2 -translate-x-1/2 z-[99] px-6 py-3 rounded-xl font-bold text-white shadow-2xl ${isErr ? 'bg-red-600' : 'bg-emerald-600'}`
    t.textContent = text
    document.body.appendChild(t)
    setTimeout(() => t.remove(), 2800)
  }
  const errMsg = e => e.response?.data?.error || 'エラーが発生しました'

  // ---------- キリ番賞(サーバーと同じ判定) ----------
  // type='at': 指定口数に達したら / type='every': from〜until の範囲で every口ごと(anchor='zero'=倍数, 'from'=開始口数から数える)
  const kiriParse = v => { if (Array.isArray(v)) return v; try { const a = JSON.parse(v || '[]'); return Array.isArray(a) ? a : [] } catch (e) { return [] } }
  const kiriNewId = () => 'r' + Math.random().toString(36).slice(2, 12)
  const kiriNum = v => (v === '' || v === null || v === undefined || !Number.isFinite(Number(v)) || Number(v) < 1) ? null : Math.floor(Number(v))
  const kiriCounts = v => [...new Set(String(Array.isArray(v) ? v.join(',') : (v ?? '')).split(/[,、\s]+/).map(x => Math.floor(Number(x))).filter(x => Number.isFinite(x) && x >= 1))].sort((a, b) => a - b)
  function kiriHits(rule, lo, hi) {
    const out = []
    if (hi < lo) return out
    if (rule.type === 'every') {
      const n = kiriNum(rule.every); if (!n) return out
      const from = kiriNum(rule.from), until = kiriNum(rule.until)
      const b = Math.min(hi, until ?? hi)
      if (rule.anchor === 'from' && from) { const a = Math.max(lo, from + n); for (let c = from + Math.ceil((a - from) / n) * n; c <= b; c += n) out.push(c) }
      else { const a = Math.max(lo, from ?? 1); for (let c = Math.ceil(a / n) * n; c <= b; c += n) out.push(c) }
    } else {
      for (const c of kiriCounts(rule.counts)) if (c >= lo && c <= hi) out.push(c)
    }
    return out
  }
  const kiriPreview = (rule, total) => {
    const h = kiriHits(rule, 1, total || 0)
    if (!h.length) return '<span class="text-red-500">総口数の範囲内に対象がありません</span>'
    const list = h.length <= 8 ? h.map(yen).join(', ') : `${h.slice(0, 5).map(yen).join(', ')} … ${yen(h[h.length - 1])}`
    return `対象: ${list}口目 <b class="text-amber-700">計${yen(h.length)}回</b>`
  }

  // ---------- 画像の拡大表示 / ダウンロード / まとめてzip ----------
  const safeName = s => String(s || '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/\s+/g, ' ').trim().slice(0, 60) || 'image'
  const extOf = (src, blob) => {
    const t = blob && blob.type
    if (t === 'image/png') return 'png'; if (t === 'image/webp') return 'webp'; if (t === 'image/gif') return 'gif'
    const m = /\.(png|webp|gif|jpe?g)(\?|$)/i.exec(src || ''); if (m) return m[1].toLowerCase().replace('jpeg', 'jpg')
    const d = /^data:image\/(png|webp|gif)/i.exec(src || ''); if (d) return d[1]
    return 'jpg'
  }
  const imgFilename = (p, i) => `${String(i + 1).padStart(2, '0')}_${RANKS[rankOf(p.rank)] ? RANKS[rankOf(p.rank)][0].replace('(ハズレ)', '') : ''}_${safeName(p.name)}`
  async function fetchImageBlob(src) {
    const r = await fetch(src); if (!r.ok) throw new Error(`画像の取得に失敗(${r.status})`)
    return await r.blob()
  }
  function saveBlob(blob, filename) {
    const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 5000)
  }
  // 拡大ビューア(ダウンロード / 差し替え / 閉じる)
  function imageViewer({ src, title, filename, onReplace }) {
    document.getElementById('img-viewer')?.remove()
    const m = document.createElement('div')
    m.id = 'img-viewer'
    m.className = 'fixed inset-0 z-[90] bg-black/85 flex flex-col'
    m.innerHTML = `
      <div class="flex items-center justify-between gap-3 px-4 py-3 text-white">
        <div class="font-black truncate"><i class="fas fa-image mr-2 text-indigo-300"></i>${esc(title)}</div>
        <button id="iv-close" class="w-10 h-10 rounded-full bg-white/15 hover:bg-white/30 text-xl"><i class="fas fa-xmark"></i></button>
      </div>
      <div class="flex-1 min-h-0 flex items-center justify-center p-4" id="iv-body"><img src="${src}" class="max-w-full max-h-full object-contain rounded-lg shadow-2xl bg-white" id="iv-img"></div>
      <div class="flex items-center justify-center gap-3 p-4 flex-wrap">
        <button id="iv-dl" class="px-5 py-3 rounded-xl bg-white text-slate-800 font-black"><i class="fas fa-download mr-2"></i>ダウンロード</button>
        ${onReplace ? `<button id="iv-replace" class="px-5 py-3 rounded-xl bg-amber-500 text-white font-black"><i class="fas fa-rotate mr-2"></i>画像を差し替え</button>` : ''}
        <button id="iv-close2" class="px-5 py-3 rounded-xl bg-white/15 text-white font-bold">閉じる</button>
      </div>`
    document.body.appendChild(m)
    const close = () => m.remove()
    m.querySelector('#iv-close').onclick = close; m.querySelector('#iv-close2').onclick = close
    m.querySelector('#iv-body').onclick = e => { if (e.target.id === 'iv-body') close() }
    const onKey = e => { if (e.key === 'Escape') { close(); document.removeEventListener('keydown', onKey) } }; document.addEventListener('keydown', onKey)
    m.querySelector('#iv-dl').onclick = async function () {
      if (this.dataset.busy) return; this.dataset.busy = '1'
      try { const blob = await fetchImageBlob(src); saveBlob(blob, `${filename}.${extOf(src, blob)}`) } catch (e) { toast(e.message || 'ダウンロードに失敗しました', true) }
      finally { delete this.dataset.busy }
    }
    const rp = m.querySelector('#iv-replace'); if (rp) rp.onclick = () => { close(); onReplace() }
  }
  // 指定ランク以上の景品画像を zip にまとめてダウンロード
  async function bulkDownloadImages(minRank) {
    const min = Number(minRank) || 0
    const targets = state.prizes.map((p, i) => ({ p, i })).filter(({ p }) => p.image && (min === 0 || rankOf(p.rank) >= min))
    // ラストワン賞の画像も(設定されていれば)同梱
    const lo = state.current
    if (lo.last_one_enabled && lo.last_one_image) targets.push({ p: { image: lo.last_one_image, name: lo.last_one_name }, i: -1, lastOne: true })
    if (Number(lo.kiri_enabled)) (lo.kiri_rules || []).forEach(r => { if (r.image) targets.push({ p: { image: r.image, name: r.name }, i: -1, kiri: true }) })
    if (targets.length === 0) return toast('対象の画像がありません', true)
    if (typeof JSZip === 'undefined') return toast('zipライブラリの読み込みに失敗しました。ページを再読み込みしてください', true)
    const btn = document.getElementById('img-bulk-dl'); if (btn) { btn.disabled = true; btn.classList.add('opacity-60') }
    toast(`画像 ${targets.length}枚をまとめています…`)
    try {
      const zip = new JSZip()
      const used = new Set(); let failed = 0
      await Promise.all(targets.map(async (t) => {
        const { p, i } = t
        try {
          const blob = await fetchImageBlob(p.image)
          let name = `${t.lastOne ? `ラストワン賞_${safeName(p.name)}` : t.kiri ? `キリ番賞_${safeName(p.name)}` : imgFilename(p, i)}.${extOf(p.image, blob)}`; let k = 2
          while (used.has(name)) name = name.replace(/(\.\w+)$/, `_${k++}$1`); used.add(name)
          zip.file(name, blob)
        } catch (e) { failed++ }
      }))
      const out = await zip.generateAsync({ type: 'blob' })
      const label = min === 0 ? '全景品' : `${RANKS[min][0]}以上`
      saveBlob(out, `${safeName(state.current.name || 'オリパ')}_${label}_画像_${new Date().toISOString().slice(0, 10)}.zip`)
      toast(`${targets.length - failed}枚をzipでダウンロードしました${failed ? `(${failed}枚失敗)` : ''}`)
    } catch (e) { toast('zipの作成に失敗しました: ' + (e.message || e), true) }
    finally { if (btn) { btn.disabled = false; btn.classList.remove('opacity-60') } }
  }

  // 画像 → 高画質でリサイズ → R2 にアップロードして URL を返す
  // maxW: 長辺の上限px(サムネ 2560 / 景品 1200)。quality: JPEG品質。PNG/WebP は形式を維持(透過保持)
  function loadImage(file) {
    return new Promise((res, rej) => {
      const img = new Image()
      const url = URL.createObjectURL(file)
      img.onload = () => { URL.revokeObjectURL(url); res(img) }
      img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('画像を読み込めませんでした')) }
      img.src = url
    })
  }
  async function fileToDataUrl(file, maxW = 1000, quality = 0.92) {
    if (!file) throw new Error('ファイルがありません')
    const img = await loadImage(file)
    const long = Math.max(img.naturalWidth, img.naturalHeight)
    const keepType = file.type === 'image/png' || file.type === 'image/webp'
    let blob
    if (long <= maxW && file.size <= 4 * 1024 * 1024 && (keepType || file.type === 'image/jpeg')) {
      // 十分小さい場合は再圧縮せず原本をそのまま(画質劣化ゼロ)
      blob = file
    } else {
      // 段階的に縮小して高品質なリサイズにする
      const scale = Math.min(1, maxW / long)
      let w = img.naturalWidth, h = img.naturalHeight
      let src = img
      const tw = Math.round(w * scale), th = Math.round(h * scale)
      while (w / 2 > tw) {
        const cv = document.createElement('canvas'); cv.width = Math.round(w / 2); cv.height = Math.round(h / 2)
        const ctx = cv.getContext('2d'); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'
        ctx.drawImage(src, 0, 0, cv.width, cv.height); src = cv; w = cv.width; h = cv.height
      }
      const cv = document.createElement('canvas'); cv.width = tw; cv.height = th
      const ctx = cv.getContext('2d'); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(src, 0, 0, tw, th)
      const type = keepType ? file.type : 'image/jpeg'
      blob = await new Promise(r => cv.toBlob(r, type, quality))
      if (!blob) throw new Error('画像の変換に失敗しました')
    }
    const { data } = await api.post('/api/admin/images', blob, { headers: { 'Content-Type': blob.type }, timeout: 60000 })
    return data.url
  }

  // ---------- ログイン ----------
  function renderLogin() {
    app.innerHTML = `
      <div class="min-h-screen flex items-center justify-center bg-slate-900 p-4">
        <div class="bg-white rounded-2xl shadow-2xl p-10 w-[420px] max-w-full">
          <img src="/static/logo.png" alt="トレカカフェ クラブクラブ" class="h-24 w-auto mx-auto mb-2">
          <p class="text-center text-slate-500 mb-8">オリパ設定管理画面</p>
          <input id="login-pass" type="password" inputmode="numeric" placeholder="パスワード" class="w-full h-14 rounded-xl border-2 border-slate-300 text-center text-2xl tracking-[.4em] mb-4 focus:border-emerald-500 outline-none">
          <button id="login-btn" class="w-full py-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-lg">ログイン</button>
          <p class="text-center text-xs text-slate-400 mt-4">お客様用画面は <a href="/" class="text-emerald-600 underline">こちら</a></p>
        </div>
      </div>`
    const doLogin = async () => {
      const p = document.getElementById('login-pass').value
      const { data } = await axios.post('/api/auth/verify', { password: p, scope: 'admin' })
      if (!data.ok) return toast('パスワードが違います', true)
      PASS = p
      sessionStorage.setItem('admin_pass', p)
      loadList()
    }
    document.getElementById('login-btn').onclick = doLogin
    document.getElementById('login-pass').onkeydown = e => { if (e.key === 'Enter') doLogin() }
  }

  // ---------- レイアウト ----------
  function layout(inner, active) {
    const tabs = [['list', 'fa-boxes-stacked', 'オリパ管理'], ['catalog', 'fa-images', '景品リスト'], ['fxlist', 'fa-film', '演出動画'], ['history', 'fa-clock-rotate-left', '抽選履歴'], ['settings', 'fa-gear', '設定']]
    return `
      <div class="min-h-screen bg-slate-100">
        <header class="bg-slate-900 text-white sticky top-0 z-40">
          <div class="max-w-7xl mx-auto flex items-center justify-between px-6 py-3 flex-wrap gap-2">
            <h1 class="flex items-center gap-3"><span class="bg-white rounded-lg px-2 py-1 flex items-center"><img src="/static/logo.png" alt="トレカカフェ クラブクラブ" class="h-9 w-auto"></span><span class="font-black text-lg">管理</span></h1>
            <nav class="flex gap-1">${tabs.map(([id, ic, label]) =>
              `<button class="nav-tab px-4 py-2 rounded-lg font-bold text-sm ${active === id ? 'bg-emerald-600' : 'hover:bg-slate-700'}" data-v="${id}"><i class="fas ${ic} mr-1"></i>${label}</button>`).join('')}
              <a href="/" target="_blank" class="px-4 py-2 rounded-lg font-bold text-sm bg-amber-500 text-slate-900 hover:bg-amber-400"><i class="fas fa-tv mr-1"></i>実施画面</a>
            </nav>
          </div>
        </header>
        <main class="max-w-7xl mx-auto p-6">${inner}</main>
      </div>`
  }
  function bindNav() {
    app.querySelectorAll('.nav-tab').forEach(b => b.onclick = () => {
      const v = b.dataset.v
      if (v === 'list') loadList()
      else if (v === 'catalog') loadCatalog()
      else if (v === 'fxlist') loadFxVideos()
      else if (v === 'history') loadHistory()
      else if (v === 'settings') renderSettings()
    })
  }

  // ---------- オリパ一覧 ----------
  async function loadList() {
    try {
      const { data } = await api.get('/api/admin/oripas')
      state.oripas = data.oripas
    } catch (e) { if (e.response?.status === 401) return renderLogin(); return toast(errMsg(e), true) }
    renderList()
  }
  function renderList() {
    state.view = 'list'
    app.innerHTML = layout(`
      <div class="flex items-center justify-between mb-6">
        <h2 class="text-2xl font-black">オリパ管理</h2>
        <button id="new-btn" class="px-6 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black"><i class="fas fa-plus mr-2"></i>新規オリパ作成</button>
      </div>
      <div class="grid md:grid-cols-2 lg:grid-cols-3 gap-5">
        ${state.oripas.length === 0 ? '<p class="text-slate-500 col-span-3">オリパがまだありません。「新規オリパ作成」から始めましょう。</p>' : ''}
        ${state.oripas.map(o => {
          const [sl, sc] = STATUS[o.status]
          const remain = o.total_tickets - o.drawn_count
          return `<div class="bg-white rounded-2xl shadow overflow-hidden border border-slate-200">
            <div class="aspect-video bg-slate-200 relative">
              ${o.thumbnail ? `<img src="${o.thumbnail}" class="w-full h-full object-cover">` : '<div class="w-full h-full flex items-center justify-center text-slate-400 text-3xl"><i class="fas fa-image"></i></div>'}
              <span class="absolute top-2 left-2 px-3 py-1 rounded-full text-xs font-black ${sc}">${sl}</span>
            </div>
            <div class="p-4">
              <h3 class="font-bold text-lg truncate">${esc(o.name)}</h3>
              <div class="text-sm text-slate-500 mt-1">¥${yen(o.price_per_ticket)}/口|全${yen(o.total_tickets)}口</div>
              <div class="mt-2 text-sm font-bold ${remain === 0 ? 'text-red-600' : 'text-emerald-600'}">${yen(o.drawn_count)}口 消化/残り ${yen(remain)}口${o.last_one_enabled ? ` <span class="ml-2 px-1.5 py-0.5 rounded text-[10px] ${o.last_one_session_id ? 'bg-slate-200 text-slate-500' : 'bg-fuchsia-100 text-fuchsia-700'}"><i class="fas fa-flag-checkered mr-0.5"></i>ラストワン${o.last_one_session_id ? '済' : ''}</span>` : ''}${Number(o.kiri_enabled) ? ` <span class="ml-1 px-1.5 py-0.5 rounded text-[10px] bg-amber-100 text-amber-700"><i class="fas fa-bullseye mr-0.5"></i>キリ番</span>` : ''}${o.fx_mode === 'dq' ? ` <span class="ml-1 px-1.5 py-0.5 rounded text-[10px] bg-indigo-100 text-indigo-700"><i class="fas fa-dragon mr-0.5"></i>ドパクエ</span>` : ''}</div>
              <div class="h-2 rounded-full bg-slate-200 mt-1.5 overflow-hidden"><div class="h-full bg-emerald-500" style="width:${o.total_tickets ? (o.drawn_count / o.total_tickets * 100) : 0}%"></div></div>
              <div class="flex gap-2 mt-4 flex-wrap">
                <button class="edit-btn flex-1 px-3 py-2 rounded-lg bg-slate-800 text-white text-sm font-bold" data-id="${o.id}"><i class="fas fa-pen mr-1"></i>${o.status === 'draft' ? '編集' : '詳細・番号確認'}</button>
                ${o.status === 'published' ? `<button class="st-btn px-3 py-2 rounded-lg bg-amber-500 text-white text-sm font-bold" data-id="${o.id}" data-st="hidden">非公開</button>` : ''}
                ${o.status === 'hidden' ? `<button class="st-btn px-3 py-2 rounded-lg bg-emerald-600 text-white text-sm font-bold" data-id="${o.id}" data-st="published">公開</button>` : ''}
                <button class="dup-btn px-3 py-2 rounded-lg bg-indigo-100 text-indigo-700 text-sm font-bold" data-id="${o.id}" title="このオリパを複製(下書きとして作成)"><i class="fas fa-clone mr-1"></i>複製</button>
                <button class="del-btn px-3 py-2 rounded-lg bg-red-100 text-red-600 text-sm font-bold" data-id="${o.id}"><i class="fas fa-trash"></i></button>
              </div>
            </div>
          </div>`
        }).join('')}
      </div>`, 'list')
    bindNav()
    document.getElementById('new-btn').onclick = () => openEditor(null)
    app.querySelectorAll('.edit-btn').forEach(b => b.onclick = () => openEditor(Number(b.dataset.id)))
    app.querySelectorAll('.st-btn').forEach(b => b.onclick = async () => {
      try { await api.post(`/api/admin/oripas/${b.dataset.id}/status`, { status: b.dataset.st }); toast('ステータスを変更しました'); loadList() } catch (e) { toast(errMsg(e), true) }
    })
    app.querySelectorAll('.dup-btn').forEach(b => b.onclick = async () => {
      const src = state.oripas.find(x => x.id === Number(b.dataset.id))
      const name = prompt('複製後のオリパ名を入力してください', `${src?.name || ''} のコピー`)
      if (name === null) return
      try {
        const { data } = await api.post(`/api/admin/oripas/${b.dataset.id}/duplicate`, { name: name.trim() || undefined })
        toast('複製しました(下書き)。内容を確認して公開してください')
        const { data: l } = await api.get('/api/admin/oripas'); state.oripas = l.oripas
        openEditor(data.id)
      } catch (e) { toast(errMsg(e), true) }
    })
    app.querySelectorAll('.del-btn').forEach(b => b.onclick = async () => {
      if (!confirm('このオリパを完全に削除しますか?(抽選データも消えます)')) return
      try { await api.delete(`/api/admin/oripas/${b.dataset.id}`); toast('削除しました'); loadList() } catch (e) { toast(errMsg(e), true) }
    })
  }

  // ---------- オリパ編集 ----------
  async function openEditor(id) {
    await ensureCatalog()
    if (id) {
      const o = state.oripas.find(x => x.id === id)
      const { data } = await api.get(`/api/admin/oripas/${id}/prizes`)
      state.current = { ...o, kiri_rules: kiriParse(o.kiri_rules) }
      state.kiriAwards = null
      if (o.status !== 'draft' && o.kiri_enabled) { try { const r = await api.get(`/api/admin/oripas/${id}/kiri-awards`); state.kiriAwards = r.data.awards } catch (e) { } }
      state.prizes = data.prizes.map(p => ({ kind: p.kind, name: p.name, image: p.image, rank: rankOf(p.rank), quantity: p.quantity, drawn: p.drawn, points: p.points || 0, tags: p.tags || '', exchangeable: p.exchangeable ?? 1 }))
    } else {
      state.current = { id: null, name: '', thumbnail: null, price_per_ticket: 500, total_tickets: 100, status: 'draft', drawn_count: 0, last_one_enabled: 0, last_one_name: '', last_one_image: null, last_one_points: 0, last_one_exchangeable: 1, kiri_enabled: 0, kiri_rules: [], fx_mode: 'video' }
      state.kiriAwards = null
      state.prizes = []
    }
    renderEditor()
  }
  async function ensureCatalog() {
    const { data } = await api.get('/api/admin/catalog')
    state.catalog = data.items
  }

  function prizeRow(p, i, editable, total) {
    const isWin = isWinRank(p.rank)
    const c = rankColor(p.rank)
    const subtotal = (Number(p.points) || 0) * (Number(p.quantity) || 0)
    const ex = p.exchangeable === undefined || p.exchangeable === null ? true : !!Number(p.exchangeable)
    // 1行目: [並替] [画像] [景品名 ...........] [演出] [pt] [口数] [小計]   / 2行目: [タグ] [交換可否] [操作]
    return `<div class="prize-row rounded-xl border bg-white ${isWin ? 'border-amber-200' : 'border-slate-200'} p-2.5" data-i="${i}" draggable="${editable ? 'true' : 'false'}" style="border-left:5px solid ${c}">
      <div class="flex items-center gap-2 min-w-0">
        ${editable ? `<div class="drag-handle shrink-0 w-6 h-12 flex items-center justify-center text-slate-300 hover:text-slate-500 cursor-grab select-none" title="ドラッグで並び替え"><i class="fas fa-grip-vertical"></i></div>
        <div class="flex flex-col shrink-0 gap-0.5">
          <button class="p-up w-6 h-5 rounded bg-slate-100 hover:bg-slate-200 text-slate-600 text-[10px] ${i === 0 ? 'opacity-30 pointer-events-none' : ''}" title="上へ"><i class="fas fa-chevron-up"></i></button>
          <button class="p-down w-6 h-5 rounded bg-slate-100 hover:bg-slate-200 text-slate-600 text-[10px] ${i === state.prizes.length - 1 ? 'opacity-30 pointer-events-none' : ''}" title="下へ"><i class="fas fa-chevron-down"></i></button>
        </div>` : `<span class="shrink-0 w-6 text-center text-xs text-slate-400 font-bold">${i + 1}</span>`}
        <div class="w-12 h-12 rounded-lg bg-slate-100 border overflow-hidden shrink-0 relative">
          ${p.image
            ? `<button type="button" class="p-img-view w-full h-full block cursor-zoom-in" title="タップで拡大・ダウンロード・差し替え"><img src="${p.image}" class="w-full h-full object-cover"><span class="absolute bottom-0 inset-x-0 text-[9px] bg-black/60 text-white text-center leading-tight"><i class="fas fa-magnifying-glass-plus"></i></span></button><input type="file" accept="image/*" class="p-img hidden">`
            : editable
              ? `<label class="absolute inset-0 cursor-pointer hover:bg-black/20 flex flex-col items-center justify-center text-slate-400"><i class="fas fa-image"></i><input type="file" accept="image/*" class="p-img hidden"><span class="text-[9px] bg-black/60 text-white w-full text-center absolute bottom-0">画像</span></label>`
              : `<div class="w-full h-full flex items-center justify-center text-slate-300"><i class="fas fa-image"></i></div>`}
        </div>
        <input type="text" class="p-name flex-1 min-w-0 px-3 py-2 rounded-lg border border-slate-300 font-bold" value="${esc(p.name)}" placeholder="景品名" ${editable ? '' : 'disabled'}>
        ${rankSelect('p-rank shrink-0 w-[126px] px-1.5 py-2 rounded-lg border border-slate-300 font-bold text-sm', p.rank, editable ? `style="color:${c}"` : `disabled style="color:${c}"`)}
        <div class="flex items-center border border-slate-300 rounded-lg overflow-hidden shrink-0 w-[112px]" title="ポイント(1pt=1円換算)">
          <input type="number" min="0" class="p-pts flex-1 min-w-0 px-2 py-2 text-right font-bold outline-none" value="${p.points || 0}" ${editable ? '' : 'disabled'}>
          <span class="text-[11px] text-slate-500 font-bold px-1.5 bg-slate-50 border-l self-stretch flex items-center">pt</span>
        </div>
        <div class="flex items-center border border-slate-300 rounded-lg overflow-hidden shrink-0 w-[96px]">
          <input type="number" min="0" class="p-qty flex-1 min-w-0 px-2 py-2 text-right font-bold outline-none" value="${p.quantity}" ${editable ? '' : 'disabled'}>
          <span class="text-[11px] text-slate-500 font-bold px-1.5 bg-slate-50 border-l self-stretch flex items-center">口</span>
        </div>
        <div class="shrink-0 w-[104px] text-right leading-tight">
          <div class="p-sub text-sm font-black text-slate-700">${pt(subtotal)}<span class="text-[10px] text-slate-400">pt</span></div>
          <div class="p-rate text-[10px] text-slate-400">${total ? pct(Number(p.quantity) || 0, total).toFixed(2) + '%' : ''}${!editable && p.drawn !== undefined ? ` <span class="font-bold ${p.quantity - p.drawn === 0 ? 'text-red-500' : 'text-emerald-600'}">残${p.quantity - p.drawn}</span>` : ''}</div>
        </div>
      </div>
      <div class="flex items-center gap-2 mt-1.5 ${editable ? 'pl-[68px]' : 'pl-[80px]'} min-w-0">
        ${editable ? `<input type="text" class="p-tags flex-1 min-w-0 px-2 py-1 rounded-md border border-slate-200 text-[11px] text-slate-600" value="${esc(tagList(p.tags).join(', '))}" placeholder="タグ(カンマ区切り 例: ポケカ, SAR)">` : `<div class="flex-1 min-w-0 flex flex-wrap gap-1">${tagsHtml(p.tags)}</div>`}
        <label class="p-ex-label shrink-0 flex items-center gap-1.5 px-2 py-1 rounded-md border text-[11px] font-bold cursor-pointer select-none ${ex ? 'bg-emerald-50 border-emerald-300 text-emerald-700' : 'bg-slate-100 border-slate-200 text-slate-400'}" title="ポイント交換の可否">
          <input type="checkbox" class="p-ex accent-emerald-600" ${ex ? 'checked' : ''} ${editable ? '' : 'disabled'}><i class="fas fa-right-left"></i>${ex ? 'ポイント交換可' : 'ポイント交換不可'}
        </label>
        ${editable ? `<div class="flex gap-1 shrink-0">
          <button class="p-save w-8 h-7 rounded-md bg-indigo-100 text-indigo-600 text-xs font-bold" title="景品リストに保存"><i class="fas fa-bookmark"></i></button>
          <button class="p-dup w-8 h-7 rounded-md bg-slate-100 text-slate-600 text-xs font-bold" title="複製"><i class="fas fa-clone"></i></button>
          <button class="p-del w-8 h-7 rounded-md bg-red-100 text-red-600 text-xs font-bold" title="削除"><i class="fas fa-trash"></i></button>
        </div>` : ''}
      </div>
    </div>`
  }

  // ---------- キリ番賞 設定ボックス(ラストワン賞の直下) ----------
  function kiriRuleHtml(r, k, total) {
    const ex = Number(r.exchangeable ?? 1) === 1
    const inp = 'px-2 py-1.5 rounded-lg border border-slate-300 font-bold text-sm bg-white'
    return `<div class="kiri-rule rounded-lg border border-amber-200 bg-white p-2.5" data-k="${k}">
      <div class="flex items-center gap-2">
        <span class="shrink-0 w-6 h-6 rounded-full bg-amber-500 text-white text-[11px] font-black flex items-center justify-center">${k + 1}</span>
        <select class="kr-type flex-1 min-w-0 ${inp}">
          <option value="at" ${r.type !== 'every' ? 'selected' : ''}>指定した口数で排出</option>
          <option value="every" ${r.type === 'every' ? 'selected' : ''}>○口ごとに排出</option>
        </select>
        <button type="button" class="kr-del shrink-0 w-8 h-8 rounded-md bg-red-100 text-red-600 text-xs" title="このルールを削除"><i class="fas fa-trash"></i></button>
      </div>
      ${r.type === 'every' ? `<div class="mt-2 space-y-1.5 text-xs font-bold text-slate-600">
          <div class="flex items-center gap-1.5 flex-wrap"><input type="number" min="1" class="kr-f ${inp} w-[90px] text-right" data-f="every" value="${esc(r.every ?? '')}" placeholder="例 100"><span>口ごと</span></div>
          <div class="flex items-center gap-1.5 flex-wrap">
            <span>範囲</span><input type="number" min="1" class="kr-f ${inp} w-[84px] text-right" data-f="from" value="${esc(r.from ?? '')}" placeholder="最初"><span>口目〜</span>
            <input type="number" min="1" class="kr-f ${inp} w-[84px] text-right" data-f="until" value="${esc(r.until ?? '')}" placeholder="最後"><span>口目</span>
          </div>
          <select class="kr-f ${inp} w-full text-xs" data-f="anchor">
            <option value="zero" ${r.anchor !== 'from' ? 'selected' : ''}>数え方: 口数の倍数(例 100,200,300…)</option>
            <option value="from" ${r.anchor === 'from' ? 'selected' : ''}>数え方: 開始口数から数える(例 1000以降→1100,1200…)</option>
          </select>
        </div>`
      : `<div class="mt-2"><input type="text" class="kr-f ${inp} w-full" data-f="counts" value="${esc(kiriCounts(r.counts).join(', ') || (typeof r.counts === 'string' ? r.counts : ''))}" placeholder="口数をカンマ区切りで(例 100, 500, 777)"></div>`}
      <div class="flex gap-2 mt-2">
        <div class="w-12 h-12 rounded-lg bg-slate-50 border overflow-hidden shrink-0 relative">
          ${r.image
            ? `<button type="button" class="kr-img-view w-full h-full block cursor-zoom-in relative" title="タップで拡大・ダウンロード・差し替え"><img src="${r.image}" class="w-full h-full object-cover"></button><input type="file" accept="image/*" class="kr-img hidden">`
            : `<label class="absolute inset-0 cursor-pointer hover:bg-black/20 flex flex-col items-center justify-center text-slate-400"><i class="fas fa-image"></i><input type="file" accept="image/*" class="kr-img hidden"><span class="text-[9px] bg-black/60 text-white w-full text-center absolute bottom-0">画像</span></label>`}
        </div>
        <div class="flex-1 min-w-0 space-y-1.5">
          <input type="text" class="kr-f w-full px-2 py-1.5 rounded-lg border border-slate-300 font-bold text-sm" data-f="name" value="${esc(r.name || '')}" placeholder="キリ番賞の景品名">
          <div class="flex items-center gap-1.5">
            <div class="flex items-center border border-slate-300 rounded-lg overflow-hidden bg-white w-[110px]">
              <input type="number" min="0" class="kr-f flex-1 min-w-0 px-2 py-1 text-right font-bold text-sm outline-none" data-f="points" value="${Number(r.points) || 0}">
              <span class="text-[11px] text-slate-500 font-bold px-1.5 bg-slate-50 border-l self-stretch flex items-center">pt</span>
            </div>
            <label class="flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-bold cursor-pointer select-none ${ex ? 'bg-emerald-50 border-emerald-300 text-emerald-700' : 'bg-slate-100 border-slate-200 text-slate-400'}">
              <input type="checkbox" class="kr-ex accent-emerald-600" ${ex ? 'checked' : ''}><i class="fas fa-right-left"></i>交換${ex ? '可' : '不可'}
            </label>
          </div>
        </div>
      </div>
      <div class="kr-preview text-[10px] text-slate-500 mt-1.5 leading-snug">${kiriPreview(r, total)}</div>
    </div>`
  }
  function kiriBoxHtml(o) {
    const on = !!Number(o.kiri_enabled)
    const rules = o.kiri_rules || []
    const awards = state.kiriAwards || []
    return `<div id="kiri-box" class="mt-3 rounded-xl border ${on ? 'border-amber-300 bg-amber-50/40' : 'border-slate-200 bg-slate-50'} p-3">
      <div class="flex items-center justify-between gap-2">
        <span class="text-sm font-black text-slate-700"><i class="fas fa-bullseye mr-1 text-amber-500"></i>キリ番賞</span>
        <div class="flex rounded-lg overflow-hidden border border-slate-300 text-xs font-bold">
          <button type="button" class="kiri-toggle px-3 py-1.5 ${on ? 'bg-amber-500 text-white' : 'bg-white text-slate-500'}" data-v="1">あり</button>
          <button type="button" class="kiri-toggle px-3 py-1.5 ${!on ? 'bg-slate-700 text-white' : 'bg-white text-slate-500'}" data-v="0">なし</button>
        </div>
      </div>
      ${on ? `<div id="kiri-rules" class="space-y-2 mt-3">${rules.length ? rules.map((r, k) => kiriRuleHtml(r, k, o.total_tickets)).join('') : '<p class="text-xs text-slate-400">「ルールを追加」から条件を設定してください</p>'}</div>
        <div class="flex gap-1.5 mt-2 flex-wrap">
          <button type="button" class="kiri-add px-2.5 py-1.5 rounded-lg bg-amber-500 text-white font-bold text-xs" data-t="at"><i class="fas fa-plus mr-1"></i>指定口数ルール</button>
          <button type="button" class="kiri-add px-2.5 py-1.5 rounded-lg bg-amber-100 text-amber-800 border border-amber-300 font-bold text-xs" data-t="every"><i class="fas fa-plus mr-1"></i>○口ごとルール</button>
        </div>
        <div id="kiri-sum" class="text-[11px] font-bold text-amber-800 mt-2"></div>
        ${awards.length ? `<details class="mt-2 text-[11px]"><summary class="cursor-pointer font-bold text-slate-600"><i class="fas fa-trophy mr-1 text-amber-500"></i>達成済み ${awards.length}件</summary>
          <div class="mt-1 max-h-32 overflow-y-auto nice-scroll space-y-0.5">${awards.map(a => `<div class="flex justify-between gap-2 px-2 py-0.5 rounded bg-white border"><span class="font-bold">${yen(a.count_at)}口目</span><span class="truncate flex-1 text-right">${esc(a.name)}${a.points ? ` / ${pt(a.points)}pt` : ''}</span></div>`).join('')}</div></details>` : ''}
        <p class="text-[10px] text-slate-400 mt-2">累計の消化口数が対象の口数に達した抽選に、景品とは別枠で自動排出されます(1回の抽選で複数該当すればすべて排出)。演出には影響せず、還元金額・還元率には含まれます。複数ルールを組み合わせて「1000口までは100口ごと+1000口以降は500口ごと」なども設定できます。確定後も変更でき、達成済みの口数は再排出されません。</p>` : ''}
    </div>`
  }
  // ---------- 演出の種類(キリ番賞の直下) ----------
  // ドパドパクエストは50pt未満の景品を表示できないため、景品構成に50pt未満が1つでもあれば選べない(50ちょうどはOK)
  const DQ_MIN = 50
  const dqBlocked = () => state.prizes.filter(p => (Number(p.points) || 0) < DQ_MIN)
  function fxBoxHtml(o) {
    const bad = dqBlocked()
    const dq = o.fx_mode === 'dq' && bad.length === 0
    const btn = (v, on, label, icon, dis) => `<button type="button" class="fx-mode flex-1 px-2 py-2 font-bold text-xs ${on ? (v === 'dq' ? 'bg-indigo-600 text-white' : 'bg-slate-700 text-white') : 'bg-white text-slate-500'} ${dis ? 'opacity-40 cursor-not-allowed' : ''}" data-v="${v}" ${dis ? 'disabled' : ''}><i class="fas ${icon} mr-1"></i>${label}</button>`
    return `<div id="fx-box" class="mt-3 rounded-xl border ${dq ? 'border-indigo-300 bg-indigo-50/40' : 'border-slate-200 bg-slate-50'} p-3">
      <span class="text-sm font-black text-slate-700"><i class="fas fa-clapperboard mr-1 text-indigo-500"></i>演出</span>
      <div class="flex rounded-lg overflow-hidden border border-slate-300 mt-2 whitespace-nowrap">
        ${btn('video', !dq, '動画演出', 'fa-film', false)}${btn('dq', dq, 'ドパドパクエスト', 'fa-dragon', bad.length > 0)}
      </div>
      ${bad.length ? `<p class="text-[10px] text-red-500 font-bold mt-2"><i class="fas fa-circle-exclamation mr-1"></i>${DQ_MIN}pt未満の景品があるため、ドパドパクエストは選べません(${bad.slice(0, 3).map(p => esc(p.name || '名前なし') + ' ' + pt(p.points || 0) + 'pt').join('、')}${bad.length > 3 ? ` ほか${bad.length - 3}種` : ''})</p>`
        : `<p class="text-[10px] text-slate-400 mt-2">${dq ? 'ドパドパクエスト: 抽選の確認ボタンを押すと、実施画面の中で冒険の演出が始まり、終わると結果一覧が出ます。冒険の最後の「総合」はその回の獲得ポイント合計(ラストワン賞・キリ番賞を含む)と一致します。' : '動画演出: 最高ランクに応じた演出動画を再生します(従来どおり)。'}確定後も変更できます。</p>`}
    </div>`
  }

  // 還元計算用: キリ番賞の合計pt・回数
  function kiriTotals(o, total) {
    if (!Number(o.kiri_enabled)) return { points: 0, times: 0 }
    let points = 0, times = 0
    for (const r of o.kiri_rules || []) { const n = kiriHits(r, 1, total).length; times += n; points += n * (Number(r.points) || 0) }
    return { points, times }
  }

  function renderEditor() {
    const o = state.current
    const editable = !o.id || o.status === 'draft'
    const loLocked = !!o.last_one_session_id
    const sumQty = () => state.prizes.reduce((s, p) => s + (Number(p.quantity) || 0), 0)
    app.innerHTML = layout(`
      <button id="back-btn" class="mb-4 px-4 py-2 rounded-lg bg-white border font-bold text-sm"><i class="fas fa-arrow-left mr-1"></i>一覧へ戻る</button>
      <div class="grid lg:grid-cols-3 gap-6">
        <!-- 基本設定 -->
        <section class="bg-white rounded-2xl shadow p-6">
          <h2 class="font-black text-lg mb-4"><i class="fas fa-sliders mr-2 text-emerald-600"></i>基本設定 ${editable ? '' : '<span class="text-xs font-bold text-red-500 ml-2">確定済み(構成変更不可)</span>'}</h2>
          <label class="block mb-3"><span class="text-sm font-bold text-slate-600">オリパ名</span>
            <input id="o-name" type="text" class="w-full mt-1 px-3 py-2.5 rounded-lg border border-slate-300" value="${esc(o.name)}" placeholder="例:ポケカ1万円オリパ"></label>
          <label class="block mb-3"><span class="text-sm font-bold text-slate-600">サムネイル画像(16:9推奨)</span>
            <div class="mt-1 aspect-video rounded-xl border-2 border-dashed border-slate-300 overflow-hidden relative bg-slate-50">
              ${o.thumbnail ? `<img id="thumb-view" src="${o.thumbnail}" class="w-full h-full object-cover">` : `<div id="thumb-view" class="w-full h-full flex items-center justify-center text-slate-400"><i class="fas fa-cloud-arrow-up text-3xl"></i></div>`}
              <label class="absolute inset-0 cursor-pointer"><input id="o-thumb" type="file" accept="image/*" class="hidden"></label>
            </div></label>
          <div class="grid grid-cols-2 gap-3">
            <label><span class="text-sm font-bold text-slate-600">1口あたり金額(円)</span>
              <input id="o-price" type="number" min="0" class="w-full mt-1 px-3 py-2.5 rounded-lg border border-slate-300 text-right font-bold" value="${o.price_per_ticket}"></label>
            <label><span class="text-sm font-bold text-slate-600">総口数(最大100,000)</span>
              <input id="o-total" type="number" min="1" max="100000" class="w-full mt-1 px-3 py-2.5 rounded-lg border border-slate-300 text-right font-bold" value="${o.total_tickets}" ${editable ? '' : 'disabled'}></label>
          </div>
          <!-- ラストワン賞 -->
          <div id="lo-box" class="mt-4 rounded-xl border ${o.last_one_enabled ? 'border-fuchsia-300 bg-fuchsia-50/40' : 'border-slate-200 bg-slate-50'} p-3">
            <div class="flex items-center justify-between gap-2">
              <span class="text-sm font-black text-slate-700"><i class="fas fa-flag-checkered mr-1 text-fuchsia-600"></i>ラストワン賞</span>
              <div class="flex rounded-lg overflow-hidden border border-slate-300 text-xs font-bold">
                <button type="button" class="lo-toggle px-3 py-1.5 ${o.last_one_enabled ? 'bg-fuchsia-600 text-white' : 'bg-white text-slate-500'}" data-v="1" ${loLocked ? 'disabled' : ''}>あり</button>
                <button type="button" class="lo-toggle px-3 py-1.5 ${!o.last_one_enabled ? 'bg-slate-700 text-white' : 'bg-white text-slate-500'}" data-v="0" ${loLocked ? 'disabled' : ''}>なし</button>
              </div>
            </div>
            ${o.last_one_enabled ? `<div class="flex gap-2 mt-3">
              <div class="w-16 h-16 rounded-lg bg-white border overflow-hidden shrink-0 relative">
                ${o.last_one_image
                  ? `<button type="button" id="lo-img-view" class="w-full h-full block cursor-zoom-in relative" title="タップで拡大・ダウンロード・差し替え"><img src="${o.last_one_image}" class="w-full h-full object-cover"><span class="absolute bottom-0 inset-x-0 text-[9px] bg-black/60 text-white text-center leading-tight"><i class="fas fa-magnifying-glass-plus"></i></span></button>${loLocked ? '' : '<input id="lo-img" type="file" accept="image/*" class="hidden">'}`
                  : loLocked
                    ? `<div id="lo-img-view" class="w-full h-full flex items-center justify-center text-slate-300"><i class="fas fa-image"></i></div>`
                    : `<label id="lo-img-view" class="absolute inset-0 cursor-pointer hover:bg-black/20 flex flex-col items-center justify-center text-slate-400"><i class="fas fa-image"></i><input id="lo-img" type="file" accept="image/*" class="hidden"><span class="text-[9px] bg-black/60 text-white w-full text-center absolute bottom-0">画像</span></label>`}
              </div>
              <div class="flex-1 min-w-0 space-y-2">
                <input id="lo-name" type="text" class="w-full px-3 py-2 rounded-lg border border-slate-300 font-bold text-sm" value="${esc(o.last_one_name || '')}" placeholder="ラストワン賞の景品名" ${loLocked ? 'disabled' : ''}>
                <div class="flex items-center gap-2">
                  <div class="flex items-center border border-slate-300 rounded-lg overflow-hidden bg-white w-[130px]">
                    <input id="lo-pts" type="number" min="0" class="flex-1 min-w-0 px-2 py-1.5 text-right font-bold text-sm outline-none" value="${o.last_one_points || 0}" ${loLocked ? 'disabled' : ''}>
                    <span class="text-[11px] text-slate-500 font-bold px-1.5 bg-slate-50 border-l self-stretch flex items-center">pt</span>
                  </div>
                  <label class="flex items-center gap-1.5 px-2 py-1.5 rounded-md border text-[11px] font-bold cursor-pointer select-none ${Number(o.last_one_exchangeable ?? 1) ? 'bg-emerald-50 border-emerald-300 text-emerald-700' : 'bg-slate-100 border-slate-200 text-slate-400'}">
                    <input id="lo-ex" type="checkbox" class="accent-emerald-600" ${Number(o.last_one_exchangeable ?? 1) ? 'checked' : ''} ${loLocked ? 'disabled' : ''}><i class="fas fa-right-left"></i>交換${Number(o.last_one_exchangeable ?? 1) ? '可' : '不可'}
                  </label>
                </div>
              </div>
            </div>
            <p class="text-[10px] text-slate-400 mt-2">最後の1口を引いた方に景品とは別枠で渡されます。演出には影響しませんが、還元金額・還元率には含まれます。${loLocked ? '<span class="text-fuchsia-600 font-bold ml-1">すでに確定・渡済みです。</span>' : '確定後も引き切るまでは変更できます。'}</p>` : ''}
          </div>
          ${kiriBoxHtml(o)}
          ${fxBoxHtml(o)}
          <button id="save-basic" class="w-full mt-5 py-3 rounded-xl bg-slate-800 text-white font-black"><i class="fas fa-floppy-disk mr-2"></i>基本設定を保存</button>
          ${o.id && editable ? `<button id="publish-btn" class="w-full mt-3 py-3.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 text-white font-black text-lg"><i class="fas fa-rocket mr-2"></i>設定完了(番号を確定して公開)</button>
          <p class="text-xs text-slate-400 mt-2">※確定すると全番号にランダムで景品が割り振られ、以後変更できません。</p>` : ''}
          ${o.id && !editable ? `<button id="numbers-btn" class="w-full mt-3 py-3 rounded-xl bg-indigo-600 text-white font-black"><i class="fas fa-table-list mr-2"></i>番号割当・消化状況を確認</button>` : ''}
        </section>
        <!-- 景品構成 -->
        <section class="bg-white rounded-2xl shadow p-6 lg:col-span-2">
          <div class="flex items-center justify-between mb-3 flex-wrap gap-2">
            <h2 class="font-black text-lg"><i class="fas fa-gift mr-2 text-amber-500"></i>景品構成 <span class="text-xs text-slate-400 font-bold ml-1">${state.prizes.length}種</span></h2>
            <div id="qty-check" class="text-sm font-black"></div>
          </div>
          <!-- 還元率 -->
          <div id="payout-box" class="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4"></div>
          ${editable ? `<div class="flex gap-2 mb-3 flex-wrap items-center">
            <button id="add-prize" class="px-4 py-2 rounded-lg bg-amber-500 text-white font-bold text-sm"><i class="fas fa-plus mr-1"></i>景品を追加</button>
            <button id="add-from-catalog" class="px-4 py-2 rounded-lg bg-indigo-600 text-white font-bold text-sm"><i class="fas fa-book-open mr-1"></i>景品リストから追加</button>
            <span class="text-slate-300">|</span>
            <span class="text-xs text-slate-500 font-bold">並び替え:</span>
            <select id="prize-sort" class="px-2 py-1.5 rounded-lg border font-bold text-xs">
              <option value="">選択…</option>
              <option value="rank_desc">演出ランク 高→低</option><option value="rank_asc">演出ランク 低→高</option>
              <option value="pt_desc">ポイント 高→低</option><option value="pt_asc">ポイント 低→高</option>
              <option value="qty_desc">口数 多→少</option><option value="qty_asc">口数 少→多</option>
              <option value="name">名前順</option>
            </select>
            <span class="text-xs text-slate-400 ml-auto"><i class="fas fa-grip-vertical mr-1"></i>左端をドラッグ、または▲▼で自由に並び替え(この順序が実施画面の表示順になります)</span>
          </div>` : ''}
          ${state.prizes.some(p => p.image) || (o.last_one_enabled && o.last_one_image) ? `<div class="flex items-center gap-2 mb-3 flex-wrap text-sm">
            <span class="font-bold text-slate-600"><i class="fas fa-images mr-1 text-indigo-500"></i>画像をまとめてダウンロード:</span>
            <select id="img-bulk-rank" class="px-2 py-1.5 rounded-lg border font-bold text-xs">
              ${[6, 5, 4, 3, 2].map(r => `<option value="${r}" ${r === 2 ? 'selected' : ''}>${RANKS[r][0]}以上</option>`).join('')}
              <option value="0">すべて(ハズレ含む)</option>
            </select>
            <button id="img-bulk-dl" class="px-3 py-1.5 rounded-lg bg-indigo-600 text-white font-bold text-xs"><i class="fas fa-file-zipper mr-1"></i>zipでダウンロード</button>
            <span class="text-[11px] text-slate-400">タップで画像を拡大。拡大画面からダウンロード・差し替えができます。ラストワン賞の画像も同梱されます</span>
          </div>` : ''}
          <div class="flex items-center gap-2 px-2.5 text-[10px] text-slate-400 font-bold">
            <span class="${editable ? 'w-[68px]' : 'w-[80px]'} shrink-0">${editable ? '並替 / 画像' : '# / 画像'}</span><span class="flex-1 min-w-0">景品名</span><span class="shrink-0 w-[126px]">演出</span><span class="shrink-0 w-[112px]">ポイント</span><span class="shrink-0 w-[96px]">口数</span><span class="shrink-0 w-[104px] text-right">小計 / 出現率</span>
          </div>
          <div id="prize-list" class="space-y-2 max-h-[48vh] overflow-y-auto nice-scroll pr-1 mt-1">
            ${state.prizes.length === 0 ? '<p class="text-slate-400 text-sm p-2">景品を追加してください(種類数は自由。演出「白」=ハズレ扱い)</p>' : state.prizes.map((p, i) => prizeRow(p, i, editable, o.total_tickets)).join('')}
          </div>
          ${editable && o.id ? `<button id="save-prizes" class="w-full mt-4 py-3 rounded-xl bg-amber-500 text-white font-black"><i class="fas fa-floppy-disk mr-2"></i>景品構成を保存</button>` : ''}
        </section>
      </div>`, 'list')
    bindNav()
    document.getElementById('back-btn').onclick = loadList

    const updateQtyCheck = () => {
      const total = Number(document.getElementById('o-total').value) || 0
      const price = Number(document.getElementById('o-price').value) || 0
      const sum = sumQty()
      const el = document.getElementById('qty-check')
      el.innerHTML = `合計 <span class="${sum === total ? 'text-emerald-600' : 'text-red-500'}">${yen(sum)}</span> / 総口数 ${yen(total)} 口 ${sum === total ? '✔' : '(一致が必要)'}`
      el.className = `text-sm font-black ${sum === total ? 'text-emerald-600' : 'text-red-500'}`
      // 還元金額・還元率(1pt = 1円換算)
      const sales = price * total
      const loEl = document.getElementById('lo-pts')
      const loPts = state.current.last_one_enabled ? (Number(loEl ? loEl.value : state.current.last_one_points) || 0) : 0
      const kt = kiriTotals(state.current, total)
      const kiriPts = kt.points
      const payout = state.prizes.reduce((a, p) => a + (Number(p.points) || 0) * (Number(p.quantity) || 0), 0) + loPts + kiriPts
      const ks = document.getElementById('kiri-sum'); if (ks) ks.innerHTML = kt.times ? `合計 ${yen(kt.times)}回排出予定 / ${pt(kiriPts)}pt` : ''
      app.querySelectorAll('.kiri-rule').forEach(el => { const r = (state.current.kiri_rules || [])[Number(el.dataset.k)]; const pv = el.querySelector('.kr-preview'); if (r && pv) pv.innerHTML = kiriPreview(r, total) })
      const rate = pct(payout, sales)
      const winQty = state.prizes.filter(p => isWinRank(p.rank)).reduce((a, p) => a + (Number(p.quantity) || 0), 0)
      const rateColor = rate > 100 ? 'text-red-600' : rate >= 80 ? 'text-amber-600' : 'text-emerald-600'
      document.getElementById('payout-box').innerHTML = `
        <div class="rounded-xl bg-slate-50 border p-3"><div class="text-[11px] text-slate-500 font-bold">売上想定(金額×口数)</div><div class="text-lg font-black">¥${yen(sales)}</div></div>
        <div class="rounded-xl bg-slate-50 border p-3"><div class="text-[11px] text-slate-500 font-bold">還元金額(Σ pt×口数${loPts ? '+ラストワン' : ''}${kiriPts ? '+キリ番' : ''})</div><div class="text-lg font-black">${pt(payout)}<span class="text-xs text-slate-400 ml-1">pt</span></div>${loPts ? `<div class="text-[10px] text-fuchsia-600 font-bold">うちラストワン ${pt(loPts)}pt</div>` : ''}${kiriPts ? `<div class="text-[10px] text-amber-600 font-bold">うちキリ番 ${pt(kiriPts)}pt</div>` : ''}</div>
        <div class="rounded-xl border p-3 ${rate > 100 ? 'bg-red-50 border-red-300' : 'bg-slate-50'}"><div class="text-[11px] text-slate-500 font-bold">還元率</div><div class="text-lg font-black ${rateColor}">${sales ? rate.toFixed(1) : '－'}<span class="text-xs ml-0.5">%</span></div>${rate > 100 ? '<div class="text-[10px] text-red-600 font-bold">売上を超えています</div>' : ''}</div>
        <div class="rounded-xl bg-slate-50 border p-3"><div class="text-[11px] text-slate-500 font-bold">あたり率(演出青以上)</div><div class="text-lg font-black">${total ? pct(winQty, total).toFixed(2) : '－'}<span class="text-xs ml-0.5">%</span><span class="text-xs text-slate-400 ml-1">${yen(winQty)}口</span></div></div>`
      // 各行の小計・出現率
      app.querySelectorAll('.prize-row').forEach(row => {
        const p = state.prizes[Number(row.dataset.i)]; if (!p) return
        const sub = row.querySelector('.p-sub'); if (sub) sub.textContent = `${pt((Number(p.points) || 0) * (Number(p.quantity) || 0))}pt`
        const rt = row.querySelector('.p-rate'); if (rt) rt.textContent = total ? `${pct(Number(p.quantity) || 0, total).toFixed(2)}%` : ''
      })
    }
    updateQtyCheck()
    document.getElementById('o-total').oninput = updateQtyCheck
    document.getElementById('o-price').oninput = updateQtyCheck

    // ラストワン賞
    const syncLastOne = () => {
      const n = document.getElementById('lo-name'); if (n) state.current.last_one_name = n.value
      const p = document.getElementById('lo-pts'); if (p) state.current.last_one_points = Number(p.value) || 0
      const x = document.getElementById('lo-ex'); if (x) state.current.last_one_exchangeable = x.checked ? 1 : 0
    }
    app.querySelectorAll('.lo-toggle').forEach(b => b.onclick = () => { syncLastOne(); state.current.last_one_enabled = Number(b.dataset.v); keepBasicInputs(); renderEditor() })
    const loPtsEl = document.getElementById('lo-pts'); if (loPtsEl) loPtsEl.oninput = updateQtyCheck
    const loEx = document.getElementById('lo-ex'); if (loEx) loEx.onchange = () => { syncLastOne(); keepBasicInputs(); renderEditor() }
    const loImg = document.getElementById('lo-img')
    if (loImg) loImg.onchange = async e => {
      if (!e.target.files[0]) return
      toast('画像をアップロード中…')
      try { state.current.last_one_image = await fileToDataUrl(e.target.files[0], 1200) } catch (err) { return toast(errMsg(err), true) }
      syncLastOne(); keepBasicInputs(); renderEditor()  // ビューア付きサムネに切替
    }
    // ラストワン画像の拡大・ダウンロード・差し替え(渡済みロック時は拡大・ダウンロードのみ)
    const loView = document.getElementById('lo-img-view')
    if (loView && loView.tagName === 'BUTTON' && state.current.last_one_image) {
      loView.onclick = () => imageViewer({
        src: state.current.last_one_image,
        title: `ラストワン賞: ${state.current.last_one_name || document.getElementById('lo-name')?.value || ''}`,
        filename: `ラストワン賞_${safeName(state.current.last_one_name || document.getElementById('lo-name')?.value || '')}`,
        onReplace: loImg ? () => loImg.click() : null
      })
    }
    // 再描画前に未保存の基本入力をstateに退避
    function keepBasicInputs() {
      state.current.name = document.getElementById('o-name').value
      state.current.price_per_ticket = Number(document.getElementById('o-price').value) || 0
      state.current.total_tickets = Number(document.getElementById('o-total').value) || 0
    }

    // 演出の種類
    app.querySelectorAll('.fx-mode').forEach(b => b.onclick = () => {
      if (b.disabled) return
      state.current.fx_mode = b.dataset.v
      keepBasicInputs(); syncLastOne(); renderEditor()
    })

    // キリ番賞
    const kiriRules = () => (state.current.kiri_rules = state.current.kiri_rules || [])
    const kiriRerender = () => { keepBasicInputs(); syncLastOne(); renderEditor() }
    app.querySelectorAll('.kiri-toggle').forEach(b => b.onclick = () => {
      state.current.kiri_enabled = Number(b.dataset.v)
      if (state.current.kiri_enabled && kiriRules().length === 0) kiriRules().push({ id: kiriNewId(), type: 'at', counts: '', name: '', image: null, points: 0, exchangeable: 1 })
      kiriRerender()
    })
    app.querySelectorAll('.kiri-add').forEach(b => b.onclick = () => {
      kiriRules().push(b.dataset.t === 'every'
        ? { id: kiriNewId(), type: 'every', every: '', from: '', until: '', anchor: 'zero', name: '', image: null, points: 0, exchangeable: 1 }
        : { id: kiriNewId(), type: 'at', counts: '', name: '', image: null, points: 0, exchangeable: 1 })
      kiriRerender()
    })
    app.querySelectorAll('.kiri-rule').forEach(el => {
      const k = Number(el.dataset.k); const r = kiriRules()[k]; if (!r) return
      el.querySelectorAll('.kr-f').forEach(inp => {
        const f = inp.dataset.f
        const apply = () => { r[f] = f === 'points' ? Math.max(0, Number(inp.value) || 0) : inp.value; updateQtyCheck() }
        inp.oninput = apply; inp.onchange = apply
      })
      el.querySelector('.kr-type').onchange = e => { r.type = e.target.value; if (r.type === 'every' && !r.anchor) r.anchor = 'zero'; kiriRerender() }
      el.querySelector('.kr-del').onclick = () => { if (!confirm(`キリ番賞 ルール${k + 1} を削除しますか?`)) return; kiriRules().splice(k, 1); kiriRerender() }
      el.querySelector('.kr-ex').onchange = e => { r.exchangeable = e.target.checked ? 1 : 0; kiriRerender() }
      const img = el.querySelector('.kr-img')
      if (img) img.onchange = async e => {
        if (!e.target.files[0]) return
        toast('画像をアップロード中…')
        try { r.image = await fileToDataUrl(e.target.files[0], 1200) } catch (err) { return toast(errMsg(err), true) }
        kiriRerender()
      }
      const iv = el.querySelector('.kr-img-view')
      if (iv && r.image) iv.onclick = () => imageViewer({ src: r.image, title: `キリ番賞: ${r.name || ''}`, filename: `キリ番賞_${safeName(r.name || '')}`, onReplace: img ? () => img.click() : null })
    })

    // サムネアップロード
    document.getElementById('o-thumb').onchange = async e => {
      if (!e.target.files[0]) return
      toast('画像をアップロード中…')
      try { state.current.thumbnail = await fileToDataUrl(e.target.files[0], 2560, 0.92) } catch (err) { return toast(errMsg(err), true) }
      const v = document.getElementById('thumb-view')
      v.outerHTML = `<img id="thumb-view" src="${state.current.thumbnail}" class="w-full h-full object-cover">`
    }

    // 基本保存
    document.getElementById('save-basic').onclick = async () => {
      const payload = {
        name: document.getElementById('o-name').value.trim(),
        thumbnail: state.current.thumbnail,
        price_per_ticket: Number(document.getElementById('o-price').value) || 0,
        total_tickets: Number(document.getElementById('o-total').value) || 0
      }
      if (!loLocked) {
        syncLastOne()
        payload.last_one_enabled = state.current.last_one_enabled ? 1 : 0
        payload.last_one_name = state.current.last_one_name || ''
        payload.last_one_image = state.current.last_one_image || null
        payload.last_one_points = Number(state.current.last_one_points) || 0
        payload.last_one_exchangeable = state.current.last_one_exchangeable ? 1 : 0
        if (payload.last_one_enabled && !payload.last_one_name.trim()) return toast('ラストワン賞の景品名を入力してください', true)
      }
      payload.fx_mode = state.current.fx_mode === 'dq' && dqBlocked().length === 0 ? 'dq' : 'video'
      payload.kiri_enabled = Number(state.current.kiri_enabled) ? 1 : 0
      payload.kiri_rules = (state.current.kiri_rules || []).map(r => r.type === 'every'
        ? { id: r.id, type: 'every', every: r.every, from: r.from, until: r.until, anchor: r.anchor || 'zero', name: r.name, image: r.image || null, points: Number(r.points) || 0, exchangeable: Number(r.exchangeable ?? 1) ? 1 : 0 }
        : { id: r.id, type: 'at', counts: kiriCounts(r.counts), name: r.name, image: r.image || null, points: Number(r.points) || 0, exchangeable: Number(r.exchangeable ?? 1) ? 1 : 0 })
      if (payload.kiri_enabled) {
        if (payload.kiri_rules.length === 0) return toast('キリ番賞のルールを追加してください', true)
        for (const [i, r] of payload.kiri_rules.entries()) {
          if (!String(r.name || '').trim()) return toast(`キリ番賞 ルール${i + 1}: 景品名を入力してください`, true)
          if (kiriHits(r, 1, payload.total_tickets).length === 0) return toast(`キリ番賞 ルール${i + 1}: 総口数の範囲内に対象の口数がありません`, true)
        }
      }
      try {
        if (state.current.id) {
          await api.put(`/api/admin/oripas/${state.current.id}`, payload)
        } else {
          const { data } = await api.post('/api/admin/oripas', payload)
          state.current.id = data.id
        }
        Object.assign(state.current, payload)
        // サーバー側で正規化されたルール(ID等)を取り直す
        try { const { data } = await api.get('/api/admin/oripas'); state.oripas = data.oripas; const fresh = data.oripas.find(x => x.id === state.current.id); if (fresh) state.current.kiri_rules = kiriParse(fresh.kiri_rules) } catch (e) { }
        toast('基本設定を保存しました')
        renderEditor()
      } catch (e) { toast(errMsg(e), true) }
    }

    // 画像のまとめてダウンロード(zip)
    const bulkBtn = document.getElementById('img-bulk-dl')
    if (bulkBtn) bulkBtn.onclick = () => bulkDownloadImages(document.getElementById('img-bulk-rank').value)
    // 確定済みでも画像の拡大・ダウンロードは可能
    if (!editable) {
      app.querySelectorAll('.prize-row').forEach(row => {
        const i = Number(row.dataset.i); const p = state.prizes[i]; const iv = row.querySelector('.p-img-view')
        if (iv && p) iv.onclick = () => imageViewer({ src: p.image, title: p.name || `景品${i + 1}`, filename: imgFilename(p, i), onReplace: null })
      })
      const nb = document.getElementById('numbers-btn')
      if (nb) nb.onclick = () => renderNumbers(state.current)
      return
    }

    // 景品行のバインド
    const move = (from, to) => {
      if (to < 0 || to >= state.prizes.length || from === to) return
      const [it] = state.prizes.splice(from, 1)
      state.prizes.splice(to, 0, it)
      renderEditor()
    }
    const syncRows = () => {
      app.querySelectorAll('.prize-row').forEach(row => {
        const i = Number(row.dataset.i)
        const p = state.prizes[i]
        row.querySelector('.p-name').oninput = e => p.name = e.target.value
        row.querySelector('.p-qty').oninput = e => { p.quantity = Number(e.target.value) || 0; updateQtyCheck() }
        row.querySelector('.p-pts').oninput = e => { p.points = Math.max(0, Number(e.target.value) || 0); updateQtyCheck() }
        const tg = row.querySelector('.p-tags'); if (tg) tg.oninput = e => p.tags = e.target.value
        const ex = row.querySelector('.p-ex'); if (ex) ex.onchange = e => { p.exchangeable = e.target.checked ? 1 : 0; renderEditor() }
        const rk = row.querySelector('.p-rank')
        if (rk) rk.onchange = e => { p.rank = rankOf(e.target.value); p.kind = isWinRank(p.rank) ? 'win' : 'lose'; renderEditor() }
        const img = row.querySelector('.p-img')
        if (img) img.onchange = async e => {
          if (!e.target.files[0]) return
          try { p.image = await fileToDataUrl(e.target.files[0], 1200) } catch (err) { return toast(errMsg(err), true) }
          renderEditor()
        }
        const iv = row.querySelector('.p-img-view')
        if (iv) iv.onclick = () => imageViewer({ src: p.image, title: p.name || `景品${i + 1}`, filename: imgFilename(p, i), onReplace: img ? () => img.click() : null })
        const del = row.querySelector('.p-del')
        if (del) del.onclick = () => { state.prizes.splice(i, 1); renderEditor() }
        const dup = row.querySelector('.p-dup')
        if (dup) dup.onclick = () => { state.prizes.splice(i + 1, 0, { ...p, drawn: undefined }); renderEditor() }
        const up = row.querySelector('.p-up'); if (up) up.onclick = () => move(i, i - 1)
        const dn = row.querySelector('.p-down'); if (dn) dn.onclick = () => move(i, i + 1)
        const sv = row.querySelector('.p-save')
        if (sv) sv.onclick = async () => {
          if (!p.name) return toast('景品名を入力してください', true)
          try {
            await api.post('/api/admin/catalog', { name: p.name, image: p.image, default_rank: p.rank, points: p.points, tags: p.tags, exchangeable: p.exchangeable ?? 1 })
            toast(`「${p.name}」を景品リストに保存しました`)
            ensureCatalog()
          } catch (e) { toast(errMsg(e), true) }
        }
        // ドラッグ&ドロップ並び替え(HTML5 DnD + タッチ対応)
        const handle = row.querySelector('.drag-handle')
        if (handle) {
          row.addEventListener('dragstart', e => { row.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(i)) })
          row.addEventListener('dragend', () => { row.classList.remove('dragging'); app.querySelectorAll('.prize-row').forEach(r => r.classList.remove('drop-before', 'drop-after')) })
          row.addEventListener('dragover', e => {
            e.preventDefault(); e.dataTransfer.dropEffect = 'move'
            const r = row.getBoundingClientRect(); const before = e.clientY < r.top + r.height / 2
            row.classList.toggle('drop-before', before); row.classList.toggle('drop-after', !before)
          })
          row.addEventListener('dragleave', () => row.classList.remove('drop-before', 'drop-after'))
          row.addEventListener('drop', e => {
            e.preventDefault()
            const from = Number(e.dataTransfer.getData('text/plain'))
            const r = row.getBoundingClientRect(); const before = e.clientY < r.top + r.height / 2
            let to = i + (before ? 0 : 1); if (from < to) to--
            move(from, to)
          })
          // 入力欄からのドラッグ開始を防ぐ(ハンドル以外では draggable を一時無効化)
          row.querySelectorAll('input,select,button').forEach(el => { el.addEventListener('pointerdown', () => row.setAttribute('draggable', 'false')); el.addEventListener('pointerup', () => row.setAttribute('draggable', 'true')) })
          // タッチ端末: ハンドル長押し→上下移動
          let tp = null
          handle.addEventListener('touchstart', e => { tp = { y: e.touches[0].clientY }; row.classList.add('dragging') }, { passive: true })
          handle.addEventListener('touchmove', e => {
            if (!tp) return
            e.preventDefault()
            const y = e.touches[0].clientY
            const rows = [...app.querySelectorAll('.prize-row')]
            const over = rows.find(r => { const b = r.getBoundingClientRect(); return y >= b.top && y <= b.bottom })
            rows.forEach(r => r.classList.remove('drop-before', 'drop-after'))
            if (over && over !== row) { const b = over.getBoundingClientRect(); over.classList.add(y < b.top + b.height / 2 ? 'drop-before' : 'drop-after') }
            tp.overIdx = over ? Number(over.dataset.i) : null; tp.before = over ? y < over.getBoundingClientRect().top + over.getBoundingClientRect().height / 2 : false
          }, { passive: false })
          handle.addEventListener('touchend', () => {
            row.classList.remove('dragging')
            if (tp && tp.overIdx != null && tp.overIdx !== i) { let to = tp.overIdx + (tp.before ? 0 : 1); if (i < to) to--; move(i, to) }
            else app.querySelectorAll('.prize-row').forEach(r => r.classList.remove('drop-before', 'drop-after'))
            tp = null
          })
        }
      })
    }
    syncRows()

    document.getElementById('add-prize').onclick = () => { state.prizes.push({ kind: 'win', name: '', image: null, rank: 2, quantity: 1, points: 0, tags: '', exchangeable: 1 }); renderEditor(); setTimeout(() => { const rows = app.querySelectorAll('.prize-row'); rows[rows.length - 1]?.scrollIntoView({ block: 'nearest' }); rows[rows.length - 1]?.querySelector('.p-name')?.focus() }, 0) }
    document.getElementById('add-from-catalog').onclick = () => catalogPicker()
    document.getElementById('prize-sort').onchange = e => {
      const k = e.target.value; if (!k) return
      const fns = {
        rank_desc: (a, b) => rankOf(b.rank) - rankOf(a.rank) || (b.points || 0) - (a.points || 0),
        rank_asc: (a, b) => rankOf(a.rank) - rankOf(b.rank) || (a.points || 0) - (b.points || 0),
        pt_desc: (a, b) => (b.points || 0) - (a.points || 0), pt_asc: (a, b) => (a.points || 0) - (b.points || 0),
        qty_desc: (a, b) => (b.quantity || 0) - (a.quantity || 0), qty_asc: (a, b) => (a.quantity || 0) - (b.quantity || 0),
        name: (a, b) => String(a.name).localeCompare(String(b.name), 'ja')
      }
      state.prizes.sort(fns[k]); renderEditor()
    }

    const savePrizes = async () => {
      if (!state.current.id) { toast('先に基本設定を保存してください', true); return false }
      try {
        const { data } = await api.put(`/api/admin/oripas/${state.current.id}/prizes`, { prizes: state.prizes })
        if (data && data.fxReverted) { state.current.fx_mode = 'video'; toast(data.warning, true); keepBasicInputs(); syncLastOne(); renderEditor() }
        return true
      } catch (e) { toast(errMsg(e), true); return false }
    }
    const spBtn = document.getElementById('save-prizes')
    if (spBtn) spBtn.onclick = async () => { if (await savePrizes()) toast('景品構成を保存しました') }

    const pubBtn = document.getElementById('publish-btn')
    if (pubBtn) pubBtn.onclick = async () => {
      const total = Number(document.getElementById('o-total').value) || 0
      if (sumQty() !== total) return toast(`景品口数の合計(${sumQty()})と総口数(${total})が一致していません`, true)
      if (!confirm(`設定を確定します。\n総口数 ${yen(total)} 口に対してランダムに番号が割り振られ、以後構成は変更できません。\nよろしいですか?`)) return
      if (!(await savePrizes())) return
      try {
        await api.post(`/api/admin/oripas/${state.current.id}/publish`)
        toast('公開しました!番号割当が確定されました')
        loadList()
      } catch (e) { toast(errMsg(e), true) }
    }
  }

  // 景品リストから選ぶモーダル(検索・並び替え・複数選択)
  function catalogPicker() {
    const m = document.createElement('div')
    m.className = 'fixed inset-0 z-[80] flex items-center justify-center bg-black/60 p-4'
    const picked = new Set()
    let q = '', sortKey = 'new', rankFilter = 'all'
    m.innerHTML = `
      <div class="bg-white rounded-2xl w-[960px] max-w-full max-h-[90vh] flex flex-col shadow-2xl">
        <div class="flex items-center justify-between p-5 border-b">
          <h3 class="font-black text-lg"><i class="fas fa-book-open mr-2 text-indigo-600"></i>景品リストから追加</h3>
          <button id="cp-close" class="w-9 h-9 rounded-full bg-slate-200 font-bold">✕</button>
        </div>
        <div class="px-5 pt-4 flex items-center gap-2 flex-wrap">
          <div class="relative flex-1 min-w-[200px]"><i class="fas fa-magnifying-glass absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"></i>
            <input id="cp-q" type="search" placeholder="景品名・タグで検索(空白区切りで複数指定)…" class="w-full pl-9 pr-3 py-2 rounded-lg border font-bold text-sm"></div>
          <select id="cp-rank" class="px-3 py-2 rounded-lg border font-bold text-sm"><option value="all">全ランク</option>${RANK_ORDER.map(r => `<option value="${r}">${RANKS[r][0]}</option>`).join('')}</select>
          ${sortSelect('cp-sort', sortKey)}
          <span id="cp-count" class="text-xs text-slate-500"></span>
        </div>
        <div id="cp-grid" class="overflow-y-auto nice-scroll flex-1 p-5"></div>
        <div class="p-4 border-t flex items-center justify-between gap-3">
          <span id="cp-picked" class="text-sm font-bold text-slate-600">0件選択中</span>
          <div class="flex gap-2">
            <button id="cp-cancel" class="px-5 py-2.5 rounded-lg bg-slate-100 font-bold">閉じる</button>
            <button id="cp-add" class="px-6 py-2.5 rounded-lg bg-indigo-600 text-white font-black opacity-40 pointer-events-none"><i class="fas fa-plus mr-1"></i>選択した景品を追加</button>
          </div>
        </div>
      </div>`
    document.body.appendChild(m)
    const grid = m.querySelector('#cp-grid')
    const render = () => {
      const list = filterItems(state.catalog, q, sortKey, rankFilter)
      m.querySelector('#cp-count').textContent = `${list.length}/${state.catalog.length}件`
      grid.innerHTML = list.length === 0 ? '<p class="text-sm text-slate-400">該当する景品がありません</p>' : `<div class="grid grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">${list.map(c => {
        const col = rankColor(c.default_rank); const sel = picked.has(c.id)
        return `<button class="cp-item text-left border-2 rounded-xl overflow-hidden transition ${sel ? 'border-indigo-500 ring-2 ring-indigo-200' : 'border-slate-200 hover:border-indigo-400'}" data-id="${c.id}">
          <div class="aspect-square bg-slate-100 relative">${c.image ? `<img src="${c.image}" class="w-full h-full object-cover">` : '<div class="w-full h-full flex items-center justify-center text-slate-300"><i class="fas fa-image text-2xl"></i></div>'}
            ${sel ? '<div class="absolute top-1 right-1 w-6 h-6 rounded-full bg-indigo-600 text-white flex items-center justify-center text-xs"><i class="fas fa-check"></i></div>' : ''}
            <span class="absolute bottom-1 left-1 px-1.5 py-0.5 rounded text-[10px] font-black text-white" style="background:${col}">${rankLabel(c.default_rank)}</span></div>
          <div class="p-2"><div class="text-xs font-bold truncate">${esc(c.name)}</div><div class="text-[11px] font-black text-slate-600">${pt(c.points)}pt ${Number(c.exchangeable ?? 1) ? '' : '<span class="text-slate-400 font-bold">交換不可</span>'}</div><div class="flex flex-wrap gap-0.5 mt-1">${tagsHtml(c.tags, 'tag-xs')}</div></div>
        </button>`
      }).join('')}</div>`
      grid.querySelectorAll('.cp-item').forEach(b => b.onclick = () => { const id = Number(b.dataset.id); picked.has(id) ? picked.delete(id) : picked.add(id); render() })
      m.querySelector('#cp-picked').textContent = `${picked.size}件選択中`
      m.querySelector('#cp-add').classList.toggle('opacity-40', picked.size === 0); m.querySelector('#cp-add').classList.toggle('pointer-events-none', picked.size === 0)
    }
    render()
    m.querySelector('#cp-q').oninput = e => { q = e.target.value; render() }
    m.querySelector('#cp-rank').onchange = e => { rankFilter = e.target.value; render() }
    m.querySelector('#cp-sort').onchange = e => { sortKey = e.target.value; render() }
    m.querySelector('#cp-close').onclick = () => m.remove()
    m.querySelector('#cp-cancel').onclick = () => m.remove()
    m.querySelector('#cp-add').onclick = () => {
      // 選択順ではなく現在の表示順で追加
      filterItems(state.catalog, q, sortKey, rankFilter).filter(c => picked.has(c.id)).forEach(c => {
        const rank = rankOf(c.default_rank)
        state.prizes.push({ kind: isWinRank(rank) ? 'win' : 'lose', name: c.name, image: c.image, rank, quantity: isWinRank(rank) ? 1 : 0, points: c.points || 0, tags: c.tags || '', exchangeable: c.exchangeable ?? 1 })
      })
      m.remove(); renderEditor()
      toast(`${picked.size}件の景品を追加しました`)
    }
    setTimeout(() => m.querySelector('#cp-q').focus(), 50)
  }

  // ---------- 番号割当確認 ----------
  async function renderNumbers(o, offset = 0, filter = 'all') {
    const limit = 1000
    let data
    try { ({ data } = await api.get(`/api/admin/oripas/${o.id}/numbers`, { params: { offset, limit } })) } catch (e) { return toast(errMsg(e), true) }
    const { data: pz } = await api.get(`/api/admin/oripas/${o.id}/prizes`)
    const byIdx = new Map(pz.prizes.map(p => [p.idx, p]))
    let rows = data.numbers
    if (filter === 'remain') rows = rows.filter(r => !r.d)
    if (filter === 'drawn') rows = rows.filter(r => r.d)
    if (filter === 'win') rows = rows.filter(r => byIdx.get(r.p)?.kind === 'win')
    const totalPages = Math.ceil(data.total / limit)
    const page = Math.floor(offset / limit)
    app.innerHTML = layout(`
      <button id="back-btn" class="mb-4 px-4 py-2 rounded-lg bg-white border font-bold text-sm"><i class="fas fa-arrow-left mr-1"></i>編集画面へ戻る</button>
      <div class="bg-white rounded-2xl shadow p-6">
        <div class="flex items-center justify-between flex-wrap gap-3 mb-4">
          <h2 class="font-black text-lg"><i class="fas fa-table-list mr-2 text-indigo-600"></i>${esc(o.name)}|番号割当・消化状況</h2>
          <div class="flex gap-2 items-center flex-wrap">
            <select id="num-filter" class="px-3 py-2 rounded-lg border font-bold text-sm">
              <option value="all" ${filter === 'all' ? 'selected' : ''}>すべて表示</option>
              <option value="remain" ${filter === 'remain' ? 'selected' : ''}>未抽選のみ</option>
              <option value="drawn" ${filter === 'drawn' ? 'selected' : ''}>抽選済みのみ</option>
              <option value="win" ${filter === 'win' ? 'selected' : ''}>あたり番号のみ</option>
            </select>
            ${totalPages > 1 ? `<select id="num-page" class="px-3 py-2 rounded-lg border font-bold text-sm">
              ${Array.from({ length: totalPages }, (_, i) => `<option value="${i}" ${i === page ? 'selected' : ''}>${i * limit + 1}〜${Math.min(data.total, (i + 1) * limit)}番</option>`).join('')}
            </select>` : ''}
          </div>
        </div>
        <div class="mb-4 flex gap-4 flex-wrap text-sm font-bold">
          ${pz.prizes.map(p => `<span class="px-3 py-1.5 rounded-lg ${p.kind === 'win' ? 'bg-amber-50 border border-amber-300' : 'bg-slate-50 border border-slate-200'}">
            ${esc(p.name)}: <span class="text-emerald-600">残${p.quantity - p.drawn}</span>/<span class="text-slate-500">全${p.quantity}</span></span>`).join('')}
        </div>
        <div class="overflow-x-auto max-h-[58vh] overflow-y-auto nice-scroll border rounded-xl">
          <table class="w-full text-sm">
            <thead class="sticky top-0 bg-slate-800 text-white"><tr>
              <th class="px-3 py-2 text-left">番号</th><th class="px-3 py-2 text-left">景品</th><th class="px-3 py-2 text-left">種別</th><th class="px-3 py-2 text-left">演出</th><th class="px-3 py-2 text-left">状態</th>
            </tr></thead>
            <tbody>${rows.map(r => {
              const p = byIdx.get(r.p)
              const isWin = p?.kind === 'win'
              return `<tr class="border-b ${r.d ? 'bg-slate-100 text-slate-400' : isWin ? 'bg-amber-50' : ''}">
                <td class="px-3 py-1.5 font-black">${r.n}</td>
                <td class="px-3 py-1.5 font-bold ${r.d ? '' : isWin ? 'text-amber-700' : ''}">${esc(p?.name ?? '?')}</td>
                <td class="px-3 py-1.5">${isWin ? '⭐あたり' : 'ハズレ'}<span class="text-xs text-slate-400 ml-1">${pt(p?.points)}pt</span></td>
                <td class="px-3 py-1.5"><span style="color:${rankColor(p?.rank)}" class="font-black">${rankLabel(p?.rank)}</span></td>
                <td class="px-3 py-1.5 font-bold">${r.d ? '抽選済み' : '<span class="text-emerald-600">未抽選</span>'}</td>
              </tr>`
            }).join('')}</tbody>
          </table>
        </div>
        <p class="text-xs text-slate-400 mt-3">表示中: ${rows.length}件(${offset + 1}〜${Math.min(data.total, offset + limit)}番の範囲内)/総口数 ${yen(data.total)}口</p>
      </div>`, 'list')
    bindNav()
    document.getElementById('back-btn').onclick = () => openEditor(o.id)
    document.getElementById('num-filter').onchange = e => renderNumbers(o, offset, e.target.value)
    const np = document.getElementById('num-page')
    if (np) np.onchange = e => renderNumbers(o, Number(e.target.value) * limit, filter)
  }

  // ---------- 景品リスト管理(統合・検索・並び替え・ポイント) ----------
  const catUI = { q: '', sort: 'new', rank: 'all' }
  async function loadCatalog() {
    await ensureCatalog()
    state.view = 'catalog'
    renderCatalog()
  }
  function renderCatalog() {
    const list = filterItems(state.catalog, catUI.q, catUI.sort, catUI.rank)
    app.innerHTML = layout(`
      <div class="flex items-center justify-between mb-2 flex-wrap gap-2">
        <h2 class="text-2xl font-black">景品リスト <span class="text-sm text-slate-400 font-bold">${state.catalog.length}件</span></h2>
        <button id="cat-add" class="px-5 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-black"><i class="fas fa-plus mr-1"></i>景品を新規登録</button>
      </div>
      <p class="text-slate-500 text-sm mb-4">登録した景品(名前・画像・演出ランク・ポイント・タグ)はオリパ作成時に呼び出せます。演出「白」=ハズレ扱い。ポイントは還元率の計算に使われます(1pt=1円換算)。タグは検索対象になります。</p>
      <div class="bg-white rounded-2xl shadow p-4 mb-4 flex items-center gap-2 flex-wrap">
        <div class="relative flex-1 min-w-[220px]"><i class="fas fa-magnifying-glass absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"></i>
          <input id="cat-q" type="search" value="${esc(catUI.q)}" placeholder="景品名・タグで検索(空白区切りで複数指定)…" class="w-full pl-9 pr-3 py-2 rounded-lg border font-bold text-sm"></div>
        <select id="cat-rank" class="px-3 py-2 rounded-lg border font-bold text-sm"><option value="all" ${catUI.rank === 'all' ? 'selected' : ''}>全ランク</option>${RANK_ORDER.map(r => `<option value="${r}" ${catUI.rank === String(r) ? 'selected' : ''}>${RANKS[r][0]}</option>`).join('')}</select>
        ${sortSelect('cat-sort', catUI.sort)}
        <span class="text-xs text-slate-500">${list.length}件表示</span>
      </div>
      <div class="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-4">
        ${list.length === 0 ? '<p class="text-sm text-slate-400 col-span-6">該当する景品がありません</p>' : list.map(c => `
          <div class="bg-white rounded-xl shadow border overflow-hidden" style="border-top:4px solid ${rankColor(c.default_rank)}">
            <div class="aspect-square bg-slate-100 relative">
              ${c.image ? `<img src="${c.image}" class="w-full h-full object-cover">` : '<div class="w-full h-full flex items-center justify-center text-slate-300"><i class="fas fa-image text-3xl"></i></div>'}
              <label class="absolute bottom-0 inset-x-0 cursor-pointer bg-black/55 text-white text-[10px] text-center py-1">画像変更<input type="file" accept="image/*" class="cat-img hidden" data-id="${c.id}"></label>
            </div>
            <div class="p-2.5 space-y-1.5 min-w-0">
              <input type="text" class="cat-name w-full min-w-0 text-sm font-bold border-b border-transparent focus:border-slate-300 outline-none" value="${esc(c.name)}" data-id="${c.id}" placeholder="景品名">
              ${rankSelect('cat-rank-sel w-full min-w-0 text-xs border rounded px-1 py-1 font-bold', c.default_rank, `data-id="${c.id}" style="color:${rankColor(c.default_rank)}"`)}
              <div class="flex items-center border rounded overflow-hidden min-w-0">
                <input type="number" min="0" class="cat-pts flex-1 min-w-0 text-xs px-2 py-1 text-right font-bold outline-none" value="${c.points || 0}" data-id="${c.id}">
                <span class="text-[11px] text-slate-500 font-bold px-1.5 bg-slate-50 border-l self-stretch flex items-center shrink-0">pt</span>
              </div>
              <input type="text" class="cat-tags w-full min-w-0 text-[11px] border rounded px-2 py-1 text-slate-600" value="${esc(tagList(c.tags).join(', '))}" data-id="${c.id}" placeholder="タグ(カンマ区切り)">
              <label class="flex items-center gap-1.5 text-[11px] font-bold cursor-pointer select-none ${Number(c.exchangeable ?? 1) ? 'text-emerald-700' : 'text-slate-400'}"><input type="checkbox" class="cat-ex accent-emerald-600" data-id="${c.id}" ${Number(c.exchangeable ?? 1) ? 'checked' : ''}><i class="fas fa-right-left"></i>ポイント交換${Number(c.exchangeable ?? 1) ? '可' : '不可'}</label>
              <div class="flex flex-wrap gap-1 min-h-[16px]">${tagsHtml(c.tags, 'tag-xs')}</div>
              <button class="cat-del w-full py-1 rounded bg-red-50 text-red-500 text-xs font-bold" data-id="${c.id}"><i class="fas fa-trash mr-1"></i>削除</button>
            </div>
          </div>`).join('')}
      </div>`, 'catalog')
    bindNav()
    const qi = document.getElementById('cat-q')
    qi.oninput = e => { catUI.q = e.target.value; const pos = qi.selectionStart; renderCatalog(); const n = document.getElementById('cat-q'); n.focus(); n.setSelectionRange(pos, pos) }
    document.getElementById('cat-rank').onchange = e => { catUI.rank = e.target.value; renderCatalog() }
    document.getElementById('cat-sort').onchange = e => { catUI.sort = e.target.value; renderCatalog() }
    document.getElementById('cat-add').onclick = () => catalogAddModal()
    app.querySelectorAll('.cat-img').forEach(inp => inp.onchange = async e => {
      if (!e.target.files[0]) return
      let image
      try { image = await fileToDataUrl(e.target.files[0], 1200) } catch (err) { return toast(errMsg(err), true) }
      await api.put(`/api/admin/catalog/${inp.dataset.id}`, { image })
      loadCatalog()
    })
    app.querySelectorAll('.cat-name').forEach(inp => inp.onchange = async () => {
      await api.put(`/api/admin/catalog/${inp.dataset.id}`, { name: inp.value })
      const c = state.catalog.find(x => x.id === Number(inp.dataset.id)); if (c) c.name = inp.value
      toast('名前を更新しました')
    })
    app.querySelectorAll('.cat-rank-sel').forEach(sel => sel.onchange = async () => {
      await api.put(`/api/admin/catalog/${sel.dataset.id}`, { default_rank: Number(sel.value) })
      const c = state.catalog.find(x => x.id === Number(sel.dataset.id)); if (c) { c.default_rank = Number(sel.value); c.kind = isWinRank(c.default_rank) ? 'win' : 'lose' }
      toast('演出ランクを更新しました'); renderCatalog()
    })
    app.querySelectorAll('.cat-ex').forEach(inp => inp.onchange = async () => {
      await api.put(`/api/admin/catalog/${inp.dataset.id}`, { exchangeable: inp.checked })
      const c = state.catalog.find(x => x.id === Number(inp.dataset.id)); if (c) c.exchangeable = inp.checked ? 1 : 0
      toast(inp.checked ? 'ポイント交換「可」にしました' : 'ポイント交換「不可」にしました'); renderCatalog()
    })
    app.querySelectorAll('.cat-tags').forEach(inp => inp.onchange = async () => {
      await api.put(`/api/admin/catalog/${inp.dataset.id}`, { tags: inp.value })
      const c = state.catalog.find(x => x.id === Number(inp.dataset.id)); if (c) c.tags = tagList(inp.value).join(',')
      toast('タグを更新しました'); renderCatalog()
    })
    app.querySelectorAll('.cat-pts').forEach(inp => inp.onchange = async () => {
      const v = Math.max(0, Number(inp.value) || 0)
      await api.put(`/api/admin/catalog/${inp.dataset.id}`, { points: v })
      const c = state.catalog.find(x => x.id === Number(inp.dataset.id)); if (c) c.points = v
      toast('ポイントを更新しました')
    })
    app.querySelectorAll('.cat-del').forEach(b => b.onclick = async () => {
      if (!confirm('景品リストから削除しますか?(作成済みオリパには影響しません)')) return
      await api.delete(`/api/admin/catalog/${b.dataset.id}`)
      loadCatalog()
    })
  }
  // 新規登録モーダル(名前・演出・ポイント・画像)
  function catalogAddModal() {
    const m = document.createElement('div')
    m.className = 'fixed inset-0 z-[80] flex items-center justify-center bg-black/60 p-4'
    let image = null
    m.innerHTML = `
      <div class="bg-white rounded-2xl p-6 w-[480px] max-w-full shadow-2xl">
        <h3 class="font-black text-lg mb-4"><i class="fas fa-gift mr-2 text-emerald-600"></i>景品を新規登録</h3>
        <div class="flex gap-4">
          <label class="w-28 h-28 shrink-0 rounded-xl border-2 border-dashed bg-slate-50 flex items-center justify-center cursor-pointer overflow-hidden relative" id="ca-imgbox">
            <span class="text-slate-400 text-xs text-center"><i class="fas fa-image text-2xl block mb-1"></i>画像</span>
            <input id="ca-img" type="file" accept="image/*" class="hidden"></label>
          <div class="flex-1 space-y-3">
            <input id="ca-name" type="text" placeholder="景品名" class="w-full px-3 py-2.5 rounded-lg border font-bold">
            ${rankSelect('w-full px-3 py-2.5 rounded-lg border font-bold', 2, 'id="ca-rank"')}
            <div class="flex items-center border rounded-lg overflow-hidden"><input id="ca-pts" type="number" min="0" value="0" class="flex-1 min-w-0 px-3 py-2.5 font-bold text-right outline-none"><span class="text-sm text-slate-500 font-bold px-3 bg-slate-50 border-l self-stretch flex items-center shrink-0">pt</span></div>
            <input id="ca-tags" type="text" placeholder="タグ(カンマ区切り 例: ポケカ, SAR, 151)" class="w-full px-3 py-2.5 rounded-lg border text-sm">
            <label class="flex items-center gap-2 text-sm font-bold text-slate-700 cursor-pointer"><input id="ca-ex" type="checkbox" checked class="accent-emerald-600 w-4 h-4"><i class="fas fa-right-left text-emerald-600"></i>ポイント交換可</label>
          </div>
        </div>
        <div class="flex gap-2 mt-5">
          <button id="ca-cancel" class="flex-1 py-3 rounded-xl bg-slate-100 font-bold">キャンセル</button>
          <button id="ca-ok" class="flex-1 py-3 rounded-xl bg-emerald-600 text-white font-black">登録</button>
        </div>
      </div>`
    document.body.appendChild(m)
    const onImg = async e => {
      if (!e.target.files[0]) return
      try { image = await fileToDataUrl(e.target.files[0], 1200) } catch (err) { return toast(errMsg(err), true) }
      m.querySelector('#ca-imgbox').innerHTML = `<img src="${image}" class="w-full h-full object-cover"><input id="ca-img" type="file" accept="image/*" class="hidden">`
      m.querySelector('#ca-img').onchange = onImg
    }
    m.querySelector('#ca-img').onchange = onImg
    m.querySelector('#ca-cancel').onclick = () => m.remove()
    m.querySelector('#ca-ok').onclick = async () => {
      const name = m.querySelector('#ca-name').value.trim()
      if (!name) return toast('景品名を入力してください', true)
      try {
        await api.post('/api/admin/catalog', { name, image, default_rank: Number(m.querySelector('#ca-rank').value), points: Number(m.querySelector('#ca-pts').value) || 0, tags: m.querySelector('#ca-tags').value, exchangeable: m.querySelector('#ca-ex').checked })
        m.remove(); toast('登録しました'); loadCatalog()
      } catch (e) { toast(errMsg(e), true) }
    }
    setTimeout(() => m.querySelector('#ca-name').focus(), 50)
  }

  // ---------- 履歴 ----------
  async function loadHistory() {
    const { data } = await axios.get('/api/sessions', { params: { limit: 100 } })
    const RANK_L = { 0: ['ハズレ', '#94a3b8'], 1: ['白', '#9ca3af'], 2: ['青', '#3b82f6'], 3: ['緑', '#10b981'], 4: ['赤', '#ef4444'], 5: ['金', '#f59e0b'], 6: ['虹', '#a855f7'] }
    app.innerHTML = layout(`
      <h2 class="text-2xl font-black mb-6">抽選履歴</h2>
      <div class="bg-white rounded-2xl shadow overflow-hidden">
        <table class="w-full text-sm">
          <thead class="bg-slate-800 text-white"><tr>
            <th class="px-4 py-3 text-left">日時</th><th class="px-4 py-3 text-left">オリパ</th><th class="px-4 py-3 text-right">口数</th><th class="px-4 py-3 text-center">最高ランク</th><th class="px-4 py-3"></th>
          </tr></thead>
          <tbody id="hist-body">
            ${data.sessions.length === 0 ? '<tr><td colspan="5" class="px-4 py-8 text-center text-slate-400">履歴はまだありません</td></tr>' : data.sessions.map(s => `
              <tr class="border-b hover:bg-slate-50">
                <td class="px-4 py-2.5">${new Date(s.created_at + 'Z').toLocaleString('ja-JP')}</td>
                <td class="px-4 py-2.5 font-bold">${esc(s.oripa_name)}</td>
                <td class="px-4 py-2.5 text-right font-bold">${s.ticket_count}</td>
                <td class="px-4 py-2.5 text-center"><span class="px-2.5 py-1 rounded font-black text-xs text-white" style="background:${RANK_L[s.best_rank][1]}">${RANK_L[s.best_rank][0]}</span></td>
                <td class="px-4 py-2.5 text-right"><button class="hist-view px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-bold" data-id="${s.id}">詳細</button></td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>
      <div id="hist-detail" class="mt-6"></div>`, 'history')
    bindNav()
    app.querySelectorAll('.hist-view').forEach(b => b.onclick = async () => {
      const { data } = await axios.get(`/api/sessions/${b.dataset.id}`)
      const s = data.session
      document.getElementById('hist-detail').innerHTML = `
        <div class="bg-white rounded-2xl shadow p-6">
          <h3 class="font-black mb-3">${esc(s.oripa_name)}|${new Date(s.created_at + 'Z').toLocaleString('ja-JP')}|${s.ticket_count}口</h3>
          <div class="grid grid-cols-3 md:grid-cols-6 gap-3">
            ${s.results.map(r => `<div class="border rounded-xl overflow-hidden ${r.kind === 'win' ? 'border-amber-400' : 'opacity-60'}">
              <div class="aspect-square bg-slate-100">${r.image ? `<img src="${r.image}" class="w-full h-full object-cover">` : `<div class="w-full h-full flex items-center justify-center text-3xl">${r.kind === 'win' ? '🎁' : '💧'}</div>`}</div>
              <div class="p-2 text-center"><div class="text-[10px] text-slate-400">No.${r.number}</div><div class="text-xs font-bold truncate">${esc(r.name)}</div></div>
            </div>`).join('')}
          </div>
        </div>`
      document.getElementById('hist-detail').scrollIntoView({ behavior: 'smooth' })
    })
  }

  // ---------- 演出動画(レア度ごとにアップロード) ----------
  const FX_RANKS = [6, 5, 4, 3, 2, 0]
  const FX_RANK_INFO = {
    0: { label: 'ハズレ(白)', color: '#94a3b8', desc: 'あたりが1枚も出なかったときに再生' },
    2: { label: 'ランク2(青)', color: '#3b82f6', desc: '小当たり' },
    3: { label: 'ランク3(緑)', color: '#10b981', desc: '中当たり' },
    4: { label: 'ランク4(赤)', color: '#ef4444', desc: '当たり' },
    5: { label: 'ランク5(金)', color: '#f59e0b', desc: '大当たり' },
    6: { label: 'ランク6(虹)', color: '#a855f7', desc: '最高賞' }
  }
  const fmtSize = b => b >= 1024 * 1024 ? (b / 1024 / 1024).toFixed(1) + ' MB' : Math.round(b / 1024) + ' KB'
  const fmtDur = d => d ? `${Math.floor(d / 60)}:${String(Math.round(d % 60)).padStart(2, '0')}` : '-'

  // 動画ファイルから 長さ と ポスター画像(先頭フレーム) を取得
  function probeVideo(file) {
    return new Promise(resolve => {
      const v = document.createElement('video')
      v.preload = 'metadata'; v.muted = true; v.playsInline = true
      const url = URL.createObjectURL(file)
      let done = false
      const finish = (duration, poster) => { if (done) return; done = true; URL.revokeObjectURL(url); resolve({ duration, poster }) }
      const timer = setTimeout(() => finish(null, null), 8000)
      v.onloadedmetadata = () => { try { v.currentTime = Math.min(0.5, (v.duration || 1) / 4) } catch (e) { finish(v.duration || null, null) } }
      v.onseeked = () => {
        try {
          const cv = document.createElement('canvas')
          const scale = Math.min(1, 480 / (v.videoWidth || 480))
          cv.width = Math.round((v.videoWidth || 480) * scale); cv.height = Math.round((v.videoHeight || 270) * scale)
          cv.getContext('2d').drawImage(v, 0, 0, cv.width, cv.height)
          clearTimeout(timer)
          finish(v.duration || null, cv.toDataURL('image/jpeg', 0.7))
        } catch (e) { clearTimeout(timer); finish(v.duration || null, null) }
      }
      v.onerror = () => { clearTimeout(timer); finish(null, null) }
      v.src = url
    })
  }

  // マルチパートアップロード(R2)
  async function uploadFxVideo(file, rank, onProgress) {
    const MAX = 200 * 1024 * 1024
    if (file.size > MAX) throw new Error('動画サイズは1本あたり最大200MBまでです')
    const ct = file.type || 'video/mp4'
    const { data: init } = await api.post('/api/admin/fx/upload/init', { rank, filename: file.name, content_type: ct, size: file.size })
    const { key, uploadId, partSize } = init
    const parts = []
    const total = Math.ceil(file.size / partSize)
    try {
      for (let i = 0; i < total; i++) {
        const blob = file.slice(i * partSize, Math.min(file.size, (i + 1) * partSize))
        let attempt = 0, res
        while (true) {
          try {
            res = await api.put(`/api/admin/fx/upload/part?key=${encodeURIComponent(key)}&uploadId=${encodeURIComponent(uploadId)}&partNumber=${i + 1}`, blob, {
              headers: { 'Content-Type': 'application/octet-stream' },
              onUploadProgress: ev => onProgress && onProgress(Math.min(0.99, (i * partSize + (ev.loaded || 0)) / file.size))
            })
            break
          } catch (e) { if (++attempt >= 3) throw e }
        }
        parts.push(res.data)
      }
      const { duration, poster } = await probeVideo(file)
      const title = file.name.replace(/\.[^.]+$/, '').slice(0, 60)
      const { data } = await api.post('/api/admin/fx/upload/complete', { key, uploadId, parts, rank, title, content_type: ct, size: file.size, duration, poster })
      onProgress && onProgress(1)
      return data.id
    } catch (e) {
      try { await api.post('/api/admin/fx/upload/abort', { key, uploadId }) } catch (_) { }
      throw e
    }
  }

  async function loadFxVideos() {
    let videos = []
    try { ({ data: { videos } } = await api.get('/api/admin/fx/videos')) } catch (e) { return toast(errMsg(e), true) }
    state.fxVideos = videos
    VideoFX.setAdminList(videos)
    renderFxVideos()
  }

  // ---------- 一括アップロードモーダル(複数ファイル・ファイルごとにランク指定・並列アップロード) ----------
  function openBulkUpload(initialFiles = [], defaultRank = null) {
    const items = [] // { file, rank, status:'wait'|'up'|'done'|'err', pct, msg }
    const addFiles = files => {
      for (const f of files) {
        if (!(f.type.startsWith('video/') || /\.(mp4|webm|mov|m4v)$/i.test(f.name))) { toast(`${f.name} は動画ファイルではありません`, true); continue }
        if (items.some(x => x.file.name === f.name && x.file.size === f.size && x.file.lastModified === f.lastModified)) continue
        // ファイル名からランクを推測(例: rank5_xxx.mp4 / 金_xxx.mp4 / rainbow.mp4)
        const guess = guessRank(f.name)
        items.push({ file: f, rank: defaultRank ?? guess ?? 0, status: 'wait', pct: 0, msg: '' })
      }
      renderRows()
    }
    const m = document.createElement('div')
    m.className = 'fixed inset-0 z-[80] flex items-center justify-center bg-black/60 p-4'
    m.innerHTML = `
      <div class="bg-white rounded-2xl w-[900px] max-w-full max-h-[90vh] flex flex-col shadow-2xl">
        <div class="flex items-center justify-between p-5 border-b">
          <h3 class="font-black text-lg"><i class="fas fa-cloud-arrow-up mr-2 text-purple-600"></i>演出動画を一括アップロード</h3>
          <button id="bu-close" class="w-9 h-9 rounded-full bg-slate-200 font-bold">✕</button>
        </div>
        <div class="p-5 overflow-y-auto nice-scroll flex-1">
          <label id="bu-drop" class="block border-2 border-dashed border-purple-300 rounded-xl p-6 text-center cursor-pointer hover:bg-purple-50 transition">
            <i class="fas fa-file-video text-3xl text-purple-400 mb-2"></i>
            <div class="font-bold">ここに動画ファイルをドロップ、またはクリックして選択(複数可)</div>
            <div class="text-xs text-slate-500 mt-1">MP4(H.264/AAC)推奨・1本あたり最大200MB。ファイル名に「虹/金/赤/緑/青/ハズレ」や「rank6」等が含まれていればランクを自動判定します。</div>
            <input id="bu-input" type="file" accept="video/mp4,video/webm,video/quicktime,video/*" multiple class="hidden">
          </label>
          <div class="flex items-center gap-2 mt-4 flex-wrap text-sm">
            <span class="font-bold text-slate-600">選択中のファイルをまとめて:</span>
            <select id="bu-all-rank" class="px-2 py-1.5 rounded-lg border font-bold text-sm">
              <option value="">ランクを一括変更…</option>
              ${FX_RANKS.map(r => `<option value="${r}">${FX_RANK_INFO[r].label}</option>`).join('')}
            </select>
            <span id="bu-summary" class="ml-auto text-slate-500"></span>
          </div>
          <div id="bu-rows" class="mt-3 space-y-2"></div>
        </div>
        <div class="p-5 border-t flex items-center justify-between gap-3 flex-wrap">
          <div id="bu-total" class="text-sm text-slate-500"></div>
          <div class="flex gap-2">
            <button id="bu-cancel" class="px-5 py-2.5 rounded-lg bg-slate-100 font-bold">閉じる</button>
            <button id="bu-start" class="px-6 py-2.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white font-black"><i class="fas fa-upload mr-1"></i>アップロード開始</button>
          </div>
        </div>
      </div>`
    document.body.appendChild(m)
    const rows = m.querySelector('#bu-rows')
    let running = false
    let anyDone = false
    const close = () => { if (running && !confirm('アップロード中です。閉じると中断されます。よろしいですか?')) return; m.remove(); if (anyDone) { VideoFX.invalidate(); loadFxVideos() } }
    m.querySelector('#bu-close').onclick = close
    m.querySelector('#bu-cancel').onclick = close
    m.querySelector('#bu-input').onchange = e => { addFiles([...e.target.files]); e.target.value = '' }
    const drop = m.querySelector('#bu-drop')
    drop.ondragover = e => { e.preventDefault(); drop.classList.add('bg-purple-100') }
    drop.ondragleave = () => drop.classList.remove('bg-purple-100')
    drop.ondrop = e => { e.preventDefault(); drop.classList.remove('bg-purple-100'); addFiles([...(e.dataTransfer?.files || [])]) }
    m.querySelector('#bu-all-rank').onchange = e => { if (e.target.value === '') return; items.forEach(it => { if (it.status === 'wait') it.rank = Number(e.target.value) }); e.target.value = ''; renderRows() }

    function renderRows() {
      const total = items.reduce((a, b) => a + b.file.size, 0)
      m.querySelector('#bu-summary').textContent = items.length ? `${items.length}ファイル / 合計 ${fmtSize(total)}` : ''
      m.querySelector('#bu-total').textContent = items.length ? `待機 ${items.filter(i => i.status === 'wait').length}|完了 ${items.filter(i => i.status === 'done').length}|失敗 ${items.filter(i => i.status === 'err').length}` : 'ファイルを追加してください'
      m.querySelector('#bu-start').classList.toggle('opacity-40', !items.some(i => i.status === 'wait') || running)
      m.querySelector('#bu-start').classList.toggle('pointer-events-none', !items.some(i => i.status === 'wait') || running)
      rows.innerHTML = items.length === 0 ? '' : items.map((it, i) => {
        const info = FX_RANK_INFO[it.rank]
        return `<div class="p-3 rounded-xl border ${it.status === 'err' ? 'border-red-300 bg-red-50' : it.status === 'done' ? 'border-emerald-300 bg-emerald-50' : 'bg-slate-50'}" data-i="${i}">
          <div class="flex items-center gap-3 flex-wrap">
            <i class="fas fa-file-video text-slate-400"></i>
            <span class="font-bold text-sm truncate flex-1 min-w-[160px]" title="${esc(it.file.name)}">${esc(it.file.name)}</span>
            <span class="text-xs text-slate-500">${fmtSize(it.file.size)}</span>
            ${it.status === 'wait' ? `<select class="bu-rank px-2 py-1 rounded-lg border font-bold text-xs" style="color:${info.color}">
              ${FX_RANKS.map(r => `<option value="${r}" ${r === it.rank ? 'selected' : ''}>${FX_RANK_INFO[r].label}</option>`).join('')}</select>
              <button class="bu-del px-2 py-1 rounded bg-white border text-red-500 text-xs"><i class="fas fa-xmark"></i></button>`
              : `<span class="px-2 py-0.5 rounded text-xs font-black text-white" style="background:${info.color}">${info.label}</span>`}
            <span class="bu-status text-xs font-bold ${it.status === 'err' ? 'text-red-600' : it.status === 'done' ? 'text-emerald-700' : 'text-slate-500'} w-28 text-right">${it.status === 'wait' ? '待機中' : it.status === 'up' ? `${Math.round(it.pct * 100)}%` : it.status === 'done' ? '完了 ✔' : '失敗'}</span>
          </div>
          ${it.status === 'up' ? `<div class="fxv-progress mt-2"><div style="width:${Math.round(it.pct * 100)}%"></div></div>` : ''}
          ${it.msg ? `<div class="text-xs mt-1 ${it.status === 'err' ? 'text-red-600' : 'text-slate-500'}">${esc(it.msg)}</div>` : ''}
        </div>`
      }).join('')
      rows.querySelectorAll('.bu-rank').forEach(sel => sel.onchange = e => { items[Number(sel.closest('[data-i]').dataset.i)].rank = Number(e.target.value); renderRows() })
      rows.querySelectorAll('.bu-del').forEach(b => b.onclick = () => { items.splice(Number(b.closest('[data-i]').dataset.i), 1); renderRows() })
    }
    // 進捗のみ更新(再描画で select のフォーカスを奪わない)
    function updateRow(i) {
      const it = items[i]
      const row = rows.querySelector(`[data-i="${i}"]`)
      if (!row) return
      const st = row.querySelector('.bu-status'); if (st) st.textContent = `${Math.round(it.pct * 100)}%`
      const bar = row.querySelector('.fxv-progress > div'); if (bar) bar.style.width = `${Math.round(it.pct * 100)}%`
    }

    m.querySelector('#bu-start').onclick = async () => {
      if (running) return
      running = true
      const queue = items.filter(i => i.status === 'wait')
      const CONCURRENCY = 2
      let okCount = 0
      const worker = async () => {
        while (queue.length) {
          const it = queue.shift()
          it.status = 'up'; it.pct = 0; renderRows()
          try {
            await uploadFxVideo(it.file, it.rank, p => { it.pct = p; updateRow(items.indexOf(it)) })
            it.status = 'done'; it.pct = 1; it.msg = ''; okCount++; anyDone = true
          } catch (err) {
            it.status = 'err'; it.msg = err.response?.data?.error || err.message || 'アップロードに失敗しました'
          }
          renderRows()
        }
      }
      await Promise.all(Array.from({ length: Math.min(CONCURRENCY, queue.length) }, worker))
      running = false
      renderRows()
      if (okCount) toast(`${okCount}本の動画をアップロードしました`)
      const failed = items.filter(i => i.status === 'err').length
      if (failed) toast(`${failed}本のアップロードに失敗しました`, true)
      // 全部成功したら自動で閉じて一覧更新
      if (okCount && !failed) setTimeout(() => { m.remove(); VideoFX.invalidate(); loadFxVideos() }, 900)
    }
    addFiles(initialFiles)
  }
  function guessRank(name) {
    const n = name.toLowerCase()
    const m = /rank\s*[_-]?([02-6])/.exec(n); if (m) return Number(m[1])
    if (/虹|rainbow|(^|[^a-z])ssr([^a-z]|$)/.test(n)) return 6
    if (/金|gold|(^|[^a-z])ur([^a-z]|$)/.test(n)) return 5
    if (/赤|red|(^|[^a-z])sr([^a-z]|$)/.test(n)) return 4
    if (/緑|green/.test(n)) return 3
    if (/青|blue/.test(n)) return 2
    if (/ハズレ|はずれ|外れ|lose|miss|white|白/.test(n)) return 0
    return null
  }

  function renderFxVideos() {
    state.view = 'fxlist'
    const videos = state.fxVideos || []
    const byRank = r => videos.filter(v => Number(v.rank) === r)
    const missing = FX_RANKS.filter(r => byRank(r).filter(v => v.enabled).length === 0)
    app.innerHTML = layout(`
      <div class="flex items-center justify-between mb-2 flex-wrap gap-2">
        <h2 class="text-2xl font-black"><i class="fas fa-film mr-2 text-purple-500"></i>演出動画(全${videos.length}本)</h2>
        <div class="flex items-center gap-2 flex-wrap">
          <button id="fx-bulk-btn" class="px-4 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-bold text-sm"><i class="fas fa-cloud-arrow-up mr-1"></i>複数動画を一括アップロード</button>
        </div>
      </div>
      <p class="text-sm text-slate-500 mb-4">レア度(演出ランク)ごとに動画をアップロード。同じランクに複数本あれば、抽選時にその中からランダムで1本再生されます。ファイルはこのページのどこにでもドラッグ&ドロップできます。</p>
      <!-- ランダム再生(演出テスト) -->
      <div class="bg-white rounded-2xl shadow p-5 mb-6 border border-purple-200">
        <div class="flex items-center justify-between flex-wrap gap-3">
          <h3 class="font-black text-lg"><i class="fas fa-shuffle mr-2 text-purple-500"></i>ランダム再生(演出テスト)</h3>
          <div class="flex items-center gap-2 flex-wrap">
            <select id="fx-rand-rank" class="px-3 py-2.5 rounded-lg border font-bold text-sm">
              <option value="any">全ランクからランダム</option>
              <option value="weighted">抽選シミュレーション(ハズレ多め)</option>
              ${FX_RANKS.map(r => `<option value="${r}">${FX_RANK_INFO[r].label} からランダム</option>`).join('')}
            </select>
            <select id="fx-rand-count" class="px-3 py-2.5 rounded-lg border font-bold text-sm">
              ${[1, 3, 5, 10].map(n => `<option value="${n}">${n}本連続</option>`).join('')}
            </select>
            <button id="fx-rand-play" class="px-5 py-2.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white font-black text-sm ${videos.some(v => v.enabled) ? '' : 'opacity-40 pointer-events-none'}"><i class="fas fa-play mr-1"></i>ランダム再生</button>
          </div>
        </div>
        <p class="text-xs text-slate-500 mt-2">実施画面と同じ再生エンジンで再生します(有効な動画のみ対象・該当ランクに無い場合は下位ランクへフォールバック)。再生中は画面タップでスキップ、連続再生中はスキップで次の動画へ進みます。</p>
        <div id="fx-rand-log" class="mt-3 text-sm space-y-1"></div>
      </div>
      <div class="bg-amber-50 border border-amber-300 rounded-xl p-4 mb-6 text-sm text-amber-800 space-y-1">
        <div><i class="fas fa-circle-info mr-1"></i><b>再生ルール</b>: 1回の抽選で出た景品の<b>最高ランク</b>の動画を1本再生します(タップでスキップ可)。該当ランクの動画が無い場合は<b>下位ランクの動画で代用</b>、どのランクにも無ければ演出なしで結果表示になります。</div>
        <div><i class="fas fa-video mr-1"></i><b>推奨形式</b>: MP4(H.264/AAC)・16:9・1本あたり最大200MB。音声は動画の音声がそのまま再生されます。</div>
        ${missing.length ? `<div class="text-red-600 font-bold"><i class="fas fa-triangle-exclamation mr-1"></i>有効な動画が未登録のランク: ${missing.map(r => FX_RANK_INFO[r].label).join(' / ')}</div>` : '<div class="text-emerald-700 font-bold"><i class="fas fa-check mr-1"></i>全ランクに有効な動画が登録されています</div>'}
      </div>
      ${FX_RANKS.map(rank => {
        const info = FX_RANK_INFO[rank]
        const list = byRank(rank)
        const isRainbow = rank === 6
        return `<section class="fx-rank-section mb-8 bg-white rounded-2xl shadow p-5 border-l-4 transition" data-rank="${rank}" style="border-color:${info.color}">
          <div class="flex items-center justify-between flex-wrap gap-3 mb-4">
            <h3 class="font-black text-lg flex items-center gap-2">
              <span class="w-4 h-4 rounded-full inline-block" style="background:${isRainbow ? 'linear-gradient(90deg,#ff4040,#ffc828,#34dc78,#40a0ff,#c850ff)' : info.color};box-shadow:0 0 8px ${info.color}"></span>
              <span style="color:${info.color}">${info.label}</span>
              <span class="text-xs text-slate-400 font-bold">${info.desc}|${list.length}本(有効 ${list.filter(v => v.enabled).length})</span>
            </h3>
            <div class="flex items-center gap-2 flex-wrap">
              ${list.some(v => v.enabled) ? `<button class="fx-rank-rand px-3 py-2 rounded-lg bg-purple-100 hover:bg-purple-200 text-purple-700 font-bold text-sm" data-rank="${rank}"><i class="fas fa-shuffle mr-1"></i>このランクをランダム再生</button>` : ''}
              <label class="fx-upload-label px-4 py-2 rounded-lg text-white font-bold text-sm cursor-pointer hover:opacity-90" style="background:${info.color}">
                <i class="fas fa-cloud-arrow-up mr-1"></i>動画を追加(複数可)
                <input type="file" accept="video/mp4,video/webm,video/quicktime,video/*" multiple class="fx-upload hidden" data-rank="${rank}">
              </label>
            </div>
          </div>
          <div class="fx-progress-area space-y-2 mb-3" data-rank="${rank}"></div>
          ${list.length === 0 ? '<p class="text-sm text-slate-400">まだ動画がありません。「動画をアップロード」から追加してください。</p>' : `
          <div class="grid md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            ${list.map(v => `
              <div class="fxv-card rounded-xl border overflow-hidden ${v.enabled ? 'border-slate-200' : 'border-slate-200 opacity-60'}">
                <div class="aspect-video bg-black relative">
                  ${v.poster ? `<img src="${v.poster}" class="w-full h-full object-contain">` : `<div class="w-full h-full flex items-center justify-center text-slate-500"><i class="fas fa-film text-3xl"></i></div>`}
                  <button class="fx-prev absolute inset-0 flex items-center justify-center bg-black/30 hover:bg-black/50 text-white" data-id="${v.id}" title="プレビュー再生"><i class="fas fa-circle-play text-5xl drop-shadow"></i></button>
                  <span class="absolute top-1.5 left-1.5 px-2 py-0.5 rounded bg-black/60 text-white text-[10px] font-bold">${fmtDur(v.duration)}|${fmtSize(v.size)}</span>
                  ${!v.enabled ? '<span class="absolute top-1.5 right-1.5 px-2 py-0.5 rounded bg-slate-700 text-white text-[10px] font-bold">無効</span>' : ''}
                </div>
                <div class="p-3">
                  <input type="text" class="fx-title w-full text-sm font-bold border-b border-transparent focus:border-slate-300 outline-none" value="${esc(v.title)}" data-id="${v.id}" placeholder="タイトル">
                  <div class="flex items-center gap-1.5 mt-2 flex-wrap">
                    <select class="fx-rank text-xs border rounded px-1 py-1 font-bold" data-id="${v.id}" title="ランクを移動">
                      ${FX_RANKS.map(r => `<option value="${r}" ${r === Number(v.rank) ? 'selected' : ''}>${FX_RANK_INFO[r].label}</option>`).join('')}
                    </select>
                    <button class="fx-toggle px-2 py-1 rounded text-xs font-bold ${v.enabled ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-600'}" data-id="${v.id}" data-en="${v.enabled ? 0 : 1}">${v.enabled ? '<i class="fas fa-toggle-on mr-1"></i>有効' : '<i class="fas fa-toggle-off mr-1"></i>無効'}</button>
                    <button class="fx-del ml-auto px-2 py-1 rounded bg-red-50 text-red-500 text-xs font-bold" data-id="${v.id}"><i class="fas fa-trash"></i></button>
                  </div>
                </div>
              </div>`).join('')}
          </div>`}
        </section>`
      }).join('')}`, 'fxlist')
    bindNav()

    // アップロード(ランク別ボタン → 一括アップロードモーダルにランク既定値付きで渡す)
    app.querySelectorAll('.fx-upload').forEach(inp => inp.onchange = e => {
      const files = [...e.target.files]
      if (!files.length) return
      openBulkUpload(files, Number(inp.dataset.rank))
      inp.value = ''
    })
    document.getElementById('fx-bulk-btn').onclick = () => openBulkUpload([], null)
    // ドラッグ&ドロップ(セクション上にドロップ → そのランク / それ以外 → 未指定)
    const main = app.querySelector('main')
    main.ondragover = e => { e.preventDefault(); const sec = e.target.closest && e.target.closest('.fx-rank-section'); app.querySelectorAll('.fx-rank-section').forEach(x => x.classList.toggle('ring-4', x === sec)); app.querySelectorAll('.fx-rank-section').forEach(x => x.classList.toggle('ring-purple-300', x === sec)) }
    main.ondragleave = e => { if (!main.contains(e.relatedTarget)) app.querySelectorAll('.fx-rank-section').forEach(x => x.classList.remove('ring-4', 'ring-purple-300')) }
    main.ondrop = e => {
      e.preventDefault()
      app.querySelectorAll('.fx-rank-section').forEach(x => x.classList.remove('ring-4', 'ring-purple-300'))
      const files = [...(e.dataTransfer?.files || [])].filter(f => f.type.startsWith('video/') || /\.(mp4|webm|mov|m4v)$/i.test(f.name))
      if (!files.length) return toast('動画ファイルをドロップしてください', true)
      const sec = e.target.closest && e.target.closest('.fx-rank-section')
      openBulkUpload(files, sec ? Number(sec.dataset.rank) : null)
    }

    // ランダム再生
    const randLog = document.getElementById('fx-rand-log')
    const pickRank = mode => {
      const enabled = videos.filter(v => v.enabled)
      const ranksWith = [...new Set(enabled.map(v => Number(v.rank)))]
      if (mode === 'any') return ranksWith[Math.floor(Math.random() * ranksWith.length)]
      if (mode === 'weighted') {
        // 実際の抽選に近い分布: ハズレ60% 青18% 緑10% 赤7% 金4% 虹1%
        const W = { 0: 60, 2: 18, 3: 10, 4: 7, 5: 4, 6: 1 }
        const r = Math.random() * 100; let acc = 0
        for (const k of [0, 2, 3, 4, 5, 6]) { acc += W[k]; if (r < acc) return k }
        return 0
      }
      return Number(mode)
    }
    let randRunning = false
    const runRandom = async (mode, count) => {
      if (randRunning) return
      randRunning = true
      const btn = document.getElementById('fx-rand-play')
      btn.disabled = true; btn.classList.add('opacity-60')
      randLog.innerHTML = ''
      for (let i = 0; i < count; i++) {
        const rank = pickRank(mode)
        const res = await VideoFX.play({ bestRank: rank })
        const info = FX_RANK_INFO[rank]
        const used = res.usedRank != null ? FX_RANK_INFO[res.usedRank] : null
        randLog.insertAdjacentHTML('afterbegin', `<div class="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-50 border">
          <span class="text-xs text-slate-400 w-10">#${i + 1}</span>
          <span class="px-2 py-0.5 rounded text-xs font-black text-white" style="background:${info.color}">${info.label}</span>
          ${res.played ? `<span class="font-bold text-sm">${esc(res.video?.title || '')}</span>${res.usedRank !== rank ? `<span class="text-xs text-amber-600 font-bold">(${used.label} で代用)</span>` : ''}<span class="text-xs text-slate-400 ml-auto">${res.reason === 'skip' ? 'スキップ' : res.reason === 'ended' ? '再生完了' : res.reason}</span>`
                     : `<span class="text-xs text-red-500 font-bold">再生できる動画がありません</span>`}
        </div>`)
        if (!res.played) break
        if (i < count - 1) await new Promise(r => setTimeout(r, 400))
      }
      btn.disabled = false; btn.classList.remove('opacity-60')
      randRunning = false
    }
    document.getElementById('fx-rand-play').onclick = () => runRandom(document.getElementById('fx-rand-rank').value, Number(document.getElementById('fx-rand-count').value))
    app.querySelectorAll('.fx-rank-rand').forEach(b => b.onclick = () => {
      document.getElementById('fx-rand-rank').value = b.dataset.rank
      runRandom(b.dataset.rank, 1)
    })
    // プレビュー
    app.querySelectorAll('.fx-prev').forEach(b => b.onclick = async () => {
      const v = videos.find(x => x.id === Number(b.dataset.id))
      await VideoFX.play({ bestRank: Number(v.rank), videoId: v.id })
    })
    // タイトル
    app.querySelectorAll('.fx-title').forEach(inp => inp.onchange = async () => {
      try { await api.put(`/api/admin/fx/videos/${inp.dataset.id}`, { title: inp.value.trim() || 'untitled' }); toast('タイトルを更新しました') } catch (e) { toast(errMsg(e), true) }
    })
    // ランク移動
    app.querySelectorAll('.fx-rank').forEach(sel => sel.onchange = async () => {
      try { await api.put(`/api/admin/fx/videos/${sel.dataset.id}`, { rank: Number(sel.value) }); toast('ランクを変更しました'); VideoFX.invalidate(); loadFxVideos() } catch (e) { toast(errMsg(e), true) }
    })
    // 有効/無効
    app.querySelectorAll('.fx-toggle').forEach(b => b.onclick = async () => {
      try { await api.put(`/api/admin/fx/videos/${b.dataset.id}`, { enabled: Number(b.dataset.en) === 1 }); VideoFX.invalidate(); loadFxVideos() } catch (e) { toast(errMsg(e), true) }
    })
    // 削除
    app.querySelectorAll('.fx-del').forEach(b => b.onclick = async () => {
      if (!confirm('この演出動画を削除しますか?(ファイルも削除されます)')) return
      try { await api.delete(`/api/admin/fx/videos/${b.dataset.id}`); toast('削除しました'); VideoFX.invalidate(); loadFxVideos() } catch (e) { toast(errMsg(e), true) }
    })
  }

  // ---------- 設定 ----------
  function renderSettings() {
    app.innerHTML = layout(`
      <h2 class="text-2xl font-black mb-6">設定</h2>
      <div class="bg-white rounded-2xl shadow p-6 max-w-lg">
        <h3 class="font-black mb-4"><i class="fas fa-key mr-2 text-amber-500"></i>パスワード変更</h3>
        <label class="block mb-3"><span class="text-sm font-bold text-slate-600">管理画面パスワード(現在ログイン中のもの)</span>
          <input id="new-admin" type="text" class="w-full mt-1 px-3 py-2.5 rounded-lg border" placeholder="変更する場合のみ入力"></label>
        <label class="block mb-5"><span class="text-sm font-bold text-slate-600">抽選スタッフパスワード(購入時に店員が入力)</span>
          <input id="new-draw" type="text" class="w-full mt-1 px-3 py-2.5 rounded-lg border" placeholder="変更する場合のみ入力"></label>
        <button id="save-pass" class="w-full py-3 rounded-xl bg-slate-800 text-white font-black">保存</button>
        <hr class="my-6">
        <button id="logout" class="w-full py-3 rounded-xl bg-red-50 text-red-600 font-black">ログアウト</button>
      </div>
      <div class="bg-white rounded-2xl shadow p-6 max-w-lg mt-6">
        <h3 class="font-black mb-1"><i class="fas fa-print mr-2 text-indigo-600"></i>当選チケット印刷連携</h3>
        <p class="text-xs text-slate-500 mb-4">結果画面の「チケットを印刷」で、ポイント交換分は合計ptを割引チケット1枚、その他の景品は1つずつ店頭プリンターで印刷します。※ホスティング基盤の制約でサーバー間通信ができないため、印刷APIは店頭タブレットのブラウザから直接呼び出します(APIキーはブラウザへ配信されます。店外に公開されるURLではないことをご確認ください)。</p>
        <div id="tk-status" class="text-sm font-bold mb-3 text-slate-500">読み込み中…</div>
        <label class="flex items-center gap-2 mb-3 font-bold text-sm"><input id="tk-enabled" type="checkbox" class="accent-indigo-600 w-4 h-4">チケット印刷を有効にする</label>
        <label class="block mb-3"><span class="text-sm font-bold text-slate-600">APIキー</span>
          <input id="tk-key" type="password" autocomplete="new-password" class="w-full mt-1 px-3 py-2.5 rounded-lg border" placeholder="変更する場合のみ入力"></label>
        <label class="block mb-3"><span class="text-sm font-bold text-slate-600">プリンターID</span>
          <input id="tk-printer" type="text" class="w-full mt-1 px-3 py-2.5 rounded-lg border" placeholder="store1-reg1"></label>
        <label class="block mb-4"><span class="text-sm font-bold text-slate-600">印刷システムURL</span>
          <input id="tk-base" type="text" class="w-full mt-1 px-3 py-2.5 rounded-lg border text-xs" placeholder="https://..."></label>
        <div class="flex gap-2">
          <button id="tk-save" class="flex-1 py-3 rounded-xl bg-indigo-600 text-white font-black"><i class="fas fa-floppy-disk mr-2"></i>保存</button>
          <button id="tk-test" class="flex-1 py-3 rounded-xl bg-white border-2 border-indigo-300 text-indigo-700 font-black"><i class="fas fa-print mr-2"></i>テスト印刷</button>
        </div>
      </div>`, 'settings')
    bindNav()
    // チケット連携設定
    const loadTk = async () => {
      try {
        const { data } = await api.get('/api/admin/ticket-config')
        document.getElementById('tk-enabled').checked = !!data.enabled
        document.getElementById('tk-printer').value = data.printer || ''
        document.getElementById('tk-base').value = data.base || ''
        document.getElementById('tk-status').innerHTML = data.hasKey
          ? `<span class="text-emerald-600"><i class="fas fa-circle-check mr-1"></i>APIキー設定済み${data.keyFromEnv ? '(環境変数)' : ''}</span>${data.enabled ? '' : ' <span class="text-slate-400">/ 現在無効</span>'}`
          : '<span class="text-red-500"><i class="fas fa-triangle-exclamation mr-1"></i>APIキー未設定(印刷ボタンは表示されません)</span>'
      } catch (e) { document.getElementById('tk-status').textContent = errMsg(e) }
    }
    loadTk()
    document.getElementById('tk-save').onclick = async () => {
      const key = document.getElementById('tk-key').value.trim()
      try {
        await api.put('/api/admin/ticket-config', { enabled: document.getElementById('tk-enabled').checked, printer: document.getElementById('tk-printer').value, base: document.getElementById('tk-base').value, key: key || undefined })
        document.getElementById('tk-key').value = ''
        toast('チケット連携設定を保存しました'); loadTk()
      } catch (e) { toast(errMsg(e), true) }
    }
    document.getElementById('tk-test').onclick = async function () {
      if (this.dataset.busy) return
      this.dataset.busy = '1'; this.classList.add('opacity-60')
      try {
        // 接続情報を取得し、ブラウザから印刷APIを直接呼ぶ(サーバー間通信はブロックされるため)
        const { data: conn } = await api.get('/api/admin/ticket-config/connection')
        const rs = await TicketClient.issue(conn, [{ prize_rank: 'TEST', prize_name: '連携テスト', points: 1, lottery_name: 'オリパシステム接続テスト', external_ref: `oripa-test-${Date.now()}` }])
        toast(`テストチケットを発行しました(No.${rs[0]?.ticket?.code})。プリンターをご確認ください`)
      } catch (e) { toast(e.fatal ? e.message : errMsg(e), true) }
      finally { delete this.dataset.busy; this.classList.remove('opacity-60') }
    }
    document.getElementById('save-pass').onclick = async () => {
      const na = document.getElementById('new-admin').value.trim()
      const nd = document.getElementById('new-draw').value.trim()
      if (!na && !nd) return toast('変更内容がありません', true)
      try {
        await api.post('/api/admin/password', { newAdmin: na || undefined, newDraw: nd || undefined })
        if (na) { PASS = na; sessionStorage.setItem('admin_pass', na) }
        toast('パスワードを更新しました')
      } catch (e) { toast(errMsg(e), true) }
    }
    document.getElementById('logout').onclick = () => { PASS = ''; sessionStorage.removeItem('admin_pass'); renderLogin() }
  }

  // 初期化
  if (PASS) loadList()
  else renderLogin()
})()
