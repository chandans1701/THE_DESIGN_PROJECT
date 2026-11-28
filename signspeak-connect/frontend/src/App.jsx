import { useEffect, useState } from 'react';
import Landing from './pages/Landing.jsx';
import Translator from './pages/Translator.jsx';
import { SettingsProvider } from './hooks/useSettings.jsx';

const route = () => (window.location.hash.startsWith('#/translator') ? 'translator' : 'landing');

export default function App() {
  const [page, setPage] = useState(route);
  useEffect(() => {
    const f = () => { setPage(route()); };
    window.addEventListener('hashchange', f);
    return () => window.removeEventListener('hashchange', f);
  }, []);
  useEffect(() => { if (page === 'translator') window.scrollTo({ top: 0, behavior: 'instant' }); }, [page]);
  return <SettingsProvider>{page === 'translator' ? <Translator /> : <Landing />}</SettingsProvider>;
}
