import { CATEGORY_LABELS, formatCurrencyCents, type EventCategory } from '@seatharbor/shared';
import { useQuery } from '@tanstack/react-query';
import { EmptyState, ErrorState } from '../../components/ui/States';
import { apiRequest } from '../../lib/api';
import type { AdminAnalytics } from '../../lib/types';

export function AdminOverviewPage() {
  const analyticsQuery = useQuery({
    queryKey: ['admin', 'analytics'],
    queryFn: () => apiRequest<AdminAnalytics>('/admin/analytics'),
  });

  if (analyticsQuery.isLoading) {
    return (
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <div
            key={i}
            className="h-28 animate-pulse rounded-2xl border border-[#E5E4DF] bg-white"
          />
        ))}
      </div>
    );
  }

  if (analyticsQuery.isError || !analyticsQuery.data) {
    return (
      <ErrorState
        message="Unable to load live admin analytics."
        onRetry={() => void analyticsQuery.refetch()}
      />
    );
  }

  const { summary, bookingStatusDistribution, categoryBreakdown } = analyticsQuery.data;
  const maxCatRevenue = Math.max(...categoryBreakdown.map((c) => c.revenueCents), 1);
  const totalDistCount = Math.max(
    bookingStatusDistribution.reduce((acc, item) => acc + item.count, 0),
    1,
  );

  return (
    <div className="space-y-8">
      {/* KPI Grid (derived directly from PostgreSQL) */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-[#E5E4DF] bg-white p-5">
          <p className="text-xs font-medium text-[#5C626E]">Confirmed Revenue</p>
          <p className="mt-2 text-2xl font-semibold text-[#111318] tabular-nums">
            {formatCurrencyCents(summary.confirmedRevenueCents, summary.currency)}
          </p>
          <p className="mt-1 text-xs text-[#5C626E] tabular-nums">
            {summary.confirmedBookings} confirmed booking(s)
          </p>
        </div>

        <div className="rounded-2xl border border-[#E5E4DF] bg-white p-5">
          <p className="text-xs font-medium text-[#5C626E]">Tickets Sold / Capacity</p>
          <p className="mt-2 text-2xl font-semibold text-[#111318] tabular-nums">
            {summary.ticketsSold}{' '}
            <span className="text-sm font-normal text-[#5C626E]">/ {summary.totalCapacity}</span>
          </p>
          <p className="mt-1 text-xs text-[#5C626E] tabular-nums">
            {summary.remainingCapacity} seats remaining
          </p>
        </div>

        <div className="rounded-2xl border border-[#E5E4DF] bg-white p-5">
          <p className="text-xs font-medium text-[#5C626E]">Upcoming Events</p>
          <p className="mt-2 text-2xl font-semibold text-[#111318] tabular-nums">
            {summary.upcomingEvents}
          </p>
          <p className="mt-1 text-xs text-[#5C626E] tabular-nums">
            {summary.totalEvents} total events · {summary.soldOutEvents} sold out
          </p>
        </div>

        <div className="rounded-2xl border border-[#E5E4DF] bg-white p-5">
          <p className="text-xs font-medium text-[#5C626E]">Cancellations</p>
          <p className="mt-2 text-2xl font-semibold text-[#111318] tabular-nums">
            {summary.cancelledBookings}
          </p>
          <p className="mt-1 text-xs text-[#5C626E] tabular-nums">
            {formatCurrencyCents(summary.cancelledValueCents, summary.currency)} released
          </p>
        </div>
      </div>

      {/* Real-data Visualizations */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-[#E5E4DF] bg-white p-6">
          <h2 className="text-base font-semibold text-[#111318]">Revenue by Category</h2>
          <p className="mt-1 text-xs text-[#5C626E]">
            Calculated exclusively from confirmed booking records.
          </p>

          {categoryBreakdown.length === 0 ? (
            <div className="mt-4">
              <EmptyState
                title="No category data yet"
                description="Create events and confirm bookings to see category performance."
              />
            </div>
          ) : (
            <div className="mt-5 space-y-4">
              {categoryBreakdown.map((row) => {
                const widthPct = Math.round((row.revenueCents / maxCatRevenue) * 100);
                const label = CATEGORY_LABELS[row.category as EventCategory] ?? row.category;
                return (
                  <div key={row.category}>
                    <div className="flex items-center justify-between text-sm">
                      <span className="font-medium text-[#111318]">
                        {label}{' '}
                        <span className="text-xs font-normal text-[#5C626E]">
                          ({row.events} {row.events === 1 ? 'event' : 'events'} · {row.ticketsSold}{' '}
                          sold)
                        </span>
                      </span>
                      <span className="font-semibold text-[#111318] tabular-nums">
                        {formatCurrencyCents(row.revenueCents, summary.currency)}
                      </span>
                    </div>
                    <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-[#F3F2EE]">
                      <div
                        className="h-full rounded-full bg-[#1D4ED8]"
                        style={{ width: `${row.revenueCents === 0 ? 0 : Math.max(widthPct, 4)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-[#E5E4DF] bg-white p-6">
          <h2 className="text-base font-semibold text-[#111318]">Booking Status Distribution</h2>
          <p className="mt-1 text-xs text-[#5C626E]">
            Ratio of confirmed vs. cancelled bookings stored in PostgreSQL.
          </p>

          {summary.confirmedBookings + summary.cancelledBookings === 0 ? (
            <div className="mt-4">
              <EmptyState
                title="No bookings recorded yet"
                description="Status distribution will populate once customers place bookings."
              />
            </div>
          ) : (
            <div className="mt-6 space-y-5">
              {bookingStatusDistribution.map((item) => {
                const pct = Math.round((item.count / totalDistCount) * 100);
                return (
                  <div key={item.status}>
                    <div className="flex items-center justify-between text-sm">
                      <span className="font-medium text-[#111318]">{item.status}</span>
                      <span className="text-[#5C626E] tabular-nums">
                        {item.count} ({pct}%)
                      </span>
                    </div>
                    <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-[#F3F2EE]">
                      <div
                        className={`h-full rounded-full ${
                          item.status === 'CONFIRMED' ? 'bg-[#047857]' : 'bg-[#B91C1C]'
                        }`}
                        style={{ width: `${item.count === 0 ? 0 : Math.max(pct, 4)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
