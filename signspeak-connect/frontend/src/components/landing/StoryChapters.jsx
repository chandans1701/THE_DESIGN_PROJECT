import { useEffect, useRef, useState } from 'react';
import { speak, speechSupported, stopSpeaking } from '../../lib/speech.js';
import { useSettings } from '../../hooks/useSettings.jsx';

export default function StoryChapters() {
  const { settings } = useSettings();
  const session = useRef(0);
  const [requested, setRequested] = useState('');
  const [speaking, setSpeaking] = useState(false);
  const [message, setMessage] = useState('');
  const supported = speechSupported();

  useEffect(() => () => { session.current++; stopSpeaking(); }, []);
  function listen(language) {
    const token = ++session.current;
    stopSpeaking();
    setMessage('');
    setSpeaking(false);
    if (requested === language) { setRequested(''); return; }
    setRequested(language);
    const finish = () => {
      if (token === session.current) { setRequested(''); setSpeaking(false); }
    };
    speak(language === 'en' ? 'Hello.' : 'ನಮಸ್ಕಾರ.', language === 'en' ? 'en-IN' : 'kn-IN', {
      rate: settings.speechRate,
      onStart: () => { if (token === session.current) setSpeaking(true); },
      onEnd: finish,
      onError: reason => { if (token === session.current) { setMessage(reason); finish(); } },
    });
  }
  return (
    <section className="connection-story wrap" id="how" aria-labelledby="connection-title">
      <div className="connection-copy">
        <div className="hero-label">From your hands, to their world</div>
        <h2 id="connection-title">A shared moment.<br />In two languages.</h2>
        <p>Make one sign at a time. Collect your words, then build a sentence you can read, share, or hear.</p>
        <ol className="connection-steps">
          <li><span>01</span><div><h3>Make a gesture</h3><p>The camera follows your hands and body.</p></div></li>
          <li><span>02</span><div><h3>Find the words</h3><p>A trained model recognises the signs it knows.</p></div></li>
          <li><span>03</span><div><h3>Keep the conversation going</h3><p>Build a sentence in English and Kannada, with optional speech.</p></div></li>
        </ol>
      </div>
      <div className="conversation-example">
        <div className="example-top"><span>One gesture. A greeting.</span>
          <span className={`greeting-wave${speaking ? ' is-speaking' : ''}`} aria-hidden="true">
            {[7, 15, 23, 12, 20, 10, 5].map((size, i) => <i key={size} style={{ height: size, animationDelay: `${i * -73}ms` }} />)}
          </span>
        </div>
        <div className="example-language">English</div><p className="example-english">Hello.</p>
        <div className="example-divider" />
        <div className="example-language">Kannada</div><p className="example-kannada" lang="kn">ನಮಸ್ಕಾರ.</p>
        <div className="example-bottom"><span>Text &amp; speech</span><span>Illustrative example</span></div>
        <div className="greeting-controls" role="group" aria-label="Listen to the greeting">
          {['en', 'kn'].map(language => <button key={language} type="button" disabled={!supported}
            aria-pressed={requested === language} onClick={() => listen(language)}>
            <span aria-hidden="true">{requested === language ? '■' : '▷'}</span>
            {requested === language ? 'Stop' : 'Listen in'} {language === 'en' ? 'English' : 'Kannada'}
          </button>)}
        </div>
        <p className="greeting-status" role="status">{supported ? message : 'Speech is unavailable in this browser.'}</p>
      </div>
      <p className="connection-note">Camera recognition requires a trained model. This example illustrates the output.</p>
    </section>
  );
}
