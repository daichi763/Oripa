/* ドパドパクエスト for オリパ: 受け取ったポイント数から、冒険を逆算して組み立てる(ブラウザとNodeの両方で動く)
 *
 * 考え方
 * - 結果(ポイント数 = 最後の総合)は、サーバーが先に決めている。ここでは抽選しない。
 * - 同じ (ポイント数, 種) からは、いつも同じ冒険ができる(開き直しても同じ演出)。
 * - 冒険の中身はエンジン(engine.js)がそのまま動かす。ここで決めるのは
 *   「どの章で終わるか」「ボス戦の勝敗」「宝箱の色」「スロット1回ずつの8つのリール」「倍率(整数)」だけ。
 * - 倍率を見せた回は、8つの能力が本当にその倍になる(総合もちょうどその倍)。見せた数字と結果は食い違わない。
 * - 最後のスロットで1ポイント単位まで合わせる。そのあとに起きる宝箱・魔王討伐の伸びも、先に数えてから合わせる。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./data.js'), require('./engine.js'));
  else root.DQ_ORIPA = factory(root.DQ_DATA, root.DQ_ENGINE);
})(typeof self !== 'undefined' ? self : this, function (D, E) {
  const T = E.T, KEYS = E.KEYS;
  const VERSION = 3; // 組み立て方を変えたら上げる(サーバーは、結果ごとにこの番号を記録する)

  // ---- 結末の種類 ----
  // end: 最後の章。lost: その章の中ボスに倒されて終わる。maou / god: 勝敗(true / 'dead' 倒れる / 'retreat' 退く)
  const SCENES = {
    lost1: { end: 1, lost: true, label: '第1章で力尽きる' },
    lost2: { end: 2, lost: true, label: '第2章で力尽きる' },
    lost3: { end: 3, lost: true, label: '第3章で力尽きる' },
    lost4: { end: 4, lost: true, label: '第4章で力尽きる' },
    maouLose: { end: 5, maou: 'lose', label: '魔王に敗れる' },
    maouWin: { end: 5, maou: true, ex: false, label: '魔王撃破' },
    abyss: { end: 6, maou: true, ex: true, god: 'lose', label: '魔界で邪神に敗れる' },
    true: { end: 6, maou: true, ex: true, god: true, label: '邪神撃破(真の結末)' },
  };
  // 倍率なしで自然に見える、最後の総合の範囲(元のゲームの実測をもとにした目安)。これより上は倍率を掛ける
  const NATURAL = { lost1: [44, 620], lost2: [150, 1000], lost3: [300, 1500], lost4: [450, 1850], maouLose: [700, 2250], maouWin: [850, 2600], abyss: [1300, 2900], true: [1400, 3100] };

  // ---- ポイント数(絶対値)ごとの結末 ----
  // [この値以上, { 結末: 重み }]。上から順に見て、最初に当てはまった行を使う(重みの割合で選ぶ)
  // 店ごとに変えたいときは、ここだけを書き換える
  const BANDS = [
    [10000, { true: 1 }],
    [5000, { abyss: 2, maouWin: 1 }],
    [2500, { abyss: 2, maouWin: 1 }],
    [1600, { maouWin: 3, abyss: 1 }],
    [1100, { maouLose: 2, maouWin: 2 }],
    [760, { maouLose: 3, lost4: 1 }],
    [520, { lost4: 3, lost3: 1 }],
    [330, { lost3: 3, lost2: 1 }],
    [180, { lost2: 3, lost1: 1 }],
    [0, { lost1: 1 }],
  ];
  const MULS = [2, 3, 4, 5, 6, 10]; // スロットの倍率(その回の倍率の積。整数だけ)
  const BOSS_MULS = [2, 3, 4, 5, 6, 7, 8, 9, 10]; // 魔王・邪神を倒したときの倍率(積)
  // 倍率をスターに分ける。1つのスターのときと、2つ以上のスター(×2 と ×5 で 10倍 など)のときがある
  const SPLITS = { 2: [[2]], 3: [[3]], 4: [[4], [2, 2]], 5: [[5]], 6: [[6], [2, 3], [3, 2]], 7: [[7]], 8: [[8], [2, 4], [4, 2], [2, 2, 2]], 9: [[9], [3, 3]], 10: [[10], [2, 5], [5, 2]] };
  function splitStars(m, pr) {
    const o = SPLITS[m] || [[m]];
    return (o.length > 1 && pr() < 0.55 ? o[1 + Math.floor(pr() * (o.length - 1))] : o[0]).slice();
  }
  const MIN_POINTS = 50;

  // ---- 小さな道具 ----
  const RAR = D.RARITY;
  const MID = RAR.map((r) => (r.min + r.max) / 2);
  const BASE_W = RAR.map((r) => r.w);
  const tierOf = (g) => { for (let t = 0; t < 6; t++) if (g <= RAR[t].max) return t; return 5; };
  function pickW(w, r) { return E.pickW(w, r); }
  function pickObj(o, r) { const ks = Object.keys(o); return ks[pickW(ks.map((k) => o[k]), r)]; }
  // 平均の伸び(1リールあたり)に合うように、自然な出やすさを傾けた色の出やすさ
  const lamCache = {};
  function tierW(avg) {
    const key = Math.round(Math.max(0, Math.min(20, avg)) * 4) / 4;
    if (lamCache[key]) return lamCache[key];
    let lo = -6, hi = 8;
    const mean = (l) => { let s = 0, m = 0; for (let t = 0; t < 6; t++) { const w = BASE_W[t] * Math.exp(l * t); s += w; m += w * MID[t]; } return m / s; };
    for (let i = 0; i < 40; i++) { const md = (lo + hi) / 2; if (mean(md) < key) lo = md; else hi = md; }
    const l = (lo + hi) / 2;
    return (lamCache[key] = BASE_W.map((w, t) => w * Math.exp(l * t)));
  }

  // ---- スロット1回: 合計 target ちょうどになる8つのリールを作る ----
  // 役・スター・きらめきスライムの伸びも含めて、エンジン(account)と同じ数え方で合わせる
  function evalExtra(reels, kira) {
    const tiers = reels.map((x) => (x.replay ? -1 : x.tier)), syms = reels.map((x) => x.sym);
    const combos = E.findPatternsRaw(tiers, 0, syms);
    let extra = 0, maxTier = 0, nStar = 0;
    combos.forEach((h) => { extra += h.one ? h.bonus : h.bonus * 8; });
    reels.forEach((x) => { if (x.replay) return; if (x.tier > maxTier) maxTier = x.tier; if (x.sym === D.SYM.god && !x.mul) nStar++; });
    extra += T.starBonus * nStar * 8;
    if (kira && maxTier >= T.kiraTier) extra += T.kiraBonus * 8;
    return { extra, combos, maxTier };
  }
  function buildReels(target, pr, o) {
    o = o || {};
    if (target < 0) return null;
    for (let tries = 0; tries < 600; tries++) {
      // 平均を少しずつ揺らしながら探す(大きい合計は、役が重なる並びで届く)
      const jit = tries < 200 ? 1 : tries < 400 ? 0.6 + pr() * 0.9 : 0.3 + pr() * 2.2;
      const w = tierW((target / 8) * jit);
      const kira = !!o.kira;
      const reels = [];
      let nRep = 0;
      const pre = o.preset; // 役になる絵柄を先に置くマス(Push!! の回)
      // 倍率の回: スターを置く(o.mul: スターごとの倍率の配列)。スターは伸びの代わりに「×倍率」を持つ(ほかの回にはスターを出さない)
      const stars = Array.isArray(o.mul) ? o.mul : o.mul ? [o.mul] : [];
      const starAt = {};
      { const free = [0, 1, 2, 3, 4, 5, 6, 7].filter((i) => !(pre && pre.cells.indexOf(i) >= 0)); stars.forEach((m) => { starAt[free.splice(Math.floor(pr() * free.length), 1)[0]] = m; }); }
      for (let i = 0; i < 8; i++) {
        if (starAt[i]) { reels.push({ tier: 5, sym: D.SYM.god, lo: 0, hi: 0, mul: starAt[i] }); continue; }
        if (pre && pre.cells.indexOf(i) >= 0) { reels.push({ tier: pre.tier, sym: pre.tier, lo: RAR[pre.tier].min, hi: RAR[pre.tier].max }); continue; }
        if (o.replayOk && nRep < 2 && pr() < 0.05) { reels.push({ replay: true, tier: 0, sym: D.SYM.replay, lo: 0, hi: T.replayMax }); nRep++; continue; }
        const t = pickW(w, pr);
        reels.push({ tier: t, sym: t, lo: RAR[t].min, hi: RAR[t].max });
      }
      const ev = evalExtra(reels, kira);
      let lo = ev.extra, hi = ev.extra;
      reels.forEach((x) => { lo += x.lo; hi += x.hi; });
      if (target < lo || target > hi) continue;
      // 伸びを配る: いったん下限にして、残りを1ずつ、まだ伸ばせるリールにばらまく
      let left = target - lo;
      reels.forEach((x) => { x.gain = x.lo; });
      const room = () => reels.map((x, i) => (x.gain < x.hi ? i : -1)).filter((i) => i >= 0);
      while (left > 0) {
        const can = room();
        const i = can[Math.floor(pr() * can.length)];
        const add = Math.min(left, reels[i].hi - reels[i].gain, 1 + Math.floor(pr() * 3));
        reels[i].gain += add; left -= add;
      }
      // リプレイのリールは、伸びに合わせて色が決まる(エンジンと同じ)
      reels.forEach((x) => { if (x.replay) x.tier = tierOf(x.gain); });
      // 念のため数え直す(リプレイの色が変わっても、役には数えないので合計は変わらない)
      const chk = evalExtra(reels, kira);
      const sum = reels.reduce((a, x) => a + x.gain, 0) + chk.extra;
      if (sum !== target) continue;
      const out = { reels: reels.map((x) => { const r = { tier: x.tier, gain: x.gain, sym: x.sym, replay: !!x.replay }; if (x.mul) r.mul = x.mul; return r; }), pc: pr() };
      if (pre && pre.push) out.push = true;
      if (kira) out.kira = true;
      if (reels.every((x) => x.replay || x.tier >= 2) && pr() < 0.6) out.special = 'bloom';
      out.maxTier = chk.maxTier;
      return out;
    }
    return null;
  }
  // ひとつのスロットで出せる合計の目安(これより大きい合計は、いくつかの回に分ける)
  const SPIN_SOFT = 110, SPIN_HARD = 420;

  // ---- 冒険を1回、エンジンで最後まで動かす(組み立て・確かめ・画面の、すべて同じ手順) ----
  // hooks.spin(st, ch, i, k): k 回目のスロットの指定を返す。hooks.pick(st, n, opts): 分かれ道で選ぶ道
  function simulate(cfg, hooks) {
    const st = E.createRun({ seed: cfg.seed, cheat: cfg.cheat, dry: !!cfg.dry });
    let k = 0;
    for (;;) {
      const ch = E.enterChapter(st);
      if (ch.id === 1) E.allyCheck(st, true);
      for (let i = 0; i < ch.spins + st.bonusSpins[st.ch]; i++) { st.force = hooks.spin(st, ch, i, k); k++; E.spin(st); }
      const list = E.plan(st);
      for (let j = 0; j < list.length; j++) {
        const ev = list[j];
        if (ev === 'boss') { E.midBoss(st); if (st.lost) break; }
        else if (ev === 'chest') E.chest(st);
        else if (ev === 'ally') E.allyCheck(st);
        else if (ev === 'heroine') E.heroineMeet(st);
        else if (ev === 'fork1' || ev === 'fork2') { const n = ev === 'fork1' ? 1 : 2; E.fork(st, n, hooks.pick(st, n, E.forkOpen(st, n))); }
        else if (ev === 'maou') E.finalBattle(st, 'maou');
        else if (ev === 'god') E.finalBattle(st, 'god');
      }
      if (st.lost || ch.id === 6 || (ch.id === 5 && !st.ex)) break;
      st.ch++;
    }
    E.wedding(st); // 結婚して終わる冒険は、最後に結婚の祝福(全能力 +○)
    return { st, result: E.finish(st), spins: k };
  }

  // ---- 組み立て ----
  const spinsOf = (c) => D.CHAPTERS[c - 1].spins;
  const ud = (o) => T.underdog[o.tier];
  function originSum(o) {
    const st = E.createRun({ seed: 1, cheat: { origin: o.k } });
    return E.total(st);
  }
  const ORIGIN_SUM = {};
  D.ORIGINS.forEach((o) => { ORIGIN_SUM[o.k] = originSum(o); });

  function bandOf(points) { for (let i = 0; i < BANDS.length; i++) if (points >= BANDS[i][0]) return BANDS[i][1]; return BANDS[BANDS.length - 1][1]; }

  // 1回分の組み立てを試す。うまくいかなければ null(別の結末・別の素性で試し直す)
  function attempt(points, seed, sceneKey, salt) {
    const pr = E.mulberry32((seed ^ Math.imul(salt + 1, 0x9e3779b1)) >>> 0);
    const sc = SCENES[sceneKey], end = sc.end;
    // 素性: 自然な出やすさで選ぶ。ただし、その素性の初期の総合だけで点数を超えてしまうものは除く
    const room = points - 6;
    const okO = D.ORIGINS.filter((o) => ORIGIN_SUM[o.k] <= Math.min(room, points * (points < 400 ? 0.92 : 1)));
    if (!okO.length) return null;
    const tw = D.ORIGIN_W;
    const origin = okO[pickW(okO.map((o) => tw[o.tier] / D.ORIGINS.filter((x) => x.tier === o.tier).length), pr)];
    const S0 = ORIGIN_SUM[origin.k];

    // ボス戦の勝敗、成長の段階、落とし物、宝箱の色、分かれ道の結果を先に決める
    const cheat = { origin: origin.k, fitBoss: true, mid: {}, bossUp: {}, drop: {}, chest: [], legacy: false };
    const mids = Math.min(end, 4);
    for (let c = 1; c <= mids; c++) cheat.mid[c] = sc.lost && c === end ? 'end' : true;
    if (end >= 5) {
      cheat.maou = sc.maou === true ? true : pr() < 0.55 ? 'dead' : 'retreat';
      cheat.ex = !!sc.ex;
      if (end === 6) cheat.god = sc.god === true ? true : pr() < 0.55 ? 'dead' : 'retreat';
    }
    // 中ボス・魔王を倒したときの伸び(段階)
    const upAdd = {}; // 章 → 全能力の伸びの合計(8能力ぶん)
    for (let c = 1; c <= mids; c++) {
      if (cheat.mid[c] !== true) continue;
      const lv = pickW(T.bossUpW, pr); cheat.bossUp[c - 1] = lv;
      upAdd[c] = Math.round(T.midUp[lv] * ud(origin)) * 8;
    }
    if (cheat.maou === true) { const lv = pickW(T.bossUpW, pr); cheat.bossUp[9] = lv; upAdd.maou = Math.round(T.maouUp[lv] * ud(origin)) * 8; }
    // 落とし物(勝った中ボスごと)。持っていないものから、自然な出やすさで
    const have = origin.items.slice(), dropAdd = {};
    for (let c = 1; c <= mids; c++) {
      if (cheat.mid[c] !== true) continue;
      const pool = D.ITEMS.filter((it) => have.indexOf(it.k) < 0);
      if (!pool.length) continue;
      const it = pool[pickW(pool.map((x) => x.w), pr)];
      cheat.drop[c] = it.k; have.push(it.k);
      dropAdd[c] = Object.keys(it.add).reduce((a, k) => a + it.add[k], 0);
    }
    // 宝箱の色(開ける順番ごと)。章が進むほど良い色が出やすい。点数が高いほど良い色に寄せる
    const lift = Math.min(1.6, Math.max(0.7, Math.log10(Math.max(50, points)) / 2.2));
    for (let i = 0; i < 8; i++) cheat.chest.push(pickW(T.chestW.map((x, t) => (t < 2 ? x : x * Math.pow(lift * (1 + i * 0.25), t - 1))), pr));
    cheat.altar = pr() < 0.5; cheat.side = pr() < 0.6;
    const pickRoll = [pr(), pr()];

    // ヒロインと心が通じ合うか(第4章まで進む冒険)。魔王・邪神を倒して結ばれる冒険では、最後に「結婚の祝福」で全能力が伸びる
    const wedScene = sc.maou === true && (end === 5 || sc.god === true);
    if (end >= 4 && !(sc.lost && end === 4)) cheat.bond = pr() < (wedScene ? 0.5 : 0.45);
    let wedAdd = 0;
    if (wedScene && cheat.bond) {
      // 祝福の伸び(1能力あたり)。点数の 3〜6% くらい。最後に掛かる倍率で割り切れる残りになる値を選ぶ
      const base = Math.max(3, Math.round(points * (0.03 + pr() * 0.03) / 8));
      wedAdd = base;
      for (let d = 0; d < 60; d++) {
        const w = base + d;
        if (points - 8 * w < points * 0.5) break;
        if (BOSS_MULS.some((x) => (points - 8 * w) % x === 0)) { wedAdd = w; break; }
      }
      if (points - 8 * wedAdd < points * 0.5) wedAdd = Math.max(1, Math.floor(points * 0.02 / 8));
      cheat.wedAdd = wedAdd;
    }
    const pointsW = points - 8 * wedAdd; // 結婚の祝福の前の総合

    // 倒れて立ち上がる演出: 勝つボス戦のうち、1つくらいに入れる(最終決戦ほど入りやすい)
    {
      const wins = [];
      for (let c = 1; c <= mids; c++) if (cheat.mid[c] === true) wins.push(['mid', c, 1]);
      if (cheat.maou === true) wins.push(['maou', 0, 3]);
      if (cheat.god === true) wins.push(['god', 0, 4]);
      const pRise = points < 300 ? 0.25 : points < 2000 ? 0.4 : 0.55;
      if (wins.length && pr() < pRise) {
        const w = wins[pickW(wins.map((x) => x[2]), pr)];
        const round = pr() < 0.7 ? 1 : 2;
        cheat.rise = {};
        if (w[0] === 'mid') cheat.rise.mid = { [w[1]]: round }; else cheat.rise[w[0]] = round;
      }
    }

    // 章の終わりに起きる伸びの見積もり(宝箱は、いまの武器より良ければ持ち替える)
    let wpTier = origin.w ? origin.w[0] : -1, chestIdx = 0;
    const evAfter = {};
    const chestGain = () => { const t = cheat.chest[chestIdx++]; if (t > wpTier) { const g = D.WEAPON_BONUS[t] - (wpTier >= 0 ? D.WEAPON_BONUS[wpTier] : 0); wpTier = t; return g; } return 0; };
    for (let c = 1; c <= end; c++) {
      let a = 0;
      if (c <= 4 && cheat.mid[c] === true) a += (upAdd[c] || 0) + (dropAdd[c] || 0);
      if (c === 1 || c === 3 || c === 5) { if (!(sc.lost && c === end)) a += chestGain(); }
      if (c === 2) a += 1;
      if (c === 4) a += 15;
      if (c === 5 && cheat.maou === true) a += upAdd.maou;
      evAfter[c] = a;
    }

    // 倍率: 自然な範囲に収まらない点数は、整数の倍率を掛けて届かせる。
    // - スロットの倍率: 章の最後のスロットで、リールに「×倍率」のスターが止まる(2つ以上のスターに分かれることもある)
    // - 魔王・邪神の倍率: 倒したあとにスターが降ってきて掛かる(2〜10倍)。
    //   最後に掛かる倍率(魔王で終わる冒険の魔王、邪神)は、点数を割り切れる数だけを使う(割り切れなければ掛けない)
    const n = []; for (let c = 1; c <= end; c++) n.push(spinsOf(c));
    const G = 34 + pr() * 14; // 倍率を掛けたあとの1回あたりの伸びの目安
    const divs = (v) => BOSS_MULS.filter((d) => v % d === 0);
    const freeMaou = () => { const xs = BOSS_MULS.slice(), out = []; for (let i = 0; i < 3; i++) out.push(xs.splice(Math.floor(pr() * xs.length), 1)[0]); return out; };
    const bossOpts = []; // { maou, god, fin }: fin は最後に掛かる倍率(点数を割る数)
    if (sc.maou === true && end === 5) { divs(pointsW).forEach((d) => bossOpts.push({ maou: d, god: 0, fin: d })); bossOpts.push({ maou: 0, god: 0, fin: 1 }); }
    else if (end === 6 && sc.god === true) {
      const gs = divs(pointsW).concat([0]), mm = freeMaou().concat([0]);
      gs.forEach((g) => mm.forEach((m) => bossOpts.push({ maou: m, god: g, fin: g || 1 })));
    } else if (end === 6) freeMaou().concat([0]).forEach((m) => bossOpts.push({ maou: m, god: 0, fin: 1 }));
    else bossOpts.push({ maou: 0, god: 0, fin: 1 });

    const lists = [[]];
    for (let k = 1; k <= 5; k++) {
      const rec = (pre, minI) => { if (pre.length === k) { lists.push(pre.slice()); return; } for (let i = minI; i < MULS.length; i++) { pre.push(MULS[i]); rec(pre, i); pre.pop(); } };
      rec([], 0);
    }
    // 区間を作る。bds: 倍率を掛ける所(章の順)。章の終わりの伸び evAfter[x] は、スロットの倍率なら倍率のあと、魔王の倍率なら倍率の前に起きる
    const buildSegs = (bds) => {
      const segs = []; let from = 1;
      bds.concat([{ c: end, kind: 'final' }]).forEach((bd) => {
        let cnt = 0; for (let c = from; c <= bd.c; c++) cnt += spinsOf(c);
        segs.push({ cnt, ev: 0, last: bd.c, kind: bd.kind, m: bd.m || 1 });
        from = bd.c + 1;
      });
      for (let x = 1; x <= end; x++) {
        let j = bds.findIndex((bd) => bd.c > x || (bd.c === x && bd.kind === 'maou'));
        if (j < 0) j = bds.length;
        segs[j].ev += evAfter[x];
      }
      return segs;
    };
    const cands = [];
    bossOpts.forEach((bo) => {
      const pointsF = pointsW / bo.fin;
      const maouB = end === 6 && bo.maou ? bo.maou : 0;
      const chEnds = []; for (let c = 1; c < end; c++) if (!(maouB && c === 5)) chEnds.push(c);
      const bossPen = (sc.maou === true && !bo.maou ? 0.7 : 0) + (sc.god === true && !bo.god ? 0.5 : 0);
      lists.forEach((ms0) => {
        const k = ms0.length;
        if (k > chEnds.length) return;
        const ms = ms0.slice(); for (let i = ms.length - 1; i > 0; i--) { const j = Math.floor(pr() * (i + 1)); const t = ms[i]; ms[i] = ms[j]; ms[j] = t; } // 並べ替えは乱数の種だけで決める
        const ends = chEnds.slice(chEnds.length - k);
        const bds = ends.map((c, i) => ({ c, kind: 'spin', m: ms[i] }));
        if (maouB) bds.push({ c: 5, kind: 'maou', m: maouB });
        bds.sort((x, y) => x.c - y.c);
        const segs = buildSegs(bds);
        const nb = bds.length, P = new Array(nb);
        let tgt = pointsF;
        for (let j = nb - 1; j >= 0; j--) {
          const sg = segs[j + 1];
          P[j] = Math.floor((tgt - (sg.cnt * G + sg.ev)) / bds[j].m);
          tgt = P[j];
        }
        const first = segs[0];
        const need = (nb ? P[0] : pointsF) - S0 - first.ev;
        const avg = need / first.cnt;
        if (!(avg >= 0 && avg <= SPIN_SOFT * 0.85)) return;
        if (nb && P.some((p, j) => p <= 0 || (j > 0 && P[j] < P[j - 1] * bds[j - 1].m))) return;
        // 点数の目安: 1回あたり 38 くらいが自然。倍率の数が多いほど減点。魔王・邪神の倍率は、掛けられるときは掛ける
        const score = Math.abs(avg - 38) / 38 + 0.28 * k + 0.06 * ms.filter((m) => m === 2).length + bossPen + pr() * 0.35;
        cands.push({ bo, bds, segs, P, score });
      });
    });
    if (!cands.length) return null;
    cands.sort((x, y) => x.score - y.score);
    const cand = cands[0];
    const pointsF = pointsW / cand.bo.fin;
    if (cand.bo.maou) cheat.maouMul = splitStars(cand.bo.maou, pr);
    if (cand.bo.god) cheat.godMul = splitStars(cand.bo.god, pr);
    cand.segs.forEach((sg) => { if (sg.kind === 'spin') sg.stars = splitStars(sg.m, pr); });

    // スロットごとの伸びの重み(ばらつき)。覚醒RUSHや大きな回が自然に混ざるように
    const totalSpins = n.reduce((a, b) => a + b, 0);
    const wts = []; for (let i = 0; i < totalSpins; i++) wts.push(0.35 + pr() * 1.3 + (pr() < 0.12 ? 1.2 : 0));
    // 区間の境目(何回目のスロットで倍率を掛けるか)と、区間ごとの目標
    const segEndK = []; let acc = 0, ci = 1;
    cand.segs.forEach((sg) => { for (; ci <= sg.last; ci++) acc += spinsOf(ci); segEndK.push(acc - 1); });
    const segTarget = cand.P.slice(); // 区間 j の倍率を掛ける直前の総合(スロットの倍率: その回の伸びのあと。魔王の倍率: 章末の伸びのあと)

    // 章末の伸びのうち、まだ起きていないもの(見積もり)
    const spinsBefore = (c) => { let s = 0; for (let x = 1; x < c; x++) s += spinsOf(x); return s; };
    const evPending = (st, kNow, kEnd) => {
      let a = 0;
      for (let c = 1; c <= end; c++) {
        const kAfter = spinsBefore(c + 1) - 1; // 章 c の最後のスロット
        if (kAfter >= kNow && kAfter < kEnd) a += evAfter[c];
      }
      return a;
    };
    // 最後のスロットのあとに起きる伸び(その時点の武器と、決めてある宝箱の色・魔王討伐の段階から、正確に数える)
    const tailExact = (st) => (sc.lost || end === 6 ? 0 : tailAt(st));
    const tailAt = (st) => {
      let a = 0;
      const t = cheat.chest[st.chests.length];
      if (t != null && (!st.weapon || t > st.weapon.tier)) a += D.WEAPON_BONUS[t] - (st.weapon ? st.weapon.bonus : 0);
      if (cheat.maou === true) a += upAdd.maou;
      return a;
    };

    // Push!! の回: お客様が押せる場面を、1回の冒険に何度か入れる(結果には影響しない)。章の最後の回と、倍率の回は避ける
    const pushSet = {};
    {
      const want = points < 120 ? 1 : points < 1000 ? 2 : 3;
      const can = []; for (let x = 1; x < totalSpins; x++) if (segEndK.indexOf(x) < 0 && x !== totalSpins - 1) can.push(x);
      for (let j = 0; j < want && can.length; j++) pushSet[can.splice(Math.floor(pr() * can.length), 1)[0]] = true;
    }
    const spins = [];
    let rushLen = 0, fail = false;
    const picks = {};
    const hooks = {
      spin(st, ch, i, k) {
        if (fail) return buildReels(0, pr, {});
        const seg = segEndK.findIndex((e) => k <= e);
        const segEnd = segEndK[seg], isFinal = seg === segEndK.length - 1, sg = cand.segs[seg];
        const cur = E.total(st);
        let need;
        if (isFinal) need = pointsF - cur - (k === segEnd ? tailExact(st) : evPending(st, k, segEnd) + tailExact(st));
        else if (sg.kind === 'maou') need = segTarget[seg] - cur - (k === segEnd ? tailAt(st) : evPending(st, k, segEnd) + tailAt(st));
        else need = segTarget[seg] - cur - evPending(st, k, segEnd);
        let want;
        if (k === segEnd) want = need;
        else {
          let wsum = 0; for (let x = k; x <= segEnd; x++) wsum += wts[x];
          want = Math.round(Math.max(0, need) * wts[k] / wsum);
          want = Math.min(want, SPIN_SOFT);
        }
        let preset = null;
        if (pushSet[k] && k !== segEnd) {
          // 大きく伸ばせる回は SR の横一列か四角(全能力が伸びて、自然に Push!! になる)。そうでなければ UC の横一列で Push!! を見せる
          if (need >= 120 && want >= 70) { want = Math.max(want, 84 + Math.floor(pr() * 20)); preset = { tier: 3, cells: pr() < 0.5 ? E.ROWS[Math.floor(pr() * 2)] : E.SQUARES[Math.floor(pr() * 3)] }; }
          else if (need >= 16) { want = Math.max(want, 13 + Math.floor(pr() * 6)); preset = { tier: 1, cells: E.ROWS[Math.floor(pr() * 2)], push: true }; }
          if (preset) want = Math.min(want, need - 2);
          if (want < 12) preset = null;
        }
        if (want < 0 || want > SPIN_HARD) { fail = true; return buildReels(0, pr, {}); }
        const big = want >= 52;
        const mulHere = k === segEnd && sg.kind === 'spin' ? sg.stars : null;
        const f = buildReels(want, pr, { replayOk: !preset && !mulHere, kira: !preset && !mulHere && want >= 46 && pr() < 0.05, preset, mul: mulHere });
        if (!f) { fail = true; return buildReels(0, pr, {}); }
        // 覚醒RUSH(見せ方だけ): 大きく伸びる回が続くところで入って、続く
        if (rushLen > 0 && rushLen < T.rushMax && want >= 30 && pr() < 0.8) { f.rush = 'cont'; rushLen++; }
        else if (rushLen === 0 && big && pr() < 0.45) { f.rush = 'enter'; rushLen = 1; }
        else rushLen = 0;
        if (mulHere) f.mul = mulHere.reduce((x, y) => x * y, 1);
        spins.push(f);
        return f;
      },
      pick(st, nn, opts) {
        const idx = pickRoll[nn - 1] < 0.5 ? 0 : 1;
        picks[nn] = opts[idx];
        return opts[idx];
      },
    };
    const sim = simulate({ seed, cheat, dry: true }, hooks);
    if (fail) return null;
    if (sim.result.total !== points) return null;
    return {
      v: VERSION, points, seed, scene: sceneKey, salt, cheat, picks, spins: spins.map(stripSpin),
      muls: (sim.st.muls || []).slice(), mulLog: (sim.st.mulLog || []).map((x) => ({ at: x.at, ms: x.ms.slice(), m: x.m })), origin: origin.k, ending: sim.result.ending,
    };
  }
  function stripSpin(f) { const o = Object.assign({}, f); delete o.maxTier; return o; }

  // ポイント数と種から、冒険の筋書きを作る(同じ入力からは、いつも同じ筋書き)
  function plan(points, seed) {
    points = Math.floor(+points);
    seed = seed >>> 0;
    if (!(points >= MIN_POINTS)) throw new Error('points must be >= ' + MIN_POINTS);
    const pr = E.mulberry32((seed ^ 0x51ed270b) >>> 0);
    const band = bandOf(points);
    const order = [];
    // 帯の重みで結末を選ぶ。だめなら、同じ帯のほかの結末、さらに近い帯の結末で試す
    let first = pickObj(band, pr);
    // 魔王で終わる冒険は、最後に魔王の倍率を掛けたい。点数を 2〜10 で割り切れないときは、同じ帯のほかの結末を先に試す
    if (first === 'maouWin' && !BOSS_MULS.some((d) => points % d === 0)) { const alt = Object.keys(band).find((k) => k !== 'maouWin'); if (alt) first = alt; }
    order.push(first);
    Object.keys(band).forEach((k) => { if (order.indexOf(k) < 0) order.push(k); });
    ['true', 'abyss', 'maouWin', 'maouLose', 'lost4', 'lost3', 'lost2', 'lost1'].forEach((k) => { if (order.indexOf(k) < 0) order.push(k); });
    for (let o = 0; o < order.length; o++) {
      for (let salt = 0; salt < 12; salt++) {
        const p = attempt(points, seed, order[o], o * 100 + salt);
        if (p) return p;
      }
    }
    throw new Error('could not build an adventure for ' + points);
  }

  // 筋書きのとおりに、エンジンで冒険を最後まで動かす(確かめ用。dry: true なら戦闘の中身を省く)
  function replay(p, dry) {
    let k = 0;
    return simulate({ seed: p.seed, cheat: p.cheat, dry }, {
      spin() { return p.spins[k++]; },
      pick(st, n) { return p.picks[n]; },
    });
  }

  return { VERSION, SCENES, BANDS, NATURAL, MULS, BOSS_MULS, MIN_POINTS, plan, replay, simulate, buildReels, bandOf };
});
