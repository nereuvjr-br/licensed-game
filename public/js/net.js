import { isOver, TPS } from './engine.js';

const CHUNK = 600;

export async function call(url, body) {
  const r = await fetch(url, body === undefined ? {} : {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(data.error ?? 'erro'), { code: data.error, status: r.status });
  return data;
}

// Envia as teclas em segundo plano; a partida nunca espera pela rede.
export function createLink(id, g, onStatus, onPing, onOnline) {
  let log = [], sent = 0, busy = null, dead = null, final = null;

  async function push() {
    while (!dead && !final && sent < g.tick) {
      const tick = Math.min(g.tick, sent + CHUNK);
      const inputs = log.filter(([t]) => t < tick);
      const t0 = performance.now();
      try {
        const r = await call(`/api/games/${id}/inputs`, { tick, inputs });
        onPing(Math.round(performance.now() - t0));
        onOnline(r.online);
        sent = tick;
        log = log.filter(([t]) => t >= tick);
        onStatus('');
        if (r.over) final = r;
      } catch (e) {
        if (e.status >= 400 && e.status < 500 && e.status !== 429) {
          dead = e.code ?? 'erro';
          onStatus('Fora do ranking');
        } else onStatus('Reconectando…');
        return;
      }
      if (g.tick - sent < TPS && !isOver(g)) return;
    }
  }
  const flush = () => (busy ??= push().finally(() => { busy = null; }));
  const timer = setInterval(flush, 1000);

  return {
    flush,
    record(dir) { log.push([g.tick, dir]); },
    stop() { clearInterval(timer); },
    // Espera o servidor terminar de conferir. Tenta de novo se a rede cair.
    async settle() {
      clearInterval(timer);
      for (let i = 0; i < 20 && !dead && !final; i++) {
        await flush();
        if (!dead && !final) await new Promise((r) => setTimeout(r, i ? 1000 : 50));
      }
      return { final, dead };
    },
  };
}
