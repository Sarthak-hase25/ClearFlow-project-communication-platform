import { useEffect, useState } from 'react';
import { api } from '../../services/api';
import { AppProvider } from '../../hooks/useAppState';
import SignIn from '../../pages/SignIn';
import { Layout } from './Layout';

export default function Workspace() {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [check, setCheck] = useState(0);

  useEffect(() => {
    let active = true;
    const expire = () => setUser(null);
    window.addEventListener('clearflow:session-expired', expire);
    api.getSession().then(session => {
      if (active) setUser(session);
    }).catch(err => {
      if (active && err.status !== 401) setError(err.message);
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => {
      active = false;
      window.removeEventListener('clearflow:session-expired', expire);
    };
  }, [check]);

  if (loading) return <main className="p-8 text-sm text-slate-600" role="status">Checking your session…</main>;
  if (error) {
    return (
      <main className="p-8 text-sm">
        <p role="alert">{error}</p>
        <button className="btn-secondary mt-3" onClick={() => {
          setError('');
          setLoading(true);
          setCheck(value => value + 1);
        }}>Retry</button>
      </main>
    );
  }
  if (!user) {
    return <SignIn onSignedIn={setUser} />;
  }
  return (
    <AppProvider>
      <Layout user={user} onSignOut={async () => {
        await api.signOut();
        setUser(null);
      }} />
    </AppProvider>
  );
}
