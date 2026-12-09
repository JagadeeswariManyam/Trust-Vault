import { Lock, ShieldCheck } from 'lucide-react';

export function SecurityShield3D() {
  return (
    <div className="tv-shield-stage relative mx-auto flex h-72 w-72 items-center justify-center sm:h-80 sm:w-80">
      {/* Ambient radial glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-4 rounded-full bg-gradient-to-tr from-blue-600/25 via-cyan-400/15 to-indigo-500/20 blur-2xl"
      />

      {/* Outer orbital ring */}
      <div
        aria-hidden="true"
        className="tv-orbit-slow pointer-events-none absolute inset-2 rounded-full border border-dashed border-cyan-400/25"
      >
        <span className="absolute -top-1.5 left-1/2 h-3 w-3 -translate-x-1/2 rounded-full bg-cyan-400 shadow-[0_0_12px_rgba(34,211,238,0.85)]" />
      </div>

      {/* Inner counter-rotating ring */}
      <div
        aria-hidden="true"
        className="tv-orbit-reverse pointer-events-none absolute inset-8 rounded-full border border-blue-400/25"
      >
        <span className="absolute -bottom-1 left-1/2 h-2 w-2 -translate-x-1/2 rounded-full bg-blue-400 shadow-[0_0_10px_rgba(96,165,250,0.8)]" />
      </div>

      {/* 3D Floating Shield Assembly */}
      <div className="tv-shield-3d relative flex h-44 w-40 items-center justify-center">
        {/* Back depth plate */}
        <div
          aria-hidden="true"
          className="tv-shield-layer-back absolute inset-0 rounded-3xl border border-blue-500/20 bg-gradient-to-b from-blue-950/60 to-slate-950/80 shadow-2xl"
        />

        {/* Front glassmorphic shield card */}
        <div className="tv-shield-layer-front tv-glass relative flex h-full w-full flex-col items-center justify-center rounded-3xl p-5 shadow-[0_20px_50px_rgba(14,165,233,0.18)]">
          <div className="relative flex h-20 w-20 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-600/30 to-cyan-500/20 ring-1 ring-cyan-400/40">
            <ShieldCheck className="h-11 w-11 text-cyan-300 drop-shadow-[0_0_12px_rgba(34,211,238,0.5)]" />
            <span className="absolute -right-1.5 -top-1.5 flex h-6 w-6 items-center justify-center rounded-full border border-emerald-400/40 bg-emerald-500/20 text-emerald-300">
              <Lock className="h-3 w-3" />
            </span>
          </div>

          <span className="mt-3 font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-cyan-300">
            Zero-Trust Vault
          </span>
          <span className="mt-1 font-mono text-[10px] text-slate-400">
            Argon2id &middot; SHA-256
          </span>
        </div>
      </div>
    </div>
  );
}
