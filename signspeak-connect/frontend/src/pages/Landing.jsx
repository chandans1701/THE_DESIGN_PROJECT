import { useEffect, useState } from 'react';
import Navbar from '../components/Navbar.jsx';
import Footer from '../components/Footer.jsx';
import LandingMotion from '../components/landing/LandingMotion.jsx';
import StoryChapters from '../components/landing/StoryChapters.jsx';
import VocabularyGallery from '../components/landing/VocabularyGallery.jsx';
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
    const fine = window.matchMedia('(hover: hover) and (pointer: fine)');
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (!settings.reducedMotion) {
      document.querySelectorAll('.magnetic').forEach((b) => {
        const reset = () => { b.style.transform = ''; };
        const move = (event) => {
          if (!fine.matches || motion.matches || event.pointerType !== 'mouse' || b.matches(':focus-visible')) return reset();
          const rect = b.getBoundingClientRect();
          const x = (event.clientX - rect.left) / rect.width - .5;
          const y = (event.clientY - rect.top) / rect.height - .5;
          b.style.transform = `translate(${x * 9}px, ${y * 6}px)`;
        };
        b.addEventListener('pointermove', move, { passive: true });
        b.addEventListener('pointerleave', reset);
        b.addEventListener('focus', reset);
        motion.addEventListener('change', reset);
        cleanups.push(() => {
          b.removeEventListener('pointermove', move);
          b.removeEventListener('pointerleave', reset);
          b.removeEventListener('focus', reset);
          motion.removeEventListener('change', reset);
          reset();
        });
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

      <LandingMotion reduced={settings.reducedMotion} />
      <Navbar active={active} />
      <main id="main">
        <section className="hero" id="home" aria-labelledby="hero-title">
          <div className="wrap hero-layout">
            <div className="hero-copy">
              <div className="hero-label"><span aria-hidden="true" />Indian Sign Language</div>
              <h1 id="hero-title"><span className="hero-line">Every gesture.</span><br />A voice.</h1>
              <p className="lede">A little movement. A little understanding.<br />Connect through English and Kannada.</p>
              <div className="cta-row">
                <a className="btn btn-primary magnetic" href="#/translator">Open translator <span aria-hidden="true">↗</span></a>
                <a className="hero-link" href="#how">How it works <span aria-hidden="true">↓</span></a>
              </div>
              <p className="hero-footnote">Your camera. Your words. More connection.</p>
            </div>
            <div className="hero-art" aria-hidden="true">
              <div className="hero-light" />
              <img src="/images/astra-hand-v2.png" alt="" width="1536" height="1024" fetchpriority="high" />
              <span className="art-caption">An expression of connection</span>
            </div>
          </div>
        </section>
        <StoryChapters />
        <VocabularyGallery />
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
