import { useEffect, useState } from 'react';
import { Copy, KeyRound } from 'lucide-react';
import { api } from '../../services/api';
import { formatDateTime } from '../../utils/formatters';

export default function ProjectTeam({ projectId }) {
  const [team, setTeam] = useState(null);
  const [newCode, setNewCode] = useState(null);
  const [activeRequest, setActiveRequest] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [confirmMember, setConfirmMember] = useState(null);

  useEffect(() => {
    let cancelled = false;
    api.getProjectTeam(projectId).then(result => {
      if (!cancelled) setTeam(result);
    }).catch(err => {
      if (!cancelled) setError(err.message);
    });
    return () => { cancelled = true; };
  }, [projectId]);

  async function run(action) {
    if (activeRequest) return;
    setActiveRequest(true);
    setError('');
    setMessage('');
    try {
      await action();
    } catch (err) {
      setError(err.message);
    } finally {
      setActiveRequest(false);
    }
  }

  function createCode() {
    return run(async () => {
      const created = await api.createProjectCode(projectId);
      setNewCode(created);
      setTeam(current => ({ ...current, codes: [created, ...current.codes] }));
    });
  }

  function revokeCode(codeId) {
    return run(async () => {
      await api.revokeProjectCode(projectId, codeId);
      setTeam(current => ({ ...current, codes: current.codes.filter(code => code._id !== codeId) }));
      if (newCode?._id === codeId) setNewCode(null);
      setMessage('Project code revoked.');
    });
  }

  function removeMember(memberId) {
    return run(async () => {
      await api.removeProjectMember(projectId, memberId);
      setTeam(current => ({ ...current, members: current.members.filter(member => member._id !== memberId) }));
      setConfirmMember(null);
      setMessage('Project access removed.');
    });
  }

  return (
    <section className="card space-y-6 p-5 sm:p-6" aria-labelledby="project-team-heading">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="project-team-heading" className="text-lg font-semibold text-slate-900">Team access</h2>
          <p className="mt-1 text-sm text-slate-600">Create a code for each person. It expires after one use or 24 hours.</p>
        </div>
        <button type="button" onClick={createCode} disabled={activeRequest || !team} className="btn-primary">
          <KeyRound className="size-4" aria-hidden="true" /> Create code
        </button>
      </div>

      {newCode && (
        <div className="space-y-2 rounded-lg border border-blue-200 bg-blue-50 p-4">
          <label htmlFor="generated-project-code" className="text-sm font-medium text-blue-900">
            Copy this code and share it privately
          </label>
          <div className="flex flex-wrap gap-2">
            <input id="generated-project-code" readOnly value={newCode.code} className="input flex-1 font-mono" />
            <button type="button" className="btn-secondary" onClick={() => run(async () => {
              await navigator.clipboard.writeText(newCode.code);
              setMessage('Code copied.');
            })} disabled={activeRequest}>
              <Copy className="size-4" aria-hidden="true" /> Copy code
            </button>
          </div>
        </div>
      )}
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {message && <p role="status" className="text-sm text-emerald-700">{message}</p>}
      {!team && !error && <p role="status" className="text-sm text-slate-600">Loading team…</p>}
      <button type="button" className="btn-secondary" disabled={activeRequest}
        onClick={() => run(async () => {
          const result = await api.getProjectTeam(projectId);
          setTeam(result);
          if (newCode && !result.codes.some(code => code._id === newCode._id)) setNewCode(null);
        })}>Refresh team</button>
      {team && (
        <div className="grid gap-5 md:grid-cols-2">
          <section>
            <h3 className="font-semibold text-slate-900">Members</h3>
            {team.members.length === 0 && <p className="mt-2 text-sm text-slate-600">No members have joined yet.</p>}
            <ul className="mt-2 divide-y divide-slate-100">
              {team.members.map(member => (
                <li key={member._id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                  <span className="break-words text-slate-900">{member.name}</span>
                  {confirmMember === member._id ? (
                    <div className="flex gap-2">
                      <button type="button" className="btn-secondary" disabled={activeRequest}
                        onClick={() => setConfirmMember(null)}>Cancel</button>
                      <button type="button" className="btn-secondary text-red-700" disabled={activeRequest}
                        onClick={() => removeMember(member._id)}>Confirm removal</button>
                    </div>
                  ) : (
                    <button type="button" className="btn-secondary" disabled={activeRequest}
                      aria-label={`Remove ${member.name}`} onClick={() => setConfirmMember(member._id)}>Remove</button>
                  )}
                </li>
              ))}
            </ul>
          </section>
          <section>
            <h3 className="font-semibold text-slate-900">Unused codes</h3>
            {team.codes.length === 0 && <p className="mt-2 text-sm text-slate-600">No unused codes.</p>}
            <ul className="mt-2 divide-y divide-slate-100">
              {team.codes.map(code => (
                <li key={code._id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                  <span className="text-slate-600">Expires {formatDateTime(code.expiresAt)}</span>
                  <button type="button" className="btn-secondary" disabled={activeRequest}
                    onClick={() => revokeCode(code._id)}>Revoke</button>
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}
    </section>
  );
}
