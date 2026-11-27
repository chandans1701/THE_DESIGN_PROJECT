import { useSettings } from '../../hooks/useSettings.jsx';

export default function AccessibilitySettings() {
  const { settings, update } = useSettings();
  return (
    <section className="panel" aria-labelledby="a11y-h">
      <h2 id="a11y-h" className="ph">Accessibility</h2>
      <div className="settings">
        <label className="check"><input type="checkbox" checked={settings.reducedMotion} onChange={(e) => update({ reducedMotion: e.target.checked })} /> Reduce motion</label>
        <label className="check"><input type="checkbox" checked={settings.highReadability} onChange={(e) => update({ highReadability: e.target.checked })} /> High-readability mode</label>
        <label className="check"><input type="checkbox" checked={settings.autoSpeak} onChange={(e) => update({ autoSpeak: e.target.checked })} /> Speak each new sentence (after you press Start)</label>
        <label className="range">Text size <output>{Math.round(settings.textScale * 100)}%</output>
          <input type="range" min="0.9" max="1.6" step="0.1" value={settings.textScale} onChange={(e) => update({ textScale: Number(e.target.value) })} /></label>
        <label className="range">Speech rate <output>{settings.speechRate.toFixed(1)}×</output>
          <input type="range" min="0.5" max="1.5" step="0.1" value={settings.speechRate} onChange={(e) => update({ speechRate: Number(e.target.value) })} /></label>
      </div>
    </section>
  );
}
