// ===== 実施画面(フロント) =====
(() => {
  const app = document.getElementById('app')
  const state = {
    view: 'list',        // list | detail | select | fx | result | history
    oripas: [],
    current: null,       // {oripa, prizes, drawn_count}
    ticketCount: 0,
    selected: new Set(),
    drawnInRange: new Set(),
    page: 0,
    pageSize: 500,
    sortMode: 'asc',     // asc | remain
    lastResult: null,
    drawing: false,
    randomBusy: false,
    ticketsAvailable: false,  // チケット印刷連携が設定済みか
    ticketConn: null          // {base, printer, key} ブラウザから印刷APIを直接呼ぶための接続情報
  }
  axios.get('/api/tickets/available').then(r => { state.ticketsAvailable = !!r.data.available; if (r.data.available) state.ticketConn = { base: r.data.base, printer: r.data.printer, key: r.data.key } }).catch(() => { })
  const yen = n => Number(n || 0).toLocaleString('ja-JP')
  const esc = s => String(s ?? '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]))
  // 白背景で見える表示色(白ランクはグレー化)
  const dispC = rank => rank <= 0 ? '#94a3b8' : (rank === 1 ? '#9ca3af' : VideoFX.COLORS[rank].css)
  // 演出動画一覧を事前に読み込んでおく(演出開始を高速化)
  VideoFX.loadList()

  // ---------- 共通UI ----------
  function muteBtn() {
    return `<button id="mute-btn" class="fixed top-4 right-4 z-[60] w-12 h-12 rounded-full bg-white hover:bg-slate-100 border border-slate-300 shadow text-xl">
      <i class="fas ${SFX.muted ? 'fa-volume-xmark text-red-500' : 'fa-volume-high text-slate-700'}"></i></button>`
  }
  function bindMute() {
    const b = document.getElementById('mute-btn')
    if (b) b.onclick = () => { SFX.toggleMute(); b.querySelector('i').className = `fas ${SFX.muted ? 'fa-volume-xmark text-red-500' : 'fa-volume-high text-slate-700'}` }
  }
  function toast(text, isErr = false) {
    const t = document.createElement('div')
    t.className = `fixed top-6 left-1/2 -translate-x-1/2 z-[99] px-6 py-3 rounded-xl font-bold text-white shadow-2xl ${isErr ? 'bg-red-600' : 'bg-emerald-600'}`
    t.textContent = text
    document.body.appendChild(t)
    setTimeout(() => t.remove(), 2800)
    if (isErr) SFX.error()
  }
  // fit: 'contain' = 見切れなし(画面比が違う場合は余白) / 'cover' = 敷き詰め
  function thumbHtml(o, cls = '', fit = 'contain') {
    if (o.thumbnail) return `<img src="${o.thumbnail}" class="w-full h-full object-${fit} ${cls}" alt="${esc(o.name)}">`
    return `<div class="w-full h-full flex items-center justify-center bg-gradient-to-br from-amber-50 via-white to-orange-100 ${cls}">
      <div class="text-center px-4"><i class="fas fa-gift text-5xl text-amber-400 mb-3"></i>
      <div class="text-2xl font-black text-slate-700">${esc(o.name)}</div></div></div>`
  }

  // ---------- 一覧 ----------
  async function renderList() {
    state.view = 'list'
    clearDetailIdle()
    const { data } = await axios.get('/api/oripas')
    state.oripas = data.oripas
    app.innerHTML = `
      ${muteBtn()}
      <div class="w-full h-full flex flex-col bg-gradient-to-b from-white via-slate-50 to-white overflow-hidden">
        <header class="flex items-center justify-between px-4 py-1 border-b border-amber-300 bg-white shrink-0">
          <h1 class="flex items-center gap-3 min-w-0"><img src="/static/logo.png" alt="トレカカフェ クラブクラブ" class="h-11 w-auto shrink-0"><span class="text-slate-800 text-xl font-black tracking-wider">オリパ抽選</span></h1>
          <button id="history-btn" class="px-4 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 shadow-sm font-bold text-sm mr-16"><i class="fas fa-clock-rotate-left mr-2"></i>抽選履歴</button>
        </header>
        <main class="flex-1 min-h-0 overflow-y-auto nice-scroll px-2 py-2">
          ${state.oripas.length === 0
            ? `<div class="h-full flex items-center justify-center text-slate-500 text-2xl"><i class="fas fa-box-open mr-3"></i>現在販売中のオリパはありません</div>`
            : `<div class="oripa-grid">${state.oripas.map(o => {
              const remain = o.total_tickets - o.drawn_count
              const pct = Math.round((o.drawn_count / o.total_tickets) * 100)
              return `<article class="oripa-thumb oripa-card rounded-xl overflow-hidden bg-slate-900 border-2 border-amber-300 shadow-md relative" data-id="${o.id}">
                ${thumbHtml(o)}
                ${remain === 0 ? '<div class="absolute inset-0 bg-white/75 flex items-center justify-center"><span class="text-4xl font-black text-red-500 rotate-[-12deg] border-4 border-red-500 px-6 py-2 rounded bg-white/80">SOLD OUT</span></div>' : ''}
                <div class="oripa-card-info absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 px-3 pb-2 pt-6 text-white">
                  <h2 class="text-lg font-black truncate min-w-0">${esc(o.name)}</h2>
                  <div class="flex items-baseline gap-3 shrink-0 font-black">
                    <span class="text-xl text-amber-300">¥${yen(o.price_per_ticket)}<span class="text-xs font-bold">/口</span></span>
                    <span class="text-base ${remain < o.total_tickets * .1 ? 'text-red-300' : 'text-emerald-300'}">残り ${yen(remain)}<span class="text-xs font-bold">/${yen(o.total_tickets)}</span></span>
                  </div>
                </div>
                <div class="absolute left-0 bottom-0 h-1 bg-white/30 w-full"><div class="h-full bg-gradient-to-r from-amber-400 to-red-500" style="width:${pct}%"></div></div>
              </article>`
            }).join('')}</div>`}
        </main>
      </div>`
    bindMute()
    document.getElementById('history-btn').onclick = () => { SFX.tap(); renderHistory() }
    app.querySelectorAll('.oripa-thumb').forEach(el => el.onclick = () => { SFX.tap(); openDetail(Number(el.dataset.id)) })
  }

  // ---------- 詳細(サムネ大画面 + 購入開始) ----------
  async function openDetail(id) {
    const { data } = await axios.get(`/api/oripas/${id}`)
    state.current = data
    renderDetail()
  }
  // 詳細画面の自動復帰: 5分間操作がなければ一覧へ戻る(画面を離れたら自動解除)
  const DETAIL_IDLE_MS = 5 * 60 * 1000
  let detailIdleTimer = null
  function clearDetailIdle() { if (detailIdleTimer) { clearTimeout(detailIdleTimer); detailIdleTimer = null } }
  function armDetailIdle() {
    clearDetailIdle()
    detailIdleTimer = setTimeout(() => {
      detailIdleTimer = null
      // 詳細画面のまま & 店員入力モーダルが開いていない場合のみ戻る
      if (state.view === 'detail' && !document.getElementById('staff-modal') && !document.getElementById('winlist-modal')) renderList()
      else if (state.view === 'detail') armDetailIdle() // モーダル操作中は延長
    }, DETAIL_IDLE_MS)
  }
  function renderDetail() {
    state.view = 'detail'
    armDetailIdle()
    const { oripa: o, prizes, drawn_count } = state.current
    const remain = o.total_tickets - drawn_count
    app.innerHTML = `
      ${muteBtn()}
      <div class="w-full h-full relative overflow-hidden bg-black">
        <div class="absolute inset-0">${thumbHtml(o)}</div>
        <button id="back-btn" class="absolute top-4 left-4 z-20 px-5 py-2.5 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 shadow font-bold"><i class="fas fa-arrow-left mr-2"></i>一覧へ</button>
        <div class="absolute inset-x-0 bottom-0 z-10 px-8 pb-6 flex items-end justify-between gap-8">
          <div class="min-w-0 detail-info">
            <h1 class="text-4xl md:text-5xl font-black text-white truncate">${esc(o.name)}</h1>
            <div class="flex items-center gap-6 mt-2 text-2xl font-black">
              <span class="text-amber-300">¥${yen(o.price_per_ticket)}/口</span>
              <span class="text-white">合計 ${yen(o.total_tickets)}口</span>
              <span class="${remain < o.total_tickets * .1 ? 'text-red-300' : 'text-emerald-300'}">残り ${yen(remain)}口</span>
            </div>
          </div>
          <div class="shrink-0 flex items-end gap-3">
          ${isDq(o) && demoPrizes(prizes).length ? `<button id="demo-btn" class="shrink-0 w-[84px] h-[64px] rounded-xl bg-slate-900/80 hover:bg-slate-900 text-white border border-white/60 shadow-xl flex flex-col items-center justify-center gap-1"><i class="fas fa-circle-play text-xl text-amber-300"></i><span class="text-xs font-black leading-none">デモ再生</span></button>` : ''}
          ${isDq(o) && winListOf(prizes).length ? `<button id="winlist-btn" class="shrink-0 w-[110px] h-[88px] rounded-2xl bg-white/95 hover:bg-white text-slate-800 border-2 border-amber-400 shadow-2xl flex flex-col items-center justify-center gap-1.5"><i class="fas fa-crown text-2xl text-amber-500"></i><span class="text-base font-black leading-none">あたり一覧</span></button>` : ''}
          ${remain > 0 ? `<button id="buy-btn" class="btn-glow shrink-0 px-12 py-6 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-400 hover:to-orange-500 text-3xl font-black text-white border-2 border-white/80 shadow-2xl">
            <i class="fas fa-play mr-3"></i>購入して抽選する</button>`
          : `<div class="shrink-0 px-12 py-6 rounded-2xl bg-white text-3xl font-black text-red-500 border-4 border-red-400 shadow-lg">SOLD OUT</div>`}
          </div>
        </div>
      </div>`
    bindMute()
    document.getElementById('back-btn').onclick = () => { SFX.tap(); document.getElementById('winlist-modal')?.remove(); renderList() }
    const bb = document.getElementById('buy-btn')
    if (bb) bb.onclick = () => { SFX.tap(); armDetailIdle(); staffModal() }
    const wb = document.getElementById('winlist-btn')
    if (wb) wb.onclick = () => { SFX.tap(); armDetailIdle(); winListModal() }
    const db = document.getElementById('demo-btn')
    if (db) db.onclick = () => { SFX.tap(); playDemo() }
  }
  // ---------- デモ再生(ドパドパクエストのオリパのみ。抽選も記録もしない) ----------
  // 必ず100口分を回し、1番のあたり(一番ポイントの高い景品)が必ず入る。残り99口は景品構成の口数の割合でランダムに選ぶ
  const DEMO_TICKETS = 100
  const demoPrizes = prizes => (prizes || []).filter(p => Number(p.quantity) > 0)
  function buildDemoDraw() {
    const prizes = demoPrizes(state.current.prizes)
    if (!prizes.length) return null
    const topIdx = prizes.map((p, i) => i).sort((a, b) => (Number(prizes[b].points) || 0) - (Number(prizes[a].points) || 0) || (Number(prizes[b].rank) || 0) - (Number(prizes[a].rank) || 0) || a - b)[0]
    const top = prizes[topIdx]
    const rnd = n => crypto.getRandomValues(new Uint32Array(1))[0] % n
    const full = prizes.map(p => Number(p.quantity) || 0)
    const counts = full.slice(); counts[topIdx]--          // 1番のあたりは1口確定
    let left = counts.reduce((a, b) => a + b, 0)
    let points = Number(top.points) || 0
    for (let k = 0; k < DEMO_TICKETS - 1; k++) {
      if (left <= 0) { for (let j = 0; j < counts.length; j++) counts[j] = full[j]; left = counts.reduce((a, b) => a + b, 0) } // 総口数が100口未満のオリパは補充して続ける
      let r = rnd(left), j = 0
      while (r >= counts[j]) { r -= counts[j]; j++ }
      counts[j]--; left--
      points += Number(prizes[j].points) || 0
    }
    points = Math.min(9999999, Math.max(50, points))
    return { id: 'DEMO', points, seed: crypto.getRandomValues(new Uint32Array(1))[0], demo: true, prize: { name: `${String(top.name || '景品').slice(0, 76)}＋α`, image: top.image ? new URL(top.image, location.origin).href : '' } }
  }
  async function playDemo() {
    if (state.demoBusy) return
    const d = buildDemoDraw()
    if (!d) return toast('景品が設定されていません', true)
    state.demoBusy = true
    clearDetailIdle()
    state.view = 'demo'
    lockScreen('デモの準備中…')
    try {
      await DQ.play(d, { demo: true, onShow: unlockScreen })
    } catch (e) {
      DQ.hide(); toast(e.message || 'デモを再生できませんでした', true)
    } finally { unlockScreen(); state.demoBusy = false }
    document.getElementById('winlist-modal')?.remove()
    renderDetail()
  }
  // ---------- あたり一覧(ドパドパクエストのオリパのみ・演出 赤以上・口数は出さない) ----------
  const WIN_LIST_MIN_RANK = 4
  const winListOf = prizes => (prizes || []).filter(p => p.kind === 'win' && Number(p.rank) >= WIN_LIST_MIN_RANK)
  function winListModal() {
    const o = state.current.oripa
    const list = winListOf(state.current.prizes)  // 管理画面で決めた並び順(実施画面の表示順)のまま
    const m = document.createElement('div')
    m.id = 'winlist-modal'
    m.className = 'fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-6'
    m.innerHTML = `
      <div class="bg-white border-2 border-amber-300 shadow-2xl rounded-2xl w-[1100px] max-w-full max-h-full flex flex-col overflow-hidden">
        <div class="flex items-center justify-between gap-4 px-6 py-4 border-b border-amber-200">
          <div class="min-w-0">
            <h2 class="text-2xl font-black text-amber-600"><i class="fas fa-crown mr-2"></i>あたり一覧</h2>
            <p class="text-slate-500 font-bold truncate">${esc(o.name)}</p>
          </div>
          <button id="winlist-close" class="shrink-0 px-6 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-black text-lg"><i class="fas fa-xmark mr-2"></i>閉じる</button>
        </div>
        <div class="flex-1 overflow-y-auto nice-scroll p-6">
          <div class="grid grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
            ${list.map(p => {
              const C = VideoFX.COLORS[p.rank] || VideoFX.COLORS[0]
              return `<div class="rounded-xl overflow-hidden border-2 bg-white shadow-md" style="border-color:${dispC(p.rank)}">
                <div class="aspect-square bg-slate-100 relative">
                  ${p.image ? `<img src="${p.image}" class="w-full h-full object-cover" loading="lazy">` : '<div class="w-full h-full flex items-center justify-center text-5xl">🎁</div>'}
                  <span class="absolute top-1.5 right-1.5 px-2 py-0.5 rounded text-xs font-black" style="background:${dispC(p.rank)};color:#fff">${C.label}</span>
                </div>
                <div class="p-2 text-center">
                  <div class="text-sm font-bold truncate" style="color:${dispC(p.rank)}">${esc(p.name)}</div>
                  ${Number(p.points) > 0 ? `<div class="text-xs font-black text-slate-500">${ptf(p.points)}pt</div>` : ''}
                </div>
              </div>`
            }).join('')}
          </div>
        </div>
      </div>`
    document.body.appendChild(m)
    const close = () => { SFX.tap(); m.remove() }
    m.querySelector('#winlist-close').onclick = close
    m.addEventListener('click', e => { if (e.target === m) close() })
  }
  // 詳細画面でのタップでタイマーを延長(操作中は戻らない)。モーダルは body 直下なので document で拾う
  document.addEventListener('pointerdown', () => { if (state.view === 'detail') armDetailIdle() }, { passive: true })

  // ---------- 店員入力モーダル(口数+パスワード) ----------
  function staffModal() {
    const o = state.current.oripa
    const remain = o.total_tickets - state.current.drawn_count
    const max = Math.min(remain, 500)
    const m = document.createElement('div')
    m.id = 'staff-modal'
    m.className = 'fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/50 backdrop-blur-sm'
    m.innerHTML = `
      <div class="bg-white border-2 border-amber-300 shadow-2xl rounded-2xl p-8 w-[520px] max-w-[92vw]">
        <h2 class="text-2xl font-black text-amber-600 mb-1"><i class="fas fa-user-tie mr-2"></i>店員確認</h2>
        <p class="text-slate-400 mb-6">購入口数とパスワードを入力してください</p>
        <label class="block mb-4">
          <span class="text-sm font-bold text-slate-600">購入口数(残り${yen(remain)}口/1回最大${yen(max)}口)</span>
          <div class="flex items-center gap-3 mt-1">
            <button class="cnt-adj w-14 h-14 rounded-xl bg-slate-100 border border-slate-300 text-slate-700 text-2xl font-black" data-d="-1">−</button>
            <input id="ticket-count" type="number" min="1" max="${max}" value="1" class="flex-1 h-14 rounded-xl bg-white border border-slate-300 text-center text-3xl font-black text-slate-800">
            <button class="cnt-adj w-14 h-14 rounded-xl bg-slate-100 border border-slate-300 text-slate-700 text-2xl font-black" data-d="1">+</button>
          </div>
          <div class="flex gap-2 mt-2">${[1, 5, 10, 20, 50].filter(v => v <= max).map(v => `<button class="cnt-set flex-1 py-2 rounded-lg bg-slate-100 border border-slate-200 text-slate-700 font-bold hover:bg-slate-200" data-v="${v}">${v}口</button>`).join('')}</div>
        </label>
        <div id="price-view" class="text-right text-xl font-bold text-amber-600 mb-4">合計 ¥${yen(o.price_per_ticket)}</div>
        <label class="block mb-6">
          <span class="text-sm font-bold text-slate-600">スタッフパスワード</span>
          <input id="staff-pass" type="password" inputmode="numeric" class="w-full h-14 mt-1 rounded-xl bg-white border border-slate-300 text-center text-2xl tracking-[.5em] text-slate-800" placeholder="****">
        </label>
        <div class="flex gap-3">
          <button id="modal-cancel" class="flex-1 py-4 rounded-xl bg-slate-100 border border-slate-300 text-slate-700 font-bold text-lg">キャンセル</button>
          <button id="modal-ok" class="flex-1 py-4 rounded-xl bg-gradient-to-r from-amber-500 to-orange-600 font-black text-lg text-white">${isDq(o) ? '確認へ' : '番号選択へ'} <i class="fas fa-arrow-right ml-1"></i></button>
        </div>
      </div>`
    document.body.appendChild(m)
    if (isDq(o)) DQ.warm()  // ドパドパクエストの画面を先に読み込んでおく
    const cntInput = m.querySelector('#ticket-count')
    const updPrice = () => {
      let v = Math.max(1, Math.min(max, Number(cntInput.value) || 1))
      m.querySelector('#price-view').textContent = `合計 ¥${yen(v * o.price_per_ticket)}`
    }
    cntInput.oninput = updPrice
    m.querySelectorAll('.cnt-adj').forEach(b => b.onclick = () => { SFX.tap(); cntInput.value = Math.max(1, Math.min(max, (Number(cntInput.value) || 1) + Number(b.dataset.d))); updPrice() })
    m.querySelectorAll('.cnt-set').forEach(b => b.onclick = () => { SFX.tap(); cntInput.value = b.dataset.v; updPrice() })
    m.querySelector('#modal-cancel').onclick = () => { SFX.tap(); m.remove() }
    m.querySelector('#modal-ok').onclick = async function () {
      if (this.disabled) return
      this.disabled = true
      setTimeout(() => { this.disabled = false }, 1200)
      SFX.tap()
      const count = Math.max(1, Math.min(max, Number(cntInput.value) || 0))
      const pass = m.querySelector('#staff-pass').value
      if (!pass) return toast('パスワードを入力してください', true)
      const { data } = await axios.post('/api/auth/verify', { password: pass, scope: 'draw' })
      if (!data.ok) return toast('パスワードが違います', true)
      state.ticketCount = count
      state.drawPass = pass
      state.selected = new Set()
      state.page = 0
      state.sortMode = 'asc'
      SFX.ok()
      // ドパドパクエストのオリパ: 番号はランダムで選び、「抽選する」の確認ボタンを出す
      if (isDq(o)) { dqConfirm(m, count); return }
      m.remove()
      renderSelect()
    }
  }

  // ---------- 番号選択 ----------
  async function fetchRange() {
    const o = state.current.oripa
    const from = state.page * state.pageSize + 1
    const to = Math.min(o.total_tickets, (state.page + 1) * state.pageSize)
    const { data } = await axios.get(`/api/oripas/${o.id}/range`, { params: { from, to } })
    state.drawnInRange = new Set(data.drawn)
    return { from, to }
  }
  async function renderSelect() {
    state.view = 'select'
    const o = state.current.oripa
    // 番号選択中に演出動画を事前バッファ(抽選時の読み込み待ちを短縮)
    VideoFX.preload().catch(() => {})
    const { from, to } = await fetchRange()
    const totalPages = Math.ceil(o.total_tickets / state.pageSize)
    let nums = []
    for (let n = from; n <= to; n++) nums.push(n)
    if (state.sortMode === 'remain') {
      nums = [...nums.filter(n => !state.drawnInRange.has(n)), ...nums.filter(n => state.drawnInRange.has(n))]
    }
    const remainCnt = state.ticketCount - state.selected.size
    app.innerHTML = `
      ${muteBtn()}
      <div class="w-full h-full flex flex-col bg-slate-50">
        <header class="flex items-center justify-between pl-6 pr-20 py-3 border-b border-amber-300 bg-white gap-4 flex-wrap">
          <div class="flex items-center gap-4">
            <button id="back-btn" class="px-4 py-2 rounded-xl bg-white border border-slate-300 text-slate-700 shadow-sm font-bold"><i class="fas fa-arrow-left"></i></button>
            <h1 class="text-xl font-black truncate max-w-[30vw]">${esc(o.name)}</h1>
          </div>
          <div class="flex items-center gap-3 flex-wrap">
            <div class="px-5 py-2 rounded-xl bg-amber-50 border border-amber-400 text-amber-600 font-black text-xl">
              あと <span id="remain-count" class="text-3xl">${remainCnt}</span> 個選べます
            </div>
            <button id="sort-btn" class="px-4 py-2.5 rounded-xl bg-white border border-slate-300 text-slate-700 shadow-sm font-bold"><i class="fas fa-sort mr-1"></i>${state.sortMode === 'asc' ? '番号順' : '残数字優先'}</button>
            <button id="random-btn" class="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 font-bold text-white shadow-sm"><i class="fas fa-dice mr-1"></i>残り分ランダム</button>
            <button id="clear-btn" class="px-4 py-2.5 rounded-xl bg-white border border-slate-300 text-slate-700 shadow-sm font-bold"><i class="fas fa-eraser mr-1"></i>クリア</button>
            <button id="start-btn" class="btn-glow px-8 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-600 font-black text-lg text-white ${state.selected.size === state.ticketCount ? 'ready-pulse' : 'opacity-40 pointer-events-none'}" ${state.selected.size === state.ticketCount ? 'data-ready-fx="1"' : ''}>
              <i class="fas fa-bolt mr-2"></i>抽選スタート!</button>
          </div>
        </header>
        <div class="px-6 py-2 flex items-center justify-between text-sm text-slate-500 border-b border-slate-200 bg-white">
          <div>選択中: <span id="sel-view" class="text-amber-600 font-bold">${[...state.selected].sort((a, b) => a - b).slice(0, 30).join(', ')}${state.selected.size > 30 ? ` 他${state.selected.size - 30}件` : ''}</span></div>
          ${totalPages > 1 ? `<div class="flex items-center gap-2">
            <button id="pg-prev" class="px-3 py-1 rounded bg-white border border-slate-300 text-slate-600 ${state.page === 0 ? 'opacity-30 pointer-events-none' : ''}"><i class="fas fa-chevron-left"></i></button>
            <select id="pg-sel" class="bg-white border border-slate-300 rounded px-2 py-1 text-slate-700">
              ${Array.from({ length: totalPages }, (_, i) => `<option value="${i}" ${i === state.page ? 'selected' : ''}>${i * state.pageSize + 1}〜${Math.min(o.total_tickets, (i + 1) * state.pageSize)}</option>`).join('')}
            </select>
            <button id="pg-next" class="px-3 py-1 rounded bg-white border border-slate-300 text-slate-600 ${state.page >= totalPages - 1 ? 'opacity-30 pointer-events-none' : ''}"><i class="fas fa-chevron-right"></i></button>
          </div>` : ''}
        </div>
        <main id="num-scroll" class="flex-1 overflow-y-auto nice-scroll p-5 touch-scroll">
          <div class="numgrid" id="numgrid">${nums.map(n => {
            const drawn = state.drawnInRange.has(n)
            const sel = state.selected.has(n)
            return `<div class="numcell ${drawn ? 'drawn' : ''} ${sel ? 'sel' : ''}" data-n="${n}">${n}</div>`
          }).join('')}</div>
          <p class="text-center text-xs text-slate-400 mt-4 pb-6"><i class="fas fa-hand-pointer mr-1"></i>タップで1つずつ選択|指で横になぞると連続選択(選択済みをなぞると解除)</p>
        </main>
      </div>`
    bindMute()
    document.getElementById('back-btn').onclick = () => { SFX.tap(); renderDetail() }
    document.getElementById('sort-btn').onclick = () => { SFX.tap(); state.sortMode = state.sortMode === 'asc' ? 'remain' : 'asc'; renderSelect() }
    document.getElementById('clear-btn').onclick = () => { SFX.tap(); state.selected.clear(); renderSelect() }
    const pgSel = document.getElementById('pg-sel')
    if (pgSel) {
      pgSel.onchange = () => { state.page = Number(pgSel.value); renderSelect() }
      document.getElementById('pg-prev').onclick = () => { state.page--; renderSelect() }
      document.getElementById('pg-next').onclick = () => { state.page++; renderSelect() }
    }
    // 残り分ランダム: 押した瞬間(pointerdown)にロックして連打を防止。番号が選べるまでは番号グリッドもロックし、
    // 選べたら再描画されて再度選択・解除が可能になる
    const randomBtn = document.getElementById('random-btn')
    const randomPick = async () => {
      if (state.randomBusy || state.drawing) return
      const need = state.ticketCount - state.selected.size
      SFX.tap()
      if (need <= 0) return toast('もう選択済みです', true)
      state.randomBusy = true
      randomBtn.disabled = true
      randomBtn.classList.add('opacity-60', 'pointer-events-none')
      randomBtn.innerHTML = '<i class="fas fa-circle-notch fa-spin mr-1"></i>選択中…'
      const grid = document.getElementById('numgrid'); if (grid) grid.classList.add('locked')
      try {
        const { data } = await axios.post(`/api/oripas/${o.id}/random`, { count: need, exclude: [...state.selected] }, { timeout: 20000 })
        if (!data.numbers || data.numbers.length === 0) { toast('選べる番号が見つかりません', true); return }
        data.numbers.forEach(n => { if (state.selected.size < state.ticketCount) state.selected.add(n) })
        SFX.ok()
      } catch (e) {
        toast(e.response?.data?.error || 'ランダム選択に失敗しました。もう一度お試しください', true)
      } finally {
        state.randomBusy = false
        if (state.view === 'select') renderSelect()
      }
    }
    randomBtn.addEventListener('pointerdown', e => { e.preventDefault(); randomPick() })
    randomBtn.addEventListener('click', e => { e.preventDefault(); randomPick() })
    bindNumberGrid()
    const startBtn = document.getElementById('start-btn')
    // タッチ検知(pointerdown)の瞬間にロック → 連打・二重送信を防止。click は pointer 非対応環境のフォールバック
    startBtn.addEventListener('pointerdown', e => { e.preventDefault(); startDraw() })
    startBtn.addEventListener('click', e => { e.preventDefault(); startDraw() })
  }

  // ---------- 番号グリッドのタッチ操作(タップ/なぞり連続選択/自動スクロール) ----------
  const vibrate = ms => { try { if (navigator.vibrate) navigator.vibrate(ms) } catch (e) { } }
  function updateSelectionUI() {
    const rc = document.getElementById('remain-count')
    if (rc) rc.textContent = state.ticketCount - state.selected.size
    const sv = document.getElementById('sel-view')
    if (sv) sv.textContent = [...state.selected].sort((a, b) => a - b).slice(0, 30).join(', ') + (state.selected.size > 30 ? ` 他${state.selected.size - 30}件` : '')
    const sb = document.getElementById('start-btn')
    if (sb) {
      const ready = state.selected.size === state.ticketCount
      sb.classList.toggle('opacity-40', !ready)
      sb.classList.toggle('pointer-events-none', !ready)
      if (ready && !sb.dataset.readyFx) { sb.dataset.readyFx = '1'; sb.classList.add('ready-pulse'); SFX.ok(); vibrate([30, 40, 30]) }
      if (!ready) { delete sb.dataset.readyFx; sb.classList.remove('ready-pulse') }
    }
  }
  // 1マスの選択/解除。mode: 'toggle' | 'add' | 'remove'
  let limitToastAt = 0
  function applyCell(cell, mode) {
    if (state.randomBusy || state.drawing) return false
    if (!cell || cell.classList.contains('drawn')) return false
    const n = Number(cell.dataset.n)
    const has = state.selected.has(n)
    if (mode === 'toggle') mode = has ? 'remove' : 'add'
    if (mode === 'add') {
      if (has) return false
      if (state.selected.size >= state.ticketCount) {
        if (Date.now() - limitToastAt > 1500) { limitToastAt = Date.now(); toast(`選べるのは${state.ticketCount}個までです`, true); vibrate(60) }
        return false
      }
      state.selected.add(n); cell.classList.add('sel'); cell.classList.add('pop'); setTimeout(() => cell.classList.remove('pop'), 180)
      SFX.select(); vibrate(10)
    } else {
      if (!has) return false
      state.selected.delete(n); cell.classList.remove('sel'); SFX.deselect(); vibrate(8)
    }
    updateSelectionUI()
    return true
  }
  function bindNumberGrid() {
    const grid = document.getElementById('numgrid')
    const scroller = document.getElementById('num-scroll')
    if (!grid || !scroller) return
    const cellAt = (x, y) => { const el = document.elementFromPoint(x, y); return el && el.classList && el.classList.contains('numcell') ? el : null }

    // マウス(PC)用: クリックはpointerイベント側で処理するのでclickは無効化
    grid.addEventListener('click', e => e.preventDefault())

    let ptr = null // { id, startX, startY, startCell, mode:'pending'|'paint'|'scroll'|'tap', visited:Set, lastX,lastY }
    let autoTimer = null
    const stopAuto = () => { if (autoTimer) { cancelAnimationFrame(autoTimer); autoTimer = null } }
    const autoScroll = () => {
      if (!ptr || ptr.mode !== 'paint') return stopAuto()
      const r = scroller.getBoundingClientRect()
      const edge = 70
      let dy = 0
      if (ptr.lastY < r.top + edge) dy = -Math.ceil((r.top + edge - ptr.lastY) / 4) - 2
      else if (ptr.lastY > r.bottom - edge) dy = Math.ceil((ptr.lastY - (r.bottom - edge)) / 4) + 2
      if (dy !== 0) {
        scroller.scrollTop += dy
        const c = cellAt(ptr.lastX, ptr.lastY)
        if (c && !ptr.visited.has(c)) { ptr.visited.add(c); applyCell(c, ptr.paintMode) }
      }
      autoTimer = requestAnimationFrame(autoScroll)
    }

    grid.addEventListener('pointerdown', e => {
      if (ptr || (e.pointerType === 'mouse' && e.button !== 0)) return
      const cell = cellAt(e.clientX, e.clientY)
      ptr = { id: e.pointerId, startX: e.clientX, startY: e.clientY, lastX: e.clientX, lastY: e.clientY, startCell: cell, mode: 'pending', visited: new Set(), paintMode: null, type: e.pointerType }
      if (cell && !cell.classList.contains('drawn')) cell.classList.add('press')
    })
    const onMove = e => {
      if (!ptr || e.pointerId !== ptr.id) return
      ptr.lastX = e.clientX; ptr.lastY = e.clientY
      if (ptr.mode === 'pending') {
        const dx = e.clientX - ptr.startX, dy = e.clientY - ptr.startY
        const dist = Math.hypot(dx, dy)
        if (dist < 10) return
        // 縦方向優位の動き → スクロール(ブラウザに任せる)。横方向優位 or マウス → なぞり選択
        if (ptr.type !== 'mouse' && Math.abs(dy) > Math.abs(dx) * 1.3) {
          ptr.mode = 'scroll'
          if (ptr.startCell) ptr.startCell.classList.remove('press')
          return
        }
        ptr.mode = 'paint'
        grid.classList.add('painting')
        try { grid.setPointerCapture(e.pointerId) } catch (err) { }
        // なぞり開始マスの状態で「追加」か「解除」を決める
        const sc = ptr.startCell
        ptr.paintMode = (sc && !sc.classList.contains('drawn') && state.selected.has(Number(sc.dataset.n))) ? 'remove' : 'add'
        if (sc) { sc.classList.remove('press'); ptr.visited.add(sc); applyCell(sc, ptr.paintMode) }
        autoScroll()
      }
      if (ptr.mode === 'paint') {
        e.preventDefault()
        // 前回位置から今回位置まで補間して取りこぼしを防ぐ
        const steps = Math.max(1, Math.ceil(Math.hypot(e.clientX - (ptr.prevX ?? e.clientX), e.clientY - (ptr.prevY ?? e.clientY)) / 18))
        for (let i = 1; i <= steps; i++) {
          const x = (ptr.prevX ?? e.clientX) + ((e.clientX - (ptr.prevX ?? e.clientX)) * i) / steps
          const y = (ptr.prevY ?? e.clientY) + ((e.clientY - (ptr.prevY ?? e.clientY)) * i) / steps
          const c = cellAt(x, y)
          if (c && !ptr.visited.has(c)) { ptr.visited.add(c); applyCell(c, ptr.paintMode) }
        }
        ptr.prevX = e.clientX; ptr.prevY = e.clientY
      }
    }
    const onUp = (e, cancelled = false) => {
      if (!ptr || e.pointerId !== ptr.id) return
      if (ptr.startCell) ptr.startCell.classList.remove('press')
      if (ptr.mode === 'pending' && !cancelled) {
        // 動かさずに離した → タップ(トグル)
        applyCell(ptr.startCell, 'toggle')
      }
      grid.classList.remove('painting')
      try { grid.releasePointerCapture(ptr.id) } catch (err) { }
      stopAuto()
      ptr = null
    }
    grid.addEventListener('pointermove', onMove, { passive: false })
    grid.addEventListener('pointerup', onUp)
    grid.addEventListener('pointercancel', e => onUp(e, true)) // ブラウザがスクロールを開始した場合はタップ扱いしない
    // タッチは押したマスに暗黙キャプチャされるため、grid側でsetPointerCaptureした際にマスからlostpointercaptureがバブルしてくる。
    // grid自身がキャプチャを失った場合のみ終了処理を行う。
    grid.addEventListener('lostpointercapture', e => { if (e.target === grid && ptr && ptr.mode === 'paint') onUp({ pointerId: ptr.id }, true) })
    // touch-action は CSS 側で pan-y に設定(縦スクロールのみブラウザに委譲)
  }

  // ---------- 抽選実行 → 演出 → 結果 ----------
  // 画面ロック(全タッチ/クリックを遮断する全画面オーバーレイ)
  function lockScreen(text = '抽選中…') {
    let ov = document.getElementById('screen-lock')
    if (!ov) {
      ov = document.createElement('div')
      ov.id = 'screen-lock'
      ov.className = 'screen-lock'
      const stop = e => { e.stopPropagation(); e.preventDefault() }
      ;['pointerdown', 'pointerup', 'pointermove', 'touchstart', 'touchmove', 'touchend', 'mousedown', 'mouseup', 'click', 'dblclick', 'contextmenu', 'wheel'].forEach(t => ov.addEventListener(t, stop, { passive: false, capture: true }))
      document.body.appendChild(ov)
    }
    ov.innerHTML = `<div class="text-center text-white"><i class="fas fa-circle-notch fa-spin text-5xl mb-4"></i><div class="text-2xl font-black">${esc(text)}</div></div>`
    return ov
  }
  function unlockScreen() { const ov = document.getElementById('screen-lock'); if (ov) ov.remove() }

  // ---------- ドパドパクエスト(オリパの画面の中で動かす演出) ----------
  const isDq = o => o && o.fx_mode === 'dq'
  const DQ = (() => {
    let frame = null, ready = false, waiters = [], handlers = null
    window.addEventListener('message', ev => {
      if (ev.origin !== location.origin || !ev.data || ev.data.src !== 'dq') return
      const m = ev.data
      if (m.type === 'dq:ready') { ready = true; waiters.splice(0).forEach(f => f()) }
      if (handlers && handlers[m.type]) handlers[m.type](m)
    })
    function ensure() {
      if (frame && document.body.contains(frame)) return frame
      ready = false
      frame = document.createElement('iframe')
      frame.id = 'dq-frame'
      frame.src = '/static/dq/play'
      frame.setAttribute('allow', 'autoplay; fullscreen')
      frame.className = 'dq-frame dq-hidden'
      document.body.appendChild(frame)
      return frame
    }
    const waitReady = (ms = 25000) => new Promise((res, rej) => {
      if (ready) return res()
      const t = setTimeout(() => rej(new Error('ドパドパクエストの読み込みに時間がかかっています')), ms)
      waiters.push(() => { clearTimeout(t); res() })
    })
    function hide() {
      if (!frame) return
      try { frame.contentWindow.postMessage({ src: 'oripa', type: 'dq:stop' }, location.origin) } catch (e) { }
      frame.classList.add('dq-hidden')
      const sk = document.getElementById('dq-skip'); if (sk) sk.remove()
      const bd = document.getElementById('dq-demo-badge'); if (bd) bd.remove()
      handlers = null
    }
    // 1回を見せる。結果画面の「結果一覧へ」/スキップ/エラーで resolve
    async function play(draw, opts = {}) {
      ensure()
      await waitReady()
      return new Promise(resolve => {
        let done = false
        const finish = reason => { if (done) return; done = true; hide(); resolve(reason) }
        handlers = {
          'dq:close': () => finish('close'),
          'dq:error': m => { toast('演出でエラーが起きました。結果一覧を表示します', true); console.error('dq error', m.message); finish('error') }
        }
        frame.classList.remove('dq-hidden')
        // 店員用: 演出を途中で終えて結果一覧へ(長押し不要・小さく左下に)
        const sk = document.createElement('button')
        sk.id = 'dq-skip'; sk.className = 'dq-skip'; sk.innerHTML = opts.demo ? '<i class="fas fa-xmark mr-1"></i>デモを終了' : '<i class="fas fa-forward mr-1"></i>結果一覧へ'
        sk.onclick = () => { if (opts.demo || confirm('演出を終えて結果一覧を表示しますか?')) finish('skip') }
        document.body.appendChild(sk)
        if (opts.demo) {
          const bd = document.createElement('div')
          bd.id = 'dq-demo-badge'; bd.className = 'dq-demo-badge'; bd.innerHTML = '<i class="fas fa-circle-play mr-1"></i>デモ再生(100口・記録されません)'
          document.body.appendChild(bd)
        }
        frame.contentWindow.postMessage({ src: 'oripa', type: 'dq:play', draw, demo: !!opts.demo, muted: SFX.muted }, location.origin)
        if (opts.onShow) opts.onShow()
        try { frame.focus() } catch (e) { }
      })
    }
    return { warm: () => { ensure() }, play, hide }
  })()
  // 記録された1回(サーバーで確定済み)→ ドパクエに渡す形
  const dqDraw = (sessionId, dq) => ({ id: sessionId, points: Number(dq.points), seed: Number(dq.seed) >>> 0, prize: { name: dq.name || '', image: dq.image ? new URL(dq.image, location.origin).href : '' } })

  // 確認ステップ(店員入力モーダルの中を差し替え)
  function dqConfirm(m, count) {
    const o = state.current.oripa
    const box = m.firstElementChild
    box.innerHTML = `
      <h2 class="text-2xl font-black text-indigo-600 mb-1"><i class="fas fa-dragon mr-2"></i>抽選の確認</h2>
      <p class="text-slate-400 mb-6">番号はランダムで選ばれ、画面の中でドパドパクエストが始まります</p>
      <div class="rounded-xl bg-slate-50 border border-slate-200 p-5 mb-6 text-center">
        <div class="text-slate-600 font-bold truncate">${esc(o.name)}</div>
        <div class="text-4xl font-black text-slate-800 mt-2">${yen(count)}<span class="text-xl ml-1">口</span></div>
        <div class="text-xl font-bold text-amber-600 mt-1">合計 ¥${yen(count * o.price_per_ticket)}</div>
      </div>
      <div class="flex gap-3">
        <button id="dq-cancel" class="flex-1 py-4 rounded-xl bg-slate-100 border border-slate-300 text-slate-700 font-bold text-lg">キャンセル</button>
        <button id="dq-go" class="flex-[2] py-4 rounded-xl bg-gradient-to-r from-indigo-600 to-fuchsia-600 font-black text-2xl text-white btn-glow"><i class="fas fa-play mr-2"></i>抽選する</button>
      </div>`
    box.querySelector('#dq-cancel').onclick = () => { SFX.tap(); m.remove() }
    const go = box.querySelector('#dq-go')
    const run = e => { e.preventDefault(); if (go.dataset.busy) return; go.dataset.busy = '1'; m.remove(); startDrawDq(count) }
    go.addEventListener('pointerdown', run); go.addEventListener('click', run)
  }

  // ランダムで番号を選んで抽選 → ドパドパクエスト → 結果一覧
  async function startDrawDq(count) {
    if (state.drawing) return
    state.drawing = true
    lockScreen('抽選中…')
    SFX.unlock()
    const o = state.current.oripa
    let res = null, lastErr = null
    try {
      // 番号の取り合い(他の端末と同時)になったら、選び直して最大3回まで
      for (let attempt = 0; attempt < 3 && !res; attempt++) {
        const { data: pick } = await axios.post(`/api/oripas/${o.id}/random`, { count, exclude: [] }, { timeout: 20000 })
        if (!pick.numbers || pick.numbers.length < count) throw Object.assign(new Error('残りの番号が足りません'), { response: { data: { error: '残りの番号が足りません。口数を減らしてください' } } })
        try {
          const { data } = await axios.post(`/api/oripas/${o.id}/draw`, { password: state.drawPass, numbers: pick.numbers.slice(0, count) }, { timeout: 30000 })
          res = data
        } catch (e) { lastErr = e; if (e.response?.status !== 409) throw e }
      }
      if (!res) throw lastErr || new Error('抽選に失敗しました')
    } catch (e) {
      unlockScreen(); state.drawing = false
      toast(e.response?.data?.error || (e.code === 'ECONNABORTED' ? '通信がタイムアウトしました。もう一度お試しください' : '抽選に失敗しました'), true)
      return openDetail(o.id)
    }
    state.lastResult = res
    state.view = 'fx'
    app.innerHTML = `<div class="w-full h-full flex items-center justify-center bg-black text-white">
      <div class="text-center"><i class="fas fa-circle-notch fa-spin text-5xl mb-4"></i><div class="text-2xl font-black">冒険の準備中…</div></div></div>`
    try {
      if (res.dq) {
        unlockScreen()
        await DQ.play(dqDraw(res.sessionId, res.dq))
        res.fx = { dq: true }
      } else {
        // 念のため: ドパクエの対象外になった回は動画演出
        const fx = await VideoFX.play({ bestRank: res.bestRank }).catch(() => ({ played: false }))
        res.fx = fx && fx.played ? { videoId: fx.video.id, usedRank: fx.usedRank } : { videoId: null, usedRank: null }
      }
    } catch (e) {
      DQ.hide()
      toast(e.message || '演出を表示できませんでした。結果一覧を表示します', true)
      res.fx = { dq: !!res.dq }
    } finally { unlockScreen(); state.drawing = false }
    renderResult(res)
  }

  async function startDraw() {
    // 同期ガード: 2回目以降のタッチは即無視(API送信前に立てる)
    if (state.drawing) return
    if (state.selected.size !== state.ticketCount) return
    state.drawing = true
    // 抽選スタートボタンを即時無効化 + 全画面ロック
    const sb = document.getElementById('start-btn')
    if (sb) { sb.disabled = true; sb.classList.remove('ready-pulse'); sb.classList.add('opacity-60', 'pointer-events-none'); sb.innerHTML = '<i class="fas fa-circle-notch fa-spin mr-2"></i>抽選中…' }
    lockScreen('抽選中…')
    SFX.unlock()
    const o = state.current.oripa
    const numbers = [...state.selected]
    let res
    try {
      const { data } = await axios.post(`/api/oripas/${o.id}/draw`, { password: state.drawPass, numbers }, { timeout: 30000 })
      res = data
    } catch (e) {
      unlockScreen()
      state.drawing = false
      const msg = e.response?.data?.error || (e.code === 'ECONNABORTED' ? '通信がタイムアウトしました。もう一度お試しください' : '抽選に失敗しました')
      toast(msg, true)
      if (e.response?.status === 409) {
        (e.response.data.conflict || []).forEach(n => state.selected.delete(n))
      }
      renderSelect()
      return
    }
    state.lastResult = res
    state.view = 'fx'
    // 抽選中の背景(動画オーバーレイの下に敷く)。番号選択画面はここで破棄されるため、以後スタートボタンは存在しない
    app.innerHTML = `<div class="w-full h-full flex items-center justify-center bg-black text-white">
      <div class="text-center"><i class="fas fa-circle-notch fa-spin text-5xl mb-4"></i><div class="text-2xl font-black">抽選中…</div></div></div>`
    // 演出動画オーバーレイ(z-index 95)はロック(z-index 94)より前面 → 動画上のタップ/スキップは有効
    // セッション内の最高ランクに応じた演出動画を1本再生(演出動画未登録ならスキップ)
    let fx = null
    try {
      fx = await VideoFX.play({ bestRank: res.bestRank })
    } catch (e) {
      fx = { played: false, reason: 'exception' }
    } finally {
      unlockScreen()
      state.drawing = false
    }
    // 再生した演出を記録(結果画面の「演出をもう一度」用)
    res.fx = fx && fx.played ? { videoId: fx.video.id, usedRank: fx.usedRank } : { videoId: null, usedRank: null }
    if (fx && !fx.played && fx.reason === 'all-failed') toast('演出動画を再生できませんでした(通信状況をご確認ください)', true)
    renderResult(res)
  }

  const ptf = n => Number(n || 0).toLocaleString('ja-JP')
  const isExch = r => (r.exchangeable === undefined || r.exchangeable === null ? true : !!Number(r.exchangeable)) && Number(r.points) > 0
  function resultCardsHtml(results, { selectable = false, selected = new Set() } = {}) {
    return results.map((r, i) => {
      const C = VideoFX.COLORS[r.kind === 'win' ? r.rank : 0]
      const isWin = r.kind === 'win'
      const ex = isExch(r)
      const sel = selectable && ex && selected.has(i)
      return `<div class="result-card relative rounded-xl overflow-hidden border-2 bg-white ${isWin ? 'shadow-md' : 'opacity-80'} ${selectable && ex ? 'cursor-pointer select-none' : ''} ${sel ? 'ring-4 ring-emerald-400 border-emerald-500' : ''}" data-i="${i}" data-ex="${ex ? 1 : 0}" style="border-color:${sel ? '#10b981' : (isWin ? dispC(r.rank) : '#cbd5e1')}">
        <div class="aspect-square bg-slate-100 relative">
          ${r.image ? `<img src="${r.image}" class="w-full h-full object-cover">` : `<div class="w-full h-full flex items-center justify-center text-5xl">${isWin ? '🎁' : '💧'}</div>`}
          <span class="absolute top-1.5 left-1.5 px-2 py-0.5 rounded bg-black/60 text-white text-xs font-bold">No.${r.number}</span>
          ${isWin ? `<span class="absolute top-1.5 right-1.5 px-2 py-0.5 rounded text-xs font-black" style="background:${dispC(r.rank)};color:#fff">${C.label}</span>` : ''}
          ${selectable && ex ? `<span class="exch-check absolute bottom-1.5 right-1.5 w-8 h-8 rounded-full flex items-center justify-center text-base shadow ${sel ? 'bg-emerald-500 text-white' : 'bg-white/90 text-slate-300 border border-slate-300'}"><i class="fas fa-check"></i></span>` : ''}
        </div>
        <div class="p-2 text-center ${isWin ? 'bg-white' : 'bg-slate-50'}">
          <div class="text-sm font-bold truncate" style="color:${isWin ? dispC(r.rank) : '#94a3b8'}">${esc(r.name)}</div>
          ${Number(r.points) > 0 ? `<div class="text-xs font-black ${ex ? 'text-emerald-600' : 'text-slate-400'}">${ptf(r.points)}pt${ex ? '' : '(交換不可)'}</div>` : ''}
        </div>
      </div>`
    }).join('')
  }
  // ラストワン賞(最後の1口を引いたセッションに別枠で付与)のバナー。交換可ならタップで合計に含める
  const LO_KEY = 'lastOne'
  function lastOneHtml(lo, selected) {
    if (!lo) return ''
    const ex = isExch(lo)
    const sel = ex && selected.has(LO_KEY)
    return `<div id="lastone-card" class="result-card lastone-card flex items-center gap-4 rounded-2xl border-2 p-3 pr-5 bg-gradient-to-r from-fuchsia-50 via-white to-amber-50 shadow-md ${ex ? 'cursor-pointer select-none' : ''} ${sel ? 'ring-4 ring-emerald-400' : ''}" data-ex="${ex ? 1 : 0}" style="border-color:${sel ? '#10b981' : '#c026d3'}">
      <div class="w-20 h-20 rounded-xl bg-white border overflow-hidden shrink-0 relative">
        ${lo.image ? `<img src="${lo.image}" class="w-full h-full object-cover">` : `<div class="w-full h-full flex items-center justify-center text-4xl">🏁</div>`}
      </div>
      <div class="min-w-0 flex-1">
        <div class="text-xs font-black text-fuchsia-700"><i class="fas fa-flag-checkered mr-1"></i>ラストワン賞 獲得!</div>
        <div class="text-xl font-black text-slate-800 truncate">${esc(lo.name)}</div>
        ${Number(lo.points) > 0 ? `<div class="text-sm font-black ${ex ? 'text-emerald-600' : 'text-slate-400'}">${ptf(lo.points)}pt${ex ? '' : '(交換不可)'}</div>` : ''}
      </div>
      ${ex ? `<span class="exch-check w-10 h-10 rounded-full flex items-center justify-center text-lg shadow shrink-0 ${sel ? 'bg-emerald-500 text-white' : 'bg-white/90 text-slate-300 border border-slate-300'}"><i class="fas fa-check"></i></span>` : ''}
    </div>`
  }
  // キリ番賞(累計口数が対象口数に達した抽選に別枠で付与)。選択キーは 'k0','k1'…
  const KIRI_PREFIX = 'k'
  const isKiriKey = k => typeof k === 'string' && k[0] === KIRI_PREFIX && k !== LO_KEY
  const kiriIdx = k => Number(String(k).slice(1))
  let curKiri = []  // 表示中のキリ番賞(結果画面/履歴詳細)
  function kiriHtml(list, selected) {
    if (!list || !list.length) return ''
    return `<div class="space-y-3">${list.map((k, i) => {
      const ex = isExch(k)
      const sel = ex && selected.has(KIRI_PREFIX + i)
      return `<div class="result-card kiri-card flex items-center gap-4 rounded-2xl border-2 p-3 pr-5 bg-gradient-to-r from-amber-50 via-white to-yellow-50 shadow-md ${ex ? 'cursor-pointer select-none' : ''} ${sel ? 'ring-4 ring-emerald-400' : ''}" data-ex="${ex ? 1 : 0}" data-kiri="${i}" style="border-color:${sel ? '#10b981' : '#f59e0b'}">
        <div class="w-20 h-20 rounded-xl bg-white border overflow-hidden shrink-0 relative">
          ${k.image ? `<img src="${k.image}" class="w-full h-full object-cover">` : `<div class="w-full h-full flex items-center justify-center text-4xl">🎯</div>`}
        </div>
        <div class="min-w-0 flex-1">
          <div class="text-xs font-black text-amber-700"><i class="fas fa-bullseye mr-1"></i>キリ番賞 獲得!<span class="ml-2 px-2 py-0.5 rounded bg-amber-500 text-white">${ptf(k.count)}口目</span></div>
          <div class="text-xl font-black text-slate-800 truncate">${esc(k.name)}</div>
          ${Number(k.points) > 0 ? `<div class="text-sm font-black ${ex ? 'text-emerald-600' : 'text-slate-400'}">${ptf(k.points)}pt${ex ? '' : '(交換不可)'}</div>` : ''}
        </div>
        ${ex ? `<span class="exch-check w-10 h-10 rounded-full flex items-center justify-center text-lg shadow shrink-0 ${sel ? 'bg-emerald-500 text-white' : 'bg-white/90 text-slate-300 border border-slate-300'}"><i class="fas fa-check"></i></span>` : ''}
      </div>`
    }).join('')}</div>`
  }
  // 交換対象のインデックス一覧(番号とラストワン賞・キリ番賞)と合計
  function exchKeys(results, lo) {
    const keys = results.map((r, i) => isExch(r) ? i : -1).filter(i => i >= 0)
    if (lo && isExch(lo)) keys.push(LO_KEY)
    curKiri.forEach((k, i) => { if (isExch(k)) keys.push(KIRI_PREFIX + i) })
    return keys
  }
  const exchPoints = (results, lo, k) => Number((k === LO_KEY ? lo : isKiriKey(k) ? curKiri[kiriIdx(k)] : results[k]).points || 0)
  // ポイント交換の選択バー(結果画面/履歴詳細 共通)
  // チケット印刷ボタン(印刷済みなら状態表示)。「まとめてチェック」を押すか景品をタップした後に表示
  function ticketBtnHtml(obj, visible) {
    if (!state.ticketsAvailable) return ''
    if (obj.tickets && obj.tickets.count !== undefined) return `<span id="ticket-done" class="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-100 border border-slate-300 text-slate-600 font-bold text-sm"><i class="fas fa-circle-check text-emerald-500"></i>チケット印刷済み(${obj.tickets.count}枚)</span>`
    return `<button id="ticket-btn" class="px-5 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-black text-sm shadow ${visible ? '' : 'hidden'}"><i class="fas fa-print mr-2"></i>チケットを印刷</button>`
  }
  function exchangeBarHtml(results, selected, lo = null, obj = null) {
    const exIdx = exchKeys(results, lo)
    const printed = !!(obj && obj.tickets && obj.tickets.count !== undefined)
    if (exIdx.length === 0) {
      // 交換可の景品が無い場合も、印刷が使えるならボタンだけ表示
      if (!state.ticketsAvailable || !obj) return ''
      return `<div id="exch-bar" class="flex items-center justify-end gap-4 px-6 py-3 bg-slate-50 border-b border-slate-200">${ticketBtnHtml(obj, true)}</div>`
    }
    const total = exIdx.filter(i => selected.has(i)).reduce((a, i) => a + exchPoints(results, lo, i), 0)
    const allSel = exIdx.every(i => selected.has(i))
    return `<div id="exch-bar" class="flex items-center justify-between gap-4 px-6 py-3 bg-emerald-50 border-b border-emerald-200 flex-wrap">
      <div class="flex items-center gap-3 flex-wrap">
        <span class="font-black text-emerald-800"><i class="fas fa-right-left mr-2"></i>ポイント交換</span>
        <span class="text-sm text-emerald-700">${printed ? '印刷済みのため変更できません' : `交換する景品をタップして選択(交換可 ${exIdx.length}枚)`}</span>
        ${printed ? '' : `<button id="exch-all" class="px-4 py-2 rounded-lg bg-white border border-emerald-400 text-emerald-700 font-bold text-sm">${allSel ? '<i class="fas fa-square mr-1"></i>すべて解除' : '<i class="fas fa-check-double mr-1"></i>まとめてチェック'}</button>`}
      </div>
      <div class="flex items-center gap-4">
        <div class="text-right">
          <span class="text-sm text-emerald-700 font-bold mr-2">選択 <span id="exch-count">${exIdx.filter(i => selected.has(i)).length}</span>枚 / 合計</span>
          <span id="exch-total" class="text-3xl font-black text-emerald-700">${ptf(total)}</span><span class="text-emerald-700 font-bold ml-1">pt</span>
        </div>
        ${obj ? ticketBtnHtml(obj, !!obj._touched) : ''}
      </div>
    </div>`
  }
  // 再描画せずに選択状態・合計をその場で更新(アニメーション再発火を防ぐ)
  function updateExchangeUI(results, selected, lo = null) {
    const exIdx = exchKeys(results, lo)
    app.querySelectorAll('.result-card[data-ex="1"]').forEach(card => {
      const isLo = card.id === 'lastone-card'
      const isKi = card.dataset.kiri !== undefined
      const i = isLo ? LO_KEY : isKi ? KIRI_PREFIX + card.dataset.kiri : Number(card.dataset.i); const sel = selected.has(i); const r = isLo ? lo : isKi ? curKiri[Number(card.dataset.kiri)] : results[i]
      card.classList.toggle('ring-4', sel); card.classList.toggle('ring-emerald-400', sel); card.classList.toggle('border-emerald-500', sel)
      card.style.borderColor = sel ? '#10b981' : (isLo ? '#c026d3' : isKi ? '#f59e0b' : (r.kind === 'win' ? dispC(r.rank) : '#cbd5e1'))
      const chk = card.querySelector('.exch-check')
      if (chk) chk.className = (isLo || isKi)
        ? `exch-check w-10 h-10 rounded-full flex items-center justify-center text-lg shadow shrink-0 ${sel ? 'bg-emerald-500 text-white' : 'bg-white/90 text-slate-300 border border-slate-300'}`
        : `exch-check absolute bottom-1.5 right-1.5 w-8 h-8 rounded-full flex items-center justify-center text-base shadow ${sel ? 'bg-emerald-500 text-white' : 'bg-white/90 text-slate-300 border border-slate-300'}`
    })
    const total = exIdx.filter(i => selected.has(i)).reduce((a, i) => a + exchPoints(results, lo, i), 0)
    const cnt = document.getElementById('exch-count'); if (cnt) cnt.textContent = exIdx.filter(i => selected.has(i)).length
    const tot = document.getElementById('exch-total'); if (tot) { tot.textContent = ptf(total); tot.classList.remove('pop'); void tot.offsetWidth; tot.classList.add('pop') }
    const all = document.getElementById('exch-all'); if (all) all.innerHTML = exIdx.every(i => selected.has(i)) ? '<i class="fas fa-square mr-1"></i>すべて解除' : '<i class="fas fa-check-double mr-1"></i>まとめてチェック'
  }
  function bindExchange(results, selected, lo = null, obj = null) {
    const printed = !!(obj && obj.tickets && obj.tickets.count !== undefined)
    const reveal = () => { if (obj) obj._touched = true; const tb = document.getElementById('ticket-btn'); if (tb) tb.classList.remove('hidden') }
    if (!printed) {
      app.querySelectorAll('.result-card[data-ex="1"]').forEach(card => card.onclick = () => {
        const i = card.id === 'lastone-card' ? LO_KEY : card.dataset.kiri !== undefined ? KIRI_PREFIX + card.dataset.kiri : Number(card.dataset.i)
        selected.has(i) ? selected.delete(i) : selected.add(i)
        SFX.select(); updateExchangeUI(results, selected, lo); reveal()
      })
      const all = document.getElementById('exch-all')
      if (all) all.onclick = () => {
        const exIdx = exchKeys(results, lo)
        const allSel = exIdx.every(i => selected.has(i))
        exIdx.forEach(i => allSel ? selected.delete(i) : selected.add(i))
        SFX.ok(); updateExchangeUI(results, selected, lo); reveal()
      }
    }
    if (obj && obj._touched) reveal()
    bindTicketBtn(results, selected, lo, obj)
  }
  // チケット印刷: 1セッション1回。押した瞬間にロックし、成功したら「印刷済み」表示に置き換え(失敗時のみ再試行可)
  function bindTicketBtn(results, selected, lo, obj) {
    const btn = document.getElementById('ticket-btn')
    if (!btn || !obj) return
    const sessionId = obj.sessionId || obj.id
    const doPrint = async () => {
      if (btn.dataset.busy || obj._printing) return
      btn.dataset.busy = '1'; obj._printing = true
      btn.disabled = true; btn.classList.add('opacity-60', 'pointer-events-none')
      btn.innerHTML = '<i class="fas fa-circle-notch fa-spin mr-2"></i>印刷中…'
      SFX.tap()
      lockScreen('チケットを発行中…')
      let prepared = null
      try {
        const exchangeNumbers = [...selected].filter(k => typeof k === 'number').map(i => results[i].number)
        const exchangeLastOne = selected.has(LO_KEY)
        const exchangeKiri = [...selected].filter(isKiriKey).map(kiriIdx)
        // ① サーバーで発行内容を確定+ロック
        const prep = await axios.post(`/api/sessions/${sessionId}/tickets/prepare`, { exchangeNumbers, exchangeLastOne, exchangeKiri }, { timeout: 20000 })
        if (prep.data.already) { obj.tickets = prep.data.tickets; if (obj._rerender) obj._rerender(); return }
        prepared = prep.data
        // ② ブラウザから印刷APIへ直接発行(リトライ付き)
        const rs = await TicketClient.issue({ base: prepared.base, key: prepared.key, printer: prepared.printer }, prepared.items, { onRetry: n => { const ov = document.getElementById('screen-lock'); if (ov) ov.querySelector('div > div').textContent = `チケットを発行中…(再試行 ${n}/3)` } })
        // ③ 結果を記録
        const { data } = await axios.post(`/api/sessions/${sessionId}/tickets/complete`, { ok: true, results: rs.map(r => ({ code: r?.ticket?.code ?? null, duplicated: !!r?.duplicated })) }, { timeout: 20000 })
        obj.tickets = data.tickets
        SFX.ok()
        const pts = (data.tickets.items || []).find(t => t.kind === 'points')
        const others = (data.tickets.items || []).filter(t => t.kind !== 'points').length
        toast(`チケットを${data.tickets.count}枚印刷します${pts ? `(割引チケット ${ptf(pts.points)}pt ×1` : ''}${pts && others ? ` + 景品 ${others}枚)` : pts ? ')' : ''}。プリンターをご確認ください`)
        // 印刷済み表示に切替(選択も確定して変更不可に)
        if (obj._rerender) obj._rerender()
      } catch (e) {
        // 印刷API呼び出しで失敗 → サーバーのロックを解除(再試行可能に)
        if (prepared) { try { await axios.post(`/api/sessions/${sessionId}/tickets/complete`, { ok: false }) } catch (err) { } }
        const msg = e.response?.data?.error || (e.fatal ? e.message : null) || (e.code === 'ECONNABORTED' ? '印刷システムから応答がありません。スタッフをお呼びください' : `チケットの発行に失敗しました。スタッフをお呼びください(${e.message || e})`)
        toast(msg, true)
        if (e.response?.status === 409 && obj._rerender) {
          // すでに印刷済み → 最新状態を取り直す
          try { const { data } = await axios.get(`/api/sessions/${sessionId}`); obj.tickets = data.session.tickets } catch (err) { }
          obj._rerender(); return
        }
        btn.disabled = false; btn.classList.remove('opacity-60', 'pointer-events-none'); btn.innerHTML = '<i class="fas fa-print mr-2"></i>チケットを印刷(再試行)'
      } finally { unlockScreen(); delete btn.dataset.busy; obj._printing = false }
    }
    btn.addEventListener('pointerdown', e => { e.preventDefault(); doPrint() })
    btn.addEventListener('click', e => { e.preventDefault(); doPrint() })
  }

  // 結果の表示順: ポイント高い順 → 演出ランク高い順 → 番号順(一度だけソートして交換選択のindexを安定させる)
  function sortResults(obj) {
    if (obj._sorted) return obj.results
    obj.results = [...obj.results].sort((a, b) => (Number(b.points) || 0) - (Number(a.points) || 0) || (b.kind === 'win' ? b.rank : 0) - (a.kind === 'win' ? a.rank : 0) || a.number - b.number)
    obj._sorted = true
    return obj.results
  }
  // 見出し: 金(5)以上のあたりがある場合のみ金色で「おめでとうございます!!」
  const congratsHtml = best => Number(best) >= 5 ? `<h1 class="congrats-gold text-3xl md:text-4xl font-black truncate"><i class="fas fa-crown mr-3"></i>おめでとうございます!!</h1>` : ''
  function renderResult(res) {
    state.view = 'result'
    sortResults(res)
    curKiri = Array.isArray(res.kiri) ? res.kiri : []
    const best = res.bestRank
    const canReplay = !!res.dq || !!(res.fx && res.fx.videoId != null) || res.fx === undefined
    app.innerHTML = `
      ${muteBtn()}
      <div class="w-full h-full flex flex-col bg-gradient-to-b from-white via-slate-50 to-white">
        <header class="flex items-center justify-between gap-4 px-6 py-4 border-b border-amber-300 bg-white pr-20">
          <div class="min-w-0">
            ${congratsHtml(best)}
            <p class="text-slate-600 font-bold ${Number(best) >= 5 ? 'mt-1' : 'text-2xl'}">${esc(res.oripaName)}|${res.results.length}口 抽選結果</p>
          </div>
          <button id="replay-btn" class="shrink-0 px-6 py-3 rounded-xl bg-slate-900 hover:bg-slate-700 text-white font-black text-lg ${canReplay ? '' : 'opacity-40 pointer-events-none'}"><i class="fas fa-film mr-2"></i>演出をもう一度</button>
        </header>
        ${exchangeBarHtml(res.results, res._exch || (res._exch = new Set()), res.lastOne, res)}
        <main id="result-main" class="flex-1 overflow-y-auto nice-scroll p-6">
          ${res.lastOne ? `<div class="mb-5">${lastOneHtml(res.lastOne, res._exch)}</div>` : ''}
          ${curKiri.length ? `<div class="mb-5">${kiriHtml(curKiri, res._exch)}</div>` : ''}
          <div class="grid grid-cols-3 md:grid-cols-5 lg:grid-cols-7 gap-4">${resultCardsHtml(res.results, { selectable: true, selected: res._exch })}</div>
        </main>
        <footer class="flex items-center justify-center gap-4 p-5 border-t border-slate-200 bg-white">
          <button id="again-btn" class="px-8 py-4 rounded-xl bg-gradient-to-r from-amber-500 to-orange-600 font-black text-xl text-white btn-glow"><i class="fas fa-rotate mr-2"></i>同じオリパをもう一度</button>
          <button id="home-btn" class="px-8 py-4 rounded-xl bg-white border border-slate-300 text-slate-700 shadow-sm font-bold text-xl"><i class="fas fa-home mr-2"></i>トップへ</button>
        </footer>
      </div>`
    bindMute()
    res._rerender = () => renderResult(res)
    bindExchange(res.results, res._exch, res.lastOne, res)
    document.getElementById('again-btn').onclick = () => { SFX.tap(); openDetail(state.current.oripa.id) }
    document.getElementById('home-btn').onclick = () => { SFX.tap(); renderList() }
    const rb = document.getElementById('replay-btn')
    rb.onclick = async () => {
      if (rb.dataset.busy) return
      rb.dataset.busy = '1'; SFX.tap()
      if (res.dq) {
        // 同じ回(同じポイント・同じ種)なので、まったく同じ冒険をもう一度見せる
        try { await DQ.play(dqDraw(res.sessionId, res.dq)) } catch (e) { DQ.hide(); toast(e.message || '演出を表示できませんでした', true) }
        finally { delete rb.dataset.busy }
        return
      }
      lockScreen('演出を再生中…')
      try {
        // 抽選時に再生した同じ動画を再生。記録が無い(履歴から開いた等)場合は最高ランクに応じた動画
        const fx = await VideoFX.play(res.fx && res.fx.videoId != null ? { videoId: res.fx.videoId, bestRank: res.fx.usedRank } : { bestRank: best })
        if (!fx.played) toast(fx.reason === 'no-video' ? '演出動画が登録されていません' : '演出動画を再生できませんでした', true)
        else if (!res.fx || res.fx.videoId == null) res.fx = { videoId: fx.video.id, usedRank: fx.usedRank }
      } finally { unlockScreen(); delete rb.dataset.busy }
    }
  }

  // ---------- 履歴 ----------
  async function renderHistory() {
    state.view = 'history'
    const { data } = await axios.get('/api/sessions', { params: { limit: 50 } })
    app.innerHTML = `
      ${muteBtn()}
      <div class="w-full h-full flex flex-col bg-slate-50">
        <header class="flex items-center gap-4 px-6 py-4 border-b border-amber-300 bg-white">
          <button id="back-btn" class="px-4 py-2 rounded-xl bg-white border border-slate-300 text-slate-700 shadow-sm font-bold"><i class="fas fa-arrow-left"></i></button>
          <h1 class="text-2xl font-black text-amber-600"><i class="fas fa-clock-rotate-left mr-2"></i>抽選履歴</h1>
        </header>
        <main class="flex-1 overflow-y-auto nice-scroll p-6">
          ${data.sessions.length === 0 ? '<div class="text-center text-slate-500 text-xl mt-20">履歴はまだありません</div>'
          : `<div class="space-y-3 max-w-4xl mx-auto">${data.sessions.map(s => {
            const C = VideoFX.COLORS[s.best_rank]
            return `<button class="hist-row w-full flex items-center justify-between px-6 py-4 rounded-xl bg-white border border-slate-200 hover:border-amber-400 shadow-sm text-left" data-id="${s.id}">
              <div>
                <div class="font-bold text-lg">${esc(s.oripa_name)}</div>
                <div class="text-sm text-slate-400">${new Date(s.created_at + 'Z').toLocaleString('ja-JP')}|${s.ticket_count}口</div>
              </div>
              <div class="flex items-center gap-3">
                <span class="px-3 py-1.5 rounded-lg font-black text-sm" style="background:${s.best_rank > 0 ? dispC(s.best_rank) : '#e2e8f0'};color:${s.best_rank > 0 ? '#fff' : '#64748b'}">${s.best_rank > 0 ? '最高:' + C.label : 'ハズレ'}</span>
                <i class="fas fa-chevron-right text-slate-500"></i>
              </div>
            </button>`
          }).join('')}</div>`}
        </main>
      </div>`
    bindMute()
    document.getElementById('back-btn').onclick = () => { SFX.tap(); renderList() }
    app.querySelectorAll('.hist-row').forEach(el => el.onclick = async () => {
      SFX.tap()
      const { data } = await axios.get(`/api/sessions/${el.dataset.id}`)
      const s = data.session
      state.lastResult = { results: s.results, bestRank: s.best_rank, oripaName: s.oripa_name }
      renderHistoryDetail(s)
    })
  }
  function renderHistoryDetail(s) {
    sortResults(s)
    curKiri = Array.isArray(s.kiri) ? s.kiri : []
    // 印刷済みなら、交換した景品の選択状態を復元して表示
    if (s.tickets && !s._exch) {
      s._exch = new Set()
      const pt = (s.tickets.items || []).find(t => t.kind === 'points')
      if (pt) { (pt.numbers || []).forEach(n => { const i = s.results.findIndex(r => r.number === n); if (i >= 0) s._exch.add(i) }); if (pt.lastOne) s._exch.add(LO_KEY); (pt.kiri || []).forEach(i => s._exch.add(KIRI_PREFIX + i)) }
    }
    app.innerHTML = `
      ${muteBtn()}
      <div class="w-full h-full flex flex-col bg-slate-50">
        <header class="flex items-center gap-4 px-6 py-4 border-b border-amber-300 bg-white pr-20">
          <button id="back-btn" class="px-4 py-2 rounded-xl bg-white border border-slate-300 text-slate-700 shadow-sm font-bold"><i class="fas fa-arrow-left"></i></button>
          <div class="min-w-0 flex-1">
            ${congratsHtml(s.best_rank)}
            <h1 class="text-2xl font-black truncate">${esc(s.oripa_name)}</h1>
            <p class="text-sm text-slate-400">${new Date(s.created_at + 'Z').toLocaleString('ja-JP')}|${s.ticket_count}口</p>
          </div>
          <button id="hist-replay-btn" class="shrink-0 px-5 py-3 rounded-xl bg-slate-900 hover:bg-slate-700 text-white font-black"><i class="fas fa-film mr-2"></i>演出を再生</button>
        </header>
        ${exchangeBarHtml(s.results, s._exch || (s._exch = new Set()), s.lastOne, s)}
        <main id="result-main" class="flex-1 overflow-y-auto nice-scroll p-6">
          ${s.lastOne ? `<div class="mb-5">${lastOneHtml(s.lastOne, s._exch)}</div>` : ''}
          ${curKiri.length ? `<div class="mb-5">${kiriHtml(curKiri, s._exch)}</div>` : ''}
          <div class="grid grid-cols-3 md:grid-cols-5 lg:grid-cols-7 gap-4">${resultCardsHtml(s.results, { selectable: true, selected: s._exch })}</div>
        </main>
      </div>`
    bindMute()
    s._rerender = () => renderHistoryDetail(s)
    bindExchange(s.results, s._exch, s.lastOne, s)
    document.getElementById('back-btn').onclick = () => { SFX.tap(); renderHistory() }
    const hb = document.getElementById('hist-replay-btn')
    hb.onclick = async () => {
      if (hb.dataset.busy) return
      if (s.dq) {
        hb.dataset.busy = '1'; SFX.tap()
        try { await DQ.play(dqDraw(s.id, s.dq)) } catch (e) { DQ.hide(); toast(e.message || '演出を表示できませんでした', true) }
        finally { delete hb.dataset.busy }
        return
      }
      hb.dataset.busy = '1'; SFX.tap(); lockScreen('演出を再生中…')
      try { const fx = await VideoFX.play({ bestRank: s.best_rank }); if (!fx.played) toast('演出動画を再生できませんでした', true) }
      finally { unlockScreen(); delete hb.dataset.busy }
    }
  }

  // 初期表示
  renderList()
})()
