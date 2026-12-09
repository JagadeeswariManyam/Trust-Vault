import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  Database,
  Eye,
  FileCheck2,
  History,
  KeyRound,
  Lock,
  Server,
  ShieldAlert,
  ShieldCheck,
  Zap,
} from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import { SecurityShield3D } from '../components/SecurityShield3D';
import { useAuth } from '../hooks/useAuth';

export function LandingPage() {
  const { user } = useAuth();

  return (
    <div className="min-h-screen bg-[#060B14] text-slate-100 tv-grid-bg">
      {/* Header Navigation */}
      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#060B14]/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <BrandLogo to="/" />
          <nav className="hidden items-center gap-7 text-sm font-medium text-slate-300 md:flex">
            <a href="#highlights" className="transition hover:text-cyan-400">
              Security Highlights
            </a>
            <a href="#how-it-works" className="transition hover:text-cyan-400">
              How It Works
            </a>
            <a href="#architecture" className="transition hover:text-cyan-400">
              Architecture
            </a>
          </nav>
          <div className="flex items-center gap-3">
            {user ? (
              <Link
                to="/dashboard"
                className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-lg shadow-blue-600/25 transition hover:bg-blue-500"
              >
                Open Vault
                <ArrowRight className="h-4 w-4" />
              </Link>
            ) : (
              <>
                <Link
                  to="/login"
                  className="rounded-xl border border-slate-700/80 bg-slate-900/70 px-4 py-2 text-sm font-medium text-slate-200 transition hover:border-slate-600 hover:bg-slate-800"
                >
                  Sign In
                </Link>
                <Link
                  to="/register"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-blue-600 to-cyan-500 px-4 py-2 text-sm font-semibold text-white shadow-lg shadow-blue-600/25 transition hover:brightness-110"
                >
                  Get Started
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative overflow-hidden py-16 sm:py-24">
        <div className="mx-auto grid max-w-7xl items-center gap-12 px-4 sm:px-6 lg:grid-cols-12 lg:px-8">
          <div className="lg:col-span-7">
            <div className="inline-flex items-center gap-2 rounded-full border border-cyan-500/30 bg-cyan-500/10 px-3.5 py-1.5 text-xs font-semibold tracking-wide text-cyan-300">
              <ShieldCheck className="h-4 w-4" />
              Server-Enforced Authorization &amp; Hash-Chained Audit Ledger
            </div>
            <h1 className="mt-6 text-4xl font-bold tracking-tight text-white sm:text-5xl lg:text-6xl">
              Your Documents.{' '}
              <span className="bg-gradient-to-r from-blue-400 via-cyan-300 to-blue-500 bg-clip-text text-transparent">
                Your Control.
              </span>{' '}
              Your Security.
            </h1>
            <p className="mt-6 max-w-2xl text-base leading-relaxed text-slate-300 sm:text-lg">
              TrustVault enforces document confidentiality at the API boundary. Every view,
              download, permission change, and revocation is validated live against database
              policy—eliminating direct storage links, stale caches, and silent audit tampering.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-4">
              <Link
                to={user ? '/dashboard' : '/register'}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-cyan-500 px-6 py-3.5 text-sm font-semibold text-white shadow-xl shadow-blue-600/25 transition hover:brightness-110"
              >
                {user ? 'Go to Dashboard' : 'Get Started'}
                <ArrowRight className="h-4 w-4" />
              </Link>
              {!user && (
                <Link
                  to="/login"
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900/80 px-6 py-3.5 text-sm font-semibold text-slate-200 transition hover:border-cyan-500/40 hover:bg-slate-800"
                >
                  Sign In
                </Link>
              )}
            </div>

            <div className="mt-10 grid grid-cols-2 gap-4 sm:grid-cols-3">
              {[
                { label: 'Default Visibility', value: 'Private Bucket' },
                { label: 'Revocation Latency', value: 'Immediate (0 Cache)' },
                { label: 'Audit Integrity', value: 'SHA-256 Chain' },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="rounded-xl border border-slate-800/80 bg-slate-900/50 px-4 py-3"
                >
                  <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                    {stat.label}
                  </p>
                  <p className="mt-1 font-mono text-sm font-semibold text-cyan-300">
                    {stat.value}
                  </p>
                </div>
              ))}
            </div>
          </div>

          {/* 3D Animated Security Shield + Architectural Enforcement Blueprint */}
          <div className="space-y-6 lg:col-span-5">
            <SecurityShield3D />
            <div className="tv-glass tv-glass-hover rounded-2xl p-6 shadow-2xl">
              <div className="flex items-center justify-between border-b border-slate-800 pb-4">
                <span className="font-mono text-xs font-semibold uppercase tracking-wider text-cyan-400">
                  Policy Enforcement Pipeline
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-0.5 font-mono text-[11px] text-emerald-300">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                  Zero Trust
                </span>
              </div>

              <div className="mt-5 space-y-3.5">
                {[
                  {
                    step: '01',
                    title: 'Session + CSRF Verification',
                    desc: 'HTTP-only server session & synchronizer token checked before route entry.',
                    color: 'text-blue-400',
                  },
                  {
                    step: '02',
                    title: 'Centralized Authorization Gate',
                    desc: 'Live MongoDB Document & DocumentShare query enforces VIEW vs DOWNLOAD.',
                    color: 'text-cyan-400',
                  },
                  {
                    step: '03',
                    title: 'Private Storage Streaming',
                    desc: 'Backend fetches random object key via service role—zero public/signed URLs.',
                    color: 'text-emerald-400',
                  },
                  {
                    step: '04',
                    title: 'Atomic SHA-256 Audit Append',
                    desc: 'MongoDB transaction chains eventHash = SHA256(prevHash + canonicalEvent).',
                    color: 'text-indigo-400',
                  },
                ].map((item) => (
                  <div
                    key={item.step}
                    className="flex gap-3.5 rounded-xl border border-slate-800/80 bg-slate-950/60 p-3.5"
                  >
                    <span className={`font-mono text-xs font-bold ${item.color}`}>
                      {item.step}
                    </span>
                    <div>
                      <p className="text-sm font-semibold text-white">{item.title}</p>
                      <p className="mt-0.5 text-xs leading-relaxed text-slate-400">
                        {item.desc}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Security Highlights */}
      <section id="highlights" className="border-t border-slate-800/70 py-16 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <h2 className="text-2xl font-bold text-white sm:text-3xl">
              Engineered for Hard Security Guarantees
            </h2>
            <p className="mt-3 text-sm text-slate-400 sm:text-base">
              Every guarantee is backed by server-side enforcement and verified by automated
              security integration tests.
            </p>
          </div>

          <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {[
              {
                icon: Lock,
                title: 'Zero unauthorized access.',
                desc: 'Every uploaded document is private by default. Guessed IDs, altered URLs, and direct API calls without an active share return HTTP 403.',
              },
              {
                icon: Zap,
                title: 'Instant access revocation.',
                desc: 'Revoking a recipient updates MongoDB immediately with zero permission caching and no-store streaming headers—previous links stop working at once.',
              },
              {
                icon: Eye,
                title: 'Permission-based sharing.',
                desc: 'Separate VIEW and DOWNLOAD policies enforced on distinct endpoints. VIEW recipients are strictly blocked from /download with HTTP 403.',
              },
              {
                icon: History,
                title: 'Tamper-evident audit history.',
                desc: 'Append-only logs chained with SHA-256 inside ACID transactions detect deleted rows, modified fields, sequence gaps, or broken links.',
              },
            ].map((card) => {
              const Icon = card.icon;
              return (
                <div
                  key={card.title}
                  className="tv-glass rounded-2xl p-6 transition hover:border-cyan-500/35"
                >
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-600/15 text-cyan-400 ring-1 ring-cyan-500/30">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="mt-4 text-base font-semibold text-white">{card.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-400">{card.desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section
        id="how-it-works"
        className="border-t border-slate-800/70 bg-[#080F1D]/60 py-16 sm:py-20"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <h2 className="text-2xl font-bold text-white sm:text-3xl">How It Works</h2>
          <p className="mt-3 max-w-2xl text-sm text-slate-400 sm:text-base">
            From encrypted upload to immediate revocation, every state transition is validated
            and cryptographically recorded.
          </p>

          <div className="mt-10 grid gap-6 md:grid-cols-2 lg:grid-cols-4">
            {[
              {
                num: '1',
                title: 'Upload & Inspect',
                desc: 'Files undergo extension, MIME, and binary magic-byte validation, SHA-256 checksum hashing, and private bucket storage under random keys.',
              },
              {
                num: '2',
                title: 'Share Precisely',
                desc: 'Owners search registered users by email and grant either VIEW or DOWNLOAD access. Only owners or admins can modify sharing.',
              },
              {
                num: '3',
                title: 'Stream Through Proxy',
                desc: 'Authorized requests stream directly through the authenticated backend after real-time permission checks—never exposing storage URLs.',
              },
              {
                num: '4',
                title: 'Revoke & Verify',
                desc: 'One click invalidates recipient access instantaneously while owners and admins inspect the immutable, hash-chained audit trail.',
              },
            ].map((step) => (
              <div
                key={step.num}
                className="rounded-2xl border border-slate-800/90 bg-slate-950/60 p-6"
              >
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-cyan-500/15 font-mono text-sm font-bold text-cyan-300 ring-1 ring-cyan-500/30">
                  {step.num}
                </div>
                <h3 className="mt-4 text-base font-semibold text-white">{step.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-400">{step.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Security Architecture Overview */}
      <section id="architecture" className="border-t border-slate-800/70 py-16 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid gap-10 lg:grid-cols-2 lg:items-center">
            <div>
              <h2 className="text-2xl font-bold text-white sm:text-3xl">
                Defense-in-Depth Architecture
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-slate-400 sm:text-base">
                Security controls are enforced independently of the React interface so direct
                HTTP clients and modified browser requests face identical protections.
              </p>

              <ul className="mt-6 space-y-3.5 text-sm text-slate-300">
                {[
                  'Argon2id password hashing with timing-mitigated credential checks',
                  'Server-side sessions in MongoDB with session ID regeneration on login',
                  'Session-bound CSRF synchronizer tokens on every state-changing route',
                  'Private Supabase Storage bucket accessed solely by backend service role',
                  'Strict rate limiting, Helmet headers, Zod input validation, and no-store responses',
                ].map((item) => (
                  <li key={item} className="flex items-start gap-2.5">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              {[
                {
                  icon: KeyRound,
                  title: 'Auth & Sessions',
                  detail: 'express-session + connect-mongo, HTTP-only cookies, Argon2id',
                },
                {
                  icon: Server,
                  title: 'Central Policy Engine',
                  detail: 'authorizeDocumentAccess() gates VIEW, DOWNLOAD, SHARE, REVOKE, DELETE',
                },
                {
                  icon: Database,
                  title: 'ACID Audit Chain',
                  detail: 'MongoDB transactions link AuditHead + AuditLog via SHA-256',
                },
                {
                  icon: FileCheck2,
                  title: 'Magic-Byte Screening',
                  detail: 'Inspects file signatures and rejects spoofed executables or scripts',
                },
              ].map((box) => {
                const Icon = box.icon;
                return (
                  <div
                    key={box.title}
                    className="tv-glass rounded-2xl p-5"
                  >
                    <Icon className="h-5 w-5 text-cyan-400" />
                    <h3 className="mt-3 text-sm font-semibold text-white">{box.title}</h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                      {box.detail}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="mt-10 flex items-start gap-3 rounded-2xl border border-amber-500/25 bg-amber-500/5 p-5 text-xs leading-relaxed text-amber-200/90">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
            <div>
              <strong className="font-semibold text-amber-300">
                Security Scope Disclosure:
              </strong>{' '}
              TrustVault strictly enforces VIEW vs DOWNLOAD permissions at the server API layer
              (returning HTTP 403 on unauthorized download endpoints). As with any browser-based
              application, client-side screen capture cannot be prevented once pixels are rendered
              to a viewer, and SHA-256 hash chaining detects tampering without replacing external
              anchoring against a privileged database administrator.
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-slate-800/80 bg-[#050912] py-8">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-4 text-xs text-slate-500 sm:flex-row sm:px-6 lg:px-8">
          <BrandLogo to="/" />
          <p>
            TrustVault Secure Document Sharing System &middot; Server-Enforced Zero-Trust
            Architecture
          </p>
        </div>
      </footer>
    </div>
  );
}
