// Picks a starting tier and adapts pixel ratio, then tier, to the measured frame time.
const TIERS = ['low', 'med', 'high'];
const CAP = { low: 1.25, med: 1.5, high: 2 };

export function createQuality(pin, apply) {
  const coarse = matchMedia('(pointer: coarse)').matches;
  const mem = navigator.deviceMemory ?? 4, cores = navigator.hardwareConcurrency ?? 4;
  let tier = TIERS.includes(pin) ? pin : mem <= 3 || cores <= 4 ? 'low' : coarse || mem < 8 ? 'med' : 'high';
  let scale = 1, avg = 16.7, slow = 0, fast = 0, hold = 4;
  const ratio = () => Math.min(devicePixelRatio || 1, CAP[tier]) * scale;

  return {
    get tier() { return tier; },
    ratio,
    frame(dt) {
      if (TIERS.includes(pin) || dt > 0.5) return;
      avg += (dt * 1000 - avg) * 0.05;
      if (hold > 0) { hold -= dt; return; }
      slow = avg > 23 ? slow + dt : 0;
      fast = avg < 17.5 ? fast + dt : 0;
      const i = TIERS.indexOf(tier);
      if (slow > 2) {
        if (scale > 0.72) scale -= 0.14;
        else if (i > 0) { tier = TIERS[i - 1]; scale = 0.86; }
        else { slow = 0; return; }
      } else if (fast > 12) {
        if (scale < 0.99) scale = Math.min(1, scale + 0.14);
        else if (i < 2 && avg < 15) { tier = TIERS[i + 1]; scale = 0.86; }
        else { fast = 0; return; }
      } else return;
      slow = fast = 0; hold = 3;
      apply(tier, ratio());
    },
  };
}
