import { Bookmark, Compass, LogOut, Menu, Shield, Ticket, User, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { Button } from './ui/Button';

export function Navbar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileOpen(false);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [mobileOpen]);

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
      isActive
        ? 'bg-[#111318] text-white'
        : 'text-[#4B515D] hover:bg-[#F3F2EE] hover:text-[#111318]'
    }`;

  const handleLogout = () => {
    logout();
    setMobileOpen(false);
    navigate('/');
  };

  return (
    <header className="sticky top-0 z-40 border-b border-[#E5E4DF] bg-[#FAF9F6]/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <Link
          to="/"
          className="inline-flex items-center gap-2.5 text-lg font-semibold tracking-tight text-[#111318]"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#111318] text-white">
            <Ticket className="h-4 w-4" aria-hidden="true" />
          </span>
          <span>SeatHarbor</span>
        </Link>

        <nav aria-label="Main navigation" className="hidden items-center gap-1 md:flex">
          <NavLink
            to="/events"
            className={navLinkClass}
            onClick={() => window.dispatchEvent(new Event('seatharbor:reset-discover'))}
          >
            <Compass className="h-4 w-4" aria-hidden="true" />
            Discover
          </NavLink>
          {user && (
            <>
              <NavLink to="/bookings" className={navLinkClass}>
                <Ticket className="h-4 w-4" aria-hidden="true" />
                My Bookings
              </NavLink>
              <NavLink to="/saved" className={navLinkClass}>
                <Bookmark className="h-4 w-4" aria-hidden="true" />
                Saved
              </NavLink>
              <NavLink to="/profile" className={navLinkClass}>
                <User className="h-4 w-4" aria-hidden="true" />
                Profile
              </NavLink>
            </>
          )}
          {user?.role === 'ADMIN' && (
            <NavLink to="/admin" className={navLinkClass}>
              <Shield className="h-4 w-4" aria-hidden="true" />
              Admin
            </NavLink>
          )}
        </nav>

        <div className="hidden items-center gap-2.5 md:flex">
          {user ? (
            <>
              <span className="text-xs text-[#5C626E]">
                Signed in as <strong className="text-[#111318]">{user.name}</strong>
              </span>
              <Button variant="outline" size="sm" onClick={handleLogout}>
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                Sign out
              </Button>
            </>
          ) : (
            <>
              <Link
                to="/login"
                className="inline-flex min-h-[38px] items-center rounded-lg px-3.5 text-sm font-medium text-[#111318] hover:bg-[#F3F2EE]"
              >
                Sign in
              </Link>
              <Link
                to="/register"
                className="inline-flex min-h-[38px] items-center rounded-lg bg-[#1D4ED8] px-4 text-sm font-medium text-white hover:bg-[#1E40AF]"
              >
                Create account
              </Link>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          aria-expanded={mobileOpen}
          aria-controls="mobile-nav"
          aria-label="Toggle navigation menu"
          className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-[#E5E4DF] bg-white text-[#111318] md:hidden cursor-pointer"
        >
          {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {mobileOpen && (
        <nav
          id="mobile-nav"
          aria-label="Mobile navigation"
          className="border-t border-[#E5E4DF] bg-white px-4 py-4 md:hidden"
        >
          <div className="flex flex-col gap-1.5">
            <NavLink
              to="/events"
              className={navLinkClass}
              onClick={() => {
                setMobileOpen(false);
                window.dispatchEvent(new Event('seatharbor:reset-discover'));
              }}
            >
              Discover Events
            </NavLink>
            {user && (
              <>
                <NavLink
                  to="/bookings"
                  className={navLinkClass}
                  onClick={() => setMobileOpen(false)}
                >
                  My Bookings
                </NavLink>
                <NavLink to="/saved" className={navLinkClass} onClick={() => setMobileOpen(false)}>
                  Saved Events
                </NavLink>
                <NavLink
                  to="/profile"
                  className={navLinkClass}
                  onClick={() => setMobileOpen(false)}
                >
                  Profile
                </NavLink>
              </>
            )}
            {user?.role === 'ADMIN' && (
              <NavLink to="/admin" className={navLinkClass} onClick={() => setMobileOpen(false)}>
                Admin Console
              </NavLink>
            )}
            <div className="mt-3 flex flex-col gap-2 border-t border-[#E5E4DF] pt-3">
              {user ? (
                <Button variant="outline" onClick={handleLogout}>
                  Sign out ({user.name})
                </Button>
              ) : (
                <>
                  <Link
                    to="/login"
                    onClick={() => setMobileOpen(false)}
                    className="inline-flex min-h-[42px] items-center justify-center rounded-lg border border-[#E5E4DF] text-sm font-medium text-[#111318]"
                  >
                    Sign in
                  </Link>
                  <Link
                    to="/register"
                    onClick={() => setMobileOpen(false)}
                    className="inline-flex min-h-[42px] items-center justify-center rounded-lg bg-[#1D4ED8] text-sm font-medium text-white"
                  >
                    Create account
                  </Link>
                </>
              )}
            </div>
          </div>
        </nav>
      )}
    </header>
  );
}
