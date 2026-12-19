/* 音の割り当て表。
   このフォルダに音声ファイル(mp3 / ogg)を置き、下の表に「音の名前: 'ファイル名'」を書くと、
   その音だけ合成音からファイルに切り替わる。書いていない音は合成音のまま鳴る。
   音量を変えたいときは「音の名前: ['ファイル名', 0.7]」のように書く(1 がそのまま)。

   BGM(ループ)   bgm_title bgm_field1 bgm_field2 bgm_castle bgm_rush bgm_boss bgm_maou bgm_abyss bgm_god bgm_end_win bgm_end_lose
   ジングル      j_mid j_maou j_lose j_join j_chest j_wed j_rainbow j_true j_levelup j_origin
   スロット      spin reel stop0 stop1 stop2 stop3 stop4 stop5 count omen1 omen2 slow promote revive combo bloom
   RUSH・特殊    rush_in rush_cont rush_end freeze kira
   戦闘          appear hit crit magic special hurt dodge die assist heal
   画面          ok select fork drum drum_end chest_open card chapter coin dark

   例: bgm_title: 'title.mp3', stop5: ['rainbow_stop.ogg', 0.8]

   BGM のファイルは「bgm_曲名: ['ファイル名', 音量, ループ開始(秒), ループ終了(秒)]」と書く。ループ終了まで来たらループ開始へ戻る。
   止めた位置を曲ごとに覚えていて、次に鳴らすときは続きから鳴る。ファイルは tools/build_bgm.py で作る(ループ位置と音量もそこで出る)。
   今あるのは title / dungeon(第1〜5章。field1・field2・castle の代わり)/ rush / abyss の4曲。
   中ボス戦・魔王戦はダンジョンの曲、邪神戦は魔界の曲、結末はタイトルの曲をそのまま流す(ゲーム側で、その曲名を呼んでいる)。
   合成の曲(boss / maou / god / end_win / end_lose を含む)は、ファイルを読み込めなかったときの代わりとして残してある。

   se_ で始まるファイルは「効果音ラボ」(https://soundeffect-lab.info/)の音を、
   長さと音量をそろえて加工したもの(tools/build_sfx.py)。コメントは元の音の題名。
   ここに無い音(回転音、停止音、敵を倒した音、章の切り替え、魔王撃破・UR・真の結末のジングル)は合成音。 */
window.DQ_AUDIO_FILES = {
  // BGM(ユーザー作。音量は4曲の大きさがそろうように決めた値)
  bgm_title: ['bgm_title.mp3', 0.52, 1.700, 28.167],      // タイトル、素性の決定、王の言葉、結末
  bgm_dungeon: ['bgm_dungeon.mp3', 0.44, 1.700, 176.950], // 第1〜5章の道中、中ボス戦、魔王戦
  bgm_rush: ['bgm_rush.mp3', 0.49, 1.700, 58.717],        // 覚醒RUSH
  bgm_abyss: ['bgm_abyss.mp3', 0.51, 1.700, 117.200],     // EX 魔界の道中、邪神戦
  // スロット
  omen1: 'se_omen1.mp3',           // キラッ1(予告・弱、めずらしい仲間)
  omen2: 'se_omen2.mp3',           // きらーん1(予告・強、フリーズ明け)
  slow: 'se_slow.mp3',             // 心臓の鼓動2(じらし)
  promote: 'se_promote.mp3',       // ひらめく2(昇格)
  revive: 'se_revive.mp3',         // パワーチャージ(復活)
  combo: 'se_combo.mp3',           // クイズ正解3(揃い役)
  bloom: 'se_bloom.mp3',           // シャキーン3(全開花、祭壇の成功)
  // RUSH・特殊
  rush_in: 'se_rush_in.mp3',       // ジャジャーン(覚醒RUSH突入)
  rush_end: 'se_rush_end.mp3',     // トランペットのグリスダウン(RUSH終了、仲間に断られた)
  freeze: 'se_freeze.mp3',         // スローモーション(フリーズ)
  kira: 'se_kira.mp3',             // きらきら輝く1(きらめきスライム)
  // 戦闘
  appear: 'se_appear.mp3',         // 驚く(敵・仲間・宝箱の登場)
  hit: 'se_hit.mp3',               // 剣で斬る2
  crit: 'se_crit.mp3',             // 剣で斬る1(会心)
  magic: 'se_magic.mp3',           // 火炎魔法1
  special: 'se_special.mp3',       // 雷魔法4(URの必殺)
  hurt: 'se_hurt.mp3',             // 打撃2(勇者が受けた)
  dodge: 'se_dodge.mp3',           // 剣の素振り2(空振り)
  assist: 'se_assist.mp3',         // ナイフで切る(仲間の加勢)
  heal: 'se_heal.mp3',             // 回復魔法1
  // 画面
  ok: 'se_ok.mp3',                 // 決定ボタンを押す3
  select: 'se_select.mp3',         // カーソル移動5
  fork: 'se_fork.mp3',             // クイズ出題1(分かれ道)
  drum: 'se_drum.mp3',             // ドラムロール(勝率の表示)
  drum_end: 'se_drum_end.mp3',     // ロールの閉め
  chest_open: 'se_chest_open.mp3', // 宝箱を開ける
  card: 'se_card.mp3',             // タイトル表示(結果カード)
  dark: 'se_dark.mp3',             // ホラータイトル表示音(暗転、祭壇)
  // ジングル
  j_levelup: 'se_j_levelup.mp3',   // レベルアップ(きらめきスライム撃破)
  j_chest: 'se_j_chest.mp3',       // アイテムを入手2
  j_join: 'se_j_join.mp3',         // 成功音(仲間の加入、ヒロインとの出会い)
  j_mid: 'se_j_mid.mp3',           // ラッパのファンファーレ(中ボス撃破)
  j_lose: 'se_j_lose.mp3',         // 呪いの旋律(敗北)
  j_wed: 'se_j_wed.mp3',           // 教会の鐘2(結婚)
  j_origin: 'se_j_origin.mp3',     // ジャン！(素性の決定)
};
