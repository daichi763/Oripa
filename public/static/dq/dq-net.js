/* ドパドパクエスト(オリパの画面に埋め込んだ版): 元の net.js の代わり
 * - ドパクエのサーバーとは通信しない(抽選・記録はオリパ側で済んでいる)
 * - 見せ始めた/見せ終えた/不具合は、親(オリパの画面)へ postMessage で知らせるだけ */
(function () {
  const post = (msg) => { try { if (window.parent && window.parent !== window) window.parent.postMessage(Object.assign({ src: 'dq' }, msg), location.origin) } catch (e) { /* 親がいない */ } };
  window.DQ_NET = {
    test: false,
    boot(o) {
      if (o && o.onState) o.onState({ state: 'wait', msg: '冒険の準備をしています…', draw: null });
      post({ type: 'dq:ready' });
    },
    idle() { /* 待ちの列は使わない */ },
    start(d) { post({ type: 'dq:start', id: d && d.id }); },
    finish(d, shown) { post({ type: 'dq:finish', id: d && d.id, shown: shown, points: d && d.points }); },
    report(d, kind, detail) { post({ type: 'dq:report', id: d && d.id, kind: kind, detail: String(detail) }); },
  };
})();
