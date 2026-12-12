import { CATEGORY_LABELS, formatCurrencyCents } from '@seatharbor/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Bookmark, Calendar, Clock, MapPin, Ticket, UserCheck } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { BookingModal } from '../components/events/BookingModal';
import { formatEventDate } from '../components/events/EventCard';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { ErrorState } from '../components/ui/States';
import { useToast } from '../components/ui/Toast';
import { apiRequest } from '../lib/api';
import { useAuth } from '../lib/auth';
import type { EventItem } from '../lib/types';

function EventHeroImage({ event }: { event: EventItem }) {
  const categorySvg = `/images/events/${event.category.toLowerCase()}.svg`;
  const [stage, setStage] = useState<'primary' | 'categorySvg' | 'icon'>(
    event.imageUrl ? 'primary' : 'categorySvg',
  );

  if (stage === 'icon') {
    return (
      <div className="flex aspect-[16/9] w-full flex-col items-center justify-center bg-[#F3F2EE] text-[#5C626E]">
        <Ticket className="h-10 w-10" aria-hidden="true" />
        <span className="mt-2 font-mono text-xs">{event.eventCode}</span>
      </div>
    );
  }

  const src = stage === 'primary' && event.imageUrl ? event.imageUrl : categorySvg;

  return (
    <img
      src={src}
      alt={event.name}
      onError={() => {
        if (stage === 'primary' && src !== categorySvg) {
          setStage('categorySvg');
        } else {
          setStage('icon');
        }
      }}
      className="aspect-[16/9] w-full object-cover"
    />
  );
}

