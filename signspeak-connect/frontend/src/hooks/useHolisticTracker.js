import { useCallback, useEffect, useRef, useState } from 'react';

const WASM = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm';
const HAND = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
const POSE = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task';

/**
 * Pose + hands in the browser, arranged like MediaPipe Holistic output used in training:
 *   pose  : 25 upper-body points (or null)
 *   left  : the SIGNER's left hand (or null)
 *   right : the SIGNER's right hand (or null)
 * Holistic assigns hands by matching them to the pose wrists (15 = left wrist, 16 = right wrist),
 * so we do the same instead of trusting the hand model's handedness label.
 */
export function useHolisticTracker() {
  const hands = useRef(null);
  const pose = useRef(null);
  const [status, setStatus] = useState('idle');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (hands.current || status === 'loading') return;
    setStatus('loading'); setError('');
    try {
      const { FilesetResolver, HandLandmarker, PoseLandmarker } = await import('@mediapipe/tasks-vision');
      const files = await FilesetResolver.forVisionTasks(WASM);
      const mk = (Cls, path, extra) => (delegate) => Cls.createFromOptions(files, { baseOptions: { modelAssetPath: path, delegate }, runningMode: 'VIDEO', ...extra });
      const mkHand = mk(HandLandmarker, HAND, { numHands: 2, minHandDetectionConfidence: 0.5, minTrackingConfidence: 0.5 });
      const mkPose = mk(PoseLandmarker, POSE, { numPoses: 1, minPoseDetectionConfidence: 0.5, minTrackingConfidence: 0.5 });
      hands.current = await mkHand('GPU').catch(() => mkHand('CPU'));
      pose.current = await mkPose('GPU').catch(() => mkPose('CPU'));
      setStatus('ready');
    } catch (e) {
      setStatus('error'); setError('Body and hand tracker failed to load. Check your internet connection. ' + (e.message || ''));
    }
  }, [status]);

  /** -> { pose, left, right, overlay:[{landmarks}] } for this frame */
  const detect = useCallback((video, ts) => {
    if (!hands.current || !pose.current || video.readyState < 2) return { pose: null, left: null, right: null, overlay: [] };
    const h = hands.current.detectForVideo(video, ts);
    const p = pose.current.detectForVideo(video, ts);
    const P = p.landmarks && p.landmarks[0] ? p.landmarks[0].slice(0, 25).map((q) => [q.x, q.y, q.z]) : null;
    const found = (h.landmarks || []).map((lm) => lm.map((q) => [q.x, q.y, q.z]));
    let left = null, right = null;
    if (P && found.length) {
      const d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
      const lw = P[15], rw = P[16];
      const scored = found.map((hd) => ({ hd, dl: d(hd[0], lw), dr: d(hd[0], rw) }));
      if (scored.length === 1) {
        const s = scored[0]; if (s.dl <= s.dr) left = s.hd; else right = s.hd;
      } else {
        const [a, b] = scored;
        if (a.dl + b.dr <= a.dr + b.dl) { left = a.hd; right = b.hd; } else { left = b.hd; right = a.hd; }
      }
    } else if (found.length) {
      // no body found: fall back to the hand model's label (it assumes a mirrored selfie image)
      (h.handednesses || []).forEach((hn, i) => { const lab = hn[0] && hn[0].categoryName; if (lab === 'Left' && !left) left = found[i]; else if (!right) right = found[i]; });
    }
    return { pose: P, left, right, overlay: found.map((l) => ({ landmarks: l })) };
  }, []);

  useEffect(() => () => { hands.current?.close(); pose.current?.close(); hands.current = pose.current = null; }, []);
  return { status, error, load, detect };
}
