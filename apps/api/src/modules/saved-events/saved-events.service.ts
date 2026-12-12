import { Injectable, NotFoundException } from '@nestjs/common';
import { ClockService } from '../../common/clock/clock.service.js';
import { mapEventToResponse } from '../events/events.mapper.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class SavedEventsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: ClockService,
  ) {}

  async listSavedEvents(userId: string) {
    const now = this.clock.now();
    const rows = await this.prisma.savedEvent.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      include: { event: true },
    });

    return {
      items: rows.map((row) => ({
        savedAt: row.createdAt.toISOString(),
        event: mapEventToResponse(row.event, now),
      })),
    };
  }

  async saveEvent(userId: string, eventId: string) {
    const event = await this.prisma.event.findUnique({ where: { id: eventId } });
    if (!event) {
      throw new NotFoundException({
        code: 'EVENT_NOT_FOUND',
        message: 'Event not found.',
      });
    }

    try {
      await this.prisma.savedEvent.upsert({
        where: { userId_eventId: { userId, eventId } },
        update: {},
        create: { userId, eventId },
      });
    } catch (err) {
      if ((err as { code?: string })?.code === 'P2003') {
        throw new NotFoundException({
          code: 'EVENT_NOT_FOUND',
          message: 'Event not found.',
        });
      }
      throw err;
    }

    return { saved: true, eventId };
  }

  async removeSavedEvent(userId: string, eventId: string) {
    await this.prisma.savedEvent.deleteMany({
      where: { userId, eventId },
    });
    return { saved: false, eventId };
  }

  /**
   * Rule-based recommendations derived deterministically from the user's
   * booked and saved event categories plus upcoming seat availability.
   */
  async getRecommendations(userId: string) {
    const now = this.clock.now();
    const [bookings, saved] = await Promise.all([
      this.prisma.booking.findMany({
        where: { userId, status: 'CONFIRMED' },
        select: { eventId: true, event: { select: { category: true } } },
      }),
      this.prisma.savedEvent.findMany({
        where: { userId },
        select: { eventId: true, event: { select: { category: true } } },
      }),
    ]);

    const categoryScores = new Map<string, number>();
    const excludedEventIds = new Set<string>();

    for (const b of bookings) {
      excludedEventIds.add(b.eventId);
      categoryScores.set(b.event.category, (categoryScores.get(b.event.category) ?? 0) + 2);
    }
    for (const s of saved) {
      categoryScores.set(s.event.category, (categoryScores.get(s.event.category) ?? 0) + 1);
    }

    const preferredCategories = [...categoryScores.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([cat]) => cat);

    const candidates = await this.prisma.event.findMany({
      where: {
        status: 'PUBLISHED',
        startsAt: { gt: now },
        availableSeats: { gt: 0 },
        ...(excludedEventIds.size > 0 ? { id: { notIn: [...excludedEventIds] } } : {}),
      },
      orderBy: { startsAt: 'asc' },
      take: 100,
    });

    const sorted = candidates.sort((a, b) => {
      const aRank = preferredCategories.indexOf(a.category);
      const bRank = preferredCategories.indexOf(b.category);
      const aScore = aRank === -1 ? 999 : aRank;
      const bScore = bRank === -1 ? 999 : bRank;
      if (aScore !== bScore) return aScore - bScore;
      return a.startsAt.getTime() - b.startsAt.getTime();
    });

    return {
      items: sorted.slice(0, 4).map((evt) => ({
        ...mapEventToResponse(evt, now),
        recommendationReason: preferredCategories.includes(evt.category)
          ? `Matches your interest in ${evt.category.toLowerCase()}`
          : 'Upcoming curated event',
      })),
    };
  }
}
