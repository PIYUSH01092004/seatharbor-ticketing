import { CATEGORY_LABELS, EVENT_CATEGORIES } from '@seatharbor/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Calendar, Mic2, Search, Sparkles, Theater, Trophy } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BookingModal } from '../components/events/BookingModal';
import { EventCard } from '../components/events/EventCard';
import { Button } from '../components/ui/Button';
import { EmptyState, ErrorState, EventCardSkeleton } from '../components/ui/States';
import { useToast } from '../components/ui/Toast';
import { apiRequest } from '../lib/api';
import { useAuth } from '../lib/auth';
import type { EventItem, PaginatedResponse } from '../lib/types';

const CATEGORY_META = {
  CONCERT: { icon: Mic2, subtitle: 'Acoustic evenings, chamber sets, and arena tours' },
  CONFERENCE: { icon: Calendar, subtitle: 'Engineering summits, design forums, and workshops' },
  SPORTS: { icon: Trophy, subtitle: 'Championship circuits and stadium fixtures' },
  THEATRE: { icon: Theater, subtitle: 'Repertory drama, premieres, and studio stages' },
} as const;

export function LandingPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { pushToast } = useToast();

  const [heroQuery, setHeroQuery] = useState('');
  const [heroCategory, setHeroCategory] = useState('');
  const [bookingEvent, setBookingEvent] = useState<EventItem | null>(null);

  const upcomingQuery = useQuery({
    queryKey: ['events', 'featured'],
    queryFn: () =>
      apiRequest<PaginatedResponse<EventItem>>('/events?limit=6&sortBy=startsAt&sortOrder=asc'),
  });

  const savedQuery = useQuery({
    queryKey: ['savedEvents'],
    enabled: Boolean(user),
    queryFn: () =>
      apiRequest<{ items: Array<{ savedAt: string; event: EventItem }> }>('/saved-events'),
  });

  const recommendationsQuery = useQuery({
    queryKey: ['recommendations'],
    enabled: Boolean(user),
    queryFn: () => apiRequest<{ items: EventItem[] }>('/saved-events/recommendations'),
  });

  const toggleSaveMutation = useMutation({
    mutationFn: async ({ eventId, saved }: { eventId: string; saved: boolean }) => {
      return apiRequest(`/saved-events/${eventId}`, {
        method: saved ? 'DELETE' : 'POST',
      });
    },
    onSuccess: (_data, vars) => {
      void queryClient.invalidateQueries({ queryKey: ['savedEvents'] });
      void queryClient.invalidateQueries({ queryKey: ['recommendations'] });
      pushToast(vars.saved ? 'Removed from saved events.' : 'Saved to your bookmarks.', 'info');
    },
    onError: () => {
      pushToast('Unable to update saved events right now.', 'error');
    },
  });

  const savedIds = new Set(savedQuery.data?.items.map((item) => item.event.id) ?? []);

  const handleHeroSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const params = new URLSearchParams();
    if (heroQuery.trim()) params.set('q', heroQuery.trim());
    if (heroCategory) params.set('category', heroCategory);
    navigate(`/events${params.toString() ? `?${params.toString()}` : ''}`);
  };

  return (
    <div>
      {/* Editorial Hero */}
      <section className="border-b border-[#E5E4DF] bg-white">
        <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8 lg:py-20">
          <div className="max-w-3xl">
            <p className="inline-flex items-center gap-2 rounded-full border border-[#E5E4DF] bg-[#FAF9F6] px-3.5 py-1 text-xs font-medium text-[#4B515D]">
              Live Inventory · Instant Verifiable Passes
            </p>
            <h1 className="mt-5 font-serif text-4xl font-normal tracking-tight text-[#111318] sm:text-5xl lg:text-6xl">
              Curated live events, booked with certainty.
            </h1>
            <p className="mt-5 max-w-2xl text-base leading-relaxed text-[#5C626E] sm:text-lg">
              Discover concerts, technical conferences, championship sports, and repertory theatre
              with transparent pricing and real-time seat inventory backed by transactional locking.
            </p>
          </div>

          <form
            onSubmit={handleHeroSearch}
            aria-label="Search upcoming events"
            className="mt-8 grid max-w-3xl gap-3 rounded-2xl border border-[#E5E4DF] bg-[#FAF9F6] p-3 sm:grid-cols-[1fr_190px_auto]"
          >
            <div>
              <label htmlFor="hero-search" className="sr-only">
                Search by event name or venue
              </label>
              <div className="relative">
                <Search
                  className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#5C626E]"
                  aria-hidden="true"
                />
                <input
                  id="hero-search"
                  type="search"
                  value={heroQuery}
                  onChange={(e) => setHeroQuery(e.target.value)}
                  placeholder="Search events, venues, or cities…"
                  className="h-11 w-full rounded-xl border border-[#E5E4DF] bg-white pr-3 pl-10 text-sm text-[#111318] placeholder:text-[#5C626E]"
                />
              </div>
            </div>

            <div>
              <label htmlFor="hero-category" className="sr-only">
                Category
              </label>
              <select
                id="hero-category"
                value={heroCategory}
                onChange={(e) => setHeroCategory(e.target.value)}
                className="h-11 w-full rounded-xl border border-[#E5E4DF] bg-white px-3 text-sm text-[#111318]"
              >
                <option value="">All categories</option>
                {EVENT_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {CATEGORY_LABELS[cat]}
                  </option>
                ))}
              </select>
            </div>

            <Button type="submit" size="md" className="h-11 rounded-xl">
              Explore
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </form>
        </div>
      </section>

      {/* Curated Categories */}
      <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold tracking-tight text-[#111318]">
              Browse by category
            </h2>
            <p className="mt-1 text-sm text-[#5C626E]">
              Four curated disciplines across live arts, engineering, and sport.
            </p>
          </div>
          <Link
            to="/events"
            className="shrink-0 whitespace-nowrap text-sm font-medium text-[#1D4ED8] hover:underline"
          >
            View all events
          </Link>
        </div>

        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {EVENT_CATEGORIES.map((category) => {
            const meta = CATEGORY_META[category];
            const Icon = meta.icon;
            return (
              <Link
                key={category}
                to={`/events?category=${category}`}
                className="group rounded-2xl border border-[#E5E4DF] bg-white p-5 transition-colors hover:border-[#111318]"
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#F3F2EE] text-[#111318] transition-colors group-hover:bg-[#111318] group-hover:text-white">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </div>
                <h3 className="mt-4 text-base font-semibold text-[#111318]">
                  {CATEGORY_LABELS[category]}
                </h3>
                <p className="mt-1 text-sm text-[#5C626E]">{meta.subtitle}</p>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Personalized Recommendations when signed in */}
      {user && recommendationsQuery.data && recommendationsQuery.data.items.length > 0 && (
        <section className="mx-auto max-w-7xl px-4 pb-8 sm:px-6 lg:px-8">
          <div className="rounded-3xl border border-[#E5E4DF] bg-white p-6 sm:p-8">
            <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-[#1D4ED8]">
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              Suggested for you
            </div>
            <h2 className="mt-1 text-xl font-semibold text-[#111318]">
              Based on your booked and saved events
            </h2>
            <div className="mt-6 grid gap-6 md:grid-cols-2 lg:grid-cols-4">
              {recommendationsQuery.data.items.map((evt) => (
                <div key={evt.id} className="flex flex-col">
                  <EventCard
                    event={evt}
                    isSaved={savedIds.has(evt.id)}
                    onToggleSave={(id, saved) => toggleSaveMutation.mutate({ eventId: id, saved })}
                    onBookClick={setBookingEvent}
                  />
                  {evt.recommendationReason && (
                    <p className="mt-2 px-1 text-xs text-[#5C626E]">{evt.recommendationReason}</p>
                  )}
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Featured Upcoming Events */}
      <section className="mx-auto max-w-7xl px-4 py-10 pb-16 sm:px-6 lg:px-8">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight text-[#111318]">
              Upcoming calendar
            </h2>
            <p className="mt-1 text-sm text-[#5C626E]">
              Next confirmed events with live backend inventory.
            </p>
          </div>
          <Link
            to="/events"
            className="inline-flex items-center gap-1 text-sm font-medium text-[#1D4ED8] hover:underline"
          >
            All upcoming
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>

        <div className="mt-6">
          {upcomingQuery.isLoading ? (
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: 6 }, (_, i) => (
                <EventCardSkeleton key={i} />
              ))}
            </div>
          ) : upcomingQuery.isError ? (
            <ErrorState
              message="Could not load upcoming events from the server."
              onRetry={() => void upcomingQuery.refetch()}
            />
          ) : !upcomingQuery.data?.items.length ? (
            <EmptyState
              title="No upcoming events scheduled"
              description="Check back soon or sign in with an administrator account to publish new events."
            />
          ) : (
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {upcomingQuery.data.items.map((event) => (
                <EventCard
                  key={event.id}
                  event={event}
                  isSaved={savedIds.has(event.id)}
                  onToggleSave={
                    user
                      ? (id, saved) => toggleSaveMutation.mutate({ eventId: id, saved })
                      : undefined
                  }
                  onBookClick={setBookingEvent}
                />
              ))}
            </div>
          )}
        </div>
      </section>

      <BookingModal
        event={bookingEvent}
        open={Boolean(bookingEvent)}
        onClose={() => setBookingEvent(null)}
      />
    </div>
  );
}
