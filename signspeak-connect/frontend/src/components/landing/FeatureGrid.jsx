export default function FeatureGrid() {
  return (
    <section className="block" id="features" aria-labelledby="feat-title" style={{ paddingTop: 0 }}>
      <div className="wrap">
        <div className="sec-head rise">
          <div><div className="eyebrow">CAPABILITIES</div><h2 id="feat-title">Built for a two-way conversation, not a demo.</h2></div>
          <p>What the system does today. Recognition quality depends entirely on the data you train it with.</p>
        </div>
        <div className="bento">
          <div className="tile fluted t-a rise"><div><span className="status st-need">Needs your trained model</span></div>
            <div><h3>Real-time ISL recognition</h3><p>Signs are read from the live camera and shown as text as they happen. Only landmark numbers reach the server, never video.</p></div></div>
          <div className="tile plain t-b rise"><div className="big">21</div>
            <div><h3>Landmark tracking</h3><p>Points per hand, drawn over your camera from the tracker&apos;s real output.</p></div></div>
          <div className="tile plain t-c rise"><div className="big">En<span className="kn" lang="kn"> · ಕ</span></div>
            <div><h3>English and Kannada</h3><p>Two output languages with correct Kannada script.</p></div></div>
          <div className="tile fluted t-d rise"><div><span className="status st-live">Implemented</span></div>
            <div><h3>Sentence formation</h3><p>One sign isn&apos;t always one sentence. Known sequences become proper sentences.</p></div></div>
          <div className="tile fluted t-e rise"><div><span className="status st-live">Implemented</span></div>
            <div><h3>Text-to-speech</h3><p>Plays the message on request. The text always stays on screen.</p></div></div>
          <div className="tile plain t-f rise"><div><span className="status st-live">Implemented</span></div>
            <div><h3>Accessible by default</h3><p>Keyboard use, visible focus, status in words, text scaling, reduced motion and a high-readability mode.</p></div></div>
          <div className="tile plain t-g rise"><div><span className="status st-live">Implemented</span></div>
            <div><h3>Translation history</h3><p>Save a sentence to a local database, then copy or delete it later.</p></div></div>
        </div>
      </div>
    </section>
  );
}
