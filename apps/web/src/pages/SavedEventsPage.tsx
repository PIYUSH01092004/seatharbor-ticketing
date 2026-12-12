import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { BookingModal } from '../components/events/BookingModal';
import { EventCard } from '../components/events/EventCard';
import { EmptyState, ErrorState, EventCardSkeleton } from '../components/ui/States';
import { useToast } from '../components/ui/Toast';
import { apiRequest } from '../lib/api';
import type { EventItem } from '../lib/types';

export function SavedEventsPage() {
  const queryClient = useQueryClient();
  const { pushToast } = useToast();
  const [bookingEvent, setBookingEvent] = useState<EventItem | null>(null);

  const savedQuery = useQuery({
    queryKey: ['savedEvents'],
    queryFn: () =>
      apiRequest<{ items: Array<{ savedAt: string; event: EventItem }> }>('/saved-events'),
  });

  const removeMutation = useMutation({
    mutationFn: (eventId: string) => apiRequest(`/saved-events/${eventId}`, { method: 'DELETE' }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['savedEvents'] });
      void queryClient.invalidateQueries({ queryKey: ['recommendations'] });
      pushToast('Removed from saved events.', 'info');
    },
    onError: () => {
      pushToast('Unable to remove saved event.', 'error');
    },
  });

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <h1 className="font-serif text-3xl font-normal text-[#111318] sm:text-4xl">Saved Events</h1>
      <p className="mt-1.5 text-sm text-[#5C626E]">
        Your bookmarked concerts, conferences, sports, and theatre picks.
      </p>

      <div className="mt-8">
        {savedQuery.isLoading ? (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 3 }, (_, i) => (
              <EventCardSkeleton key={i} />
            ))}
          </div>
        ) : savedQuery.isError ? (
          <ErrorState
            message="Failed to load saved events."
            onRetry={() => void savedQuery.refetch()}
          />
        ) : !savedQuery.data?.items.length ? (
          <EmptyState
            title="No saved events yet"
            description="Bookmark events while browsing to keep track of dates and seat availability."
            action={
              <Link
                to="/events"
                className="inline-flex min-h-[42px] items-center rounded-lg bg-[#1D4ED8] px-4 text-sm font-medium text-white"
              >
                Browse Events
              </Link>
            }
          />
        ) : (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {savedQuery.data.items.map(({ event }) => (
              <EventCard
                key={event.id}
                event={event}
                isSaved
                onToggleSave={(id) => removeMutation.mutate(id)}
                onBookClick={setBookingEvent}
              />
            ))}
          </div>
        )}
      </div>

      <BookingModal
        event={bookingEvent}
        open={Boolean(bookingEvent)}
        onClose={() => setBookingEvent(null)}
      />
    </div>
  );
}
