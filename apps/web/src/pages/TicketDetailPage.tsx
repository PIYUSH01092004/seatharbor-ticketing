import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, CheckCircle2 } from 'lucide-react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { DigitalTicketPass } from '../components/tickets/DigitalTicketPass';
import { Button } from '../components/ui/Button';
import { ErrorState } from '../components/ui/States';
import { useToast } from '../components/ui/Toast';
import { ApiClientError, apiRequest } from '../lib/api';
import { useAuth } from '../lib/auth';
import type { BookingItem } from '../lib/types';

export function TicketDetailPage() {
  const { reference } = useParams<{ reference: string }>();
  const location = useLocation();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { pushToast } = useToast();

  const returnTo =
    (location.state as { from?: string } | null)?.from ??
    (user?.role === 'ADMIN' ? '/admin/bookings' : '/bookings');
  const returnLabel = returnTo.startsWith('/admin')
    ? 'Back to Admin Bookings'
    : 'Back to My Bookings';

  const ticketQuery = useQuery({
    queryKey: ['ticket', reference],
    enabled: Boolean(reference && user),
    queryFn: () => apiRequest<BookingItem>(`/bookings/reference/${reference}`),
  });

  const checkInMutation = useMutation({
    mutationFn: () =>
      apiRequest<BookingItem>(`/bookings/reference/${reference}/check-in`, { method: 'POST' }),
    onSuccess: (updated) => {
      queryClient.setQueryData(['ticket', reference], updated);
      void queryClient.invalidateQueries({ queryKey: ['myBookings'] });
      void queryClient.invalidateQueries({ queryKey: ['admin'] });
      pushToast(`Ticket ${updated.bookingReference} checked in.`, 'success');
    },
    onError: (err) => {
      pushToast(err instanceof ApiClientError ? err.message : 'Check-in failed.', 'error');
    },
  });

  if (ticketQuery.isLoading) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
        <div className="h-72 animate-pulse rounded-3xl bg-[#EEEDE8]" />
      </div>
    );
  }

  if (ticketQuery.isError || !ticketQuery.data) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-12 sm:px-6">
        <ErrorState
          title="Ticket verification failed"
          message={
            ticketQuery.error instanceof ApiClientError
              ? ticketQuery.error.message
              : 'You are not authorized to view this ticket or the reference does not exist.'
          }
        />
        <div className="mt-6 text-center">
          <Link to={returnTo} className="text-sm font-medium text-[#1D4ED8] hover:underline">
            {returnLabel}
          </Link>
        </div>
      </div>
    );
  }

  const booking = ticketQuery.data;

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <Link
          to={returnTo}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[#5C626E] hover:text-[#111318]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          {returnLabel}
        </Link>

        {user?.role === 'ADMIN' &&
          booking.status === 'CONFIRMED' &&
          booking.event.status !== 'CANCELLED' &&
          !booking.checkedInAt && (
            <Button
              size="sm"
              isLoading={checkInMutation.isPending}
              onClick={() => checkInMutation.mutate()}
            >
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              Verify & Check In
            </Button>
          )}
      </div>

      <DigitalTicketPass booking={booking} holderName={user?.name} />
    </div>
  );
}
