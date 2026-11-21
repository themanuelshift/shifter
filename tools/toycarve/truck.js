(() => { const g0 = T.heightAt(-1.2, 0);
  T.shape((x, z, o) => {
    if (Math.abs(z) < 0.55 && x > -1.1 && x < 0.4) return Math.max(o, g0 + (x + 1.1) / 1.5 * 0.5);            // a kicker up to the bank
    if (Math.abs(z) < 0.8 && x > 1.6 && x < 3.6) return Math.max(o, g0 + 0.35 - (x - 1.6) / 2.0 * 0.35);       // landing ramp down
    return o; }); return 'ok'; })()
