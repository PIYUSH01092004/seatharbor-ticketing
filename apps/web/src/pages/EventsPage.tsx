import { CATEGORY_LABELS, EVENT_CATEGORIES } from '@seatharbor/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { RotateCcw, Search, SlidersHorizontal } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { BookingModal } from '../components/events/BookingModal';
import { EventCard } from '../components/events/EventCard';
import { Button } from '../components/ui/Button';
import {
  EmptyState,
  ErrorState,
  EventCardSkeleton,
  PaginationControls,
} from '../components/ui/States';
import { useToast } from '../components/ui/Toast';
import { apiRequest } from '../lib/api';
import { useAuth } from '../lib/auth';
import type { EventItem, PaginatedResponse } from '../lib/types';

function localDateBoundaryToIso(dateStr: string, boundary: 'start' | 'end'): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const dt =
    boundary === 'start'
      ? new Date(year, month - 1, day, 0, 0, 0, 0)
      : new Date(year, month - 1, day, 23, 59, 59, 999);
  if (
    Number.isNaN(dt.getTime()) ||
    dt.getFullYear() !== year ||
    dt.getMonth() !== month - 1 ||
    dt.getDate() !== day
  ) {
    return null;
  }
  return dt.toISOString();
}

type DraftKey = 'q' | 'venue' | 'minPrice' | 'maxPrice';

