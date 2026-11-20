// generate a pass plan for level 1: for each lane z, drive to start, push east, back up
const lanes = [-0.4, 0.4, -1.0, 0.9, -0.4, 0.4, -1.0, 0.9];
const steps = [];
let z = 1.4;
for (const lz of lanes) {
  // go west to x=-4.8 (approx by time), then align lane
  steps.push([2.5, -1, 0, 0, -1]);
  steps.push([Math.abs(lz - z) / 1.0 + 0.4, 0, Math.sign(lz - z) || 1, 0, -1]);
  steps.push([5.0, 1, 0, 0, 0]);
  z = lz;
}
console.log(JSON.stringify(steps));
