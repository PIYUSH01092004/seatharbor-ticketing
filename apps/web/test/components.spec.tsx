import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { EventCard } from '../src/components/events/EventCard';
import { DigitalTicketPass } from '../src/components/tickets/DigitalTicketPass';
import { Button } from '../src/components/ui/Button';
import { EmptyState } from '../src/components/ui/States';
import type { BookingItem, EventItem } from '../src/lib/types';

describe('SeatHarbor Frontend Components (SSR / Markup & Accessibility Contracts)', () => {
  const baseEvent: EventItem = {
    id: 'evt-ui-1',
    eventCode: 'SH-UI-2026',
    name: 'Nordic Chamber Showcase',
    description: 'Acoustic strings performance.',
    venue: 'Harbor Hall',
    organizer: 'SeatHarbor Live',
    category: 'CONCERT',
    imageUrl: '/images/events/concert.svg',
    startsAt: '2026-12-25T19:30:00.000Z',
    ticketPrice: 65,
    ticketPriceCents: 6500,
    currency: 'USD',
    totalSeats: 100,
    availableSeats: 20,
    status: 'PUBLISHED',
    lifecycleState: 'UPCOMING',
    isSoldOut: false,
    isBookable: true,
    createdAt: '2026-12-12T00:00:00.000Z',
    updatedAt: '2026-12-12T00:00:00.000Z',
  };

  it('renders EventCard with semantic list items and bookable CTA', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <EventCard event={baseEvent} isSaved onToggleSave={() => {}} onBookClick={() => {}} />
      </MemoryRouter>,
    );
    expect(html).toContain('Nordic Chamber Showcase');
    expect(html).toContain('SH-UI-2026');
    expect(html).toContain('$65.00');
    expect(html).toContain('<ul');
    expect(html).not.toContain('<dd');
    expect(html).toContain('aria-label="Book tickets for Nordic Chamber Showcase"');
    expect(html).toContain('>Book</button>');
  });

  it('disables EventCard CTA cleanly for sold-out and started events', () => {
    const soldOutHtml = renderToStaticMarkup(
      <MemoryRouter>
        <EventCard
          event={{ ...baseEvent, availableSeats: 0, isSoldOut: true, isBookable: false }}
        />
      </MemoryRouter>,
    );
    expect(soldOutHtml).toContain('disabled=""');
    expect(soldOutHtml).toContain('Sold Out');

    const startedHtml = renderToStaticMarkup(
      <MemoryRouter>
        <EventCard
          event={{
            ...baseEvent,
            lifecycleState: 'STARTED',
            isBookable: false,
          }}
        />
      </MemoryRouter>,
    );
    expect(startedHtml).toContain('disabled=""');
    expect(startedHtml).toContain('Started');
  });

  it('renders DigitalTicketPass with Void Pass notice when cancelled', () => {
    const booking: BookingItem = {
      id: 'bkg-ui-1',
      bookingReference: 'SH-VOID-1001',
      userId: 'usr-1',
      eventId: baseEvent.id,
      ticketCount: 2,
      unitPrice: 65,
      unitPriceCents: 6500,
      totalPrice: 130,
      totalPriceCents: 13000,
      currency: 'USD',
      status: 'CANCELLED',
      canCancel: false,
      bookedAt: '2026-12-12T00:00:00.000Z',
      cancelledAt: '2026-12-12T01:00:00.000Z',
      checkedInAt: null,
      event: {
        id: baseEvent.id,
        eventCode: baseEvent.eventCode,
        name: baseEvent.name,
        venue: baseEvent.venue,
        category: baseEvent.category,
        startsAt: baseEvent.startsAt,
        currentTicketPrice: 85,
        status: 'CANCELLED',
      },
    };

    const html = renderToStaticMarkup(
      <DigitalTicketPass booking={booking} holderName="Alex Mercer" />,
    );
    expect(html).toContain('SH-VOID-1001');
    expect(html).toContain('Event Cancelled');
    expect(html).toContain('Void Pass');
    expect(html).toContain('$130.00');
  });

  it('renders neutral high-contrast disabled primary Button & EmptyState', () => {
    const btnHtml = renderToStaticMarkup(<Button disabled>Sold Out</Button>);
    expect(btnHtml).toContain('disabled:text-[#4B515D]');

    const emptyHtml = renderToStaticMarkup(
      <EmptyState title="No items" description="Try clearing filters." />,
    );
    expect(emptyHtml).toContain('No items');
  });
});
