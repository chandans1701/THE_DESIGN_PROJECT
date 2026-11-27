import { glossLine } from '../../lib/signSequence.js';

/** Sign Sequence -> Gemini (or offline) sentence builder panel. */
export default function SentenceBuilder({
  sequence, result, building, current, onAddCurrent, autoBuild, setAutoBuild, pauseLeft,
  onUndo, onClear, onBuild, onSpeakKn, onSpeakEn, onStop, speaking, speechOk, onCopy, stale,
}) {
  const has = sequence.length > 0;
  return (
    <section className="panel sb" aria-labelledby="sb-h">
      <div className="out-head">
        <h2 id="sb-h" className="ph">Sentence builder</h2>
        {result && (
          <span className={'mode-badge ' + (result.mode === 'ai' ? 'ai' : 'off')}
            title={result.mode === 'ai' ? 'Built by Gemini' : 'Built offline from the vocabulary rules'}>
            {result.mode === 'ai' ? 'AI' : 'Offline Fallback'}
          </span>
        )}
      </div>

      <div className="sb-block">
        <div className="sb-label">1 · Detected sign glosses</div>
        <div className="sb-gloss" aria-live="polite">
          {has ? glossLine(sequence) : <span className="muted">Signs you make will collect here, in order.</span>}
        </div>
        <div className="controls sb-ctl" role="toolbar" aria-label="Sign sequence controls">
          <button className="btn btn-ghost btn-xs" onClick={onAddCurrent} disabled={!current}
            title="Add the sign shown under Detected sign, even if its confidence was low">{current ? `Add “${current}”` : 'Add detected sign'}</button>
          <button className="btn btn-ghost btn-xs" onClick={onUndo} disabled={!has}>Undo Last</button>
          <button className="btn btn-ghost btn-xs" onClick={onClear} disabled={!has && !result}>Clear Sequence</button>
          <button className="btn btn-primary btn-xs" onClick={onBuild} disabled={!has || building}>
            {building ? 'Building…' : 'Build & Translate Sentence'}
          </button>
          <label className="check sb-auto">
            <input type="checkbox" checked={autoBuild} onChange={(e) => setAutoBuild(e.target.checked)} />
            Auto-translate after a 3.5 s pause
            {autoBuild && pauseLeft > 0 && <span className="muted"> ({pauseLeft.toFixed(1)} s)</span>}
          </label>
        </div>
      </div>

      <div className="sb-block">
        <div className="sb-label">2 · Grammatical English sentence</div>
        <p className={'sb-en' + (stale ? ' stale' : '')} lang="en">{result?.english_sentence || <span className="muted">—</span>}</p>
      </div>

      <div className="sb-block">
        <div className="sb-label">3 · Kannada translation</div>
        <p className={'sb-kn' + (stale ? ' stale' : '')} lang="kn">{result?.kannada_sentence || <span className="muted">—</span>}</p>
      </div>
      {stale && <p className="muted sb-note">The sequence changed since this sentence was built. Build again to update it.</p>}

      <div className="controls" role="toolbar" aria-label="Sentence output controls">
        {!speaking
          ? <button className="btn btn-primary btn-sm" onClick={onSpeakKn} disabled={!result?.kannada_sentence || !speechOk}>Speak Kannada (kn-IN)</button>
          : <button className="btn btn-primary btn-sm" onClick={onStop}>Stop speech</button>}
        <button className="btn btn-ghost btn-sm" onClick={onSpeakEn} disabled={!result?.english_sentence || !speechOk || speaking}>Speak English</button>
        <button className="btn btn-ghost btn-sm" onClick={onCopy} disabled={!result?.english_sentence}>Copy</button>
      </div>
    </section>
  );
}
