import { KeyRound, ShieldCheck, UserCheck } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { formatDateTime } from '../utils/formatters';

export function ProfilePage() {
  const { user } = useAuth();

  if (!user) return null;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">Account &amp; Security Profile</h1>
        <p className="mt-1 text-sm text-slate-400">
          Verified identity attributes hydrated directly from your server-side MongoDB
          session.
        </p>
      </div>

      <div className="tv-glass rounded-2xl p-6">
        <div className="flex items-center gap-4 border-b border-slate-800 pb-5">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-600 to-cyan-500 text-white shadow-lg shadow-blue-600/25">
            <UserCheck className="h-7 w-7" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-white">{user.fullName}</h2>
            <p className="font-mono text-sm text-cyan-300">{user.email}</p>
          </div>
        </div>

        <dl className="mt-5 grid gap-4 sm:grid-cols-2">
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
            <dt className="text-xs uppercase tracking-wider text-slate-400">Account ID</dt>
            <dd className="mt-1 font-mono text-xs text-slate-200">
              {user._id || user.id}
            </dd>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
            <dt className="text-xs uppercase tracking-wider text-slate-400">Role Policy</dt>
            <dd className="mt-1 font-mono text-xs font-semibold text-cyan-300">
              {user.role}
            </dd>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
            <dt className="text-xs uppercase tracking-wider text-slate-400">
              Account Status
            </dt>
            <dd className="mt-1 text-xs font-semibold text-emerald-400">
              {user.isActive ? 'ACTIVE' : 'DISABLED'}
            </dd>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
            <dt className="text-xs uppercase tracking-wider text-slate-400">Registered On</dt>
            <dd className="mt-1 text-xs text-slate-200">
              {formatDateTime(user.createdAt)}
            </dd>
          </div>
        </dl>
      </div>

      <div className="tv-glass rounded-2xl p-6">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
          <ShieldCheck className="h-4 w-4 text-emerald-400" />
          Active Session Protections
        </h3>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 text-xs text-slate-300">
          <div className="flex items-start gap-2.5 rounded-xl border border-slate-800 bg-slate-950/50 p-3.5">
            <KeyRound className="mt-0.5 h-4 w-4 text-cyan-400" />
            <div>
              <p className="font-semibold text-white">Argon2id Hashing</p>
              <p className="mt-0.5 text-slate-400">
                Credentials verified using memory-hard Argon2id; password hashes are never
                returned to clients.
              </p>
            </div>
          </div>
          <div className="flex items-start gap-2.5 rounded-xl border border-slate-800 bg-slate-950/50 p-3.5">
            <ShieldCheck className="mt-0.5 h-4 w-4 text-emerald-400" />
            <div>
              <p className="font-semibold text-white">HTTP-Only Session + CSRF</p>
              <p className="mt-0.5 text-slate-400">
                Session state is stored server-side in MongoDB with session ID regeneration
                on login and synchronizer CSRF tokens.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
