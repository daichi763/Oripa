/* ドパドパクエスト for オリパ: 進行(スロットの見せ方、イベント、戦闘、結末)。
 * 冒険の中身は、サーバーから受け取ったポイント数と種から oripa.js が組み立てた筋書きのとおりに進む。
 * お客様が操作できるのは「Push!!」だけ(結果には影響しない)。ほかは自動で進む */
(function () {
  const D = window.DQ_DATA, E = window.DQ_ENGINE, A = window.DQ_AUDIO, S = window.DQ_SCENE, U = window.DQ_UI, FX = window.DQ_FX, CARD = window.DQ_CARD, O = window.DQ_ORIPA, NET = window.DQ_NET;
  const $ = U.$;
  const CANCEL = { cancel: true };
  const P = { run: null, plan: null, draw: null, k: 0, gen: 0, tap: null, pick: null, streak: 0, mobs: [], ff: false, auto: false, unlocked: false, pendingBgm: null, result: null };
  const now = () => performance.now();
  const RNAME = D.RARITY.map((r) => r.name);
  const SNAME = {};
  D.STATS.forEach((s) => { SNAME[s.k] = s.name; });
  const EDGE = ['', '', '', '#ff5a4d', '#ffc93c', '#ffffff'];

  // ---- 記録: 店頭のモニターでは、端末ごとの記録と図鑑は持たない ----
  function mark() { return false; }

  // ---- 音(自動進行中は鳴らさない) ----
  function sfx(n) { if (P.unlocked && !U.instant) A.sfx(n); }
  function jingle(n) { if (P.unlocked && !U.instant) A.jingle(n); }
  function bgm(n) { if (!P.unlocked) { P.pendingBgm = n; return; } if (n) A.bgm(n); else A.stopBgm(0.2); }
  function chapterBgm(ch) { return ch.id <= 2 ? 'field1' : ch.id <= 4 ? 'field2' : ch.id === 5 ? 'castle' : 'abyss'; }
  // 道中で鳴っている曲。中ボス戦・闘技場・隠しボスでも、この曲をそのまま流す(魔王戦はダンジョンの曲、邪神戦は魔界の曲)
  function walkBgm(run, ch) { return run.rush > 0 ? 'rush' : chapterBgm(ch); }

  // ---- 待ち合わせ。冒険をやり直したら、進行中の処理は CANCEL で止まる ----
  // 待ち時間はすべてここを通る。倍速(U.speed)のときは、同じ倍率で短くなる
  function sleep(ms) {
    const g = P.gen;
    if (U.instant) return Promise.resolve().then(() => { if (g !== P.gen) throw CANCEL; });
    return new Promise((res, rej) => setTimeout(() => (g === P.gen ? res() : rej(CANCEL)), ms / U.speed));
  }
  // 元のゲームでは「ms たつか、タップで進む」だった。オリパではタップで飛ばせない(お客様の操作は Push!! だけ)
  // タップで先へ進めていた元のゲームに近い長さにするため、min(タップで飛ばせるまでの時間)がある待ちは短めにする
  function pause(ms, min) { return sleep(min != null ? Math.max(min, ms * 0.55) : ms); }
  // 元のゲームでは「タップを待つ」だった。オリパでは、少し見せてから自動で進む
  const AUTO_MS = 700;
  function waitTap(min) { return sleep(Math.max(AUTO_MS, (min || 0) + 250)); }
  // Push!!: タップ(クリック)を待つ。押されなくても maxMs で進む(結果は変わらない)
  function waitPush(min, maxMs) {
    const g = P.gen;
    if (U.instant) return sleep(0);
    return new Promise((res, rej) => {
      const t0 = now();
      let done = false, tm = 0;
      const fin = () => { if (done) return; done = true; clearTimeout(tm); if (P.tap === h) P.tap = null; if (g === P.gen) res(); else rej(CANCEL); };
      const h = () => { if (now() - t0 >= (min || 0) / U.speed) fin(); };
      tm = setTimeout(fin, maxMs / U.speed);
      P.tap = h;
    });
  }
  function later(ms, fn) {
    const g = P.gen;
    if (U.instant) { fn(); return; }
    setTimeout(() => { if (g === P.gen) fn(); }, ms / U.speed);
  }
  function unlock() {
    A.unlock();
    if (P.unlocked) return;
    P.unlocked = true;
    if (P.pendingBgm) A.bgm(P.pendingBgm);
  }
  function onTap() {
    unlock();
    if (P.tap) { U.press(); P.tap(); }
  }
  function launch(p) {
    p.catch((e) => {
      if (e === CANCEL) return;
      console.error(e);
      U.toast('エラーが起きました。待機画面に戻ります');
      if (NET) NET.report(P.draw, 'error', String(e && e.message || e));
      if (window.DQ_EMBED) window.DQ_EMBED.error(e); else setTimeout(showIdle, 2500);
    });
  }
  const spinsLeft = (run) => E.spinsLeft(run); // リプレイで増えたぶんを含む
  // 揃い役の格(演出の強さ)
  const PAT_LV = { three: 0, four: 1, row: 2, square: 2, six: 3, rect: 3, all: 4 };
  function patLv(h) {
    if (h.one) return h.shape === 'four' ? 0 : h.count >= 6 ? 2 : 1; // UCの役は軽く見せる(4つはリーチなし)
    if (h.shape === 'full') return h.bonus >= E.T.pushMin ? 3 : 2;
    if (h.shape === 'straight') return 3;
    return Math.max(PAT_LV[h.shape], h.bonus >= E.T.pushMin ? 2 : 0); // 大きく伸びる役は、少なくとも形の役と同じ強さで見せる
  }
  // 宝箱の昇格で、何段ぶん下の箱に見せておくか(見せ方だけ。中身は見つけた時点で決まっている)
  function chestSteps(tier) {
    const r = Math.random();
    if (tier <= 0) return 0;
    if (tier === 1) return r < 0.3 ? 1 : 0;
    if (tier === 2) return r < 0.35 ? 0 : r < 0.75 ? 1 : 2;
    if (tier === 3) return r < 0.2 ? 0 : r < 0.6 ? 1 : 2;
    return r < 0.3 ? 1 : r < 0.7 ? 2 : 3; // SSR・UR は、必ず下の箱から上がるところを見せる
  }
  const shuffle = (a) => { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); const t = b[i]; b[i] = b[j]; b[j] = t; } return b; };

  // 大きな文字(U.word)で出す文字のすべて
  const BIG_WORDS = 'CUSRの素性覚醒RUSH全開花レベルアップボス撃破魔王討伐魔界の門真の結末封印撃破闘技場制覇不屈の魂結婚の祝福×0123456789' +
    Object.keys(D.FORKS).map((n) => Object.keys(D.FORKS[n].opts).map((k) => D.FORKS[n].opts[k].name).join('')).join('');

  // ---- 待機画面 ----
  // 次の1回(サーバーが記録した結果)が届くと「冒険スタート」のボタンが出る。店員が押して始める(押したときに音も出せるようになる)
  function showIdle() {
    P.gen++; P.tap = null; P.pick = null; P.run = null; P.plan = null; P.draw = null;
    U.instant = false;
    $('result').hidden = true; U.getHide(); U.hpHide(); U.rateHide(); U.black(false); U.frost(false); U.rush(false); U.omen(0); U.chap(''); U.push(false); U.rise(false); U.route(1); U.route(2); S.rate(1);
    FX.clear(); A.reelLoop(false);
    U.pane('title');
    S.clearEnemy(); S.clearProp(); S.setParty([]); S.setAura(-1); S.setRush(false); S.setHeroVisible(true);
    S.setBg('bg_grass', true); S.heroBase('walk'); S.setWalking(true);
    A.rewindBgm(['title']);
    bgm('title');
    if (NET) NET.idle(true);
  }
  // サーバーから次の1回の知らせが来たら、待機画面の表示を変える(NET が呼ぶ)
  function idleShow(st) {
    const box = $('ttState'), btn = $('ttStart');
    box.dataset.state = st.state;
    $('ttMsg').textContent = st.msg || '';
    if (st.draw) {
      btn.hidden = false;
      $('ttNo').textContent = 'No.' + st.draw.id + (st.draw.status === 'playing' ? '(もう一度、最初から見せる)' : '');
      P.next = st.draw;
    } else { btn.hidden = true; P.next = null; }
  }

  // ---- 冒険の開始から結末まで ----
  // draw: サーバーが記録した1回 { id, points, seed, prize: { name, image } }
  async function startRun(draw) {
    P.gen++; P.tap = null; P.pick = null;
    if (NET) NET.idle(false);
    P.auto = false; P.ff = false; U.instant = false;
    // 筋書き: 同じポイント数と種からは、いつも同じ冒険になる(開き直しても同じ演出)
    const plan = O.plan(draw.points, draw.seed);
    P.draw = draw; P.plan = plan; P.k = 0;
    const run = P.run = E.createRun({ seed: plan.seed, cheat: plan.cheat });
    if (draw.prize && draw.prize.image) { const im = new Image(); im.src = draw.prize.image; } // 景品の画像を、冒険のあいだに読み込んでおく
    P.streak = 0; P.result = null;
    A.rewindBgm(['title', 'dungeon', 'rush', 'abyss']); // 新しい冒険では、曲を頭から(鳴っている最中の曲はそのまま。冒険の中では、止めた所の続きから鳴る)

    $('result').hidden = true; U.getHide(); U.hpHide(); U.rateHide(); U.black(false); U.frost(false); U.rush(false, ''); U.omen(0); U.push(false); U.rise(false); U.route(1); U.route(2); S.rate(1);
    FX.clear(); A.reelLoop(false);
    S.clearEnemy(); S.clearProp(); S.setParty([]); S.setAura(-1); S.setRush(false); S.setHeroVisible(true);
    U.buildReels(run.stats, run.origin); U.equip(run); U.left('のこり', 30);

    await originSlot(run);
    U.pane('slot'); U.totalSet(E.total(run));
    S.setParty(run.allies); // 確認用に最初から仲間がいる始め方でも、上の画面に並べる
    S.setAura(run.weapon ? run.weapon.tier : -1);
    await intro(run);
    for (;;) {
      const ch = E.enterChapter(run);
      await chapterIntro(run, ch);
      if (ch.id === 1) await EVENTS.ally(run, ch, true); // 旅立ちの出会い(最初のスロットを回す前)
      // リプレイが成立すると、その章の回数(run.bonusSpins)が途中で増える
      for (let i = 0; i < ch.spins + run.bonusSpins[run.ch]; i++) await spinOnce(run, ch, i);
      P.ff = false; U.instant = !!P.auto;
      await sleep(380);
      S.clearEnemy(); U.reelsMark(null);
      const plan = E.plan(run);
      for (let j = 0; j < plan.length; j++) { await EVENTS[plan[j]](run, ch); if (run.lost) break; }
      if (run.lost || ch.id === 6 || (ch.id === 5 && !run.ex)) break;
      run.ch++;
    }
    const wed = E.wedding(run); // 結婚して終わる冒険は、最後に結婚の祝福(結末の場面で見せる)
    const r = E.finish(run);
    r.wedShow = wed;
    // 最後の総合は、受け取ったポイント数と必ず同じになる(oripa.js と tools/check.cjs で確かめている)。違ったら記録に残す
    if (r.total !== draw.points) { console.error('total mismatch', r.total, draw.points); if (NET) NET.report(draw, 'mismatch', r.total); }
    await ending(run, r);
    await showResult(run, r);
  }

  // 序章の場面: 王城で王様の前に立つ。素性スロットから王様のことばまで、この場面のまま進む
  function royalScene() {
    S.setBg('bg_royal', false); S.heroBase('idle'); S.setWalking(false);
    // 王様がもういるときは置き直さない(置き直すと、登場の動きがもう一度出てしまう)
    if (!S.propIs('npc_king')) S.setProp({ sheet: 'npc_king', frames: [0, 1], flip: true, x: 206 });
    U.chap('序章 王城');
  }

  // ---- 素性スロット(名前を決めたあと、旅立ちの前に1回だけ回す。結果は冒険の開始時にもう決まっている) ----
  async function originSlot(run) {
    if (U.instant) return;
    const o = run.origin, t = o.tier;
    royalScene();
    bgm('title');
    U.pane('origin'); U.originReset(run.name + 'は、どんな生まれの勇者だろう？');
    U.totalSet(0); U.left('のこり', 30);
    U.btn('回す', {});
    await sleep(1100);

    U.btn('止める'); sfx('spin');
    if (P.unlocked) A.reelLoop(true);
    const any = () => D.ORIGINS[Math.floor(Math.random() * D.ORIGINS.length)];
    const g = P.gen;
    const roll = setInterval(() => { if (g === P.gen) U.originRoll(any()); }, 85);
    try {
      const om = omenLevel(t);
      if (om) {
        await sleep(450);
        U.omen(om); U.edge(EDGE[om], 900, om === 5); S.effect('mark', { tier: om, dur: 700 });
        sfx(om >= 4 ? 'omen2' : 'omen1'); U.vibrate(om >= 4 ? [20, 40, 20] : 15);
      }
      await pause(1500, 350);
    } finally { clearInterval(roll); }
    A.reelLoop(false);

    // 赤以上は、止まる前にゆっくり送ってじらす。金と虹は、ときどき下の色で止まってから化ける
    if (t >= 3) {
      sfx('slow');
      for (let i = 0; i < (t >= 4 ? 5 : 3); i++) { U.originRoll(any()); sfx('select'); await sleep(190 + i * 45); }
    }
    if (t >= 4 && Math.random() < 0.4) {
      const low = D.ORIGINS.filter((x) => x.tier <= 1);
      U.originSet(low[Math.floor(Math.random() * low.length)], false); sfx('stop0');
      await sleep(520);
      U.originCrack(); sfx('revive');
      await sleep(430);
    }
    U.originSet(o, true); sfx('stop' + t); U.omen(0);
    U.originInfo(run, '');
    U.equip(run); U.syncStats(run.stats); U.total(E.total(run));
    U.originLead(run.name + 'は「' + o.name + '」として生まれた。');
    if (t === 3) { U.edge('#ff5a4d', 900); S.shake(2, 200); U.vibrate(20); }
    if (t >= 4) {
      const p = FX.at(U.$('ogReel'));
      FX.burst(p.x, p.y, 'coin', t === 5 ? 40 : 24); S.shake(4, 300); U.flash(t === 5 ? 450 : 300);
      U.edge(t === 5 ? '#ffffff' : '#ffc93c', 1300, t === 5); U.vibrate(t === 5 ? [60, 40, 60, 40, 140] : [30, 30, 60]);
      if (t === 5) { FX.burst(p.x, p.y, 'confetti', 60); FX.rain('confetti', 60); S.flash('#ffffff', 350); }
      U.word(RNAME[t] + 'の素性', o.name, t === 5 ? 'rb' : 'gold', 1400);
    }
    jingle(t === 5 ? 'j_rainbow' : 'j_origin');
    S.setAura(run.weapon ? run.weapon.tier : -1);
    U.btn('つぎへ', {});
    await waitTap(t >= 4 ? 2600 : 2000);
    sfx('ok');
  }

  async function intro(run) {
    royalScene();
    bgm('title');
    U.msg('王「勇者' + run.name + 'よ。魔王を討ち、世界に光を取り戻すのじゃ！」');
    U.btn('旅立つ', {});
    await waitTap(1300);
    sfx('ok');
    S.clearProp();
  }

  async function chapterIntro(run, ch) {
    P.mobs = shuffle(ch.mobs);
    S.clearEnemy(); S.clearProp();
    S.setBg(ch.bg, true); S.heroBase('walk'); S.setWalking(true);
    const head = ch.ex ? 'EX' : '第' + ch.id + '章';
    U.chap(head + ' ' + ch.name);
    bgm(run.rush > 0 ? 'rush' : chapterBgm(ch));
    U.btn('回す', {});
    U.left('のこり', spinsLeft(run));
    if (ch.dg) {
      // いつもの章が、レア・限定のダンジョンに差し替わった
      const only = ch.kind === 'only';
      U.banner(head + (only ? ' 選んだ道の先' : ' レアダンジョン'), ch.name);
      U.edge(only ? '#8cc4ff' : '#ffc93c', 1300); U.flash(260); U.vibrate([20, 40, 20]);
      sfx('chapter'); later(250, () => sfx('omen2'));
      U.msg((only ? ch.name + 'にたどり着いた。' : '道を外れた先に、' + ch.name + 'が広がっていた！ ') + ch.note);
      await pause(1900, 600);
      return;
    }
    U.banner(head, ch.name);
    sfx('chapter');
    U.msg(ch.ex ? '魔界に足を踏み入れた。空が赤黒く燃えている…' : ch.name + 'にたどり着いた。');
    await pause(1100, 350);
  }

  // ---- スロット1回 ----
  function omenLevel(max) {
    const r = Math.random();
    if (max === 5) return r < 0.3 ? 4 : 5;
    if (max === 4) return r < 0.1 ? 0 : r < 0.35 ? 3 : 4;
    if (max === 3) return r < 0.4 ? 0 : 3;
    return 0;
  }
  function stopReel(i, x, val) {
    U.reelStop(i, x.tier, x.gain, x.sym, x.mul);
    sfx(x.replay ? 'replay_stop' : 'stop' + x.tier);
    U.reelVal(i, val);
    if (U.instant || x.replay) return;
    if (x.tier >= 3) { S.shake(2, 140); U.vibrate(20); }
    if (x.tier >= 4) {
      const p = FX.at(U.reelEl(i));
      FX.burst(p.x, p.y, 'coin', x.tier === 5 ? 34 : 20);
      S.shake(4, 260); U.vibrate([30, 30, 60]);
    }
  }
  // UR(7)が止まったとき。スターはここを通らない(starIn / starHit で、文字を出さずに見せる)
  async function rainbowFx(i, x) {
    if (U.instant) return;
    const p = FX.at(U.reelEl(i));
    U.flash(450); U.edge('#ffffff', 1300, true);
    FX.burst(p.x, p.y, 'confetti', 60); FX.rain('confetti', 50);
    FX.burst(p.x, p.y, 'icon', 10, x.sym); // 止まった絵柄(7)が飛び散る
    S.flash('#ffffff', 350);
    jingle('j_rainbow');
    U.word(RNAME[5], SNAME[x.k] + ' +' + x.gain, 'rb', 1150);
    U.vibrate([60, 40, 60, 40, 140]);
    await pause(950, 450);
  }
  // スター: 文字は出さない。大きな星が上の画面のあたりから回りながら飛んできて、リールに落ちる(starIn)。
  // 落ちた所から星の形と虹色の光の筋が広がり、画面が揺れて、星が飛び散る(starHit)。伸びは、リールの「+○」と能力の数字で分かる
  function starSpot(i) {
    const ico = U.reelIco(i), p = FX.at(ico);
    return { x: p.x, y: p.y, size: ico.getBoundingClientRect().width || 32 };
  }
  async function starIn(i) {
    const p = starSpot(i), sz = FX.size(), MS = 480;
    sfx('star_in'); U.edge('#ffffff', 700, true); U.vibrate([15, 30, 15]);
    U.starDrop(p.x, p.y, p.size, sz.w * (p.x < sz.w / 2 ? 0.84 : 0.16), sz.h * 0.1, MS);
    await sleep(MS - 30);
  }
  async function starHit(i) {
    if (U.instant) return;
    const p = starSpot(i);
    sfx('star_hit'); jingle('j_rainbow');
    U.starBoom(p.x, p.y, p.size); U.rays(p.x, p.y, 1300, true);
    U.quake(380); U.flash(450); U.edge('#ffffff', 1400, true);
    S.flash('#ffffff', 350); S.shake(6, 450);
    FX.burst(p.x, p.y, 'icon', 14, D.SYM.god); FX.burst(p.x, p.y, 'spark', 26, '#fff3a8'); FX.burst(p.x, p.y, 'confetti', 44);
    FX.rain('icon', 12, D.SYM.god);
    U.vibrate([60, 40, 60, 40, 160]);
    await pause(1000, 450);
  }
  // フリーズ: 文字は出さない。画面が縁から凍りつき、回っているリールも上の画面の人物も止まる → ひびが2回入る → 砕けて氷のかけらが飛び散る
  async function freezeFx() {
    const sz = FX.size(), cx = sz.w / 2, cy = sz.h * 0.57;
    try {
      sfx('freeze'); U.frost('on'); S.rate(0); U.vibrate([220]);
      await sleep(1050);
      sfx('ice_crack'); U.frost('c1'); U.quake(140); U.vibrate(30);
      await sleep(430);
      sfx('ice_crack'); U.frost('c2'); U.quake(180); U.vibrate([30, 30, 30]);
      await sleep(330);
      sfx('ice_crack');
      await sleep(240);
    } finally { U.frost(false); S.rate(1); }
    sfx('ice_break'); U.flash(520); U.quake(520); U.edge('#bfe8ff', 1300);
    S.flash('#bfe8ff', 420); S.shake(7, 520);
    FX.burst(cx, cy, 'shard', 70);
    [[0.2, 0.3], [0.8, 0.3], [0.22, 0.78], [0.78, 0.78]].forEach((q) => FX.burst(sz.w * q[0], sz.h * q[1], 'shard', 22));
    FX.burst(cx, cy, 'spark', 30, '#eaffff');
    U.vibrate([80, 40, 80, 40, 200]);
    await pause(750, 350);
  }
  async function spinOnce(run, ch, i) {
    if (P.ff) U.instant = true;
    U.btn('回す', {});
    U.left('のこり', spinsLeft(run));
    await sleep(160);
    U.btn('止める');

    run.force = P.plan.spins[P.k++]; // 筋書きで決まっている、この回の8つのリール
    const res = E.spin(run);
    // 章の強敵は、その章の最後の回に出る(この回のリプレイで回数が増えたら、最後ではなくなる)
    const key = res.kira ? 'kirameki' : ch.elite && i === ch.spins + run.bonusSpins[run.ch] - 1 ? ch.elite : P.mobs[i % P.mobs.length];
    S.spawnEnemy(key);
    // 役・スター・きらめきスライムの伸びを除いた、リールが止まる前の値。役は成立したものがすべて付く(UCの役は、1つの能力だけが伸びる)
    const bonusOf = (k) => res.comboAll + res.combos.reduce((a, h) => a + (h.one === k ? h.bonus : 0), 0) + (res.star ? res.star.bonus : 0) + (res.kira ? res.kira.bonus : 0);
    const before = {};
    const statNow = (k) => (res.mul ? run.stats[k] / res.mul.m : run.stats[k]); // 倍率の回は、掛ける前の値から数える
    res.reels.forEach((x) => { before[x.k] = statNow(x.k) - x.gain - bonusOf(x.k); });
    let note = '';

    sfx('spin'); U.reelsStart();
    if (!U.instant && P.unlocked) A.reelLoop(true);
    // この回のリプレイで増えるぶんは、絵柄が止まって演出が出るまで見せない
    U.left('のこり', spinsLeft(run) - (res.replay ? res.replay.add : 0));

    if (res.kira) {
      sfx('kira'); U.banner('めったに会えない魔物', D.MONSTERS.kirameki); U.edge('#bfe8ff', 900);
      S.effect('sparkle', { tier: 5, x: 258, y: 140, dur: 800 });
      U.msg(D.MONSTERS.kirameki + 'が現れた！ ' + RNAME[E.T.kiraTier] + '以上が出れば倒せる！');
      await pause(800, 300);
    }

    if (res.special === 'freeze') {
      A.reelLoop(false); bgm(null);
      if (!U.instant) await freezeFx();
      if (!U.instant && P.unlocked) A.reelLoop(true);
      if (res.rush.ev === 'cont') bgm('rush'); // RUSHの途中で凍ったときは、ここで曲を戻す(突入のときは下で鳴らす)
    }
    if (res.rush.ev === 'enter') {
      sfx('rush_in'); U.rush(true, '覚醒RUSH'); S.setRush(true); A.rewindBgm(['rush']); bgm('rush'); // RUSHの曲は、突入のたびに頭から
      U.word('覚醒RUSH', RNAME[4] + 'と' + RNAME[5] + 'が出やすい', 'gold', 1200); U.flash(350); U.vibrate([40, 40, 80]);
      await pause(1000, 350);
    } else if (res.rush.ev === 'cont') {
      sfx('rush_cont'); U.rush(true, '覚醒RUSH ' + res.rush.len + '回目');
    } else if (res.rush.ev === 'end') {
      U.rush(false); S.setRush(false); sfx('rush_end'); bgm(chapterBgm(ch));
      note = 'RUSH終了。';
    }
    if (res.special === 'bloom') {
      sfx('bloom'); U.flash(300);
      U.word('全開花', 'すべて' + RNAME[2] + '以上', 'gold', 1000);
      await pause(850, 300);
    }

    const om = U.instant ? 0 : omenLevel(res.maxTier);
    if (om) {
      U.omen(om); U.edge(EDGE[om], 900, om === 5);
      S.effect('mark', { tier: om, dur: 700 });
      sfx(om >= 4 ? 'omen2' : 'omen1'); U.vibrate(om >= 4 ? [20, 40, 20] : 15);
    }

    // 止まる順番。4つ以上の役は、役のマスを後ろに回して最後の1つでリーチにする。それ以外は、いちばん良い色のリールを最後に回してじらす
    // 役がいくつか重なった回(res.combos は伸びの小さい順)。cb はいちばん伸びの大きい役、lead はリーチを見せる役(いちばん格の高い役。同じ格なら伸びの大きいほう)。
    // 演出の強さ(lv)は、いちばん格の高い役に合わせる。「Push!!」の回は、少なくとも形の役と同じ強さで見せる
    const cbs = res.combos, cb = cbs.length ? cbs[cbs.length - 1] : null;
    const lead = cbs.reduce((a, h) => (!a || patLv(h) >= patLv(a) ? h : a), null);
    const lv = cb ? Math.max(res.push ? 2 : 0, patLv(lead)) : -1;
    let order = [0, 1, 2, 3, 4, 5, 6, 7];
    let slowIdx = -1, reachIdx = -1;
    if (!U.instant && lv >= 1) {
      // ストレートは、いちばん上のレア度の絵柄が最後に止まる(cells はレア度の低い順)
      order = order.filter((i) => lead.cells.indexOf(i) < 0).concat(lead.cells);
      reachIdx = order[7];
    } else if (!U.instant && (res.maxTier >= 4 || (res.maxTier === 3 && Math.random() < 0.3))) {
      slowIdx = res.reels.findIndex((x) => !x.replay && x.tier === res.maxTier);
      order.splice(order.indexOf(slowIdx), 1); order.push(slowIdx);
    }
    if (res.mul) {
      // 倍率の回: 「×倍率」のスターを最後に止める(リーチやじらしは使わない)
      order = order.filter((i) => res.mul.cells.indexOf(i) < 0).concat(res.mul.cells);
      reachIdx = -1; slowIdx = -1;
    }
    const straightRun = !!cb && cb.shape === 'straight'; // ストレートの回は、UR とスターの1つずつの演出を省く(そろったあとの演出にまとめる)
    for (let n = 0; n < 8; n++) {
      const idx = order[n], x = res.reels[idx];
      const star = x.sym === D.SYM.god && !straightRun;
      await pause(n === 0 ? 380 : 150, 50);
      if (!U.instant) {
        if (idx === reachIdx) {
          // リーチ: そろいかけの絵柄が脈打ち、最後のリールだけがゆっくり回る
          U.reelsReach(lead.cells.filter((i) => i !== idx), idx); U.reelSlow(idx); A.reelLoop(false);
          if (res.push) await pushCut(run); // 大きい役: 最後の1つは止めずに待ち、ボタンを押すと開く
          else {
            sfx('reach');
            U.edge(lead.one ? '#5fe08a' : EDGE[Math.max(3, lead.tier)], 800, !lead.one && lead.tier === 5);
            await pause([0, 750, 1000, 1300, 1600][lv], 300);
          }
        } else if (idx === slowIdx) {
          U.reelSlow(idx); A.reelLoop(false); sfx('slow');
          await pause(x.tier >= 4 ? 900 : 600, 300);
        } else if (star) {
          // スターは、復活・昇格を挟まずに、星が飛んできて止まる
        } else if (x.tier >= 4 && Math.random() < 0.2) {
          // 復活: いったんグレーで止まってから化ける
          U.reelStop(idx, 0, 0); sfx('stop0');
          await sleep(380);
          U.reelCrack(idx); sfx('revive');
          await sleep(420);
        } else if (x.tier >= 3 && !x.replay && Math.random() < 0.22) {
          // 昇格: 2段下の色で止まってから上がる
          const ft = x.tier - 2;
          U.reelStop(idx, ft, D.RARITY[ft].max); sfx('stop' + ft);
          await sleep(260);
          U.reelCrack(idx); sfx('promote');
          await sleep(380);
        }
      }
      if (star && !U.instant) await starIn(idx);
      stopReel(idx, x, before[x.k] + x.gain);
      if (star && !x.mul) await starHit(idx); // 倍率のスターは、全部止まったあとに starMul でまとめて見せる
      else if (x.tier === 5 && !straightRun && !x.mul) await rainbowFx(idx, x);
    }
    A.reelLoop(false);

    // 役とスターの表示。伸び(「全能力 +○」。UCの役は「能力の名前 +○」)だけを出す(役の名前は出さない)。
    // 1つだけのときは絵柄を並べてその下に伸びを出し、いくつか重なったときは、伸びの小さい順に1行ずつ足して、最後に合計を出す
    const rows = [];
    const symAt = (c) => res.reels[c].sym, tierAt = (c) => res.reels[c].tier;
    if (res.star) {
      const cells = res.reels.map((x, k) => (x.sym === D.SYM.god ? k : -1)).filter((k) => k >= 0);
      rows.push({ cells, kind: 5, syms: cells.map(symAt), bonus: res.star.bonus });
    }
    cbs.forEach((h) => {
      // 並べる絵柄: フルハウスは2種類を出た数のとおりに、ストレートは8種類を順に、それ以外はそろった絵柄を数だけ
      const syms = h.shape === 'full' ? h.cells.slice().sort((a, b) => tierAt(b) - tierAt(a) || symAt(b) - symAt(a)).map(symAt) : h.shape === 'straight' ? h.kinds.slice() : h.cells.map(symAt);
      rows.push({ h, cells: h.cells, kind: h.tier, syms, bonus: h.bonus, one: h.one });
    });
    const boxLv = rows.length ? Math.max(lv, rows.length > 1 ? 1 : 0) : -1;
    let boxUntil = 0; // 役の表示が消える時刻(次の表示を重ねないために使う)
    const boxGone = async () => { if (!U.instant && boxUntil) await sleep(Math.max(0, boxUntil - 150 - Date.now())); };
    if (rows.length) {
      const big = lv >= 2, straight = !!cb && cb.shape === 'straight';
      const allSum = res.comboAll + (res.star ? res.star.bonus : 0);
      const kinds = !cb ? [D.SYM.god] : cb.shape === 'full' || straight ? cb.kinds : [symAt(cb.cells[0])];
      const STEP = 380;
      if (!U.instant && straight) {
        // ストレート: C から UR、リプレイ、スターへ、順に1つずつ光る
        for (let k = 0; k < 8; k++) { U.reelsMark(cb.cells.slice(0, k + 1), cb.tier, false); sfx(k === 6 ? 'replay_stop' : 'stop' + Math.min(k, 5)); await sleep(80); }
      }
      const last = rows[rows.length - 1];
      if (rows.length === 1) {
        boxUntil = Date.now() + U.combo(last.syms, 0, (last.one ? SNAME[last.one] : '全能力') + ' +' + last.bonus, boxLv);
      } else {
        // 重なった役: そのマスを光らせながら、1行ずつ出す
        boxUntil = Date.now() + U.comboList(rows.map((x) => ({ syms: x.syms, text: (x.one ? SNAME[x.one] + ' ' : '') + '+' + x.bonus })), '全能力 +' + allSum, boxLv, STEP);
        if (!U.instant) for (let k = 0; k < rows.length - 1; k++) { U.reelsMark(rows[k].cells, rows[k].kind, false); sfx('combo'); await sleep(STEP); }
      }
      // 枠で囲むのは、まとまった形の役だけ(ばらばらの3つ・4つと、ストレートは囲まない)
      if (!U.instant) U.reelsMark(last.cells, last.kind, !!cb && big && !straight && cb.shape !== 'three' && cb.shape !== 'four');
      sfx(lv >= 1 ? 'pattern' : 'combo');
      if (!U.instant && big) {
        const p = FX.at(U.$('reels')), cnt = lv >= 3 ? 26 : 14;
        kinds.forEach((k) => FX.burst(p.x, p.y, 'icon', Math.ceil(cnt / kinds.length), k));
        U.flash(lv >= 3 ? 400 : 250); S.shake(lv >= 3 ? 5 : 3, 300); U.vibrate([30, 30, 60]);
      }
      if (!U.instant && lv >= 3) {
        const cnt = lv === 4 ? 50 : 28;
        kinds.forEach((k) => FX.rain('icon', Math.ceil(cnt / kinds.length), k));
        U.edge('#ffc93c', 1300, lv === 4 || straight);
      }
      // 全部そろいとストレートは、文字を出さずに大きな演出で見せる
      if (lv === 4 || straight) { jingle('j_rainbow'); if (!U.instant) grandFx(kinds, lv === 4, straight || cb.tier === 5); }
    }
    if (res.mul) {
      // 倍率の回: まず倍率を掛ける前の数字を見せてから、倍率チャンスへ
      const pre = {}; D.STATS.forEach((s) => { pre[s.k] = run.stats[s.k] / res.mul.m; });
      U.syncStats(pre); U.total(res.mul.before, res.sum); U.omen(0);
    } else { U.syncStats(run.stats); U.total(res.total, res.sum); U.omen(0); }
    P.streak = res.maxTier >= 3 ? P.streak + 1 : 0;
    if (boxLv >= 1) await pause(cb && cb.shape === 'straight' ? 1700 : [0, 550, 900, 1300, 2300][boxLv], 300); // 全部そろいとストレートは、光の演出が終わるまで待つ
    // リプレイ: 絵柄が3つ以上出ると、この章で回せる回数(戦う敵の数)が増える
    const rp = res.replay;
    if (rp && rp.add) {
      await boxGone(); // 役の表示が消えてから出す
      if (!U.instant) {
        U.reelsMark(res.reels.map((x, i) => (x.replay ? i : -1)).filter((i) => i >= 0), D.SYM.replay, false);
        const p = FX.at(U.$('reels'));
        FX.burst(p.x, p.y, 'icon', 8 + rp.add * 4, D.SYM.replay); U.edge('#3ecbe8', 900); U.vibrate([20, 30, 40]);
      }
      sfx('replay');
      U.combo(D.SYM.replay, rp.count, 'この章の敵 +' + rp.add + '体', 2);
      U.left('のこり', spinsLeft(run), true);
      note += D.SYM_NAME[D.SYM.replay] + ' +' + rp.add + '回！ ';
      await pause(1000, 350);
    } else if (rows.length && res.kira && res.kira.beaten) {
      // きらめきスライムを倒す回に役が重なったら、役の表示が消えてから「レベルアップ」を出す(文字が重ならないように)
      await boxGone();
    }
    if (res.mul) { await boxGone(); await starMul(run, res); } // 役の表示が消えてから、スターの倍率
    attack(run, res, key, note);
    await (res.kira && res.kira.beaten ? pause(1000, 450) : sleep(240));
  }

  // ---- 倍率のスター ----
  // 倍率の回は、リールの1つに「×倍率」のスターが止まる。8つのリールが止まったあと、スターが光って、8つの能力がすべてその倍になる(総合も、ちょうどその倍)
  // スターが2つ以上(×2 と ×5 など)のときは、1つずつ光らせて倍率を見せ、最後に合わせた倍率で掛ける
  async function starMul(run, res) {
    const mu = res.mul, m = mu.m, cells = mu.cells, multi = cells.length > 1;
    for (let j = 0; j < cells.length; j++) {
      const i = cells[j], p = starSpot(i), mj = mu.ms[j];
      if (!U.instant) U.reelsMark(cells.slice(0, j + 1), 5, false);
      sfx('star_hit');
      if (!multi) jingle(m >= 5 ? 'j_rainbow' : 'j_levelup');
      U.edge('#ffffff', 1100, true); U.flash(320); U.quake(multi ? 300 : m >= 5 ? 600 : 380);
      S.flash('#ffffff', 300); S.shake(multi ? 4 : m >= 5 ? 7 : 4, 500);
      U.word('×' + mj, multi ? 'スター ' + (j + 1) + '個目' : 'スターの力で 総合が' + m + '倍！', 'rb', multi ? 1100 : 1700);
      if (!U.instant) {
        U.rays(p.x, p.y, 1300, true); U.starBoom(p.x, p.y, p.size);
        FX.burst(p.x, p.y, 'icon', 12, D.SYM.god); FX.burst(p.x, p.y, 'coin', multi ? 16 : m >= 5 ? 44 : 26);
      }
      U.vibrate([60, 40, 140]);
      await sleep(multi ? 1150 : 800);
    }
    if (multi) await mulTotalWord(mu.ms, m);
    else if (!U.instant && m >= 5) FX.rain('confetti', 70);
    U.syncStats(run.stats); U.total(mu.after, mu.after - mu.before);
    U.msg('スターの力で、総合が ' + m + '倍になった！ ' + U.fmt(mu.before) + ' → ' + U.fmt(mu.after));
    await sleep(1700);
    if (!U.instant) U.reelsMark(null);
  }
  // 2つ以上のスター: 「×2×5」から、合わせた倍率「×10」を大きく見せる
  async function mulTotalWord(ms, m) {
    jingle(m >= 5 ? 'j_rainbow' : 'j_levelup');
    U.word('×' + m, ms.map((x) => '×' + x).join(' ') + ' → 総合が' + m + '倍！', 'rb', 1800);
    U.edge('#ffffff', 1500, true); U.flash(450); U.quake(m >= 5 ? 650 : 420);
    S.flash('#ffffff', 400); S.shake(m >= 5 ? 7 : 5, 700);
    if (!U.instant) { const c = FX.size(); U.rays(c.w / 2, c.h * 0.45, 1800, true); FX.rain('coin', 30); if (m >= 5) FX.rain('confetti', 70); }
    U.vibrate([60, 40, 60, 40, 180]);
    await sleep(900);
  }
  // 魔王・邪神を倒したときの倍率: 冒険の画面にスターが降ってきて、1つずつ「×倍率」を見せてから、8つの能力をすべてその倍にする
  async function bossStars(run, mu, who) {
    const multi = mu.ms.length > 1, sc = $('sceneWrap');
    sfx('star_in'); U.msg('天から星が降ってきた…！');
    await pause(700, 300);
    for (let j = 0; j < mu.ms.length; j++) {
      const mj = mu.ms[j];
      const box = FX.at(sc), r = sc.getBoundingClientRect();
      const n = mu.ms.length, x = box.x + r.width * ((j + 1) / (n + 1) - 0.5) * 0.9, y = box.y - r.height * 0.05, size = Math.min(160, r.height * 0.32);
      if (!U.instant) { U.starDrop(x, y, size, x + (j % 2 ? 1 : -1) * r.width * 0.3, y - r.height * 0.7, 520); await sleep(500); U.starBoom(x, y, size); U.rays(x, y, 1300, true); FX.burst(x, y, 'icon', 14, D.SYM.god); FX.burst(x, y, 'coin', 18); }
      sfx('star_hit'); U.flash(300); U.quake(320); S.flash('#ffffff', 300); S.shake(4, 450);
      if (!multi) jingle(mu.m >= 5 ? 'j_rainbow' : 'j_levelup');
      U.word('×' + mj, multi ? 'スター ' + (j + 1) + '個目' : who + 'を倒した星の力で 総合が' + mu.m + '倍！', 'rb', multi ? 1100 : 1800);
      U.vibrate([60, 40, 140]);
      await sleep(multi ? 1150 : 900);
    }
    if (multi) await mulTotalWord(mu.ms, mu.m);
    else if (!U.instant && mu.m >= 5) FX.rain('confetti', 70);
    U.syncStats(run.stats); U.total(mu.after, mu.after - mu.before);
    U.msg('星の力で、総合が ' + mu.m + '倍になった！ ' + U.fmt(mu.before) + ' → ' + U.fmt(mu.after));
    await pause(2000, 900);
  }

  // 全部そろい・ストレートの演出: リールの中心から光の筋と輪が広がり、画面全体が揺れ、絵柄の花火が続けて上がる。
  // all は全部そろい(より長く、多く)。rainbow は光の筋を虹色にする
  function grandFx(kinds, all, rainbow) {
    const c = FX.at($('reels')), sz = FX.size();
    U.rays(c.x, c.y, all ? 2400 : 1700, rainbow);
    U.quake(all ? 700 : 420);
    S.flash('#ffffff', 450); S.shake(all ? 7 : 5, all ? 800 : 500);
    U.vibrate(all ? [60, 40, 60, 40, 60, 40, 200] : [40, 40, 40, 40, 120]);
    FX.rain('coin', all ? 40 : 18);
    if (all) FX.rain('confetti', 60);
    const n = all ? 7 : 4;
    for (let k = 0; k < n; k++) {
      later(160 + k * 210, () => {
        const x = sz.w * (0.14 + Math.random() * 0.72), y = sz.h * (0.2 + Math.random() * 0.5);
        FX.burst(x, y, 'icon', 9, kinds[Math.floor(Math.random() * kinds.length)]);
        FX.burst(x, y, 'spark', 16, '#fff3a8');
        sfx('coin');
      });
    }
  }
  // 「Push!!」: 大きい役が決まっている回は、最後のリールを止めずに待つ。ボタンが虹色になり、画面の真ん中に勇者か仲間の絵と「Push!!」の帯が入る。
  // 押すと最後のリールが止まって結果が開く(結果はもう決まっていて、見せ方だけ)。連打していても見えるように、出てから少しの間は押せない
  async function pushCut(run) {
    const cast = ['hero'].concat(run.allies);
    sfx('push'); U.vibrate([30, 40, 30, 40, 60]);
    U.push(true, cast[Math.floor(Math.random() * cast.length)]);
    U.btn('Push!!', { wait: true });
    await waitPush(550, 7000); // お客様が押すのを待つ。押されなくても7秒で開く(結果は同じ)
    U.push(false); U.btn('止める');
    sfx('push_go'); U.flash(260); S.shake(4, 240); U.vibrate(40);
    await sleep(140);
  }

  // スピンの結果に合わせた勇者の攻撃(見せるだけ)
  function attack(run, res, key, note) {
    const name = D.MONSTERS[key], t = res.maxTier, id = S.enemyId();
    const streak = P.streak >= 2 ? '【' + P.streak + '連続ヒット】' : '';
    if (res.kira && res.kira.beaten) {
      S.heroAttack(true); S.effect('special', { tier: 5, dur: 700 }); sfx('crit'); S.shake(4, 300);
      later(220, () => { if (S.enemyId() !== id) return; S.enemyHit(); S.enemyDie(); sfx('die'); });
      jingle('j_levelup'); U.flash(300); U.vibrate([40, 40, 100]);
      U.word('レベルアップ', '全能力 +' + res.kira.bonus, 'gold', 1200);
      if (!U.instant) { const p = FX.size(); FX.burst(p.w * 0.78, p.h * 0.17, 'coin', 26); }
      U.msg(note + name + 'を倒した！ 経験値を大量に得て、全能力 +' + res.kira.bonus + '！');
      return;
    }
    if (res.kira) {
      S.heroAttack(false); sfx('dodge');
      later(120, () => { if (S.enemyId() !== id) return; U.pop('enemy', 'にげた', 'miss'); S.enemyFlee(); });
      U.msg(note + name + 'は逃げ出した… 能力 +' + res.sum);
      return;
    }
    if (t === 0) {
      S.heroAttack(false); sfx('dodge');
      later(120, () => { if (S.enemyId() !== id) return; U.pop('enemy', 'ミス', 'miss'); S.enemyFlee(); });
      U.msg(note + name + 'に逃げられた… 能力 +' + res.sum);
      return;
    }
    const dmg = res.sum * 7 + t * 13;
    S.heroAttack(t >= 4);
    if (t <= 3) { S.effect('slash', { tier: t, dur: 300 }); sfx(t === 3 ? 'crit' : 'hit'); }
    else if (t === 4) { S.effect('magic', { tier: 4, dur: 520 }); sfx('magic'); }
    else { S.effect('special', { tier: 5, dur: 800 }); S.effect('magic', { tier: 5, dur: 800 }); sfx('special'); S.flash('#ffffff', 420); S.shake(6, 600); }
    later(t >= 4 ? 260 : 130, () => {
      if (S.enemyId() !== id) return;
      S.enemyHit(); S.enemyDie();
      if (t >= 3) S.shake(3, 200);
      U.pop('enemy', dmg, t === 5 ? 'rb' : t >= 3 ? 'big' : '');
      sfx('die');
    });
    const lead = t === 5 ? '必殺の一閃が天を裂いた！ ' : t === 4 ? '渾身の魔法剣！ ' : t === 3 ? '会心の一撃！ ' : '';
    U.msg(note + streak + lead + name + 'を倒した！ 能力 +' + res.sum);
  }

  // ---- 入手の表示 ----
  // 大きな文字(「ボス撃破」など)が残っていたら、消してから出す(文字は入手の画面より手前に出るので、重なると読めない)。
  // 消える動き(0.12秒)を待ったあと、念のため文字を完全に消してから入手の画面を出す(消えかけの文字が1コマ残らないように)。
  // min: 出てからこの時間は閉じられない(連打していても読めるように)。長めに見せる画面は、その間ボタンを暗くしておく
  const GET_MIN = 650, GET_HOLD = 900;
  async function showGet(o, min) {
    if (U.instant) return;
    if (U.wordOff()) { await sleep(140); U.wordOff(true); }
    min = min || GET_MIN;
    U.get(o);
    U.btn('つぎへ', {});
    await waitTap(Math.max(min, 1300));
    sfx('ok');
    U.getHide();
  }
  function refresh(run) {
    U.equip(run); U.syncStats(run.stats); U.total(E.total(run));
    S.setParty(run.allies); S.setAura(run.weapon ? run.weapon.tier : -1);
  }
  function resumeWalk(run, ch) {
    S.clearEnemy(); S.clearProp();
    S.setBg(ch.bg, true); S.heroBase('walk'); S.setWalking(true);
    bgm(run.rush > 0 ? 'rush' : chapterBgm(ch));
  }

  // ---- 戦闘 ----
  function playEntry(run, res, e) {
    const boss = D.MONSTERS[P.bossKey] || res.name;
    if (e.t === 'hero' || e.t === 'hero2') {
      S.heroAttack(!!e.crit);
      S.effect(e.magic ? 'magic' : 'slash', { tier: e.crit ? 4 : 2, dur: e.magic ? 420 : 300 });
      sfx(e.crit ? 'crit' : e.magic ? 'magic' : 'hit');
      later(130, () => {
        S.enemyHit(); U.pop('enemy', e.dmg, e.crit ? 'big' : ''); U.hpSet('enemy', e.bhp / res.bossHp);
        if (e.crit) { S.shake(4, 260); U.vibrate(30); }
      });
      U.msg(e.t === 'hero2' ? '素早くもう一撃！' : e.counter ? (e.crit ? '起き上がりざまに、会心の反撃！' : run.name + 'は起き上がりざまに反撃した！') : e.crit ? '会心の一撃！' : e.cheer ? '舞に力を得た一撃！' : run.name + (e.magic ? 'は魔法を放った！' : 'の攻撃！'));
    } else if (e.t === 'cheer') {
      // 踊り子: 舞って、勇者の次の一撃を強くする
      const a = D.ALLIES.find((x) => x.k === e.ally);
      S.allyAttack(e.i); S.effect('sparkle', { tier: 4, x: 144, y: 138, dur: 600 }); sfx('assist');
      U.pop('hero', 'パワーアップ', 'heal');
      U.msg(a.name + 'が' + a.act + '！ ' + run.name + 'に力がみなぎる！');
    } else if (e.t === 'ally' && e.miss) {
      // 獣人: 空振り
      const a = D.ALLIES.find((x) => x.k === e.ally);
      S.allyAttack(e.i); sfx('dodge');
      later(110, () => U.pop('enemy', 'ミス', 'miss'));
      U.msg(a.name + 'が' + a.act + '！ …空振り！');
    } else if (e.t === 'ally') {
      const a = D.ALLIES.find((x) => x.k === e.ally);
      S.allyAttack(e.i); S.effect('slash', { tier: e.big ? 4 : a.rare ? 3 : 1, dur: 280 }); sfx(e.big ? 'crit' : 'assist');
      later(110, () => { S.enemyHit(); U.pop('enemy', e.dmg, e.big ? 'big' : ''); U.hpSet('enemy', e.bhp / res.bossHp); if (e.big) { S.shake(4, 240); U.vibrate(30); } });
      U.msg(e.big ? a.name + 'の爪が深く入った！ 大当たりの一撃！' : a.name + 'が' + a.act + '！');
    } else if (e.t === 'heal') {
      S.allyAttack(e.i); S.effect('heal', { dur: 700 }); sfx('heal');
      U.pop('hero', '+' + e.heal, 'heal'); U.hpSet('hero', e.hp / res.maxHp);
      U.msg('僧侶が癒やしの祈りを捧げた！');
    } else if (e.t === 'dodge') {
      S.enemyAttack(); sfx('dodge');
      later(120, () => U.pop('hero', 'ミス', 'miss'));
      U.msg(boss + 'の攻撃をかわした！');
    } else if (e.t === 'boss') {
      S.enemyAttack();
      later(130, () => {
        S.heroHurt(); sfx('hurt'); S.shake(3, 220); U.vibrate(40);
        U.pop('hero', e.dmg, 'hurt'); U.hpSet('hero', e.hp / res.maxHp);
        if (e.lethal) { S.heroBase('down'); S.shake(6, 500); U.vibrate([80, 60, 160]); }
      });
      U.msg(e.lethal ? boss + 'の痛恨の一撃！ ' + run.name + 'は倒れた…' : boss + 'の攻撃！');
    } else if (e.t === 'revive') {
      sfx('revive'); S.flash(e.by === 'fairy' ? '#fff3a8' : '#bfe8ff', 500); S.effect('heal', { dur: 900 }); U.flash(400);
      if (e.by === 'fairy') S.allyAttack(e.i);
      U.hpSet('hero', e.hp / res.maxHp);
      U.msg((e.by === 'fairy' ? '妖精がまばゆい光を放った！ ' : '女神の涙が輝いた！ ') + run.name + 'は立ち上がった！');
    }
  }
  async function battle(run, res, o) {
    S.setWalking(false); S.clearEnemy(); S.clearProp();
    S.setBg(o.bg, false); S.heroBase('idle');
    bgm(o.bgm); P.bossBgm = o.bgm;
    P.bossKey = res.key;
    S.spawnEnemy(res.key, { scale: o.scale, boss: true });
    sfx(o.final ? 'dark' : 'appear');
    U.banner(o.label, res.name);
    U.msg(res.name + 'が立ちはだかる！');
    U.btn('たたかう', {});
    U.left('ラウンド', '-');
    await pause(1000, 450);

    // 勝率の代わりに「VS」のカットイン(結果は先に決まっているので、勝ち負けの見込みは出さない)
    sfx('drum'); U.msg(run.name + 'と' + res.name + '、決戦の時！'); U.vs(run.name, res.preTotal != null ? res.preTotal : E.total(run), res.name, o.label);
    U.edge(o.final ? '#b07bff' : '#ff5a4d', 1300); U.vibrate([20, 40, 20]);
    await sleep(1400);
    sfx('drum_end'); S.shake(3, 260); U.flash(220);
    U.vsGo('いざ、勝負！');
    U.msg('いざ、勝負！');
    U.btn('たたかう', {});
    await sleep(1000);

    U.rateHide(); U.hpShow(run.name, res.name); U.btn('こうげき');
    let round = 0, phase2 = false;
    let finished = false;
    for (let i = 0; i < res.log.length; i++) {
      const e = res.log[i];
      if (e.round !== round) { round = e.round; U.left('ラウンド', round + '/3'); }
      // 最終決戦で敵を倒す最後の一撃は、「とどめの一撃」で見せる
      if (o.final && res.win && !U.instant && i === res.log.length - 1 && e.bhp === 0 && e.dmg) { await finisher(run, e); finished = true; break; }
      if (e.t === 'revive' && e.by === 'rise') { await riseFx(run, res, e); continue; }
      playEntry(run, res, e);
      await pause(o.step, 170);
      if (o.key2 && !phase2 && e.bhp != null && e.bhp > 0 && e.bhp / res.bossHp <= 0.5) {
        phase2 = true;
        P.bossKey = o.key2;
        S.spawnEnemy(o.key2, { scale: o.scale, boss: true, instant: true });
        S.flash('#b07bff', 500); S.shake(5, 450); sfx('dark'); U.vibrate([60, 40, 60]);
        U.hpName('enemy', D.MONSTERS[o.key2]);
        U.msg(D.MONSTERS[o.key2] + 'が真の姿を現した！');
        await pause(900, 350);
      }
    }
    if (finished) {
      // とどめの一撃の中で、敵が倒れるところまで見せた
    } else if (res.win) {
      S.enemyHit(); S.enemyDie(); sfx('die'); U.hpSet('enemy', 0);
      S.shake(o.final ? 6 : 3, o.final ? 700 : 300); S.heroBase('win');
      if (o.final) U.flash(500);
    } else if (res.dead) {
      S.heroBase('down'); U.hpSet('hero', 0);
    }
    await sleep(finished ? 1300 : o.final ? 900 : 450);
    U.hpHide();
  }
  // とどめの一撃(魔王・邪神を倒す最後の一撃): 動きがスローになり、当たった瞬間に止まって画面にひびが入り、白く飛ぶ。
  // 最後の一撃が仲間の追撃なら、その仲間が決める
  async function finisher(run, e) {
    const ally = e.t === 'ally' ? D.ALLIES.find((x) => x.k === e.ally) : null;
    bgm(null);
    U.msg((ally ? ally.name : run.name) + 'の、とどめの一撃！');
    sfx('finish'); U.edge('#ffffff', 1500); U.vibrate([20, 60, 20, 60, 20]);
    S.rate(0.28);
    if (ally) S.allyAttack(e.i); else S.heroAttack(true);
    await sleep(ally ? 520 : 800);
    // 当たった瞬間: 時間が止まり、ひびが広がる
    S.rate(0); S.effect('crack', { real: true, dur: 1500 }); S.flash('#ffffff', 200);
    sfx('crit'); U.pop('enemy', e.dmg, 'rb'); U.hpSet('enemy', 0); U.vibrate(80);
    await sleep(620);
    // 白く飛ぶ
    S.rate(1); S.flash('#ffffff', 1100); U.flash(900); S.shake(7, 900);
    sfx('special'); S.enemyHit(); S.enemyDie(); S.heroBase('win'); U.vibrate([60, 40, 120]);
    later(350, () => sfx('die'));
  }

  // ボスを倒したときの成長(全能力 +○)。文と、能力の数字の更新。逆境ボーナスで増えたときは、そのことも文に出す。いちばん上の段階は金貨が降る
  const bossUpText = (up) => (up && up.add ? ' ' + (up.underdog ? '逆境ボーナスで' : '') + '全能力 +' + up.add + '！' : '');
  // later は、このあとの画面で手に入るアイテム。その伸びはまだ見せない(入手の画面のあとで数字に入る)
  function bossUpShow(run, up, later, div) {
    const shown = Object.assign({}, run.stats);
    if (div > 1) Object.keys(shown).forEach((k) => { shown[k] /= div; }); // このあとに倍率がかかるときは、掛ける前の数字を見せる
    (later || []).forEach((it) => { if (it) Object.keys(it.add).forEach((k) => { shown[k] -= it.add[k]; }); });
    U.syncStats(shown); U.total(Object.keys(shown).reduce((a, k) => a + shown[k], 0), up.add * 8);
    if (!U.instant && up.lv === 3) { U.flash(300); FX.rain('coin', 26); }
  }

  // ---- 章末のイベント ----
  // 仲間が加わったときに見せる、戦闘での働き
  const ALLY_NOTE = { heal: 'ボス戦でHPを回復してくれる。', cheer: 'ボス戦で舞を踊り、勇者の一撃を強くしてくれる。', wild: 'ボス戦の追撃は、大当たりの一撃か空振りか。', revive: 'ボス戦で倒れたとき蘇らせてくれて、すぐに反撃できる。' };
  const EVENTS = {
    async boss(run, ch) {
      const res = E.midBoss(run);
      await battle(run, res, { bg: ch.bossBg, bgm: walkBgm(run, ch), scale: 1, label: '中ボス', step: 520 });
      U.left('のこり', spinsLeft(run));
      if (res.win) {
        jingle('j_mid');
        U.msg(res.name + 'を倒した！' + bossUpText(res.up));
        if (!U.instant) { const p = FX.size(); FX.burst(p.w / 2, p.h * 0.2, 'spark', 30, '#ffe07a'); }
        const up = !!(res.up && res.up.add);
        if (up) { U.word('ボス撃破', '全能力 +' + res.up.add, 'gold', 1100); bossUpShow(run, res.up, [res.drop, res.gift]); }
        // 「ボス撃破」は、連打していても 0.7 秒は見せる。そのあとで、落としたアイテムの画面を出す(2つを同時に出さない)
        await pause(up ? 1300 : 1000, up ? 700 : 400);
        if (res.drop) {
          mark('items', res.drop.k);
          const sub = Object.keys(res.drop.add).map((k) => SNAME[k] + ' +' + res.drop.add[k]).join('　');
          jingle('j_chest');
          await showGet({ k: res.name + 'が落とした', ico: U.icoItem(res.drop.k, 112), name: res.drop.name, sub, note: res.drop.note || '' }, GET_HOLD);
        }
      } else if (res.end) {
        // オリパ: この中ボスに倒されて、冒険はここで終わる
        bgm(null); jingle('j_lose');
        S.flash('#000000', 600); U.edge('#ff5a4d', 1300);
        U.msg(res.name + 'の前に、' + run.name + 'は力尽きた…');
        await pause(2200);
        return;
      } else {
        jingle('j_lose');
        U.msg(res.dead ? res.name + 'に敗れた… それでも勇者は立ち上がり、旅を続ける。' : res.name + 'を倒しきれなかった… 先を急ごう。');
        U.btn('つぎへ', {});
        await pause(1800, 500);
      }
      if (res.gift) {
        // 特別な冒険: 勝っても負けても、決まったアイテムが手に入る
        const it = res.gift;
        mark('items', it.k);
        U.msg('戦いのあと、足もとに光るものを見つけた。');
        jingle('j_rainbow'); U.edge('#ffffff', 1300, true);
        await showGet({ k: '旅の途中で見つけた', ico: U.icoItem(it.k, 112), name: it.name, tier: 5, sub: Object.keys(it.add).map((k) => SNAME[k] + ' +' + it.add[k]).join('　'), note: 'さっそく身につけた。' }, GET_HOLD);
        U.msg(it.name + 'を手に入れた！');
        await pause(700, 250);
      }
      refresh(run);
      U.left('のこり', spinsLeft(run));
      resumeWalk(run, ch);
    },

    async chest(run) {
      const res = E.chest(run);
      if (res.gift) mark('items', res.gift.k); else mark('weapons', res.tier + '-' + res.idx);
      S.setWalking(false);
      // 宝箱の昇格: 見つけたときは、何段か下のレア度の箱に見えることがある。開ける前に箱が揺れ、光の色が上がるたびに箱が良くなる。
      // 中身は見つけた時点で決まっていて、見せ方だけ。どの箱も最後にもう一度揺れるので、どこで止まるかは開くまで分からない
      const from = res.tier - (U.instant ? 0 : chestSteps(res.tier));
      S.setProp({ sheet: 'chest', frame: from * 2, x: 204 });
      sfx('appear');
      U.msg('宝箱を見つけた！');
      U.btn('あける', {});
      await waitTap(300);
      if (!U.instant) {
        U.btn('あける', {});
        for (let t = from; ; t++) {
          U.msg(t === from ? '宝箱が、ガタガタと揺れだした…' : '宝箱の輝きが増した！ まだ揺れている…');
          S.propShake(480); S.effect('glow', { tier: t, dur: 520 }); sfx('chest_shake'); U.vibrate(15);
          await pause(480, 220);
          if (t === res.tier) break;
          S.propFrame((t + 1) * 2); S.effect('sparkle', { tier: t + 1, dur: 450 }); S.flash(S.TIER_COL[t + 1], 260); S.shake(2, 160);
          sfx('promote'); U.vibrate(25);
          if (t + 1 >= 4) U.edge(EDGE[t + 1], 700, t + 1 === 5);
          await pause(300, 150);
        }
      }
      sfx('chest_open'); S.propFrame(res.tier * 2 + 1);
      S.effect('sparkle', { tier: res.tier, dur: 650 });
      if (res.tier >= 4 && !U.instant) { U.flash(350); const p = FX.size(); FX.burst(p.w * 0.72, p.h * 0.2, 'coin', 30); S.shake(4, 300); U.vibrate([30, 30, 60]); }
      if (res.tier === 5) U.edge('#ffffff', 1300, true);
      await sleep(420);
      jingle(res.tier === 5 ? 'j_rainbow' : 'j_chest');
      if (res.gift) {
        // 特別な冒険: この宝箱からは、武器の代わりに決まったアイテムが出る
        const it = res.gift;
        await showGet({ k: RNAME[res.tier] + 'の宝箱', ico: U.icoItem(it.k, 128), name: it.name, tier: res.tier, sub: Object.keys(it.add).map((k) => SNAME[k] + ' +' + it.add[k]).join('　'), note: 'さっそく身につけた。' });
        U.msg(it.name + 'を手に入れた！');
        S.clearProp(); refresh(run); S.setWalking(true);
        await pause(500, 200);
        return;
      }
      const prev = res.prev;
      const note = res.equipped ? (prev ? prev.name + 'から持ち替えた。' : 'さっそく装備した。') : '今の' + run.weapon.name + (res.tier === run.weapon.tier ? 'と同じ強さだ。' : 'のほうが強い。') + 'しまっておこう。';
      await showGet({ k: RNAME[res.tier] + 'の宝箱', ico: U.icoWeapon(res.tier, res.idx, 128), name: res.name, tier: res.tier, sub: SNAME[res.stat] + ' +' + res.bonus, note });
      U.msg(res.equipped ? res.name + 'を装備した！' : res.name + 'を手に入れた。');
      S.clearProp(); refresh(run); S.setWalking(true);
      await pause(500, 200);
    },

    // start: 旅立ちの出会い(城を出て、最初のスロットを回す前)。仲間が3人そろったあとは、出会いは起きない
    async ally(run, ch, start) {
      const res = E.allyCheck(run, start);
      if (!res) return;
      const a = res.ally;
      S.setWalking(false);
      S.setProp({ sheet: a.sheet, frame: 1, flip: true, x: 204 });
      // 前に断られた相手がまた現れたときは「再会」の場面にする
      if (res.reunion) { U.banner('再会', a.name); U.edge('#8cc4ff', 900); sfx('appear'); }
      else if (a.rare) { U.banner('めずらしい出会い', a.name); U.edge('#ffc93c', 1000); sfx('omen1'); }
      else if (start) { U.banner('旅立ちの出会い', a.name); sfx('appear'); }
      else sfx('appear');
      U.msg(start ? '城を出てすぐ、' + a.name + 'がこちらを見ている。' : res.times >= 2 ? 'またしても' + a.name + 'と再会した！ これも何かの縁だろうか。' : res.reunion ? 'あの時の' + a.name + 'と、旅の先で再会した！' : a.name + 'がこちらを見ている。');
      U.btn('話しかける', {});
      await waitTap(300);
      sfx('select');
      U.msg(run.name + (res.reunion ? '「また会えたな。今度こそ、ともに魔王を討たないか」' : '「ともに魔王を討たないか」'));
      await pause(res.reunion ? 1200 : 900, 300);
      if (res.joined) {
        mark('allies', a.k);
        if (res.reunion) { U.msg(a.name + a.again); await pause(1500, 400); }
        jingle('j_join'); S.effect('sparkle', { tier: a.rare ? 4 : 1, dur: 700 });
        const note = ALLY_NOTE[a.fx] || (a.rare ? 'ボス戦で強力な追撃をしてくれる。' : 'ボス戦で追撃してくれる。');
        await showGet({ k: res.reunion ? '再会した仲間が加わった' : '仲間が加わった', ico: U.ico(a.sheet, 1, 0, 128), name: a.name, tier: a.rare ? 4 : null, sub: a.fx === 'revive' ? '戦闘ごとに一度だけ' : '魅力が高いほど援護しやすい', note });
        U.msg(res.reunion ? '再会した' + a.name + 'が、今度は仲間に加わった！' : a.name + 'が仲間に加わった！');
        S.clearProp(); refresh(run);
      } else {
        sfx('rush_end');
        U.msg(a.leave ? a.name + a.leave : res.reunion ? a.name + '「まだ、その時ではない」…そう言い残して、また去っていった。' : a.name + 'は静かに首を振り、去っていった…');
        S.propLeave();
        await pause(res.reunion ? 1400 : 1100, 350);
      }
      S.setWalking(true);
    },

    async heroine(run) {
      const res = E.heroineMeet(run), h = res.heroine;
      S.setWalking(false);
      S.setProp({ sheet: h.sheet, frames: [0, 1], flip: true, x: 196 });
      sfx('appear');
      U.msg(h.name + 'と出会った。');
      U.btn('話す', {});
      await waitTap(300);
      sfx('select');
      U.msg(h.name + h.line);
      U.btn('つぎへ', {});
      await waitTap(450);
      if (res.bonded) {
        S.propFrame(2); S.effect('hearts', { dur: 1500 }); jingle('j_join');
        U.msg(h.name + 'と心が通じ合った！ 魔王を倒したら、きっと…');
        U.equip(run);
      } else {
        sfx('ok');
        U.msg(h.name + 'はほほえんで、旅立つ勇者を見送った。');
      }
      await pause(1500, 450);
      S.propLeave();
      S.setWalking(true);
    },

    async fork1(run, ch) { await forkEvent(run, ch, 1); },
    async fork2(run, ch) { await forkEvent(run, ch, 2); },

    async maou(run) {
      const res = E.finalBattle(run, 'maou');
      bgm(null); U.rush(false); S.setRush(false);
      U.black(true); sfx('dark');
      await sleep(700);
      U.black(false);
      await battle(run, res, { bg: 'bg_throne', bgm: 'castle', scale: 2, label: '最終決戦', step: 640, final: true, key2: 'maou2' });
      U.left('のこり', 0);
      if (res.win) {
        bgm(null); jingle('j_maou');
        if (!U.instant) FX.rain('confetti', 110);
        U.word('魔王討伐', res.up && res.up.add ? '全能力 +' + res.up.add : '', 'gold', 1800); U.vibrate([80, 40, 80, 40, 200]);
        U.msg('ついに魔王を討ち果たした！' + bossUpText(res.up));
        if (res.up && res.up.add) bossUpShow(run, res.up, null, res.mul ? res.mul.m : 1);
        await pause(2400, 1000);
        if (res.mul) await bossStars(run, res.mul, '魔王');
        if (run.ex) {
          sfx('dark'); U.edge('#b07bff', 1600); S.flash('#3a0a5a', 800); S.shake(5, 900);
          U.word('魔界の門', '追加の冒険 +5回', 'dark', 1800);
          U.msg('…だが大地が裂け、魔界への門が開いた！');
          await pause(2200, 900);
        }
      } else {
        bgm(null); jingle('j_lose');
        U.msg(res.dead ? run.name + 'は魔王の前に力尽きた…' : '魔王を倒しきれなかった… ' + run.name + 'は撤退した。');
        await pause(1800, 700);
      }
    },

    async god(run) {
      const res = E.finalBattle(run, 'god');
      bgm(null); U.rush(false); S.setRush(false);
      U.black(true); sfx('dark');
      await sleep(700);
      U.black(false);
      await battle(run, res, { bg: 'bg_altar', bgm: 'abyss', scale: 2, label: '裏ボス', step: 640, final: true });
      U.left('のこり', 0);
      bgm(null);
      if (res.win) {
        jingle('j_true');
        if (!U.instant) { FX.rain('confetti', 160); FX.rain('coin', 40); }
        U.edge('#ffffff', 2200, true); U.word('真の結末', '', 'rb', 2200); U.vibrate([80, 40, 80, 40, 80, 40, 260]);
        U.msg('邪神は光の中に消えた。世界に、本当の夜明けが訪れる。');
        await pause(2800, 1200);
        if (res.mul) await bossStars(run, res.mul, '邪神');
      } else {
        jingle('j_lose');
        U.msg(res.dead ? '邪神の力はあまりに強大だった…' : '邪神を倒しきれず、魔界から退いた…');
        await pause(1800, 700);
      }
    },
  };

  async function forkEvent(run, ch, n) {
    const f = D.FORKS[n], keys = E.forkOpen(run, n), opts = keys.map((k) => f.opts[k]);
    const rare = opts.some((o) => o.kind === 'rare');
    S.setWalking(false);
    S.setProp({ sheet: 'npc_bard', frames: [0, 1], flip: true, x: 204 });
    sfx('fork');
    // 道は筋書きで決まっている(お客様は選ばない)。光る枠が左右を行き来して、決まった道で止まる
    let idx = Math.max(0, keys.indexOf(P.plan.picks[n]));
    if (!U.instant) {
      U.fork(n, f, opts); U.pane('fork'); U.forkFoot('どちらの道へ進む…？');
      if (rare) { U.edge('#ffc93c', 1100); later(350, () => sfx('omen1')); }
      U.btn('道を選ぶ', {});
      U.phone.classList.add('is-locked');
      await sleep(1300);
      const steps = 7 + (Math.random() < 0.5 ? 0 : 2) + idx; // 最後に止まる枠が idx になる回数
      for (let i = 0; i <= steps; i++) {
        U.forkHl(i % 2); sfx('select');
        await sleep(150 + Math.pow(i / steps, 2.2) * 420);
      }
      U.forkPicked(idx); sfx('ok'); U.flash(200); S.shake(2, 160);
      U.forkFoot('「' + opts[idx].name + '」へ進む！');
      U.word(opts[idx].name, n === 1 ? 'この道を進む！' : 'ここに立ち寄る！', opts[idx].kind === 'rare' ? 'gold' : 'white', 1500);
      await sleep(1700);
      U.phone.classList.remove('is-locked');
      U.pane('slot');
      U.route(n, opts[idx]);
    }
    const choice = keys[idx], o = f.opts[choice];
    const res = E.fork(run, n, choice);
    S.propLeave();
    if (n === 1) {
      if (choice === 'safe') U.msg(o.name + 'を行くことにした。仲間が加わりやすくなった。');
      else if (choice === 'risk') U.msg(o.name + 'へ足を踏み入れた。この先の道で、大きな力が眠っている…');
      else if (choice === 'desert') U.msg('隊商に加わり、砂漠を越えることにした。次の章は「' + D.DUNGEONS.desert.name + '」だ。');
      else if (choice === 'dragon') { sfx('dark'); U.msg('竜の谷へ続く山道を選んだ。第4章は「' + D.DUNGEONS.dragon.name + '」になる。'); }
      else {
        sfx('kira'); S.effect('sparkle', { tier: 4, dur: 900 });
        U.msg('星見の丘で流れ星に祈った。運 +' + res.add.luk + '！ ' + D.DUNGEONS.star.name + 'へ続く道が見つかるかもしれない。');
      }
    } else if (choice === 'safe') {
      sfx('heal'); S.effect('heal', { dur: 900 });
      U.msg('聖なる泉で身を清めた。HPと防御力 +' + res.add.hp + '！');
    } else if (choice === 'risk') {
      sfx('dark'); S.flash('#7a2bd6', 600);
      U.msg('禁断の祭壇に手をかざした…');
      await sleep(1000);
      if (res.success) {
        sfx('bloom'); U.flash(400); U.word('覚醒', '全能力 +' + res.add.hp, 'gold', 1200); U.vibrate([40, 40, 100]);
        U.msg('闇の力をわがものにした！ 全能力 +' + res.add.hp + '！');
      } else {
        sfx('die');
        U.msg('…何も起こらなかった。');
      }
    } else if (choice === 'smith') {
      U.msg('鍛冶の里で、武器を打ち直してもらうことにした…');
      sfx('hit'); await sleep(380); sfx('hit'); await sleep(380); sfx('crit'); S.shake(2, 160);
      await sleep(420);
      if (res.weapon) {
        const w = res.weapon.now;
        mark('weapons', w.row + '-' + w.idx); // 「・改」は元の武器の絵のまま。図鑑の印も元の武器に付ける
        if (w.tier >= 4 && !U.instant) { U.flash(350); const q = FX.size(); FX.burst(q.w * 0.5, q.h * 0.2, 'coin', 30); }
        if (w.tier === 5) U.edge('#ffffff', 1300, true);
        jingle(w.tier === 5 ? 'j_rainbow' : 'j_chest');
        const kind = D.WEAPON_TYPES[w.type].name;
        const note = res.weapon.forged ? res.weapon.prev.name + 'を、' + kind + 'のまま' + RNAME[w.tier] + 'の強さまで鍛え上げた。'
          : res.weapon.prev.name + 'が、' + RNAME[w.tier] + 'の' + kind + 'に生まれ変わった。';
        await showGet({ k: res.weapon.forged ? '鍛冶の里で鍛え上げた' : '鍛冶の里で打ち直した', ico: U.icoWeapon(w.row, w.idx, 128), name: w.name, tier: w.tier, sub: SNAME[w.stat] + ' +' + w.bonus + '　防御力 +' + E.T.smithDef, note });
        U.msg(w.name + 'を手に入れた！ 防御力 +' + E.T.smithDef + '！');
      } else {
        sfx('heal');
        U.msg('これ以上は鍛えようのない名品だ。念入りに研いでもらった。' + SNAME[run.weapon ? run.weapon.stat : 'atk'] + ' +' + E.T.smithMax + '、防御力 +' + E.T.smithDef + '！');
      }
    } else {
      await sideBattle(run, ch, res);
      return;
    }
    refresh(run);
    S.setWalking(true);
    await pause(1300, 450);
  }

  // 闘技場の腕試しと、封印の扉の隠しボス。スピンの回数は使わず、負けても失うものはない
  async function sideBattle(run, ch, res) {
    const b = res.battle, seal = res.choice === 'seal';
    if (seal) {
      bgm(null); U.black(true); sfx('dark');
      await sleep(700);
      U.black(false); S.flash('#8cc4ff', 500);
    }
    await battle(run, b, { bg: seal ? ch.bg : 'bg_arena', bgm: walkBgm(run, ch), scale: seal ? 2 : 1, label: seal ? '隠しボス' : '闘技場', step: 520 });
    if (b.win) {
      const sub = seal ? '全能力 +' + E.T.sealAdd : '攻撃力と素早さ +' + E.T.arenaAdd;
      jingle('j_mid'); U.flash(300); U.vibrate([40, 40, 100]);
      U.word(seal ? '封印撃破' : '闘技場制覇', sub, 'gold', 1400);
      if (!U.instant) { const q = FX.size(); FX.burst(q.w / 2, q.h * 0.2, 'spark', 30, '#ffe07a'); }
      U.msg(b.name + 'を倒した！ ' + sub + '！');
      await pause(1500, 500);
    } else {
      jingle('j_lose');
      U.msg(b.name + 'には届かなかった… だが、失ったものは何もない。魔王城へ急ごう。');
      U.btn('つぎへ', {});
      await pause(1800, 500);
    }
    refresh(run);
    U.left('のこり', spinsLeft(run));
    resumeWalk(run, ch);
    await pause(600, 250);
  }

  // ---- 倒れて、立ち上がる ----
  // ボスの一撃で勇者が倒れる → 画面が暗くなり、倒れた勇者のシルエットが鼓動とともに脈打つ →
  // お客様が画面をタップ(クリック)すると立ち上がり、HP が戻る → すぐに反撃(次の記録)。押されなくても少し待てば立ち上がる(結果は同じ)
  async function riseFx(run, res, e) {
    const names = run.allies.map((k) => (D.ALLIES.find((a) => a.k === k) || {}).name).filter(Boolean);
    const R = (ms) => sleep(ms); // この演出は、ほかの場面のように待ち時間を縮めない(×1 で書いた長さどおり。速さの切り替えには合わせる)
    await R(1000); // 倒れた勇者を見せる
    if (U.instant) { U.hpSet('hero', e.hp / res.maxHp); return; }
    // 暗転: 音も止めて、真っ暗なまま1秒
    bgm(null);
    U.rise('dark', '', 1500);
    U.msg('…');
    await R(1300); // 0.3秒で暗くなり、真っ暗なまま1秒
    // 暗い中から、倒れた勇者のシルエットがゆっくり浮かぶ。鼓動(音は等速)がゆっくり始まり、だんだん速くなる
    U.rise('on');
    sfx('dark');
    let beat = 1500, alive = true;
    const g = P.gen;
    const tick = () => {
      if (!alive || g !== P.gen) return;
      A.sfx('heart'); U.vibrate([30, 140, 24]); S.shake(1, 180);
      U.rise(null, null, beat);
      beat = Math.max(850, beat - 60);
      setTimeout(tick, beat);
    };
    later(500, tick);
    await R(2600);
    const call = names.length ? names[0] + '「立って！ ' + run.name + '！」' : '遠くで、誰かが名前を呼んでいる…';
    U.rise(null, call); U.msg(call);
    await R(2600);
    U.rise(null, run.name + '「…まだだ…！ まだ、終われない…！」');
    U.msg(run.name + '「…まだだ…！ まだ、終われない…！」');
    await R(1800);
    U.rise('can');
    U.msg('画面をタップして、' + run.name + 'を立ち上がらせよう！');
    sfx('push');
    await waitPush(800, 10000); // お客様のタップを待つ。押されなくても10秒で立ち上がる(結果は同じ)
    alive = false;
    // 立ち上がる: シルエットに光が差し、ゆっくり光に包まれて消える
    U.rise('go');
    sfx('revive');
    S.heroBase('win');
    await R(700);
    jingle('j_levelup');
    S.flash('#fff3a8', 900); S.effect('heal', { dur: 1800 }); S.shake(5, 700); U.flash(600);
    U.edge('#ffc93c', 2000, true);
    await R(1000);
    U.rise(false);
    U.hpSet('hero', e.hp / res.maxHp);
    U.word('不屈の魂', run.name + 'が立ち上がった！', 'gold', 2400);
    { const sz = FX.size(); FX.burst(sz.w * 0.32, sz.h * 0.45, 'spark', 40, '#fff3a8'); FX.rain('icon', 10, D.SYM.god); }
    U.vibrate([60, 40, 60, 40, 200]);
    U.msg(run.name + 'は不屈の魂で立ち上がった！ 反撃だ！');
    await R(2600);
    S.heroBase('idle');
    bgm(P.bossBgm || null);
  }

  // ---- 結婚の祝福: 教会で、全能力が伸びて総合が増える ----
  async function weddingBonus(run, sp, w) {
    await pause(2200, 900);
    jingle('j_wed'); sfx('coin');
    S.effect('hearts', { dur: 2400 });
    if (!U.instant) { FX.rain('petal', 60); FX.rain('coin', 30); }
    U.edge('#ff8fc0', 1600, true); U.flash(300);
    U.word('結婚の祝福', '全能力 +' + U.fmt(w.add), 'gold', 2000);
    U.msg('二人の門出を、みんなが祝ってくれた！ 結婚の祝福で、全能力 +' + U.fmt(w.add) + '！');
    U.vibrate([40, 40, 40, 40, 160]);
    await sleep(700);
    U.syncStats(run.stats); U.total(w.after, w.after - w.before);
    await pause(2200, 900);
  }

  // ---- 結末の場面 ----
  async function ending(run, r) {
    U.hpHide(); U.rush(false); S.setRush(false);
    A.rewindBgm(['title']); // 結末はタイトルの曲(頭から)。結果の画面でも、そのまま流れる
    const sp = r.spouse ? D.HEROINES.find((h) => h.k === r.spouse) : null;
    const e = r.ending;
    if (e === 'true' || e === 'victory' || e === 'dragon' || e === 'underdog' || e === 'party' || e.indexOf('wed_') === 0) {
      S.clearEnemy();
      bgm('title');
      if (sp) {
        S.setBg('bg_chapel', false); S.heroBase('idle');
        S.setProp({ sheet: sp.sheet, frame: 3, flip: true, x: 150 });
        S.effect('hearts', { dur: 3000 }); jingle('j_wed');
        if (!U.instant) FX.rain('petal', 80);
        U.chap('終章 教会');
        U.msg((e === 'true' ? '真の平和を取り戻した' : '魔王を討った') + run.name + 'は、' + sp.name + 'と結ばれた。');
        if (r.wedShow) await weddingBonus(run, sp, r.wedShow);
      } else {
        S.setBg('bg_royal', false); S.heroBase('win');
        S.setProp({ sheet: 'npc_king', frames: [0, 1], flip: true, x: 206 });
        if (!U.instant) FX.rain('confetti', 70);
        U.chap('終章 王城');
        U.msg(e === 'dragon' ? '王「竜の谷を越え、魔王までも討つとは。' + run.name + 'よ、そなたこそ竜殺しの英雄じゃ！」'
          : e === 'underdog' ? '王「名もなき生まれから、よくぞここまで…。' + run.name + 'よ、そなたこそ、まことの英雄じゃ！」'
          : e === 'party' ? '王「勇者' + run.name + 'と、その仲間たちよ。よくぞ魔王を討ってくれた！」'
          : '王「勇者' + run.name + 'よ。そなたこそ、まことの英雄じゃ！」');
      }
    } else if (e === 'lost') {
      // オリパ: 旅の途中で中ボスに倒されて終わった
      S.clearEnemy(); S.clearProp();
      S.setBg('bg_village', false); S.heroBase('down'); S.setWalking(false);
      U.chap('終章 旅の途中');
      bgm('title');
      U.msg(run.name + 'の旅は、' + E.chapter(run).name + 'で終わった… それでも、手にしたものがある。');
    } else if (e === 'home') {
      S.clearEnemy();
      S.setBg('bg_village', true); S.heroBase('walk'); S.setWalking(true);
      U.chap('終章 故郷の村');
      bgm('title');
      U.msg(run.name + 'は故郷へ帰った。旅の記憶を胸に、静かな日々が始まる。');
    } else {
      bgm('title');
      U.chap(e === 'abyss' ? '終章 魔界' : '終章 魔王城');
      U.msg(e === 'abyss' ? '邪神には届かなかった。だが魔王を討った' + run.name + 'の名は、永く語り継がれる。'
        : e === 'rescued' ? '倒れた' + run.name + 'を、仲間たちが魔王城から担ぎ出した。命だけは、つながった…'
        : e === 'legacy' ? '志半ばで、' + run.name + 'の旅は終わった… だがその剣は、いつか次の勇者の手に渡る。'
        : e === 'fallen' ? '志半ばで、' + run.name + 'の旅は終わった…' : run.name + 'の旅は、魔王の玉座の前で終わった…');
    }
    U.btn('結果へ', {});
    U.left('のこり', 0);
    await waitTap(2600);
    sfx('ok');
  }

  // ---- 結果の画面: 景品の名前と画像、獲得ポイント、結果カード ----
  async function showResult(run, r) {
    const g = P.gen, d = P.draw;
    P.result = r;
    const frame = await CARD.draw($('cardCv'), r, { draw: d, muls: (run.mulLog || []).map((x) => x.m) });
    if (g !== P.gen) throw CANCEL;
    U.instant = false; P.auto = false;
    $('card').dataset.frame = frame;
    $('resPrizeName').textContent = d.prize && d.prize.name ? d.prize.name : '';
    const im = $('resPrizeImg');
    if (d.prize && d.prize.image) { im.src = d.prize.image; im.hidden = false; } else { im.removeAttribute('src'); im.hidden = true; }
    $('resPoints').textContent = U.fmt(d.points);
    $('resNo').textContent = 'No.' + d.id;
    $('resLine').textContent = D.ENDINGS[r.ending].label + '。' + r.name + 'の総合 ' + U.fmt(r.total) + ' が、そのまま獲得ポイントになります。';
    $('result').hidden = false;
    U.replay($('card'), 'card');
    U.replay($('resPrize'), 'on');
    sfx('card'); jingle(d.points >= 10000 ? 'j_rainbow' : 'j_chest');
    if (frame === 'rainbow' || frame === 'gold') FX.rain('confetti', 90);
    if (NET) NET.finish(d, r.total);
  }

  // ---- 入力 ----
  function bind() {
    // 画面のどこを押しても Push!! を押したことになる(タッチパネルのモニターで押しやすいように)。Push!! 以外のときは何も起きない
    U.phone.addEventListener('pointerdown', (ev) => { if (ev.target.closest('button:not(#mainBtn), a, input')) return; ev.preventDefault(); onTap(); });
    document.addEventListener('pointerdown', unlock, { passive: true });
    document.addEventListener('keydown', (ev) => {
      if (ev.target && ev.target.tagName === 'INPUT') return;
      if (ev.code === 'Space' || ev.code === 'Enter') { if (!ev.repeat) onTap(); if (ev.code === 'Space') ev.preventDefault(); }
    });
    // 冒険スタート(店員が押す)
    $('ttStart').addEventListener('click', () => {
      unlock();
      if (!P.next) return;
      const d = P.next; P.next = null; $('ttStart').hidden = true;
      if (NET) NET.start(d);
      launch(startRun(d));
    });
    $('resClose').addEventListener('click', showIdle);
    // 確認用(?test): サーバーを通さずに、ポイント数を入れて1回見せる
    if (NET && NET.test) {
      $('ttTest').hidden = false;
      $('ttTest').addEventListener('submit', (ev) => {
        ev.preventDefault(); unlock();
        const pts = Math.floor(+$('ttPts').value);
        if (!(pts >= O.MIN_POINTS)) { U.toast(O.MIN_POINTS + '以上の整数を入れてください'); return; }
        window.DQ_GAME.test(pts);
      });
    }
    $('sndBtn').addEventListener('click', () => {
      const m = !A.isMuted();
      A.setMute(m); U.phone.classList.toggle('is-muted', m);
    });
    U.phone.classList.toggle('is-muted', A.isMuted());
    // 倍速: 押すたびに 1倍 → 2倍 → 3倍 → 1倍
    const SPEEDS = [1, 2, 3];
    const setSpd = (x) => { U.setSpeed(x); $('spdBtn').textContent = '×' + x; try { localStorage.setItem('dq_speed', x); } catch (e) { /* 保存できない環境 */ } };
    $('spdBtn').addEventListener('click', () => setSpd(SPEEDS[(SPEEDS.indexOf(U.speed) + 1) % SPEEDS.length]));
    let s0 = 1; try { s0 = +localStorage.getItem('dq_speed') || 1; } catch (e) { s0 = 1; }
    setSpd(SPEEDS.indexOf(s0) >= 0 ? s0 : 1);
  }

  async function boot() {
    S.init($('scene'));
    FX.init($('fx'), U.phone);
    bind();
    // 大きな文字の書体(Reggae One)は、文字ごとに小分けで配信される。初めて出たときに代わりの書体で見えないように、使う文字を先に読み込んでおく(待たない)
    if (document.fonts && document.fonts.load) document.fonts.load('40px "Reggae One"', BIG_WORDS).catch(() => {});
    await S.load();
    showIdle();
    U.phone.classList.add('is-ready');
    if (NET) NET.boot({ onState: idleShow });
  }

  window.DQ_GAME = {
    // 確認用: サーバーを通さずに、ポイント数を指定して1回見せる(?test のときだけ使う)
    test: (points, seed) => launch(startRun({ id: 'TEST', points, seed: seed == null ? (Math.random() * 4294967296) >>> 0 : seed, prize: { name: 'テスト景品 ' + points + 'pt', image: '' }, test: true })),
    idle: showIdle,
    // オリパの画面に埋め込んだとき: オリパが決めた1回 { id, points, seed, prize } を渡して始める
    play: (d) => { unlock(); launch(startRun(d)); },
    state: () => ({ mode: U.phone.dataset.mode, result: P.result, run: P.run, plan: P.plan, waiting: !!P.tap }),
    tap: onTap,
  };
  boot();
})();
