export default function RecognitionPanel({ current, hold, handsCount, running, modelLoaded, threshold, mode = 'frame', capturing = false, labels = [] }) {
  const video = mode === 'video';
  let body;
  if (!modelLoaded) body = <p className="muted">No trained model is loaded, so no signs can be recognised. See the README.</p>;
  else if (!running) body = <p className="muted">Start translation to begin recognising signs.{video && ' Sign one word at a time: raise your hands, sign, then lower them.'}</p>;
  else if (video && capturing) body = <p className="muted">Capturing sign…</p>;
  else if (!handsCount && !current) body = <p className="muted">{video ? 'Raise your hands to sign.' : 'No hands in view.'}</p>;
  else if (!current) body = <p className="muted">{video ? 'Waiting for a complete sign…' : 'Waiting for a prediction…'}</p>;
  if (modelLoaded && running && current && !(video && capturing)) {
    const low = current.confidence != null && current.confidence < threshold;
    body = (
      <>
        <div className={'detected' + (low ? ' low' : '')}>{current.label}</div>
        <div className="det-meta">
          {current.confidence != null && <span>Model confidence {(current.confidence * 100).toFixed(0)}%{low ? ' · below threshold, not added' : ''}</span>}
          {video && current.top && current.top.length > 1 && <span>Next: {current.top.slice(1).map((t) => `${t.label} ${(t.prob * 100).toFixed(0)}%`).join(', ')}</span>}
          {!video && <span>{handsCount === 1 ? '1 hand' : `${handsCount} hands`}</span>}
        </div>
      </>
    );
  }
  return (
    <section className="panel fluted" aria-labelledby="rec-h">
      <h2 id="rec-h" className="ph">Detected sign</h2>
      {body}
      {modelLoaded && running && (
        <div className="holdbar" role="progressbar" aria-label={video ? 'Sign capture window' : 'Hold the sign to add it'} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(hold * 100)} style={{ marginTop: 12 }}>
          <span style={{ width: `${hold * 100}%` }} />
        </div>
      )}
      {video && modelLoaded && labels.length > 0 && <p className="muted" style={{ marginTop: 12, fontSize: 13 }}>Known signs: {labels.join(', ')}</p>}
    </section>
  );
}
