# トレカカフェ クラブクラブ|オリパ購入・抽選システム(動画演出版 v7)

## プロジェクト概要
- **名称**: クラブクラブ オリパ抽選システム
- **目的**: 店頭タブレット/モニター(16:9横画面)で運用するオリジナルパック(オリパ)の販売・抽選・演出システム
- **v7の変更点**: 従来のポーカー演出(poker.js/45種)を廃止し、**演出を全て動画に変更**。管理画面からレア度(演出ランク)ごとに動画をアップロードできる。フロントの購入〜番号選択〜結果表示の仕組み・管理画面(オリパ管理/景品カタログ/履歴/設定)はそのまま移植。

## 公開URL
- **サンドボックス(開発用)**: https://3000-ihspupdc3rbbwejdxh0nc-ea026bf9.sandbox.novita.ai/
- **設定画面(管理用)**: `/admin`
- **初期パスワード**: `0418`(管理画面ログイン・抽選スタッフ確認とも/設定画面から変更可能)
- **本番**: 未デプロイ(下記「デプロイ」参照)

## 実装済み機能

### 設定画面(/admin)
- パスワードロック(0418・変更可能)
- 複数オリパの作成・管理(下書き→公開→非公開→完売のステータス管理)
- 1口あたりの金額・総口数(最大100,000口)設定、サムネイル画像アップロード
- あたり/ハズレを種類数無制限で設定(名前・画像・口数・演出ランク)
- 景品カタログ(名前+画像を再利用)
- 設定完了(公開)時に全番号へランダムに景品を確定割当
- 番号割当の全件確認・残数のリアルタイム確認・抽選履歴
- **演出動画タブ(新規)**
  - ランク別(虹/金/赤/緑/青/ハズレ)に動画をアップロード(複数ファイル同時可)
  - R2マルチパートアップロード(8MB分割・リトライ付き)/進捗バー表示
  - アップロード時にブラウザ側で動画の長さ・ポスター画像(サムネ)を自動抽出
  - プレビュー再生・タイトル編集・ランク移動・有効/無効切替・削除(R2実体も削除)
  - 未登録ランクの警告表示

### 実施画面(/)
- 16:9横画面フルスクリーン・公開中オリパ一覧(残口数・進捗バー)
- 購入フロー: サムネクリック → 店員が口数+パスワード入力 → お客様が番号選択(番号順/残数字優先・ランダム選択)
- **動画演出(新規)**: 抽選ボタン押下で結果確定 → セッション内の**最高ランクの動画を1本**フルスクリーン再生 → 結果一覧
  - 同ランクに複数本あればランダムで1本選択
  - 該当ランクの動画が無い場合は**下位ランクへフォールバック**、全く無ければ演出スキップ
  - 画面タップでスキップボタン表示(再生開始2.5秒後にも自動表示)
  - 音声は動画の音声を使用。ミュートボタンは動画音声とUI効果音に連動
  - 自動再生がブロックされた場合はミュート再生+「タップして音を出す」ボタン
  - 8秒以内に再生開始しない/エラー時は自動で結果表示へ
- UI効果音(タップ・選択・OK・エラー)は維持。ポーカー用効果音は削除
- まとめて結果表示(あたり強調)→ 履歴から再確認可能

## 演出ランク対応表
| ランク | 色 | 想定 |
|---|---|---|
| 0 | 白 | ハズレ(あたり0枚) |
| 2 | 青 | 小当たり |
| 3 | 緑 | 中当たり |
| 4 | 赤 | 当たり |
| 5 | 金 | 大当たり |
| 6 | 虹 | 最高賞 |

※ あたり景品の演出ランクは青〜虹のみ選択可。

## 動画の仕様
- **推奨**: MP4(H.264 / AAC)・16:9・1本あたり**最大200MB**。WebM(VP9/Opus)も可
- iPad/Safariで使う場合は MP4(H.264) が最も安全
- 配信は `Range` リクエスト対応(シーク・プリロード可)、`Cache-Control: immutable`

