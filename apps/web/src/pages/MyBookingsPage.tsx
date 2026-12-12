import { CATEGORY_LABELS, formatCurrencyCents } from '@seatharbor/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Calendar, MapPin, Ticket } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { formatEventDate } from '../components/events/EventCard';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Dialog } from '../components/ui/Dialog';
import { EmptyState, ErrorState, PaginationControls } from '../components/ui/States';
import { useToast } from '../components/ui/Toast';
import { ApiClientError, apiRequest } from '../lib/api';
import type { BookingItem, PaginatedResponse } from '../lib/types';

export function MyBookingsPage() {
  const queryClient = useQueryClient();
  const { pushToast } = useToast();
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [cancelTarget, setCancelTarget] = useState<BookingItem | null>(null);
  const [cancelError, setCancelError] = useState<string | null>(null);

  const bookingsQuery = useQuery({
    queryKey: ['myBookings', page, statusFilter],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page), limit: '10' });
      if (statusFilter) params.set('status', statusFilter);
      return apiRequest<PaginatedResponse<BookingItem>>(`/bookings/me?${params.toString()}`);
    },
  });

  const cancelMutation = useMutation({
    mutationFn: (bookingId: string) =>
      apiRequest<BookingItem>(`/bookings/${bookingId}/cancel`, { method: 'POST' }),
    onSuccess: (updated) => {
      setCancelError(null);
      setCancelTarget(null);
      if (bookingsQuery.data?.items.length === 1 && page > 1) {
        setPage((p) => p - 1);
      }
      void queryClient.invalidateQueries({ queryKey: ['myBookings'] });
      void queryClient.invalidateQueries({ queryKey: ['events'] });
      void queryClient.invalidateQueries({ queryKey: ['event', updated.eventId] });
      pushToast(`Booking ${updated.bookingReference} cancelled and seats restored.`, 'success');
    },
    onError: (err) => {
      const message = err instanceof ApiClientError ? err.message : 'Unable to cancel booking.';
      setCancelError(message);
      pushToast(message, 'error');
    },
  });

  const emptyStateCopy =
    statusFilter === 'CANCELLED'
      ? {
          title: 'No cancelled bookings',
          description: 'You have not cancelled any reservations.',
        }
      : statusFilter === 'CONFIRMED'
        ? {
            title: 'No confirmed bookings',
            description: 'You do not have any currently confirmed passes.',
          }
        : {
            title: 'No bookings yet',
            description:
              'Browse upcoming concerts, conferences, sports, and theatre to reserve seats.',
          };

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-serif text-3xl font-normal text-[#111318] sm:text-4xl">
            My Bookings
          </h1>
          <p className="mt-1.5 text-sm text-[#5C626E]">
            Confirmed and cancelled passes with immutable original purchase pricing.
          </p>
        </div>

        <div>
          <label htmlFor="booking-status-filter" className="sr-only">
            Filter by booking status
          </label>
          <select
            id="booking-status-filter"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="h-10 rounded-xl border border-[#E5E4DF] bg-white px-3 text-sm"
          >
            <option value="">All statuses</option>
            <option value="CONFIRMED">Confirmed</option>
            <option value="CANCELLED">Cancelled</option>
          </select>
        </div>
      </div>

      <div className="mt-8 space-y-4">
        {bookingsQuery.isLoading ? (
          <div className="space-y-4">
            {Array.from({ length: 3 }, (_, i) => (
              <div
                key={i}
                className="h-36 animate-pulse rounded-2xl border border-[#E5E4DF] bg-white"
              />
            ))}
          </div>
        ) : bookingsQuery.isError ? (
          <ErrorState
            message="Failed to load your bookings."
            onRetry={() => void bookingsQuery.refetch()}
          />
        ) : !bookingsQuery.data?.items.length ? (
          <EmptyState
            title={emptyStateCopy.title}
            description={emptyStateCopy.description}
            action={
              statusFilter ? (
                <Button
                  variant="outline"
                  onClick={() => {
                    setStatusFilter('');
                    setPage(1);
                  }}
                >
                  Show all statuses
                </Button>
              ) : (
                <Link
                  to="/events"
                  className="inline-flex min-h-[42px] items-center rounded-lg bg-[#1D4ED8] px-4 text-sm font-medium text-white"
                >
                  Explore Events
                </Link>
              )
            }
          />
        ) : (
          <>
            {bookingsQuery.data.items.map((booking) => (
              <article
                key={booking.id}
                className="flex flex-col justify-between gap-5 rounded-2xl border border-[#E5E4DF] bg-white p-6 sm:flex-row sm:items-center"
              >
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-[#111318]">
                      {booking.bookingReference}
                    </span>
                    <Badge tone={booking.status === 'CONFIRMED' ? 'success' : 'danger'}>
                      {booking.status}
                    </Badge>
                    {booking.event.status === 'CANCELLED' && (
                      <Badge tone="danger">Event Cancelled</Badge>
                    )}
                    <Badge tone="neutral">{CATEGORY_LABELS[booking.event.category]}</Badge>
                  </div>

                  <h2 className="text-lg font-semibold text-[#111318]">
                    <Link to={`/events/${booking.event.id}`} className="hover:text-[#1D4ED8]">
                      {booking.event.name}
                    </Link>
                  </h2>

                  {booking.event.status === 'CANCELLED' && (
                    <p role="note" className="text-xs font-medium text-[#B91C1C]">
                      Organizer cancelled this event. Cancel your reservation if you wish to release
                      your pass.
                    </p>
                  )}

                  <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-[#5C626E]">
                    <span className="inline-flex items-center gap-1.5">
                      <Calendar className="h-4 w-4" aria-hidden="true" />
                      {formatEventDate(booking.event.startsAt)}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <MapPin className="h-4 w-4" aria-hidden="true" />
                      {booking.event.venue}
                    </span>
                  </div>

                  <p className="text-xs text-[#5C626E] tabular-nums">
                    Booked on {formatEventDate(booking.bookedAt)} · Unit price at booking:{' '}
                    <strong className="text-[#111318]">
                      {formatCurrencyCents(booking.unitPriceCents, booking.currency)}
                    </strong>
                    {booking.cancelledAt &&
                      ` · Cancelled on ${formatEventDate(booking.cancelledAt)}`}
                  </p>
                </div>

                <div className="flex shrink-0 flex-col items-start gap-3 sm:items-end">
                  <div className="sm:text-right">
                    <p className="text-xs text-[#5C626E] tabular-nums">
                      {booking.ticketCount} {booking.ticketCount === 1 ? 'ticket' : 'tickets'}
                    </p>
                    <p className="text-xl font-semibold text-[#111318] tabular-nums">
                      {formatCurrencyCents(booking.totalPriceCents, booking.currency)}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      to={`/tickets/${booking.bookingReference}`}
                      state={{ from: '/bookings' }}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#E5E4DF] px-3 text-sm font-medium text-[#111318] hover:bg-[#F3F2EE]"
                    >
                      <Ticket className="h-4 w-4" aria-hidden="true" />
                      Digital Ticket
                    </Link>

                    {booking.canCancel && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="border-[#FECACA] text-[#B91C1C] hover:bg-[#FEF2F2]"
                        onClick={() => {
                          setCancelError(null);
                          setCancelTarget(booking);
                        }}
                      >
                        Cancel
                      </Button>
                    )}
                  </div>
                </div>
              </article>
            ))}

            <PaginationControls
              page={bookingsQuery.data.meta.page}
              totalPages={bookingsQuery.data.meta.totalPages}
              onPageChange={setPage}
            />
          </>
        )}
      </div>

      <Dialog
        open={Boolean(cancelTarget)}
        onClose={() => {
          if (!cancelMutation.isPending) {
            setCancelError(null);
            setCancelTarget(null);
          }
        }}
        title="Cancel Booking"
        description={
          cancelTarget
            ? `Cancel ${cancelTarget.ticketCount} ticket(s) for ${cancelTarget.event.name}?`
            : undefined
        }
      >
        <p className="text-sm text-[#5C626E]">
          Cancelling marks booking{' '}
          <span className="font-mono font-medium text-[#111318]">
            {cancelTarget?.bookingReference}
          </span>{' '}
          as cancelled and immediately restores those seats to event inventory.
        </p>

        {cancelError && (
          <p
            role="alert"
            className="mt-4 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-sm text-[#B91C1C]"
          >
            {cancelError}
          </p>
        )}

        <div className="mt-6 flex justify-end gap-2">
          <Button
            variant="outline"
            disabled={cancelMutation.isPending}
            onClick={() => {
              setCancelError(null);
              setCancelTarget(null);
            }}
          >
            Keep Booking
          </Button>
          <Button
            variant="danger"
            isLoading={cancelMutation.isPending}
            disabled={cancelMutation.isPending}
            onClick={() => cancelTarget && cancelMutation.mutate(cancelTarget.id)}
          >
            Confirm Cancellation
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
