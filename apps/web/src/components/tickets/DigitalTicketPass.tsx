import { CATEGORY_LABELS, formatCurrencyCents } from '@seatharbor/shared';
import { Calendar, CheckCircle2, MapPin, ShieldCheck, Ticket } from 'lucide-react';
import QRCode from 'qrcode';
import { useEffect, useState } from 'react';
import type { BookingItem } from '../../lib/types';
import { formatEventDate } from '../events/EventCard';
import { Badge } from '../ui/Badge';

export function DigitalTicketPass({
  booking,
  holderName,
}: {
  booking: BookingItem;
  holderName?: string;
}) {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const verifyPath = `${origin}/tickets/${booking.bookingReference}`;

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(verifyPath, {
      width: 168,
      margin: 1,
      color: { dark: '#111318', light: '#FFFFFF' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [verifyPath]);

  const resolvedHolder = booking.holder?.name ?? holderName ?? 'Ticket Holder';

  return (
    <section
      aria-label={`Digital ticket pass ${booking.bookingReference}`}
      className="overflow-hidden rounded-3xl border border-[#E5E4DF] bg-white shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5E4DF] bg-[#111318] px-6 py-5 text-white">
        <div className="flex items-center gap-2.5">
          <Ticket className="h-5 w-5 text-[#93C5FD]" aria-hidden="true" />
          <div>
            <p className="text-xs uppercase tracking-widest text-white/70">SeatHarbor Pass</p>
            <p className="font-mono text-base font-semibold tracking-wide">
              {booking.bookingReference}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Badge tone={booking.status === 'CONFIRMED' ? 'success' : 'danger'}>
            {booking.status}
          </Badge>
          {booking.event.status === 'CANCELLED' && <Badge tone="danger">Event Cancelled</Badge>}
          {booking.checkedInAt && (
            <Badge tone="accent">
              <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
              Checked In
            </Badge>
          )}
        </div>
      </div>

      {booking.event.status === 'CANCELLED' && (
        <div
          role="alert"
          className="border-b border-[#FECACA] bg-[#FEF2F2] px-6 py-3 text-sm text-[#991B1B]"
        >
          This event was cancelled by the organizer. Check-in is disabled for this pass.
        </div>
      )}

      <div className="grid gap-6 p-6 md:grid-cols-[1fr_auto] md:items-center">
        <div className="space-y-4">
          <div>
            <Badge tone="neutral">{CATEGORY_LABELS[booking.event.category]}</Badge>
            <h2 className="mt-2 text-2xl font-semibold text-[#111318]">{booking.event.name}</h2>
            <p className="mt-0.5 font-mono text-xs text-[#5C626E]">{booking.event.eventCode}</p>
          </div>

          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <div className="flex items-start gap-2">
              <Calendar className="mt-0.5 h-4 w-4 text-[#5C626E]" aria-hidden="true" />
              <div>
                <dt className="text-xs text-[#5C626E]">Event Date & Time</dt>
                <dd className="font-medium text-[#111318]">
                  {formatEventDate(booking.event.startsAt)}
                </dd>
              </div>
            </div>

            <div className="flex items-start gap-2">
              <MapPin className="mt-0.5 h-4 w-4 text-[#5C626E]" aria-hidden="true" />
              <div>
                <dt className="text-xs text-[#5C626E]">Venue</dt>
                <dd className="font-medium text-[#111318]">{booking.event.venue}</dd>
              </div>
            </div>

            <div>
              <dt className="text-xs text-[#5C626E]">Ticket Holder</dt>
              <dd className="font-medium text-[#111318]">{resolvedHolder}</dd>
            </div>

            <div>
              <dt className="text-xs text-[#5C626E]">Admits & Purchase Snapshot</dt>
              <dd className="font-medium text-[#111318] tabular-nums">
                {booking.ticketCount} {booking.ticketCount === 1 ? 'ticket' : 'tickets'} ·{' '}
                {formatCurrencyCents(booking.totalPriceCents, booking.currency)}
              </dd>
            </div>
          </dl>

          <p className="flex items-start gap-2 rounded-xl bg-[#F3F2EE] px-3.5 py-2.5 text-xs text-[#5C626E]">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#1D4ED8]" aria-hidden="true" />
            <span>
              QR code encodes your unique booking reference URL for server-side validation.
              Possession of an offline QR image is not standalone proof of entry.
            </span>
          </p>
        </div>

        <div className="flex flex-col items-center justify-center rounded-2xl border border-[#E5E4DF] bg-[#FAF9F6] p-4">
          <div className="relative">
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt={`Verification QR code for booking ${booking.bookingReference}`}
                className={`h-40 w-40 rounded-lg ${
                  booking.status === 'CANCELLED' || booking.event.status === 'CANCELLED'
                    ? 'opacity-30 grayscale'
                    : ''
                }`}
              />
            ) : (
              <div className="flex h-40 w-40 items-center justify-center rounded-lg bg-[#EEEDE8] text-xs text-[#5C626E]">
                Generating QR…
              </div>
            )}
            {(booking.status === 'CANCELLED' || booking.event.status === 'CANCELLED') && (
              <span className="absolute inset-0 flex items-center justify-center">
                <span className="rounded-md bg-[#B91C1C] px-2.5 py-1 text-xs font-bold tracking-wider text-white uppercase shadow-sm">
                  Void Pass
                </span>
              </span>
            )}
          </div>
          <span className="mt-2 font-mono text-xs font-medium text-[#111318]">
            {booking.bookingReference}
          </span>
        </div>
      </div>
    </section>
  );
}
