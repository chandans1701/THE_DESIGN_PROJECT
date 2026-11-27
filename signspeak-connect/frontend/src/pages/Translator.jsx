import { useCallback, useEffect, useRef, useState } from 'react';
import Navbar from '../components/Navbar.jsx';
import LandmarkOverlay from '../components/translator/LandmarkOverlay.jsx';
import StatusList from '../components/translator/StatusList.jsx';
import RecognitionPanel from '../components/translator/RecognitionPanel.jsx';
import TranslationOutput from '../components/translator/TranslationOutput.jsx';
import TranslationHistory from '../components/translator/TranslationHistory.jsx';
import AccessibilitySettings from '../components/translator/AccessibilitySettings.jsx';
import SentenceBuilder from '../components/translator/SentenceBuilder.jsx';
import { appendSign, glosses } from '../lib/signSequence.js';
import { useCamera } from '../hooks/useCamera.js';
import { useHandTracker } from '../hooks/useHandTracker.js';
import { useBackend } from '../hooks/useBackend.js';
import { useRecognition } from '../hooks/useRecognition.js';
import { useHolisticTracker } from '../hooks/useHolisticTracker.js';
import { useSequenceRecognition } from '../hooks/useSequenceRecognition.js';
import { useSettings } from '../hooks/useSettings.jsx';
import { api } from '../lib/api.js';
import { speak, stopSpeaking, speechSupported } from '../lib/speech.js';

const AUTO_PAUSE_MS = 3500;
const EMPTY = { signs: [], english: '', kannada: '', method: 'empty', untranslated: [] };

