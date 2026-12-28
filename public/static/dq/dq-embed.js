/* ドパドパクエスト(オリパの画面に埋め込んだ版): 親(オリパの画面)とのやりとり
 * 親 → ここ: { type:'dq:play', draw:{ id, points, seed, prize:{ name, image } }, muted }  1回を始める
 *            { type:'dq:stop' }                                                    途中でやめる(待機に戻して音を止める)
 * ここ → 親: dq:ready / dq:start / dq:finish / dq:close(結果画面の「結果一覧へ」) / dq:error / dq:report */
(function () {
  const post = (msg) => { try { window.parent.postMessage(Object.assign({ src: 'dq' }, msg), location.origin) } catch (e) { /* 親がいない */ } };
  const A = window.DQ_AUDIO;
  const quiet = () => { try { A && A.stopBgm && A.stopBgm(0.3); A && A.reelLoop && A.reelLoop(false); } catch (e) { /* 音が無い環境 */ } };
  window.DQ_EMBED = {
    error(e) { quiet(); post({ type: 'dq:error', message: String((e && e.message) || e) }); },
  };
  window.addEventListener('message', (ev) => {
    if (ev.origin !== location.origin || !ev.data || ev.data.src !== 'oripa') return;
    const m = ev.data;
    if (m.type === 'dq:play' && m.draw) {
      try {
        if (A && typeof m.muted === 'boolean' && A.isMuted() !== m.muted) { A.setMute(m.muted); document.getElementById('phone').classList.toggle('is-muted', m.muted); }
        const rc0 = document.getElementById('resClose'); if (rc0) rc0.textContent = m.demo ? '購入画面へ戻る' : '結果一覧へ';
        window.DQ_GAME.play(m.draw);
        post({ type: 'dq:start', id: m.draw.id });
      } catch (e) { window.DQ_EMBED.error(e); }
    } else if (m.type === 'dq:stop') {
      try { window.DQ_GAME.idle(); } catch (e) { /* 既に待機 */ }
      quiet();
    }
  });
  // 結果画面の「結果一覧へ」: ゲーム側の待機に戻る処理のあとで、音を止めて親へ知らせる
  const rc = document.getElementById('resClose');
  if (rc) rc.addEventListener('click', () => { quiet(); post({ type: 'dq:close' }); });
})();
