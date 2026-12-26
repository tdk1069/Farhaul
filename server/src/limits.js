/* Fixed-window counters, in memory only: IP addresses are never written to disk. */
export function limiter(now = Date.now, maxKeys = 50000) {
  const m = new Map();
  const sweep = () => { const t = now(); for (const [k, v] of m) if (v.end <= t) m.delete(k); };
  const hit = (key, max, ms) => {
    const t = now(); let e = m.get(key);
    if (!e || e.end <= t) {
      if (m.size >= maxKeys) { sweep(); if (m.size >= maxKeys) return false; }
      m.set(key, e = { n: 0, end: t + ms });
    }
    return ++e.n <= max;
  };
  return { hit, sweep };
}

/* One IPv6 customer holds a whole /64, so count that as one address. */
export function ipKey(ip) {
  ip = String(ip || '').replace(/^::ffff:(?=\d+\.)/, '');
  if (!ip.includes(':')) return ip;
  const [a, b] = ip.split('::'), head = a ? a.split(':') : [], tail = b ? b.split(':') : [];
  const full = b === undefined ? head : [...head, ...Array(Math.max(0, 8 - head.length - tail.length)).fill('0'), ...tail];
  return full.slice(0, 4).map(x => x.replace(/^0+(?=.)/, '').toLowerCase()).join(':');
}
