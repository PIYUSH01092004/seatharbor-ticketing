import { formatCurrencyCents } from '@seatharbor/shared';
import { useQuery } from '@tanstack/react-query';
import { Download, Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { formatEventDate } from '../../components/events/EventCard';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { EmptyState, ErrorState, PaginationControls } from '../../components/ui/States';
import { useToast } from '../../components/ui/Toast';
import { apiRequest, buildApiUrl, getStoredToken } from '../../lib/api';
import type { BookingItem, PaginatedResponse } from '../../lib/types';

export function AdminBookingsPage() {
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [exporting, setExporting] = useState(false);
  const { pushToast } = useToast();

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(searchInput.trim());
      setPage(1);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const bookingsQuery = useQuery({
    queryKey: ['admin', 'bookings', page, statusFilter, debouncedQuery],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page), limit: '20' });
      if (statusFilter) params.set('status', statusFilter);
      if (debouncedQuery) params.set('q', debouncedQuery);
      return apiRequest<PaginatedResponse<BookingItem>>(`/admin/bookings?${params.toString()}`);
    },
  });

  const handleExportCsv = async () => {
    setExporting(true);
    try {
      const token = getStoredToken();
      const response = await fetch(buildApiUrl('/admin/export/bookings.csv'), {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!response.ok) {
        let message = `Failed to export bookings CSV (${response.status}).`;
        try {
          const payload = (await response.json()) as { message?: string };
          if (payload?.message) message = payload.message;
        } catch {
          // Ignore non-JSON error body
        }
        throw new Error(message);
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'seatharbor-bookings.csv';
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      pushToast('Bookings CSV exported.', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to export bookings CSV.', 'error');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-[#111318]">Bookings Ledger</h2>
          <p className="text-sm text-[#5C626E]">
            All customer reservations with snapshot purchase pricing and ticket references.
          </p>
        </div>

        <Button variant="outline" isLoading={exporting} onClick={() => void handleExportCsv()}>
          <Download className="h-4 w-4" aria-hidden="true" />
          Export CSV
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-[#E5E4DF] bg-white p-4">
        <div className="relative min-w-[220px] flex-1">
          <label htmlFor="admin-bookings-search" className="sr-only">
            Search bookings by reference, customer, or event
          </label>
          <Search
            className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#5C626E]"
            aria-hidden="true"
          />
          <input
            id="admin-bookings-search"
            type="search"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search reference, customer, or event…"
            className="h-10 w-full rounded-lg border border-[#E5E4DF] pr-3 pl-9 text-sm"
          />
        </div>

        <div>
          <label htmlFor="admin-bookings-status" className="sr-only">
            Filter by booking status
          </label>
          <select
            id="admin-bookings-status"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="h-10 rounded-lg border border-[#E5E4DF] bg-white px-3 text-sm"
          >
            <option value="">All statuses</option>
            <option value="CONFIRMED">Confirmed</option>
            <option value="CANCELLED">Cancelled</option>
          </select>
        </div>
      </div>

      {bookingsQuery.isLoading ? (
        <div className="h-64 animate-pulse rounded-2xl border border-[#E5E4DF] bg-white" />
      ) : bookingsQuery.isError ? (
        <ErrorState
          message="Could not fetch bookings ledger."
          onRetry={() => void bookingsQuery.refetch()}
        />
      ) : !bookingsQuery.data?.items.length ? (
        <EmptyState
          title={statusFilter || debouncedQuery ? 'No matching bookings' : 'No bookings placed yet'}
          description={
            statusFilter || debouncedQuery
              ? 'No bookings matched your active filter criteria.'
              : 'Customer bookings will appear here once tickets are reserved.'
          }
          action={
            statusFilter || debouncedQuery ? (
              <Button
                variant="outline"
                onClick={() => {
                  setStatusFilter('');
                  setSearchInput('');
                  setDebouncedQuery('');
                  setPage(1);
                }}
              >
                Clear filters
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-[#E5E4DF] bg-white">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] text-left text-sm">
              <thead className="border-b border-[#E5E4DF] bg-[#FAF9F6] text-xs uppercase tracking-wider text-[#5C626E]">
                <tr>
                  <th className="px-4 py-3 font-medium">Reference</th>
                  <th className="px-4 py-3 font-medium">Holder</th>
                  <th className="px-4 py-3 font-medium">Event</th>
                  <th className="px-4 py-3 font-medium">Qty</th>
                  <th className="px-4 py-3 font-medium">Total</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Booked At</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0EFEA]">
                {bookingsQuery.data.items.map((b) => (
                  <tr key={b.id} className="hover:bg-[#FAF9F6]/60">
                    <td className="px-4 py-3.5 font-mono text-xs font-semibold">
                      <Link
                        to={`/tickets/${b.bookingReference}`}
                        state={{ from: '/admin/bookings' }}
                        className="text-[#1D4ED8] hover:underline"
                      >
                        {b.bookingReference}
                      </Link>
                    </td>
                    <td className="px-4 py-3.5">
                      <p className="font-medium text-[#111318]">{b.holder?.name ?? 'User'}</p>
                      <p className="text-xs text-[#5C626E]">{b.holder?.email ?? b.userId}</p>
                    </td>
                    <td className="px-4 py-3.5">
                      <p className="font-medium text-[#111318]">{b.event.name}</p>
                      <p className="font-mono text-xs text-[#5C626E]">{b.event.eventCode}</p>
                    </td>
                    <td className="px-4 py-3.5 tabular-nums">{b.ticketCount}</td>
                    <td className="px-4 py-3.5 font-medium tabular-nums">
                      {formatCurrencyCents(b.totalPriceCents, b.currency)}
                    </td>
                    <td className="px-4 py-3.5">
                      <Badge tone={b.status === 'CONFIRMED' ? 'success' : 'danger'}>
                        {b.status}
                      </Badge>
                    </td>
                    <td className="px-4 py-3.5 text-xs text-[#5C626E]">
                      {formatEventDate(b.bookedAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="px-4 pb-4">
            <PaginationControls
              page={bookingsQuery.data.meta.page}
              totalPages={bookingsQuery.data.meta.totalPages}
              onPageChange={setPage}
            />
          </div>
        </div>
      )}
    </div>
  );
}
