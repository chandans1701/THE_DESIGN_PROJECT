import { useEffect, useRef } from 'react';

const clamp = (v) => Math.max(0, Math.min(1, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
// Nail highlights visible in the original 1536 × 1024 artwork.
const fingertipHighlights = [[522, 47], [462, 195], [501, 374], [885, 108]];

/** Progressive enhancement: native scroll, actual image pixels and real text targets. */
export default function LandingMotion({ reduced }) {
  const canvasRef = useRef(null);
  useEffect(() => {
    if (reduced || matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    const image = document.querySelector('.hero-art img');
    const targets = [...document.querySelectorAll('.example-english, .example-kannada')];
    if (!ctx || !image || targets.length !== 2) return undefined;
    let disposed = false, frame = 0, points = [], letters = [], ready = false;
    let width = innerWidth, height = innerHeight, last = 0, visible = true;
    let layout = null;
    let reflectionMask, sheen, lastPointer;
    const trails = [];
    let small = innerWidth < 768;

    const random = (n) => { const v = Math.sin(n * 127.1 + 31.7) * 43758.5453; return v - Math.floor(v); };
    function measure() {
      const r = image.getBoundingClientRect();
      const matrix = new DOMMatrix(getComputedStyle(image).transform);
      const rects = targets.map(el => el.getBoundingClientRect());
      layout = { imageTop: r.top + scrollY, centerX: r.left + r.width / 2,
        centerY: r.top + r.height / 2 + scrollY, w: image.offsetWidth, h: image.offsetHeight,
        a: matrix.a, b: matrix.b, c: matrix.c, d: matrix.d,
        rects: rects.map(r => ({ left: r.left, top: r.top + scrollY, width: r.width, height: r.height })) };
      layout.start = Math.max(0, layout.imageTop - height * (small ? .5 : .28));
      layout.end = small ? Math.max(layout.start + 260, layout.centerY - height * .13) : Math.max(layout.start + height * .65, layout.rects[0].top - height * .33);

    }
    function resize() {
      width = innerWidth; height = innerHeight; small = width < 768;
      const dpr = Math.min(devicePixelRatio || 1, 1.5);
      canvas.width = width * dpr; canvas.height = height * dpr;
      canvas.style.width = width + 'px'; canvas.style.height = height + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); measure();
    }
    async function prepare() {
      try {
        await image.decode(); await document.fonts.ready;
        if (disposed) return;
        const sample = document.createElement('canvas'); sample.width = 384; sample.height = 256;
        const s = sample.getContext('2d'); s.drawImage(image, 0, 0, 384, 256);
        const pixels = s.getImageData(0, 0, 384, 256).data, candidates = [];
        reflectionMask = document.createElement('canvas');
        reflectionMask.width = sample.width; reflectionMask.height = sample.height;
        const maskContext = reflectionMask.getContext('2d');
        const mask = maskContext.createImageData(sample.width, sample.height);
        for (let i = 0; i < pixels.length; i += 4) {
          const brightness = Math.max(pixels[i], pixels[i + 1], pixels[i + 2]) / 255;
          mask.data[i + 3] = 255 * smooth(.48, .95, pixels[i + 3] / 255) * (.16 + brightness * .84);
        }
        maskContext.putImageData(mask, 0, 0);
        sheen = document.createElement('canvas');
        sheen.width = sample.width; sheen.height = sample.height;
        for (let y = 0; y < 256; y += 2) for (let x = 0; x < 384; x += 2) {
          const i = (y * 384 + x) * 4, alpha = pixels[i + 3] / 255;
          if (alpha > .3) candidates.push({ u: x / 384, v: y / 256, r: pixels[i], g: pixels[i+1], b: pixels[i+2], alpha });
        }
        if (!candidates.length) return;
        points = Array.from({length: small ? 1100 : 2700}, (_, i) => ({...candidates[Math.floor(random(i) * candidates.length)], seed: random(i + 9123)}));
        letters = targets.map(el => {
          const style = getComputedStyle(el), r = el.getBoundingClientRect();
          const t = document.createElement('canvas'); t.width = Math.ceil(r.width * 2); t.height = Math.ceil(r.height * 2);
          const tc = t.getContext('2d'); tc.scale(2, 2); tc.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
          tc.fillStyle = 'white'; tc.textBaseline = 'middle'; tc.fillText(el.textContent, 0, r.height / 2);
          const data = tc.getImageData(0, 0, t.width, t.height).data, result = [];
          for (let y = 0; y < t.height; y += 3) for (let x = 0; x < t.width; x += 3)
            if (data[(y*t.width+x)*4+3] > 150) result.push({x:x/2, y:y/2});
          return result;
        });
        if (letters.some(l => !l.length)) return;
        ready = true; resize(); schedule();
      } catch { ready = false; }
    }
    function pointer(e) {
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      if (e.pointerType === 'touch' && !e.isPrimary) return;
      lastPointer = {x:e.clientX,y:e.clientY,t:performance.now(),tap:e.type==='pointerdown'};
      trails.push(lastPointer);
      if (trails.length > 22) trails.shift();
      schedule();
    }
    function lightHand(now, progress, wipe) {
      const artWidth = layout.w, artHeight = layout.h;
      const cx = layout.centerX, cy = layout.centerY - scrollY;
      if (progress > .53 || cy + artHeight < 0 || cy - artHeight > height) return;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.transform(layout.a, layout.b, layout.c, layout.d, 0, 0);
      ctx.translate(-artWidth / 2, -artHeight / 2);
      if (lastPointer && now - lastPointer.t < 1100) {
        const dx = lastPointer.x - cx, dy = lastPointer.y - cy;
        const u = .5 + (layout.a * dx + layout.b * dy) / artWidth;
        const v = .5 + (layout.c * dx + layout.d * dy) / artHeight;
        const x = u * sheen.width, y = v * sheen.height;
        const light = sheen.getContext('2d');
        light.clearRect(0, 0, sheen.width, sheen.height);
        const gradient = light.createRadialGradient(x, y, 0, x, y, 83);
        gradient.addColorStop(0, 'rgba(151,238,244,.65)');
        gradient.addColorStop(.45, 'rgba(98,184,210,.29)');
        gradient.addColorStop(.74, 'rgba(145,111,211,.15)');
        gradient.addColorStop(1, 'transparent');
        light.fillStyle = gradient;
        light.fillRect(0, 0, sheen.width, sheen.height);
        light.globalCompositeOperation = 'destination-in';
        light.drawImage(reflectionMask, 0, 0);
        light.globalCompositeOperation = 'source-over';
        ctx.save();
        ctx.beginPath(); ctx.rect(0, wipe * artHeight, artWidth, (1 - wipe) * artHeight); ctx.clip();
        ctx.globalCompositeOperation = 'screen';
        ctx.globalAlpha = 1 - smooth(.18, 1, (now - lastPointer.t) / 1100);
        ctx.drawImage(sheen, 0, 0, artWidth, artHeight);
        ctx.restore();
      }
      for (const [px, py] of fingertipHighlights) {
        const v = py / 1024;
        const intensity = smooth(.002, .022, progress) * (1 - smooth(v - .02, v + .055, wipe));
        if (intensity <= .001) continue;
        const x = px / 1536 * artWidth, y = v * artHeight;
        const size = (small ? 4 : 7) * intensity;
        const halo = ctx.createRadialGradient(x, y, 0, x, y, size * 1.8);
        halo.addColorStop(0, 'rgba(175,248,241,.85)'); halo.addColorStop(1, 'rgba(140,215,230,0)');
        ctx.globalAlpha = intensity;
        ctx.fillStyle = halo; ctx.fillRect(x-size*1.8, y-size*1.8, size*3.6, size*3.6);
        ctx.fillStyle = '#ddfbf6'; ctx.beginPath();
        ctx.moveTo(x, y-size); ctx.lineTo(x+size*.2, y-size*.2); ctx.lineTo(x+size, y);
        ctx.lineTo(x+size*.2, y+size*.2); ctx.lineTo(x, y+size); ctx.lineTo(x-size*.2, y+size*.2);
        ctx.lineTo(x-size, y); ctx.lineTo(x-size*.2, y-size*.2); ctx.closePath(); ctx.fill();
      }
      ctx.restore();
    }
    function schedule() { if (!frame && visible && !disposed) frame = requestAnimationFrame(draw); }
    function draw(now) {
      frame = 0;
      if (disposed || !visible) return;
      if (now-last < (small ? 30 : 16)) { schedule(); return; } last=now;
      ctx.clearRect(0,0,width,height);
      // Dim, short-lived light wakes. No input interception or pointer capture.
      const alive = trails.filter(p => now-p.t < 1100);
      trails.splice(0,trails.length,...alive);
      ctx.globalCompositeOperation='screen';
      for (const p of trails) {
        const age=(now-p.t)/1100, radius=(p.tap?110:70)+age*100;
        const glow=ctx.createRadialGradient(p.x,p.y,0,p.x,p.y,radius);
        glow.addColorStop(0,`rgba(35,168,177,${(1-age)*.075})`);
        glow.addColorStop(.4,`rgba(22,105,128,${(1-age)*.04})`);glow.addColorStop(1,'rgba(0,0,0,0)');
        ctx.fillStyle=glow;ctx.fillRect(p.x-radius,p.y-radius,radius*2,radius*2);
      }
      if (trails.length > 2) {
        ctx.lineWidth=2;ctx.strokeStyle='rgba(67,197,202,.08)';ctx.beginPath();
        trails.forEach((p,i)=>{if(i===0)ctx.moveTo(p.x,p.y);else ctx.lineTo(p.x,p.y);});ctx.stroke();
      }
      ctx.globalCompositeOperation='source-over';
      if (ready && layout) {
        const progress=clamp((scrollY-layout.start)/(layout.end-layout.start));
        const wipe=smooth(.025,.49,progress), settle=smooth(.82,1,progress);
        lightHand(now, progress, wipe);
        image.style.clipPath = wipe > 0 ? `inset(${wipe*100}% 0 0 0)` : '';
        targets.forEach(t => { t.style.opacity = !small && progress > .02 && progress < 1 ? String(1-smooth(.02,.2,progress)+settle) : ''; });
        if (progress > .025 && progress < 1) {
          for (let i=0;i<points.length;i++) {
            const p=points[i], born=smooth(p.v-.035,p.v+.035,wipe);
            if (!born) continue;
            const x=(p.u-.5)*layout.w, y=(p.v-.5)*layout.h;
            const sx=layout.centerX+layout.a*x+layout.c*y, sy=layout.centerY-scrollY+layout.b*x+layout.d*y;
            const line=i%2, glyph=letters[line][Math.floor(random(i+82)*letters[line].length)], box=layout.rects[line];
            const tx=small ? (width-box.width)/2+glyph.x : box.left+glyph.x;
            const ty=small ? layout.centerY-scrollY-65+line*85+glyph.y : box.top-scrollY+glyph.y;
            const m=smooth(.09+p.v*.19,.82+p.v*.13,progress), arc=Math.sin(m*Math.PI);
            const px=sx+(tx-sx)*m+Math.sin(p.seed*6.28)*arc*(small?30:95);
            const py=sy+(ty-sy)*m-arc*(small?30:70)*(p.seed+.25);
            const brighten=smooth(.45,.85,progress), tr=line?182:236,tg=line?239:244,tb=line?235:240;
            ctx.globalAlpha=born*(1-settle)*(.6+p.seed*.4)*p.alpha;
            ctx.fillStyle=`rgb(${Math.round(p.r+(tr-p.r)*brighten)},${Math.round(p.g+(tg-p.g)*brighten)},${Math.round(p.b+(tb-p.b)*brighten)})`;
            ctx.beginPath();ctx.arc(px,py,.65+p.seed*.65,0,Math.PI*2);ctx.fill();
          }
          ctx.globalAlpha=1;
        }
      }

      if (trails.length) schedule();
    }
    const media=matchMedia('(prefers-reduced-motion: reduce)');
    const onMotionChange=()=>{
      if(media.matches){ready=false;cancelAnimationFrame(frame);frame=0;ctx.clearRect(0,0,width,height);image.style.clipPath='';targets.forEach(t=>{t.style.opacity='';});}
      else prepare().then(schedule);
    };
    media.addEventListener('change',onMotionChange);
    const onScroll=()=>{if(!media.matches)schedule();};
    const onResize=()=>{resize();prepare();schedule();};
    const onVisibility=()=>{visible=!document.hidden;if(visible){schedule();}else{cancelAnimationFrame(frame);frame=0;trails.length=0;lastPointer=null;}};
    window.addEventListener('scroll',onScroll,{passive:true});window.addEventListener('resize',onResize);
    window.addEventListener('pointermove',pointer,{passive:true});window.addEventListener('pointerdown',pointer,{passive:true});
    document.addEventListener('visibilitychange',onVisibility);
    const observer=new ResizeObserver(()=>{if(ready){measure();schedule();}});observer.observe(image);targets.forEach(t=>observer.observe(t));
    prepare().then(()=>{if(!disposed)schedule();});resize();schedule();
    return ()=>{disposed=true;cancelAnimationFrame(frame);observer.disconnect();media.removeEventListener('change',onMotionChange);
      window.removeEventListener('scroll',onScroll);window.removeEventListener('resize',onResize);
      window.removeEventListener('pointermove',pointer);window.removeEventListener('pointerdown',pointer);
      document.removeEventListener('visibilitychange',onVisibility);image.style.clipPath='';targets.forEach(t=>{t.style.opacity='';});};
  },[reduced]);
  return <canvas ref={canvasRef} className="landing-motion" aria-hidden="true" />;
}
