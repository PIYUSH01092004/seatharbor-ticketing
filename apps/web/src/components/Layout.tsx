import { useEffect, useRef, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { Navbar } from './Navbar';

function resolveDocumentTitle(pathname: string): string {
  if (pathname === '/') return 'SeatHarbor — Event Discovery & Digital Ticketing';
  if (pathname === '/events') return 'Discover Events | SeatHarbor';
  if (pathname.startsWith('/events/')) return 'Event Details | SeatHarbor';
  if (pathname === '/bookings') return 'My Bookings | SeatHarbor';
  if (pathname === '/saved') return 'Saved Events | SeatHarbor';
  if (pathname === '/profile') return 'Account Profile | SeatHarbor';
  if (pathname === '/login') return 'Sign In | SeatHarbor';
  if (pathname === '/register') return 'Create Account | SeatHarbor';
  if (pathname.startsWith('/tickets/')) return 'Digital Ticket Pass | SeatHarbor';
  if (pathname.startsWith('/admin')) return 'Admin Console | SeatHarbor';
  return 'Page Not Found | SeatHarbor';
}

export function AppLayout({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const location = useLocation();
  const mainRef = useRef<HTMLElement>(null);

  useEffect(() => {
    document.title = resolveDocumentTitle(location.pathname);
    window.scrollTo(0, 0);
    mainRef.current?.focus({ preventScroll: true });
  }, [location.pathname]);

  return (
    <div className="flex min-h-screen flex-col bg-[#FAF9F6] text-[#111318]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-[#111318] focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-white"
      >
        Skip to main content
      </a>

      <Navbar />

      <main id="main-content" ref={mainRef} tabIndex={-1} className="flex-1 focus:outline-none">
        {children}
      </main>

      <footer className="border-t border-[#E5E4DF] bg-white py-10">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-6 px-4 sm:flex-row sm:items-center sm:px-6 lg:px-8">
          <div>
            <p className="text-sm font-semibold text-[#111318]">SeatHarbor</p>
            <p className="mt-1 text-xs text-[#5C626E]">
              Concurrency-safe event discovery and verifiable digital ticketing.
            </p>
          </div>
          <div className="flex flex-wrap gap-6 text-xs text-[#5C626E]">
            <Link
              to="/events"
              onClick={() => window.dispatchEvent(new Event('seatharbor:reset-discover'))}
              className="hover:text-[#111318]"
            >
              Upcoming Events
            </Link>
            <Link to="/bookings" className="hover:text-[#111318]">
              My Bookings
            </Link>
            {user ? (
              <Link to="/profile" className="hover:text-[#111318]">
                Account Profile
              </Link>
            ) : (
              <Link to="/login" className="hover:text-[#111318]">
                Sign In
              </Link>
            )}
          </div>
        </div>
      </footer>
    </div>
  );
}
