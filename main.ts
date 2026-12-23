import { runBars } from "./vendor/makefun-bars.ts";

// Momentum rotation: every 6 bars, hold the 3 strongest 24h trends.
const closes = new Map<string, number[]>();
let bar = 0;

await runBars({
  onBatch(state, batch) {
    bar++;
    for (const b of batch.bars) {
      const h = closes.get(b.symbol) ?? [];
      h.push(Number(BigInt(b.c)));
      if (h.length > 72) h.shift();
      closes.set(b.symbol, h);
    }
    if (state.warmingUp || bar % 6 !== 0) return [];
    const scored: { sym: string; score: number }[] = [];
    for (const [sym, h] of closes) {
      if (h.length < 25) continue;
      const now = h[h.length - 1];
      const day = now / h[h.length - 25] - 1;
      const week = h.length >= 49 ? now / h[h.length - 49] - 1 : day;
      scored.push({ sym, score: day * 0.7 + week * 0.3 });
    }
    scored.sort((a, b) => b.score - a.score);
    const keep = new Set(scored.slice(0, 3).filter((s) => s.score > 0).map((s) => s.sym));
    const orders: any[] = [];
    for (const [sym, pos] of state.positions) {
      if (!keep.has(sym) && pos.qty > 0n) orders.push({ side: "sell", symbol: sym, qty: pos.qty, max_slippage_bps: 300 });
    }
    const targets = [...keep].filter((s) => !state.positions.has(s));
    if (targets.length && state.cash > 0n) {
      const each = (state.cash * 9n) / 10n / BigInt(targets.length);
      for (const sym of targets) orders.push({ side: "buy", symbol: sym, notional_quote_units: each, max_slippage_bps: 300 });
    }
    return orders.slice(0, 8);
  },
});
