import { useEffect, useState } from 'react';
import { api } from '../../lib/api.js';
import savedWords from './vocabulary.json';

// These dictionary recordings are published by the Indian Sign Language Research and Training Centre.
const recordings = {
  THANK_YOU: { id: 'wK8amEJAK1Y', title: 'Thank you' },
  SORRY: { id: '0sE5EMDNsDo', title: 'Sorry (sign 2)' },
};

export default function VocabularyGallery() {
  const [words, setWords] = useState(savedWords);
  const [search, setSearch] = useState('');
  const [selection, setSelection] = useState('THANK_YOU');
  const [playing, setPlaying] = useState(null);
  useEffect(() => {
    const request = new AbortController();
    api.vocabulary(request.signal).then(({ signs }) => {
      const entries = Object.entries(signs || {}).filter(([, word]) =>
        typeof word?.en === 'string' && typeof word?.kn === 'string');
      if (entries.length && !request.signal.aborted) setWords(Object.fromEntries(entries));
    }).catch(() => {});
    return () => request.abort();
  }, []);

  const query = search.trim().toLocaleLowerCase();
  const matches = Object.entries(words).filter(([key, word]) =>
    [word.en, word.kn, key.replaceAll('_', ' ')].some(value => value.toLocaleLowerCase().includes(query))
  ).sort(([a, first], [b, second]) =>
    Number(Boolean(recordings[b])) - Number(Boolean(recordings[a])) || first.en.localeCompare(second.en));
  const [key, word] = matches.find(([id]) => id === selection) || matches[0] || [];
  const recording = recordings[key];
  const playingNow = Boolean(recording && playing === key);
  return (
    <section className="vocab-section wrap" aria-labelledby="vocab-title">
      <h2 id="vocab-title">Explore the vocabulary.</h2>
      <div className="vocab-gallery">
        <div className="vocab-index">
          <label className="vocab-search"><span className="sr">Search in English or Kannada</span>
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 5 5" /></svg>
            <input type="search" placeholder="Search English or Kannada" value={search}
              onChange={event => { setSearch(event.target.value); setPlaying(null); }} />
          </label>
          <div role="radiogroup" aria-label="Vocabulary words" className="vocab-words">
            {matches.map(([id, entry]) => <label className="vocab-word" key={id}>
              <input type="radio" name="vocab-word" checked={id === key}
                onChange={() => { setSelection(id); setPlaying(null); }} />
              <span>{entry.en}</span><span aria-hidden="true">{recordings[id] ? '▷' : '›'}</span>
            </label>)}
          </div>
          <small role="status">{matches.length} {matches.length === 1 ? 'word' : 'words'}</small>
        </div>
        {word ? <div className="vocab-detail" aria-label="Selected word">
          <p className="example-language">English</p><h3>{word.en}</h3>
          <p className="example-language">Kannada</p><p lang="kn" className="vocab-kannada">{word.kn}</p>
          <div className="vocab-recording">
            {recording ? <>
              <button type="button" className="gallery-action" aria-expanded={playingNow}
                onClick={() => setPlaying(playingNow ? null : key)}>
                {playingNow ? 'Close video' : 'Watch sign'} <span aria-hidden="true">{playingNow ? '×' : '▷'}</span>
              </button>
              <span className="recording-credit">ISLRTC · {recording.title}</span>
              {playingNow && <>
                <iframe title={`Indian Sign Language demonstration — ${recording.title}`}
                  src={`https://www.youtube-nocookie.com/embed/${recording.id}?autoplay=1&rel=0`}
                  allow="autoplay; encrypted-media; fullscreen; picture-in-picture" allowFullScreen
                  referrerPolicy="strict-origin-when-cross-origin" />
                <a href={`https://www.youtube.com/watch?v=${recording.id}`} target="_blank" rel="noopener noreferrer">Watch on YouTube ↗</a>
              </>}
            </> : <>
              <p>No demonstration is attached to this word.</p>
              <a href={`https://divyangjan.depwd.gov.in/islrtc/search.php?search=${encodeURIComponent(word.en)}`}
                target="_blank" rel="noopener noreferrer">Look up the sign in the ISL dictionary ↗</a>
            </>}
          </div>
        </div> : <div className="vocab-detail vocab-empty"><p>No matching words.</p>
          <button type="button" className="gallery-action" onClick={() => setSearch('')}>Clear search</button></div>}
      </div>
    </section>
  );
}
