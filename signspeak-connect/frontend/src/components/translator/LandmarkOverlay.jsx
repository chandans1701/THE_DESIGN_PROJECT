import { useEffect, useRef } from 'react';

const BONES = [[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],[9,13],[13,14],[14,15],[15,16],[13,17],[0,17],[17,18],[18,19],[19,20]];

/** Draws the REAL landmarks returned by the tracker for the current frame (mirrored like the preview). */
export default function LandmarkOverlay({ hands, videoRef }) {
  const ref = useRef(null);
  useEffect(() => {
    const c = ref.current, v = videoRef.current;
    if (!c || !v) return;
    const w = c.clientWidth, h = c.clientHeight, dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (c.width !== w * dpr) { c.width = w * dpr; c.height = h * dpr; }
    const x = c.getContext('2d');
    x.setTransform(dpr, 0, 0, dpr, 0, 0);
    x.clearRect(0, 0, w, h);
    if (!hands.length || !v.videoWidth) return;
    // object-fit: cover mapping
    const s = Math.max(w / v.videoWidth, h / v.videoHeight);
    const dw = v.videoWidth * s, dh = v.videoHeight * s, ox = (w - dw) / 2, oy = (h - dh) / 2;
    const P = (p) => [w - (ox + p[0] * dw), oy + p[1] * dh];
    hands.forEach((hand) => {
      const pts = hand.landmarks.map(P);
      x.strokeStyle = 'rgba(0,229,255,.85)'; x.lineWidth = 2; x.beginPath();
      BONES.forEach(([a, b]) => { x.moveTo(...pts[a]); x.lineTo(...pts[b]); });
      x.stroke();
      pts.forEach(([px, py], i) => { x.fillStyle = i % 4 === 0 ? '#F0FFFF' : '#67F5FF'; x.beginPath(); x.arc(px, py, i === 0 ? 4.5 : 3.2, 0, Math.PI * 2); x.fill(); });
    });
  }, [hands, videoRef]);
  return <canvas ref={ref} className="overlay" aria-hidden="true" />;
}
