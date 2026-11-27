import { useEffect, useState } from 'react';
import Navbar from '../components/Navbar.jsx';
import Footer from '../components/Footer.jsx';
import FloatingHandScene from '../components/landing/FloatingHandScene.jsx';
import StoryChapters from '../components/landing/StoryChapters.jsx';
import TechnologyPipeline from '../components/landing/TechnologyPipeline.jsx';
import FeatureGrid from '../components/landing/FeatureGrid.jsx';
import AboutSection from '../components/landing/AboutSection.jsx';
import { useSettings } from '../hooks/useSettings.jsx';

export default function Landing() {
  const { settings } = useSettings();
  const [active, setActive] = useState('home');

  useEffect(() => {
    const ids = ['home', 'how', 'technology', 'features', 'about'];
    const io = new IntersectionObserver((es) => es.forEach((e) => {
      if (e.isIntersecting) setActive(e.target.id === 'features' ? 'technology' : e.target.id);
    }), { rootMargin: '-45% 0px -50% 0px' });
    ids.forEach((id) => { const el = document.getElementById(id); el && io.observe(el); });
    const ro = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); ro.unobserve(e.target); } }), { rootMargin: '0px 0px -10% 0px' });
    document.querySelectorAll('.rise').forEach((el) => ro.observe(el));
    const cleanups = [];
    if (window.matchMedia('(pointer:fine)').matches && !settings.reducedMotion) {
      document.querySelectorAll('.magnetic').forEach((b) => {
        const m = (e) => { const r = b.getBoundingClientRect(); b.style.transform = `translate(${(e.clientX - r.left - r.width / 2) * 0.18}px,${(e.clientY - r.top - r.height / 2) * 0.28}px)`; };
        const l = () => { b.style.transform = ''; };
        b.addEventListener('mousemove', m); b.addEventListener('mouseleave', l);
        cleanups.push(() => { b.removeEventListener('mousemove', m); b.removeEventListener('mouseleave', l); });
      });
    }
    return () => { io.disconnect(); ro.disconnect(); cleanups.forEach((f) => f()); };
  }, [settings.reducedMotion]);

  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (id && !id.startsWith('/')) document.getElementById(id)?.scrollIntoView();
  }, []);

  return (
    <>
      <a className="skip" href="#main">Skip to content</a>
      <FloatingHandScene reduced={settings.reducedMotion} />
      <Navbar active={active} />
      <main id="main">
        <section className="hero" id="home" aria-labelledby="hero-title">
          <div className="wrap">
            <div className="eyebrow">AI-POWERED SIGN LANGUAGE TRANSLATION</div>
            <h1 id="hero-title">Every Gesture.<br /><span className="cy">A Voice.</span></h1>
            <p className="lede">Bridging communication barriers through intelligent, real-time sign language translation.</p>
            <div className="cta-row">
              <a className="btn btn-primary magnetic" href="#/translator">Start Translating</a>
              <a className="btn btn-ghost" href="#technology">Explore Technology</a>
            </div>
            <div className="hero-meta" aria-label="Project scope">
              <div><b>Input</b>Indian Sign Language</div>
              <div><b>Output</b>English · <span lang="kn">ಕನ್ನಡ</span></div>
              <div><b>Delivery</b>Text and speech</div>
            </div>
          </div>
        </section>
        <StoryChapters />
        <TechnologyPipeline />
        <FeatureGrid />
        <AboutSection />
        <section className="final" aria-labelledby="final-title">
          <div className="wrap rise">
            <div className="eyebrow">START</div>
            <h2 id="final-title" style={{ marginTop: 20 }}>Let the hands <span className="cy">speak.</span></h2>
            <a className="btn btn-primary magnetic" href="#/translator">Launch Translator</a>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
