/**
 * Turns a noisy per-frame prediction stream into committed signs.
 * A sign is committed after `holdFrames` consecutive frames agree (and pass the
 * confidence threshold when the model provides confidence). The same sign is not
 * committed again until the hands drop out or a different sign is held.
 */
export function createStabilizer({ holdFrames = 6, threshold = 0.6 } = {}) {
  let candidate = null, count = 0, lastCommitted = null;
  return {
    push(label, confidence) {
      if (!label) { candidate = null; count = 0; lastCommitted = null; return null; }
      if (confidence != null && confidence < threshold) { candidate = null; count = 0; return null; }
      if (label === candidate) count += 1; else { candidate = label; count = 1; }
      if (count >= holdFrames && label !== lastCommitted) { lastCommitted = label; return label; }
      return null;
    },
    progress() { return candidate ? Math.min(1, count / holdFrames) : 0; },
    reset() { candidate = null; count = 0; lastCommitted = null; },
  };
}
