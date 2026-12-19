/* ドパドパクエスト: データ定義(ブラウザとNodeの両方で読み込む) */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.DQ_DATA = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const STATS = [
    { k: 'hp', name: 'HP', short: 'HP' },
    { k: 'atk', name: '攻撃力', short: '攻撃' },
    { k: 'def', name: '防御力', short: '防御' },
    { k: 'mag', name: '魔力', short: '魔力' },
    { k: 'int', name: '知力', short: '知力' },
    { k: 'spd', name: '素早さ', short: '素早' },
    { k: 'cha', name: '魅力', short: '魅力' },
    { k: 'luk', name: '運', short: '運' },
  ];

  // レアリティ: 伸び幅と基本の出やすさ(%)。name は画面に出す表記(色は C=グレー UC=緑 R=青 SR=赤 SSR=金 UR=虹 のまま)
  const RARITY = [
    { k: 'gray', name: 'C', min: 0, max: 1, w: 40 },
    { k: 'green', name: 'UC', min: 2, max: 3, w: 30 },
    { k: 'blue', name: 'R', min: 4, max: 6, w: 18 },
    { k: 'red', name: 'SR', min: 7, max: 10, w: 8.5 },
    { k: 'gold', name: 'SSR', min: 11, max: 15, w: 3 },
    { k: 'rainbow', name: 'UR', min: 16, max: 20, w: 0.5 },
  ];

  // 素質(設定1〜6)の割合(%)
  const TALENT_W = [25, 30, 25, 13, 5, 2];

  const CHAPTERS = [
    { id: 1, name: 'はじまりの草原', bg: 'bg_grass', spins: 6, boss: 'wellLord', bossBg: 'bg_grass',
      mobs: ['slime', 'bird', 'rabbit', 'rock', 'sprout', 'rat'] },
    { id: 2, name: '迷いの森', bg: 'bg_forest', spins: 6, boss: 'spider', bossBg: 'bg_forest',
      mobs: ['mushroom', 'butterfly', 'snake', 'owl', 'mossSlime', 'treant'] },
    { id: 3, name: '灼熱の火山', bg: 'bg_volcano', spins: 6, boss: 'flameLord', bossBg: 'bg_volcano',
      mobs: ['magmaSlime', 'salamander', 'emberImp', 'fireSpirit', 'rockGolem', 'lavaSnake'] },
    { id: 4, name: '氷の神殿', bg: 'bg_ice', spins: 6, boss: 'golem', bossBg: 'bg_ice',
      mobs: ['bat', 'snowman', 'ghost', 'icicle', 'wolf'] },
    { id: 5, name: '魔王城', bg: 'bg_castle_dark', spins: 6, boss: 'maou', bossBg: 'bg_throne',
      mobs: ['knight', 'eye', 'imp', 'gargoyle', 'muteDoll', 'inkKnight'], elite: 'shadowKnight' },
    { id: 6, name: '魔界', bg: 'bg_abyss_road', spins: 5, boss: 'kyFirstName', bossBg: 'bg_altar', ex: true,
      mobs: ['abyssEye', 'kyShade', 'kyNameWraith', 'kyVoidChoir', 'kyShiftDragon'], elite: 'abyssDragon' },
  ];

  // レア・限定のダンジョン。第2〜4章のどれかと差し替わる(はじまりの草原と魔王城は変わらない)
  // kind: 'rare' は確率で差し替わる(at がその章。star はどの章でも)、'only' は分かれ道で選んだときだけ
  // reels: その章のあいだ、R以上が出やすくなる能力  note: 着いたときのひとこと  perk: 遊び方に出す説明
  const DUNGEONS = {
    cove: { kind: 'rare', at: 2, name: 'さざなみの入り江', bg: 'bg_cove', boss: 'trialShell',
      mobs: ['crab', 'gull', 'hermit', 'octopus'], note: '宝箱がひとつ多く見つかりそうだ。', perk: '章の終わりの宝箱が1つ増える' },
    library: { kind: 'rare', at: 3, name: '忘れられた大書庫', bg: 'bg_library', boss: 'librarian', reels: ['mag', 'int'],
      mobs: ['bookMon', 'lostWords', 'mimic', 'kyBookGolem'], note: '魔力と知力が伸びやすい。', perk: '魔力と知力が伸びやすい' },
    crystal: { kind: 'rare', at: 4, name: '水晶の洞窟', bg: 'bg_crystal', boss: 'trialPrism',
      mobs: ['kyPrismSlime', 'kyCrystalGolem', 'kyGlassSerpent', 'kyGlassWarden', 'kyCrystalShade', 'kyCrystalMoth'], note: 'きらめきスライムが出やすい。', perk: 'きらめきスライムが出やすい' },
    star: { kind: 'rare', at: 0, name: '星降る高原', bg: 'bg_star', boss: 'starOracle',
      mobs: ['starMote', 'moonHare', 'cometDrake', 'constellation'], note: 'ここではCが出ない。', perk: 'Cが出ない' },
    desert: { kind: 'only', at: 3, name: 'まぼろしの砂漠', bg: 'bg_desert', boss: 'sphinx', reels: ['spd', 'luk'],
      mobs: ['scorpion', 'mummy', 'sandMole', 'mirageFox', 'boneLizard'], note: '素早さと運が伸びやすい。', perk: '素早さと運が伸びやすい' },
    dragon: { kind: 'only', at: 4, name: '竜の谷', bg: 'bg_dragon', boss: 'stormLord',
      mobs: ['rockDrake', 'thunderBird', 'dragon', 'wyvern', 'harpy'], note: 'SSRとURが出やすいが、谷の主は手ごわい。', perk: 'SSRとURが出やすい。中ボスが強い' },
  };
  // 封印の扉の隠しボス(通ってきたダンジョンで決まる。ここに無いダンジョンはキマイラ)と、闘技場の相手
  const SEAL_BOSS = { dragon: 'ancientDragon', desert: 'trialTide', other: 'chimera' };
  const ARENA_BOSS = 'trialStance';

  // 敵の名前(list.csv の名前をもとに、一部をわかりやすい名前に変えている)
  const MONSTERS = {
    slime: 'しずくスライム', bird: 'なまけ鳥', rabbit: 'あばれウサギ', rock: 'いしころん', sprout: 'いたずら若葉',
    rat: 'かげネズミ', wellLord: '井戸のヌシ',
    mushroom: 'どくキノコ', butterfly: 'ささやき蝶', snake: '森のへび', owl: 'ものしりフクロウ',
    mossSlime: 'こけスライム', treant: '古木の番人', spider: '森の大蜘蛛',
    magmaSlime: 'マグマスライム', salamander: 'ひのこトカゲ', emberImp: 'ひのこ小鬼', fireSpirit: 'ほむら火の精',
    rockGolem: 'ようがん岩人', lavaSnake: 'ようがん大蛇', flameLord: '焔の魔人イフリド',
    bat: 'こおりコウモリ', snowman: 'ゆきだるま', ghost: 'こごえる亡霊', icicle: 'つららの精', wolf: 'ゆきおおかみ',
    kirameki: 'きらめきスライム', golem: '氷の巨像',
    knight: '骸骨騎士', eye: '沈黙の目', imp: 'いたずら悪魔', gargoyle: 'ガーゴイル', muteDoll: 'のろいの人形',
    inkKnight: '墨染めの兵', shadowKnight: '影の近衛騎士', maou: '魔王ゾルヴァーグ', maou2: '真・魔王ゾルヴァーグ',
    abyssEye: '深淵の眼', kyShade: 'さまよう影', kyNameWraith: '魔界の亡者', kyVoidChoir: '虚ろな聖歌隊',
    kyShiftDragon: '紫炎の竜', abyssDragon: '深淵竜', kyFirstName: '邪神ドゥルガノス',
    crab: 'よろいガニ', gull: 'うみどり', hermit: 'やどかり兵', octopus: 'すみダコ', trialShell: '千枚甲の大亀',
    bookMon: 'かみつく本', lostWords: 'わすれ言葉', mimic: 'ミミック', kyBookGolem: '書架の巨人', librarian: '忘却の書の主',
    kyPrismSlime: '虹晶溜まり', kyCrystalGolem: '水晶の巨兵', kyGlassSerpent: '玻璃の蛇', kyGlassWarden: '玻璃の守り手',
    kyCrystalShade: '水晶の影', kyCrystalMoth: '水晶蛾', trialPrism: '七色の守り手',
    starMote: 'ほしくず', moonHare: 'つきうさぎ', cometDrake: 'ほうき星竜', constellation: '星座の番人', starOracle: '星詠みの巫女ステラ',
    scorpion: '砂さそり', mummy: 'さまよう包帯', sandMole: 'すなもぐら', mirageFox: 'まぼろし狐', boneLizard: 'ほねトカゲ', sphinx: '砂の賢者スフィンクス',
    rockDrake: 'いわ竜', thunderBird: 'いかずち鳥', dragon: 'ことばくい竜', wyvern: 'ワイバーン', harpy: 'うたうハーピー', stormLord: '嵐の鳥王',
    trialStance: '構えの武神', ancientDragon: '古竜グラドス', trialTide: '砂鳴きの巨人', chimera: 'キマイラ',
  };

  // 武器の種類。stat は上がるステータス。鍛冶の里の打ち直しは、同じ種類の中でだけ行う(剣が斧や弓になることはない)
  const WEAPON_TYPES = {
    sword: { name: '剣', stat: 'atk' }, axe: { name: '斧', stat: 'atk' }, spear: { name: '槍', stat: 'atk' },
    club: { name: '槌・こん棒', stat: 'atk' }, claw: { name: '爪', stat: 'atk' }, staff: { name: '杖', stat: 'mag' },
    bow: { name: '弓', stat: 'spd' }, dagger: { name: '短剣', stat: 'spd' }, boomerang: { name: 'ブーメラン', stat: 'spd' },
  };
  // 武器: [名前, 種類]。並びは weapons.png(10列×6行)と同じ
  const W = (list) => list.map((x) => ({ name: x[0], type: x[1], stat: WEAPON_TYPES[x[1]].stat }));
  const WEAPONS = [
    W([['ひのきの棒', 'club'], ['こんぼう', 'club'], ['さびた剣', 'sword'], ['石の斧', 'axe'], ['竹の槍', 'spear'],
       ['木の杖', 'staff'], ['狩人の弓', 'bow'], ['銅のナイフ', 'dagger'], ['石の槌', 'club'], ['木こりの斧', 'axe']]),
    W([['銅の剣', 'sword'], ['兵士の剣', 'sword'], ['鉄の槍', 'spear'], ['鉄の斧', 'axe'], ['鉄の爪', 'claw'],
       ['モーニングスター', 'club'], ['旅人の杖', 'staff'], ['樫の杖', 'staff'], ['ショートボウ', 'bow'], ['鋼のナイフ', 'dagger']]),
    W([['鋼の剣', 'sword'], ['銀のレイピア', 'sword'], ['曲刀シャムシール', 'sword'], ['騎士の槍', 'spear'], ['バトルアックス', 'axe'],
       ['ウォーハンマー', 'club'], ['魔導士の杖', 'staff'], ['ロングボウ', 'bow'], ['ミスリルの短剣', 'dagger'], ['疾風のブーメラン', 'boomerang']]),
    W([['炎の剣', 'sword'], ['ルーンブレード', 'sword'], ['紅蓮の大剣', 'sword'], ['魔獣殺しの剣', 'sword'], ['氷の槍', 'spear'],
       ['雷鳴の斧', 'axe'], ['大地の槌', 'club'], ['賢者の杖', 'staff'], ['破魔の弓', 'bow'], ['影の短剣', 'dagger']]),
    W([['王者の剣', 'sword'], ['英雄の剣', 'sword'], ['覇者の大剣', 'sword'], ['月光の刀', 'sword'], ['聖騎士の槍', 'spear'],
       ['巨人の斧', 'axe'], ['黄金の爪', 'claw'], ['大魔導の杖', 'staff'], ['太陽の弓', 'bow'], ['精霊の短剣', 'dagger']]),
    W([['虹の聖剣', 'sword'], ['暁の聖剣', 'sword'], ['光の王剣', 'sword'], ['救世の剣', 'sword'], ['時空の刃', 'sword'],
       ['天雷の神槍', 'spear'], ['始原の大斧', 'axe'], ['星砕きの槌', 'club'], ['創世の杖', 'staff'], ['世界樹の弓', 'bow']]),
  ];
  // 1段上のレア度に同じ種類の武器がないときは、その武器のまま鍛え直す。そのとき名前の後ろに付ける
  const WEAPON_FORGED = '・改';
  const WEAPON_BONUS = [4, 8, 14, 22, 32, 44]; // レア度ごとの、武器が伸ばす能力の伸び

  // リールの絵柄。0〜5 はレア度(C〜UR)と同じ番号。reel_icons.png の並びと同じ
  const SYM = { replay: 6, god: 7 };
  const SYM_NAME = { 6: 'リプレイ', 7: 'スター' };
  // 揃い役の形。リールは横4×縦2(上の段が 0〜3、下の段が 4〜7)
  const PATTERNS = {
    three: { name: '3つそろい' }, four: { name: '4つそろい' }, row: { name: '横一列' }, square: { name: '四角そろい' },
    six: { name: '6つそろい' }, rect: { name: '大四角そろい' }, all: { name: '全部そろい' },
    full: { name: 'フルハウス' }, straight: { name: 'ストレート' }, // 絵柄が2種類だけ / リプレイとスターを入れた8種類の絵柄が1つずつ
  };

  // アイテム: 並びは items.png と同じ。w は出やすさ
  const ITEMS = [
    { k: 'lshield', name: '革の盾', add: { def: 8 }, w: 1 },
    { k: 'ishield', name: '鉄の盾', add: { def: 14 }, w: 1 },
    { k: 'armor', name: '騎士の鎧', add: { def: 10, hp: 10 }, w: 1 },
    { k: 'robe', name: '魔法のローブ', add: { mag: 16 }, w: 1 },
    { k: 'book', name: '賢者の書', add: { int: 18 }, w: 1 },
    { k: 'boots', name: '疾風の靴', add: { spd: 18 }, w: 1 },
    { k: 'ring', name: '守りの指輪', add: { def: 8, hp: 8 }, w: 1 },
    { k: 'coin', name: '幸運のコイン', add: { luk: 18 }, w: 1 },
    { k: 'necklace', name: '命の首飾り', add: { hp: 24 }, w: 1 },
    { k: 'tear', name: '女神の涙', add: {}, w: 0.35, note: '魔王・邪神との戦いで一度だけ復活する' },
    { k: 'crest', name: '英雄の紋章', add: { atk: 18 }, w: 1 },
    { k: 'feather', name: '妖精の羽根', add: { cha: 18 }, w: 1 },
  ];

  // 仲間: sheet は画像名。by は出会いの判定で見る能力。again は、一度断ったあと再会して加わるときのひとこと
  // fx は戦闘での働き: 書いていなければ追撃 / heal 回復 / cheer 鼓舞(勇者の一撃を強くする) / wild 大当たりか空振りか / revive 勇者が倒れたら蘇らせる
  // same は「見た目だけが違う同じ仲間」の印。同じ same の仲間は、どちらか1人しか加わらない
  // leave は、断って去るときの文(書いていなければ「静かに首を振り、去っていった…」)
  // scarce は、条件に合っても現れにくい仲間の印(現れる確率は engine.js の T.fairyP)
  const ALLIES = [
    { k: 'warrior', name: '戦士', sheet: 'ally_warrior', by: 'atk', act: '大斧を振り下ろした', again: '「いい面構えになったな。この斧、お前に預けよう」' },
    { k: 'mage', name: '魔法使い', sheet: 'ally_mage', by: 'mag', act: '炎の呪文を唱えた', again: '「あの時より、ずっと頼もしくなったわね。一緒に行きましょう」' },
    { k: 'sage', name: '賢者', sheet: 'ally_sage', by: 'int', act: '光の書を開いた', again: '「旅がそなたを育てたようじゃな。知恵を貸そう」' },
    { k: 'thief', name: '盗賊', sheet: 'ally_thief', by: 'spd', act: '死角から斬りつけた', again: '「へっ、またアンタか。…しょうがねえ、ついてってやるよ」' },
    { k: 'priest', name: '僧侶', sheet: 'ally_priest', by: 'hp', fx: 'heal', same: 'priest', act: '癒やしの祈りを捧げた', again: '「再びお会いできたのも神のお導き。お供いたします」' },
    { k: 'priest2', name: '僧侶', sheet: 'ally_priest2', by: 'hp', fx: 'heal', same: 'priest', act: '癒やしの祈りを捧げた', again: '「また会えましたね。今度こそ、力にならせてください」' },
    { k: 'dancer', name: '踊り子', sheet: 'ally_dancer', by: 'cha', fx: 'cheer', act: '鼓舞の舞を踊った', again: '「あら、また会ったわね。いいわ、あなたのために踊ってあげる」' },
    { k: 'beast', name: '獣人', sheet: 'ally_beast', by: 'luk', fx: 'wild', act: '爪を振りかぶった', again: '「にゃはは、また会ったね！ よし、今度はついていくよ」' },
    { k: 'fairy', name: '妖精', sheet: 'ally_fairy', by: 'def', fx: 'revive', scarce: true, act: '光を放った', again: 'は嬉しそうに、勇者のまわりをくるりと舞った。', leave: 'はふわりと舞い上がり、どこかへ飛んでいった…' },
    { k: 'dragonkin', name: '龍族の槍騎士', sheet: 'ally_dragonkin', by: 'all', act: '龍槍で貫いた', again: '「再びまみえるとは、これも龍の導きか。我が槍を預けよう」', rare: true },
  ];

  const HEROINES = [
    { k: 'childhood', name: '幼なじみ', sheet: 'heroine_childhood', line: '「心配で、ここまで追いかけてきちゃった。必ず帰ってきてね」' },
    { k: 'princess', name: '王女', sheet: 'heroine_princess', line: '「勇者さま、どうかこの国に光を」' },
    { k: 'demon', name: '魔族の娘', sheet: 'heroine_demon', line: '「人と魔族が、争わずに済む日は来るのかしら」' },
  ];

  // 素性(生い立ち)。冒険の最初に1リールのスロットで決まる。並びは origins.png(横5×縦6、行がレア度)と同じ
  // ORIGIN_W: レア度の出やすさ(%)。素質(設定)とは関係なく、いつもこの割合
  // s: 初期能力(HP, 攻撃力, 防御力, 魔力, 知力, 素早さ, 魅力, 運)  good / bad: 得意・苦手な能力  all: 全能力が得意(倍率)
  // w: 最初の武器 [色, 番号]  items: 最初の持ち物  perk: 特典(ally 仲間の加入率, bond ヒロインと心が通じる確率, dragon 龍族の出現率)
  const ORIGIN_W = [40, 30, 17, 9, 3.3, 0.7];
  const ORIGIN_LIST = [
    ['villager', 0, 'ただの村人', [5, 5, 5, 5, 5, 5, 5, 5], [], [], [0, 0], [], null],
    ['farmer', 0, '農家の子', [10, 6, 7, 3, 3, 5, 5, 5], ['hp'], ['mag'], null, [], null],
    ['shepherd', 0, '羊飼い', [6, 4, 5, 4, 5, 7, 8, 6], ['cha'], ['atk'], [0, 5], [], null],
    ['fisher', 0, '漁師の子', [8, 7, 5, 3, 4, 6, 4, 8], ['luk'], ['int'], null, [], null],
    ['orphan', 0, 'みなしご', [4, 5, 4, 4, 5, 9, 3, 10], ['spd'], ['cha'], null, [], null],

    ['woodcutter', 1, '木こり', [10, 13, 8, 3, 4, 6, 6, 8], ['atk'], ['mag'], [0, 9], [], null],
    ['hunter', 1, '狩人', [7, 9, 6, 4, 6, 13, 5, 8], ['spd'], ['def'], [0, 6], [], null],
    ['peddler', 1, '行商人の子', [6, 5, 5, 5, 8, 6, 10, 8], ['cha', 'luk'], ['atk'], null, ['coin'], null],
    ['acolyte', 1, '見習い僧', [9, 4, 8, 9, 9, 5, 9, 5], ['hp', 'mag'], ['spd'], null, [], null],
    ['smith', 1, '鍛冶屋の弟子', [9, 10, 12, 3, 6, 5, 5, 6], ['def'], ['mag'], [1, 0], [], null],

    ['soldier', 2, '新米兵士', [13, 14, 13, 4, 6, 9, 7, 8], ['atk', 'def'], ['mag'], [1, 1], ['lshield'], null],
    ['student', 2, '魔法学院の生徒', [7, 4, 6, 16, 15, 8, 9, 9], ['mag', 'int'], ['atk'], [1, 6], [], null],
    ['bandit', 2, '盗賊団の下っ端', [8, 10, 6, 5, 8, 17, 6, 14], ['spd', 'luk'], ['cha'], [1, 9], [], null],
    ['minstrel', 2, '旅芸人', [8, 7, 7, 8, 9, 11, 16, 10], ['cha'], [], null, [], { ally: 0.1 }],

    ['knight', 3, '若き王国騎士', [18, 17, 18, 5, 9, 10, 11, 8], ['atk', 'def'], ['mag'], [2, 0], ['ishield'], null],
    ['courtmage', 3, '宮廷魔導士の弟子', [9, 5, 8, 21, 20, 10, 11, 10], ['mag', 'int'], ['atk'], [2, 6], ['robe'], null],
    ['noble', 3, '没落貴族の子', [10, 10, 9, 9, 13, 10, 20, 13], ['cha', 'int'], ['hp'], null, ['ring'], { bond: 0.15 }],
    ['mercenary', 3, '傭兵団育ち', [19, 20, 13, 4, 6, 13, 8, 12], ['hp', 'atk'], ['int'], [2, 4], ['necklace'], null],
    ['phantom', 3, '大怪盗の弟子', [9, 11, 8, 7, 12, 21, 10, 17], ['spd', 'luk'], ['def'], [2, 8], ['boots'], null],

    ['dragonblood', 4, '龍族の末裔', [22, 20, 16, 14, 10, 14, 10, 10], ['hp', 'atk'], ['cha'], [3, 4], [], { dragon: 0.3 }],
    ['royal', 4, '王家の落とし子', [14, 14, 14, 14, 14, 14, 20, 12], ['cha', 'luk'], [], [3, 0], ['crest'], { ally: 0.15 }],
    ['sagekin', 4, '大賢者の孫', [12, 8, 11, 24, 24, 13, 12, 12], ['mag', 'int'], ['atk'], [3, 7], ['book'], null],
    ['general', 4, '大将軍の息子', [22, 20, 22, 6, 11, 11, 14, 10], ['atk', 'def'], ['mag'], [3, 3], ['armor'], null],
    ['fairy', 4, '妖精に育てられた子', [11, 9, 9, 17, 13, 22, 14, 21], ['spd', 'luk'], ['def'], [3, 8], ['feather'], null],

    ['goddess', 5, '女神に選ばれし子', [18, 18, 18, 18, 18, 18, 18, 19], [], [], [4, 0], ['tear'], null, 1.2],
    ['herokin', 5, 'いにしえの勇者の子孫', [22, 24, 20, 14, 14, 18, 17, 16], ['hp', 'atk', 'def'], [], [4, 1], ['crest'], null],
    ['archmage', 5, '大魔導士の生まれ変わり', [14, 10, 14, 30, 28, 16, 16, 17], ['mag', 'int'], [], [4, 7], ['robe', 'book'], null],
    ['starchild', 5, '星に愛されし子', [15, 13, 13, 15, 15, 24, 24, 26], ['spd', 'cha', 'luk'], [], [4, 9], ['coin'], { ally: 0.15, bond: 0.15 }],
    ['demonblood', 5, '魔王の血を引く者', [22, 25, 14, 25, 15, 16, 8, 20], ['hp', 'atk', 'mag'], ['cha'], [4, 3], ['ring'], null],
  ];
  // origins.png がまだ無いときに、絵の代わりに出す一文字(ORIGIN_LIST と同じ並び)
  const ORIGIN_MARK = '村農羊漁孤樵狩商僧鍛兵学盗芸騎魔貴傭怪龍王賢将妖女勇導星血';
  const tierCount = [0, 0, 0, 0, 0, 0];
  const ORIGINS = ORIGIN_LIST.map((x, i) => ({ mark: ORIGIN_MARK[i], k: x[0], tier: x[1], col: tierCount[x[1]]++, name: x[2], s: x[3], good: x[4], bad: x[5], w: x[6], items: x[7], perk: x[8] || {}, all: x[9] || 0 }));

  const JOBS = { hp: '重戦士', atk: '剣士', def: '守護騎士', mag: '魔導士', int: '軍師', spd: '疾風の剣士', cha: '吟遊剣士', luk: '遊び人' };

  // ランダムで付く名前(1000個)。名前を入れなかったときに、この中から選ばれる。ランキングに載るので、種類を多くしてある。
  // 数を変えても乱数の使い方は同じなので、冒険の中身(確率)は変わらない
  const NAMES = (
    'アレン ロイ カイ レオ ユウ リュカ シオン ノア ハルト テオ ルーク アッシュ アルト イアン ウィル エリオ オスカー カイル キース クロム ' +
    'ケイン コール サイラス ジーク ジェイド ジン シモン セス ゼノ ソル ダリル ディーン テッド トーマ ナギ ニコ ネロ ノエル ハル バーン ' +
    'ヒュー フィン ブラム ヘクター ベル ホーク マルク ミロ ムーア メルク モリス ヤマト ユーリ ヨハン ライ ラルフ リオ リック ルカ レイ ' +
    'レン ロラン ウォルト アイク アベル イザーク ヴァン エド エルク オルト ガイ カナタ ギル クライド グレン ケント ゴードン サム シド ジャン ' +
    'シュウ セイル ソラ タクト ダン ツバサ ティム トビー ナッシュ ハヤテ パーシー ピート フリオ ベン マシュー ミカ ユージン ラウル リーフ ロック ' +
    'アーサー アーロン アダム アラン アルバート アルフ アルフレッド アレックス アンディ アンソニー アントン アーネスト アーノルド アイザック イーサン イライジャ ヴィクター ウィリアム ウェイン ウォーレン ' +
    'ウォルター エイダン エディ エドガー エドワード エリック エリオット エルマー エヴァン オーウェン オースティン オリバー カーター カール カーティス ガブリエル ギルバート クリス クリフ グラント ' +
    'グレッグ ケビン ケネス コナー コリン サイモン サミュエル ジェイク ジェイコブ ジェイソン ジェームズ ジェフ ジェラルド ジャック ジャスティン ジョエル ジョージ ジョシュ ジョセフ ジョナサン ' +
    'ジョン ジュリアン スコット スタン スティーブ セオドア ダグラス ダニエル チャーリー チェスター デイブ デニス デレク トニー トム トラヴィス トレバー ニール ネイサン ノーマン ' +
    'ハーヴィー ハリー バリー ハロルド ハワード ハンク パトリック ピーター ヒューゴ フィリップ フランク フレッド ブライアン ブラッド ブルース ブレイク ヘンリー ベネット ポール ボブ ' +
    'マーカス マーク マーティン マイク マイルズ マックス マット ミッチ ライアン ライナス ラッセル ランス ランディ リアム リチャード ルイス ルーカス レイモンド レックス レスター ' +
    'ロイド ロジャー ロバート ロビン ロナルド ローガン ローランド ワイアット アキト アキラ アサヒ アツシ アユム イオリ イサム イツキ イブキ エイジ カイト カケル ' +
    'カズキ カズマ ガク キョウ キョウヤ ケイ ケイタ ケン ケンジ ケンタ コウ コウキ コウタ ゴウ サク サトル シュン ショウ ショウタ シン ' +
    'シンジ ジュン スバル セイジ セイヤ ソウ ソウタ ソウマ タイガ タイチ タカシ タクミ タクヤ タケル タツヤ ダイキ ダイチ チアキ ツカサ テツ ' +
    'テツヤ トウマ トウヤ トシ トモヤ ナオ ナオキ ナオト ナツキ ノゾム ノボル ハジメ ハヤト ハルキ ハルマ ヒカル ヒビキ ヒロ ヒロト ヒロキ ' +
    'フウマ フミヤ マコト マサキ マサト マサル ミナト ミツル ユウキ ユウジ ユウタ ユウト ユウマ ユキト ヨウ ヨウタ リク リュウ リュウセイ リョウ ' +
    'リョウタ リョウマ ルイ レイジ レント アーク アーヴィン アイオン アスター アズール アルヴィス アルカ アーデン アストル アゼル アルマ イシュト ヴァイス ヴェイン ヴォルク ' +
    'エイル エリク エルド エルン エレク オーリン オズ オルフェ カイン カデル カリス ガルド ガレス キアン クーガ グラン クロウ ゲイル ケルン コルト ' +
    'ザイン サイ ザック シアン シエル ジェス シグ シルヴァ ジル セイン セト ゼフ ゼル ソーマ タリス ダリオ ティーグ ディル テラ デューク ' +
    'トーリ トリス ドレイク ノクス ノルン ハーツ バッシュ パズ ハイネ バルト ヒース ファング フェイ フォルテ ブレイズ フロイ ベイル ヘイズ ボルト マグナ ' +
    'ミスト ユーゴ ライル ラグ ラスティ リーヴ リゲル リッド ルーン ルクス レイヴ レグ ロア ロウ ロッド ロキ ワイズ ヴィル ウル エスト ' +
    'オーブ アクセル アルベルト エーリヒ エミール エルンスト オットー カスパー クラウス クルト ゲオルク コンラート ジークフリート ディルク テオドール ニクラス ハインツ ハンス フーゴ フェリクス ' +
    'フランツ フリッツ ベルント ヘルマン マティアス ミヒャエル ユルゲン ヨーゼフ ラインハルト ルッツ ルドルフ レオン ロルフ ヴァルター ヴィルヘルム ヴォルフ エリアス オラフ グスタフ スヴェン ' +
    'ビョルン ラース レイフ エイナル トール ハーラル シグルド ラグナル ヨルン アンリ エティエン ガストン ジェラール ジュール セドリック ダミアン ニコラ パスカル ピエール フェリックス ' +
    'フランソワ マルセル ミシェル リュック ルネ レミ アルド アンジェロ エンツォ ジーノ ダンテ チェザーレ トニオ ニーノ パオロ ピエトロ ファビオ マッテオ マルコ ルチオ ' +
    'レナート ロレンツォ ロメオ アントニオ ジュリオ アレホ エステバン カルロス ガエル セルジオ ディエゴ パブロ フェルナン ペドロ マテオ ミゲル ラファエル ラモン リカルド ロドリゴ ' +
    'ハビエル ホセ ホルヘ アオ アオイ アオト アキ アキヒロ アキヤ アサト アスカ アタル アツキ アツト アツヤ アマネ アヤト アラタ イクト イサミ ' +
    'イズミ イッセイ イッペイ エイキ エイスケ エイタ オウガ オウスケ オサム カイセイ カイリ カオル カズ カズト カズヤ カズヒロ カツキ カツヤ カナメ カナト ' +
    'ガクト キイチ キョウスケ キョウヘイ キヨシ ギン ギンジ クウ ケイイチ ケイゴ ケイジ ケイスケ ケイト ケンイチ ケンゴ ケンスケ ケンヤ ゲン ゲンキ ゲンタ ' +
    'コウイチ コウジ コウスケ コウセイ コウヘイ コウマ コタロウ サイト サキト シズマ シドウ シノブ シュウジ シュウト シュウヘイ シュウヤ シュンスケ シュンタ シュンヤ ショウゴ ' +
    'ショウヘイ ショウマ ショウヤ シロウ シンイチ シンゴ シンタ シンヤ ジュンイチ ジュンペイ ジュンヤ ジョウ ジンタ スグル ススム セイ セイイチ セイゴ セイタ セナ ' +
    'ソウイチ ソウゴ ソウスケ ソウヤ タイキ タイシ タイセイ タイヨウ タカ タカト タカヒロ タカヤ タクマ タクロウ タケト タスク タダシ タツ タツキ タツミ ' +
    'ダイゴ ダイスケ チカラ チハヤ チヒロ ツヨシ テッペイ テル テルキ テンマ トウゴ トオル トキ トキヤ トシキ トシヤ トモ トモキ トモヒロ ナギサ ' +
    'ナナト ニシキ ノブ ハク ハクト ハヅキ ハヤタ ハルヒコ ハルヤ ハルユキ ヒサシ ヒデ ヒデキ ヒデト ヒトシ ヒナタ ヒュウガ ヒロシ ヒロム ヒロヤ ' +
    'フウガ フウタ フミト フユキ ホクト ホタカ マサ マサシ マサヤ マサムネ マナト マヒロ ミキヤ ミズキ ミチル ミツキ ミノル ミライ ムサシ ムツキ ' +
    'ヤスシ ユイト ユウイチ ユウゴ ユウスケ ユウセイ ユウヒ ユウヤ ユキ ユキヤ ユズル ヨシキ ヨシト ライキ リキ リクト リツ リュウジ リュウタ リュウト ' +
    'リュウマ リュウヤ リョウガ リョウスケ リョウヤ ルキ レイト レツ レンジ ロク ワタル アーチー アーウィン アイヴァン アシュトン アルヴィン アンガス アンドレ アンドリュー イーライ ' +
    'ウィンストン ウェズリー ウェス ウォード エイブ エイモス エズラ エメット エリス エルトン オーガスト オーソン オズワルド オリー カイラー ガース ガレット キャメロン キーラン クインシー ' +
    'クイン クーパー クラーク グレイ グレイソン ケイシー ケイレブ ケンドール コービー コーディ ザカリー ザンダー シェーン シドニー ジェイス ジェイデン ジェシー ジェド ジェレミー ジャレッド ' +
    'ジャスパー ジュード ジョーダン ジョナ ショーン スペンサー セバスチャン タイラー タッカー ダスティン ダレン チェイス チャド チャック デクスター デズモンド デューイ テレンス ドミニク トッド ' +
    'トビアス トリスタン ドリュー ドワイト ネイト ネッド ネルソン ノーラン ハーレー パーカー バート ハドソン ハンター ピアース ビリー フィル フォード フォレスト ブライス ブランドン ' +
    'ブレット ブロック ヘイデン ベイリー ホルト ポーター マーヴィン マーシャル マイロ マルコム メイソン モーガン モンティ ライリー ラッド ランドン リース リード ルパート ルーファス ' +
    'レジー レナード レニー ロウェル ローワン ロス ロニー ワット ワイリー ウォーカー ウィット ヴァーノン ヴィンス ヴィンセント ヴァージル ウルフ アーベル アヒム アルノ イェンス ' +
    'ウーヴェ エッカート オスヴァルト ギュンター クレメンス ゲルト ジーモン シュテファン ティモ デトレフ ノルベルト ファビアン フォルカー ブルーノ ヘルムート マルティン マンフレート ヤーコプ ユリアン ヨナス ' +
    'ライナー レオポルト ローベルト ロータル ヴィリー ヴェルナー アンデルス イェスパー エスキル オーレ クヌート トルステン ニルス ハーコン ペール マグヌス ミカエル ヨーン ルーネ エーリク ' +
    'オスカル グンナル ヘルゲ ヤール アドリアン アルマン アンセルム イヴ ウジェーヌ エドモン オリヴィエ ギヨーム クロード サシャ ジェレミ ジョルジュ シリル ドニ バスティアン バティスト ' +
    'ファブリス フロリアン ブノワ マクシム マティス ヤニック ユーグ リシャール ロマン アレッシオ ヴァレリオ エミリオ エットーレ カルロ グイド クラウディオ ジャンニ ジョヴァンニ ステファノ ダニーロ ' +
    'ティート ドメニコ ニコロ フェデリコ フランコ マウロ マッシモ ミケーレ リーノ ルッジェロ レオナルド ロベルト アグスティン アルバロ アンヘル イグナシオ エンリケ オクタビオ クリスチャン ゴンサロ ' +
    'サルバドール トマス ニコラス ハイメ フェリペ フリアン マヌエル マリアーノ ルシアーノ レアンドロ ロレンソ ヴィセンテ エクトル イバン ウーゴ アレクセイ イゴール イワン キリル セルゲイ ' +
    'ドミトリ ニコライ パーヴェル ボリス ミハイル レフ ヴィクトル ミラン トマーシュ ヤン アミル カリム サミル ジャミル タリク ナディル ハキム ファリド ラシード オマル'
  ).split(' ');

  // 称号44種。順番は仮で、主称号の優先順は自動プレイで測った珍しさ(balance.js)で決める
  const TITLES = [
    ['true', '真なる救世主', '邪神を倒す'],
    ['abyss', '魔界に散りし英雄', '邪神に敗れる'],
    ['legend', '伝説の勇者', '魔王を倒し、総合が{legendTotal}以上(上位3%)'],
    ['slayer', '魔王を討ちし者', '魔王を倒す'],
    ['unbeaten', '無敗の英雄', '中ボス全勝で魔王を倒す'],
    ['thinice', '薄氷の勝利者', '勝率30%未満で魔王を倒す'],
    ['near', 'あと一歩の勇者', '魔王のHPを残り1割以下まで削って敗れる'],
    ['fallen', '魔王城に散る', '魔王との戦いで力尽きる(仲間が1人以下)'],
    ['rescued', '仲間に救われし者', '仲間が2人以上いて、魔王との戦いで力尽きる'],
    ['halfway', '志半ばの旅人', '中ボスに2敗以上して魔王に敗れる'],
    ['home', '帰郷の人', '魔王を倒しきれず撤退し、故郷へ帰る'],
    ['s_hp', '不沈の城塞', 'HPが最も高く{sTop}以上'],
    ['s_atk', '剣聖', '攻撃力が最も高く{sTop}以上'],
    ['s_def', '鉄壁の守護者', '防御力が最も高く{sTop}以上'],
    ['s_mag', '大魔導師', '魔力が最も高く{sTop}以上'],
    ['s_int', '叡智の賢者', '知力が最も高く{sTop}以上'],
    ['s_spd', '疾風の剣士', '素早さが最も高く{sTop}以上'],
    ['s_cha', '民に愛されし者', '魅力が最も高く{sTop}以上'],
    ['s_luk', '天運の申し子', '運が最も高く{sTop}以上'],
    ['allround', '万能の勇者', '全ステータスが{allroundMin}以上'],
    ['oneskill', '一芸の求道者', '1つのステータスが他の平均の{oneskillRatio}倍以上'],
    ['magicsword', '魔法剣士', '攻撃力と魔力がともに{dualMin}以上'],
    ['paladin', '聖騎士', 'HPと防御力がともに{dualMin}以上'],
    ['rainbow3', '虹に選ばれし者', 'URを{rainbowMin}回以上出す'],
    ['gold8', '黄金の旅路', 'SSRを{goldMin}回以上出す'],
    ['rushmax', '覚醒の継承者', '覚醒RUSHを最長の5回まで続ける'],
    ['bloom', '全開花の奇跡', '全開花を出す'],
    ['freeze', '時を止めし者', 'フリーズが発生する'],
    ['grayroad', '灰色の旅路', '出目の{grayPct}%以上がC'],
    ['latebloom', '大器晩成', '魔王城での伸びが他の章の平均の{lateRatio}倍以上'],
    ['talent6', '天賦の才', '素質が設定6'],
    ['talent1win', '不屈の旅人', '素質が設定1で魔王を倒す'],
    ['c_win', '成り上がりの英雄', '素性がCで魔王を倒す'],
    ['bonds', '絆の勇者', '仲間が3人'],
    ['solo', '孤高の剣', '仲間なしで魔王を倒す'],
    ['dragon', '龍族の盟友', '龍族が仲間になる'],
    ['holysword', '聖剣の主', 'URの武器を手に入れる'],
    ['hinoki', 'ひのきの棒の英雄', 'Cの武器のまま魔王を倒す'],
    ['treasure', '宝探しの名人', '宝箱がすべてSR以上'],
    ['w_childhood', '幼なじみと歩む者', '幼なじみと結婚する'],
    ['w_princess', '王国の婿殿', '王女と結婚する'],
    ['w_demon', '光と闇を結ぶ者', '魔族の娘と結婚する'],
    ['thorn', '茨の道を征く者', '分かれ道で2回とも危険な道を選ぶ'],
    ['steady', '堅実なる旅人', '分かれ道で2回とも安全な道を選ぶ'],
  ].map((t) => ({ k: t[0], name: t[1], cond: t[2] }));

  // 分かれ道。opts の safe と risk が基本の2つ。ほか(kind: 'rare')は、確率で基本の選択肢と入れ替わって現れる
  const FORK_TAG = { safe: '安全な道', risk: '危険な道', rare: '珍しい道' };
  const FORKS = {
    1: {
      title: '旅路の選択', lead: '吟遊詩人「この先、道は二つに分かれております」', leadRare: '吟遊詩人「おや、今日は珍しい道が開いておりますな」',
      opts: {
        safe: { kind: 'safe', name: '王都の街道', img: 'fork1_safe', lines: ['仲間が加わりやすい', '伸びはふつう'] },
        risk: { kind: 'risk', name: '古代遺跡の抜け道', img: 'fork1_risk', lines: ['次の章でSSRとURが出やすい', 'Cも増える／宝箱が良くなる'] },
        desert: { kind: 'rare', name: '隊商の砂漠越え', img: 'fork1_desert', lines: ['次の章が「まぼろしの砂漠」に', '素早さと運が伸びやすい'] },
        dragon: { kind: 'rare', name: '竜の谷への山道', img: 'fork1_dragon', lines: ['第4章が「竜の谷」になる', 'SSRとURが出やすい／主は強い'] },
        star: { kind: 'rare', name: '星見の丘', img: 'fork1_star', lines: ['運が+8', '星降る高原へ続くことがある'] },
      },
    },
    2: {
      title: '決戦前夜', lead: '吟遊詩人「魔王城は目の前。最後の備えをなさいませ」', leadRare: '吟遊詩人「決戦の前に、珍しい場所へ寄れそうですぞ」',
      opts: {
        safe: { kind: 'safe', name: '聖なる泉', img: 'fork2_safe', lines: ['HPと防御力が確実に+10'] },
        risk: { kind: 'risk', name: '禁断の祭壇', img: 'fork2_risk', lines: ['半々で全ステータス+8', '外れると何も起きない'] },
        arena: { kind: 'rare', name: '闘技場', img: 'fork2_arena', lines: ['回数を使わない腕試し', '勝てば攻撃力と素早さ+12'] },
        smith: { kind: 'rare', name: '鍛冶の里', img: 'fork2_smith', lines: ['武器を同じ種類の1段上に打ち直す', '防御力+8'] },
        seal: { kind: 'rare', name: '封印の扉', img: 'fork2_seal', lines: ['回数を使わず隠しボスに挑む', '勝てば全ステータス+12'] },
      },
    },
  };

  // 結末(14種): card は絵、frame は枠の色
  const ENDINGS = {
    true: { card: 'card_true', frame: 'rainbow', label: '真の結末', cond: '邪神を倒す' },
    abyss: { card: 'card_abyss', frame: 'gold', label: '魔界に散る', cond: '魔界へ進み、邪神に敗れる' },
    wed_childhood: { card: 'card_wed_childhood', frame: 'gold', label: '幼なじみとの結婚', cond: '幼なじみと心が通じ合い、魔王を倒す' },
    wed_princess: { card: 'card_wed_princess', frame: 'gold', label: '王女との結婚', cond: '王女と心が通じ合い、魔王を倒す' },
    wed_demon: { card: 'card_wed_demon', frame: 'gold', label: '魔族の娘との結婚', cond: '魔族の娘と心が通じ合い、魔王を倒す' },
    dragon: { card: 'card_dragon', frame: 'gold', label: '竜殺しの英雄', cond: '竜の谷を通って魔王を倒す' },
    party: { card: 'card_party', frame: 'red', label: '仲間と凱旋', cond: '仲間3人とともに魔王を倒す' },
    underdog: { card: 'card_underdog', frame: 'red', label: '成り上がりの凱旋', cond: '素性がCかUCで魔王を倒す' },
    victory: { card: 'card_victory', frame: 'red', label: '魔王撃破', cond: '魔王を倒す' },
    home: { card: 'card_home', frame: 'green', label: '帰郷', cond: '魔王を倒しきれずに撤退する' },
    rescued: { card: 'card_rescued', frame: 'blue', label: '仲間に救われて', cond: '仲間が2人以上いて、魔王に敗れる' },
    defeat: { card: 'card_defeat', frame: 'green', label: '魔王に敗北', cond: '魔王に敗れる' },
    legacy: { card: 'card_legacy', frame: 'gray', label: '受け継がれる剣', cond: '中ボスに2敗以上して、魔王に敗れる(半々で出る)' },
    fallen: { card: 'card_fallen', frame: 'gray', label: '志半ば', cond: '中ボスに2敗以上して、魔王に敗れる(半々で出る)' },
    lost: { card: 'card_defeat', frame: 'gray', label: '旅の途中で力尽きる', cond: '魔王城にたどり着く前に、中ボスに倒される(オリパ)' },
  };

  const originOf = (k) => ORIGINS.find((o) => o.k === k) || null;
  const itemOf = (k) => ITEMS.find((x) => x.k === k) || null;

  return { originOf, itemOf, STATS, RARITY, TALENT_W, CHAPTERS, DUNGEONS, SEAL_BOSS, ARENA_BOSS, MONSTERS, WEAPON_TYPES, WEAPONS, WEAPON_BONUS, WEAPON_FORGED, SYM, SYM_NAME, PATTERNS, ITEMS, ALLIES, HEROINES, ORIGINS, ORIGIN_W, JOBS, NAMES, TITLES, FORKS, FORK_TAG, ENDINGS };
});
