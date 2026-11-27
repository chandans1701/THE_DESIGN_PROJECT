import { useEffect, useRef } from 'react';

/** Mounts the decorative WebGL scene (3D hand, landmarks, particles, light field).
 *  Lazy-loads three.js so the translator page never pays for it. */
export default function FloatingHandScene({ reduced }) {
  const canvas = useRef(null);
  useEffect(() => {
    let dispose = () => {}, cancelled = false;
    const root = document.documentElement;
    const story = document.querySelector('.story');
    const chaps = [...document.querySelectorAll('.chap')];
    const prog = [...document.querySelectorAll('.story-progress span')];
    import('./sceneEngine.js').then(({ startScene }) => {
      if (cancelled) return;
      dispose = startScene({ canvas: canvas.current, story, chaps, prog, reduced, onFail: () => root.classList.add('no-webgl') });
    }).catch(() => root.classList.add('no-webgl'));
    return () => { cancelled = true; dispose(); chaps.forEach((c) => { c.style.opacity = ''; c.style.visibility = ''; }); };
  }, [reduced]);
  return (<><canvas id="gl" ref={canvas} aria-hidden="true" /><div className="fallback-glow" aria-hidden="true" /></>);
}
