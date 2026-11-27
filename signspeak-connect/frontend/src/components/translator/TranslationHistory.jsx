export default function TranslationHistory({ items, status, onCopy, onDelete, onClear }) {
  return (
    <section className="panel" aria-labelledby="hist-h">
      <div className="out-head">
        <h2 id="hist-h" className="ph">History</h2>
        {items.length > 0 && <button className="linkbtn" onClick={onClear}>Clear all</button>}
      </div>
      {status === 'offline' && <p className="muted">History is unavailable while the backend is offline.</p>}
      {status !== 'offline' && !items.length && <p className="muted">Nothing saved yet. Use “Save to history” after a translation.</p>}
      <ul className="hist">
        {items.map((it) => (
          <li key={it.id}>
            <div className="hist-text">
              <span>{it.english}</span>
              <span lang="kn" className="kn">{it.kannada}</span>
              <time dateTime={it.created_at}>{new Date(it.created_at).toLocaleString()} · {it.language === 'kn' ? 'Kannada' : 'English'}</time>
            </div>
            <div className="hist-act">
              <button className="btn btn-ghost btn-xs" onClick={() => onCopy(it.language === 'kn' ? it.kannada : it.english)} aria-label={`Copy: ${it.english}`}>Copy</button>
              <button className="btn btn-ghost btn-xs" onClick={() => onDelete(it.id)} aria-label={`Delete: ${it.english}`}>Delete</button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
