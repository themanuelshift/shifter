(() => { const g0 = T.heightAt(-0.6, 1.1);
  // an embankment: a gentle ramp along the top, sandy side slopes, up to the tower's west face
  T.shape((x, z, o) => {
    if (x < -0.4 || x > 1.62) return o;
    const top = g0 + (x + 0.4) / 2.02 * (1.13 - g0), side = Math.max(0, Math.abs(z - 1.1) - 0.4) * 0.55;
    return Math.max(o, top - side);
  }); return 'ok'; })()
