export default function AboutSection() {
  return (
    <section className="block" id="about" aria-labelledby="about-title" style={{ paddingTop: 0 }}>
      <div className="wrap about">
        <div className="rise"><div className="eyebrow">ABOUT</div><h2 id="about-title">Most people around a signer don&apos;t sign.</h2></div>
        <div className="body rise">
          <p>SignSpeak Connect lets Indian Sign Language users talk with people who don&apos;t know ISL, using a camera, a screen and a speaker.</p>
          <p>It recognises signs from hand landmarks, forms them into sentences, and shows the result in English and Kannada, with optional speech. It covers the set of ISL signs you train it on, not every sign language.</p>
          <p>Accuracy is reported by the training script on held-out data. No figure is shown here until one has been measured.</p>
          <div className="facts">
            <div><b>ISL</b><span>Input language</span></div>
            <div><b>English, Kannada</b><span>Output languages</span></div>
            <div><b>On-device video</b><span>Only landmarks are sent</span></div>
          </div>
        </div>
      </div>
    </section>
  );
}
