/** Browser text-to-speech. Only called from user actions (no autoplay). */
export const speechSupported = () => typeof window !== 'undefined' && Boolean(window.speechSynthesis) && typeof window.SpeechSynthesisUtterance === 'function';

let cancelVoiceWait;

export function findVoice(lang) {
  if (!speechSupported()) return null;
  const voices = window.speechSynthesis.getVoices();
  const base = lang.split('-')[0];
  return voices.find((v) => v.lang === lang) || voices.find((v) => v.lang && v.lang.toLowerCase().startsWith(base)) || null;
}

export function speak(text, lang, opts = {}) {
  if (!speechSupported()) { opts.onError && opts.onError('Speech is not supported in this browser.'); return; }
  stopSpeaking();
  // Chrome loads voices asynchronously: wait once for them before deciding a Kannada voice is missing
  if (!window.speechSynthesis.getVoices().length && !opts._waited) {
    const go = () => { speak(text, lang, { ...opts, _waited: true }); };
    window.speechSynthesis.addEventListener('voiceschanged', go, { once: true });
    const timer = setTimeout(go, 800);
    cancelVoiceWait = () => {
      clearTimeout(timer);
      window.speechSynthesis.removeEventListener('voiceschanged', go);
    };
    return;
  }
  const { rate = 1, onEnd, onError } = opts;
  const u = new SpeechSynthesisUtterance(text);
  u.lang = lang; u.rate = rate;
  const v = findVoice(lang);
  if (v) u.voice = v;
  else if (lang.startsWith('kn')) { onError && onError('No Kannada voice is installed on this device. The text is still shown.'); return; }
  u.onstart = () => opts.onStart?.();
  u.onend = () => onEnd && onEnd();
  u.onerror = (e) => { if (e.error !== 'canceled' && e.error !== 'interrupted') onError && onError('Speech failed: ' + e.error); onEnd && onEnd(); };
  window.speechSynthesis.speak(u);
}

export function stopSpeaking() {
  cancelVoiceWait?.();
  cancelVoiceWait = undefined;
  if (speechSupported()) window.speechSynthesis.cancel();
}
