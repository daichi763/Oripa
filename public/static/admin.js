// ===== 設定画面(管理) =====
(() => {
  const app = document.getElementById('app')
  let PASS = sessionStorage.getItem('admin_pass') || ''
  const api = axios.create()
  api.interceptors.request.use(cfg => { cfg.headers['x-admin-pass'] = PASS; return cfg })

  const state = { oripas: [], catalog: [], current: null, prizes: [], view: 'list' }
  const yen = n => Number(n || 0).toLocaleString('ja-JP')
  const esc = s => String(s ?? '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]))
  // あたりの演出ランクは青〜虹(白=ハズレ専用)
  const RANKS = { 2: ['青', '#3b82f6'], 3: ['緑', '#10b981'], 4: ['赤', '#ef4444'], 5: ['金', '#f59e0b'], 6: ['虹', '#a855f7'] }
  const STATUS = { draft: ['下書き', 'bg-slate-200 text-slate-700'], published: ['公開中', 'bg-emerald-100 text-emerald-700'], hidden: ['非公開', 'bg-amber-100 text-amber-700'], finished: ['完売', 'bg-red-100 text-red-700'] }

  function toast(text, isErr = false) {
    const t = document.createElement('div')
    t.className = `fixed top-6 left-1/2 -translate-x-1/2 z-[99] px-6 py-3 rounded-xl font-bold text-white shadow-2xl ${isErr ? 'bg-red-600' : 'bg-emerald-600'}`
    t.textContent = text
    document.body.appendChild(t)
    setTimeout(() => t.remove(), 2800)
  }
  const errMsg = e => e.response?.data?.error || 'エラーが発生しました'

  // 画像 → リサイズしてdataURL化
  function fileToDataUrl(file, maxW = 1000) {
    return new Promise((res, rej) => {
      const img = new Image()
      const url = URL.createObjectURL(file)
      img.onload = () => {
        const scale = Math.min(1, maxW / img.width)
        const cv = document.createElement('canvas')
        cv.width = Math.round(img.width * scale)
        cv.height = Math.round(img.height * scale)
        cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height)
        URL.revokeObjectURL(url)
        res(cv.toDataURL('image/jpeg', 0.82))
      }
      img.onerror = rej
      img.src = url
    })
  }

  // ---------- ログイン ----------
  function renderLogin() {
    app.innerHTML = `
      <div class="min-h-screen flex items-center justify-center bg-slate-900 p-4">
        <div class="bg-white rounded-2xl shadow-2xl p-10 w-[420px] max-w-full">
          <h1 class="text-2xl font-black text-center mb-1"><i class="fas fa-clover text-emerald-600 mr-2"></i>クラブクラブ</h1>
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
    const tabs = [['list', 'fa-boxes-stacked', 'オリパ管理'], ['catalog', 'fa-images', '景品カタログ'], ['fxlist', 'fa-film', '演出動画'], ['history', 'fa-clock-rotate-left', '抽選履歴'], ['settings', 'fa-gear', '設定']]
    return `
      <div class="min-h-screen bg-slate-100">
        <header class="bg-slate-900 text-white sticky top-0 z-40">
          <div class="max-w-7xl mx-auto flex items-center justify-between px-6 py-3 flex-wrap gap-2">
            <h1 class="font-black text-lg"><i class="fas fa-clover text-emerald-400 mr-2"></i>クラブクラブ 管理</h1>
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
              <div class="mt-2 text-sm font-bold ${remain === 0 ? 'text-red-600' : 'text-emerald-600'}">${yen(o.drawn_count)}口 消化/残り ${yen(remain)}口</div>
              <div class="h-2 rounded-full bg-slate-200 mt-1.5 overflow-hidden"><div class="h-full bg-emerald-500" style="width:${o.total_tickets ? (o.drawn_count / o.total_tickets * 100) : 0}%"></div></div>
              <div class="flex gap-2 mt-4 flex-wrap">
                <button class="edit-btn flex-1 px-3 py-2 rounded-lg bg-slate-800 text-white text-sm font-bold" data-id="${o.id}"><i class="fas fa-pen mr-1"></i>${o.status === 'draft' ? '編集' : '詳細・番号確認'}</button>
                ${o.status === 'published' ? `<button class="st-btn px-3 py-2 rounded-lg bg-amber-500 text-white text-sm font-bold" data-id="${o.id}" data-st="hidden">非公開に</button>` : ''}
                ${o.status === 'hidden' ? `<button class="st-btn px-3 py-2 rounded-lg bg-emerald-600 text-white text-sm font-bold" data-id="${o.id}" data-st="published">公開する</button>` : ''}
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
      state.current = { ...o }
      state.prizes = data.prizes.map(p => ({ kind: p.kind, name: p.name, image: p.image, rank: p.rank, quantity: p.quantity, drawn: p.drawn }))
    } else {
      state.current = { id: null, name: '', thumbnail: null, price_per_ticket: 500, total_tickets: 100, status: 'draft', drawn_count: 0 }
      state.prizes = []
    }
    renderEditor()
  }
  async function ensureCatalog() {
    const { data } = await api.get('/api/admin/catalog')
    state.catalog = data.items
  }

  function prizeRow(p, i, editable) {
    const isWin = p.kind === 'win'
    return `<div class="prize-row flex items-center gap-3 p-3 rounded-xl border ${isWin ? 'border-amber-300 bg-amber-50' : 'border-slate-200 bg-slate-50'}" data-i="${i}">
      <div class="w-16 h-16 rounded-lg bg-white border overflow-hidden shrink-0 relative">
        ${p.image ? `<img src="${p.image}" class="w-full h-full object-cover">` : `<div class="w-full h-full flex items-center justify-center text-slate-300"><i class="fas fa-image"></i></div>`}
        ${editable ? `<label class="absolute inset-0 cursor-pointer hover:bg-black/20 flex items-end justify-center"><input type="file" accept="image/*" class="p-img hidden"><span class="text-[9px] bg-black/60 text-white w-full text-center">画像</span></label>` : ''}
      </div>
      <span class="px-2 py-1 rounded text-xs font-black shrink-0 ${isWin ? 'bg-amber-500 text-white' : 'bg-slate-400 text-white'}">${isWin ? 'あたり' : 'ハズレ'}</span>
      <input type="text" class="p-name flex-1 min-w-0 px-3 py-2 rounded-lg border border-slate-300 font-bold" value="${esc(p.name)}" placeholder="景品名" ${editable ? '' : 'disabled'}>
      ${isWin ? `<select class="p-rank px-2 py-2 rounded-lg border border-slate-300 font-bold shrink-0" ${editable ? '' : 'disabled'}>
        ${Object.entries(RANKS).map(([r, [l]]) => `<option value="${r}" ${Math.max(2, Number(p.rank) || 2) === Number(r) ? 'selected' : ''}>演出:${l}</option>`).join('')}
      </select>` : '<span class="text-xs text-slate-400 shrink-0 px-2">演出:白(役なし)</span>'}
      <div class="flex items-center gap-1 shrink-0">
        <input type="number" min="0" class="p-qty w-24 px-2 py-2 rounded-lg border border-slate-300 text-right font-bold" value="${p.quantity}" ${editable ? '' : 'disabled'}>
        <span class="text-sm text-slate-500">口</span>
      </div>
      ${!editable && p.drawn !== undefined ? `<span class="text-xs font-bold shrink-0 ${p.quantity - p.drawn === 0 ? 'text-red-500' : 'text-emerald-600'}">残${p.quantity - p.drawn}</span>` : ''}
      ${editable ? `<div class="flex gap-1 shrink-0">
        <button class="p-save px-2 py-2 rounded-lg bg-indigo-100 text-indigo-600 text-xs font-bold" title="カタログに保存"><i class="fas fa-bookmark"></i></button>
        <button class="p-del px-2 py-2 rounded-lg bg-red-100 text-red-600 text-xs font-bold"><i class="fas fa-trash"></i></button>
      </div>` : ''}
    </div>`
  }

  function renderEditor() {
    const o = state.current
    const editable = !o.id || o.status === 'draft'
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
          <button id="save-basic" class="w-full mt-5 py-3 rounded-xl bg-slate-800 text-white font-black"><i class="fas fa-floppy-disk mr-2"></i>基本設定を保存</button>
          ${o.id && editable ? `<button id="publish-btn" class="w-full mt-3 py-3.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 text-white font-black text-lg"><i class="fas fa-rocket mr-2"></i>設定完了(番号を確定して公開)</button>
          <p class="text-xs text-slate-400 mt-2">※確定すると全番号にランダムで景品が割り振られ、以後変更できません。</p>` : ''}
          ${o.id && !editable ? `<button id="numbers-btn" class="w-full mt-3 py-3 rounded-xl bg-indigo-600 text-white font-black"><i class="fas fa-table-list mr-2"></i>番号割当・消化状況を確認</button>` : ''}
        </section>
        <!-- 景品構成 -->
        <section class="bg-white rounded-2xl shadow p-6 lg:col-span-2">
          <div class="flex items-center justify-between mb-4 flex-wrap gap-2">
            <h2 class="font-black text-lg"><i class="fas fa-gift mr-2 text-amber-500"></i>景品構成</h2>
            <div id="qty-check" class="text-sm font-black"></div>
          </div>
          ${editable ? `<div class="flex gap-2 mb-4 flex-wrap">
            <button id="add-win" class="px-4 py-2 rounded-lg bg-amber-500 text-white font-bold text-sm"><i class="fas fa-plus mr-1"></i>あたり追加</button>
            <button id="add-lose" class="px-4 py-2 rounded-lg bg-slate-500 text-white font-bold text-sm"><i class="fas fa-plus mr-1"></i>ハズレ追加</button>
            <button id="add-from-catalog" class="px-4 py-2 rounded-lg bg-indigo-600 text-white font-bold text-sm"><i class="fas fa-book-open mr-1"></i>カタログから追加</button>
          </div>` : ''}
          <div id="prize-list" class="space-y-2 max-h-[52vh] overflow-y-auto nice-scroll pr-1">
            ${state.prizes.length === 0 ? '<p class="text-slate-400 text-sm">景品を追加してください(あたり・ハズレの種類数は自由)</p>' : state.prizes.map((p, i) => prizeRow(p, i, editable)).join('')}
          </div>
          ${editable && o.id ? `<button id="save-prizes" class="w-full mt-4 py-3 rounded-xl bg-amber-500 text-white font-black"><i class="fas fa-floppy-disk mr-2"></i>景品構成を保存</button>` : ''}
        </section>
      </div>`, 'list')
    bindNav()
    document.getElementById('back-btn').onclick = loadList

    const updateQtyCheck = () => {
      const total = Number(document.getElementById('o-total').value) || 0
      const sum = sumQty()
      const el = document.getElementById('qty-check')
      el.innerHTML = `合計 <span class="${sum === total ? 'text-emerald-600' : 'text-red-500'}">${yen(sum)}</span> / 総口数 ${yen(total)} 口 ${sum === total ? '✔' : '(一致が必要)'}`
      el.className = `text-sm font-black ${sum === total ? 'text-emerald-600' : 'text-red-500'}`
    }
    updateQtyCheck()
    document.getElementById('o-total').oninput = updateQtyCheck

    // サムネアップロード
    document.getElementById('o-thumb').onchange = async e => {
      if (!e.target.files[0]) return
      state.current.thumbnail = await fileToDataUrl(e.target.files[0], 1280)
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
      try {
        if (state.current.id) {
          await api.put(`/api/admin/oripas/${state.current.id}`, payload)
        } else {
          const { data } = await api.post('/api/admin/oripas', payload)
          state.current.id = data.id
        }
        Object.assign(state.current, payload)
        toast('基本設定を保存しました')
        renderEditor()
      } catch (e) { toast(errMsg(e), true) }
    }

    if (!editable) {
      const nb = document.getElementById('numbers-btn')
      if (nb) nb.onclick = () => renderNumbers(state.current)
      return
    }

    // 景品行のバインド
    const syncRows = () => {
      app.querySelectorAll('.prize-row').forEach(row => {
        const i = Number(row.dataset.i)
        const p = state.prizes[i]
        row.querySelector('.p-name').oninput = e => p.name = e.target.value
        row.querySelector('.p-qty').oninput = e => { p.quantity = Number(e.target.value) || 0; updateQtyCheck() }
        const rk = row.querySelector('.p-rank')
        if (rk) rk.onchange = e => p.rank = Number(e.target.value)
        const img = row.querySelector('.p-img')
        if (img) img.onchange = async e => {
          if (!e.target.files[0]) return
          p.image = await fileToDataUrl(e.target.files[0], 700)
          renderEditor()
        }
        const del = row.querySelector('.p-del')
        if (del) del.onclick = () => { state.prizes.splice(i, 1); renderEditor() }
        const sv = row.querySelector('.p-save')
        if (sv) sv.onclick = async () => {
          if (!p.name) return toast('景品名を入力してください', true)
          try {
            await api.post('/api/admin/catalog', { kind: p.kind, name: p.name, image: p.image, default_rank: p.rank })
            toast(`「${p.name}」をカタログに保存しました`)
            ensureCatalog()
          } catch (e) { toast(errMsg(e), true) }
        }
      })
    }
    syncRows()

    document.getElementById('add-win').onclick = () => { state.prizes.push({ kind: 'win', name: '', image: null, rank: 2, quantity: 1 }); renderEditor() }
    document.getElementById('add-lose').onclick = () => { state.prizes.push({ kind: 'lose', name: '', image: null, rank: 0, quantity: 0 }); renderEditor() }
    document.getElementById('add-from-catalog').onclick = () => catalogPicker()

    const savePrizes = async () => {
      if (!state.current.id) { toast('先に基本設定を保存してください', true); return false }
      try {
        await api.put(`/api/admin/oripas/${state.current.id}/prizes`, { prizes: state.prizes })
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

  // カタログから選ぶモーダル
  function catalogPicker() {
    const m = document.createElement('div')
    m.className = 'fixed inset-0 z-[80] flex items-center justify-center bg-black/60 p-4'
    const list = kind => state.catalog.filter(c => c.kind === kind)
    m.innerHTML = `
      <div class="bg-white rounded-2xl p-6 w-[760px] max-w-full max-h-[85vh] flex flex-col">
        <div class="flex items-center justify-between mb-4">
          <h3 class="font-black text-lg"><i class="fas fa-book-open mr-2 text-indigo-600"></i>カタログから景品を追加</h3>
          <button id="cp-close" class="w-9 h-9 rounded-full bg-slate-200 font-bold">✕</button>
        </div>
        <div class="overflow-y-auto nice-scroll flex-1">
          ${['win', 'lose'].map(kind => `
            <h4 class="font-black text-sm mb-2 mt-2 ${kind === 'win' ? 'text-amber-600' : 'text-slate-500'}">${kind === 'win' ? '⭐ あたり' : '💧 ハズレ'}(${list(kind).length}件)</h4>
            <div class="grid grid-cols-3 md:grid-cols-4 gap-3 mb-4">
              ${list(kind).length === 0 ? '<p class="text-xs text-slate-400 col-span-4">まだ登録がありません</p>' : list(kind).map(c => `
                <button class="cp-item border rounded-xl overflow-hidden hover:border-indigo-500 text-left" data-id="${c.id}">
                  <div class="aspect-square bg-slate-100">${c.image ? `<img src="${c.image}" class="w-full h-full object-cover">` : '<div class="w-full h-full flex items-center justify-center text-slate-300"><i class="fas fa-image text-2xl"></i></div>'}</div>
                  <div class="p-2"><div class="text-xs font-bold truncate">${esc(c.name)}</div>
                  ${c.kind === 'win' ? `<div class="text-[10px] font-black" style="color:${RANKS[Math.max(2, c.default_rank || 2)]?.[1]}">演出:${RANKS[Math.max(2, c.default_rank || 2)]?.[0] || '青'}</div>` : ''}</div>
                </button>`).join('')}
            </div>`).join('')}
        </div>
      </div>`
    document.body.appendChild(m)
    m.querySelector('#cp-close').onclick = () => m.remove()
    m.querySelectorAll('.cp-item').forEach(b => b.onclick = () => {
      const c = state.catalog.find(x => x.id === Number(b.dataset.id))
      state.prizes.push({ kind: c.kind, name: c.name, image: c.image, rank: c.kind === 'win' ? Math.max(2, c.default_rank || 2) : 0, quantity: c.kind === 'win' ? 1 : 0 })
      m.remove()
      renderEditor()
    })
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
                <td class="px-3 py-1.5">${isWin ? '⭐あたり' : 'ハズレ'}</td>
                <td class="px-3 py-1.5">${isWin ? `<span style="color:${RANKS[p.rank]?.[1]}" class="font-black">${RANKS[p.rank]?.[0]}</span>` : '－'}</td>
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

  // ---------- カタログ管理 ----------
  async function loadCatalog() {
    await ensureCatalog()
    state.view = 'catalog'
    const list = kind => state.catalog.filter(c => c.kind === kind)
    app.innerHTML = layout(`
      <h2 class="text-2xl font-black mb-2">景品カタログ</h2>
      <p class="text-slate-500 text-sm mb-6">一度登録した あたり/ハズレ の名前と画像はここにインデックスされ、オリパ作成時に呼び出せます。</p>
      ${['win', 'lose'].map(kind => `
        <div class="flex items-center justify-between mb-3 mt-6">
          <h3 class="font-black ${kind === 'win' ? 'text-amber-600' : 'text-slate-500'} text-lg">${kind === 'win' ? '⭐ あたりカタログ' : '💧 ハズレカタログ'}(${list(kind).length}件)</h3>
          <button class="cat-add px-4 py-2 rounded-lg ${kind === 'win' ? 'bg-amber-500' : 'bg-slate-500'} text-white font-bold text-sm" data-kind="${kind}"><i class="fas fa-plus mr-1"></i>新規登録</button>
        </div>
        <div class="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-4">
          ${list(kind).length === 0 ? '<p class="text-sm text-slate-400 col-span-6">まだ登録がありません</p>' : list(kind).map(c => `
            <div class="bg-white rounded-xl shadow border overflow-hidden">
              <div class="aspect-square bg-slate-100 relative">
                ${c.image ? `<img src="${c.image}" class="w-full h-full object-cover">` : '<div class="w-full h-full flex items-center justify-center text-slate-300"><i class="fas fa-image text-3xl"></i></div>'}
                <label class="absolute bottom-0 inset-x-0 cursor-pointer bg-black/55 text-white text-[10px] text-center py-1">画像変更<input type="file" accept="image/*" class="cat-img hidden" data-id="${c.id}"></label>
              </div>
              <div class="p-2.5">
                <input type="text" class="cat-name w-full text-sm font-bold border-b border-transparent focus:border-slate-300 outline-none" value="${esc(c.name)}" data-id="${c.id}">
                ${c.kind === 'win' ? `<select class="cat-rank w-full text-xs mt-1 border rounded px-1 py-0.5" data-id="${c.id}">
                  ${Object.entries(RANKS).map(([r, [l]]) => `<option value="${r}" ${Math.max(2, Number(c.default_rank) || 2) === Number(r) ? 'selected' : ''}>演出:${l}</option>`).join('')}</select>` : ''}
                <button class="cat-del w-full mt-2 py-1 rounded bg-red-50 text-red-500 text-xs font-bold" data-id="${c.id}"><i class="fas fa-trash mr-1"></i>削除</button>
              </div>
            </div>`).join('')}
        </div>`).join('')}`, 'catalog')
    bindNav()
    app.querySelectorAll('.cat-add').forEach(b => b.onclick = async () => {
      const name = prompt(`${b.dataset.kind === 'win' ? 'あたり' : 'ハズレ'}の名前を入力してください`)
      if (!name) return
      try { await api.post('/api/admin/catalog', { kind: b.dataset.kind, name, default_rank: b.dataset.kind === 'win' ? 2 : 0 }); loadCatalog() } catch (e) { toast(errMsg(e), true) }
    })
    app.querySelectorAll('.cat-img').forEach(inp => inp.onchange = async e => {
      if (!e.target.files[0]) return
      const image = await fileToDataUrl(e.target.files[0], 700)
      await api.put(`/api/admin/catalog/${inp.dataset.id}`, { image })
      loadCatalog()
    })
    app.querySelectorAll('.cat-name').forEach(inp => inp.onchange = async () => {
      await api.put(`/api/admin/catalog/${inp.dataset.id}`, { name: inp.value })
      toast('名前を更新しました')
    })
    app.querySelectorAll('.cat-rank').forEach(sel => sel.onchange = async () => {
      await api.put(`/api/admin/catalog/${sel.dataset.id}`, { default_rank: Number(sel.value) })
      toast('演出ランクを更新しました')
    })
    app.querySelectorAll('.cat-del').forEach(b => b.onclick = async () => {
      if (!confirm('カタログから削除しますか?(作成済みオリパには影響しません)')) return
      await api.delete(`/api/admin/catalog/${b.dataset.id}`)
      loadCatalog()
    })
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
      </div>`, 'settings')
    bindNav()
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
