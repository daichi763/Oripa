/* ドパドパクエスト: 画面上部のドット絵シーン(320×180) */
(function () {
  const AT = window.DQ_ATLAS;
  const W = 320, H = 180, FOOT = 168, HX = 112;
  const TIER_COL = ['#aab2c5', '#5fe08a', '#6fb0ff', '#ff6b5e', '#ffd34d', '#ffffff'];
  const IMG = {};
  const NAMES = ['bg_grass', 'bg_forest', 'bg_volcano', 'bg_ice', 'bg_castle_dark', 'bg_abyss_road', 'bg_throne', 'bg_altar', 'bg_royal', 'bg_village', 'bg_chapel',
    'bg_cove', 'bg_library', 'bg_crystal', 'bg_star', 'bg_desert', 'bg_dragon', 'bg_arena',
    'hero', 'ally_warrior', 'ally_mage', 'ally_sage', 'ally_thief', 'ally_priest', 'ally_dragonkin', 'ally_priest2', 'ally_dancer', 'ally_beast', 'ally_fairy',
    'heroine_childhood', 'heroine_princess', 'heroine_demon', 'npc_king', 'npc_bard', 'chest', 'monsters', 'weapons', 'items', 'reel_icons', 'reel_strip'];
  if (AT.origins) NAMES.push('origins'); // 素性のアイコンは、素材があるときだけ読み込む
  const HEART = ['0110110', '1111111', '1111111', '0111110', '0011100', '0001000'];

  let cv, ctx, started = false;
  const S = {
    bg: 'bg_grass', scroll: true, bgX: 0, walking: true, rush: false, aura: -1, dark: 0,
    heroBase: 'walk', heroOne: null, heroShow: true,
    allies: [], enemy: null, prop: null, fx: [], shake: null, flash: null,
  };
  // 場面の時計。rate を下げると人物や敵の動きがスローになり、0 で止まる(とどめの一撃で使う)。
  // 画面の揺れ・光・ひび(real を付けた演出)は、止まっている間も動くように実際の時刻で測る
  const real = () => performance.now();
  let vNow = 100000, vLast = real(), vRate = 1;
  // 倍速(DQ_UI.speed)のときは、場面の時計も同じ倍率で進める
  const spd = () => (window.DQ_UI && window.DQ_UI.speed) || 1;
  function now() { const r = real(); vNow += (r - vLast) * vRate * spd(); vLast = r; return vNow; }
  function rate(x) { now(); vRate = x; }

  function load() {
    return Promise.all(NAMES.map((n) => new Promise((res) => {
      const im = new Image();
      im.onload = () => { IMG[n] = im; res(); };
      im.onerror = () => res();
      im.src = '/static/dq/img/' + n + '.png';
    })));
  }

  function init(canvas) {
    cv = canvas; ctx = cv.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    if (!started) { started = true; requestAnimationFrame(frame); }
  }

  // ---- 状態の操作 ----
  function setBg(name, scroll) { if (S.bg !== name) S.bgX = 0; S.bg = name; S.scroll = scroll !== false; }
  function img(name) { return IMG[name]; }
  function setWalking(on) { S.walking = on; if (S.heroBase === 'walk' || S.heroBase === 'idle') S.heroBase = on ? 'walk' : 'idle'; }
  function heroBase(name) { S.heroBase = name; S.heroOne = null; }
  function setParty(list) { S.allies = list.map((k) => ({ k, atk: 0 })); }
  function setAura(tier) { S.aura = tier; }
  function setRush(on) { S.rush = on; }
  function setHeroVisible(on) { S.heroShow = on; }

  function heroAttack(big) { S.heroOne = { name: 'attack', t0: now(), dur: big ? 520 : 300, lunge: big ? 78 : 26 }; }
  function heroHurt() { S.heroOne = { name: 'hurt', t0: now(), dur: 320, lunge: -8 }; }
  function allyAttack(i) { if (S.allies[i]) S.allies[i].atk = now(); }

  function spawnEnemy(key, o) {
    o = o || {};
    const idx = AT.keys.indexOf(key), scale = o.scale || 1;
    const x = scale === 2 ? 184 : 226;
    S.enemySeq = (S.enemySeq || 0) + 1;
    S.fx = S.fx.filter((f) => f.type !== 'slash' && f.type !== 'magic' && f.type !== 'special');
    S.enemy = { id: S.enemySeq, idx, scale, x, x0: o.instant ? x : W + 10, t0: now(), boss: !!o.boss, hit: 0, atk: 0, state: 'in', sT: 0 };
    S.dark = o.boss ? 1 : 0;
  }
  function enemyHit() { if (S.enemy) S.enemy.hit = now(); }
  function enemyAttack() { if (S.enemy) S.enemy.atk = now(); }
  function enemyDie() { if (S.enemy && S.enemy.state !== 'die') { S.enemy.state = 'die'; S.enemy.sT = now(); } }
  function enemyFlee() { if (S.enemy && S.enemy.state !== 'flee') { S.enemy.state = 'flee'; S.enemy.sT = now(); } }
  function clearEnemy() { S.enemy = null; S.dark = 0; }
  function hasEnemy() { return !!S.enemy; }
  function enemyId() { return S.enemy ? S.enemy.id : 0; }

  // 人物や宝箱などの置き物。o: {sheet, frame, frames, x, flip, bob}
  function setProp(o) { S.fx = S.fx.filter((f) => f.type !== 'hearts'); S.prop = Object.assign({ x: 214, flip: false, t0: now(), frame: 0 }, o); }
  function propFrame(f) { if (S.prop) { S.prop.frame = f; S.prop.frames = null; } }
  function clearProp() { S.prop = null; }
  // その人物が、いま場面に出ているか(立ち去る途中は含めない)
  function propIs(sheet) { return !!(S.prop && S.prop.sheet === sheet && !S.prop.leave); }
  function propLeave() { if (S.prop && !S.prop.leave) S.prop.leave = now(); }
  // 置き物(宝箱)を、その場で小刻みに揺らす
  function propShake(ms) { if (S.prop) S.prop.shake = now() + ms; }

  function effect(type, o) {
    const f = Object.assign({ type, t0: o && o.real ? real() : now(), dur: 320 }, o || {});
    if (type === 'crack') { const b = enemyBox(); f.cx = b.cx; f.cy = b.cy; } // ひびは、出した時点の敵の位置から広がる
    S.fx.push(f);
  }
  function shake(amp, ms) { S.shake = { amp, until: real() + ms, ms }; }
  function flash(color, ms) { S.flash = { color, t0: real(), ms }; }

  function enemyBox() {
    const e = S.enemy;
    if (!e) return { cx: 258, cy: 136 };
    const s = e.scale, bottom = AT.bottom[e.idx] * s;
    const top = FOOT + (s === 2 ? 2 : 0) - bottom;
    return { cx: e.x + 32 * s, cy: top + 30 * s, top, s };
  }
  // 画面上の位置(0〜1)。数字の表示に使う
  function pos(who) {
    if (who === 'enemy') { const b = enemyBox(); return { x: b.cx / W, y: (b.top + 6 * b.s) / H }; }
    if (who === 'prop') return { x: ((S.prop ? S.prop.x : 214) + 32) / W, y: (FOOT - 60) / H };
    return { x: (HX + 32) / W, y: (FOOT - 58) / H };
  }

  // ---- 描画 ----
  function sprite(sheet, fr, x, y, flip) {
    const im = IMG[sheet];
    if (!im) return;
    x = Math.round(x); y = Math.round(y);
    if (flip) { ctx.save(); ctx.translate(x + 64, y); ctx.scale(-1, 1); ctx.drawImage(im, fr * 64, 0, 64, 64, 0, 0, 64, 64); ctx.restore(); }
    else ctx.drawImage(im, fr * 64, 0, 64, 64, x, y, 64, 64);
  }
  function hsl(h) { return 'hsl(' + (h % 360) + ',100%,68%)'; }

  function drawFx(f, t) {
    const p = ((f.real ? real() : t) - f.t0) / f.dur;
    if (p >= 1) return false;
    const b = enemyBox();
    const col = f.tier === 5 ? hsl(t / 3) : TIER_COL[f.tier == null ? 1 : f.tier];
    if (f.type === 'slash') {
      const n = f.tier >= 4 ? 3 : f.tier >= 3 ? 2 : 1, r = 22 * (b.s || 1);
      ctx.strokeStyle = col; ctx.lineWidth = f.tier >= 3 ? 3 : 2;
      for (let i = 0; i < n; i++) {
        const q = Math.min(1, p * 1.6 - i * 0.18);
        if (q <= 0) continue;
        const dir = i % 2 ? -1 : 1;
        ctx.globalAlpha = 1 - p;
        ctx.beginPath();
        ctx.moveTo(b.cx - r * dir, b.cy - r + i * 5);
        ctx.lineTo(b.cx - r * dir + 2 * r * dir * q, b.cy - r + i * 5 + 2 * r * q);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    } else if (f.type === 'magic') {
      const r = 6 + p * 30 * (b.s || 1);
      ctx.fillStyle = col; ctx.globalAlpha = 1 - p;
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2 + p * 3;
        ctx.fillRect(Math.round(b.cx + Math.cos(a) * r) - 2, Math.round(b.cy + Math.sin(a) * r) - 2, 4, 4);
      }
      if (p < 0.4) {
        // 当たった瞬間の光(十字のきらめき)。出てすぐに細く、薄くなって消える
        const q = p / 0.4, s = b.s || 1, cx = Math.round(b.cx), cy = Math.round(b.cy);
        const len = Math.round((15 - 7 * q) * s), core = Math.max(1, Math.round((5 - 3 * q) * s)), th = q < 0.5 ? 2 : 1;
        ctx.fillStyle = '#fff'; ctx.globalAlpha = 0.95 * (1 - q * 0.8);
        ctx.fillRect(cx - len, cy - th + 1, len * 2 + 1, th * 2 - 1); // 横の光
        ctx.fillRect(cx - th + 1, cy - len, th * 2 - 1, len * 2 + 1); // 縦の光
        for (let dy = -core; dy <= core; dy++) { const w = core - Math.abs(dy); ctx.fillRect(cx - w, cy + dy, w * 2 + 1, 1); } // まんなかのひし形
      }
      ctx.globalAlpha = 1;
    } else if (f.type === 'special') {
      const w = (1 - Math.abs(p - 0.4) / 0.6) * 46 * (b.s || 1);
      const g = ctx.createLinearGradient(b.cx - w, 0, b.cx + w, 0);
      g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, f.tier === 5 ? hsl(t / 2) : '#fff3b0'); g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g; ctx.fillRect(b.cx - w, 0, w * 2, H);
      ctx.fillStyle = '#fff'; ctx.globalAlpha = Math.max(0, 0.9 - p * 1.4); ctx.fillRect(b.cx - 3, 0, 6, H); ctx.globalAlpha = 1;
    } else if (f.type === 'heal' || f.type === 'hearts') {
      const heart = f.type === 'hearts';
      const x0 = heart ? (HX + 32 + (S.prop ? S.prop.x + 32 : 250)) / 2 : HX + 32;
      for (let i = 0; i < 5; i++) {
        const q = (p * 1.3 + i * 0.17) % 1;
        const x = Math.round(x0 - 24 + i * 12 + Math.sin(q * 6 + i) * 3), y = Math.round(FOOT - 22 - q * 48);
        ctx.globalAlpha = 1 - q;
        if (heart) { ctx.fillStyle = '#ff6fa3'; HEART.forEach((row, ry) => { for (let rx = 0; rx < 7; rx++) if (row[rx] === '1') ctx.fillRect(x + rx, y + ry, 1, 1); }); }
        else { ctx.fillStyle = '#7dffb0'; ctx.fillRect(x - 1, y - 3, 2, 6); ctx.fillRect(x - 3, y - 1, 6, 2); }
      }
      ctx.globalAlpha = 1;
    } else if (f.type === 'sparkle') {
      const cx = (f.x != null ? f.x : (S.prop ? S.prop.x : 214) + 32), cy = f.y != null ? f.y : FOOT - 30;
      ctx.fillStyle = col;
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2, r = 6 + p * (26 + (i % 3) * 10);
        ctx.globalAlpha = 1 - p;
        ctx.fillRect(Math.round(cx + Math.cos(a) * r) - 1, Math.round(cy + Math.sin(a) * r * 0.8) - 1, 3, 3);
      }
      ctx.globalAlpha = 1;
    } else if (f.type === 'mark') {
      // 勇者の頭上の「!」
      const y = FOOT - 74 - Math.sin(Math.min(1, p * 3) * Math.PI / 2) * 6;
      ctx.fillStyle = '#1a1a2e'; ctx.fillRect(HX + 27, y - 1, 8, 16);
      ctx.fillStyle = col; ctx.fillRect(HX + 29, y + 1, 4, 8); ctx.fillRect(HX + 29, y + 11, 4, 3);
    } else if (f.type === 'glow') {
      // 宝箱からもれる光: 箱の上に、レア度の色の光の柱がゆらめく(UR は虹色)
      const cx = (S.prop ? S.prop.x : 214) + 32, base = FOOT - 26, rise = Math.sin(Math.min(1, p * 2.4) * Math.PI / 2);
      for (let i = 0; i < 11; i++) {
        const h = Math.round((12 + ((i * 5) % 7) * 4) * rise * (0.75 + 0.25 * Math.sin(t / 60 + i)));
        ctx.globalAlpha = (1 - p * p) * (i % 2 ? 0.5 : 0.85);
        ctx.fillStyle = f.tier === 5 ? hsl(t / 3 + i * 40) : col;
        ctx.fillRect(cx - 21 + i * 4, base - h, 2, h);
      }
      ctx.globalAlpha = 1;
    } else if (f.type === 'crack') {
      // とどめの一撃: 当たったところから、画面にひびが広がる。広がったあとはしばらく残り、最後に薄れて消える
      const grow = Math.min(1, p / 0.14), fade = p > 0.72 ? 1 - (p - 0.72) / 0.28 : 1;
      ctx.globalAlpha = fade; ctx.lineJoin = 'miter';
      for (let i = 0; i < 10; i++) {
        let a = (i / 10) * Math.PI * 2 + ((i * 37) % 11) * 0.05, x = f.cx, y = f.cy;
        const segs = 5 + (i % 3), len = ((150 + (i % 4) * 34) * grow) / segs;
        ctx.beginPath(); ctx.moveTo(Math.round(x) + 0.5, Math.round(y) + 0.5);
        for (let k = 0; k < segs; k++) {
          a += (((i * 7 + k * 13) % 9) - 4) * 0.12;
          x += Math.cos(a) * len; y += Math.sin(a) * len;
          ctx.lineTo(Math.round(x) + 0.5, Math.round(y) + 0.5);
        }
        ctx.strokeStyle = 'rgba(16,8,40,.9)'; ctx.lineWidth = 3; ctx.stroke();
        ctx.strokeStyle = '#fff'; ctx.lineWidth = 1; ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
    return true;
  }

  // 覚醒RUSH中の集中線。画面の縁から、勇者と敵のいる中央へ向かう線。中央は空けておき、線の長さがゆっくり伸び縮みする(3本に1本は虹色)
  function drawRushLines(t) {
    const cx = 176, cy = 112, rx = 118, ry = 66, N = 42;
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2 + ((i * 17) % 9) * 0.012;
      const k = 1 + 0.1 * Math.sin(t / 140 + i * 2.4) + (((i * 13) % 7) / 7) * 0.28;
      const w = 0.007 + (((i * 7) % 5) / 5) * 0.011;
      ctx.fillStyle = i % 3 === 0 ? hsl(t / 5 + i * 27) : '#fff';
      ctx.globalAlpha = i % 3 === 0 ? 0.6 : 0.36;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k);
      ctx.lineTo(cx + Math.cos(a - w) * 420, cy + Math.sin(a - w) * 420);
      ctx.lineTo(cx + Math.cos(a + w) * 420, cy + Math.sin(a + w) * 420);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function frame() {
    requestAnimationFrame(frame);
    if (!ctx) return;
    const t = now(), rt = real(); // t: 場面の時計(スローで遅くなる)  rt: 実際の時刻
    const moving = S.walking && S.scroll && !S.enemy;
    if (moving) S.bgX += (S.rush ? 2.2 : 1.1);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    let sx = 0, sy = 0;
    if (S.shake && rt < S.shake.until) {
      const k = (S.shake.until - rt) / S.shake.ms;
      sx = Math.round((Math.random() * 2 - 1) * S.shake.amp * k); sy = Math.round((Math.random() * 2 - 1) * S.shake.amp * k);
    }
    ctx.translate(sx, sy);

    const bg = IMG[S.bg];
    if (bg) {
      const x = -Math.floor(S.bgX % W);
      ctx.drawImage(bg, x, 0); ctx.drawImage(bg, x + W, 0);
      if (sx || sy) { ctx.drawImage(bg, x - W, 0); }
    } else { ctx.fillStyle = '#101428'; ctx.fillRect(0, 0, W, H); }

    if (S.dark) { ctx.fillStyle = 'rgba(8,4,24,.32)'; ctx.fillRect(-8, -8, W + 16, H + 16); }

    if (S.rush) {
      for (let i = 0; i < 12; i++) {
        const y = (i * 53) % 150 + 6, len = 36 + (i % 3) * 22;
        const x = W - ((t * 0.55 + i * 97) % (W + 120));
        // 横に流れる線。2本に1本は虹色
        ctx.globalAlpha = i % 2 ? 0.7 : 0.4;
        ctx.fillStyle = i % 2 ? hsl(t / 4 + i * 30) : '#fff';
        ctx.fillRect(Math.round(x), y, len, 1);
      }
      ctx.globalAlpha = 1;
    }

    // 敵
    const e = S.enemy;
    if (e && IMG.monsters) {
      const s = e.scale, sz = 64 * s;
      let x = e.x, alpha = 1, dy = 0;
      const inP = Math.min(1, (t - e.t0) / 220);
      x = e.x0 + (e.x - e.x0) * (1 - Math.pow(1 - inP, 3));
      dy = Math.round(Math.sin(t / (e.boss ? 420 : 260)) * (e.boss ? 2 : 1));
      if (t - e.hit < 220) { x += (Math.floor(t / 40) % 2 ? 3 : -3); if (Math.floor(t / 45) % 2) alpha = 0.35; }
      if (t - e.atk < 260) x -= Math.sin(((t - e.atk) / 260) * Math.PI) * 26;
      if (e.state === 'die') {
        const p = (t - e.sT) / (e.boss ? 900 : 280);
        if (p >= 1) { S.enemy = null; S.dark = 0; }
        alpha = Math.max(0, 1 - p) * (Math.floor(t / 50) % 2 ? 1 : 0.5); dy += p * 10;
      } else if (e.state === 'flee') {
        const p = (t - e.sT) / 300;
        if (p >= 1) S.enemy = null;
        x += p * 120; dy -= Math.sin(Math.min(1, p * 2) * Math.PI) * 10;
      }
      if (S.enemy) {
        const top = FOOT + (s === 2 ? 2 : 0) - AT.bottom[e.idx] * s;
        ctx.globalAlpha = alpha;
        if (e.boss) { ctx.shadowColor = s === 2 ? 'rgba(190,90,255,.9)' : 'rgba(255,90,70,.8)'; ctx.shadowBlur = 8 + Math.sin(t / 300) * 4; }
        ctx.drawImage(IMG.monsters, (e.idx % AT.cols) * 64, Math.floor(e.idx / AT.cols) * 64, 64, 64, Math.round(x), Math.round(top - (64 * s - AT.bottom[e.idx] * s) + dy), sz, sz);
        ctx.shadowBlur = 0; ctx.globalAlpha = 1;
      }
    }

    // 仲間(後ろから順に)
    const walkF = Math.floor(t / 130) % 4;
    for (let i = S.allies.length - 1; i >= 0; i--) {
      const a = S.allies[i];
      const d = t - a.atk;
      let fr = S.heroBase === 'walk' && S.walking ? (walkF + i + 1) % 4 : 1, dx = 0;
      if (d < 320) { fr = d < 130 ? 4 : 5; dx = Math.sin((d / 320) * Math.PI) * 10; }
      sprite('ally_' + a.k, fr, HX - 36 * (i + 1) + dx, FOOT - 64);
    }

    // 勇者
    if (S.heroShow) {
      let fr = 0, dx = 0;
      const one = S.heroOne;
      if (one && t - one.t0 < one.dur) {
        const p = (t - one.t0) / one.dur;
        dx = Math.sin(p * Math.PI) * one.lunge;
        fr = one.name === 'attack' ? (p < 0.25 ? 6 : p < 0.5 ? 7 : 8) : 9;
      } else {
        S.heroOne = null;
        const b = S.heroBase;
        fr = b === 'walk' ? (S.walking ? walkF : 1) : b === 'idle' ? 4 + (Math.floor(t / 420) % 2) : b === 'win' ? 10 : b === 'down' ? 11 : 4;
      }
      if (S.aura >= 2 && S.heroBase !== 'down') {
        const n = 3 + S.aura * 2;
        for (let i = 0; i < n; i++) {
          const q = (t / 900 + i / n) % 1;
          ctx.globalAlpha = (1 - q) * 0.9;
          ctx.fillStyle = S.aura === 5 ? hsl(t / 4 + i * 50) : TIER_COL[S.aura];
          ctx.fillRect(Math.round(HX + 12 + ((i * 37) % 40) + dx), Math.round(FOOT - 4 - q * 52), 2, 2);
        }
        ctx.globalAlpha = 1;
      }
      sprite('hero', fr, HX + dx, FOOT - 64);
    }

    // 置き物
    if (S.prop) {
      const p = S.prop;
      const fr = p.frames ? p.frames[Math.floor((t - p.t0) / 420) % p.frames.length] : p.frame;
      const inP = Math.min(1, (t - p.t0) / 220);
      const out = p.leave ? Math.min(1, (t - p.leave) / 320) : 0;
      ctx.globalAlpha = inP * (1 - out);
      const jig = p.shake && t < p.shake ? (Math.floor(t / 45) % 2 ? 2 : -2) : 0; // 揺れている間は、左右に小刻みに動く
      sprite(p.sheet, fr, p.x + (1 - inP) * 12 + out * 46 + jig, FOOT - 64 + (p.dy || 0) - (jig > 0 ? 1 : 0), p.leave ? !p.flip : p.flip);
      ctx.globalAlpha = 1;
      if (out >= 1) S.prop = null;
    }

    S.fx = S.fx.filter((f) => drawFx(f, t));

    // 集中線は、スロットを回して敵と戦っている間だけ出す(宝箱や出会いの場面、ボス戦には重ねない)
    if (S.rush && !S.prop && !(S.enemy && S.enemy.boss)) drawRushLines(t);

    if (S.flash) {
      const p = (rt - S.flash.t0) / S.flash.ms;
      if (p >= 1) S.flash = null;
      else { ctx.globalAlpha = 1 - p; ctx.fillStyle = S.flash.color; ctx.fillRect(-8, -8, W + 16, H + 16); ctx.globalAlpha = 1; }
    }
  }

  window.DQ_SCENE = {
    load, init, setBg, setWalking, heroBase, setParty, setAura, setRush, setHeroVisible,
    heroAttack, heroHurt, allyAttack, spawnEnemy, enemyHit, enemyAttack, enemyDie, enemyFlee, clearEnemy, hasEnemy, enemyId,
    setProp, propFrame, clearProp, propIs, propLeave, propShake, effect, shake, flash, rate, pos, img, TIER_COL,
  };
})();
