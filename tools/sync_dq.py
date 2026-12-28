#!/usr/bin/env python3
"""ドパドパクエスト(daichi763/dopaquefororipa)の画面一式を、このアプリの public/static/dq/ に取り込む。

使い方:  python3 tools/sync_dq.py [ドパクエのリポジトリのパス]   (既定: /home/user/refs/dopaque)
- 演出の中身(oripa.js / engine.js / game.js など)はそのまま使う。変えるのは次だけ:
  * '/static/' → '/static/dq/'(置き場所が違うため)
  * net.js(ドパクエのサーバーとの通信)は使わず、dq-net.js(オリパの画面とのやりとり)に置き換える
  * game.js に「外から1回を渡して始める」入口(DQ_GAME.play)と、エラー時に親へ知らせる処理を足す
- ドパクエ側を更新したら、もう一度このスクリプトを実行してビルド・公開する。
"""
import os, re, shutil, subprocess, sys

SRC = sys.argv[1] if len(sys.argv) > 1 else '/home/user/refs/dopaque'
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DST = os.path.join(ROOT, 'public', 'static', 'dq')
KEEP = {'dq-net.js', 'dq-embed.js'}  # このアプリ側で持っているファイル(上書き・削除しない)

def must_replace(s, a, b, name):
    if s.count(a) != 1:
        sys.exit(f'[sync_dq] {name}: 置き換え対象が見つからない/複数あります: {a[:60]!r}')
    return s.replace(a, b)

ver = subprocess.run(['git', '-C', SRC, 'rev-parse', '--short', 'HEAD'], capture_output=True, text=True).stdout.strip() or 'local'

# 1) 取り込み先を作り直す(自前ファイルは残す)
os.makedirs(DST, exist_ok=True)
for sub in ('js', 'css', 'img', 'audio'):
    p = os.path.join(DST, sub)
    if os.path.isdir(p):
        shutil.rmtree(p)
src_static = os.path.join(SRC, 'public', 'static')
for sub in ('js', 'css', 'img', 'audio'):
    shutil.copytree(os.path.join(src_static, sub), os.path.join(DST, sub))
# 管理画面用・サーバー通信用は使わない
for f in ('js/admin.js', 'css/admin.css', 'js/net.js'):
    fp = os.path.join(DST, f)
    if os.path.exists(fp):
        os.remove(fp)

# 2) '/static/' → '/static/dq/'
for sub in ('js', 'css', 'audio'):
    for fn in os.listdir(os.path.join(DST, sub)):
        if not fn.endswith(('.js', '.css')):
            continue
        fp = os.path.join(DST, sub, fn)
        s = open(fp, encoding='utf-8').read()
        s2 = re.sub(r"(['\"(])/static/(?!dq/)", r"\1/static/dq/", s)
        if s2 != s:
            open(fp, 'w', encoding='utf-8').write(s2)

# 3) game.js: 外から1回を渡して始める入口 / エラー時は親に知らせる
gp = os.path.join(DST, 'js', 'game.js')
g = open(gp, encoding='utf-8').read()
g = must_replace(g, '    idle: showIdle,\n',
                 '    idle: showIdle,\n    // オリパの画面に埋め込んだとき: オリパが決めた1回 { id, points, seed, prize } を渡して始める\n    play: (d) => { unlock(); launch(startRun(d)); },\n', 'game.js')
g = must_replace(g, '      setTimeout(showIdle, 2500);\n',
                 '      if (window.DQ_EMBED) window.DQ_EMBED.error(e); else setTimeout(showIdle, 2500);\n', 'game.js')
open(gp, 'w', encoding='utf-8').write(g)
# card.js: デモ再生のときは結果カードに「デモ(記録されません)」と出す
cp = os.path.join(DST, 'js', 'card.js')
c = open(cp, encoding='utf-8').read()
c = must_replace(c, "(d.test ? '  テスト表示(記録されません)' : '')", "(d.demo ? '  デモ(記録されません)' : d.test ? '  テスト表示(記録されません)' : '')", 'card.js')
open(cp, 'w', encoding='utf-8').write(c)

# 4) 画面(HTML)を src/index.tsx の page から作る
idx = open(os.path.join(SRC, 'src', 'index.tsx'), encoding='utf-8').read()
a = idx.index('const page = `') + len('const page = `')
b = idx.index('`\n', a)
page = idx[a:b].replace('${V}', ver)
if '${' in page:
    sys.exit('[sync_dq] page に未対応の ${...} があります')
page = re.sub(r'(["(])/static/(?!dq/)', r'\1/static/dq/', page)
page = must_replace(page, f'<script src="/static/dq/js/net.js?v={ver}"></script>', f'<script src="/static/dq/dq-net.js?v={ver}"></script>', 'page')
page = must_replace(page, f'<script src="/static/dq/js/game.js?v={ver}"></script>',
                    f'<script src="/static/dq/js/game.js?v={ver}"></script>\n<script src="/static/dq/dq-embed.js?v={ver}"></script>', 'page')
page = must_replace(page, '>待機画面へ戻る</button>', '>結果一覧へ</button>', 'page')
page = page.replace('<body>', '<body class="dq-embed">', 1)
page = page.replace('</head>', '<style>.dq-embed .tt-foot,.dq-embed .tt-test{display:none!important}.dq-embed #ttStart{display:none!important}</style>\n</head>', 1)
open(os.path.join(DST, 'play.html'), 'w', encoding='utf-8').write(page)
open(os.path.join(DST, 'VERSION'), 'w').write(ver + '\n')

size = sum(os.path.getsize(os.path.join(dp, f)) for dp, _, fs in os.walk(DST) for f in fs)
print(f'[sync_dq] 取り込み完了: 版 {ver} / {size/1024/1024:.1f} MB → {DST}')