export function EventDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { pushToast } = useToast();
  const [manualModalOpen, setManualModalOpen] = useState(false);

  const rawTicketsParam = searchParams.get('tickets');
  const parsedTicketsFromUrl =
    rawTicketsParam && /^\d+$/.test(rawTicketsParam)
      ? Math.max(1, Number(rawTicketsParam))
      : undefined;

  const eventQuery = useQuery({
    queryKey: ['event', id],
    enabled: Boolean(id),
    queryFn: () => apiRequest<EventItem>(`/events/${id}`),
  });

  const savedQuery = useQuery({
    queryKey: ['savedEvents'],
    enabled: Boolean(user),
    queryFn: () =>
      apiRequest<{ items: Array<{ savedAt: string; event: EventItem }> }>('/saved-events'),
  });

  const toggleSaveMutation = useMutation({
    mutationFn: async ({ eventId, saved }: { eventId: string; saved: boolean }) =>
      apiRequest(`/saved-events/${eventId}`, { method: saved ? 'DELETE' : 'POST' }),
    onSuccess: (_d, vars) => {
      void queryClient.invalidateQueries({ queryKey: ['savedEvents'] });
      void queryClient.invalidateQueries({ queryKey: ['recommendations'] });
      pushToast(vars.saved ? 'Removed from saved events.' : 'Event saved.', 'info');
    },
    onError: () => {
      pushToast('Unable to update saved events.', 'error');
    },
  });

  if (eventQuery.isLoading) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="h-8 w-36 animate-pulse rounded bg-[#EEEDE8]" />
        <div className="mt-6 h-80 animate-pulse rounded-3xl bg-[#EEEDE8]" />
      </div>
    );
  }

  if (eventQuery.isError || !eventQuery.data) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6 lg:px-8">
        <ErrorState
          title="Event unavailable"
          message="We could not locate this event. It may have been removed."
        />
        <div className="mt-6 text-center">
          <Link to="/events" className="text-sm font-medium text-[#1D4ED8] hover:underline">
            Back to all events
          </Link>
        </div>
      </div>
    );
  }

  const event = eventQuery.data;
  const isSaved = Boolean(savedQuery.data?.items.some((s) => s.event.id === event.id));
  const bookingOpen = manualModalOpen || Boolean(user && parsedTicketsFromUrl && event.isBookable);

  const closeModal = () => {
    setManualModalOpen(false);
    if (searchParams.has('tickets')) {
      const next = new URLSearchParams(searchParams);
      next.delete('tickets');
      setSearchParams(next, { replace: true });
    }
  };

  const disabledReason = (() => {
    if (event.lifecycleState === 'CANCELLED') return 'This event has been cancelled.';
    if (event.lifecycleState === 'STARTED' || event.lifecycleState === 'COMPLETED') {
      return 'Booking is closed because this event has already started.';
    }
    if (event.isSoldOut) return 'All seats are currently sold out.';
    return null;
  })();

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8">
      <Link
        to="/events"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-[#5C626E] hover:text-[#111318]"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Back to events
      </Link>

      <div className="mt-6 grid gap-8 lg:grid-cols-[1fr_360px]">
        <div className="space-y-6">
          <div className="overflow-hidden rounded-3xl border border-[#E5E4DF] bg-[#F3F2EE]">
            <EventHeroImage key={event.id} event={event} />
          </div>

          <div className="rounded-3xl border border-[#E5E4DF] bg-white p-6 sm:p-8">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="accent">{CATEGORY_LABELS[event.category]}</Badge>
              <Badge tone="neutral">{event.eventCode}</Badge>
              {event.lifecycleState === 'UPCOMING' && !event.isSoldOut && (
                <Badge tone="success">Upcoming</Badge>
              )}
              {event.isSoldOut && <Badge tone="danger">Sold Out</Badge>}
              {(event.lifecycleState === 'STARTED' || event.lifecycleState === 'COMPLETED') && (
                <Badge tone="warning">{event.lifecycleState}</Badge>
              )}
              {event.lifecycleState === 'CANCELLED' && <Badge tone="danger">Cancelled</Badge>}
            </div>

            <h1 className="mt-4 font-serif text-3xl font-normal text-[#111318] sm:text-4xl">
              {event.name}
            </h1>

            <p className="mt-4 whitespace-pre-line text-base leading-relaxed text-[#4B515D]">
              {event.description || 'Live curated experience hosted on SeatHarbor.'}
            </p>

            <dl className="mt-8 grid gap-4 border-t border-[#F0EFEA] pt-6 text-sm sm:grid-cols-2">
              <div className="flex items-start gap-3">
                <Calendar className="mt-0.5 h-5 w-5 text-[#5C626E]" aria-hidden="true" />
                <div>
                  <dt className="text-xs text-[#5C626E]">Date & Local Time</dt>
                  <dd className="font-medium text-[#111318]">{formatEventDate(event.startsAt)}</dd>
                  <dd className="mt-0.5 font-mono text-xs text-[#5C626E]">
                    UTC: {new Date(event.startsAt).toISOString()}
                  </dd>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <MapPin className="mt-0.5 h-5 w-5 text-[#5C626E]" aria-hidden="true" />
                <div>
                  <dt className="text-xs text-[#5C626E]">Venue</dt>
                  <dd className="font-medium text-[#111318]">{event.venue}</dd>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <UserCheck className="mt-0.5 h-5 w-5 text-[#5C626E]" aria-hidden="true" />
                <div>
                  <dt className="text-xs text-[#5C626E]">Organizer</dt>
                  <dd className="font-medium text-[#111318]">{event.organizer}</dd>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <Clock className="mt-0.5 h-5 w-5 text-[#5C626E]" aria-hidden="true" />
                <div>
                  <dt className="text-xs text-[#5C626E]">Live Seat Inventory</dt>
                  <dd className="font-medium text-[#111318] tabular-nums">
                    {event.availableSeats} of {event.totalSeats} seats remaining
                  </dd>
                </div>
              </div>
            </dl>
          </div>
        </div>

        {/* Booking Action Sidebar */}
        <aside className="lg:sticky lg:top-24 lg:self-start">
          <div className="rounded-3xl border border-[#E5E4DF] bg-white p-6 shadow-xs">
            <p className="text-xs uppercase tracking-wider text-[#5C626E]">Ticket Price</p>
            <p className="mt-1 text-3xl font-semibold text-[#111318] tabular-nums">
              {formatCurrencyCents(event.ticketPriceCents, event.currency)}
            </p>
            <p className="mt-2 text-sm text-[#5C626E] tabular-nums">
              {event.availableSeats} seat{event.availableSeats === 1 ? '' : 's'} available
            </p>

            <div className="mt-6 space-y-3">
              <Button
                size="lg"
                className="w-full"
                disabled={!event.isBookable}
                onClick={() => setManualModalOpen(true)}
              >
                {event.isSoldOut
                  ? 'Sold Out'
                  : event.lifecycleState === 'STARTED' || event.lifecycleState === 'COMPLETED'
                    ? 'Event Started'
                    : event.lifecycleState === 'CANCELLED'
                      ? 'Cancelled'
                      : 'Book Tickets'}
              </Button>

              {user && (
                <Button
                  variant="outline"
                  size="md"
                  className="w-full"
                  onClick={() => toggleSaveMutation.mutate({ eventId: event.id, saved: isSaved })}
                >
                  <Bookmark
                    className={`h-4 w-4 ${isSaved ? 'fill-[#1D4ED8] text-[#1D4ED8]' : ''}`}
                    aria-hidden="true"
                  />
                  {isSaved ? 'Saved to Bookmarks' : 'Save Event'}
                </Button>
              )}
            </div>

            {disabledReason && (
              <p className="mt-4 rounded-xl bg-[#F3F2EE] p-3 text-xs text-[#5C626E]">
                {disabledReason}
              </p>
            )}
          </div>
        </aside>
      </div>

      <BookingModal
        event={event}
        open={bookingOpen}
        initialTickets={parsedTicketsFromUrl ?? 1}
        onClose={closeModal}
      />
    </div>
  );
}
