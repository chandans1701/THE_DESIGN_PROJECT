import { useCallback, useEffect, useRef, useState } from 'react';

const WASM = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm';
const MODEL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

/**
 * Real hand tracking with MediaPipe HandLandmarker (runs in the browser on the GPU/CPU).
 * status: idle | loading | ready | error. Video frames never leave the device;
 * only the 21 landmark coordinates per hand are sent to the backend.
 */
export function useHandTracker() {
  const ref = useRef(null);
  const [status, setStatus] = useState('idle');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (ref.current || status === 'loading') return;
    setStatus('loading'); setError('');
    try {
      const { FilesetResolver, HandLandmarker } = await import('@mediapipe/tasks-vision');
      const files = await FilesetResolver.forVisionTasks(WASM);
      const make = (delegate) => HandLandmarker.createFromOptions(files, {
        baseOptions: { modelAssetPath: MODEL, delegate }, runningMode: 'VIDEO', numHands: 2,
        minHandDetectionConfidence: 0.6, minTrackingConfidence: 0.5,
      });
      ref.current = await make('GPU').catch(() => make('CPU'));
      setStatus('ready');
    } catch (e) {
      setStatus('error'); setError('Hand tracker failed to load. Check your internet connection. ' + (e.message || ''));
    }
  }, [status]);

  /** Returns [{handedness, landmarks:[[x,y,z]*21]}] for the current frame. */
  const detect = useCallback((video, ts) => {
    if (!ref.current || video.readyState < 2) return [];
    const r = ref.current.detectForVideo(video, ts);
    return (r.landmarks || []).map((lm, i) => ({
      // MediaPipe labels handedness assuming a mirrored image; the Python collector uses the same convention.
      handedness: r.handednesses && r.handednesses[i] && r.handednesses[i][0] ? r.handednesses[i][0].categoryName : null,
      landmarks: lm.map((p) => [p.x, p.y, p.z]),
    }));
  }, []);

  useEffect(() => () => { ref.current && ref.current.close(); ref.current = null; }, []);
  return { status, error, load, detect };
}
