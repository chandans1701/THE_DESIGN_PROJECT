/** Sign Sequence buffer helpers (pure, testable).
 * A recognised sign is appended unless it repeats the last sign within `debounceMs`
 * (holding one sign across back-to-back recognition windows). The same sign again after
 * a real pause (>= debounceMs) is accepted, e.g. "HAPPY ... HAPPY". */
export function appendSign(seq, label, now, { debounceMs = 4000, max = 30 } = {}) {
  if (!label) return seq;
  const last = seq[seq.length - 1];
  if (last && last.label === label && now - last.t < debounceMs) {
    return [...seq.slice(0, -1), { ...last, t: now }]; // refresh time, keep a single entry
  }
  return [...seq, { label, t: now }].slice(-max);
}

export const glosses = (seq) => seq.map((s) => s.label);
export const glossLine = (seq) => glosses(seq).join(' → ');
