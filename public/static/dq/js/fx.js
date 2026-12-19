/* ドパドパクエスト: 画面全体にかぶせる粒の演出(金貨・火花・紙ふぶき) */
(function () {
  let cv, ctx, host, W = 0, H = 0, dpr = 1, running = false, last = 0;
  const P = [];
  const GOLD = ['#ffd34d', '#ffb21c', '#fff3a8'];
  const ICE = ['#ffffff', '#bfe8ff', '#7fd4ff']; // 氷のかけら(kind が 'shard')
  // リールの絵柄(reel_icons.png)。kind が 'icon' の粒は、color の代わりに絵柄の番号を受け取る
  const ICON = new Image();
  ICON.src = '/static/dq/img/reel_icons.png';

  function resize() {
    if (!cv) return;
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = host.clientWidth; H = host.clientHeight;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  }
  function init(canvas, hostEl) {
    cv = canvas; host = hostEl; ctx = cv.getContext('2d');
    resize();
    window.addEventListener('resize', resize);
  }
  // 要素の中心(演出の起点)
  function at(el) {
    const a = el.getBoundingClientRect(), b = host.getBoundingClientRect();
    return { x: a.left - b.left + a.width / 2, y: a.top - b.top + a.height / 2 };
  }
  function add(p) {
    if (P.length > 460) return;
    P.push(p);
    if (!running) { running = true; last = performance.now(); requestAnimationFrame(loop); }
  }
  const rnd = (a, b) => a + Math.random() * (b - a);

  function burst(x, y, kind, n, color) {
    for (let i = 0; i < n; i++) {
      const heavy = kind === 'coin' || kind === 'icon' || kind === 'shard';
      const a = rnd(0, Math.PI * 2), v = heavy ? rnd(160, 460) : rnd(90, 340);
      add({
        kind, x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - (heavy ? 220 : 60),
        g: heavy ? 980 : kind === 'spark' ? 260 : 520,
        life: 0, max: heavy ? rnd(0.8, 1.3) : rnd(0.35, 0.8),
        size: kind === 'icon' ? rnd(18, 28) : kind === 'coin' ? rnd(7, 11) : kind === 'shard' ? rnd(7, 17) : rnd(3, 6), sym: kind === 'icon' ? color || 0 : 0,
        color: kind === 'coin' ? GOLD[i % 3] : kind === 'shard' ? ICE[i % 3] : kind === 'confetti' ? 'hsl(' + Math.floor(rnd(0, 360)) + ',95%,62%)' : color || '#fff',
        rot: rnd(0, 6.28), vr: rnd(-9, 9),
      });
    }
  }
  function rain(kind, n, color) {
    for (let i = 0; i < n; i++) {
      add({
        kind, x: rnd(0, W), y: rnd(-H * 0.9, -10), vx: rnd(-30, 30), vy: rnd(140, 300), g: kind === 'coin' ? 300 : 40,
        life: 0, max: rnd(2.2, 3.4), size: kind === 'icon' ? rnd(18, 30) : kind === 'coin' ? rnd(7, 10) : rnd(5, 9), sym: kind === 'icon' ? color || 0 : 0,
        color: kind === 'coin' ? GOLD[i % 3] : kind === 'petal' ? (i % 2 ? '#ffb7d0' : '#fff0f5') : kind === 'confetti' ? 'hsl(' + Math.floor(rnd(0, 360)) + ',95%,62%)' : color || '#fff',
        rot: rnd(0, 6.28), vr: rnd(-5, 5),
      });
    }
  }

  function loop(t) {
    const dt = Math.min(0.05, (t - last) / 1000) * ((window.DQ_UI && window.DQ_UI.speed) || 1); // 倍速のときは、粒も速く動く
    last = t;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    for (let i = P.length - 1; i >= 0; i--) {
      const p = P[i];
      p.life += dt;
      if (p.life >= p.max || p.y > H + 30) { P.splice(i, 1); continue; }
      p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
      const k = 1 - p.life / p.max;
      ctx.globalAlpha = Math.min(1, k * 2.2);
      ctx.fillStyle = p.color;
      if (p.kind === 'coin') {
        const w = Math.abs(Math.cos(p.rot)) * p.size + 1.5;
        ctx.beginPath(); ctx.ellipse(p.x, p.y, w, p.size, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,.75)';
        ctx.beginPath(); ctx.ellipse(p.x - w * 0.25, p.y - p.size * 0.3, w * 0.3, p.size * 0.3, 0, 0, Math.PI * 2); ctx.fill();
      } else if (p.kind === 'icon') {
        if (ICON.complete && ICON.naturalWidth) {
          ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(Math.sin(p.rot) * 0.5);
          ctx.imageSmoothingEnabled = false;
          ctx.drawImage(ICON, p.sym * 64, 0, 64, 64, -p.size / 2, -p.size / 2, p.size, p.size);
          ctx.restore();
        }
      } else if (p.kind === 'spark') {
        const s = p.size * (0.4 + k);
        ctx.fillRect(p.x - s / 2, p.y - s / 2, s, s);
      } else {
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
        if (p.kind === 'petal') { ctx.beginPath(); ctx.ellipse(0, 0, p.size, p.size * 0.55, 0, 0, Math.PI * 2); ctx.fill(); }
        else if (p.kind === 'shard') { ctx.beginPath(); ctx.moveTo(0, -p.size); ctx.lineTo(p.size * 0.55, p.size * 0.5); ctx.lineTo(-p.size * 0.45, p.size * 0.7); ctx.closePath(); ctx.fill(); }
        else ctx.fillRect(-p.size / 2, -p.size * 0.3 * Math.abs(Math.cos(p.rot * 2)) - 1, p.size, p.size * 0.6 * Math.abs(Math.cos(p.rot * 2)) + 2);
        ctx.restore();
      }
    }
    ctx.globalAlpha = 1;
    if (P.length) requestAnimationFrame(loop);
    else { running = false; ctx.clearRect(0, 0, W, H); }
  }
  function clear() { P.length = 0; }

  window.DQ_FX = { init, at, burst, rain, clear, size: () => ({ w: W, h: H }) };
})();
