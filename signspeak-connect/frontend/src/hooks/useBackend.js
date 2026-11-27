import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api.js';

/** Polls /api/health so the UI always shows the backend's real state. */
export function useBackend(interval = 10000) {
  const [state, setState] = useState({ status: 'checking', modelLoaded: false, modelError: null, labels: [], threshold: 0.6, videoLoaded: false, videoError: null, videoLabels: [], windowS: 2.5, videoThreshold: 0.25 });
  const check = useCallback(async () => {
    try {
      const h = await api.health();
      setState({ status: 'online', modelLoaded: h.model_loaded, modelError: h.model_error, labels: h.labels || [], threshold: h.confidence_threshold ?? 0.6, videoLoaded: !!h.video_model_loaded, videoError: h.video_model_error, videoLabels: h.video_labels || [], windowS: h.video_window_s || 2.5, videoThreshold: h.video_confidence_threshold ?? 0.25 });
    } catch (e) {
      setState((s) => ({ ...s, status: 'offline', modelLoaded: false, videoLoaded: false, modelError: e.message }));
    }
  }, []);
  const reload = useCallback(async () => { try { await api.reloadModel(); } finally { check(); } }, [check]);
  useEffect(() => { check(); const t = setInterval(check, interval); return () => clearInterval(t); }, [check, interval]);
  return { ...state, check, reload };
}
