import { useEffect, useState } from 'react';

export default function TranslationOutput({ signs, result, lang, setLang, onRemoveLast, onEdit }) {
  const text = lang === 'kn' ? result.kannada : result.english;
  const [draft, setDraft] = useState(text);
  useEffect(() => setDraft(text), [text]);
  return (
    <section className="panel output" aria-labelledby="out-h">
      <div className="out-head">
        <h2 id="out-h" className="ph">Translation</h2>
        <div className="seg" role="radiogroup" aria-label="Output language">
          {[['en', 'English'], ['kn', 'ಕನ್ನಡ']].map(([k, l]) => (
            <button key={k} role="radio" aria-checked={lang === k} className={lang === k ? 'on' : ''} onClick={() => setLang(k)} lang={k}>{l}</button>
          ))}
        </div>
      </div>
      <div className="signs" aria-label="Recognised signs">
        {signs.length ? signs.map((s, i) => <span key={i} className="chip">{s}</span>) : <span className="muted">Recognised signs will appear here.</span>}
        {signs.length > 0 && <button className="linkbtn" onClick={onRemoveLast}>Remove last sign</button>}
      </div>
      <label className="sr" htmlFor="out-text">Translated text ({lang === 'kn' ? 'Kannada' : 'English'}), editable</label>
      <textarea id="out-text" className={'out-text' + (lang === 'kn' ? ' kn' : '')} lang={lang} value={draft} placeholder="The sentence will appear here."
        onChange={(e) => { setDraft(e.target.value); onEdit(lang, e.target.value); }} rows={3} />
      <div className="out-meta" aria-live="polite">
        {result.method === 'word_by_word' && <span>Joined word by word. No full-sentence phrase matched.</span>}
        {result.method === 'mixed' && <span>Partly a known phrase, partly word by word.</span>}
        {result.untranslated?.length > 0 && <span>No Kannada word yet for: {result.untranslated.join(', ')}</span>}
      </div>
    </section>
  );
}
