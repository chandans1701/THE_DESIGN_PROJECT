import { createContext, useContext, useEffect, useState } from 'react';

const KEY = 'signspeak.settings.v1';
const systemReduced = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const defaults = { reducedMotion: systemReduced, textScale: 1, highReadability: false, speechRate: 1, autoSpeak: false };
const Ctx = createContext(null);

export function SettingsProvider({ children }) {
  const [settings, setSettings] = useState(() => {
    try { return { ...defaults, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return defaults; }
  });
  useEffect(() => {
    localStorage.setItem(KEY, JSON.stringify(settings));
    const r = document.documentElement;
    r.classList.toggle('reduced', settings.reducedMotion);
    r.classList.toggle('readable', settings.highReadability);
    r.style.setProperty('--page-scale', String(settings.textScale));
  }, [settings]);
  const update = (patch) => setSettings((s) => ({ ...s, ...patch }));
  return <Ctx.Provider value={{ settings, update }}>{children}</Ctx.Provider>;
}

export const useSettings = () => useContext(Ctx);
