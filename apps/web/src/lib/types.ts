import type {
  BookingStatus,
  EventCategory,
  EventLifecycleState,
  EventStatus,
  UserRole,
} from '@seatharbor/shared';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  createdAt?: string;
}

export interface AuthResponse {
  accessToken: string;
  user: AuthUser;
}

export interface EventItem {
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
  bookingCount?: number;
  recommendationReason?: string;
}

export interface PaginatedResponse<T> {
  items: T[];
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface BookingItem {
  id: string;
  bookingReference: string;
  userId: string;
  eventId: string;
  ticketCount: number;
  unitPrice: number;
  unitPriceCents: number;
  totalPrice: number;
  totalPriceCents: number;
  currency: string;
  status: BookingStatus;
  canCancel: boolean;
  bookedAt: string;
  cancelledAt: string | null;
  checkedInAt: string | null;
  idempotentReplay?: boolean;
  holder?: {
    id: string;
    name: string;
    email: string;
  };
  event: {
    id: string;
    eventCode: string;
    name: string;
    venue: string;
    category: EventCategory;
    startsAt: string;
    currentTicketPrice: number;
    status: EventStatus;
  };
}

export interface AdminAnalytics {
  summary: {
    totalEvents: number;
    upcomingEvents: number;
    soldOutEvents: number;
    totalCapacity: number;
    remainingCapacity: number;
    ticketsSold: number;
    confirmedBookings: number;
    cancelledBookings: number;
    confirmedRevenueCents: number;
    confirmedRevenue: number;
    cancelledValueCents: number;
    cancelledValue: number;
    currency: string;
  };
  bookingStatusDistribution: Array<{ status: string; count: number }>;
  categoryBreakdown: Array<{
    category: string;
    events: number;
    ticketsSold: number;
    revenueCents: number;
    revenue: number;
    remainingSeats: number;
  }>;
}

export interface AuditLogItem {
  id: string;
  actorId: string | null;
  actorRole: string;
  actorName: string | null;
  actorEmail: string | null;
  action: string;
  entityType: string;
  entityId: string;
  requestId: string | null;
  beforeState: unknown;
  afterState: unknown;
  createdAt: string;
}
