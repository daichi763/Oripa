/* ドパドパクエスト for オリパ: 結果カードの描画(880×1168 のキャンバス)。
 * 元のゲームのカード(結末の絵・素性・勇者・能力・仲間と装備)に、景品の名前と画像、獲得ポイントを組み合わせる */
(function () {
  const D = window.DQ_DATA, S = window.DQ_SCENE;
  const W = 880, H = 1168;
  const fmt = (v) => Number(v).toLocaleString('en-US');
  // カードの絵に版を付けて読む(絵を差し替えたとき、前の絵がブラウザに残らないように)
  const VQ = ((document.currentScript && document.currentScript.src.match(/\?v=\w+/)) || [''])[0];
  const SERIF = '"Shippori Mincho","Noto Serif JP",serif', SANS = '"Noto Sans JP",system-ui,sans-serif';
  const GAME = 'ドパドパクエスト', SUB = 'for オリパ', LOGO = '"Reggae One","Noto Sans JP",sans-serif'; // 題字。タイトル画面と同じ書体に、黒い縁取り
  const TIER = ['#aab2c5', '#5fe08a', '#6fb0ff', '#ff6b5e', '#ffd34d', '#ffffff'];
  const FRAME = {
    gray: ['#6d7588', '#c9cfdd', '#6d7588'], green: ['#1f8a45', '#8af0a8', '#1f8a45'], blue: ['#1f5fc4', '#8cc4ff', '#1f5fc4'],
    red: ['#a5140d', '#ff9a8a', '#a5140d'], gold: ['#a86a00', '#fff3a8', '#ffb21c', '#fff3a8', '#a86a00'],
    rainbow: ['#ff5a5a', '#ffb23e', '#ffe94d', '#5fe08a', '#5ab8ff', '#b07bff', '#ff6fd8'],
  };
  const cache = {};
  function loadImg(src) {
    if (!cache[src]) cache[src] = new Promise((res) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = src; });
    return cache[src];
  }
  function grad(ctx, x0, y0, x1, y1, cols) {
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    cols.forEach((c, i) => g.addColorStop(i / (cols.length - 1), c));
    return g;
  }
  // 幅に収まるまで文字を小さくする
  function fit(ctx, text, maxW, size, weight, family) {
    for (let s = size; s > 12; s -= 2) {
      ctx.font = weight + ' ' + s + 'px ' + family;
      if (ctx.measureText(text).width <= maxW) return s;
    }
    return 12;
  }
  function sprite(ctx, sheet, fr, row, x, y, size, flip) {
    const im = S.img(sheet);
    if (!im) return;
    ctx.imageSmoothingEnabled = false;
    if (flip) { ctx.save(); ctx.translate(x + size, y); ctx.scale(-1, 1); ctx.drawImage(im, fr * 64, row * 64, 64, 64, 0, 0, size, size); ctx.restore(); }
    else ctx.drawImage(im, fr * 64, row * 64, 64, 64, x, y, size, size);
    ctx.imageSmoothingEnabled = true;
  }

  // 枠の色: 獲得ポイント(絶対値)で決める
  const frameOf = (pts) => (pts >= 10000 ? 'rainbow' : pts >= 2500 ? 'gold' : pts >= 1100 ? 'red' : pts >= 520 ? 'blue' : pts >= 180 ? 'green' : 'gray');

  async function draw(cv, r, meta) {
    const ctx = cv.getContext('2d');
    const end = D.ENDINGS[r.ending];
    const d = meta.draw || {}, prize = d.prize || {};
    const pts = d.points != null ? d.points : r.total;
    const frame = frameOf(pts);
    const title = prize.name || '景品';
    const og = D.originOf(r.origin);
    const allText = GAME + SUB + title + r.name + r.job + end.label + (og ? og.name : '') + '獲得ポイントpt総合No.装備素性景品' + fmt(pts) + D.STATS.map((s) => s.name).join('');
    const fontWait = document.fonts && document.fonts.load ? Promise.all([
      document.fonts.load('800 60px "Shippori Mincho"', title), document.fonts.load('40px "Reggae One"', GAME + SUB),
      document.fonts.load('900 40px "Noto Sans JP"', allText), document.fonts.load('700 40px "Noto Sans JP"', allText), document.fonts.load('500 40px "Noto Sans JP"', allText),
    ]).catch(() => {}) : Promise.resolve();
    const [img, pimg] = await Promise.all([loadImg('/static/dq/img/' + end.card + '.jpg' + VQ), prize.image ? loadImg(prize.image) : null, Promise.race([fontWait, new Promise((res) => setTimeout(res, 2500))])]);

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left'; ctx.lineJoin = 'round';
    if (img) ctx.drawImage(img, 0, 0, W, H); else { ctx.fillStyle = '#10163a'; ctx.fillRect(0, 0, W, H); }
    let g = ctx.createLinearGradient(0, 0, 0, 150);
    g.addColorStop(0, 'rgba(6,8,24,.82)'); g.addColorStop(1, 'rgba(6,8,24,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, 150);
    g = ctx.createLinearGradient(0, 360, 0, H);
    g.addColorStop(0, 'rgba(6,8,24,0)'); g.addColorStop(0.22, 'rgba(6,8,24,.74)'); g.addColorStop(0.42, 'rgba(6,8,24,.93)'); g.addColorStop(1, 'rgba(6,8,24,.97)');
    ctx.fillStyle = g; ctx.fillRect(0, 360, W, H - 360);

    // 上段
    ctx.font = '400 38px ' + LOGO;
    ctx.lineWidth = 9; ctx.strokeStyle = '#000'; ctx.strokeText(GAME, 46, 80);
    ctx.fillStyle = grad(ctx, 0, 44, 0, 84, ['#fff6c8', '#ffc93c', '#e07a12']);
    ctx.fillText(GAME, 46, 80);
    const gw = ctx.measureText(GAME).width;
    ctx.font = '400 24px ' + LOGO; ctx.lineWidth = 7; ctx.strokeText(SUB, 58 + gw, 78); ctx.fillStyle = '#fff'; ctx.fillText(SUB, 58 + gw, 78);
    ctx.font = '700 26px ' + SANS; ctx.fillStyle = '#fff'; ctx.textAlign = 'right';
    ctx.fillText(d.id != null ? 'No.' + d.id : '', W - 44, 76);
    ctx.textAlign = 'left';

    // 景品の画像(右上の額)。読み込めないときは出さない
    if (pimg) {
      const bw = 300, bh = 300, bx = W - 44 - bw, by = 112;
      ctx.save();
      ctx.fillStyle = 'rgba(6,8,24,.82)'; ctx.beginPath(); ctx.roundRect(bx - 8, by - 8, bw + 16, bh + 16, 18); ctx.fill();
      ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, 12); ctx.clip();
      const k = Math.min(bw / pimg.naturalWidth, bh / pimg.naturalHeight), iw = pimg.naturalWidth * k, ih = pimg.naturalHeight * k;
      ctx.fillStyle = '#0b1030'; ctx.fillRect(bx, by, bw, bh);
      ctx.drawImage(pimg, bx + (bw - iw) / 2, by + (bh - ih) / 2, iw, ih);
      ctx.restore();
      ctx.lineWidth = 5; ctx.strokeStyle = grad(ctx, bx, by, bx + bw, by + bh, FRAME[frame]);
      ctx.beginPath(); ctx.roundRect(bx - 6, by - 6, bw + 12, bh + 12, 16); ctx.stroke();
    }

    // 結末のラベル
    ctx.font = '700 24px ' + SANS;
    const lw = ctx.measureText(end.label).width + 36;
    ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.strokeStyle = FRAME[frame][1]; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.roundRect(44, 452, lw, 42, 21); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.fillText(end.label, 62, 482);

    // 素性(右寄せ。枠と名前は素性の色)
    if (og) {
      const ogText = D.RARITY[og.tier].name + ' ' + og.name;
      const kw = ctx.measureText('素性').width, nw2 = ctx.measureText(ogText).width;
      const ow = kw + nw2 + 46, ox = W - 44 - ow;
      const col = og.tier === 5 ? grad(ctx, ox, 0, ox + ow, 0, FRAME.rainbow) : TIER[og.tier];
      ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.strokeStyle = col; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.roundRect(ox, 452, ow, 42, 21); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#9aa3c7'; ctx.fillText('素性', ox + 18, 482);
      ctx.fillStyle = col; ctx.fillText(ogText, ox + 18 + kw + 10, 482);
    }

    // 景品の名前、勇者の名前
    ctx.font = '700 22px ' + SANS; ctx.fillStyle = '#ffc93c'; ctx.fillText('景品', 46, 524);
    const ts = fit(ctx, title, W - 88, 76, '800', SERIF);
    ctx.lineWidth = 10; ctx.strokeStyle = '#140a00'; ctx.strokeText(title, 44, 580);
    ctx.fillStyle = grad(ctx, 0, 580 - ts, 0, 584, ['#ffffff', '#fff3c0', '#ffc93c']);
    ctx.fillText(title, 44, 580);
    ctx.font = '700 36px ' + SANS; ctx.fillStyle = '#fff';
    ctx.fillText(r.name, 46, 636);
    const nw = ctx.measureText(r.name).width;
    ctx.font = '500 27px ' + SANS; ctx.fillStyle = '#cfd6f5';
    ctx.fillText(r.job, 46 + nw + 18, 634);
    ctx.fillStyle = 'rgba(255,255,255,.22)'; ctx.fillRect(44, 660, W - 88, 2);

    // 獲得ポイント(= 勇者の総合)
    ctx.font = '700 23px ' + SANS; ctx.fillStyle = '#9aa3c7';
    ctx.fillText('獲得ポイント(勇者の総合)', 46, 700);
    const ps = fmt(pts);
    const pf = fit(ctx, ps, W - 88 - 90, 96, '900', SANS);
    ctx.fillStyle = frame === 'rainbow' ? grad(ctx, 40, 0, 40 + ctx.measureText(ps).width, 0, FRAME.rainbow) : '#fff3c0';
    ctx.lineWidth = 8; ctx.strokeStyle = '#140a00'; ctx.strokeText(ps, 42, 786); ctx.fillText(ps, 42, 786);
    const pw = ctx.measureText(ps).width;
    ctx.font = '900 40px ' + SANS; ctx.fillStyle = '#fff'; ctx.fillText('pt', 54 + pw, 784);
    void pf;

    // レーダー
    const cx = 196, cy = 896, R = 78, n = D.STATS.length;
    const vals = D.STATS.map((s) => r.stats[s.k]);
    const top = Math.max(160, Math.max.apply(null, vals));
    const pt = (i, k) => { const a = -Math.PI / 2 + (i / n) * Math.PI * 2; return [cx + Math.cos(a) * R * k, cy + Math.sin(a) * R * k]; };
    ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(255,255,255,.28)';
    [0.33, 0.66, 1].forEach((k) => { ctx.beginPath(); for (let i = 0; i < n; i++) { const p = pt(i, k); if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); } ctx.closePath(); ctx.stroke(); });
    for (let i = 0; i < n; i++) { const p = pt(i, 1); ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(p[0], p[1]); ctx.stroke(); }
    ctx.beginPath();
    vals.forEach((v, i) => { const p = pt(i, Math.max(0.06, v / top)); if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); });
    ctx.closePath();
    ctx.fillStyle = 'rgba(255,201,60,.42)'; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = '#ffc93c'; ctx.stroke();
    ctx.font = '700 19px ' + SANS; ctx.fillStyle = '#dfe5ff'; ctx.textAlign = 'center';
    D.STATS.forEach((s, i) => { const p = pt(i, 1.24); ctx.fillText(s.short, p[0], p[1] + 7); });

    // 能力の一覧(4行×2列)
    D.STATS.forEach((s, i) => {
      const x = 392 + Math.floor(i / 4) * 228, y = 826 + (i % 4) * 48;
      ctx.textAlign = 'left'; ctx.font = '500 24px ' + SANS; ctx.fillStyle = '#aeb7dd'; ctx.fillText(s.name, x, y);
      ctx.textAlign = 'right'; fit(ctx, fmt(r.stats[s.k]), 120, 34, '900', SANS); ctx.fillStyle = '#fff'; ctx.fillText(fmt(r.stats[s.k]), x + 204, y + 2);
    });
    ctx.textAlign = 'left';

    // 一行(仲間、伴侶)、武器、アイテム
    let x = 30;
    const py = 1006, sz = 92;
    r.allies.slice().reverse().forEach((k) => { sprite(ctx, 'ally_' + k, 1, 0, x, py, sz); x += 62; });
    sprite(ctx, 'hero', r.maou && r.maou.win ? 10 : 4, 0, x, py, sz); x += 66;
    if (r.spouse) { sprite(ctx, 'heroine_' + r.spouse, 3, 0, x, py, sz, true); x += 70; }
    x += 30;
    if (r.weapon) {
      sprite(ctx, 'weapons', r.weapon.idx, r.weapon.row != null ? r.weapon.row : r.weapon.tier, x, py + 8, 80);
      ctx.font = '500 20px ' + SANS; ctx.fillStyle = '#9aa3c7'; ctx.fillText('装備', x + 92, py + 30);
      const maxW = W - 44 - (x + 92);
      fit(ctx, r.weapon.name, maxW, 30, '700', SANS);
      ctx.fillStyle = r.weapon.tier === 5 ? grad(ctx, x + 92, 0, x + 92 + Math.min(maxW, 260), 0, FRAME.rainbow) : TIER[r.weapon.tier];
      ctx.fillText(r.weapon.name, x + 92, py + 66);
    }
    const ix0 = x + 92;
    r.items.slice(0, 8).forEach((k, i) => {
      const it = D.itemOf(k);
      sprite(ctx, 'items', D.ITEMS.indexOf(it), 0, ix0 + i * 38, py + 70, 36);
    });

    // 下段: 倍率の記録と日時
    ctx.font = '700 22px ' + SANS; ctx.fillStyle = '#9aa3c7';
    const muls = (meta.muls || []).map((m) => '×' + m).join(' ');
    ctx.fillText(muls ? '倍率 ' + muls : '', 46, 1136);
    const now = new Date(), z = (n) => String(n).padStart(2, '0');
    ctx.textAlign = 'right'; ctx.fillStyle = '#cfd6f5';
    ctx.fillText(now.getFullYear() + '/' + z(now.getMonth() + 1) + '/' + z(now.getDate()) + ' ' + z(now.getHours()) + ':' + z(now.getMinutes()) + (d.demo ? '  デモ(記録されません)' : d.test ? '  テスト表示(記録されません)' : ''), W - 44, 1136);
    ctx.textAlign = 'left';

    // 枠
    ctx.lineWidth = 16; ctx.strokeStyle = grad(ctx, 0, 0, W, H, FRAME[frame]); ctx.strokeRect(8, 8, W - 16, H - 16);
    ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.strokeRect(19, 19, W - 38, H - 38);
    return frame;
  }

  window.DQ_CARD = { draw };
})();
