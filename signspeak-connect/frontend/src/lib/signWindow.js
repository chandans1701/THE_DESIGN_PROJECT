/**
 * Splits a continuous stream of frames into sign attempts, like the training clips
 * (each clip = one sign, ~2-3 s). A window opens when hands appear and closes when
 * hands have been gone for `gapMs` or the window reaches `maxMs`.
 */
export function createSignWindow({ maxMs = 2500, minMs = 700, gapMs = 450, preMs = 300 } = {}) {
  let buf = [], pre = [], open = false, start = 0, lastHand = 0;
  return {
    /** push one frame; returns a finished window (array of frames) or null */
    push(frame, t, hasHand) {
      if (!open) {
        pre.push({ frame, t }); pre = pre.filter((f) => t - f.t <= preMs);
        if (hasHand) { open = true; start = pre[0].t; buf = pre.map((f) => f.frame); pre = []; lastHand = t; }
        return null;
      }
      buf.push(frame);
      if (hasHand) lastHand = t;
      const len = t - start;
      if ((t - lastHand >= gapMs && len >= minMs) || len >= maxMs) { const out = buf; buf = []; open = false; return out; }
      if (t - lastHand >= gapMs) { buf = []; open = false; }  // too short: discard as noise
      return null;
    },
    progress(t) { return open ? Math.min(1, (t - start) / maxMs) : 0; },
    isOpen() { return open; },
    reset() { buf = []; pre = []; open = false; },
  };
}
