import { useEffect, useState } from 'react';
import Logo from './Logo.jsx';

const LINKS = [
  ['home', 'Home', '#home'], ['translator', 'Live Translator', '#/translator'], ['how', 'How It Works', '#how'],
  ['technology', 'Technology', '#technology'], ['about', 'About', '#about'],
];

export default function Navbar({ active, onTranslator = false }) {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const f = () => setScrolled(window.scrollY > 30);
    f(); window.addEventListener('scroll', f, { passive: true });
    const k = (e) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', k);
    return () => { window.removeEventListener('scroll', f); window.removeEventListener('keydown', k); };
  }, []);
  const href = (h) => (onTranslator && !h.startsWith('#/') ? '#' + h.slice(1) : h);
  return (
    <header className={'nav' + (scrolled || onTranslator ? ' scrolled' : '')}>
      <div className="bar">
        <a className="logo" href="#home" aria-label="SignSpeak Connect, home"><Logo />SignSpeak Connect</a>
        <nav id="primary-links" className={'links fluted-m' + (open ? ' open' : '')} aria-label="Primary">
          <ul>
            {LINKS.map(([id, label, h]) => (
              <li key={id}><a href={href(h)} aria-current={active === id ? 'true' : undefined} onClick={() => setOpen(false)}>{label}</a></li>
            ))}
          </ul>
        </nav>
        <div className="nav-right">
          {!onTranslator && <a className="btn btn-primary btn-sm nav-cta magnetic" href="#/translator">Launch Translator</a>}
          <button className="menu-toggle" aria-expanded={open} aria-controls="primary-links" onClick={() => setOpen((o) => !o)}>{open ? 'Close' : 'Menu'}</button>
        </div>
      </div>
    </header>
  );
}
