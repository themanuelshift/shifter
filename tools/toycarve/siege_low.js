(() => { T.shape((x, z, o) => { const d = Math.hypot(x - 2.05, z - 1.95); if (d > 0.95 && d < 1.45) return o + 0.08 * Math.cos((d - 1.2) / 0.25 * Math.PI / 2); return o; }); return 'ok'; })()
