import { useRef, useState } from 'react';
import { Building2 } from 'lucide-react';
import { api } from '../services/api';
import { LegalLinks } from './Legal';

export default function SignIn({ onSignedIn }) {
  const [registering, setRegistering] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState(false);
  const passwordInput = useRef(null);

  function switchMode() {
    setRegistering(value => !value);
    setPassword('');
    setError('');
    setMessage('');
  }

  async function submit(event) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError('');
    setMessage('');
    try {
      if (registering) {
        await api.register({ name, email, password });
        setRegistering(false);
        setPassword('');
        setMessage('Account created. Sign in to create or join a project.');
        passwordInput.current?.focus();
        return;
      }
      onSignedIn(await api.signIn({ email, password }));
    } catch (err) {
      setError(err.message);
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="min-h-screen grid place-items-center p-5">
      <div className="w-full max-w-md">
        <section className="rounded-xl border border-gray-200 bg-white p-6 sm:p-8">
          <div className="mb-5 flex items-center gap-2 text-sm font-semibold text-blue-700">
            <Building2 className="size-5" aria-hidden="true" /> ClearFlow
          </div>
          <h1 className="mb-5 text-2xl font-bold text-slate-900">
            {registering ? 'Create an account' : 'Sign in'}
          </h1>
          <form onSubmit={submit} className="space-y-4">
            {registering && (
              <label className="block text-sm font-medium">
                Name
                <input className="input mt-1" autoComplete="name" required maxLength={100}
                  value={name} onChange={event => setName(event.target.value)} />
              </label>
            )}
            <label className="block text-sm font-medium">
              Email
              <input className="input mt-1" type="email" autoComplete="username" required maxLength={255}
                value={email} onChange={event => setEmail(event.target.value)} />
            </label>
            <label className="block text-sm font-medium">
              Password
              <input ref={passwordInput} className="input mt-1" type="password" required maxLength={128}
                minLength={registering ? 15 : undefined}
                autoComplete={registering ? 'new-password' : 'current-password'}
                value={password} onChange={event => setPassword(event.target.value)} />
              {registering && <span className="mt-1 block text-xs text-slate-600">Use at least 15 characters.</span>}
            </label>
            {message && <p role="status" className="text-sm text-emerald-700">{message}</p>}
            {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
            <button type="submit" className="btn-primary w-full justify-center" disabled={pending}>
              {pending ? 'Please wait…' : registering ? 'Create account' : 'Sign in'}
            </button>
          </form>
          <button type="button" onClick={switchMode} disabled={pending}
            className="mt-5 rounded text-sm font-medium text-blue-700 hover:underline">
            {registering ? 'Back to sign in' : 'Create an account'}
          </button>
        </section>
        <LegalLinks />
      </div>
    </main>
  );
}
