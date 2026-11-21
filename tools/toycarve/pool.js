(() => { T.shape((x, z, o) => {
  const r = seg(x, z, -1.0, 1.15, -1.0, 3.3); if (r.d < 0.3) return Math.min(o, 0.44 - r.u * 0.24);     // spillway south to the drain
  const d = Math.hypot(x + 1.0, z - 0.4); if (x > -0.6 && d > 0.95 && d < 1.45) return o + 0.12 * Math.cos((d - 1.2) / 0.25 * Math.PI / 2);   // bank up the picnic side
  return o; }); return 'ok'; })()
