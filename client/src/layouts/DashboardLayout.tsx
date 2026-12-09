import { useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  FileText,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Share2,
  ShieldAlert,
  UploadCloud,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { BrandLogo } from '../components/BrandLogo';

const navItems = [
  { to: '/dashboard', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/dashboard/documents', label: 'My Documents', icon: FileText },
  { to: '/dashboard/shared-with-me', label: 'Shared With Me', icon: Users },
  { to: '/dashboard/upload', label: 'Upload Document', icon: UploadCloud },
  { to: '/dashboard/shared-access', label: 'Shared Access', icon: Share2 },
  { to: '/dashboard/audit', label: 'Audit Trail', icon: History },
  { to: '/dashboard/profile', label: 'Profile', icon: UserCheck },
];

export function DashboardLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await logout();
      navigate('/login', { replace: true });
    } finally {
      setLoggingOut(false);
    }
  };

  const renderLinks = () => (
    <nav className="flex-1 space-y-1 px-3 py-4">
      {navItems.map((item) => {
        const Icon = item.icon;
        return (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            onClick={() => setSidebarOpen(false)}
            className={({ isActive }) =>
              `flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition ${
                isActive
                  ? 'bg-blue-600/20 text-cyan-300 ring-1 ring-cyan-500/30 shadow-sm'
                  : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-100'
              }`
            }
          >
            <Icon className="h-4 w-4 shrink-0" />
            <span>{item.label}</span>
          </NavLink>
        );
      })}

      {user?.role === 'ADMIN' && (
        <NavLink
          to="/dashboard/admin"
          onClick={() => setSidebarOpen(false)}
          className={({ isActive }) =>
            `mt-4 flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition ${
              isActive
                ? 'bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/30'
                : 'text-amber-400/80 hover:bg-amber-500/10 hover:text-amber-300'
            }`
          }
        >
          <ShieldAlert className="h-4 w-4 shrink-0" />
          <span>Admin Governance</span>
        </NavLink>
      )}
    </nav>
  );

  return (
    <div className="flex min-h-screen bg-[#060B14] text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-slate-800/80 bg-[#080F1D] lg:flex">
        <div className="flex h-16 items-center border-b border-slate-800/80 px-5">
          <BrandLogo to="/dashboard" />
        </div>
        {renderLinks()}
        <div className="border-t border-slate-800/80 p-3">
          <button
            type="button"
            onClick={handleLogout}
            disabled={loggingOut}
            className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium text-rose-400 transition hover:bg-rose-500/10 hover:text-rose-300 disabled:opacity-50"
          >
            <LogOut className="h-4 w-4" />
            <span>{loggingOut ? 'Signing Out...' : 'Logout'}</span>
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
            onClick={() => setSidebarOpen(false)}
          />
          <aside className="relative z-50 flex w-72 flex-col border-r border-slate-800 bg-[#080F1D]">
            <div className="flex h-16 items-center justify-between border-b border-slate-800 px-5">
              <BrandLogo to="/dashboard" />
              <button
                type="button"
                onClick={() => setSidebarOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {renderLinks()}
            <div className="border-t border-slate-800 p-3">
              <button
                type="button"
                onClick={handleLogout}
                disabled={loggingOut}
                className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium text-rose-400 transition hover:bg-rose-500/10"
              >
                <LogOut className="h-4 w-4" />
                <span>{loggingOut ? 'Signing Out...' : 'Logout'}</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-16 items-center justify-between border-b border-slate-800/80 bg-[#080F1D]/80 px-4 backdrop-blur-md sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="rounded-lg border border-slate-800 bg-slate-900 p-2 text-slate-300 hover:bg-slate-800 lg:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="hidden items-center gap-2 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-300 sm:inline-flex">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              Server-Enforced Session &amp; Policy Active
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="text-right">
              <p className="text-sm font-semibold text-white">{user?.fullName}</p>
              <p className="font-mono text-xs text-slate-400">{user?.email}</p>
            </div>
            <span
              className={`rounded-lg px-2.5 py-1 font-mono text-[11px] font-semibold uppercase tracking-wider ${
                user?.role === 'ADMIN'
                  ? 'border border-amber-500/40 bg-amber-500/15 text-amber-300'
                  : 'border border-blue-500/30 bg-blue-500/15 text-cyan-300'
              }`}
            >
              {user?.role}
            </span>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
          <div key={location.pathname} className="tv-page-enter mx-auto max-w-7xl">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
