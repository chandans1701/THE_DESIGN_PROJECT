import { useCallback, useEffect, useRef, useState } from 'react';

const MESSAGES = {
  NotAllowedError: 'Camera permission denied. Allow camera access in your browser settings, then try again.',
  NotFoundError: 'No camera found on this device.',
  NotReadableError: 'Windows could not open the camera. Close other apps or tabs using it (Zoom, Teams, Camera app, other browser tabs), then press Start camera again. If it persists, restart the browser.',
  OverconstrainedError: 'The selected camera is not available.',
  SecurityError: 'Camera access is blocked. Open the app on localhost or HTTPS.',
};

/** status: idle | requesting | live | error */
export function useCamera(videoRef) {
  const streamRef = useRef(null);
  const [status, setStatus] = useState('idle');
  const [error, setError] = useState('');
  const [devices, setDevices] = useState([]);
  const [deviceId, setDeviceId] = useState('');

  const stop = useCallback(() => {
    streamRef.current && streamRef.current.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setStatus('idle');
  }, [videoRef]);

  const start = useCallback(async (id) => {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setStatus('error'); setError('This browser cannot access a camera.'); return;
    }
    stop(); setStatus('requesting'); setError('');
    try {
      // Try progressively simpler requests: some Windows webcams report "in use" (NotReadableError)
      // when they cannot deliver the requested resolution, or when another camera is picked.
      const attempts = id
        ? [{ deviceId: { exact: id } }, { deviceId: id }]
        : [{ facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } }, { width: { ideal: 640 }, height: { ideal: 480 } }, true];
      let stream = null, lastErr = null;
      for (const video of attempts) {
        try { stream = await navigator.mediaDevices.getUserMedia({ audio: false, video }); break; }
        catch (err) {
          lastErr = err;
          if (err.name === 'NotAllowedError' || err.name === 'SecurityError') break; // permission problems: retrying won't help
          await new Promise((r) => setTimeout(r, 400));
        }
      }
      if (!stream) {
        // a different camera may be free (e.g. laptop has an IR camera, or a virtual camera)
        const cams = (await navigator.mediaDevices.enumerateDevices().catch(() => [])).filter((d) => d.kind === 'videoinput');
        setDevices(cams);
        for (const cam of cams) {
          if (!cam.deviceId || cam.deviceId === id) continue;
          try { stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { deviceId: { exact: cam.deviceId } } }); break; }
          catch (err) { lastErr = err; }
        }
      }
      if (!stream) throw lastErr || new Error('No camera');
      streamRef.current = stream;
      const v = videoRef.current;
      v.srcObject = stream;
      await v.play();
      const track = stream.getVideoTracks()[0];
      track.addEventListener('ended', () => { stop(); setStatus('error'); setError('The camera was disconnected.'); });
      setDeviceId(track.getSettings().deviceId || '');
      const all = await navigator.mediaDevices.enumerateDevices();
      setDevices(all.filter((d) => d.kind === 'videoinput'));
      setStatus('live');
    } catch (e) {
      stop(); setStatus('error'); setError((MESSAGES[e.name] || 'Could not start the camera.') + ` [${e.name}${e.message ? ': ' + e.message : ''}]`);
    }
  }, [stop, videoRef]);

  useEffect(() => stop, [stop]);
  return { status, error, devices, deviceId, start, stop };
}
