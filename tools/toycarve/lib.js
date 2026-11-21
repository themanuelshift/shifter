// shared helpers for carve scripts (concatenated in front of each)
const S = window.__shifter, T = S.terrain;
const seg = (x, z, ax, az, bx, bz) => { const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz; const u = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)); return { d: Math.hypot(x - ax - u * dx, z - az - u * dz), u }; };
