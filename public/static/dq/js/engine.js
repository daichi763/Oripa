/* ドパドパクエスト: ゲームの中核ロジック(画面に依存しない。ブラウザとNodeの両方で動く) */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    let B = {};
    try { B = require('./balance.js'); } catch (e) { B = {}; }
    module.exports = factory(require('./data.js'), B);
  } else root.DQ_ENGINE = factory(root.DQ_DATA, root.DQ_BALANCE || {});
})(typeof self !== 'undefined' ? self : this, function (D, B) {
  // 調整値。tools/tune.js が自動プレイで合わせた値(balance.js)で上書きする
  const T = Object.assign({
    startStat: 5,
    expPerCh: 18.6,                              // 1章あたりの平均の伸び(仲間・ヒロイン判定の基準)
    talentM: [0.84, 0.94, 1.0, 1.1, 1.24, 1.42], // 素質ごとの上位色の出やすさ
    tierExp: [0, 0, 1, 1.5, 2, 2.5],
    lukCap: 150, lukDiv: 1500,                   // 運による上位色の補正(最大+10%)
    rushEnter: 0.04, rushCont: 0.6, rushMax: 5,
    rushW: [0.45, 0.8, 1.2, 2.0, 4.0, 6.0],
    riskW: [1.25, 1, 1, 1, 2.5, 3],              // 古代遺跡の抜け道(次の章=第3章)
    // レア・限定のダンジョン
    dgRare: 0.08, dgStar: 0.01,                  // 第2〜4章が、その章のレアダンジョン / 星降る高原に差し替わる確率
    starHillP: 0.3, starLuk: 8,                  // 星見の丘: 次の章が星降る高原になる確率、運の伸び
    dgReel: { library: 1.8, desert: 2.5 },       // その章のあいだ、決まった能力のリールでR以上の出やすさに掛ける倍率
    dgKira: 3,                                   // 水晶の洞窟: きらめきスライムの出現率に掛ける倍率
    dragonW: [1, 1, 1, 1, 2, 2], dragonBoss: 1.25, // 竜の谷: レア度の出やすさ、中ボスの強さに掛ける倍率
    // 分かれ道
    forkRare: 0.15,                              // 左右それぞれが、珍しい選択肢に入れ替わる確率
    forkW: { dragon: 1.5 },                      // 珍しい道ごとの出やすさ(書いていない道は1)。ほかの道の出やすさは変えずに、その道だけ出やすくする
    arenaK: 0.85, arenaAdd: 12,                  // 闘技場: 相手の強さ(第4章の中ボス比)、勝ったときの攻撃力と素早さの伸び
    sealK: 1.15, sealAdd: 12,                    // 封印の扉: 隠しボスの強さ(同)、勝ったときの全能力の伸び
    smithDef: 8, smithMax: 12,                   // 鍛冶の里: 防御力の伸び、武器がURでこれ以上鍛えられないときの伸び(SSR → UR に上げたときの伸びと同じ)
    legacyP: 0.5,                                // 「志半ば」の条件のとき、「受け継がれる剣」になる確率
    bloomP: 0.002, freezeP: 0.0015,
    kiraP: 0.03, kiraTier: 3, kiraBonus: 5,      // きらめきスライム: 出現率、倒すのに必要な色、倒したときの全能力の伸び
    underdog: [1.6, 1.3, 1, 1, 1, 1],             // 素性の逆境ボーナス: レア度ごとに、覚醒RUSHの突入率ときらめきスライムの出現率、ボスを倒したときの成長へ掛ける倍率
    // ボスを倒したときの成長(全能力)。伸びは bossUpW の割合で4段階に振れ、素性が C・UC のときは underdog を掛けて四捨五入する
    bossUpW: [25, 50, 20, 5],                    // 4段階それぞれの出やすさ
    midUp: [2, 3, 4, 6], maouUp: [7, 10, 13, 20], // 中ボス、魔王を倒したときの全能力の伸び(4段階)
    goodM: 1.5, badM: 0.6,                       // 素性: 得意・苦手な能力のリールで、青以上の出やすさに掛ける倍率
    // 揃い役。1回まわして成立した役は、すべて加点する(フルハウス + 4つ + 4つ のように重なる)
    comboBonus: [0, 0, 1, 2, 3, 5],              // 同じ絵柄の役の基本のボーナス(レア度ごと、全能力)。これに形の倍率を掛ける
    patMul: { three: 1, four: 2, row: 3, square: 3, six: 5, rect: 6, all: 10 },
    ucOne: 1,                                    // UC(緑)が4つ以上そろったとき: ランダムな能力1つが「この値 × 形の倍率」だけ伸びる(4つで +2)
    fullBase: [0, 1, 2, 3, 4, 5],                // フルハウス(8つの絵柄が2種類だけ。2種類とも UC 以上): 2種類のこの値を足した数だけ、全能力が伸びる
    straightBonus: 6,                            // ストレート(8つのマスに、リプレイとスターを入れた8種類の絵柄が1つずつ): 全能力の伸び。C を含む役はこれだけ
    straightP: 0.006,                            // 1回まわすごとに、ストレートが確定で出る確率
    pushMin: 5,                                  // その回の役の合計で全能力がこの値以上伸びるときは、最後の1つを「Push!!」で止める(演出だけ。結果は変わらない)
    starP: 0.2, starBonus: 2,                    // スター: UR が出たマスがスターに変わる確率、スター1つごとの全能力の伸び(そのマスの伸びは godGain)
    patP: { row: 0.012, square: 0.012, six: 0.004, rect: 0.003, all: 0.0005 }, // 1回まわすごとに、その形が確定で出る確率
    patTierW: [60, 28, 10, 2],                   // 確定で出る形の絵柄の出やすさ(R, SR, SSR, UR)
    replayP: [0.08, 0.04, 0.02, 0.007, 0.003],    // 1回まわすごとに、リプレイの絵柄が1〜5つ出る確率
    replayAdd: [0, 0, 0, 1, 2, 3],               // リプレイの絵柄の数ごとの、その章で増える回数
    replayMax: 10, godGain: 25,                  // リプレイのリールの伸びの上限(0〜この値)、スターが止まったマスの伸び(UR は 16〜20)
    chestW: [30, 30, 22, 12, 5, 1],
    chestCh: { 1: 1, 3: 1.25, 5: 1.55 }, chestRisk: 1.5, chestLukDiv: 900, chestExp: 0.6,
    allyBase: 0.3, allyCha: 0.6, allySafe: 0.2, reunionBonus: 0.1, dragonP: 0.05,
    // 旅立ちの出会い(最初のスロットを回す前)。能力がまだ低いので、いつもの式は使わず、素性の魅力だけで決める
    allyStart: 0.25, allyStartCha: 7.5, allyStartK: 0.2, // 基本の加入率、基準にする魅力(素性の魅力の平均)、魅力が基準の2倍のときに足す率
    cheerMul: 1.25,                              // 踊り子: 鼓舞された勇者の一撃に掛ける倍率
    wildP: 0.5, wildMul: 0.75,                   // 獣人: 大当たりになる確率、大当たりの強さ(ほかの仲間の追撃は0.35、龍族は0.6)
    riseHp: 0.55,                                // オリパ: 倒れて立ち上がったあとのHP(最大HPに対する割合)
    fairyHp: 0.3, fairyP: 0.3,                   // 妖精: 蘇らせたあとのHP(最大HPに対する割合)、条件に合ったときに現れる確率(外れたら、次に合う仲間が現れる)
    bondBase: 0.35, bondCha: 0.8,
    fork2Safe: 10, fork2Risk: 8, fork2P: 0.5,
    hpBase: 100, hpMul: 3,
    mid: [{ hp: 160, atk: 60 }, { hp: 330, atk: 110 }, { hp: 520, atk: 160 }, { hp: 720, atk: 210 }],
    maou: { hp: 1000, atk: 260 },
    god: { hp: 1500, atk: 330 },
    exHp: 0.5,
    mcN: 400,
    sTop: 135, allroundMin: 85, oneskillRatio: 1.4, dualMin: 120, grayShare: 0.45, lateRatio: 1.4,
    legendTotal: 900, thinP: 0.3, nearRatio: 0.1, rainbowMin: 3, goldMin: 8,
  }, B.TUNE || {});

  const KEYS = D.STATS.map((s) => s.k);
  const AFX = {}; // 仲間ごとの、戦闘での働き
  D.ALLIES.forEach((a) => { AFX[a.k] = a.fx || 'hit'; });
  const allyOf = (k) => D.ALLIES.find((a) => a.k === k);
  const PLAN = { 1: ['boss', 'chest'], 2: ['boss', 'ally', 'fork1'], 3: ['boss', 'ally', 'chest'], 4: ['boss', 'ally', 'heroine', 'fork2'], 5: ['chest', 'maou'], 6: ['god'] };

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  function pickW(w, r) {
    let sum = 0;
    for (let i = 0; i < w.length; i++) sum += w[i];
    let x = r() * sum;
    for (let i = 0; i < w.length; i++) { x -= w[i]; if (x < 0) return i; }
    return w.length - 1;
  }
  const total = (st) => KEYS.reduce((a, k) => a + st.stats[k], 0);
  // いまの章。レア・限定のダンジョンに差し替わっているときは、名前・背景・敵・中ボスがそのダンジョンのものになる(id は元の章のまま)
  function chapter(st) {
    const base = D.CHAPTERS[st.ch], k = st.route[base.id];
    if (!k) return base;
    if (!st.chCache || st.chCache.id !== base.id || st.chCache.dg !== k) {
      const d = D.DUNGEONS[k];
      st.chCache = Object.assign({}, base, { name: d.name, bg: d.bg, bossBg: d.bg, boss: d.boss, mobs: d.mobs, dg: k, kind: d.kind, reels: d.reels || null, note: d.note });
    }
    return st.chCache;
  }
  // 章に入るときに1回だけ呼ぶ。第2〜4章は、ここでレアダンジョンに差し替わるかどうかが決まる
  // (分かれ道で行き先を決めてある章は、そのダンジョンになる)
  function enterChapter(st) {
    const id = D.CHAPTERS[st.ch].id;
    if (id >= 2 && id <= 4 && !st.entered[id]) {
      st.entered[id] = true;
      const roll = st.rng(), c = st.cheat.dungeon;
      if (c && id in c) st.route[id] = c[id] || null; // 確認用: 章ごとにダンジョンを指定する
      else if (!st.route[id]) {
        const pStar = st.visited.indexOf('star') >= 0 ? 0 : st.starHill && id === 3 ? T.starHillP : T.dgStar;
        if (roll < pStar) st.route[id] = 'star';
        else if (roll < pStar + T.dgRare) st.route[id] = Object.keys(D.DUNGEONS).find((k) => D.DUNGEONS[k].kind === 'rare' && D.DUNGEONS[k].at === id);
      }
      if (st.route[id]) st.visited.push(st.route[id]);
    }
    return chapter(st);
  }
  // 章の終わりのできごと。さざなみの入り江は、宝箱が1つ増える
  function plan(st) {
    const ch = chapter(st), list = PLAN[ch.id].slice();
    if (ch.dg === 'cove') list.splice(1, 0, 'chest');
    return list;
  }

  // 素性のレア度の出やすさ。素質(設定)とは関係なく決まる。同じレア度の中ではどれも同じ確率
  function originWeights() { return D.ORIGIN_W.slice(); }
  function pickOrigin(r, forced) {
    const f = forced && D.ORIGINS.find((o) => o.k === forced);
    if (f) return f;
    const tier = pickW(originWeights(), r);
    const list = D.ORIGINS.filter((o) => o.tier === tier);
    return list[Math.floor(r() * list.length)];
  }

  // 武器。row は weapons.png の行(絵)。鍛冶の里で「・改」になった武器だけ、tier(強さ)と row(絵)がずれる
  function mkWeapon(tier, idx) {
    const wp = D.WEAPONS[tier][idx];
    return { tier, idx, row: tier, name: wp.name, type: wp.type, stat: wp.stat, bonus: D.WEAPON_BONUS[tier] };
  }

  function createRun(opts) {
    opts = opts || {};
    const seed = (opts.seed != null ? opts.seed : Math.floor(Math.random() * 4294967296)) >>> 0;
    const rng = mulberry32(seed);
    const cheat = opts.cheat || {};
    const talent = cheat.talent || pickW(D.TALENT_W, rng) + 1;
    const nameRoll = rng();
    const origin = pickOrigin(rng, cheat.origin);
    const stats = {};
    KEYS.forEach((k, i) => { stats[k] = origin.s[i] + (cheat.boost || 0); });
    const st = {
      seed, rng, cheat, talent, origin, special: null, dry: !!opts.dry,
      // 素性の得意・苦手: 能力ごとに、青以上の出やすさへ掛ける倍率
      reelM: KEYS.map((k) => (origin.all ? origin.all : origin.good.indexOf(k) >= 0 ? T.goodM : origin.bad.indexOf(k) >= 0 ? T.badM : 1)),
      name: (opts.name || '').trim() || D.NAMES[Math.floor(nameRoll * D.NAMES.length)],
      stats, ch: 0, spinNo: 0, rush: 0, rushBest: 0,
      counts: [0, 0, 0, 0, 0, 0], chGain: [0, 0, 0, 0, 0, 0], flags: {},
      allies: (cheat.party || []).slice(0, 3), startAlly: null, // cheat.party は確認用(最初から仲間がいる)
      declined: [], declinedN: {}, allyMeets: 0, reunions: 0, reunionJoins: 0, kiraSeen: 0, kiraBeaten: 0, weapon: null, items: [], heroine: null, bonded: false,
      bonusSpins: [0, 0, 0, 0, 0, 0], replays: 0, pats: {}, // リプレイで増えた回数(章ごと)、リプレイが成立した回数、出た揃い役
      forks: {}, midWins: 0, midLosses: 0, chests: [], maou: null, god: null, ex: false, force: null,
      // 道のり: route は章ごとのダンジョン、visited は通ったダンジョン、forkOpts は分かれ道に出た2つの選択肢
      route: {}, entered: {}, visited: [], forkOpts: {}, starHill: false, side: null, smith: false,
      novice: !!opts.novice, // 最初の数回の冒険は、分かれ道に珍しい選択肢を出さない
    };
    // 素性の持ち物。武器とアイテムのぶんは、初期能力に上乗せする
    if (origin.w) {
      st.weapon = mkWeapon(origin.w[0], origin.w[1]);
      stats[st.weapon.stat] += st.weapon.bonus;
    }
    origin.items.forEach((k) => {
      const it = D.ITEMS.find((x) => x.k === k);
      st.items.push(k);
      Object.keys(it.add).forEach((a) => { stats[a] += it.add[a]; });
    });
    return st;
  }

  function spinWeights(st, inRush) {
    const m = T.talentM[st.talent - 1] * (1 + Math.min(st.stats.luk, T.lukCap) / T.lukDiv);
    const w = D.RARITY.map((r, i) => r.w * Math.pow(m, T.tierExp[i]));
    if (inRush) for (let i = 0; i < 6; i++) w[i] *= T.rushW[i];
    const ch = chapter(st);
    if (st.forks[1] === 'risk' && ch.id === 3) for (let i = 0; i < 6; i++) w[i] *= T.riskW[i];
    if (ch.dg === 'dragon') for (let i = 0; i < 6; i++) w[i] *= T.dragonW[i];
    if (ch.dg === 'star') w[0] = 0;
    return w;
  }

  // ---- 揃い役 ----
  const ROWS = [[0, 1, 2, 3], [4, 5, 6, 7]];
  const SQUARES = [[0, 1, 4, 5], [1, 2, 5, 6], [2, 3, 6, 7]];
  const RECTS = [[0, 1, 2, 4, 5, 6], [1, 2, 3, 5, 6, 7]];
  const PAT_ORDER = ['all', 'rect', 'six', 'square', 'row'];
  // 8つの絵柄(レア度の番号。リプレイは -1)から、成立した役をすべて返す(伸びの小さい順。役がなければ空)。
  // - 同じ絵柄の役: R以上は3つから(全能力)。UCは4つから(ランダムな能力1つだけ。どの能力かは roll で決める)。スターは UR として数える
  // - フルハウス: リプレイがなく、8つの絵柄が2種類だけで、2種類とも UC 以上(C を含む組み合わせは役にしない)
  // - ストレート: 8つのマスの絵柄(syms。0〜5 = C〜UR、6 = リプレイ、7 = スター)が、8種類すべてちがう
  // 役は重なる。たとえば R が4つと SR が4つなら、「R 4つ」「SR 4つ」「フルハウス」の3つが付く
  // points は伸びの合計(全能力なら8倍)
  function findPatterns(tiers, roll, syms) {
    const out = [];
    const same = (t) => {
      const idx = [];
      for (let i = 0; i < 8; i++) if (tiers[i] === t) idx.push(i);
      const n = idx.length, has = (cells) => cells.every((c) => tiers[c] === t);
      let shape = 'three', cells = idx;
      if (n === 8) shape = 'all';
      else if (n >= 6) { const q = RECTS.find(has); if (q) { shape = 'rect'; cells = q; } else shape = 'six'; }
      else if (n >= 4) {
        const row = ROWS.find(has), sq = SQUARES.find(has);
        if (row) { shape = 'row'; cells = row; } else if (sq) { shape = 'square'; cells = sq; } else shape = 'four';
      }
      return { tier: t, count: n, shape, cells: cells.slice() };
    };
    const cnt = [0, 0, 0, 0, 0, 0];
    let rep = 0;
    for (let i = 0; i < 8; i++) { if (tiers[i] < 0) rep++; else cnt[tiers[i]]++; }
    if (cnt[1] >= 4) {
      const x = same(1);
      x.bonus = T.ucOne * T.patMul[x.shape];
      x.one = KEYS[Math.min(7, Math.floor((roll || 0) * 8))];
      out.push(x);
    }
    for (let t = 2; t <= 5; t++) {
      if (cnt[t] < 3) continue;
      const x = same(t);
      x.bonus = T.comboBonus[t] * T.patMul[x.shape];
      out.push(x);
    }
    const kinds = [0, 1, 2, 3, 4, 5].filter((t) => cnt[t] > 0);
    if (!rep && kinds.length === 2 && kinds[0] >= 1) {
      out.push({ tier: kinds[1], kinds, count: 8, shape: 'full', cells: [0, 1, 2, 3, 4, 5, 6, 7], bonus: T.fullBase[kinds[0]] + T.fullBase[kinds[1]] });
    }
    if (syms && [0, 1, 2, 3, 4, 5, 6, 7].every((s) => syms.indexOf(s) >= 0)) {
      // cells は絵柄の順(C, UC, R, SR, SSR, UR, リプレイ, スター)
      out.push({ tier: 5, kinds: [0, 1, 2, 3, 4, 5, 6, 7], count: 8, shape: 'straight', cells: [0, 1, 2, 3, 4, 5, 6, 7].map((s) => syms.indexOf(s)), bonus: T.straightBonus });
    }
    out.forEach((x, i) => { x.points = x.one ? x.bonus : x.bonus * 8; x.ord = i; });
    return out.sort((p, q) => p.points - q.points || p.ord - q.ord);
  }
  // roll(0〜1)から、0〜n-1 の並べ替えを1つ決める(ストレートの絵柄の置き場所)
  function permOf(roll, n) {
    const pool = [], out = [];
    for (let i = 0; i < n; i++) pool.push(i);
    let x = roll;
    for (let i = n; i > 0; i--) { x *= i; const j = Math.min(i - 1, Math.floor(x)); x -= j; out.push(pool.splice(j, 1)[0]); }
    return out;
  }
  // 確定で出す形の、マスの位置
  function patternCells(shape, roll) {
    if (shape === 'row') return ROWS[Math.floor(roll * 2)];
    if (shape === 'square') return SQUARES[Math.floor(roll * 3)];
    if (shape === 'rect') return RECTS[Math.floor(roll * 2)];
    if (shape === 'all') return [0, 1, 2, 3, 4, 5, 6, 7];
    if (shape === 'three') return [0, 2, 5]; // 3つ・4つは確認用の指定だけで使う(ふだんは偶然そろう)
    if (shape === 'four') return [0, 2, 5, 7];
    // 6つ: 8マスから2マスを外す
    let n = Math.floor(roll * 28), a = 0, b = 1;
    for (a = 0; a < 7; a++) { if (n < 7 - a) { b = a + 1 + n; break; } n -= 7 - a; }
    return [0, 1, 2, 3, 4, 5, 6, 7].filter((i) => i !== a && i !== b);
  }
  // のこりの回数(リプレイで増えたぶんを含む)
  function spinsLeft(st) {
    return 30 + (st.ch >= 5 ? 5 : 0) + st.bonusSpins.reduce((x, y) => x + y, 0) - st.spinNo;
  }

  // 1回分の抽選。結果はここで確定し、画面はそれを見せるだけ
  function spin(st) {
    const r = st.rng;
    const f = st.force || {};
    st.force = null;
    if (f.reels) return forcedSpin(st, f);
    st.spinNo++;
    const ud = T.underdog[st.origin.tier]; // 逆境ボーナス
    let rushEv = null;
    if (st.rush > 0) {
      if (st.rush >= T.rushMax || r() >= T.rushCont) { st.rush = 0; rushEv = 'end'; }
      else { st.rush++; rushEv = 'cont'; }
    } else if (f.rush || r() < T.rushEnter * ud) { st.rush = 1; rushEv = 'enter'; }

    let special = null;
    const sp = r();
    if (f.freeze || sp < T.freezeP) special = 'freeze';
    else if (f.bloom || sp < T.freezeP + T.bloomP) special = 'bloom';
    if (special === 'freeze' && st.rush === 0) { st.rush = 1; rushEv = 'enter'; }
    if (st.rush > st.rushBest) st.rushBest = st.rush;
    const ch = chapter(st);
    const kiraOn = !!f.kira || r() < T.kiraP * ud * (ch.dg === 'crystal' ? T.dgKira : 1);

    const w = spinWeights(st, st.rush > 0);
    // 素性の得意・苦手と、ダンジョンで伸びやすい能力は、その能力のリールだけR以上の出やすさを変える(1回の伸びの上限は変わらない)
    const dm = ch.reels ? T.dgReel[ch.dg] || 1 : 1;
    const wk = st.reelM.map((m0, i) => {
      const m = m0 * (dm !== 1 && ch.reels.indexOf(KEYS[i]) >= 0 ? dm : 1);
      return m === 1 ? w : w.map((x, t) => (t >= 2 ? x * m : x));
    });
    const tiers = wk.map((x) => pickW(x, r));
    if (special === 'bloom') {
      for (let i = 0; i < 8; i++) if (tiers[i] < 2) tiers[i] = pickW(wk[i].map((x, t) => (t < 2 ? 0 : x)), r);
      st.flags.bloom = true;
    }
    const lock = {}, god = {}; // lock: 役やフリーズで決まったマス(リプレイを置かない)  god: スターが確定で出るマス(フリーズ、ストレート)
    if (special === 'freeze') {
      const a = Math.floor(r() * 8);
      let b = Math.floor(r() * 7); if (b >= a) b++;
      tiers[a] = 5; tiers[b] = 5; lock[a] = lock[b] = true; god[a] = god[b] = true;
      st.flags.freeze = true;
    }
    // 形のそろう役(横一列・四角・6つ・大きな四角・全部)は、偶然ではほとんど出ないので、抽選で確定させる
    const pr = r(), pt = r(), pc = r();
    let forced = f.pattern || null;
    if (!forced && special !== 'freeze' && f.replay == null) { // 確認用にリプレイを指定した回は、形の役を抽選しない
      let x = pr;
      for (let i = 0; i < PAT_ORDER.length && !forced; i++) {
        x -= T.patP[PAT_ORDER[i]];
        if (x < 0) forced = { shape: PAT_ORDER[i], tier: 2 + pickW(T.patTierW, () => pt) };
      }
      // ストレートも、同じ抽選の続きで確定させる(新しい乱数は引かない)
      // 全開花(すべてR以上)の回は、C と UC が入るストレートを出さない
      if (!forced && special !== 'bloom') { x -= T.straightP; if (x < 0) forced = { shape: 'straight' }; }
    }
    // マス i に絵柄 s を置く(0〜5 = C〜UR、6 = リプレイ、7 = スター)
    // fixed: 絵柄をそのまま出すマス(UR をスターに変えない)
    const repFix = {}, fixed = {};
    const place = (i, s) => {
      lock[i] = true; fixed[i] = true; delete god[i]; delete repFix[i];
      if (s === D.SYM.replay) { tiers[i] = 0; repFix[i] = true; } else if (s === D.SYM.god) { tiers[i] = 5; god[i] = true; } else tiers[i] = s;
    };
    if (forced && forced.shape === 'straight') permOf(pc, 8).forEach((s, i) => place(i, s));
    else if (forced) patternCells(forced.shape, pc).forEach((i) => { tiers[i] = forced.tier; lock[i] = true; delete god[i]; });
    // 確認用: 8つの絵柄をそのまま指定する(フルハウスなど、偶然でしかそろわない役を見るため)
    if (f.tiers) f.tiers.forEach((t, i) => place(i, t));
    if (f.cap != null) for (let i = 0; i < 8; i++) if (tiers[i] > f.cap) tiers[i] = f.cap;
    if (f.combo != null) { tiers[0] = f.combo; tiers[1] = f.combo; tiers[2] = f.combo; } // 確認用: 揃い役を出す
    if (f.tier != null) { const i = Math.floor(r() * 8); tiers[i] = f.tier; fixed[i] = true; }
    if (f.star) place(Math.min(7, Math.floor(pc * 8)), D.SYM.god); // 確認用: スターを1つ出す

    // リプレイの絵柄。役やフリーズで決まったマス以外に置く
    const rr = r();
    let nRep = 0;
    if (f.replay != null) nRep = f.replay;
    else { let x = rr; for (let i = 0; i < T.replayP.length; i++) { x -= T.replayP[i]; if (x < 0) { nRep = i + 1; break; } } }
    const free = [];
    for (let i = 0; i < 8; i++) if (!lock[i]) free.push(i);
    nRep = Math.min(nRep, free.length);
    const rep = {};
    for (let i = 0; i < nRep; i++) {
      const j = i + Math.floor(r() * (free.length - i)), tmp = free[i];
      free[i] = free[j]; free[j] = tmp; rep[free[i]] = true;
    }
    Object.keys(repFix).forEach((i) => { rep[i] = true; }); // ストレートのリプレイ(1つなので、回数は増えない)

    // sym は絵柄(0〜5 = レア度、6 = リプレイ、7 = スター)
    const tierOf = (g) => { for (let t = 0; t < 6; t++) if (g <= D.RARITY[t].max) return t; return 5; };
    const reels = tiers.map((t, i) => {
      if (rep[i]) { const g = Math.floor(r() * (T.replayMax + 1)); return { k: KEYS[i], tier: tierOf(g), gain: g, sym: D.SYM.replay, replay: true }; }
      if (god[i]) return { k: KEYS[i], tier: 5, gain: T.godGain, sym: D.SYM.god };
      const ra = D.RARITY[t];
      let u = r();
      // スター: UR が出たマスは、starP の確率でスターに変わる。伸びを決める乱数をそのまま使う(乱数を引く回数は変えない)
      if (t === 5 && !fixed[i] && T.starP > 0) {
        if (u < T.starP) return { k: KEYS[i], tier: 5, gain: T.godGain, sym: D.SYM.god };
        u = (u - T.starP) / (1 - T.starP);
      }
      return { k: KEYS[i], tier: t, gain: ra.min + Math.floor(u * (ra.max - ra.min + 1)), sym: t };
    });
    return account(st, reels, { special, kiraOn, pc, nRep, rushEv });
  }

  // オリパ: 筋書き(oripa.js)が決めた8つのリールを、そのまま止める。乱数(st.rng)は使わない。
  // f: { reels: [{ tier, gain, sym, replay }], pc, rush: 'enter' | 'cont' | null, special, kira, nRep, mul }
  function forcedSpin(st, f) {
    st.spinNo++;
    let rushEv = null;
    if (f.rush === 'enter') { st.rush = 1; rushEv = 'enter'; }
    else if (f.rush === 'cont' && st.rush > 0) { st.rush++; rushEv = 'cont'; }
    else if (st.rush > 0) { st.rush = 0; rushEv = 'end'; }
    if (st.rush > st.rushBest) st.rushBest = st.rush;
    const special = f.special || null;
    if (special === 'bloom') st.flags.bloom = true;
    if (special === 'freeze') st.flags.freeze = true;
    const reels = f.reels.map((x, i) => { const o = { k: KEYS[i], tier: x.tier, gain: x.gain, sym: x.sym, replay: !!x.replay }; if (x.mul) o.mul = x.mul; return o; });
    const nRep = f.nRep != null ? f.nRep : reels.filter((x) => x.replay).length;
    const res = account(st, reels, { special, kiraOn: !!f.kira, pc: f.pc || 0, nRep, rushEv });
    // 筋書きが「Push!!」の回に決めたときは、役がそろう回なら Push!! で止める(見せ方だけ。伸びは変わらない)
    if (f.push && !res.push && res.combos.length) { res.push = true; st.pushN = (st.pushN || 0) + 1; }
    const cells = reels.map((x, i) => (x.mul ? i : -1)).filter((i) => i >= 0);
    if (cells.length) {
      // 倍率: 8つの能力を、すべて同じ整数倍にする(総合も、ちょうどその倍になる)。
      // スターが2つ以上なら、それぞれの倍率を順に掛ける(×2 と ×5 なら 10倍)
      const ms = cells.map((i) => reels[i].mul);
      res.mul = applyMul(st, ms, 'spin');
      res.mul.cells = cells; res.mul.cell = cells[0];
      res.total = total(st);
    }
    return res;
  }

  // 止まった8つのリールから、能力の伸び・役・スター・リプレイ・きらめきスライムを数える(ふつうの抽選と、オリパの指定の両方で使う)
  function account(st, reels, o) {
    const special = o.special, kiraOn = o.kiraOn, pc = o.pc, nRep = o.nRep, rushEv = o.rushEv;
    // リプレイのリールは、レア度の数にも「いちばん良いレア度」にも数えない。スターは UR として数える
    let maxTier = 0, sum = 0, nStar = 0;
    // 倍率のスター(オリパ: x.mul)は、全能力の伸び(スターのボーナス)には数えない。その回の最後に、総合を倍率どおりに掛ける
    reels.forEach((x) => { st.stats[x.k] += x.gain; sum += x.gain; if (x.replay) return; st.counts[x.tier]++; if (x.tier > maxTier) maxTier = x.tier; if (x.sym === D.SYM.god && !x.mul) nStar++; });
    // スターのボーナス: 1つごとに全能力が伸びる
    let star = null;
    if (nStar) {
      star = { count: nStar, bonus: T.starBonus * nStar };
      KEYS.forEach((k) => { st.stats[k] += star.bonus; }); sum += star.bonus * 8;
      st.stars = (st.stars || 0) + nStar;
    }
    // 役: 成立したものをすべて加点する。comboAll は全能力の伸びの合計
    // UCの役で伸びる能力は、形の役の位置決め用の乱数(pc)で決める
    const combos = findPatterns(reels.map((x) => (x.replay ? -1 : x.tier)), pc, reels.map((x) => x.sym));
    let comboAll = 0;
    combos.forEach((h) => {
      if (h.one) { st.stats[h.one] += h.bonus; sum += h.bonus; } else comboAll += h.bonus;
      const pk = h.one ? 'uc' : h.shape; // UCの役は、形によらず 'uc' にまとめて数える
      st.pats[pk] = (st.pats[pk] || 0) + 1;
    });
    if (comboAll) { KEYS.forEach((k) => { st.stats[k] += comboAll; }); sum += comboAll * 8; }
    if (combos.length > 1) st.multi = (st.multi || 0) + 1;
    // 全能力が大きく伸びる回は、画面では最後の1つを「Push!!」で止める(見せ方だけ。結果はここで決まっている)
    const push = comboAll >= T.pushMin;
    if (push) st.pushN = (st.pushN || 0) + 1;
    let replay = null;
    if (nRep) {
      replay = { count: nRep, add: T.replayAdd[Math.min(nRep, T.replayAdd.length - 1)] };
      if (replay.add) { st.bonusSpins[st.ch] += replay.add; st.replays++; }
    }
    // きらめきスライム: その回に kiraTier 以上の色が1つでも出れば倒せて、全能力が伸びる
    let kira = null;
    if (kiraOn) {
      const beaten = maxTier >= T.kiraTier;
      kira = { beaten, bonus: beaten ? T.kiraBonus : 0 };
      st.kiraSeen++;
      if (beaten) { st.kiraBeaten++; KEYS.forEach((k) => { st.stats[k] += T.kiraBonus; }); sum += T.kiraBonus * 8; }
    }
    st.chGain[st.ch] += sum;
    return { n: st.spinNo, reels, maxTier, combos, comboAll, push, star, special, kira, replay, sum, rush: { ev: rushEv, active: st.rush > 0, len: st.rush }, total: total(st) };
  }

  // ---- 戦闘 ----
  function heroCombat(st, final) {
    const s = st.stats;
    return {
      maxHp: T.hpBase + s.hp * T.hpMul,
      // finalMul のある武器は、魔王・邪神との戦いだけ、与えるダメージ(仲間の追撃も含む)が上がる
      base: (Math.max(s.atk, s.mag) + 0.5 * Math.min(s.atk, s.mag)) * ((final && st.weapon && st.weapon.finalMul) || 1),
      magic: s.mag > s.atk,
      intMul: 1 + s.int / 400,
      crit: Math.min(0.6, 0.05 + s.luk / 600),
      dbl: clamp(s.spd / 400, 0, 0.5),
      dodge: clamp(s.spd / 600, 0, 0.3),
      defMul: 100 / (100 + s.def),
      assist: clamp(0.3 + s.cha / 400, 0, 0.85),
      allies: st.allies.slice(),
      afx: st.allies.map((k) => AFX[k] || 'hit'),
      cheer: st.allies.findIndex((k) => AFX[k] === 'cheer'),  // 踊り子の位置(いなければ -1)
      fairy: st.allies.findIndex((k) => AFX[k] === 'revive'), // 妖精の位置(いなければ -1)
      tear: !!final && st.items.indexOf('tear') >= 0,
    };
  }

  // 3ラウンドの攻防。log を渡すと行動の記録を残す
  function simBattle(h, boss, r, log, mod) {
    const boost = (mod && mod.boost) || 1, rage = (mod && mod.rage) || 1;
    let rise = (mod && mod.rise) || 0; // オリパ: このラウンドのボスの一撃で勇者が倒れ、不屈の魂で立ち上がる(1回だけ)
    let hp = h.maxHp, bhp = boss.hp, tear = h.tear, fairy = h.fairy >= 0; // 妖精は、1回の戦闘で1度だけ蘇らせる
    const out = (win, dead) => ({ win, dead, hp: Math.max(0, hp), bhp: Math.max(0, bhp), hpRatio: Math.max(0, hp) / h.maxHp, bossRatio: Math.max(0, bhp) / boss.hp });
    for (let round = 1; round <= 3; round++) {
      // 踊り子: ラウンドの最初に舞って、勇者の次の一撃(このラウンドの最初の攻撃)を強くする
      let cheer = 1;
      if (h.cheer >= 0 && r() < h.assist) { cheer = T.cheerMul; if (log) log.push({ t: 'cheer', round, ally: h.allies[h.cheer], i: h.cheer }); }
      const crit = r() < h.crit;
      let d = Math.round(h.base * h.intMul * (0.9 + 0.2 * r()) * (crit ? 1.6 : 1) * boost * cheer);
      bhp -= d;
      if (log) log.push({ t: 'hero', round, dmg: d, crit, cheer: cheer > 1, magic: h.magic, bhp: Math.max(0, bhp) });
      if (bhp > 0 && r() < h.dbl) {
        d = Math.round(h.base * h.intMul * 0.6 * (0.9 + 0.2 * r()) * boost);
        bhp -= d;
        if (log) log.push({ t: 'hero2', round, dmg: d, magic: h.magic, bhp: Math.max(0, bhp) });
      }
      for (let i = 0; i < h.allies.length && bhp > 0; i++) {
        const a = h.allies[i], fx = h.afx[i];
        if (fx === 'cheer' || fx === 'revive') continue; // 踊り子はラウンドの最初に動く。妖精は勇者が倒れたときだけ動く
        if (r() >= h.assist) continue;
        if (fx === 'heal') {
          const heal = Math.round(h.maxHp * 0.15);
          hp = Math.min(h.maxHp, hp + heal);
          if (log) log.push({ t: 'heal', round, ally: a, i, heal, hp });
        } else if (fx === 'wild') {
          // 獣人: 大当たりの一撃か、空振りか
          if (r() < T.wildP) {
            d = Math.round(h.base * T.wildMul * (0.9 + 0.2 * r()) * boost);
            bhp -= d;
            if (log) log.push({ t: 'ally', round, ally: a, i, dmg: d, big: true, bhp: Math.max(0, bhp) });
          } else if (log) log.push({ t: 'ally', round, ally: a, i, miss: true, bhp: Math.max(0, bhp) });
        } else {
          d = Math.round(h.base * (a === 'dragonkin' ? 0.6 : 0.35) * (0.9 + 0.2 * r()) * boost);
          bhp -= d;
          if (log) log.push({ t: 'ally', round, ally: a, i, dmg: d, bhp: Math.max(0, bhp) });
        }
      }
      if (bhp <= 0) return out(true, false);
      const dodged = r() < h.dodge;
      if (rise === round) {
        // 倒れて、立ち上がる: ボスの一撃をよけずに受けて HP が 0 になり、半分ほど戻ってすぐに反撃する
        rise = 0;
        d = Math.max(1, hp); hp = 0;
        if (log) log.push({ t: 'boss', round, dmg: d, hp: 0, lethal: true });
        hp = Math.round(h.maxHp * T.riseHp);
        if (log) log.push({ t: 'revive', by: 'rise', round, hp });
        const c3 = r() < h.crit;
        d = Math.round(h.base * h.intMul * (0.9 + 0.2 * r()) * (c3 ? 1.6 : 1) * boost * 1.3);
        bhp -= d;
        if (log) log.push({ t: 'hero', round, dmg: d, crit: c3, counter: true, magic: h.magic, bhp: Math.max(0, bhp) });
        if (bhp <= 0) return out(true, false);
        continue;
      }
      if (dodged) { if (log) log.push({ t: 'dodge', round }); continue; }
      d = Math.round(boss.atk * h.defMul * (0.85 + 0.3 * r()) * rage);
      hp -= d;
      if (log) log.push({ t: 'boss', round, dmg: d, hp: Math.max(0, hp) });
      if (hp <= 0) {
        if (fairy) {
          fairy = false; hp = Math.round(h.maxHp * T.fairyHp);
          if (log) log.push({ t: 'revive', by: 'fairy', i: h.fairy, round, hp });
          // 蘇った直後に、勇者が1回反撃する
          const c2 = r() < h.crit;
          d = Math.round(h.base * h.intMul * (0.9 + 0.2 * r()) * (c2 ? 1.6 : 1) * boost);
          bhp -= d;
          if (log) log.push({ t: 'hero', round, dmg: d, crit: c2, counter: true, magic: h.magic, bhp: Math.max(0, bhp) });
          if (bhp <= 0) return out(true, false);
        }
        else if (tear) { tear = false; hp = Math.round(h.maxHp * 0.4); if (log) log.push({ t: 'revive', round, hp }); }
        else return out(false, true);
      }
    }
    return out(false, false);
  }

  // 勝率を求め(5〜95%に収める)、その確率で勝敗を決めてから、勝敗に合う戦闘の流れを選ぶ
  // force: 確認用メニューからの指定(true / false / 'dead' / 'retreat')。通常は null
  // rise: 何ラウンド目に「倒れて、立ち上がる」を入れるか(オリパの筋書きが決める。0 なら入れない)
  function resolveBattle(st, boss, force, rise) {
    // 演出のない下調べ(オリパの筋書きづくり)では、指定どおりの勝敗だけを返す
    // 乱数は、ふつうの戦い(画面で見せる戦い)と同じ回数だけ引く(このあとの抽選の並びをそろえるため)
    if (st.dry) { st.rng(); st.rng(); return { win: force === true, dead: force === 'dead' || force === false, p: 0.5, log: [], miracle: false, hp: 0, bhp: 0, hpRatio: force === true ? 1 : 0, bossRatio: force === true ? 0 : 0.5, maxHp: 1, bossHp: 1 }; }
    const h = heroCombat(st, boss.final);
    const mc = mulberry32(Math.floor(st.rng() * 4294967296));
    let wins = 0;
    for (let i = 0; i < T.mcN; i++) if (simBattle(h, boss, mc, null).win) wins++;
    const p = clamp(wins / T.mcN, 0.05, 0.95);
    const roll = st.rng();
    const want = force == null ? roll < p : force === true;
    const wantDead = force === 'dead' ? true : force === 'retreat' ? false : null;
    const ok0 = (x) => x.win === want && (wantDead == null || x.dead === wantDead);
    const ok = rise ? (x, lg) => ok0(x) && (!lg || lg.some((e) => e.by === 'rise')) : ok0;
    const rm = rise ? { rise } : null;
    let res = null, log = null, miracle = false;
    for (let i = 0; i < 4000 && !res; i++) {
      const seed = Math.floor(mc() * 4294967296);
      if (rise) {
        // 倒れて立ち上がる戦い: 実際に立ち上がる流れ(その前にボスを倒しきらない)だけを選ぶ
        const lg = []; const x = simBattle(h, boss, mulberry32(seed), lg, rm);
        if (ok(x, lg)) { log = lg; res = x; }
      } else if (ok(simBattle(h, boss, mulberry32(seed), null))) { log = []; res = simBattle(h, boss, mulberry32(seed), log); }
    }
    for (let k = 1.3; !res && k < 1e9; k *= 1.3) {
      const seed = Math.floor(mc() * 4294967296);
      const mod = Object.assign(want ? { boost: k } : wantDead === false ? { boost: 1 / k, rage: 1 / k } : { rage: k, boost: 1 / k }, rm || {});
      const lg = []; const x = simBattle(h, boss, mulberry32(seed), lg, mod);
      if (ok(x, lg)) { log = lg; res = x; miracle = true; }
    }
    return Object.assign(res, { p, log, miracle, maxHp: h.maxHp, bossHp: boss.hp });
  }

  function addStats(st, add, sign) {
    Object.keys(add).forEach((k) => { st.stats[k] += add[k] * (sign || 1); });
  }

  // オリパ: ボスの強さを勇者に合わせる(倍率で能力が何千になっても、決めた勝敗に合う、見ごたえのある戦いにする)。
  // 乱数は使わない。force: true(勝ち) / 'dead'(倒れる) / 'retreat'(倒しきれずに退く) / false
  function fitBoss(st, boss, force) {
    if (!st.cheat.fitBoss) return boss;
    const h = heroCombat(st, boss.final);
    const hit = h.base * h.intMul * (1 + h.crit * 0.6) * (1 + h.dbl * 0.6) + h.allies.length * h.assist * h.base * 0.35;
    const win = force === true, dead = force === 'dead' || force === false;
    const hpK = (win ? 2.2 : dead ? 3.4 : 4.4) * (boss.final ? 1.15 : 1);
    const atkK = win ? 0.22 : dead ? 0.62 : 0.2;
    return Object.assign({}, boss, { hp: Math.max(10, Math.round(hit * hpK)), atk: Math.max(5, Math.round((h.maxHp / h.defMul) * atkK)) });
  }

  // ボスを倒したときの成長: 全能力が伸びる。何段階目になるかは、冒険の種から別に作った乱数で決める
  // (本流の乱数 st.rng は引かないので、ほかの抽選の並びは変わらない)。salt は戦いごとにちがう数
  function bossUp(st, table, salt) {
    let c = st.cheat.bossUp; // 段階(0〜3)を指定する。{ salt: 段階 } の形なら、戦いごとに指定する
    if (c != null && typeof c === 'object') c = c[salt];
    const lv = c != null ? c : pickW(T.bossUpW, mulberry32((st.seed ^ 0x9e3779b9) + salt * 7919));
    const base = table[lv], add = Math.round(base * T.underdog[st.origin.tier]);
    if (add > 0) KEYS.forEach((k) => { st.stats[k] += add; });
    st.bossUp = st.bossUp || { n: 0, sum: 0 };
    st.bossUp.n++; st.bossUp.sum += add;
    return { lv, base, add, underdog: add > base };
  }

  function midBoss(st) {
    const ch = chapter(st), preTotal = total(st);
    const m = T.mid[ch.id - 1], k = ch.dg === 'dragon' ? T.dragonBoss : 1; // 竜の谷の主は手ごわい
    const cm = st.cheat.mid, mf0 = cm != null && typeof cm === 'object' ? cm[ch.id] : cm; // { 章: 勝敗 } の形なら、章ごとに指定する
    const mf = mf0 === 'end' ? 'dead' : mf0; // 'end': 倒れて、冒険がここで終わる(オリパの低い点数)
    const rz = st.cheat.rise && st.cheat.rise.mid ? st.cheat.rise.mid[ch.id] || 0 : 0;
    const res = resolveBattle(st, fitBoss(st, { final: false, hp: Math.round(m.hp * k), atk: Math.round(m.atk * k) }, mf), mf, rz);
    res.key = ch.boss; res.name = D.MONSTERS[ch.boss]; res.drop = null; res.preTotal = preTotal;
    if (res.win) {
      st.midWins++;
      res.up = bossUp(st, T.midUp, st.ch);
      const pool = D.ITEMS.filter((it) => st.items.indexOf(it.k) < 0);
      if (pool.length) {
        const dk = st.cheat.drop && st.cheat.drop[ch.id]; // 落とすアイテムを指定する
        const it = (dk && pool.find((x) => x.k === dk)) || pool[pickW(pool.map((x) => x.w), st.rng)];
        st.items.push(it.k); addStats(st, it.add);
        res.drop = it;
      }
    } else {
      st.midLosses++;
      if (mf0 === 'end') { st.lost = { ch: ch.id, key: ch.boss, name: D.MONSTERS[ch.boss] }; res.end = true; }
    }
    return res;
  }

  function chest(st) {
    const ch = chapter(st), r = st.rng;
    const f = (T.chestCh[ch.id] || 1) * (st.forks[1] === 'risk' && ch.id >= 3 ? T.chestRisk : 1) * (1 + st.stats.luk / T.chestLukDiv);
    const w = T.chestW.map((x, i) => (i < 2 ? x : x * Math.pow(f, (i - 1) * T.chestExp)));
    let tier = st.cheat.chest; // 宝箱の色を指定する。配列なら、開ける順番ごと
    if (Array.isArray(tier)) tier = tier[st.chests.length];
    if (tier == null) tier = pickW(w, r);
    const idx = Math.floor(r() * 10);
    const wp = D.WEAPONS[tier][idx];
    const res = { tier, idx, name: wp.name, stat: wp.stat, bonus: D.WEAPON_BONUS[tier], equipped: false, prev: st.weapon };
    st.chests.push(tier);
    if (!st.weapon || tier > st.weapon.tier) {
      if (st.weapon) st.stats[st.weapon.stat] -= st.weapon.bonus;
      st.weapon = mkWeapon(tier, idx);
      st.stats[wp.stat] += res.bonus;
      res.equipped = true;
    }
    return res;
  }

  // 仲間との出会い。その時点でいちばん高い能力に合う人が現れる。
  // 前に断られた相手がもう一度現れたときは「再会」として扱い、加入率に reunionBonus を足す
  // 仲間との出会い。start は旅立ちの出会い(最初のスロットを回す前)。仲間が3人そろったあとは起きない
  function allyCheck(st, start) {
    const ch = chapter(st), r = st.rng, s = st.stats, perk = st.origin.perk;
    if (st.allies.length >= 3) return null;
    // すでに仲間にいる相手と、その「見た目だけが違う同じ仲間」は現れない
    const free = (a) => !st.allies.some((k) => k === a.k || (a.same && allyOf(k).same === a.same));
    const pool = D.ALLIES.filter((a) => !a.rare && free(a)).sort((a, b) => s[b.by] - s[a.by]);
    let cand = pool[0];
    const twin = r(), gate = r();
    // 妖精は強いので、条件に合っても現れるのは fairyP の確率。外れたら、次に合う仲間が現れる
    if (cand.scarce && gate >= T.fairyP && pool.length > 1) cand = pool[1];
    if (cand.same) {
      // 見た目だけが違う同じ仲間(僧侶): 前に断られた相手がいればその人、いなければ半々
      const tw = pool.filter((a) => a.same === cand.same);
      cand = tw.find((a) => st.declinedN[a.k]) || tw[Math.floor(twin * tw.length)];
    }
    const dk = allyOf('dragonkin');
    if (free(dk) && (st.cheat.dragon || r() < (perk.dragon || T.dragonP))) cand = dk;
    const back = st.cheat.reunion ? st.declined.map(allyOf).filter(free)[0] : null; // 確認用: 断られた相手と必ず再会する
    if (back) cand = back;
    // 確認用: 現れる仲間を指定する(配列なら、出会いの順番ごと)
    const ck = st.cheat.allyKind, want = allyOf(Array.isArray(ck) ? ck[st.allyMeets] : ck);
    if (want && free(want)) cand = want;
    const times = st.declinedN[cand.k] || 0; // これまでに断られた回数。1以上なら再会
    const exp = T.startStat + T.expPerCh * ch.id;
    const p = start
      ? clamp(T.allyStart + ((s.cha - T.allyStartCha) / T.allyStartCha) * T.allyStartK + (perk.ally || 0), 0.1, 0.6)
      : clamp(T.allyBase + ((s.cha - exp) / exp) * T.allyCha + (st.forks[1] === 'safe' ? T.allySafe : 0) + (perk.ally || 0) + (times ? T.reunionBonus : 0), 0.08, 0.92);
    const c = st.cheat.ally, forced = Array.isArray(c) ? c[st.allyMeets] : c;
    st.allyMeets++;
    const joined = forced != null ? forced : r() < p;
    if (times) { st.reunions++; if (joined) st.reunionJoins++; }
    if (joined) st.allies.push(cand.k);
    else { st.declinedN[cand.k] = times + 1; if (!times) st.declined.push(cand.k); }
    if (start) st.startAlly = { k: cand.k, joined };
    return { ally: cand, joined, p, reunion: times > 0, times, start: !!start };
  }

  function heroineMeet(st) {
    const s = st.stats, r = st.rng;
    const score = { childhood: (s.hp + s.def + s.luk) / 3, princess: (s.atk + s.spd + s.cha) / 3, demon: (s.mag + s.int) / 2 };
    let k = Object.keys(score).sort((a, b) => score[b] - score[a])[0];
    if (st.cheat.heroine) k = st.cheat.heroine;
    const exp = T.startStat + T.expPerCh * 4;
    const p = clamp(T.bondBase + ((s.cha - exp) / exp) * T.bondCha + (st.origin.perk.bond || 0), 0.1, 0.9);
    st.heroine = k;
    st.bonded = st.cheat.bond != null ? st.cheat.bond : r() < p;
    return { heroine: D.HEROINES.find((x) => x.k === k), bonded: st.bonded, p };
  }

  // 分かれ道に出る2つの選択肢。基本は safe と risk で、左右それぞれが forkRare の確率で珍しい選択肢に入れ替わる
  // 封印の扉は、レア・限定のダンジョンを通ってきた冒険でだけ出る
  function forkOpen(st, n) {
    if (st.forkOpts[n]) return st.forkOpts[n];
    const r = st.rng, c = st.cheat['fork' + n];
    const a = r(), b = r(), pa = r(), pb = r(); // 入れ替わっても入れ替わらなくても、乱数は同じ回数だけ使う
    let opts = ['safe', 'risk'];
    if (Array.isArray(c)) opts = c.slice(0, 2); // 確認用: 選択肢を指定する
    else if (!st.novice) {
      // 星見の丘は、星降る高原をまだ通っていないときだけ出る(同じ高原には2度行けないため)
      const pool = n === 1 ? ['desert', 'dragon'].concat(st.visited.indexOf('star') < 0 ? ['star'] : []) : ['arena', 'smith'].concat(st.visited.length ? ['seal'] : []);
      // 入れ替わる確率は forkRare × 重みの平均。重み1の道の出やすさは変えずに、重みを付けた道だけ出やすくなる
      const wOf = (k) => T.forkW[k] || 1;
      const draw = (list, hit, roll) => {
        const sum = list.reduce((x, k) => x + wOf(k), 0);
        if (!list.length || hit >= T.forkRare * sum / list.length) return null;
        let x = roll * sum;
        for (let i = 0; i < list.length; i++) { x -= wOf(list[i]); if (x < 0) return list[i]; }
        return list[list.length - 1];
      };
      const left = draw(pool, a, pa);
      const right = draw(pool.filter((x) => x !== left), b, pb);
      if (left) opts[0] = left;
      if (right) opts[1] = right;
    }
    st.forkOpts[n] = opts;
    return opts;
  }

  // 封印の扉の奥にいる隠しボス。通ってきたダンジョンで決まる
  function sealBoss(st) {
    return D.SEAL_BOSS[st.visited.indexOf('dragon') >= 0 ? 'dragon' : st.visited.indexOf('desert') >= 0 ? 'desert' : 'other'];
  }

  function fork(st, n, choice) {
    const opts = forkOpen(st, n);
    if (opts.indexOf(choice) < 0) choice = opts[0];
    st.forks[n] = choice;
    const res = { n, choice, kind: D.FORKS[n].opts[choice].kind, success: true, add: null, battle: null, weapon: null };
    if (n === 1) {
      // safe(仲間が加わりやすい)と risk(次の章でSSRとURが出やすい、宝箱が良くなる)は、st.forks[1] を見て各所で効く
      if (choice === 'desert') st.route[3] = 'desert';
      else if (choice === 'dragon') st.route[4] = 'dragon';
      else if (choice === 'star') { st.starHill = true; res.add = { luk: T.starLuk }; }
    } else if (choice === 'safe') res.add = { hp: T.fork2Safe, def: T.fork2Safe };
    else if (choice === 'risk') {
      res.success = st.cheat.altar != null ? st.cheat.altar : st.rng() < T.fork2P;
      if (res.success) { res.add = {}; KEYS.forEach((k) => { res.add[k] = T.fork2Risk; }); }
    } else if (choice === 'arena' || choice === 'seal') {
      // スピンの回数を使わない一戦。負けても失うものはない(中ボスの勝ち負けには数えない)
      const k = choice === 'arena' ? T.arenaK : T.sealK, m = T.mid[3];
      const b = resolveBattle(st, fitBoss(st, { final: false, hp: Math.round(m.hp * k), atk: Math.round(m.atk * k) }, st.cheat.side), st.cheat.side);
      b.key = choice === 'arena' ? D.ARENA_BOSS : sealBoss(st);
      b.name = D.MONSTERS[b.key];
      res.battle = b; res.success = b.win;
      st.side = { k: choice, win: b.win, boss: b.key };
      if (b.win) {
        if (choice === 'arena') res.add = { atk: T.arenaAdd, spd: T.arenaAdd };
        else { res.add = {}; KEYS.forEach((x) => { res.add[x] = T.sealAdd; }); }
      }
    } else if (choice === 'smith') {
      // 武器を、同じ種類(剣は剣、弓は弓)の1段上のレア度に打ち直す。
      // 1段上に同じ種類の武器がないときは、別の種類には変えず、今の武器のまま1段上の強さに鍛える(名前に「・改」が付く)
      const w = st.weapon, roll = st.rng();
      res.add = { def: T.smithDef };
      st.smith = true;
      if (w && w.tier < 5) {
        const t = w.tier + 1, same = [], gain = D.WEAPON_BONUS[t] - w.bonus;
        D.WEAPONS[t].forEach((x, i) => { if (x.type === w.type) same.push(i); });
        st.stats[w.stat] += gain;
        if (same.length) st.weapon = mkWeapon(t, same[Math.floor(roll * same.length)]);
        else st.weapon = Object.assign({}, w, { tier: t, name: w.name + D.WEAPON_FORGED, bonus: D.WEAPON_BONUS[t], forged: true });
        res.weapon = { prev: w, now: st.weapon, gain, forged: !same.length };
      } else {
        const k = w ? w.stat : 'atk';
        res.add[k] = (res.add[k] || 0) + T.smithMax;
      }
    }
    if (res.add) addStats(st, res.add);
    return res;
  }

  // オリパ: 倍率を掛ける。ms: スターごとの倍率(整数)。8つの能力すべてに掛けるので、総合もちょうどその積の倍になる
  function applyMul(st, ms, at) {
    const before = total(st);
    const m = ms.reduce((a, b) => a * b, 1);
    KEYS.forEach((k) => { st.stats[k] *= m; });
    st.muls = (st.muls || []).concat(ms);
    st.mulLog = (st.mulLog || []).concat([{ at, ms: ms.slice(), m }]);
    return { m, ms: ms.slice(), before, after: total(st), at };
  }

  function finalBattle(st, which) {
    const preTotal = total(st);
    const boss = Object.assign({ final: true }, which === 'maou' ? T.maou : T.god);
    const res = resolveBattle(st, fitBoss(st, boss, st.cheat[which]), st.cheat[which], st.cheat.rise ? st.cheat.rise[which] || 0 : 0);
    st[which] = { p: res.p, win: res.win, dead: res.dead, hpRatio: res.hpRatio, bossRatio: res.bossRatio, miracle: res.miracle };
    if (which === 'maou') st.ex = st.cheat.ex != null ? res.win && st.cheat.ex : res.win && res.hpRatio >= T.exHp;
    if (which === 'maou' && res.win) res.up = bossUp(st, T.maouUp, 9); // 魔王を倒したときの成長(魔界に進む人は、このあとの5回と邪神戦に効く)
    // オリパ: 魔王・邪神を倒したときの倍率(成長のあとに掛ける)。cheat.maouMul / cheat.godMul: スターごとの倍率の配列
    const bm = st.cheat[which + 'Mul'];
    if (res.win && Array.isArray(bm) && bm.length) res.mul = applyMul(st, bm, which);
    res.preTotal = preTotal;
    res.key = which === 'maou' ? 'maou' : 'kyFirstName';
    res.name = D.MONSTERS[res.key];
    return res;
  }

  // オリパ: 結婚の祝福。結婚して終わる冒険(魔王を倒して結ばれる / 真の結末で結ばれる)では、最後に全能力が cheat.wedAdd ずつ伸びる
  function wedding(st) {
    const w = st.cheat.wedAdd;
    if (!w || st.lost || !st.bonded) return null;
    const ok = st.god ? st.god.win : !!(st.maou && st.maou.win);
    if (!ok || st.wed) return null;
    const before = total(st);
    KEYS.forEach((k) => { st.stats[k] += w; });
    st.wed = { add: w, before, after: total(st) };
    return st.wed;
  }

  function finish(st) {
    const s = st.stats, tot = total(st);
    const m = st.maou || { win: false, dead: true, p: 0, bossRatio: 1 }; // 中ボスに倒されて終わった冒険は、魔王と戦っていない
    let ending;
    // 結末(14種)。魔王を倒して結婚しなかったときは、竜の谷を通った → 仲間が3人 → 素性がC・UC、の順に見る
    if (st.lost) ending = 'lost';
    else if (st.god) ending = st.god.win ? 'true' : 'abyss';
    else if (m.win) ending = st.bonded ? 'wed_' + st.heroine : st.visited.indexOf('dragon') >= 0 ? 'dragon' : st.allies.length >= 3 ? 'party' : st.origin.tier <= 1 ? 'underdog' : 'victory';
    else if (!m.dead) ending = 'home';
    else if (st.allies.length >= 2) ending = 'rescued';
    else if (st.midLosses >= 2) ending = (st.cheat.legacy != null ? st.cheat.legacy : st.rng() < T.legacyP) ? 'legacy' : 'fallen';
    else ending = 'defeat';
    let spouse = null;
    if (ending.indexOf('wed_') === 0 || (ending === 'true' && st.bonded)) spouse = st.heroine;

    const sorted = KEYS.slice().sort((a, b) => s[b] - s[a]);
    const top = sorted[0], topV = s[top];
    const others = (tot - topV) / 7;
    const reelsN = st.spinNo * 8;
    const g = st.chGain;
    const t = {};
    t.true = ending === 'true';
    t.abyss = ending === 'abyss';
    t.slayer = m.win;
    t.legend = m.win && tot >= T.legendTotal;
    t.unbeaten = m.win && st.midWins === 4;
    t.thinice = m.win && m.p < T.thinP;
    t.near = !m.win && m.bossRatio <= T.nearRatio;
    t.fallen = !m.win && m.dead && ending !== 'rescued';
    t.rescued = ending === 'rescued'; // 仲間に担ぎ出されて生き延びたので、「魔王城に散る」は付けない
    t.halfway = !m.win && st.midLosses >= 2;
    t.home = !m.win && !m.dead;
    KEYS.forEach((k) => { t['s_' + k] = top === k && topV >= T.sTop; });
    t.allround = s[sorted[7]] >= T.allroundMin;
    t.oneskill = topV >= others * T.oneskillRatio;
    t.magicsword = s.atk >= T.dualMin && s.mag >= T.dualMin;
    t.paladin = s.hp >= T.dualMin && s.def >= T.dualMin;
    t.rainbow3 = st.counts[5] >= T.rainbowMin;
    t.gold8 = st.counts[4] >= T.goldMin;
    t.rushmax = st.rushBest >= T.rushMax;
    t.bloom = !!st.flags.bloom;
    t.freeze = !!st.flags.freeze;
    t.grayroad = st.counts[0] >= reelsN * T.grayShare;
    t.latebloom = g[4] >= ((g[0] + g[1] + g[2] + g[3]) / 4) * T.lateRatio;
    t.talent6 = st.talent === 6;
    t.talent1win = st.talent === 1 && m.win;
    t.c_win = st.origin.tier === 0 && m.win;
    t.bonds = st.allies.length >= 3;
    t.solo = m.win && st.allies.length === 0;
    t.dragon = st.allies.indexOf('dragonkin') >= 0;
    t.holysword = st.chests.indexOf(5) >= 0 || !!(st.weapon && st.weapon.tier === 5);
    t.hinoki = m.win && st.weapon && st.weapon.tier === 0;
    t.treasure = st.chests.length >= 3 && st.chests.every((x) => x >= 3);
    t.w_childhood = spouse === 'childhood';
    t.w_princess = spouse === 'princess';
    t.w_demon = spouse === 'demon';
    t.thorn = st.forks[1] === 'risk' && st.forks[2] === 'risk';
    t.steady = st.forks[1] === 'safe' && st.forks[2] === 'safe';

    const rate = B.TITLE_RATE || {};
    const order = D.TITLES.map((x, i) => ({ k: x.k, name: x.name, i, rate: rate[x.k] != null ? rate[x.k] : 100 }));
    const earned = order.filter((x) => t[x.k]).sort((a, b) => a.rate - b.rate || a.i - b.i);
    const list = earned;
    return {
      name: st.name, ending, lost: st.lost || null, spouse, total: tot, talent: st.talent, origin: st.origin.k,
      job: D.JOBS[top], stats: Object.assign({}, s),
      titles: list.map((x) => x.k), main: list[0], subs: list.slice(1, 4),
      allies: st.allies.slice(), startAlly: st.startAlly, declined: st.declined.slice(), reunions: st.reunions, reunionJoins: st.reunionJoins, kira: { seen: st.kiraSeen, beaten: st.kiraBeaten }, weapon: st.weapon, items: st.items.slice(), heroine: st.heroine, bonded: st.bonded,
      forks: Object.assign({}, st.forks), forkOpts: Object.assign({}, st.forkOpts), route: Object.assign({}, st.route), visited: st.visited.slice(), side: st.side, smith: st.smith,
      midWins: st.midWins, counts: st.counts.slice(), rushBest: st.rushBest,
      maou: st.maou, god: st.god, ex: st.ex, spins: st.spinNo, bonusSpins: st.bonusSpins.reduce((x, y) => x + y, 0), replays: st.replays, pats: Object.assign({}, st.pats), pushes: st.pushN || 0, multi: st.multi || 0, stars: st.stars || 0, bossUp: Object.assign({ n: 0, sum: 0 }, st.bossUp), seed: st.seed,
    };
  }

  // 画面なしで1回分を最後まで進める(確率の検証用)
  function autoRun(opts, policy, before) {
    const st = createRun(opts);
    for (;;) {
      const ch = enterChapter(st);
      if (ch.id === 1) allyCheck(st, true); // 旅立ちの出会い(最初のスロットを回す前)
      for (let i = 0; i < ch.spins + st.bonusSpins[st.ch]; i++) spin(st); // リプレイが出ると、その章の回数が増える
      const list = plan(st);
      for (let j = 0; j < list.length; j++) {
        const ev = list[j];
        if (before && before(ev, st) === 'stop') return st;
        if (ev === 'boss') { midBoss(st); if (st.lost) break; }
        else if (ev === 'chest') chest(st);
        else if (ev === 'ally') allyCheck(st);
        else if (ev === 'heroine') heroineMeet(st);
        else if (ev === 'fork1' || ev === 'fork2') {
          // 分かれ道は、出た2つの選択肢を半々で選ぶ
          const n = ev === 'fork1' ? 1 : 2, o = forkOpen(st, n);
          fork(st, n, policy ? policy(st, n, o) : o[st.rng() < 0.5 ? 0 : 1]);
        }
        else if (ev === 'maou') finalBattle(st, 'maou');
        else if (ev === 'god') finalBattle(st, 'god');
      }
      if (st.lost || ch.id === 6 || (ch.id === 5 && !st.ex)) break;
      st.ch++;
    }
    st.result = finish(st);
    return st;
  }

  const titleCond = (k) => {
    const x = D.TITLES.find((y) => y.k === k);
    const v = Object.assign({}, T, { grayPct: Math.round(T.grayShare * 100) });
    return x.cond.replace(/\{(\w+)\}/g, (_, n) => v[n]);
  };

  return { T, KEYS, PLAN, plan, enterChapter, forkOpen, sealBoss, createRun, mkWeapon, originWeights, spin, spinsLeft, findPatterns, spinWeights, midBoss, chest, allyCheck, heroineMeet, fork, finalBattle, wedding, finish, autoRun, total, chapter, titleCond, heroCombat, simBattle, mulberry32, pickW, resolveBattle, addStats, findPatternsRaw: findPatterns, ROWS, SQUARES, RECTS };
});
