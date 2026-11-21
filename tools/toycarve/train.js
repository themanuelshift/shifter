(() => { T.shape((x, z, o) => { const d = Math.abs(z + 1.0); if (x < -5.2 || x > 5.2) return o;
  if (d < 0.45) return 0.5; if (d < 1.0) return o + (0.5 - o) * (1 - (d - 0.45) / 0.55); return o; }); return 'ok'; })()
