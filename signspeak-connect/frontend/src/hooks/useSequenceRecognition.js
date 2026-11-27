import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { createSignWindow } from '../lib/signWindow.js';

const SAMPLE_MS = 40; // ~25 fps, the frame rate of the training videos

/**
 * Real loop for the clip-level model:
 * frames -> pose+hands -> sign window (~2.5 s) -> POST /api/predict_sequence -> committed sign.
 * One request at a time; the shown label/confidence is exactly what the backend returned.
 */
export function useSequenceRecognition({ videoRef, detect, enabled, canPredict, threshold, windowS, onCommit, onError }) {
  const [hands, setHands] = useState([]);
  const [current, setCurrent] = useState(null);
  const [hold, setHold] = useState(0);
  const [busy, setBusy] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const win = useRef(createSignWindow({ maxMs: windowS * 1000 }));
  const cb = useRef({});
  cb.current = { onCommit, onError, canPredict, threshold };

  useEffect(() => { win.current = createSignWindow({ maxMs: windowS * 1000 }); }, [windowS]);
  const reset = useCallback(() => { win.current.reset(); setCurrent(null); setHold(0); }, []);

  useEffect(() => {
    if (!enabled) { setHands([]); setHold(0); setCapturing(false); return undefined; }
    let raf, alive = true, last = 0;
    const tick = () => {
      if (!alive) return;
      const v = videoRef.current;
      const now = performance.now();
      if (v && v.readyState >= 2 && now - last >= SAMPLE_MS) {
        last = now;
        let r;
        try { r = detect(v, now); } catch (e) { cb.current.onError('Tracking error: ' + e.message); r = { overlay: [] }; }
        setHands(r.overlay);
        const hasHand = !!(r.left || r.right);
        const done = win.current.push({ pose: r.pose, left: r.left, right: r.right }, now, hasHand);
        setHold(win.current.progress(now)); setCapturing(win.current.isOpen());
        if (done && cb.current.canPredict) {
          setBusy(true);
          api.predictSequence(done, v.videoWidth / v.videoHeight)
            .then((res) => {
              if (!alive) return;
              setCurrent(res.label ? { label: res.label, confidence: res.confidence, top: res.top } : null);
              if (res.label && (res.confidence == null || res.confidence >= cb.current.threshold)) cb.current.onCommit(res.label);
            })
            .catch((e) => alive && cb.current.onError(e.message))
            .finally(() => alive && setBusy(false));
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => { alive = false; cancelAnimationFrame(raf); };
  }, [enabled, detect, videoRef]);

  return { hands, current, hold, busy, capturing, reset };
}
