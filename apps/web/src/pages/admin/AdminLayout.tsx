import { BarChart3, CalendarRange, ClipboardList, History } from 'lucide-react';
import { NavLink, Outlet } from 'react-router-dom';

export function AdminLayout() {
  const tabClass = ({ isActive }: { isActive: boolean }) =>
    `inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors ${
      isActive
        ? 'bg-[#111318] text-white'
        : 'text-[#5C626E] hover:bg-[#F3F2EE] hover:text-[#111318]'
    }`;

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E5E4DF] pb-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-[#1D4ED8]">
            Operations Console
          </p>
          <h1 className="mt-1 font-serif text-3xl font-normal text-[#111318]">
            SeatHarbor Administration
          </h1>
        </div>

        <nav aria-label="Admin sections" className="flex flex-wrap gap-1.5">
          <NavLink to="/admin" end className={tabClass}>
            <BarChart3 className="h-4 w-4" aria-hidden="true" />
            Overview
          </NavLink>
          <NavLink to="/admin/events" className={tabClass}>
            <CalendarRange className="h-4 w-4" aria-hidden="true" />
            Events & Inventory
          </NavLink>
          <NavLink to="/admin/bookings" className={tabClass}>
            <ClipboardList className="h-4 w-4" aria-hidden="true" />
            Bookings
          </NavLink>
          <NavLink to="/admin/audit" className={tabClass}>
            <History className="h-4 w-4" aria-hidden="true" />
            Audit Log
          </NavLink>
        </nav>
      </div>

      <div className="mt-8">
        <Outlet />
      </div>
    </div>
  );
}
