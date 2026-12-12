import { CATEGORY_LABELS, formatCurrencyCents } from '@seatharbor/shared';
import { Bookmark, Calendar, MapPin, Ticket } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { EventItem } from '../../lib/types';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';

export function formatEventDate(iso: string): string {
  const date = new Date(iso);
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}

export function EventCard({
  event,
  isSaved = false,
  onToggleSave,
  onBookClick,
}: {
  event: EventItem;
  isSaved?: boolean;
  onToggleSave?: (eventId: string, currentlySaved: boolean) => void;
  onBookClick?: (event: EventItem) => void;
}) {
  const fallbackImgSrc = `/images/events/${event.category.toLowerCase()}.svg`;
  const [srcStage, setSrcStage] = useState<'primary' | 'categorySvg' | 'icon'>(
    event.imageUrl ? 'primary' : 'categorySvg',
  );

  const statusBadge = (() => {
    if (event.lifecycleState === 'CANCELLED') return <Badge tone="danger">Cancelled</Badge>;
    if (event.lifecycleState === 'STARTED') return <Badge tone="warning">Started</Badge>;
    if (event.lifecycleState === 'COMPLETED') return <Badge tone="neutral">Ended</Badge>;
    if (event.isSoldOut) return <Badge tone="danger">Sold Out</Badge>;
    if (event.availableSeats <= 10) {
      return <Badge tone="warning">{event.availableSeats} left</Badge>;
    }
    return <Badge tone="success">{event.availableSeats} seats</Badge>;
  })();

  const effectiveSrc = srcStage === 'primary' && event.imageUrl ? event.imageUrl : fallbackImgSrc;

  return (
    <article className="group flex flex-col overflow-hidden rounded-2xl border border-[#E5E4DF] bg-white transition-shadow hover:shadow-md">
      <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#F3F2EE]">
        {srcStage !== 'icon' ? (
          <img
            src={effectiveSrc}
            alt={event.name}
            onError={() => {
              if (srcStage === 'primary' && effectiveSrc !== fallbackImgSrc) {
                setSrcStage('categorySvg');
              } else {
                setSrcStage('icon');
              }
            }}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-[#F3F2EE] to-[#E6E4DC] px-6 text-center">
            <Ticket className="h-8 w-8 text-[#5C626E]" aria-hidden="true" />
            <span className="mt-2 font-mono text-xs uppercase tracking-wider text-[#5C626E]">
              {event.eventCode}
            </span>
          </div>
        )}
        <div className="absolute top-3 left-3 flex flex-wrap items-center gap-1.5">
          <Badge tone="neutral" className="bg-white/95 backdrop-blur-xs">
            {CATEGORY_LABELS[event.category]}
          </Badge>
        </div>
        {onToggleSave && (
          <button
            type="button"
            onClick={() => onToggleSave(event.id, isSaved)}
            aria-label={isSaved ? `Remove ${event.name} from saved events` : `Save ${event.name}`}
            aria-pressed={isSaved}
            className="absolute top-3 right-3 inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-full border border-[#E5E4DF] bg-white/95 text-[#111318] shadow-xs hover:bg-white cursor-pointer"
          >
            <Bookmark
              className={`h-4 w-4 ${isSaved ? 'fill-[#1D4ED8] text-[#1D4ED8]' : 'text-[#5C626E]'}`}
              aria-hidden="true"
            />
          </button>
        )}
      </div>

      <div className="flex flex-1 flex-col p-5">
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-xs text-[#5C626E]">{event.eventCode}</span>
          {statusBadge}
        </div>

        <h3 className="mt-2 line-clamp-2 text-lg font-semibold leading-snug text-[#111318]">
          <Link to={`/events/${event.id}`} className="hover:text-[#1D4ED8]">
            {event.name}
          </Link>
        </h3>

        <ul className="mt-3 space-y-1.5 text-sm text-[#5C626E]">
          <li className="flex items-center gap-2">
            <Calendar className="h-4 w-4 shrink-0 text-[#5C626E]" aria-hidden="true" />
            <span className="sr-only">Starts: </span>
            <span className="truncate">{formatEventDate(event.startsAt)}</span>
          </li>
          <li className="flex items-center gap-2">
            <MapPin className="h-4 w-4 shrink-0 text-[#5C626E]" aria-hidden="true" />
            <span className="sr-only">Venue: </span>
            <span className="truncate">{event.venue}</span>
          </li>
        </ul>

        <div className="mt-auto flex items-center justify-between gap-3 border-t border-[#F0EFEA] pt-4">
          <div>
            <span className="block text-xs text-[#5C626E]">Per ticket</span>
            <span className="text-lg font-semibold text-[#111318] tabular-nums">
              {formatCurrencyCents(event.ticketPriceCents, event.currency)}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <Link
              to={`/events/${event.id}`}
              className="inline-flex min-h-[38px] items-center rounded-lg border border-[#E5E4DF] px-3 text-sm font-medium text-[#111318] hover:bg-[#F3F2EE]"
            >
              Details
            </Link>
            <Button
              size="sm"
              disabled={!event.isBookable}
              onClick={() => onBookClick?.(event)}
              aria-label={
                event.isSoldOut
                  ? `Sold Out — ${event.name}`
                  : event.lifecycleState === 'STARTED' || event.lifecycleState === 'COMPLETED'
                    ? `Started — ${event.name}`
                    : event.lifecycleState === 'CANCELLED'
                      ? `Cancelled — ${event.name}`
                      : `Book tickets for ${event.name}`
              }
            >
              {event.isSoldOut
                ? 'Sold Out'
                : event.lifecycleState === 'STARTED' || event.lifecycleState === 'COMPLETED'
                  ? 'Started'
                  : event.lifecycleState === 'CANCELLED'
                    ? 'Cancelled'
                    : 'Book'}
            </Button>
          </div>
        </div>
      </div>
    </article>
  );
}