export function EventsPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { pushToast } = useToast();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const [bookingEvent, setBookingEvent] = useState<EventItem | null>(null);
  const navKey = `${location.key}|${searchParams.toString()}`;
  const [drafts, setDrafts] = useState<{ key: string; values: Partial<Record<DraftKey, string>> }>({
    key: '',
    values: {},
  });
  const [optimisticBool, setOptimisticBool] = useState<{
    key: string;
    onlyAvailable?: boolean;
    includePast?: boolean;
  }>({ key: navKey });
  const debounceTimerRef = useRef<number | undefined>(undefined);
  const draftValuesRef = useRef<Partial<Record<DraftKey, string>>>({});

  useEffect(() => {
    if (debounceTimerRef.current !== undefined) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = undefined;
    }
    draftValuesRef.current = {};
  }, [navKey]);

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current !== undefined) {
        window.clearTimeout(debounceTimerRef.current);
      }
    };
  }, []);

  const filters = useMemo(
    () => ({
      q: searchParams.get('q') ?? '',
      venue: searchParams.get('venue') ?? '',
      category: searchParams.get('category') ?? '',
      dateFrom: searchParams.get('dateFrom') ?? '',
      dateTo: searchParams.get('dateTo') ?? '',
      minPrice: searchParams.get('minPrice') ?? '',
      maxPrice: searchParams.get('maxPrice') ?? '',
      onlyAvailable: searchParams.get('onlyAvailable') === 'true',
      includePast: searchParams.get('includePast') === 'true',
      sortBy: searchParams.get('sortBy') ?? 'startsAt',
      sortOrder: searchParams.get('sortOrder') ?? 'asc',
      page: Math.max(1, Number(searchParams.get('page') ?? '1') || 1),
    }),
    [searchParams],
  );

  const activeDrafts = drafts.key === navKey ? drafts.values : {};
  const qInput = activeDrafts.q ?? filters.q;
  const venueInput = activeDrafts.venue ?? filters.venue;
  const minPriceInput = activeDrafts.minPrice ?? filters.minPrice;
  const maxPriceInput = activeDrafts.maxPrice ?? filters.maxPrice;
  const onlyAvailableChecked =
    (optimisticBool.key === navKey ? optimisticBool.onlyAvailable : undefined) ??
    filters.onlyAvailable;
  const includePastChecked =
    (optimisticBool.key === navKey ? optimisticBool.includePast : undefined) ?? filters.includePast;

  const updateDebouncedField = (key: DraftKey, value: string) => {
    const merged = { ...(drafts.key === navKey ? draftValuesRef.current : {}), [key]: value };
    draftValuesRef.current = merged;
    setDrafts({ key: navKey, values: merged });

    if (debounceTimerRef.current !== undefined) {
      window.clearTimeout(debounceTimerRef.current);
    }
    debounceTimerRef.current = window.setTimeout(() => {
      const pending = draftValuesRef.current;
      draftValuesRef.current = {};
      setDrafts({ key: '', values: {} });
      setSearchParams(
        (prevParams) => {
          const next = new URLSearchParams(prevParams);
          for (const [k, v] of Object.entries(pending)) {
            if (v && v.trim()) next.set(k, v);
            else next.delete(k);
          }
          next.delete('page');
          return next;
        },
        { replace: true },
      );
    }, 220);
  };

  const filterValidationError = useMemo(() => {
    const minVal = minPriceInput !== '' ? Number(minPriceInput) : null;
    const maxVal = maxPriceInput !== '' ? Number(maxPriceInput) : null;
    if ((minVal !== null && Number.isNaN(minVal)) || (maxVal !== null && Number.isNaN(maxVal))) {
      return 'Price filters must be valid non-negative numbers.';
    }
    if (minVal !== null && maxVal !== null && minVal > maxVal) {
      return 'Minimum price must be less than or equal to maximum price.';
    }
    const fromIso = filters.dateFrom ? localDateBoundaryToIso(filters.dateFrom, 'start') : null;
    const toIso = filters.dateTo ? localDateBoundaryToIso(filters.dateTo, 'end') : null;
    if ((filters.dateFrom && !fromIso) || (filters.dateTo && !toIso)) {
      return 'Date filters must be valid YYYY-MM-DD calendar dates.';
    }
    if (fromIso && toIso && new Date(fromIso).getTime() > new Date(toIso).getTime()) {
      return 'From date must be on or before To date.';
    }
    return null;
  }, [filters.dateFrom, filters.dateTo, minPriceInput, maxPriceInput]);

  const apiQueryString = useMemo(() => {
    const params = new URLSearchParams();
    if (filters.q.trim()) params.set('q', filters.q.trim());
    if (filters.venue.trim()) params.set('venue', filters.venue.trim());
    if (filters.category) params.set('category', filters.category);

    const fromIso = filters.dateFrom ? localDateBoundaryToIso(filters.dateFrom, 'start') : null;
    const toIso = filters.dateTo ? localDateBoundaryToIso(filters.dateTo, 'end') : null;
    if (fromIso) params.set('dateFrom', fromIso);
    if (toIso) params.set('dateTo', toIso);

    if (filters.minPrice !== '') params.set('minPrice', filters.minPrice);
    if (filters.maxPrice !== '') params.set('maxPrice', filters.maxPrice);
    if (filters.onlyAvailable) params.set('onlyAvailable', 'true');
    if (filters.includePast) params.set('includePast', 'true');
    params.set('sortBy', filters.sortBy);
    params.set('sortOrder', filters.sortOrder);
    params.set('page', String(filters.page));
    params.set('limit', '9');
    return params.toString();
  }, [filters]);

  const eventsQuery = useQuery({
    queryKey: ['events', 'search', apiQueryString],
    enabled: filterValidationError === null,
    queryFn: () => apiRequest<PaginatedResponse<EventItem>>(`/events/search?${apiQueryString}`),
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
    onSuccess: (_data, vars) => {
      void queryClient.invalidateQueries({ queryKey: ['savedEvents'] });
      void queryClient.invalidateQueries({ queryKey: ['recommendations'] });
      pushToast(vars.saved ? 'Removed from saved events.' : 'Saved to bookmarks.', 'info');
    },
    onError: () => {
      pushToast('Unable to update saved events.', 'error');
    },
  });

  const savedIds = new Set(savedQuery.data?.items.map((item) => item.event.id) ?? []);

  const updateParam = (key: string, value: string) => {
    setSearchParams(
      (prevParams) => {
        const next = new URLSearchParams(prevParams);
        if (!value) {
          next.delete(key);
        } else {
          next.set(key, value);
        }
        if (key !== 'page') {
          next.delete('page');
        }
        return next;
      },
      { flushSync: true },
    );
  };

  const resetFilters = () => {
    if (debounceTimerRef.current !== undefined) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = undefined;
    }
    draftValuesRef.current = {};
    setDrafts({ key: '', values: {} });
    setOptimisticBool({ key: navKey });
    setSearchParams(new URLSearchParams(), { flushSync: true });
  };

  const hasActiveFilters = Boolean(
    qInput ||
    venueInput ||
    filters.category ||
    filters.dateFrom ||
    filters.dateTo ||
    minPriceInput ||
    maxPriceInput ||
    filters.onlyAvailable ||
    filters.includePast,
  );

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-serif text-3xl font-normal tracking-tight text-[#111318] sm:text-4xl">
            Discover Events
          </h1>
          <p className="mt-1.5 text-sm text-[#5C626E]">
            Filter live inventory by name, venue, category, date window, or ticket price.
          </p>
        </div>

        {hasActiveFilters && (
          <Button variant="outline" size="sm" onClick={resetFilters}>
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            Clear all filters
          </Button>
        )}
      </div>

      {/* Filter Toolbar */}
      <section
        aria-label="Search and filter controls"
        className="mt-6 rounded-2xl border border-[#E5E4DF] bg-white p-5 shadow-2xs"
      >
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#5C626E]">
          <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
          Search & Filters
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label htmlFor="filter-q" className="block text-xs font-medium text-[#4B515D]">
              Event name or keyword
            </label>
            <div className="relative mt-1.5">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#5C626E]"
                aria-hidden="true"
              />
              <input
                id="filter-q"
                type="search"
                value={qInput}
                onChange={(e) => updateDebouncedField('q', e.target.value)}
                placeholder="e.g. Summit, Jazz…"
                className="h-10 w-full rounded-lg border border-[#E5E4DF] pr-3 pl-9 text-sm"
              />
            </div>
          </div>

          <div>
            <label htmlFor="filter-venue" className="block text-xs font-medium text-[#4B515D]">
              Venue
            </label>
            <input
              id="filter-venue"
              type="text"
              value={venueInput}
              onChange={(e) => updateDebouncedField('venue', e.target.value)}
              placeholder="e.g. Mumbai, Arena…"
              className="mt-1.5 h-10 w-full rounded-lg border border-[#E5E4DF] px-3 text-sm"
            />
          </div>

          <div>
            <label htmlFor="filter-category" className="block text-xs font-medium text-[#4B515D]">
              Category
            </label>
            <select
              id="filter-category"
              value={filters.category}
              onChange={(e) => updateParam('category', e.target.value)}
              className="mt-1.5 h-10 w-full rounded-lg border border-[#E5E4DF] bg-white px-3 text-sm"
            >
              <option value="">All categories</option>
              {EVENT_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {CATEGORY_LABELS[cat]}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="filter-sort" className="block text-xs font-medium text-[#4B515D]">
              Sort by
            </label>
            <select
              id="filter-sort"
              value={`${filters.sortBy}:${filters.sortOrder}`}
              onChange={(e) => {
                const [by, order] = e.target.value.split(':');
                const next = new URLSearchParams(searchParams);
                next.set('sortBy', by ?? 'startsAt');
                next.set('sortOrder', order ?? 'asc');
                next.delete('page');
                setSearchParams(next, { flushSync: true });
              }}
              className="mt-1.5 h-10 w-full rounded-lg border border-[#E5E4DF] bg-white px-3 text-sm"
            >
              <option value="startsAt:asc">Date: Soonest first</option>
              <option value="startsAt:desc">Date: Latest first</option>
              <option value="price:asc">Price: Low to high</option>
              <option value="price:desc">Price: High to low</option>
              <option value="availability:desc">Seats: Most available</option>
            </select>
          </div>

          <div>
            <label htmlFor="filter-date-from" className="block text-xs font-medium text-[#4B515D]">
              From date
            </label>
            <input
              id="filter-date-from"
              type="date"
              value={filters.dateFrom}
              onChange={(e) => updateParam('dateFrom', e.target.value)}
              className="mt-1.5 h-10 w-full rounded-lg border border-[#E5E4DF] px-3 text-sm"
            />
          </div>

          <div>
            <label htmlFor="filter-date-to" className="block text-xs font-medium text-[#4B515D]">
              To date
            </label>
            <input
              id="filter-date-to"
              type="date"
              value={filters.dateTo}
              onChange={(e) => updateParam('dateTo', e.target.value)}
              className="mt-1.5 h-10 w-full rounded-lg border border-[#E5E4DF] px-3 text-sm"
            />
          </div>

          <div>
            <label htmlFor="filter-min-price" className="block text-xs font-medium text-[#4B515D]">
              Min price (USD)
            </label>
            <input
              id="filter-min-price"
              type="number"
              min={0}
              step="0.01"
              value={minPriceInput}
              onChange={(e) => updateDebouncedField('minPrice', e.target.value)}
              placeholder="0.00"
              className="mt-1.5 h-10 w-full rounded-lg border border-[#E5E4DF] px-3 text-sm tabular-nums"
            />
          </div>

          <div>
            <label htmlFor="filter-max-price" className="block text-xs font-medium text-[#4B515D]">
              Max price (USD)
            </label>
            <input
              id="filter-max-price"
              type="number"
              min={0}
              step="0.01"
              value={maxPriceInput}
              onChange={(e) => updateDebouncedField('maxPrice', e.target.value)}
              placeholder="500.00"
              className="mt-1.5 h-10 w-full rounded-lg border border-[#E5E4DF] px-3 text-sm tabular-nums"
            />
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-6 border-t border-[#F0EFEA] pt-4 text-sm text-[#4B515D]">
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={onlyAvailableChecked}
              onChange={(e) => {
                const checked = e.target.checked;
                setOptimisticBool((prev) => ({
                  ...(prev.key === navKey ? prev : { key: navKey }),
                  onlyAvailable: checked,
                }));
                updateParam('onlyAvailable', checked ? 'true' : '');
              }}
              className="h-4 w-4 rounded border-[#D1D5DB] text-[#1D4ED8]"
            />
            <span>Available seats only</span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={includePastChecked}
              onChange={(e) => {
                const checked = e.target.checked;
                setOptimisticBool((prev) => ({
                  ...(prev.key === navKey ? prev : { key: navKey }),
                  includePast: checked,
                }));
                updateParam('includePast', checked ? 'true' : '');
              }}
              className="h-4 w-4 rounded border-[#D1D5DB] text-[#1D4ED8]"
            />
            <span>Include past events</span>
          </label>
        </div>

        {filterValidationError && (
          <p
            role="alert"
            className="mt-4 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2 text-xs font-medium text-[#B91C1C]"
          >
            {filterValidationError}
          </p>
        )}
      </section>

      {/* Results Grid */}
      <section aria-label="Event search results" className="mt-8">
        {filterValidationError ? (
          <EmptyState
            title="Adjust your filter range"
            description={filterValidationError}
            action={
              <Button variant="outline" onClick={resetFilters}>
                Reset filters
              </Button>
            }
          />
        ) : eventsQuery.isLoading ? (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }, (_, i) => (
              <EventCardSkeleton key={i} />
            ))}
          </div>
        ) : eventsQuery.isError ? (
          <ErrorState
            message={
              eventsQuery.error instanceof Error
                ? eventsQuery.error.message
                : 'Unable to fetch events.'
            }
            onRetry={() => void eventsQuery.refetch()}
          />
        ) : !eventsQuery.data?.items.length ? (
          <EmptyState
            title="No matching events"
            description="No events match your current search or filter criteria. Try widening your date or price range."
            action={
              filters.page > 1 ? (
                <Button variant="outline" onClick={() => updateParam('page', '1')}>
                  Return to page 1
                </Button>
              ) : hasActiveFilters ? (
                <Button variant="outline" onClick={resetFilters}>
                  Clear filters
                </Button>
              ) : undefined
            }
          />
        ) : (
          <>
            <p className="mb-4 text-sm text-[#5C626E] tabular-nums">
              Showing <strong className="text-[#111318]">{eventsQuery.data.items.length}</strong> of{' '}
              <strong className="text-[#111318]">{eventsQuery.data.meta.total}</strong> events
            </p>
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {eventsQuery.data.items.map((event) => (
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
            <PaginationControls
              page={eventsQuery.data.meta.page}
              totalPages={eventsQuery.data.meta.totalPages}
              onPageChange={(nextPage) => updateParam('page', String(nextPage))}
            />
          </>
        )}
      </section>

      <BookingModal
        event={bookingEvent}
        open={Boolean(bookingEvent)}
        onClose={() => setBookingEvent(null)}
      />
    </div>
  );
}
