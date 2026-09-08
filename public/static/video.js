// ===== 動画演出エンジン(VideoFX) =====
// レア度(演出ランク)ごとに管理画面からアップロードされた動画を再生する。
// ランク: 0=ハズレ(白) 2=青 3=緑 4=赤 5=金 6=虹
// 使い方: await VideoFX.play({ bestRank, videoId? })  → 再生完了/スキップで resolve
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

  // ---- 動画一覧キャッシュ ----
  let cache = null
  let cacheAt = 0
  async function loadList(force = false) {
    if (!force && cache && Date.now() - cacheAt < 60_000) return cache
    try {
      const r = await fetch('/api/fx/videos', { cache: 'no-store' })
      const d = await r.json()
      cache = d.videos || []
      cacheAt = Date.now()
    } catch (e) {
      if (!cache) cache = []
    }
    return cache
  }
  const invalidate = () => { cache = null; cacheAt = 0 }

  // ランクに対応する動画を選ぶ(無ければ下位ランクへフォールバック)
  function pick(list, rank) {
    const order = RANKS.filter(r => r <= rank).sort((a, b) => b - a) // rank, rank-1, ... 0
    if (!order.includes(0)) order.push(0)
    for (const r of order) {
      const cands = list.filter(v => Number(v.rank) === r && (v.enabled === undefined || v.enabled))
      if (cands.length) return { video: cands[Math.floor(Math.random() * cands.length)], usedRank: r }
    }
    return null
  }

  // ---- 再生オーバーレイ ----
  function buildOverlay(video, rank) {
    const C = COLORS[rank] || COLORS[0]
    const ov = document.createElement('div')
    ov.className = 'vfx-overlay'
    ov.innerHTML = `
      <video class="vfx-video" playsinline webkit-playsinline preload="auto" src="${streamUrl(video.id)}" ${video.poster ? `poster="${video.poster}"` : ''}></video>
      <div class="vfx-loading"><div class="vfx-spinner" style="border-top-color:${C.css}"></div></div>
      <button class="vfx-unmute hidden"><i class="fas fa-volume-high mr-2"></i>タップして音を出す</button>
      <div class="vfx-ctrls">
        <button class="vfx-mute"><i class="fas ${window.SFX && SFX.muted ? 'fa-volume-xmark' : 'fa-volume-high'}"></i></button>
        <button class="vfx-skip hidden"><i class="fas fa-forward mr-2"></i>スキップ</button>
      </div>`
    return ov
  }

  function play({ bestRank = 0, videoId = null, mount = null } = {}) {
    return new Promise(async resolve => {
      const list = await loadList()
      let chosen = null
      if (videoId != null) {
        const v = list.find(x => Number(x.id) === Number(videoId)) || (play._adminList || []).find(x => Number(x.id) === Number(videoId))
        if (v) chosen = { video: v, usedRank: Number(v.rank) }
      }
      if (!chosen) chosen = pick(list, Number(bestRank) || 0)
      if (!chosen) { resolve({ played: false, reason: 'no-video' }); return }

      const { video, usedRank } = chosen
      const ov = buildOverlay(video, usedRank)
      document.body.appendChild(ov)
      const vid = ov.querySelector('.vfx-video')
      const loading = ov.querySelector('.vfx-loading')
      const skipBtn = ov.querySelector('.vfx-skip')
      const muteBtn = ov.querySelector('.vfx-mute')
      const unmuteBtn = ov.querySelector('.vfx-unmute')
      let done = false
      let skipTimer = null, stallTimer = null

      const finish = (reason) => {
        if (done) return
        done = true
        clearTimeout(skipTimer); clearTimeout(stallTimer)
        try { vid.pause() } catch (e) { }
        ov.classList.add('vfx-out')
        setTimeout(() => { ov.remove(); resolve({ played: true, reason, video, usedRank }) }, 380)
      }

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
      // 画面タップでスキップボタンを表示
      ov.addEventListener('click', () => { skipBtn.classList.remove('hidden') })

      vid.addEventListener('playing', () => {
        loading.classList.add('hidden')
        clearTimeout(stallTimer)
        skipTimer = setTimeout(() => skipBtn.classList.remove('hidden'), 2500)
      })
      vid.addEventListener('ended', () => finish('ended'))
      vid.addEventListener('error', () => finish('error'))
      // 8秒以内に再生開始しなければ諦めて結果へ
      stallTimer = setTimeout(() => finish('stall'), 8000)

      try {
        await vid.play()
      } catch (err) {
        // 音付き自動再生がブロックされた場合 → ミュートで再生し「音を出す」ボタンを表示
        try {
          vid.muted = true
          await vid.play()
          if (!(window.SFX && SFX.muted)) unmuteBtn.classList.remove('hidden')
          muteBtn.querySelector('i').className = 'fas fa-volume-xmark'
        } catch (err2) {
          finish('blocked')
        }
      }
    })
  }

  // 管理画面のプレビュー用(無効化中の動画も再生できるようにリストを差し込む)
  const setAdminList = list => { play._adminList = list }

  return { play, pick, loadList, invalidate, setAdminList, COLORS, RANKS, RANK_LABEL, streamUrl }
})()
