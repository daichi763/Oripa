const head = (title: string) => `
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<title>${title}</title>
<link rel="icon" href="/static/logo.png" type="image/png">
<link rel="apple-touch-icon" href="/static/logo.png">
<script src="https://cdn.tailwindcss.com"></script>
<link href="https://cdn.jsdelivr.net/npm/@fortawesome/fontawesome-free@6.4.0/css/all.min.css" rel="stylesheet">
<link href="/static/common.css" rel="stylesheet">
<script src="https://cdn.jsdelivr.net/npm/axios@1.6.0/dist/axios.min.js"></script>
`

export const frontPage = `<!DOCTYPE html>
<html lang="ja">
<head>${head('トレカカフェ クラブクラブ|オリパ抽選')}</head>
<body class="bg-white text-slate-800 overflow-hidden front-body">
  <div id="app" class="w-screen h-screen relative"></div>
  <script src="/static/audio.js"></script>
  <script src="/static/video.js"></script>
  <script src="/static/ticket.js"></script>
  <script src="/static/front.js"></script>
</body>
</html>`

export const adminPage = `<!DOCTYPE html>
<html lang="ja">
<head>${head('オリパ設定管理|クラブクラブ')}</head>
<body class="bg-slate-100 text-slate-800">
  <div id="app"></div>
  <script src="/static/audio.js"></script>
  <script src="/static/video.js"></script>
  <script src="https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js"></script>
  <script src="/static/ticket.js"></script>
  <script src="/static/admin.js"></script>
</body>
</html>`
