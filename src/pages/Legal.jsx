import { Link } from 'react-router-dom';

const configuredEmail = import.meta.env.VITE_PRIVACY_CONTACT_EMAIL?.trim();
const contactEmail = /^[\w.+-]+@[\w.-]+\.[a-z]{2,}$/i.test(configuredEmail || '') ? configuredEmail : null;

export function LegalLinks() {
  return (
    <footer className="mt-6 flex flex-wrap gap-4 text-xs text-slate-600" aria-label="Legal">
      <Link className="hover:underline" to="/privacy">Privacy Policy</Link>
      <Link className="hover:underline" to="/terms">Terms and Conditions</Link>
    </footer>
  );
}

function LegalPage({ title, children }) {
  return (
    <main className="mx-auto max-w-2xl px-5 py-10 sm:py-14">
      <Link to="/" className="text-sm font-semibold text-blue-700 hover:underline">ClearFlow</Link>
      <h1 className="mb-6 mt-4 text-3xl font-bold text-slate-900">{title}</h1>
      <div className="space-y-5 text-sm leading-relaxed text-slate-700 [&_h2]:mb-1 [&_h2]:font-semibold [&_h2]:text-slate-900">
        {children}
      </div>
      <LegalLinks />
    </main>
  );
}

export function PrivacyPolicy() {
  return (
    <LegalPage title="Privacy Policy">
      <section>
        <h2>What ClearFlow stores</h2>
        <p>ClearFlow stores your name, email address, and password hash. It also stores project memberships, communications you submit, and the actions, decisions, and risks extracted from those communications. A session cookie keeps you signed in.</p>
      </section>
      <section>
        <h2>How ClearFlow uses your information</h2>
        <p>ClearFlow uses your account information to sign you in and control access to projects. Project members can see shared communications and the name of the person who posted each update.</p>
      </section>
      <section>
        <h2>Communication analysis</h2>
        <p>When you request analysis, ClearFlow sends the submitted message and related communication details to Google Gemini. You can also save a communication without requesting analysis.</p>
      </section>
      <section>
        <h2>Access and deletion</h2>
        <p>Project admins can remove members and delete projects with their associated communications and analysis. Contact {contactEmail ? <a className="underline" href={`mailto:${contactEmail}`}>{contactEmail}</a> : 'your workspace administrator'} with privacy questions or requests about your personal information.</p>
      </section>
    </LegalPage>
  );
}

export function TermsAndConditions() {
  return (
    <LegalPage title="Terms and Conditions">
      <section>
        <h2>Workspace access</h2>
        <p>Use your own account and keep your password private. Share project access codes only with intended collaborators. Tell your project admin if you suspect someone has gained unauthorized access.</p>
      </section>
      <section>
        <h2>Content you submit</h2>
        <p>Only submit project information you have permission to store. Request analysis only when you have permission to share the relevant communication with Google Gemini.</p>
      </section>
      <section>
        <h2>Review analysis before acting</h2>
        <p>Analysis may omit context or identify the wrong action, deadline, decision, or risk. Check the original communication before relying on an extracted item for a project decision.</p>
      </section>
      <section>
        <h2>Acceptable use</h2>
        <p>Use ClearFlow for authorized project work. Do not attempt to access another person’s records, interfere with the service, or bypass access controls.</p>
      </section>
    </LegalPage>
  );
}
