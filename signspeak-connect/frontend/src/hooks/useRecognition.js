import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { createStabilizer } from '../lib/stabilizer.js';

const SEND_EVERY_MS = 120; // ~8 predictions/s; tracking itself runs every frame

/**
 * Runs the real loop: video frame -> MediaPipe landmarks -> /api/predict -> stabilizer.
 * Only one prediction request is in flight at a time. Nothing here invents a label:
 * `current` is exactly what the backend returned for the latest frame.
 */
export function useRecognition({ videoRef, detect, enabled, canPredict, threshold, onCommit, onError }) {
  const [hands, setHands] = useState([]);
  const [current, setCurrent] = useState(null); // {label, confidence} | null
  const [hold, setHold] = useState(0);
  const [busy, setBusy] = useState(false);
  const stab = useRef(createStabilizer({ threshold }));
  const inFlight = useRef(false);
  const lastSend = useRef(0);
  const cb = useRef({ onCommit, onError });
  cb.current = { onCommit, onError };
  const canRef = useRef(canPredict);
  canRef.current = canPredict;

  useEffect(() => { stab.current = createStabilizer({ threshold }); }, [threshold]);

  const reset = useCallback(() => { stab.current.reset(); setCurrent(null); setHold(0); }, []);

  useEffect(() => {
    if (!enabled) { setHands([]); setCurrent(null); setHold(0); return undefined; }
    let raf, alive = true, lastTs = -1;
    const tick = () => {
      if (!alive) return;
      const v = videoRef.current;
      const now = performance.now();
      if (v && v.readyState >= 2 && now !== lastTs) {
        lastTs = now;
        let found = [];
        try { found = detect(v, now); } catch (e) { cb.current.onError('Hand tracking error: ' + e.message); }
        setHands(found);
        if (canRef.current && !inFlight.current && now - lastSend.current >= SEND_EVERY_MS) {
          lastSend.current = now;
          if (!found.length) {
            stab.current.push(null); setCurrent(null); setHold(0);
          } else {
            inFlight.current = true; setBusy(true);
            api.predict(found, v.videoWidth / v.videoHeight)
              .then((r) => {
                if (!alive) return;
                setCurrent(r.label ? { label: r.label, confidence: r.confidence } : null);
                const committed = stab.current.push(r.label, r.confidence);
                setHold(stab.current.progress());
                if (committed) cb.current.onCommit(committed);
              })
              .catch((e) => alive && cb.current.onError(e.message))
              .finally(() => { inFlight.current = false; alive && setBusy(false); });
          }
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => { alive = false; cancelAnimationFrame(raf); };
  }, [enabled, detect, videoRef]);

  return { hands, current, hold, busy, reset };
}