## データ構成
- **ストレージ**: Cloudflare D1(SQLite)+ **Cloudflare R2**(動画実体)
- **主要テーブル**:
  - `oripas` / `oripa_prizes` / `catalog_items` / `ticket_chunks` / `drawn_numbers` / `draw_sessions` / `settings`(従来通り)
  - `fx_videos`(新規) — 演出動画メタ(rank / title / r2_key / content_type / size / duration / poster / enabled / sort_order)
- **R2キー**: `fx/rank{N}/{timestamp}-{rand}.{ext}`

## 主要APIエンドポイント
| パス | 説明 |
|---|---|
| `GET /` / `GET /admin` | 実施画面 / 設定画面 |
| `POST /api/auth/verify` | パスワード検証 `{password, scope}` |
| `GET/POST/PUT/DELETE /api/admin/oripas...` | オリパCRUD(要 `x-admin-pass`) |
| `POST /api/admin/oripas/:id/publish` | 番号確定+公開 |
| `GET /api/oripas` / `/api/oripas/:id` / `/range` / `/random` / `POST /draw` | 実施画面用 |
| `GET /api/sessions` / `/api/sessions/:id` | 履歴 |
| **`GET /api/fx/videos`** | 有効な演出動画一覧(公開) |
| **`GET /api/fx/videos/:id/stream`** | 動画配信(Range対応) |
| **`GET /api/admin/fx/videos`** | 全動画一覧(管理) |
| **`POST /api/admin/fx/upload/init`** | マルチパート開始 `{rank, filename, content_type, size}` → `{key, uploadId, partSize}` |
| **`PUT /api/admin/fx/upload/part?key&uploadId&partNumber`** | パート送信(body=バイナリ)→ `{partNumber, etag}` |
| **`POST /api/admin/fx/upload/complete`** | 完了+DB登録 `{key, uploadId, parts[], rank, title, content_type, size, duration, poster}` |
| **`POST /api/admin/fx/upload/abort`** | 中止 |
| **`PUT /api/admin/fx/videos/:id`** | 更新 `{title?, enabled?, rank?, poster?}` |
| **`DELETE /api/admin/fx/videos/:id`** | 削除(R2含む) |

## 使い方(店舗運用フロー)
1. `/admin` にパスワード(0418)でログイン
2. **「演出動画」タブで各ランクの動画をアップロード**(最低限ハズレ+使用するあたりランク分)
3. 「新規オリパ作成」→ 名前・金額・総口数・サムネを設定して保存
4. 景品構成であたり/ハズレを追加、合計口数=総口数に一致させて「設定完了(公開)」
5. お客様が実施画面でサムネをタップ →「購入して抽選する」→ 店員が口数とパスワード入力
6. お客様が番号を選択 →「抽選スタート!」→ **演出動画再生**(タップでスキップ可)→ 結果一覧 → 商品お渡し

## 未実装・今後の候補
- 動画の並び順(sort_order)のドラッグ変更UI
- 1口ごとの個別演出/複数動画の連続再生
- 動画の上に番号・景品名などのテロップ合成
- Tailwind CDN → ビルド版への切替(本番向け)

## デプロイ
- **プラットフォーム**: Cloudflare Pages/Workers + D1 + R2
- **ローカル開発**:
  ```bash
  npm install
  npm run build
  npx wrangler d1 migrations apply webapp-production --local
  pm2 start ecosystem.config.cjs   # wrangler pages dev dist --d1 --r2=R2 --local
  ```
- **本番(Genspark管理ホスティング)**: `gsk hosted deploy`(D1・R2バインディングは `wrangler.jsonc` に定義済み。初回デプロイ後 `wrangler d1 migrations apply` 相当の適用が必要)
- **ステータス**: ✅ サンドボックスで動作確認済み(E2E: アップロード→抽選→動画再生→結果表示)
- **最終更新**: 2026-09-08
