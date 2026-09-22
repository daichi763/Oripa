// ===== 動画演出エンジン(VideoFX) v2 =====
// レア度(演出ランク)ごとに管理画面からアップロードされた動画を再生する。
// ランク: 0=ハズレ(白) 2=青 3=緑 4=赤 5=金 6=虹
// 使い方: await VideoFX.play({ bestRank, videoId? })  → 再生完了/スキップで resolve
// v2: 確実に再生するための強化(一覧取得リトライ・再生リトライ・読み込み待ち上限の延長・事前バッファリング)
window.VideoFX = (() => {
  const COLORS = {
    0: { name: 'white', css: '#e5e7eb', label: '白' },
    1: { name: 'white', css: '#ffffff', label: '白' },
    2: { name: 'blue', css: '#409cff', label: '青' },
    3: { name: 'green', css: '#34dc78', label: '緑' },
    4: { name: 'red', css: '#ff4040', label: '赤' },
    5: { name: 'gold', css: '#ffc828', label: '金' },
    6: { name: 'rainbow', css: '#c850ff', label: '虹' }
  }
  const RANKS = [0, 2, 3, 4, 5, 6]
  const RANK_LABEL = { 0: 'ハズレ(白)', 2: 'ランク2(青)', 3: 'ランク3(緑)', 4: 'ランク4(赤)', 5: 'ランク5(金)', 6: 'ランク6(虹)' }
  const streamUrl = id => `/api/fx/videos/${id}/stream`

  // 設定
  const LOAD_TIMEOUT_MS = 45000   // 再生開始を待つ上限(回線が遅くても粘る)
  const PLAY_RETRIES = 3          // error/停止からの再試行回数
  const LIST_RETRIES = 3          // 一覧取得の再試行回数

  // ---- 動画一覧キャッシュ ----
  let cache = null
  let cacheAt = 0
  let inflight = null
  const sleep = ms => new Promise(r => setTimeout(r, ms))
  async function fetchListOnce() {
    const r = await fetch('/api/fx/videos', { cache: 'no-store' })
    if (!r.ok) throw new Error('HTTP ' + r.status)
    const d = await r.json()
    if (!Array.isArray(d.videos)) throw new Error('bad payload')
    return d.videos
  }
  // 一覧取得(リトライ付き)。失敗時は「空で確定」せず、以前のキャッシュがあればそれを使う
  async function loadList(force = false) {
    if (!force && cache && cache.length > 0 && Date.now() - cacheAt < 60_000) return cache
    if (inflight) return inflight
    inflight = (async () => {
      for (let i = 0; i < LIST_RETRIES; i++) {
        try {
          const list = await fetchListOnce()
          cache = list; cacheAt = Date.now()
          return list
        } catch (e) {
          await sleep(300 * (i + 1))
        }
      }
      // 全滅 → 古いキャッシュがあればそれを返す(なければ空)
      return cache || []
    })()
    try { return await inflight } finally { inflight = null }
  }
  const invalidate = () => { cache = null; cacheAt = 0 }

  // ランクに対応する動画を選ぶ(無ければ下位ランクへフォールバック)
  function pick(list, rank, excludeIds = []) {
    const order = RANKS.filter(r => r <= rank).sort((a, b) => b - a) // rank, rank-1, ... 0
    if (!order.includes(0)) order.push(0)
    for (const r of order) {
      const cands = list.filter(v => Number(v.rank) === r && (v.enabled === undefined || v.enabled) && !excludeIds.includes(Number(v.id)))
      if (cands.length) return { video: cands[Math.floor(Math.random() * cands.length)], usedRank: r }
    }
    return null
  }

  // ---- 事前バッファリング(番号選択中に呼ぶと、抽選時の読み込み待ちが短くなる) ----
  const warmed = new Map() // id -> <video>
  async function preload(ranks = RANKS) {
    const list = await loadList()
    const ids = new Set()
    for (const r of ranks) { const c = pick(list, r); if (c) ids.add(Number(c.video.id)) }
    // ランク内に複数本ある場合は全て軽くプリロード(メタデータ+先頭)
    list.filter(v => ranks.includes(Number(v.rank)) && (v.enabled === undefined || v.enabled)).forEach(v => ids.add(Number(v.id)))
    for (const id of ids) {
      if (warmed.has(id)) continue
      try {
        const v = document.createElement('video')
        v.preload = 'auto'; v.muted = true; v.playsInline = true
        v.src = streamUrl(id)
        v.load()
        warmed.set(id, v)
      } catch (e) { }
    }
  }

  // ---- 再生オーバーレイ ----
  function buildOverlay(video, rank) {
    const C = COLORS[rank] || COLORS[0]
    const ov = document.createElement('div')
    ov.className = 'vfx-overlay'
    ov.innerHTML = `
      <video class="vfx-video" playsinline webkit-playsinline preload="auto" ${video.poster ? `poster="${video.poster}"` : ''}></video>
      <div class="vfx-loading"><div class="vfx-spinner" style="border-top-color:${C.css}"></div><div class="vfx-loading-text">演出を読み込み中…</div></div>
      <button class="vfx-unmute hidden"><i class="fas fa-volume-high mr-2"></i>タップして音を出す</button>
      <div class="vfx-ctrls">
        <button class="vfx-mute"><i class="fas ${window.SFX && SFX.muted ? 'fa-volume-xmark' : 'fa-volume-high'}"></i></button>
        <button class="vfx-skip hidden"><i class="fas fa-forward mr-2"></i>スキップ</button>
      </div>`
    return ov
  }

  // 1本の動画を実際に再生する。resolve: 'ended' | 'skip' | 'failed'
  function playOne(video, usedRank, { allowSkip = true } = {}) {
    return new Promise(resolve => {
      const ov = buildOverlay(video, usedRank)
      document.body.appendChild(ov)
      const vid = ov.querySelector('.vfx-video')
      const loading = ov.querySelector('.vfx-loading')
      const loadingText = ov.querySelector('.vfx-loading-text')
      const skipBtn = ov.querySelector('.vfx-skip')
      const muteBtn = ov.querySelector('.vfx-mute')
      const unmuteBtn = ov.querySelector('.vfx-unmute')
      let done = false
      let started = false
      let attempts = 0
      let skipTimer = null, loadTimer = null, watchdog = null
      let lastTime = -1, stuckTicks = 0

      const cleanup = () => { clearTimeout(skipTimer); clearTimeout(loadTimer); clearInterval(watchdog) }
      const finish = (reason) => {
        if (done) return
        done = true
        cleanup()
        try { vid.pause(); vid.removeAttribute('src'); vid.load() } catch (e) { }
        ov.classList.add('vfx-out')
        setTimeout(() => { ov.remove(); resolve(reason) }, 380)
      }

      // ミュート/音出し
      vid.muted = !!(window.SFX && SFX.muted)
      muteBtn.onclick = e => {
        e.stopPropagation()
        if (window.SFX) SFX.toggleMute()
        vid.muted = window.SFX ? SFX.muted : !vid.muted
        muteBtn.querySelector('i').className = `fas ${vid.muted ? 'fa-volume-xmark' : 'fa-volume-high'}`
        unmuteBtn.classList.add('hidden')
      }
      unmuteBtn.onclick = e => {
        e.stopPropagation()
        vid.muted = false
        if (window.SFX && SFX.muted) SFX.toggleMute()
        muteBtn.querySelector('i').className = 'fas fa-volume-high'
        unmuteBtn.classList.add('hidden')
      }
      skipBtn.onclick = e => { e.stopPropagation(); finish('skip') }
      // 画面タップでスキップボタンを表示(再生開始後のみ)
      ov.addEventListener('click', () => { if (started && allowSkip) skipBtn.classList.remove('hidden') })

      const tryPlay = async () => {
        try {
          await vid.play()
        } catch (err) {
          // 音付き自動再生がブロックされた場合 → ミュートで再生し「音を出す」ボタンを表示
          if (err && (err.name === 'NotAllowedError' || err.name === 'AbortError')) {
            try {
              vid.muted = true
              await vid.play()
              if (!(window.SFX && SFX.muted)) unmuteBtn.classList.remove('hidden')
              muteBtn.querySelector('i').className = 'fas fa-volume-xmark'
            } catch (err2) { /* エラーイベント側で再試行 */ }
          }
        }
      }
      const startLoad = () => {
        attempts++
        loadingText.textContent = attempts > 1 ? `再接続しています…(${attempts}/${PLAY_RETRIES + 1})` : '演出を読み込み中…'
        // キャッシュバスターは付けない(ブラウザ/エッジキャッシュを活かす)。再試行時のみ付与
        vid.src = streamUrl(video.id) + (attempts > 1 ? `?r=${attempts}` : '')
        vid.load()
        tryPlay()
      }
      const retryOrFail = (why) => {
        if (done) return
        if (attempts <= PLAY_RETRIES) {
          setTimeout(() => { if (!done) startLoad() }, 600 * attempts)
        } else {
          finish('failed:' + why)
        }
      }

      vid.addEventListener('playing', () => {
        started = true
        loading.classList.add('hidden')
        clearTimeout(loadTimer)
        if (allowSkip) skipTimer = setTimeout(() => skipBtn.classList.remove('hidden'), 2500)
      })
      vid.addEventListener('waiting', () => { if (started) loading.classList.remove('hidden') })
      vid.addEventListener('canplay', () => { if (started) loading.classList.add('hidden') })
      vid.addEventListener('ended', () => finish('ended'))
      vid.addEventListener('error', () => {
        // ネットワーク/デコードエラー → 再試行
        retryOrFail('error')
      })
      vid.addEventListener('stalled', () => { if (!started) { /* 読み込み停滞: watchdog に任せる */ } })

      // 再生開始までの上限(回線が遅くても粘る)
      loadTimer = setTimeout(() => { if (!started && !done) finish('failed:timeout') }, LOAD_TIMEOUT_MS)
      // 再生中の停止監視(バッファ切れで長時間止まったら再試行)
      watchdog = setInterval(() => {
        if (done || !started || vid.paused || vid.ended) return
        if (vid.currentTime === lastTime) { stuckTicks++; if (stuckTicks >= 12) { stuckTicks = 0; const t = vid.currentTime; startLoad(); vid.currentTime = t } }
        else { stuckTicks = 0; lastTime = vid.currentTime }
      }, 1000)

      startLoad()
    })
  }

  // メインAPI: ランクに応じた動画を必ず1本再生する(失敗時は別の候補・下位ランクへ切替)
  async function play({ bestRank = 0, videoId = null } = {}) {
    let list = await loadList()
    if ((!list || list.length === 0) && videoId == null) list = await loadList(true) // 空なら強制再取得
    const rank = Number(bestRank) || 0
    const tried = []
    let chosen = null
    if (videoId != null) {
      const v = (list || []).find(x => Number(x.id) === Number(videoId)) || (play._adminList || []).find(x => Number(x.id) === Number(videoId))
      if (v) chosen = { video: v, usedRank: Number(v.rank) }
    }
    if (!chosen) chosen = pick(list || [], rank)
    if (!chosen) return { played: false, reason: 'no-video', usedRank: null, video: null }

    // 選んだ動画が再生に失敗した場合、同ランク→下位ランクの別の動画で再挑戦(最大4本)
    for (let n = 0; n < 4 && chosen; n++) {
      const { video, usedRank } = chosen
      tried.push(Number(video.id))
      const reason = await playOne(video, usedRank)
      if (!String(reason).startsWith('failed')) return { played: true, reason, video, usedRank }
      if (videoId != null) break // 指定再生は1本のみ
      chosen = pick(list || [], rank, tried)
    }
    return { played: false, reason: 'all-failed', usedRank: null, video: null }
  }

  // 管理画面のプレビュー用(無効化中の動画も再生できるようにリストを差し込む)
  const setAdminList = list => { play._adminList = list }

  return { play, pick, loadList, invalidate, preload, setAdminList, COLORS, RANKS, RANK_LABEL, streamUrl }
})()