export default function Translator() {
  const videoRef = useRef(null);
  const boxRef = useRef(null);
  const { settings } = useSettings();
  const cam = useCamera(videoRef);
  const backend = useBackend();
  const handTracker = useHandTracker();
  const holistic = useHolisticTracker();
  // Prefer the clip-level video model (trained on ISL_ds1) when the backend has it
  const useVideo = backend.videoLoaded || (!backend.modelLoaded && backend.status === 'online');
  const tracker = useVideo ? holistic : handTracker;
  const [running, setRunning] = useState(false);
  const [signs, setSigns] = useState([]);
  const [result, setResult] = useState(EMPTY);
  const [lang, setLang] = useState('en');
  const [composing, setComposing] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [notice, setNotice] = useState('');
  const [err, setErr] = useState('');
  const [hist, setHist] = useState([]);
  const autoSpeakRef = useRef(false);
  // Sign Sequence -> AI sentence
  const [sequence, setSequence] = useState([]);
  const [sentence, setSentence] = useState(null);
  const [builtFor, setBuiltFor] = useState('');
  const [building, setBuilding] = useState(false);
  const [autoBuild, setAutoBuild] = useState(true);
  const [pauseLeft, setPauseLeft] = useState(0);
  const lastSignAt = useRef(0);
  const buildSeq = useRef(0);

  const announce = (t) => { setNotice(''); setTimeout(() => setNotice(t), 30); };

  const onCommit = useCallback((label) => {
    setSigns((s) => [...s, label]);
    const now = Date.now();
    lastSignAt.current = now;
    setSequence((q) => appendSign(q, label, now));
  }, []);
  const onError = useCallback((m) => setErr(m), []);
  const active = running && cam.status === 'live' && tracker.status === 'ready';
  const frameRec = useRecognition({
    videoRef, detect: handTracker.detect, enabled: active && !useVideo,
    canPredict: backend.modelLoaded, threshold: backend.threshold, onCommit, onError,
  });
  const seqRec = useSequenceRecognition({
    videoRef, detect: holistic.detect, enabled: active && useVideo, canPredict: backend.videoLoaded,
    threshold: backend.videoThreshold, windowS: backend.windowS, onCommit, onError,
  });
  const rec = useVideo ? { ...seqRec, hands: seqRec.hands } : frameRec;
  const modelReady = useVideo ? backend.videoLoaded : backend.modelLoaded;
  const modelLabels = useVideo ? backend.videoLabels : backend.labels;

  // compose sentence from the real committed signs
  useEffect(() => {
    if (!signs.length) { setResult(EMPTY); return; }
    let alive = true; setComposing(true);
    api.compose(signs).then((r) => {
      if (!alive) return;
      setResult(r);
      announce('Translation updated: ' + r.english);
      if (autoSpeakRef.current && settings.autoSpeak) say(lang === 'kn' ? r.kannada : r.english);
    }).catch((e) => alive && setErr(e.message)).finally(() => alive && setComposing(false));
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signs]);

  const seqKey = glosses(sequence).join(' ');
  const buildSentence = useCallback(async (list) => {
    const items = list || glosses(sequence);
    if (!items.length) return;
    const id = ++buildSeq.current;
    setBuilding(true);
    try {
      const r = await api.sentence(items);
      if (id !== buildSeq.current) return;
      setSentence(r); setBuiltFor(items.join(' '));
      announce(`Sentence (${r.mode === 'ai' ? 'AI' : 'offline'}): ${r.english_sentence}`);
    } catch (e) { if (id === buildSeq.current) setErr('Sentence builder: ' + e.message); }
    finally { if (id === buildSeq.current) setBuilding(false); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sequence]);

  // auto-translate once signing pauses for 3.5 s
  useEffect(() => {
    if (!autoBuild || !sequence.length || seqKey === builtFor) { setPauseLeft(0); return undefined; }
    const tick = setInterval(() => {
      const left = (AUTO_PAUSE_MS - (Date.now() - lastSignAt.current)) / 1000;
      if (rec.capturing) { setPauseLeft(AUTO_PAUSE_MS / 1000); return; }
      if (left <= 0) { clearInterval(tick); setPauseLeft(0); buildSentence(); }
      else setPauseLeft(left);
    }, 200);
    return () => clearInterval(tick);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoBuild, seqKey, builtFor, rec.capturing]);

  const undoLast = () => { setSequence((q) => q.slice(0, -1)); lastSignAt.current = Date.now(); announce('Removed last sign'); };
  const clearSequence = () => { buildSeq.current++; setSequence([]); setSentence(null); setBuiltFor(''); setBuilding(false); stopSpeaking(); setSpeaking(false); announce('Sequence cleared'); };
  const speakAs = (t, l) => {
    if (!t) return;
    setSpeaking(true);
    speak(t, l, { rate: settings.speechRate, onEnd: () => setSpeaking(false), onError: (m) => { setSpeaking(false); setErr(m); } });
  };

  const loadHistory = useCallback(() => { api.history().then((r) => setHist(r.items)).catch(() => {}); }, []);
  useEffect(() => { if (backend.status === 'online') loadHistory(); }, [backend.status, loadHistory]);

  useEffect(() => { if (cam.status !== 'live') setRunning(false); }, [cam.status]);
  useEffect(() => () => stopSpeaking(), []);

  const startTranslation = async () => {
    setErr('');
    autoSpeakRef.current = true; // user gesture unlocks audio
    if (cam.status !== 'live') await cam.start();
    if (tracker.status !== 'ready') await tracker.load();
    setRunning(true); announce('Translation started');
  };
  const stopTranslation = () => { setRunning(false); rec.reset(); announce('Translation stopped'); };
  const clearAll = () => { setSigns([]); clearSequence(); rec.reset(); stopSpeaking(); setSpeaking(false); announce('Translation cleared'); };
  const text = lang === 'kn' ? result.kannada : result.english;

  function say(t) {
    if (!t) return;
    setSpeaking(true);
    speak(t, lang === 'kn' ? 'kn-IN' : 'en-IN', { rate: settings.speechRate, onEnd: () => setSpeaking(false), onError: (m) => { setSpeaking(false); setErr(m); } });
  }
  const copy = async (t) => {
    try { await navigator.clipboard.writeText(t); announce('Copied to clipboard'); } catch { setErr('Copy failed. Your browser blocked clipboard access.'); }
  };
  const save = async () => {
    try { await api.addHistory({ signs: result.signs, english: result.english, kannada: result.kannada, language: lang }); loadHistory(); announce('Saved to history'); }
    catch (e) { setErr(e.message); }
  };
  const fullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else boxRef.current?.requestFullscreen?.().catch(() => setErr('Fullscreen is not available.'));
  };
  const onEdit = (l, v) => setResult((r) => ({ ...r, [l === 'kn' ? 'kannada' : 'english']: v }));

  const camLabel = { idle: 'Disconnected', requesting: 'Requesting permission…', live: 'Connected', error: 'Error' }[cam.status];
  const statuses = [
    { key: 'cam', label: 'Camera', value: camLabel, tone: cam.status === 'live' ? 'ok' : cam.status === 'error' ? 'bad' : cam.status === 'requesting' ? 'wait' : 'off' },
    { key: 'trk', label: useVideo ? 'Body + hand tracker' : 'Hand tracker', value: { idle: 'Not loaded', loading: 'Loading…', ready: 'Ready', error: 'Failed to load' }[tracker.status], tone: { idle: 'off', loading: 'wait', ready: 'ok', error: 'bad' }[tracker.status] },
    { key: 'be', label: 'Backend', value: { checking: 'Checking…', online: 'Connected', offline: 'Disconnected' }[backend.status], tone: { checking: 'wait', online: 'ok', offline: 'bad' }[backend.status] },
    { key: 'mdl', label: useVideo ? 'ISL model (video)' : 'ISL model', value: backend.status !== 'online' ? 'Unknown' : modelReady ? `Ready · ${modelLabels.length} signs` : 'Not loaded', tone: modelReady ? 'ok' : 'bad' },
    { key: 'run', label: 'Recognition', value: running ? (rec.busy ? 'Running · processing' : useVideo && rec.capturing ? 'Running · capturing sign' : 'Running') : 'Stopped', tone: running ? 'ok' : 'off' },
    { key: 'tr', label: 'Translation', value: composing ? 'Processing…' : signs.length ? 'Completed' : 'Waiting for signs', tone: composing ? 'wait' : signs.length ? 'ok' : 'off' },
  ];

  return (
    <div className="tr-page">
      <a className="skip" href="#workspace">Skip to translator</a>
      <Navbar active="translator" onTranslator />
      <main id="workspace" className="tr-main">
        <div className="tr-head">
          <div><div className="eyebrow">LIVE TRANSLATOR</div><h1>Sign to the camera. Read and hear the reply.</h1></div>
          <StatusList items={statuses} />
        </div>

        {(err || cam.error || tracker.error || (backend.status === 'online' && !modelReady) || (useVideo && backend.videoError)) && (
          <div className="alerts" role="alert">
            {cam.error && <p>{cam.error}</p>}
            {tracker.error && <p>{tracker.error}</p>}
            {backend.status === 'offline' && <p>Backend not reachable. Start it with <code>uvicorn app.main:app --port 8000</code> in the backend folder.</p>}
            {backend.status === 'online' && !modelReady && <p>{(useVideo ? backend.videoError : backend.modelError) || 'No model loaded.'} <button className="linkbtn" onClick={backend.reload}>Reload model</button></p>}
            {backend.status === 'online' && modelReady && useVideo && backend.videoError && <p>{backend.videoError}</p>}
            {err && <p>{err} <button className="linkbtn" onClick={() => setErr('')}>Dismiss</button></p>}
          </div>
        )}

        <div className="tr-grid">
          <div className="tr-cam">
            <div className="cam" ref={boxRef}>
              <video ref={videoRef} playsInline muted aria-label="Your camera preview" />
              {running && <LandmarkOverlay hands={rec.hands} videoRef={videoRef} />}
              {cam.status !== 'live' && (
                <div className="empty"><span>{cam.status === 'requesting' ? 'Waiting for camera permission…' : 'Camera is off'}</span></div>
              )}
              {running && <span className="live-tag">LIVE · {rec.hands.length} {rec.hands.length === 1 ? 'hand' : 'hands'}</span>}
            </div>
            <div className="controls" role="toolbar" aria-label="Camera and translation controls">
              {!running
                ? <button className="btn btn-primary btn-sm" onClick={startTranslation} disabled={cam.status === 'requesting' || tracker.status === 'loading'}>Start translation</button>
                : <button className="btn btn-primary btn-sm" onClick={stopTranslation}>Stop translation</button>}
              {cam.status === 'live'
                ? <button className="btn btn-ghost btn-sm" onClick={() => { setRunning(false); cam.stop(); }}>Stop camera</button>
                : <button className="btn btn-ghost btn-sm" onClick={() => cam.start()} disabled={cam.status === 'requesting'}>Start camera</button>}
              <button className="btn btn-ghost btn-sm" onClick={fullscreen} disabled={cam.status !== 'live'}>Fullscreen</button>
              {cam.devices.length > 1 && (
                <label className="sel">Camera
                  <select value={cam.deviceId} onChange={(e) => cam.start(e.target.value)}>
                    {cam.devices.map((d, i) => <option key={d.deviceId} value={d.deviceId}>{d.label || `Camera ${i + 1}`}</option>)}
                  </select>
                </label>
              )}
            </div>
            <p className="privacy">Video stays in your browser. Only hand-point coordinates are sent to your own backend.</p>
          </div>

          <div className="tr-side">
            <RecognitionPanel current={rec.current} hold={rec.hold} handsCount={rec.hands.length} running={running} modelLoaded={modelReady} threshold={useVideo ? backend.videoThreshold : backend.threshold} mode={useVideo ? 'video' : 'frame'} capturing={!!rec.capturing} labels={modelLabels} />
            <SentenceBuilder sequence={sequence} result={sentence} building={building} autoBuild={autoBuild} setAutoBuild={setAutoBuild}
              pauseLeft={pauseLeft} stale={!!sentence && seqKey !== builtFor} speaking={speaking} speechOk={speechSupported()}
              current={rec.current?.label || ''} onAddCurrent={() => rec.current?.label && onCommit(rec.current.label)}
              onUndo={undoLast} onClear={clearSequence} onBuild={() => buildSentence()}
              onSpeakKn={() => speakAs(sentence?.kannada_sentence, 'kn-IN')} onSpeakEn={() => speakAs(sentence?.english_sentence, 'en-IN')}
              onStop={() => { stopSpeaking(); setSpeaking(false); }}
              onCopy={() => copy(`${sentence.english_sentence}\n${sentence.kannada_sentence}`)} />
            <TranslationOutput signs={signs} result={result} lang={lang} setLang={setLang} onEdit={onEdit} onRemoveLast={() => setSigns((s) => s.slice(0, -1))} />
            <div className="controls" role="toolbar" aria-label="Output controls">
              {!speaking
                ? <button className="btn btn-primary btn-sm" onClick={() => say(text)} disabled={!text || !speechSupported()}>Speak</button>
                : <button className="btn btn-primary btn-sm" onClick={() => { stopSpeaking(); setSpeaking(false); }}>Stop speech</button>}
              <button className="btn btn-ghost btn-sm" onClick={() => copy(text)} disabled={!text}>Copy</button>
              <button className="btn btn-ghost btn-sm" onClick={save} disabled={!text || backend.status !== 'online'}>Save to history</button>
              <button className="btn btn-ghost btn-sm" onClick={clearAll} disabled={!signs.length}>Clear</button>
            </div>
          </div>
        </div>

        <div className="tr-lower">
          <TranslationHistory items={hist} status={backend.status} onCopy={copy}
            onDelete={async (id) => { try { await api.deleteHistory(id); loadHistory(); announce('Deleted'); } catch (e) { setErr(e.message); } }}
            onClear={async () => { try { await api.clearHistory(); loadHistory(); announce('History cleared'); } catch (e) { setErr(e.message); } }} />
          <AccessibilitySettings />
        </div>
        <p className="sr" aria-live="polite">{notice}</p>
      </main>
    </div>
  );
}
