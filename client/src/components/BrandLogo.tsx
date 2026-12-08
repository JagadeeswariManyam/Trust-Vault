import { ShieldCheck } from 'lucide-react';
import { Link } from 'react-router-dom';

export function BrandLogo({ to = '/', compact = false }: { to?: string; compact?: boolean }) {
  return (
    <Link to={to} className="inline-flex items-center gap-2.5 group focus:outline-none">
      <div className="relative flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 to-cyan-500 shadow-lg shadow-blue-600/25 ring-1 ring-cyan-300/30 transition-transform group-hover:scale-105">
        <ShieldCheck className="h-5 w-5 text-white" />
      </div>
      {!compact && (
        <div className="flex flex-col leading-none">
          <span className="text-lg font-bold tracking-tight text-white">
            Trust<span className="text-cyan-400">Vault</span>
          </span>
          <span className="text-[10px] font-medium uppercase tracking-widest text-slate-400">
            Zero-Trust Sharing
          </span>
        </div>
      )}
    </Link>
  );
}
