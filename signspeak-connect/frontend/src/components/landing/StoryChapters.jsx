export default function StoryChapters() {
  return (
    <section className="story" id="how" aria-label="How it works, in six chapters">
      <div className="story-stick">
        <article className="chap">
          <div className="num">01 / 06</div>
          <h2>Every gesture. <span className="cy">A voice.</span></h2>
          <p>A signer faces an ordinary camera. SignSpeak Connect reads what their hands say and passes it on to someone who doesn&apos;t sign.</p>
        </article>
        <article className="chap">
          <div className="num">02 / 06</div>
          <h2>Understanding movement.</h2>
          <p>A hand is tracked as 21 points: the wrist and four joints on each finger. The shape, angle and motion of those points are what the model learns from.</p>
        </article>
        <article className="chap">
          <div className="num">03 / 06</div>
          <h2>Intelligence <span className="cy">in motion.</span></h2>
          <p>Landmarks become numbers, frame after frame. A trained classifier compares them against the ISL signs it was taught.</p>
        </article>
        <article className="chap low">
          <div className="num">04 / 06</div>
          <h2>From gesture to meaning.</h2>
          <p>Recognised signs are joined into a sentence.</p>
          <span className="demo-tag">Visual demonstration. Not a model prediction.</span>
        </article>
        <article className="chap center">
          <div className="num">05 / 06 · Communication without barriers</div>
          <div className="msg">Hello.</div>
          <div className="msg kn" lang="kn">ನಮಸ್ಕಾರ.</div>
          <p>The same sentence in English and Kannada, shown and spoken, so the conversation doesn&apos;t depend on an interpreter.</p>
          <span className="demo-tag">Illustrative example</span>
        </article>
        <article className="chap center">
          <div className="num">06 / 06</div>
          <h2>Experience it yourself.</h2>
          <p style={{ marginBottom: 28 }}>Open the translator and switch on your camera.</p>
          <a className="btn btn-primary magnetic" href="#/translator">Launch Translator</a>
        </article>
        <div className="story-progress" aria-hidden="true">{[1, 2, 3, 4, 5, 6].map((n) => <span key={n}>0{n}</span>)}</div>
      </div>
    </section>
  );
}
