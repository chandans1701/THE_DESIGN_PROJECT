const STEPS = [
  ['Camera input', 'Browser camera via getUserMedia. Video stays on the device.', 'live'],
  ['Frame capture', 'Every animation frame is tracked; predictions are sent about 8 times a second, one request at a time.', 'live'],
  ['Hand landmarks', 'MediaPipe HandLandmarker finds up to two hands and 21 3D points each, in the browser.', 'live'],
  ['Preprocessing', 'Points are made wrist-relative and scale-normalised (126 numbers). The same code is used for training and inference.', 'live'],
  ['Gesture recognition', 'A scikit-learn classifier trained on your recorded ISL data returns a sign and its probability.', 'need'],
  ['Stabilisation', 'A sign is accepted only after several agreeing frames above the confidence threshold.', 'live'],
  ['Sentence formation', 'Known sign sequences become full sentences; other signs are joined word by word and marked as such.', 'live'],
  ['English and Kannada', 'Phrases and words from a reviewable vocabulary file, in Unicode Kannada.', 'live'],
  ['Speech', 'The browser reads the sentence aloud when you press Speak. Kannada needs a Kannada voice on the device.', 'live'],
];
const TAG = { live: ['st-live', 'Implemented'], need: ['st-need', 'Needs your trained model'] };

export default function TechnologyPipeline() {
  return (
    <section className="block" id="technology" aria-labelledby="tech-title">
      <div className="wrap">
        <div className="sec-head rise">
          <div><div className="eyebrow">TECHNOLOGY</div><h2 id="tech-title">Nine steps from a camera frame to a spoken sentence.</h2></div>
          <p>Every step below exists in the code. Recognition only works after you record signs and train the model, so it says so.</p>
        </div>
        <ol className="pipeline rise">
          {STEPS.map(([h, p, s], i) => (
            <li key={h}><span className="idx">{String(i + 1).padStart(2, '0')}</span><h3>{h}</h3><p>{p}</p><span className={'status ' + TAG[s][0]}>{TAG[s][1]}</span></li>
          ))}
        </ol>
      </div>
    </section>
  );
}
