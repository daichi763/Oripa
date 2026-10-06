// 当選チケット印刷システム クライアント(ブラウザから直接 POST /api/tickets)
// ※ 同一ホスティング基盤上のサーバー間通信がブロックされるため、ブラウザ経由で発行する。
//    5xx/通信エラー/タイムアウトは 1s→3s→10s で再送(同じ external_ref なので二重発行されない)。400/401 は即エラー。
window.TicketClient = (() => {
  const sleep = ms => new Promise(r => setTimeout(r, ms))
  async function issue({ base, key, printer }, items, { onRetry } = {}) {
    if (!base || !key) throw Object.assign(new Error('チケット印刷が設定されていません'), { fatal: true })
    const out = []
    for (let i = 0; i < items.length; i += 50) {
      const chunk = items.slice(i, i + 50)
      const waits = [0, 1000, 3000, 10000]
      let lastErr = null, done = false
      for (let a = 0; a < waits.length; a++) {
        if (waits[a]) { if (onRetry) onRetry(a); await sleep(waits[a]) }
        const ctrl = new AbortController(); const tm = setTimeout(() => ctrl.abort(), 10000)
        try {
          const res = await fetch(`${base.replace(/\/+$/, '')}/api/tickets`, {
            method: 'POST', mode: 'cors',
            headers: { 'Content-Type': 'application/json', 'X-API-Key': key },
            body: JSON.stringify({ printer_id: printer, items: chunk }),
            signal: ctrl.signal
          })
          const data = await res.json().catch(() => ({}))
          if (res.ok) { out.push(...(data.results || [])); done = true; break }
          if (res.status === 401) throw Object.assign(new Error('印刷システムの認証に失敗しました(APIキーをご確認ください)'), { fatal: true, status: 401 })
          if (res.status < 500) throw Object.assign(new Error(data.error || `HTTP ${res.status}`), { fatal: true, status: res.status })
          lastErr = new Error(`HTTP ${res.status}`)
        } catch (e) {
          if (e.fatal) throw e
          lastErr = e.name === 'AbortError' ? new Error('印刷システムから応答がありません(タイムアウト)') : e
        } finally { clearTimeout(tm) }
      }
      if (!done) throw lastErr || new Error('印刷システムに接続できません')
    }
    return out
  }
  return { issue }
})()
