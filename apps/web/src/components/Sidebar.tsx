import { NavLink, useNavigate } from 'react-router-dom';
import { BookOpen, LayoutDashboard, FlipHorizontal, GraduationCap, LogOut, Zap } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';

interface NavLinkState {
  isActive: boolean;
}

const NAV_ITEMS = [
  { to: '/vocab',  icon: LayoutDashboard, label: 'Từ vựng' },
  { to: '/review', icon: FlipHorizontal,  label: 'Ôn tập'  },
  { to: '/test',   icon: GraduationCap,   label: 'Kiểm tra' },
  { to: '/sprint', icon: Zap,             label: 'Cấp tốc', badge: true },
];

export function Sidebar() {
  const { signOut, user } = useAuth();
  const navigate = useNavigate();

  const handleSignOut = async () => {
    await signOut();
    navigate('/auth');
  };

  return (
    <aside className="fixed bottom-0 left-0 right-0 z-40 h-16 flex items-center bg-white border-t border-slate-200 shadow-sm md:inset-y-0 md:right-auto md:h-auto md:w-56 md:flex-col md:border-r md:border-t-0">
      {/* Logo */}
      <div className="hidden md:flex items-center gap-2.5 px-5 h-16 w-full border-b border-slate-100">
        <div className="w-8 h-8 rounded-xl bg-primary-500 flex items-center justify-center shadow-sm">
          <BookOpen className="w-4 h-4 text-white" strokeWidth={2.5} />
        </div>
        <span className="font-extrabold text-lg tracking-tight text-slate-900">
          Up<span className="text-primary-500">WORD</span>
        </span>
      </div>

      {/* Navigation */}
      <nav className="flex w-full items-stretch justify-around px-2 md:flex-1 md:flex-col md:justify-start md:gap-1 md:px-3 md:py-4 md:overflow-y-auto">
        {NAV_ITEMS.map(({ to, icon: Icon, label, badge }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }: NavLinkState) =>
              `flex min-w-20 flex-col items-center justify-center gap-1 rounded-xl px-2 py-1.5 text-xs font-medium transition-colors md:min-w-0 md:flex-row md:justify-start md:gap-3 md:px-3 md:py-2.5 md:text-sm ${
                isActive
                  ? 'bg-primary-50 text-primary-700'
                  : 'text-slate-500 hover:bg-slate-50 hover:text-slate-900'
              }`
            }
          >
            {({ isActive }: NavLinkState) => (
              <>
                <Icon className={`w-4.5 h-4.5 ${isActive ? 'text-primary-600' : 'text-slate-400'}`} strokeWidth={2} />
                {label}
                {badge && (
                  <span className="ml-auto hidden rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-700 md:inline-flex">
                    GO
                  </span>
                )}
              </>
            )}
          </NavLink>
        ))}
      </nav>

      <button
        type="button"
        onClick={handleSignOut}
        className="mr-2 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-400 hover:bg-rose-50 hover:text-rose-600 md:hidden"
        aria-label="Đăng xuất"
      >
        <LogOut className="h-4 w-4" />
      </button>

      {/* User / Sign out */}
      <div className="hidden md:block w-full px-3 py-4 border-t border-slate-100">
        <div className="mb-2 px-3 py-1"><p className="text-xs text-slate-400 font-medium truncate">{user?.email}</p></div>
        <button
          onClick={handleSignOut}
          className="flex items-center gap-3 w-full px-3 py-2.5 rounded-xl text-sm font-medium text-slate-500 hover:bg-rose-50 hover:text-rose-600 transition-all duration-150"
        >
          <LogOut className="w-4 h-4" strokeWidth={2} />
          Đăng xuất
        </button>
      </div>
    </aside>
  );
}
