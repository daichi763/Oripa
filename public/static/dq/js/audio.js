/* ドパドパクエスト: 音。合成音を土台にして、
   public/static/audio/manifest.js に「音の名前: ファイル名」を書いた音だけ音声ファイルで鳴らす */
(function () {
  const FILES = window.DQ_AUDIO_FILES || {};
  let ctx = null, master = null, bgmBus = null, sfxBus = null, noiseBuf = null;
  let muted = false;
  const notes = []; // 音まわりで起きたことの記録(診断用)
  function note(m) { notes.push(String(m)); if (notes.length > 6) notes.shift(); }
  const VER = ((document.currentScript && document.currentScript.src.match(/v=(\w+)/)) || [])[1] || '';
  try { muted = localStorage.getItem('dq_mute') === '1'; } catch (e) { /* 保存できない環境 */ }

  const NOTE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  function freq(n) {
    const m = /^([A-G])([#b]?)(-?\d)$/.exec(n);
    if (!m) return 0;
    const semi = NOTE[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + (parseInt(m[3], 10) + 1) * 12;
    return 440 * Math.pow(2, (semi - 69) / 12);
  }

  function ensure() {
    if (ctx) return true;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = muted ? 0 : 1;
    const comp = ctx.createDynamicsCompressor();
    master.connect(comp); comp.connect(ctx.destination);
    bgmBus = ctx.createGain(); bgmBus.gain.value = 0.34; bgmBus.connect(master);
    sfxBus = ctx.createGain(); sfxBus.gain.value = 0.8; sfxBus.connect(master);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    decodeAll(); warm();
    return true;
  }

  function tone(f, t, dur, o) {
    o = o || {};
    if (!f) return;
    const osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = o.type || 'square';
    osc.frequency.setValueAtTime(f, t);
    if (o.to) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.to), t + dur);
    const v = o.vol == null ? 0.2 : o.vol, a = o.attack == null ? 0.004 : o.attack;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(v, t + a);
    g.gain.setValueAtTime(v, t + Math.max(a, dur * (o.hold == null ? 0.6 : o.hold)));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g); g.connect(o.dest || sfxBus);
    osc.start(t); osc.stop(t + dur + 0.02);
  }
  function noise(t, dur, o) {
    o = o || {};
    const src = ctx.createBufferSource(), g = ctx.createGain(), fl = ctx.createBiquadFilter();
    src.buffer = noiseBuf; src.loop = true;
    fl.type = o.type || 'highpass'; fl.frequency.setValueAtTime(o.f || 2000, t);
    if (o.to) fl.frequency.exponentialRampToValueAtTime(o.to, t + dur);
    const v = o.vol == null ? 0.2 : o.vol;
    g.gain.setValueAtTime(v, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(fl); fl.connect(g); g.connect(o.dest || sfxBus);
    src.start(t, Math.random() * 0.5); src.stop(t + dur + 0.02);
  }
  // 音の並びを鳴らす: "C5/2 E5/2 -/4" (長さは16分音符の数)
  function seq(str, bpm, o) {
    o = o || {};
    const step = 60 / bpm / 4;
    let t = ctx.currentTime + (o.delay || 0);
    str.trim().split(/\s+/).forEach((tok) => {
      const p = tok.split('/'), len = parseFloat(p[1] || '2') * step;
      if (p[0] !== '-') p[0].split('+').forEach((n) => tone(freq(n), t, len * (o.gate || 0.92), { type: o.type || 'square', vol: o.vol || 0.16, dest: o.dest }));
      t += len;
    });
    return t - ctx.currentTime;
  }

  // ---- 効果音 ----
  const STOP = [330, 392, 494, 659, 880, 1175];
  const SFX = {
    spin(t) { tone(180, t, 0.16, { type: 'sawtooth', to: 620, vol: 0.12 }); noise(t, 0.14, { f: 900, to: 4000, vol: 0.1 }); },
    reel(t) { tone(1500, t, 0.018, { type: 'square', vol: 0.035 }); },
    stop0(t) { tone(STOP[0], t, 0.07, { type: 'triangle', vol: 0.22 }); noise(t, 0.03, { f: 3000, vol: 0.08 }); },
    stop1(t) { tone(STOP[1], t, 0.08, { type: 'square', vol: 0.12 }); },
    stop2(t) { tone(STOP[2], t, 0.09, { vol: 0.13 }); tone(STOP[2] * 1.5, t + 0.04, 0.09, { vol: 0.1 }); },
    stop3(t) { tone(STOP[3], t, 0.1, { vol: 0.15 }); tone(STOP[3] * 1.26, t + 0.05, 0.1, { vol: 0.14 }); tone(STOP[3] * 1.5, t + 0.1, 0.16, { vol: 0.14 }); noise(t, 0.08, { f: 5000, vol: 0.1 }); },
    stop4(t) { [1, 1.26, 1.5, 2].forEach((m, i) => tone(STOP[4] * m, t + i * 0.055, 0.2, { vol: 0.15 })); tone(110, t, 0.25, { type: 'sine', vol: 0.4, to: 55 }); noise(t, 0.2, { f: 6000, vol: 0.12 }); },
    stop5(t) { [1, 1.26, 1.5, 2, 2.52, 3].forEach((m, i) => tone(STOP[5] * m / 2, t + i * 0.05, 0.3, { vol: 0.15 })); tone(90, t, 0.4, { type: 'sine', vol: 0.5, to: 40 }); noise(t, 0.4, { f: 7000, vol: 0.14 }); },
    count(t) { tone(1320, t, 0.025, { type: 'square', vol: 0.05 }); },
    omen1(t) { tone(880, t, 0.25, { type: 'sine', vol: 0.16 }); tone(1320, t + 0.08, 0.3, { type: 'sine', vol: 0.12 }); },
    omen2(t) { tone(220, t, 0.6, { type: 'sawtooth', to: 1760, vol: 0.13 }); tone(55, t, 0.6, { type: 'sine', vol: 0.4 }); noise(t, 0.6, { f: 400, to: 8000, vol: 0.1 }); },
    slow(t) { tone(70, t, 0.14, { type: 'sine', vol: 0.55, to: 45 }); tone(70, t + 0.2, 0.12, { type: 'sine', vol: 0.4, to: 45 }); },
    promote(t) { [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, t + i * 0.05, 0.12, { vol: 0.14 })); },
    revive(t) { tone(200, t, 0.35, { type: 'sawtooth', to: 1600, vol: 0.14 }); tone(1760, t + 0.35, 0.3, { type: 'square', vol: 0.14 }); tone(2217, t + 0.42, 0.3, { type: 'square', vol: 0.12 }); },
    combo(t) { [523, 659, 784].forEach((f) => tone(f, t, 0.3, { vol: 0.1 })); [659, 784, 1047].forEach((f) => tone(f, t + 0.12, 0.4, { vol: 0.1 })); },
    reach(t) { for (let i = 0; i < 6; i++) tone(i % 2 ? 1175 : 880, t + i * 0.11, 0.07, { type: 'square', vol: 0.09 }); },
    // 「Push!!」が出たとき / 押したとき
    push(t) { [880, 1175, 1568, 2093].forEach((f, i) => tone(f, t + i * 0.07, 0.09, { type: 'square', vol: 0.11 })); tone(300, t + 0.1, 0.45, { type: 'sawtooth', to: 1900, vol: 0.09 }); },
    push_go(t) { noise(t, 0.18, { f: 1200, vol: 0.32 }); tone(160, t, 0.2, { type: 'sine', vol: 0.4, to: 60 }); [523, 784, 1047, 1568].forEach((f, i) => tone(f, t + 0.02 + i * 0.03, 0.35, { type: 'triangle', vol: 0.14 })); },
    // フリーズ: 氷にひびが入る / 砕ける
    ice_crack(t) { noise(t, 0.07, { f: 5200, vol: 0.34 }); tone(2700, t, 0.06, { type: 'square', vol: 0.07, to: 1300 }); tone(3900, t + 0.03, 0.05, { type: 'triangle', vol: 0.06 }); },
    ice_break(t) { noise(t, 0.55, { f: 6500, to: 700, vol: 0.4 }); tone(130, t, 0.3, { type: 'sine', vol: 0.42, to: 48 }); [2093, 2637, 3136, 3951, 2349, 3520].forEach((f, i) => tone(f, t + 0.02 + i * 0.045, 0.22, { type: 'triangle', vol: 0.09 })); },
    // スター: 飛んでくる / リールに落ちる
    star_in(t) { tone(320, t, 0.42, { type: 'sine', vol: 0.15, to: 1900 }); noise(t, 0.42, { f: 700, to: 5200, vol: 0.11 }); [1568, 2093, 2637].forEach((f, i) => tone(f, t + 0.1 + i * 0.09, 0.08, { type: 'triangle', vol: 0.07 })); },
    star_hit(t) { tone(190, t, 0.32, { type: 'sine', vol: 0.45, to: 46 }); noise(t, 0.22, { f: 1400, vol: 0.3 }); [1047, 1319, 1568, 2093, 2637].forEach((f, i) => tone(f, t + 0.02 + i * 0.04, 0.5, { type: 'triangle', vol: 0.11 })); },
    // とどめの一撃(スローになる間) / 宝箱が揺れる
    finish(t) { tone(900, t, 0.9, { type: 'sine', to: 110, vol: 0.2 }); noise(t, 0.8, { type: 'lowpass', f: 1800, to: 200, vol: 0.16 }); [0, 0.38].forEach((d) => tone(62, t + d, 0.2, { type: 'sine', vol: 0.5, to: 40 })); },
    chest_shake(t) { for (let i = 0; i < 5; i++) { noise(t + i * 0.085, 0.05, { type: 'lowpass', f: 800, vol: 0.3 }); tone(i % 2 ? 130 : 105, t + i * 0.085, 0.05, { type: 'square', vol: 0.07 }); } },
    pattern(t) { [523, 659, 784, 1047].forEach((f) => tone(f, t, 0.35, { vol: 0.09 })); [784, 1047, 1319, 1568, 2093].forEach((f, i) => tone(f, t + 0.14 + i * 0.07, 0.3, { type: 'triangle', vol: 0.15 })); noise(t, 0.25, { f: 5000, vol: 0.08 }); },
    replay_stop(t) { tone(1047, t, 0.07, { type: 'sine', vol: 0.16 }); tone(1568, t + 0.06, 0.12, { type: 'sine', vol: 0.14 }); },
    replay(t) { [784, 988, 1175, 1568, 988, 1175, 1568, 1976].forEach((f, i) => tone(f, t + i * 0.06, 0.14, { type: 'triangle', vol: 0.16 })); },
    bloom(t) { for (let i = 0; i < 12; i++) tone(523 * Math.pow(2, i / 6), t + i * 0.04, 0.2, { type: 'triangle', vol: 0.16 }); },
    rush_in(t) { tone(300, t, 0.5, { type: 'sawtooth', to: 1500, vol: 0.14 }); seq('D5/1 F#5/1 A5/1 D6/2 A5/1 D6/4', 170, { delay: 0.45, vol: 0.16 }); noise(t, 0.5, { f: 500, to: 9000, vol: 0.12 }); },
    rush_cont(t) { seq('A5/1 D6/1 F#6/2', 190, { vol: 0.15 }); },
    rush_end(t) { seq('D6/2 A5/2 F#5/2 D5/4', 150, { vol: 0.13, type: 'triangle' }); },
    freeze(t) { tone(60, t, 1.2, { type: 'sine', vol: 0.7, to: 28 }); noise(t, 0.25, { type: 'lowpass', f: 600, vol: 0.5 }); },
    appear(t) { tone(196, t, 0.1, { vol: 0.1 }); tone(147, t + 0.09, 0.14, { vol: 0.1 }); },
    hit(t) { noise(t, 0.09, { f: 1500, vol: 0.3 }); tone(180, t, 0.08, { type: 'square', vol: 0.14, to: 90 }); },
    crit(t) { noise(t, 0.2, { f: 1000, vol: 0.4 }); tone(240, t, 0.2, { type: 'sawtooth', vol: 0.2, to: 60 }); tone(1568, t + 0.02, 0.18, { vol: 0.1 }); },
    magic(t) { tone(400, t, 0.3, { type: 'sine', to: 1800, vol: 0.2 }); noise(t + 0.2, 0.25, { f: 3000, vol: 0.22 }); tone(120, t + 0.22, 0.2, { type: 'sine', vol: 0.4, to: 50 }); },
    special(t) { tone(150, t, 0.5, { type: 'sawtooth', to: 2400, vol: 0.16 }); noise(t + 0.45, 0.5, { f: 800, vol: 0.45 }); tone(80, t + 0.45, 0.5, { type: 'sine', vol: 0.6, to: 30 }); [1047, 1319, 1568, 2093].forEach((f, i) => tone(f, t + 0.5 + i * 0.05, 0.3, { vol: 0.1 })); },
    hurt(t) { noise(t, 0.16, { type: 'lowpass', f: 900, vol: 0.5 }); tone(140, t, 0.18, { type: 'square', vol: 0.16, to: 60 }); },
    dodge(t) { noise(t, 0.14, { f: 2500, to: 6000, vol: 0.14 }); },
    die(t) { tone(500, t, 0.35, { type: 'square', to: 60, vol: 0.14 }); noise(t, 0.3, { f: 1200, to: 300, vol: 0.2 }); },
    assist(t) { tone(660, t, 0.06, { vol: 0.12 }); noise(t + 0.05, 0.08, { f: 2000, vol: 0.24 }); },
    heal(t) { [784, 988, 1175, 1568].forEach((f, i) => tone(f, t + i * 0.07, 0.25, { type: 'sine', vol: 0.16 })); },
    ok(t) { tone(880, t, 0.05, { vol: 0.1 }); tone(1320, t + 0.05, 0.08, { vol: 0.1 }); },
    select(t) { tone(660, t, 0.04, { vol: 0.08 }); },
    fork(t) { seq('E5/2 -/1 E5/1 B5/4', 120, { vol: 0.14, type: 'triangle' }); },
    drum(t) { for (let i = 0; i < 22; i++) noise(t + i * 0.055, 0.05, { type: 'lowpass', f: 500 + i * 30, vol: 0.2 + i * 0.012 }); },
    drum_end(t) { noise(t, 0.3, { f: 3000, vol: 0.4 }); tone(98, t, 0.4, { type: 'sine', vol: 0.6, to: 49 }); },
    chest_open(t) { noise(t, 0.08, { type: 'lowpass', f: 700, vol: 0.4 }); [659, 784, 988, 1319].forEach((f, i) => tone(f, t + 0.1 + i * 0.06, 0.2, { vol: 0.12 })); },
    card(t) { noise(t, 0.3, { f: 600, to: 7000, vol: 0.16 }); [523, 784, 1047, 1568].forEach((f, i) => tone(f, t + 0.2 + i * 0.07, 0.4, { type: 'triangle', vol: 0.18 })); },
    chapter(t) { tone(196, t, 0.5, { type: 'triangle', vol: 0.25 }); tone(294, t + 0.12, 0.5, { type: 'triangle', vol: 0.22 }); tone(392, t + 0.24, 0.7, { type: 'triangle', vol: 0.22 }); },
    coin(t) { tone(1568, t, 0.05, { vol: 0.09 }); tone(2093, t + 0.05, 0.12, { vol: 0.09 }); },
    kira(t) { [1568, 2093, 2637, 3136, 2637, 3520].forEach((f, i) => tone(f, t + i * 0.055, 0.16, { type: 'triangle', vol: 0.15 })); },
    heart(t) { tone(62, t, 0.16, { type: 'sine', vol: 0.75, to: 40, hold: 0.2 }); noise(t, 0.06, { type: 'lowpass', f: 180, vol: 0.35 }); tone(56, t + 0.2, 0.18, { type: 'sine', vol: 0.6, to: 36, hold: 0.2 }); noise(t + 0.2, 0.06, { type: 'lowpass', f: 160, vol: 0.28 }); },
    dark(t) { tone(110, t, 0.9, { type: 'sawtooth', vol: 0.14, to: 52 }); tone(116, t, 0.9, { type: 'sawtooth', vol: 0.12, to: 55 }); },
  };

  // ---- ジングル ----
  const JINGLE = {
    j_mid: () => seq('C5/1 E5/1 G5/1 C6/3 G5/1 C6/5', 150, { vol: 0.17 }),
    j_maou: () => { seq('G4/2 C5/2 E5/2 G5/4 E5/2 G5/2 C6/4 -/1 C6/1 D6/2 E6/8', 140, { vol: 0.17 }); return seq('C3/8 G3/8 C4/6 G3/2 C3/8', 140, { vol: 0.2, type: 'triangle' }); },
    j_lose: () => seq('E5/3 D5/3 C5/3 B4/3 A4/8', 96, { vol: 0.15, type: 'triangle' }),
    j_join: () => seq('G5/1 A5/1 B5/1 D6/2 B5/1 D6/4', 160, { vol: 0.16 }),
    j_origin: () => { seq('G4/1 C5/1 E5/1 G5/2 E5/1 G5/1 C6/5', 172, { vol: 0.16 }); return seq('C4/3 G4/3 C5/6', 172, { vol: 0.15, type: 'triangle' }); },
    j_chest: () => seq('E5/1 G5/1 B5/1 E6/4', 170, { vol: 0.16 }),
    j_wed: () => { seq('C5/4 F5/3 F5/1 F5/8 C5/4 G5/3 E5/1 F5/8', 116, { vol: 0.16, type: 'triangle' }); return seq('F3/8 A3/8 C4/8 F3/8', 116, { vol: 0.14, type: 'sine' }); },
    j_rainbow: () => { seq('C5/1 E5/1 G5/1 C6/1 E6/1 G6/1 C7/4 -/1 G6/1 C7/6', 168, { vol: 0.15 }); return seq('C4/6 G4/4 C5/6', 168, { vol: 0.16, type: 'triangle' }); },
    j_levelup: () => { seq('C5/1 E5/1 G5/1 C6/2 -/1 E6/1 G6/1 C7/5', 176, { vol: 0.16 }); return seq('C4/4 G4/3 C5/6', 176, { vol: 0.16, type: 'triangle' }); },
    j_true: () => { seq('C5/2 C5/1 C5/1 C5/4 Ab4/4 Bb4/4 C5/3 Bb4/1 C5/10', 132, { vol: 0.18 }); return seq('C3/8 Ab2/4 Bb2/4 C3/14', 132, { vol: 0.22, type: 'triangle' }); },
  };

  // ---- BGM ----
  const SONGS = {
    title: { bpm: 92, style: 'slow', chords: 'C G Am Em F C Dm G',
      mel: 'C5/6 G4/2 C5/4 E5/4 D5/6 B4/2 D5/8 E5/6 C5/2 E5/4 A5/4 G5/8 E5/4 B4/4 A5/6 F5/2 A5/4 C6/4 G5/6 E5/2 G5/8 F5/4 E5/4 D5/4 A4/4 B4/4 D5/4 G5/8' },
    field1: { bpm: 138, style: 'march', chords: 'C C F G Am F G C',
      mel: 'G4/2 C5/2 E5/2 G5/2 E5/4 C5/4 D5/2 E5/2 D5/2 C5/2 G4/8 A4/2 C5/2 F5/2 A5/2 F5/4 C5/4 B4/2 D5/2 G5/2 B5/2 G5/4 D5/4 C6/4 B5/2 A5/2 E5/4 A5/4 A5/4 G5/2 F5/2 C5/4 F5/4 G5/2 F5/2 E5/2 D5/2 G5/4 B4/4 C5/8 -/4 G4/4' },
    field2: { bpm: 132, style: 'march', chords: 'Am G F E Am G F E',
      mel: 'E5/4 A5/2 B5/2 C6/4 B5/2 A5/2 G5/4 B5/2 D6/2 B5/8 F5/4 A5/2 C6/2 A5/4 F5/4 E5/4 G#5/4 B5/8 A5/2 C6/2 E6/4 D6/2 C6/2 B5/4 G5/2 B5/2 D6/4 C6/2 B5/2 A5/4 F5/2 A5/2 C6/2 A5/2 F5/4 A5/4 G#5/4 B5/4 E6/8' },
    castle: { bpm: 112, style: 'dark', chords: 'Dm Dm Gm A Dm Bb Gm A',
      mel: 'D5/4 E5/2 F5/2 A5/8 G5/2 F5/2 E5/4 D5/8 G5/4 A5/2 Bb5/2 D6/8 C#6/4 A5/4 E5/8 F5/4 E5/2 D5/2 A4/8 Bb4/4 D5/4 F5/8 G5/2 F5/2 E5/2 D5/2 Bb4/8 A4/4 C#5/4 E5/8' },
    rush: { bpm: 176, style: 'drive', chords: 'D A Bm G D A G A',
      mel: 'F#5/2 A5/2 D6/2 A5/2 F#5/2 A5/2 D6/4 E5/2 A5/2 C#6/2 A5/2 E5/2 A5/2 C#6/4 D5/2 F#5/2 B5/2 F#5/2 D6/2 B5/2 F#5/4 G5/2 B5/2 D6/2 B5/2 G5/4 B5/4 A5/2 D6/2 F#6/2 D6/2 A5/2 D6/2 F#6/4 A5/2 C#6/2 E6/2 C#6/2 A5/4 E6/4 B5/2 D6/2 G6/2 D6/2 B5/2 G5/2 B5/2 D6/2 E6/2 C#6/2 A5/2 C#6/2 E6/8' },
    boss: { bpm: 156, style: 'drive', chords: 'Am F G E Am F Dm E',
      mel: 'A4/2 A4/2 E5/2 A4/2 C5/2 A4/2 E5/2 D5/2 C5/2 A4/2 F5/2 A4/2 C5/2 A4/2 F5/2 E5/2 D5/2 B4/2 G5/2 B4/2 D5/2 B4/2 G5/2 F5/2 E5/4 G#5/4 B5/4 E5/4 A5/4 E5/2 A5/2 C6/4 B5/2 A5/2 F5/4 C5/2 F5/2 A5/4 G5/2 F5/2 D5/2 F5/2 A5/2 D6/2 C6/2 A5/2 F5/2 D5/2 E5/2 G#5/2 B5/2 E6/2 E6/8' },
    maou: { bpm: 164, style: 'heavy', chords: 'Dm Dm Bb A Dm C Bb A',
      mel: 'D5/3 D5/3 F5/2 A5/4 G5/2 F5/2 E5/2 F5/2 D5/4 -/2 D5/2 F5/2 A5/2 Bb5/3 Bb5/3 A5/2 G5/4 F5/2 G5/2 A5/8 C#5/4 E5/4 D6/4 A5/4 F5/4 D5/4 C6/4 G5/4 E5/4 C5/4 Bb5/2 A5/2 G5/2 F5/2 E5/2 D5/2 C#5/2 E5/2 A5/4 A5/2 A5/2 C#6/8' },
    end_win: { bpm: 88, style: 'slow', chords: 'F C Dm Bb F C Bb C',
      mel: 'A5/6 F5/2 C5/4 F5/4 G5/6 E5/2 C5/8 F5/4 A5/4 D6/6 A5/2 Bb5/4 D6/4 F6/8 C6/6 A5/2 F5/4 A5/4 G5/4 E5/4 C6/8 D6/4 Bb5/4 F5/4 Bb5/4 G5/4 E5/4 F5/8' },
    end_lose: { bpm: 76, style: 'slow', chords: 'Am F C E Am F Dm E',
      mel: 'E5/8 C5/4 A4/4 F5/8 C5/4 A4/4 G5/8 E5/4 C5/4 G#5/8 B4/8 A5/8 E5/4 C5/4 A5/4 F5/4 C5/8 F5/4 D5/4 A4/8 B4/8 E5/8' },
  };
  SONGS.abyss = Object.assign({}, SONGS.castle, { bpm: 124, shift: -2, style: 'heavy' });
  SONGS.god = Object.assign({}, SONGS.maou, { bpm: 176, shift: 2 });

  function compile(song) {
    if (song.steps) return song;
    const steps = [];
    song.mel.trim().split(/\s+/).forEach((tok) => {
      const p = tok.split('/'), len = parseInt(p[1], 10);
      steps.push(p[0] === '-' ? null : { f: freq(p[0]), len });
      for (let i = 1; i < len; i++) steps.push(null);
    });
    song.steps = steps;
    song.ch = song.chords.split(' ').map((c) => {
      const minor = /m$/.test(c), root = c.replace(/m$/, '');
      const f = freq(root + '2');
      return { root: f, third: f * Math.pow(2, (minor ? 3 : 4) / 12), fifth: f * Math.pow(2, 7 / 12) };
    });
    return song;
  }

  let cur = null, curName = null, curKey = null, step = 0, nextT = 0, timer = null, bgmGain = null;
  function playStep(song, s, t, dur) {
    const k = Math.pow(2, (song.shift || 0) / 12);
    const m = song.steps[s];
    if (m) tone(m.f * k, t, dur * m.len * 0.9, { type: 'square', vol: 0.11, dest: bgmGain, hold: 0.7 });
    const c = song.ch[Math.floor(s / 16) % song.ch.length], b = s % 16, st = song.style;
    if (st === 'slow') {
      if (b === 0) { tone(c.root * k, t, dur * 15, { type: 'triangle', vol: 0.2, dest: bgmGain, hold: 0.8 }); }
      if (b % 4 === 2) tone([c.root, c.third, c.fifth, c.third][(b - 2) / 4] * 4 * k, t, dur * 3, { type: 'sine', vol: 0.07, dest: bgmGain });
    } else {
      const every = st === 'march' ? 4 : 2;
      if (b % every === 0) {
        const alt = st === 'march' && b % 8 === 4;
        tone((alt ? c.fifth : c.root) * k, t, dur * every * 0.8, { type: 'triangle', vol: st === 'heavy' ? 0.26 : 0.2, dest: bgmGain });
      }
      if (b % 2 === 0 && st !== 'dark') tone([c.root, c.third, c.fifth, c.third][(b / 2) % 4] * 4 * k, t, dur * 1.6, { type: 'square', vol: 0.035, dest: bgmGain });
      if (st === 'dark' && b % 4 === 0) tone([c.root, c.fifth, c.third, c.fifth][b / 4] * 2 * k, t, dur * 3.5, { type: 'sawtooth', vol: 0.04, dest: bgmGain });
      if (b % 8 === 0) tone(110, t, 0.1, { type: 'sine', vol: 0.3, to: 45, dest: bgmGain });
      if (b % 8 === 4) noise(t, 0.09, { f: 1800, vol: st === 'dark' ? 0.06 : 0.12, dest: bgmGain });
      if ((st === 'drive' || st === 'heavy') && b % 2 === 0) noise(t, 0.025, { f: 7000, vol: 0.05, dest: bgmGain });
      if (st === 'heavy' && (b === 6 || b === 14)) tone(110, t, 0.1, { type: 'sine', vol: 0.26, to: 45, dest: bgmGain });
    }
  }
  function tick() {
    if (!cur || !ctx) return;
    const dur = 60 / cur.bpm / 4;
    if (nextT < ctx.currentTime - 0.3) nextT = ctx.currentTime + 0.05;
    while (nextT < ctx.currentTime + 0.18) {
      playStep(cur, step, nextT, dur);
      nextT += dur; step = (step + 1) % cur.steps.length;
    }
  }
  function stopBgm(fade) {
    if (timer) { clearInterval(timer); timer = null; }
    if (bgmGain && ctx) {
      const g = bgmGain;
      g.gain.cancelScheduledValues(ctx.currentTime);
      g.gain.setValueAtTime(g.gain.value, ctx.currentTime);
      g.gain.linearRampToValueAtTime(0.0001, ctx.currentTime + (fade || 0.25));
      setTimeout(() => { try { g.disconnect(); } catch (e) { /* 既に切断済み */ } }, ((fade || 0.25) + 0.3) * 1000);
    }
    if (fsrc) {
      ftr.pos = trackPos(); // 次に同じ曲を鳴らすとき、ここから続ける
      try { fsrc.stop(ctx.currentTime + (fade || 0.25) + 0.05); } catch (e) { /* 既に止まっている */ }
      fsrc = null; ftr = null;
    }
    bgmGain = null; cur = null; curName = null; curKey = null;
  }
  // ---- BGM の音声ファイル(manifest.js の bgm_○: ['ファイル名', 音量, ループ開始, ループ終了]) ----
  // ・ループ終了まで来たらループ開始へ戻る(tools/build_bgm.py が、この2点の前後を同じ音にしてある)
  // ・曲ごとに「止めた位置」を覚えておき、次に同じ曲を鳴らすときは続きから鳴らす
  // ・ファイルが無い曲、読み込めなかった曲は合成の曲で鳴らす
  const TRACK_OF = { field1: 'dungeon', field2: 'dungeon', castle: 'dungeon' }; // ゲーム側の曲名 → ファイルの曲名(書いていない名前はそのまま)
  const tracks = {};
  let fsrc = null, ftr = null, ft0 = 0, foff = 0, warming = null;
  function trackOf(name) { const k = TRACK_OF[name] || name; return FILES['bgm_' + k] ? k : null; }
  function track(k) {
    if (tracks[k]) return tracks[k];
    const f = FILES['bgm_' + k], a = Array.isArray(f) ? f : [f];
    return (tracks[k] = { k, file: a[0], vol: typeof a[1] === 'number' ? a[1] : 0.5, ls: a[2] || 0, le: a[3] || 0, raw: null, buf: null, st: 'none', p: null, dec: null, pos: 0 });
  }
  function fetchTrack(k) {
    const tr = track(k);
    if (tr.st !== 'none') return tr.p;
    tr.st = 'loading';
    return (tr.p = fetch('/static/dq/audio/' + tr.file)
      .then((r) => { if (!r.ok) throw new Error('not found'); return r.arrayBuffer(); })
      .then((b) => { tr.raw = b; tr.st = 'ready'; })
      .catch(() => { tr.st = 'failed'; }));
  }
  // デコードは、音を鳴らす本体(ctx)ができてから、その本体で行う(効果音と同じ手順)。
  // 最初の操作より前は、ファイルの取得だけ。iPhone では、操作の前に音まわりの物を作らない
  function decodeTrack(k) {
    const tr = track(k);
    if (tr.buf) return Promise.resolve();
    if (tr.dec) return tr.dec;
    return (tr.dec = fetchTrack(k).then(() => new Promise((done) => {
      if (!tr.raw || !ctx) return done();
      let end = false;
      const ok = (buf) => { if (end) return; end = true; tr.buf = buf; done(); };
      const ng = (e) => { if (end) return; end = true; tr.st = 'failed'; note('decode ' + k + ': ' + ((e && e.message) || e)); done(); };
      try { const pr = ctx.decodeAudioData(tr.raw.slice(0), ok, ng); if (pr && pr.catch) pr.catch(ng); } catch (e) { ng(e); }
    })).then(() => { tr.dec = null; }));
  }
  // タイトル → ダンジョン → RUSH の順に、1曲ずつデコードしておく
  function warm() {
    if (!ctx || warming) return;
    warming = ['title', 'dungeon', 'rush'].reduce((pr, k) => pr.then(() => (FILES['bgm_' + k] ? decodeTrack(k) : null)), Promise.resolve()).then(() => { warming = null; });
  }
  function dropTrack(k) { if (FILES['bgm_' + k] && ftr !== track(k)) track(k).buf = null; } // デコードした音を手放す(位置と元のファイルは残す)
  function loopOf(tr) { const le = tr.le && tr.le <= tr.buf.duration ? tr.le : 0; return le ? [tr.ls, le] : [0, tr.buf.duration]; }
  function trackPos() {
    if (!fsrc) return 0;
    const lp = loopOf(ftr);
    let p = foff + Math.max(0, ctx.currentTime - ft0);
    if (p >= lp[1]) p = lp[0] + (p - lp[0]) % (lp[1] - lp[0]);
    return p;
  }
  function startTrack(tr) {
    const lp = loopOf(tr), s = ctx.createBufferSource(), g = ctx.createGain(), v = ctx.createGain(), t = ctx.currentTime + 0.03;
    if (tr.pos >= lp[1]) tr.pos = 0;
    s.buffer = tr.buf; s.loop = true; s.loopStart = lp[0]; s.loopEnd = lp[1];
    v.gain.value = tr.vol;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(1, t + (tr.pos > 0 ? 0.25 : 0.04)); // 続きから鳴らすときは、ふわっと入る
    s.connect(g); g.connect(v); v.connect(master);
    s.start(t, tr.pos);
    fsrc = s; ftr = tr; ft0 = t; foff = tr.pos; bgmGain = g;
  }
  function synthBgm(name) {
    if (!SONGS[name]) return;
    cur = compile(SONGS[name]);
    bgmGain = ctx.createGain(); bgmGain.gain.value = 1; bgmGain.connect(bgmBus);
    step = 0; nextT = ctx.currentTime + 0.12;
    timer = setInterval(tick, 40);
    tick();
  }
  function bgm(name) {
    if (!ensure()) return;
    if (name === curName) return;
    const k = name ? trackOf(name) : null;
    if ((name === 'castle' || name === 'maou') && FILES.bgm_abyss) fetchTrack('abyss'); // 魔界の曲は、第5章に入ったら読み込んでおく
    if (k && k === curKey) { curName = name; return; } // 同じファイルの曲(章が変わっても、ダンジョンの曲は鳴らしたまま)
    stopBgm(0.2);
    if (!name) return;
    curName = name;
    // 先の曲を用意する。魔界の曲とダンジョンの曲は長いので、デコードした音を同時には持たない
    if (name === 'title') { dropTrack('abyss'); warm(); }
    if (k === 'abyss') dropTrack('dungeon'); else if (k === 'dungeon') dropTrack('abyss');
    const tr = k ? track(k) : null;
    if (!tr || tr.st === 'failed') { synthBgm(name); return; }
    curKey = k;
    // 鳴らせなかったときは、合成の曲で鳴らす
    const play = () => {
      try { startTrack(tr); } catch (e) { note('start ' + k + ': ' + e.message); fsrc = null; ftr = null; bgmGain = null; curKey = null; synthBgm(curName); }
    };
    if (tr.buf) { play(); return; }
    // まだ用意できていないときは、できたところで鳴らす(その間は無音)
    decodeTrack(k).then(() => {
      if (curKey !== k || fsrc) return;
      if (tr.buf) play(); else { curKey = null; synthBgm(curName); }
    });
  }
  // 曲の位置を頭に戻す(今鳴っている曲はそのまま)
  function rewindBgm(names) { names.forEach((k) => { if (FILES['bgm_' + k] && ftr !== track(k)) track(k).pos = 0; }); }

  // ---- 音声ファイル(manifest.js に書いた音) ----
  // 書き方は「名前: 'ファイル名'」または「名前: ['ファイル名', 音量(0〜1.5)]」
  // ページを開いた時点で先に読み込み、最初の操作で音が出せるようになったらデコードする。
  // 読み込みが済んでいない間や、読み込めなかった音は合成音で鳴らす
  const fileRaw = {}, fileBuf = {}, fileVol = {};
  function fileName(key) { const f = FILES[key]; return Array.isArray(f) ? f[0] : f; }
  function decode(key) {
    const raw = fileRaw[key];
    if (!raw || !ctx || fileBuf[key] !== undefined) return;
    fileBuf[key] = null; fileRaw[key] = null;
    const ok = (buf) => { fileBuf[key] = buf; }, ng = () => { /* 読めない音は合成音のまま */ };
    try { const pr = ctx.decodeAudioData(raw, ok, ng); if (pr && pr.catch) pr.catch(ng); } catch (e) { ng(); }
  }
  function preload() {
    Object.keys(FILES).forEach((key) => {
      if (/^bgm_/.test(key) || !fileName(key)) return;
      const f = FILES[key];
      fileVol[key] = Array.isArray(f) && typeof f[1] === 'number' ? f[1] : 1;
      fetch('/static/dq/audio/' + fileName(key))
        .then((r) => { if (!r.ok) throw new Error('not found'); return r.arrayBuffer(); })
        .then((b) => { fileRaw[key] = b; decode(key); })
        .catch(() => { /* 読み込めない音は合成音のまま */ });
    });
  }
  function decodeAll() { Object.keys(fileRaw).forEach(decode); }
  // 鳴らせたら長さ(秒)、まだ鳴らせないなら 0 を返す
  function playFile(key) {
    const buf = fileBuf[key];
    if (!buf) return 0;
    const s = ctx.createBufferSource(); s.buffer = buf;
    if (fileVol[key] !== 1) { const g = ctx.createGain(); g.gain.value = fileVol[key]; s.connect(g); g.connect(sfxBus); } else s.connect(sfxBus);
    s.start();
    return buf.duration;
  }
  function sfx(name) {
    if (!ensure() || muted) return;
    if (FILES[name] && playFile(name)) return;
    const f = SFX[name];
    if (f) f(ctx.currentTime + 0.001);
  }
  // ジングル。鳴っている間はBGMを小さくする。長さ(秒)を返す
  function jingle(name) {
    if (!ensure()) return 0;
    let len = 0;
    if (FILES[name] && !muted) len = playFile(name);
    if (!len && JINGLE[name] && !muted) len = JINGLE[name]();
    if (bgmGain && len) {
      const g = bgmGain.gain, t = ctx.currentTime;
      g.cancelScheduledValues(t); g.setValueAtTime(g.value, t);
      g.linearRampToValueAtTime(0.15, t + 0.08);
      g.setValueAtTime(0.15, t + len);
      g.linearRampToValueAtTime(1, t + len + 0.5);
    }
    return len;
  }

  let reelTimer = null;
  function reelLoop(on) {
    if (reelTimer) { clearInterval(reelTimer); reelTimer = null; }
    if (on) reelTimer = setInterval(() => sfx('reel'), 62);
  }

  function setMute(m) {
    muted = m;
    try { localStorage.setItem('dq_mute', m ? '1' : '0'); } catch (e) { /* 保存できない環境 */ }
    if (master) master.gain.value = m ? 0 : 1;
  }
  function resume() {
    if (!ctx || ctx.state === 'running') return;
    try { const p = ctx.resume(); if (p && p.catch) p.catch((e) => note('resume: ' + ((e && e.message) || e))); } catch (e) { note('resume: ' + e.message); }
  }
  function unlock() {
    if (!ensure()) return;
    resume();
  }
  // iPhone では、指を離したとき・クリックのときでないと音を出し始められないことがある。止まっていたら、ここでも動かす
  ['touchend', 'click'].forEach((ev) => document.addEventListener(ev, resume, true));
  document.addEventListener('visibilitychange', () => {
    if (!ctx) return;
    if (document.hidden) ctx.suspend(); else ctx.resume();
  });

  preload();
  // BGM: ファイルの取得だけ先に済ませる(タイトルの曲はすぐ、ダンジョンとRUSHの曲はページの読み込みが済んでから。魔界の曲は第5章に入ってから)
  if (FILES.bgm_title) fetchTrack('title');
  const later = () => ['dungeon', 'rush'].forEach((k) => { if (FILES['bgm_' + k]) fetchTrack(k); });
  if (document.readyState === 'complete') later(); else window.addEventListener('load', later);

  // ---- 音の診断(URL に ?audio を付けたときだけ出る)。実機で音が出ないときに、どこで止まっているかを見る ----
  if (/[?&]audio(=|&|$)/.test(location.search)) {
    window.addEventListener('error', (e) => note('error: ' + e.message));
    window.addEventListener('unhandledrejection', (e) => note('reject: ' + ((e.reason && e.reason.message) || e.reason)));
    const box = document.createElement('div'), txt = document.createElement('div'), bar = document.createElement('div');
    box.style.cssText = 'position:fixed;left:0;right:0;top:0;z-index:99999;background:rgba(0,0,0,.9);color:#fff;font:11px/1.45 monospace;padding:6px 8px;white-space:pre-wrap;word-break:break-all';
    const beep = (f, dest) => { const o = ctx.createOscillator(), g = ctx.createGain(); g.gain.value = 0.25; o.frequency.value = f; o.connect(g); g.connect(dest); o.start(); o.stop(ctx.currentTime + 0.5); };
    [['①直接', () => beep(660, ctx.destination)],                    // 音の出口へ直接(消音ボタンも通らない)
      ['②合成音', () => beep(880, sfxBus)],                           // ゲームの音量・消音を通る
      ['③効果音', () => { if (!playFile('ok')) note('効果音のファイルがまだ用意できていない'); }],
      ['④BGM', () => { const n = curName || 'title'; stopBgm(0.05); bgm(n); }],
      ['閉じる', () => box.remove()]].forEach((x) => {
      const b = document.createElement('button');
      b.textContent = x[0]; b.style.cssText = 'font:13px sans-serif;margin:4px 6px 0 0;padding:6px 9px';
      b.addEventListener('click', () => { try { unlock(); x[1](); } catch (e) { note(x[0] + ': ' + e.message); } });
      bar.appendChild(b);
    });
    box.appendChild(txt); box.appendChild(bar);
    const mount = () => document.body.appendChild(box);
    if (document.body) mount(); else document.addEventListener('DOMContentLoaded', mount);
    setInterval(() => {
      const t = Object.keys(tracks).map((k) => { const x = tracks[k]; return k + ': ' + ({ none: '未取得', loading: '取得中', ready: '取得済', failed: '失敗' })[x.st] + (x.buf ? ' デコード済 ' + x.buf.duration.toFixed(1) + '秒@' + x.buf.sampleRate : x.dec ? ' デコード中' : ' 未デコード'); });
      txt.textContent = '音の診断 版' + VER + '\n'
        + '本体: ' + (ctx ? ctx.state + ' ' + ctx.sampleRate + 'Hz 時刻' + ctx.currentTime.toFixed(1) : 'まだ無い(画面を1回タップ)') + ' / 消音ボタン: ' + (muted ? '消音中' : '音あり') + '\n'
        + 'BGM: ' + (curName || 'なし') + (curKey ? '(' + curKey + ')' : '') + (fsrc ? ' 再生中 ' + trackPos().toFixed(1) + '秒' : cur ? ' 合成の曲' : '') + ' / 効果音ファイル ' + Object.keys(fileBuf).filter((k) => fileBuf[k]).length + '個\n'
        + t.join('\n') + '\n記録: ' + (notes.join(' | ') || 'なし') + '\n' + navigator.userAgent.replace(/^Mozilla\/5\.0 /, '').slice(0, 110);
    }, 400);
  }

  window.DQ_AUDIO = { sfx, jingle, bgm, stopBgm, rewindBgm, reelLoop, setMute, unlock, isMuted: () => muted, currentBgm: () => curName,
    // 確認用: BGM の状態(今の曲・位置・読み込み状況)と、位置の移動
    bgmState: () => ({ name: curName, key: curKey, playing: !!fsrc, rate: ctx ? ctx.sampleRate : 0, notes: notes.slice(), pos: fsrc ? +trackPos().toFixed(3) : 0, ctx: ctx ? ctx.state : '', duck: bgmGain ? +bgmGain.gain.value.toFixed(3) : 0,
      tracks: Object.keys(tracks).map((k) => { const t = tracks[k]; return { k, st: t.st, ready: !!t.buf, pos: +t.pos.toFixed(3), ls: t.ls, le: t.le, vol: t.vol, sec: t.buf ? +t.buf.duration.toFixed(2) : 0, rate: t.buf ? t.buf.sampleRate : 0 }; }) }),
    bgmSeek: (sec) => { if (!fsrc) return false; const tr = ftr, n = curName; stopBgm(0.01); tr.pos = sec; bgm(n); return true; },
    // 確認用: 音声ファイルの読み込み状況
    fileState: () => Object.keys(FILES).filter((k) => !/^bgm_/.test(k)).map((k) => ({ name: k, file: fileName(k), ready: !!fileBuf[k], sec: fileBuf[k] ? +fileBuf[k].duration.toFixed(2) : 0 })) };
})();
