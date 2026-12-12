import {
  calculateBookingTotalCents,
  formatCurrencyCents,
  MAX_INT4_CENTS,
  MAX_TICKETS_PER_REQUEST,
} from '@seatharbor/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Info, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ApiClientError, apiRequest } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import type { BookingItem, EventItem } from '../../lib/types';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { useToast } from '../ui/Toast';
import { formatEventDate } from './EventCard';

type BookingStep = 'select' | 'review' | 'confirmed';

function generateSafeUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0'));
  return `${hex.slice(0, 4).join('')}-${hex.slice(4, 6).join('')}-${hex.slice(6, 8).join('')}-${hex.slice(8, 10).join('')}-${hex.slice(10).join('')}`;
}

function BookingModalBody({
  event,
  initialTickets = 1,
  onClose,
}: {
  event: EventItem;
  initialTickets?: number;
  onClose: () => void;
}) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { pushToast } = useToast();

  const [step, setStep] = useState<BookingStep>('select');
  const [ticketInput, setTicketInput] = useState<string>(String(initialTickets));
  const [idempotencyKey] = useState<string>(() => generateSafeUuid());
  const [confirmedBooking, setConfirmedBooking] = useState<BookingItem | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const liveEventQuery = useQuery({
    queryKey: ['event', event.id],
    queryFn: () => apiRequest<EventItem>(`/events/${event.id}`),
    initialData: event,
    initialDataUpdatedAt: 0,
  });

  const activeEvent = liveEventQuery.data ?? event;
  const maxByBudget =
    activeEvent.ticketPriceCents > 0
      ? Math.floor(MAX_INT4_CENTS / activeEvent.ticketPriceCents)
      : MAX_TICKETS_PER_REQUEST;
  const maxAllowed = Math.max(
    1,
    Math.min(activeEvent.availableSeats, MAX_TICKETS_PER_REQUEST, maxByBudget),
  );

  const parsedTickets = /^\d+$/.test(ticketInput.trim()) ? Number(ticketInput.trim()) : Number.NaN;
  const quantityError = (() => {
    if (!activeEvent.isBookable) return 'This event is no longer open for booking.';
    if (ticketInput.trim() === '') return 'Enter how many tickets you would like to book.';
    if (!Number.isInteger(parsedTickets) || parsedTickets < 1) {
      return 'Ticket quantity must be a whole number of at least 1.';
    }
    if (parsedTickets > activeEvent.availableSeats) {
      return `Only ${activeEvent.availableSeats} seat(s) remain for this event.`;
    }
    if (parsedTickets > maxAllowed) {
      return `A single booking request can purchase at most ${maxAllowed.toLocaleString()} tickets.`;
    }
    return null;
  })();

  const validQuantity = quantityError === null;
  const totalCents = validQuantity
    ? calculateBookingTotalCents(activeEvent.ticketPriceCents, parsedTickets)
    : 0;

  const mutation = useMutation({
    mutationFn: async (qty: number) => {
      return apiRequest<BookingItem>(`/events/${activeEvent.id}/book`, {
        method: 'POST',
        headers: {
          'Idempotency-Key': idempotencyKey,
        },
        body: { tickets: qty },
      });
    },
    onSuccess: (booking) => {
      setConfirmedBooking(booking);
      setStep('confirmed');
      setFormError(null);
      void queryClient.invalidateQueries({ queryKey: ['events'] });
      void queryClient.invalidateQueries({ queryKey: ['event', activeEvent.id] });
      void queryClient.invalidateQueries({ queryKey: ['myBookings'] });
      void queryClient.invalidateQueries({ queryKey: ['recommendations'] });
      pushToast(`Booking ${booking.bookingReference} confirmed.`, 'success');
    },
    onError: (err) => {
      void queryClient.invalidateQueries({ queryKey: ['events'] });
      void queryClient.invalidateQueries({ queryKey: ['event', activeEvent.id] });
      if (err instanceof ApiClientError) {
        setFormError(err.message);
      } else {
        setFormError('Unable to complete your booking right now. Please try again.');
      }
    },
  });

  const handleProceedToReview = () => {
    if (quantityError) {
      setFormError(quantityError);
      return;
    }
    if (!user) {
      onClose();
      navigate('/login', {
        state: { from: `/events/${activeEvent.id}?tickets=${parsedTickets}` },
      });
      return;
    }
    setFormError(null);
    setStep('review');
  };

  if (step === 'review') {
    return (
      <div className="space-y-4">
        <dl className="divide-y divide-[#F0EFEA] rounded-xl border border-[#E5E4DF] bg-[#FAF9F6] px-4 text-sm">
          <div className="flex justify-between py-3">
            <dt className="text-[#5C626E]">Event</dt>
            <dd className="font-medium text-[#111318]">{activeEvent.name}</dd>
          </div>
          <div className="flex justify-between py-3">
            <dt className="text-[#5C626E]">Quantity</dt>
            <dd className="font-medium text-[#111318] tabular-nums">{parsedTickets}</dd>
          </div>
          <div className="flex justify-between py-3">
            <dt className="text-[#5C626E]">Unit Price</dt>
            <dd className="font-medium text-[#111318] tabular-nums">
              {formatCurrencyCents(activeEvent.ticketPriceCents, activeEvent.currency)}
            </dd>
          </div>
          <div className="flex justify-between py-3">
            <dt className="font-semibold text-[#111318]">Total</dt>
            <dd className="text-base font-semibold text-[#111318] tabular-nums">
              {formatCurrencyCents(totalCents, activeEvent.currency)}
            </dd>
          </div>
        </dl>

        <p className="flex items-start gap-2 rounded-xl bg-[#EFF6FF] px-3.5 py-2.5 text-xs text-[#1E3A8A]">
          <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            Booking confirmation flow — no real payment is collected. Seats are reserved atomically
            when the server confirms this request.
          </span>
        </p>

        {formError && (
          <p role="alert" className="rounded-lg bg-[#FEF2F2] px-3 py-2 text-sm text-[#B91C1C]">
            {formError}
          </p>
        )}

        <div className="flex justify-between gap-2 pt-2">
          <Button
            variant="outline"
            disabled={mutation.isPending}
            onClick={() => {
              setFormError(null);
              void liveEventQuery.refetch();
              setStep('select');
            }}
          >
            Back
          </Button>
          <Button
            isLoading={mutation.isPending}
            disabled={mutation.isPending}
            onClick={() => mutation.mutate(parsedTickets)}
          >
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            Confirm Booking
          </Button>
        </div>
      </div>
    );
  }

  if (step === 'confirmed' && confirmedBooking) {
    return (
      <div className="space-y-4">
        <div className="flex items-center gap-3 rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] p-4">
          <CheckCircle2 className="h-6 w-6 shrink-0 text-[#047857]" aria-hidden="true" />
          <div>
            <p className="text-sm font-semibold text-[#065F46]">Your seats are confirmed</p>
            <p className="font-mono text-xs text-[#047857]">
              Reference: {confirmedBooking.bookingReference}
            </p>
          </div>
        </div>

        <dl className="space-y-2 rounded-xl border border-[#E5E4DF] bg-[#FAF9F6] p-4 text-sm">
          <div className="flex justify-between">
            <dt className="text-[#5C626E]">Tickets</dt>
            <dd className="font-medium tabular-nums">{confirmedBooking.ticketCount}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-[#5C626E]">Snapshot Total</dt>
            <dd className="font-semibold tabular-nums">
              {formatCurrencyCents(confirmedBooking.totalPriceCents, confirmedBooking.currency)}
            </dd>
          </div>
        </dl>

        <div className="flex flex-wrap justify-end gap-2 pt-2">
          <Button variant="outline" onClick={onClose}>
            Continue Browsing
          </Button>
          <Link
            to={`/tickets/${confirmedBooking.bookingReference}`}
            onClick={onClose}
            className="inline-flex min-h-[42px] items-center rounded-lg bg-[#111318] px-4 text-sm font-medium text-white hover:bg-[#272B33]"
          >
            View Digital Ticket
          </Link>
          <Link
            to="/bookings"
            onClick={onClose}
            className="inline-flex min-h-[42px] items-center rounded-lg bg-[#1D4ED8] px-4 text-sm font-medium text-white hover:bg-[#1E40AF]"
          >
            My Bookings
          </Link>
        </div>
      </div>
    );
  }

  const displayedNumeric = Number.isInteger(parsedTickets) ? parsedTickets : 1;

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-[#E5E4DF] bg-[#FAF9F6] p-4 text-sm">
        <p className="font-medium text-[#111318]">{activeEvent.venue}</p>
        <p className="mt-0.5 text-[#5C626E]">{formatEventDate(activeEvent.startsAt)}</p>
        <p className="mt-2 text-xs text-[#5C626E] tabular-nums">
          Available inventory:{' '}
          <strong className="text-[#111318]">{activeEvent.availableSeats}</strong> of{' '}
          {activeEvent.totalSeats} seats
        </p>
      </div>

      <div>
        <label htmlFor="ticket-qty-input" className="block text-sm font-medium text-[#111318]">
          Number of tickets
        </label>
        <div className="mt-2 flex items-center gap-3">
          <Button
            variant="outline"
            size="sm"
            disabled={displayedNumeric <= 1}
            onClick={() => {
              setFormError(null);
              setTicketInput(String(Math.max(1, displayedNumeric - 1)));
            }}
            aria-label="Decrease ticket count"
          >
            −
          </Button>
          <input
            id="ticket-qty-input"
            type="number"
            min={1}
            max={maxAllowed}
            step={1}
            value={ticketInput}
            aria-invalid={Boolean(quantityError || formError)}
            aria-describedby={quantityError || formError ? 'ticket-qty-error' : undefined}
            onChange={(e) => {
              setFormError(null);
              setTicketInput(e.target.value);
            }}
            className="w-24 rounded-lg border border-[#E5E4DF] px-3 py-2 text-center text-base font-semibold tabular-nums text-[#111318]"
          />
          <Button
            variant="outline"
            size="sm"
            disabled={displayedNumeric >= maxAllowed}
            onClick={() => {
              setFormError(null);
              setTicketInput(String(Math.min(maxAllowed, displayedNumeric + 1)));
            }}
            aria-label="Increase ticket count"
          >
            +
          </Button>
        </div>
        {(quantityError || formError) && (
          <p id="ticket-qty-error" role="alert" className="mt-2 text-xs font-medium text-[#B91C1C]">
            {formError ?? quantityError}
          </p>
        )}
      </div>

      <div className="flex items-center justify-between border-t border-[#E5E4DF] pt-4">
        <span className="text-sm text-[#5C626E]">Estimated total</span>
        <span className="text-xl font-semibold text-[#111318] tabular-nums">
          {formatCurrencyCents(totalCents, activeEvent.currency)}
        </span>
      </div>

      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button disabled={!validQuantity} onClick={handleProceedToReview}>
          {user ? 'Review Booking' : 'Sign in to Book'}
        </Button>
      </div>
    </div>
  );
}

export function BookingModal({
  event,
  open,
  initialTickets,
  onClose,
}: {
  event: EventItem | null;
  open: boolean;
  initialTickets?: number;
  onClose: () => void;
}) {
  if (!event) return null;

  return (
    <Dialog open={open} onClose={onClose} title="Complete Booking" description={event.name}>
      {open && (
        <BookingModalBody
          key={`${event.id}-${initialTickets ?? 1}`}
          event={event}
          initialTickets={initialTickets}
          onClose={onClose}
        />
      )}
    </Dialog>
  );
}
