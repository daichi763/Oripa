/* ドパドパクエスト: 画面部品(表示の更新だけを受け持つ) */
(function () {
  const D = window.DQ_DATA, S = window.DQ_SCENE, AT = window.DQ_ATLAS, ET = window.DQ_ENGINE.T;
  const $ = (id) => document.getElementById(id);
  const phone = $('phone');
  const U = { instant: false };

  // ---- スプライトの切り出し ----
  const DIM = { reel_icons: [8, 1], motif: [6, 1], origins: [5, 6], weapons: [10, 6], items: [12, 1], chest: [12, 1], hero: [12, 1], monsters: [AT.cols, Math.ceil(AT.keys.length / AT.cols)] };
  function dim(sheet) {
    if (DIM[sheet]) return DIM[sheet];
    if (sheet.indexOf('ally_') === 0) return [6, 1];
    if (sheet.indexOf('heroine_') === 0) return [4, 1];
    return [2, 1];
  }
  function ico(sheet, col, row, size) {
    const d = dim(sheet);
    return '<i class="ico" style="width:' + size + 'px;height:' + size + 'px;background-image:url(/static/dq/img/' + sheet + '.png);background-size:' +
      d[0] * size + 'px ' + d[1] * size + 'px;background-position:-' + col * size + 'px -' + row * size + 'px"></i>';
  }
  U.ico = ico;
  // 装備欄用: 大きさは変えずに、絵の左右にある透明な余白のぶんだけ詰めて並べられるアイコン
  // data-l は左の余白、data-w は絵が実際にある幅(どちらも表示の大きさでのpx)
  const TRIM = window.DQ_TRIM || {};
  function icoTight(sheet, col, row, size) {
    const t = TRIM[sheet];
    const b = (!t ? null : sheet === 'weapons' ? t[row] && t[row][col] : sheet === 'items' || sheet === 'motif' ? t[col] : t) || [0, 0];
    const l = Math.floor(b[0] * size / 64), r = Math.floor(b[1] * size / 64);
    return ico(sheet, col, row, size).replace('style="', 'data-l="' + l + '" data-w="' + (size - l - r) + '" style="margin:0 -' + r + 'px 0 -' + l + 'px;');
  }
  U.icoWeapon = (tier, idx, size) => ico('weapons', idx, tier, size);
  U.icoSym = (sym, size) => ico('reel_icons', sym, 0, size); // リールの絵柄(0〜5 = C〜UR、6 = リプレイ、7 = スター)
  // 名前で決まる特別な冒険の武器・アイテム・素性は、絵が motif.png にある
  U.icoItem = (k, size) => { const it = D.itemOf(k); return it.x ? ico('motif', it.col, 0, size) : ico('items', D.ITEMS.indexOf(it), 0, size); };
  U.icoMonster = (key, size) => { const i = AT.keys.indexOf(key); return ico('monsters', i % AT.cols, Math.floor(i / AT.cols), size); };
  // 素性のアイコン。origins.png がまだ無いときは、色の付いた一文字の札で代用する
  U.icoOrigin = (o, size) => (o.x ? ico('motif', o.icon, 0, size) : AT.origins ? ico('origins', o.col, o.tier, size)
    : '<i class="ico og-mark t' + o.tier + '" style="width:' + size + 'px;height:' + size + 'px;font-size:' + Math.round(size * 0.56) + 'px">' + o.mark + '</i>');

  // 素性の説明文(素性スロット、図鑑、遊び方で共通)
  const SNAME = {};
  D.STATS.forEach((s) => { SNAME[s.k] = s.name; });
  const pc = (x) => Math.round(x * 100) + '%';
  U.originDesc = (o) => {
    const gear = [];
    if (o.w) { const w = D.WEAPONS[o.w[0]][o.w[1]]; gear.push(w.name + '(' + SNAME[w.stat] + '+' + D.WEAPON_BONUS[o.w[0]] + ')'); }
    o.items.forEach((k) => {
      const it = D.itemOf(k), add = Object.keys(it.add).map((a) => SNAME[a] + '+' + it.add[a]).join('・');
      gear.push(it.name + '(' + (add || '一度だけ復活') + ')');
    });
    const perk = [];
    if (o.perk.ally) perk.push('仲間の加入率 +' + pc(o.perk.ally));
    if (o.perk.bond) perk.push('ヒロインと心が通じる確率 +' + pc(o.perk.bond));
    if (o.perk.dragon) perk.push('龍族の槍騎士の出現率 ' + pc(ET.dragonP) + '→' + pc(o.perk.dragon));
    const ud = ET.underdog[o.tier];
    if (ud > 1) perk.push('逆境ボーナス(覚醒RUSHと' + D.MONSTERS.kirameki + 'が' + (ud >= 1.5 ? '' : '少し') + '出やすく、ボスを倒したときの成長が大きい)');
    return {
      good: o.all ? '全能力' : o.good.map((k) => SNAME[k]).join('・') || 'なし',
      bad: o.bad.map((k) => SNAME[k]).join('・') || 'なし',
      gear: gear.join('、') || 'なし', perk: perk.join('、'),
      stats: D.STATS.map((s, i) => s.short + o.s[i]).join(' '),
    };
  };

  // ---- 倍速 ----
  // CSS のアニメーションとトランジションは、始まったときに再生の速さを合わせる(長さを書き換えずに、まとめて速くする)
  U.speed = 1;
  const rateOf = (ev) => { const t = ev.target; if (t && t.getAnimations) t.getAnimations({ subtree: true }).forEach((a) => { if (a.playbackRate !== U.speed) a.playbackRate = U.speed; }); };
  document.addEventListener('animationstart', rateOf, true);
  document.addEventListener('transitionrun', rateOf, true);
  U.setSpeed = (x) => {
    U.speed = x;
    if (document.getAnimations) document.getAnimations().forEach((a) => { a.playbackRate = x; });
    phone.dataset.speed = x;
  };

  function replay(el, cls) { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }
  U.replay = replay;

  // 数字の表示(3桁ごとにカンマ)
  const fmt = (v) => (typeof v === 'number' ? v.toLocaleString('en-US') : v);
  U.fmt = fmt;
  function countUp(el, from, to, ms) {
    if (el._raf) cancelAnimationFrame(el._raf);
    ms = ms / U.speed;
    if (U.instant || from === to || ms <= 0) { el.textContent = fmt(to); return; }
    const t0 = performance.now();
    const step = (t) => {
      const p = Math.min(1, (t - t0) / ms);
      el.textContent = fmt(Math.round(from + (to - from) * (1 - Math.pow(1 - p, 2))));
      if (p < 1) el._raf = requestAnimationFrame(step);
    };
    el._raf = requestAnimationFrame(step);
  }
  U.countUp = countUp;

  // ---- 画面の切り替え ----
  // スロットの画面で「一度きりの動き」を付けるクラス。動きが済んだあとも付いたままなので、
  // 画面を隠して(display:none)から表に出すと、ブラウザがその動きを最初からもう一度再生してしまう
  // (分かれ道から戻ったときに、前の回の「全能力 +○」やリールの数字の動きがもう一度出る)。表に出す前に外す
  const ONCE = [['#combo', 'on'], ['#msgText', 'in'], ['#reels .reel-val', 'up'], ['#reels .reel', 'is-hit'], ['#reels .reel', 'is-crack']];
  U.pane = (name) => {
    if (name === 'slot' && !$('paneSlot').classList.contains('is-on')) {
      ONCE.forEach((x) => document.querySelectorAll(x[0]).forEach((el) => el.classList.remove(x[1])));
    }
    ['Title', 'Origin', 'Slot', 'Fork'].forEach((n) => $('pane' + n).classList.toggle('is-on', n.toLowerCase() === name));
    phone.dataset.mode = name;
    fitEquip(); // 隠れている間は幅を測れないので、表に出たときに測り直す
    fitReels();
  };

  // ---- メッセージ、章の名前、帯 ----
  // メッセージ欄は2行ぶんの高さで固定(文の長さでスロットの枠が伸び縮みしないように)。3行になる文だけ字を小さくして収める
  U.msg = (text) => {
    const p = $('msgText');
    p.classList.remove('sm'); p.textContent = text;
    if (p.offsetHeight > $('msg').clientHeight - 9) p.classList.add('sm');
    if (!U.instant) replay(p, 'in');
  };
  U.chap = (text) => { $('chap').textContent = text; };
  U.banner = (small, big) => {
    const b = $('banner');
    b.querySelector('small').textContent = small; b.querySelector('b').textContent = big;
    if (!U.instant) replay(b, 'on');
  };

  // ---- 主ボタン ----
  const btn = $('mainBtn'), label = $('mainLabel');
  U.btn = (text, o) => {
    o = o || {};
    label.textContent = text;
    btn.dataset.len = text.length;
    btn.classList.toggle('is-wait', !!o.wait);
    btn.classList.toggle('is-off', !!o.off);
  };
  U.omen = (tier) => {
    btn.classList.remove('omen3', 'omen4', 'omen5');
    if (tier >= 3) btn.classList.add('omen' + tier);
  };
  U.press = () => { btn.classList.add('down'); setTimeout(() => btn.classList.remove('down'), 90); };
  // 「Push!!」: ボタンを虹色にして大きく光らせ、画面の真ん中に人物の絵と「Push!!」の帯を出す。who は 'hero' か仲間の種類
  U.push = (on, who) => {
    phone.classList.toggle('is-push', !!on);
    const c = $('pushCut');
    if (!on) { c.classList.remove('on'); return; }
    // ドット絵がにじまないよう、もとの絵(64px)の整数倍で出す。背の低い画面は2倍、それ以外は3倍
    const size = phone.clientHeight >= 700 ? 192 : 128;
    c.style.setProperty('--h', size + 16 + 'px');
    // 勇者は剣を振りかぶった絵、仲間は構えた絵
    $('pushChr').innerHTML = who === 'hero' ? ico('hero', 6, 0, size) : ico('ally_' + who, 4, 0, size);
    replay(c, 'on');
  };

  // 復活の演出。state: 'dark'(真っ暗にする)/ 'on'(暗い中から、倒れた勇者のシルエットがゆっくり浮かぶ)/
  // 'can'(タップを待つ)/ 'go'(立ち上がる)/ false(消す)/ null(文字や鼓動の速さだけ変える)
  U.rise = (state, msg, beat) => {
    const c = $('riseCut');
    if (state === false) { c.className = 'rise'; phone.classList.remove('is-rise'); return; }
    if (state === 'dark' || (state === 'on' && !c.classList.contains('on'))) {
      const size = Math.max(128, Math.min(384, Math.floor(c.parentNode.clientHeight * 0.42 / 64) * 64));
      $('riseHero').innerHTML = ico('hero', 11, 0, size);
      $('riseMsg').textContent = '';
      c.className = 'rise'; void c.offsetWidth; c.className = 'rise on dark';
      phone.classList.add('is-rise');
    }
    if (state === 'on') c.classList.remove('dark');
    if (state === 'can') c.classList.add('can');
    if (state === 'go') { c.classList.remove('can'); replay(c, 'go'); }
    if (msg != null) $('riseMsg').textContent = msg;
    if (beat) c.style.setProperty('--beat', beat + 'ms');
  };

  // ---- リール ----
  let reels = [];
  // リールの窓の大きさに合わせて、絵柄の大きさ(--ico)を決める。窓の中は「絵柄 + 下に小さく伸びの数字」。
  // 窓の背が低くて縦に並べられない画面だけ、絵柄の右に数字を置く(is-flat)
  function fitReels() {
    const box = $('reels'), w = box.querySelector('.reel-win');
    if (!w || !w.clientHeight) return;
    const even = (v) => Math.max(12, v >= 32 ? Math.floor(v / 8) * 8 : Math.floor(v / 2) * 2); // ドットがつぶれにくい寸法に丸める
    const gh = Math.ceil(parseFloat(getComputedStyle(w.querySelector('.reel-gain')).fontSize)) + 1;
    // 絵柄の下のふちは透明なので、そのぶん(9%)だけ数字を絵柄に寄せられる
    let v = even(Math.min(w.clientWidth - 6, (w.clientHeight - gh - 3) / 0.91, 128)); // モニターでは大きく(最大128px)
    const flat = v < 18;
    if (flat) v = even(Math.min(w.clientHeight - 2, w.clientWidth - 30, 64));
    box.classList.toggle('is-flat', flat);
    box.style.setProperty('--ico', v + 'px');
  }
  U.fitReels = fitReels;
  window.addEventListener('resize', fitReels);
  // origin を渡すと、得意な能力の名前の右に▲、苦手な能力に▼を付ける(素性スロットと同じ印)
  U.buildReels = (stats, origin) => {
    const box = $('reels');
    box.innerHTML = '';
    reels = D.STATS.map((s, i) => {
      const el = document.createElement('div');
      el.className = 'reel';
      el.innerHTML = '<span class="reel-name"></span><b class="reel-val"></b><div class="reel-win"><i class="reel-strip"></i><i class="reel-ico"></i><span class="reel-gain"></span></div>';
      const nm = el.querySelector('.reel-name');
      nm.textContent = s.name;
      if (origin) nm.classList.add(origin.all || origin.good.indexOf(s.k) >= 0 ? 'good' : origin.bad.indexOf(s.k) >= 0 ? 'bad' : 'even');
      const r = { el, val: el.querySelector('.reel-val'), gain: el.querySelector('.reel-gain'), ico: el.querySelector('.reel-ico'), cur: stats[s.k] };
      el.querySelector('.reel-strip').style.animationDelay = -(i * 0.137) + 's'; // リールごとに、流れる絵柄の位置をずらす
      r.val.textContent = r.cur;
      box.appendChild(el);
      return r;
    });
    U.reelsMark(null);
    fitReels();
  };
  U.reelsStart = () => {
    U.reelsMark(null);
    reels.forEach((r) => {
      r.el.classList.remove('is-hit', 'is-crack', 'is-slow', 'is-mul');
      r.el.removeAttribute('data-tier'); r.el.removeAttribute('data-sym');
      r.gain.textContent = '';
      if (!U.instant) r.el.classList.add('is-spin');
    });
  };
  // sym: 絵柄。省くとレア度と同じ絵柄
  // mul: 倍率のスター(オリパ)。伸びの数字の代わりに「×倍率」を出す
  U.reelStop = (i, tier, gain, sym, mul) => {
    const r = reels[i], v = sym == null ? tier : sym;
    r.el.classList.remove('is-spin', 'is-slow', 'is-crack', 'is-reach');
    r.el.classList.toggle('is-mul', !!mul);
    r.el.dataset.tier = tier;
    if (v >= 6) r.el.dataset.sym = v; else r.el.removeAttribute('data-sym');
    r.ico.style.setProperty('--s', v);
    r.gain.textContent = mul ? '×' + mul : '+' + gain;
    if (!U.instant) replay(r.el, 'is-hit');
  };
  // そろったマスを光らせ、ほかを暗くする。frame が true なら、そろった範囲を枠で囲む。cells が null なら消す
  U.reelsMark = (cells, kind, frame) => {
    const f = $('patFrame');
    reels.forEach((r, i) => {
      const on = !!cells && cells.indexOf(i) >= 0;
      r.el.classList.toggle('is-win', on); r.el.classList.toggle('is-dim', !!cells && !on); r.el.classList.remove('is-reach');
    });
    f.classList.remove('on');
    if (!cells || !frame || U.instant) return;
    const c = $('cab').getBoundingClientRect();
    let l = 1e9, t = 1e9, rr = -1e9, bb = -1e9;
    cells.forEach((i) => { const q = reels[i].el.getBoundingClientRect(); l = Math.min(l, q.left); t = Math.min(t, q.top); rr = Math.max(rr, q.right); bb = Math.max(bb, q.bottom); });
    const cab = $('cab'); // 位置は枠の内側から測る(覚醒RUSH中は枠が太くなる)
    f.style.left = l - c.left - cab.clientLeft - 3 + 'px'; f.style.top = t - c.top - cab.clientTop - 3 + 'px'; f.style.width = rr - l + 6 + 'px'; f.style.height = bb - t + 6 + 'px';
    f.dataset.kind = kind;
    replay(f, 'on');
  };
  // リーチ: そろいかけのマス(done)を光らせ、最後の1つ(last)の枠を点滅させる
  U.reelsReach = (done, last) => {
    reels.forEach((r, i) => { r.el.classList.toggle('is-win', done.indexOf(i) >= 0); r.el.classList.toggle('is-reach', i === last); });
  };
  U.reelSlow = (i) => reels[i].el.classList.add('is-slow');
  U.reelCrack = (i) => replay(reels[i].el, 'is-crack');
  U.reelVal = (i, to) => {
    const r = reels[i], from = r.cur;
    r.cur = to;
    if (from === to) return;
    const len = String(to).length; // 桁が多いときは字を小さくする(倍率で何万にもなる)
    r.val.dataset.len = len > 6 ? 'xl' : len > 4 ? 'l' : '';
    countUp(r.val, from, to, 240);
    if (!U.instant) replay(r.val, 'up');
  };
  U.reelEl = (i) => reels[i].el;
  U.reelIco = (i) => reels[i].ico; // 絵柄のマス(回っている間も、場所と大きさは取れる)
  U.syncStats = (stats) => D.STATS.forEach((s, i) => U.reelVal(i, stats[s.k]));
  // 役の表示: 絵柄を並べて、下に文を出す。level が上がるほど大きく、長く出る。
  // sym が数字なら同じ絵柄を n 個、配列ならその並びのとおり(フルハウスやストレートは、絵柄が何種類か混じる)
  U.combo = (sym, n, text, level) => {
    const c = $('combo'), big = level >= 2;
    const list = Array.isArray(sym) ? sym : new Array(n).fill(sym), size = list.length > 6 ? 22 : big ? 30 : 24;
    $('comboIco').innerHTML = list.map((s) => U.icoSym(s, size)).join('');
    $('comboText').textContent = text;
    c.dataset.kind = list.every((s) => s === list[0]) ? list[0] : 'mix'; c.dataset.level = level || 0;
    delete c.dataset.rows;
    const ms = [1000, 1200, 1500, 1900, 2300][level || 0];
    c.style.setProperty('--ms', ms + 'ms');
    if (!U.instant) replay(c, 'on');
    return ms; // 表示が消えるまでの時間
  };
  // 役がいくつか重なったときの表示: 1行に1つずつ(絵柄の並びと伸び)、step ミリ秒おきに上から出て、最後に合計(text)が出る
  U.comboList = (rows, text, level, step) => {
    const c = $('combo');
    $('comboIco').innerHTML = rows.map((r, i) => '<span class="combo-row" style="--d:' + i * step + 'ms"><i>' + r.syms.map((s) => U.icoSym(s, 18)).join('') + '</i><b>' + r.text + '</b></span>').join('');
    $('comboText').textContent = text;
    delete c.dataset.rows; void c.offsetWidth; // 合計の行の出るタイミングを、毎回はじめからやり直す
    c.dataset.kind = 'mix'; c.dataset.level = level || 0; c.dataset.rows = rows.length;
    c.style.setProperty('--d', (rows.length - 1) * step + 160 + 'ms');
    const ms = [1000, 1200, 1500, 1900, 2300][level || 0] + (rows.length - 1) * step + 500;
    c.style.setProperty('--ms', ms + 'ms');
    if (!U.instant) replay(c, 'on');
    return ms;
  };
  U.rush = (on, text) => { phone.classList.toggle('is-rush', on); if (text != null) $('rushTag').textContent = text; };

  // ---- 総合、のこり ----
  let totalCur = 0;
  U.total = (to, delta) => {
    countUp($('totalNum'), totalCur, to, 320);
    totalCur = to;
    if (delta && !U.instant) { const d = $('totalDelta'); d.textContent = '+' + fmt(delta); replay(d, 'on'); }
    const t = $('totalNum'); const n = String(to).length; t.dataset.len = n > 7 ? 'xl' : n > 5 ? 'l' : ''; t.style.setProperty('--n', Math.max(5, fmt(to).length));
  };
  U.totalSet = (v) => { totalCur = v; const t = $('totalNum'); t.textContent = fmt(v); t.style.setProperty('--n', Math.max(5, fmt(v).length)); };
  // bump: 数字が増えたことを目立たせる(リプレイで回数が増えたとき)
  U.left = (k, n, bump) => { $('leftK').textContent = k; $('leftNum').textContent = n; if (bump && !U.instant) replay($('leftNum'), 'up'); };

  // ---- 装備の表示 ----
  // 枠の高さとアイコンの大きさは変えない。絵の透明な余白のぶんを詰めて並べ、武器の欄は残りの幅だけを使う。
  // それでも入りきらないときは、次の順で場所を作る:
  //   1) アイテムを軽く重ねる  2) 武器名を2行にする  3) アイテム → 仲間の順にもう少し重ねる  4) 武器名を「…」で省略する
  const LIGHT = 0.2, CAP = { eqItems: 0.4, eqParty: 0.3 }; // 重ねてよい上限(隣り合う絵の、せまいほうの幅に対する割合)
  const NO_HEAD = 'ーッャュョァィゥェォ・'; // 行の頭に置かない字
  function splitName(s) {
    const n = s.length, a = Math.ceil(n / 2), b = Math.floor(n / 2);
    const i = [a, b, a + 1, b - 1].find((x) => x > 0 && x < n && NO_HEAD.indexOf(s[x]) < 0) || a;
    return [s.slice(0, i), s.slice(i)];
  }
  // 欄の中のアイコンを、合わせて lack px ぶんだけ重ねる。重ねた幅を返す
  function squeeze(id, cap, lack) {
    const box = $(id), els = Array.prototype.slice.call(box.querySelectorAll('.ico'));
    const caps = els.slice(1).map((el, j) => Math.floor(Math.min(+el.dataset.w, +els[j].dataset.w) * cap));
    const sum = caps.reduce((x, y) => x + y, 0);
    if (!sum || lack <= 0) return 0;
    const k = Math.min(1, lack / sum);
    let done = 0;
    caps.forEach((c, j) => {
      const o = Math.max(0, Math.min(c, Math.ceil(c * k), Math.ceil(lack - done)));
      els[j + 1].style.marginLeft = -(+els[j + 1].dataset.l + o) + 'px';
      done += o;
    });
    if (done) box.classList.add('is-tight');
    return done;
  }
  function fitEquip() {
    const bar = $('equip'), wbox = $('eqWeapon'), name = wbox.querySelector('span');
    const full = name.dataset.name != null ? name.dataset.name : name.textContent;
    wbox.classList.remove('is-wrap'); name.textContent = full;
    Object.keys(CAP).forEach((id) => {
      $(id).classList.remove('is-tight');
      $(id).querySelectorAll('.ico').forEach((el) => { el.style.marginLeft = -el.dataset.l + 'px'; });
    });
    if (!bar.clientWidth) return;
    // 武器名に使える幅(欄からはみ出しているぶんは引く)と、足りない幅
    const nameW = name.scrollWidth, avail = name.clientWidth - Math.max(0, bar.scrollWidth - bar.clientWidth);
    let lack = nameW - avail;
    if (lack <= 0) return;
    // 1) アイテムを軽く重ねるだけで入るなら、それで済ませる
    if (squeeze('eqItems', LIGHT, lack) >= lack) return;
    $('eqItems').querySelectorAll('.ico').forEach((el) => { el.style.marginLeft = -el.dataset.l + 'px'; });
    $('eqItems').classList.remove('is-tight');
    // 2) 武器名を2行にする(字の大きさは変えない)
    if (full.length >= 4) {
      const parts = splitName(full);
      name.textContent = '';
      name.appendChild(document.createTextNode(parts[0])); name.appendChild(document.createElement('br')); name.appendChild(document.createTextNode(parts[1]));
      wbox.classList.add('is-wrap');
      lack = Math.ceil(Math.max(parts[0].length, parts[1].length) * nameW / full.length) + 1 - avail;
    }
    // 3) まだ足りなければ、アイテム → 仲間の順に、足りないぶんだけ重ねる。4) 残りは各行の「…」
    Object.keys(CAP).forEach((id) => { lack -= squeeze(id, CAP[id], lack); });
  }
  U.fitEquip = fitEquip;
  U.equip = (run) => {
    const w = $('eqWeapon'), wp = run.weapon;
    // 絵は row(weapons.png の行)で決まる。鍛冶の里で「・改」になった武器だけ、強さ(tier)と絵(row)がずれる
    if (wp) w.innerHTML = (wp.sheet === 'motif' ? icoTight('motif', wp.idx, 0, 30) : icoTight('weapons', wp.idx, wp.row != null ? wp.row : wp.tier, 30)) + '<span class="c' + wp.tier + '"></span>';
    else w.innerHTML = '<span class="c0"></span>';
    w.querySelector('span').dataset.name = w.querySelector('span').textContent = wp ? wp.name : '武器なし';
    $('eqParty').innerHTML = run.allies.map((k) => icoTight('ally_' + k, 1, 0, 30)).join('') + (run.bonded ? '<b class="heart">♥</b>' : '');
    $('eqItems').innerHTML = run.items.map((k) => { const it = D.itemOf(k); return it.x ? icoTight('motif', it.col, 0, 26) : icoTight('items', D.ITEMS.indexOf(it), 0, 26); }).join('');
    fitEquip();
  };
  window.addEventListener('resize', fitEquip);
  // 字の幅は、フォントの読み込みが終わると変わる。日本語のフォントは使う字ごとに分けて後から届くので、
  // 初めて出る武器名では表示のあとに幅が変わる。届くたびに測り直す
  if (document.fonts) {
    if (document.fonts.ready) document.fonts.ready.then(fitEquip);
    if (document.fonts.addEventListener) document.fonts.addEventListener('loadingdone', fitEquip);
  }

  // ---- 戦闘の表示 ----
  U.hpShow = (heroName, bossName) => {
    $('hpHero').hidden = false; $('hpEnemy').hidden = false;
    $('hpHero').querySelector('span').textContent = heroName;
    $('hpEnemy').querySelector('span').textContent = bossName;
    U.hpSet('hero', 1); U.hpSet('enemy', 1);
  };
  U.hpSet = (who, ratio) => {
    const el = $(who === 'hero' ? 'hpHero' : 'hpEnemy');
    el.querySelector('b').style.width = Math.max(0, Math.min(1, ratio)) * 100 + '%';
    el.classList.toggle('low', ratio <= 0.3);
  };
  U.hpName = (who, name) => { $(who === 'hero' ? 'hpHero' : 'hpEnemy').querySelector('span').textContent = name; };
  U.hpHide = () => { $('hpHero').hidden = true; $('hpEnemy').hidden = true; };
  // ボス戦の前の「VS」: 勇者の名前と総合、ボスの名前を左右に出す(勝率は出さない。結果は先に決まっているため)
  U.vs = (hero, total, boss, label) => {
    const box = $('rate');
    $('banner').classList.remove('on');
    $('vsK').textContent = label || '';
    $('vsHero').innerHTML = '<span>' + hero + '</span><b>総合 ' + fmt(total) + '</b>';
    $('vsBoss').innerHTML = '<span>' + boss + '</span><b>？？？</b>';
    box.hidden = false;
    replay(box, 'on');
  };
  U.vsGo = (text) => { $('vsK').textContent = text; replay($('rate'), 'go'); };
  U.rateHide = () => { $('rate').hidden = true; };
  U.pop = (who, text, cls) => {
    if (U.instant) return;
    const p = S.pos(who), el = document.createElement('span');
    el.className = 'pop ' + (cls || '');
    el.textContent = text;
    el.style.left = p.x * 100 + '%'; el.style.top = p.y * 100 + '%';
    $('pops').appendChild(el);
    setTimeout(() => el.remove(), 900);
  };

  // ---- 全体にかぶせる演出 ----
  U.flash = (ms) => { if (U.instant) return; const f = $('ovFlash'); f.style.setProperty('--ms', ms + 'ms'); replay(f, 'on'); };
  U.edge = (color, ms, rainbow) => {
    if (U.instant) return;
    const e = $('ovEdge');
    e.style.setProperty('--c', color); e.style.setProperty('--ms', ms + 'ms');
    e.classList.remove('on', 'rb'); void e.offsetWidth; e.classList.add(rainbow ? 'rb' : 'on');
  };
  U.black = (on) => $('ovBlack').classList.toggle('on', on);
  // 光の筋と輪: (x, y) を中心に、回る光の筋と、広がる輪を出す(全部そろい・ストレート)
  U.rays = (x, y, ms, rainbow) => {
    if (U.instant) return;
    ['ovRays', 'ovRing'].forEach((id) => {
      const e = $(id);
      e.style.setProperty('--x', Math.round(x) + 'px'); e.style.setProperty('--y', Math.round(y) + 'px'); e.style.setProperty('--ms', ms + 'ms');
      e.classList.toggle('rb', !!rainbow);
      replay(e, 'on');
    });
  };
  // 画面全体を短く揺らす
  U.quake = (ms) => {
    if (U.instant) return;
    phone.style.setProperty('--quake', ms + 'ms');
    replay(phone, 'is-quake');
    setTimeout(() => phone.classList.remove('is-quake'), ms + 60);
  };
  // 大きな文字。書体は Reggae One。文字の後ろに、同じ文字を濃い色の太い線で重ねて縁取りにする(b の data-t を ::before が描く)
  U.word = (text, sub, kind, ms) => {
    if (U.instant) return;
    const w = $('ovWord');
    const b = w.querySelector('b'), len = Math.max(4, text.length);
    const fl = document.createElement('span');
    fl.className = 'fl'; fl.textContent = text;
    b.textContent = ''; b.appendChild(fl); b.dataset.t = text;
    w.querySelector('small').textContent = sub || '';
    b.style.fontSize = 'min(' + (76 / len).toFixed(1) + 'vw,' + Math.round(312 / len) + 'px)';
    w.className = 'ov-word k-' + (kind || 'white');
    w.style.setProperty('--ms', (ms || 1200) + 'ms');
    void w.offsetWidth; w.classList.add('on');
  };
  // 出ている大きな文字を、すぐに消す(次の画面と重ならないように)。出ていたら true。now が true なら、消える動きもなしで完全に消す
  U.wordOff = (now) => {
    const w = $('ovWord');
    if (now) { w.classList.remove('on', 'out'); return false; }
    if (!w.classList.contains('on') || +getComputedStyle(w).opacity < 0.05) return false;
    w.classList.remove('on'); void w.offsetWidth; w.classList.add('out');
    return true;
  };
  // フリーズ: 画面が凍る(state = 'on')→ ひびが入る('c1' → 'c2')→ 消す(false)。凍っている間は、回っているリールの絵柄も止まる
  U.frost = (state) => {
    const f = $('ovFrost');
    phone.classList.toggle('is-frost', !!state);
    f.classList.toggle('on', !!state); f.classList.toggle('c1', state === 'c1' || state === 'c2'); f.classList.toggle('c2', state === 'c2');
  };
  // スター: 大きな星が (x0, y0) から回りながら飛んできて、(x, y) に size の大きさで落ちる(ms かけて)
  U.starDrop = (x, y, size, x0, y0, ms) => {
    if (U.instant) return;
    const e = $('ovStar');
    e.style.setProperty('--x', Math.round(x) + 'px'); e.style.setProperty('--y', Math.round(y) + 'px'); e.style.setProperty('--sz', Math.round(size) + 'px');
    e.style.setProperty('--dx', Math.round(x0 - x) + 'px'); e.style.setProperty('--dy', Math.round(y0 - y) + 'px');
    e.style.setProperty('--s0', Math.max(4, 190 / size).toFixed(2)); e.style.setProperty('--ms', ms + 'ms');
    replay(e, 'on');
  };
  // スターが落ちた所から、星の形が大きく広がって消える
  U.starBoom = (x, y, size) => {
    if (U.instant) return;
    const e = $('ovStarBoom');
    e.style.setProperty('--x', Math.round(x) + 'px'); e.style.setProperty('--y', Math.round(y) + 'px'); e.style.setProperty('--sz', Math.round(size) + 'px');
    replay(e, 'on');
  };
  let toastT = null;
  U.toast = (text) => {
    const t = $('toast');
    t.textContent = text; t.classList.add('on');
    clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 1800);
  };
  U.vibrate = (p) => { if (!U.instant && navigator.vibrate) { try { navigator.vibrate(p); } catch (e) { /* 対応していない端末 */ } } };

  // ---- 入手の表示 ----
  U.get = (o) => {
    const g = $('get');
    g.dataset.tier = o.tier == null ? '' : o.tier;
    $('getK').textContent = o.k;
    $('getIco').innerHTML = o.ico;
    const n = $('getName');
    n.textContent = o.name; n.className = 'get-name' + (o.tier != null ? ' c' + o.tier : '');
    $('getSub').textContent = o.sub || '';
    $('getNote').textContent = o.note || '';
    g.hidden = false;
    replay($('getIn'), 'get-in');
  };
  U.getHide = () => { $('get').hidden = true; };

  // ---- 素性スロット ----
  const ogReel = $('ogReel');
  function ogShow(o) {
    ogReel.dataset.tier = o.tier;
    $('ogIco').innerHTML = U.icoOrigin(o, phone.classList.contains('monitor') && innerWidth >= 900 ? Math.round(Math.min(150, Math.max(110, innerWidth * 0.08)) / 16) * 16 : phone.clientHeight <= 640 ? 44 : 64); // 低い画面ではアイコンを小さくして、説明を1画面に収める
    $('ogTier').textContent = D.RARITY[o.tier].name;
    $('ogName').textContent = o.name;
  }
  U.originLead = (text) => { $('ogLead').textContent = text; };
  U.originReset = (lead) => {
    ogReel.className = 'og-reel'; ogReel.removeAttribute('data-tier');
    $('ogIco').textContent = '？'; $('ogTier').textContent = ''; $('ogName').textContent = '？？？';
    $('ogInfo').classList.remove('on');
    U.originLead(lead);
  };
  U.originRoll = (o) => { ogShow(o); replay(ogReel, 'is-roll'); };
  U.originSet = (o, final) => {
    ogShow(o);
    ogReel.classList.remove('is-roll', 'is-crack');
    ogReel.classList.toggle('is-set', !!final);
    replay(ogReel, 'is-hit');
  };
  U.originCrack = () => replay(ogReel, 'is-crack');
  U.originInfo = (run, rec) => {
    const o = run.origin, d = U.originDesc(o);
    $('ogStats').innerHTML = D.STATS.map((s) => {
      const cls = o.all || o.good.indexOf(s.k) >= 0 ? ' good' : o.bad.indexOf(s.k) >= 0 ? ' bad' : '';
      return '<div class="og-stat' + cls + '"><span>' + s.name + '</span><b>' + run.stats[s.k] + '</b></div>';
    }).join('');
    const row = (cls, k, v) => '<dt' + (cls ? ' class="' + cls + '"' : '') + '>' + k + '</dt><dd>' + v + '</dd>';
    $('ogLines').innerHTML =
      // 倍率は画面に出さない(得意・苦手な能力の名前だけを見せる)
      row('g', '得意▲', d.good) +
      row('b', '苦手▼', d.bad) +
      row('', '持ち物', d.gear) + (d.perk ? row('', '特典', d.perk) : '') + (rec ? row('', '記録', rec) : '');
    replay($('ogInfo'), 'on');
  };

  // ---- 分かれ道 ----
  // opts: 左右に出す2つの選択肢(基本の道か、確率で入れ替わった珍しい道)
  U.fork = (n, f, opts) => {
    $('forkK').textContent = n === 1 ? '第一の分かれ道' : '第二の分かれ道';
    $('forkTitle').textContent = f.title;
    $('forkLead').textContent = opts.some((o) => o.kind === 'rare') ? f.leadRare : f.lead;
    opts.forEach((o, i) => {
      const id = i ? 'B' : 'A';
      $('fcard' + id).dataset.kind = o.kind;
      $('forkImg' + id).style.backgroundImage = 'url(/static/dq/img/' + o.img + '.png)';
      $('forkTag' + id).textContent = D.FORK_TAG[o.kind];
      $('forkName' + id).textContent = o.name;
      const box = $('forkLines' + id);
      box.innerHTML = '';
      o.lines.forEach((l) => { const s = document.createElement('span'); s.textContent = l; box.appendChild(s); });
    });
    document.querySelectorAll('.fcard').forEach((c) => { c.classList.remove('picked', 'unpicked'); replay(c, 'fcard'); });
  };
  U.forkPicked = (idx) => {
    document.querySelectorAll('.fcard').forEach((c) => { c.classList.remove('is-hl'); c.classList.add(+c.dataset.pick === idx ? 'picked' : 'unpicked'); });
  };
  // 自動で道を選ぶ間、光る枠が左右を行き来する
  U.forkHl = (idx) => { document.querySelectorAll('.fcard').forEach((c) => c.classList.toggle('is-hl', +c.dataset.pick === idx)); };
  U.forkFoot = (text) => { $('forkFoot').textContent = text; };
  // 選んだ道を、場面の左上に残しておく(自動で選ばれた道が、あとからも分かるように)
  U.route = (n, o) => {
    const el = $('route' + n);
    if (!o) { el.textContent = ''; el.className = ''; return; }
    el.textContent = (n === 1 ? '第一の道 ' : '第二の道 ') + o.name;
    el.className = 'k-' + o.kind;
    replay(el, 'on');
  };


  U.$ = $;
  U.phone = phone;
  window.DQ_UI = U;
})();
