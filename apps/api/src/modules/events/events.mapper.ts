import {
  centsToMajorAmount,
  computeEventLifecycle,
  isEventBookable,
  type EventCategory,
  type EventLifecycleState,
  type EventStatus,
} from '@seatharbor/shared';

export interface EventRecordShape {
  id: string;
  eventCode: string;
  name: string;
  description: string;
  venue: string;
  organizer: string;
  category: EventCategory;
  imageUrl: string;
  startsAt: Date;
  ticketPriceCents: number;
  currency: string;
  totalSeats: number;
  availableSeats: number;
  status: EventStatus;
  createdAt: Date;
  updatedAt: Date;
}

export interface EventResponse {
  id: string;
  eventCode: string;
  name: string;
  description: string;
  venue: string;
  organizer: string;
  category: EventCategory;
  imageUrl: string;
  startsAt: string;
  ticketPrice: number;
  ticketPriceCents: number;
  currency: string;
  totalSeats: number;
  availableSeats: number;
  status: EventStatus;
  lifecycleState: EventLifecycleState;
  isSoldOut: boolean;
  isBookable: boolean;
  createdAt: string;
  updatedAt: string;
}

export function mapEventToResponse(event: EventRecordShape, now: Date): EventResponse {
  const lifecycleState = computeEventLifecycle(event.startsAt, event.status, now);
  return {
    id: event.id,
    eventCode: event.eventCode,
    name: event.name,
    description: event.description,
    venue: event.venue,
    organizer: event.organizer,
    category: event.category,
    imageUrl: event.imageUrl,
    startsAt: event.startsAt.toISOString(),
    ticketPrice: centsToMajorAmount(event.ticketPriceCents),
    ticketPriceCents: event.ticketPriceCents,
    currency: event.currency,
    totalSeats: event.totalSeats,
    availableSeats: event.availableSeats,
    status: event.status,
    lifecycleState,
    isSoldOut: event.availableSeats <= 0,
    isBookable: isEventBookable(event.startsAt, event.status, event.availableSeats, now),
    createdAt: event.createdAt.toISOString(),
    updatedAt: event.updatedAt.toISOString(),
  };
}
