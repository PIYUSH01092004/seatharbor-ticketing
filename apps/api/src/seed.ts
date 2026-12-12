import 'dotenv/config';
import argon2 from 'argon2';
import { PrismaPg } from '@prisma/adapter-pg';
import pg from 'pg';
import { PrismaClient } from './generated/prisma/client.js';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error('DATABASE_URL must be set before seeding.');
}

const pool = new pg.Pool({ connectionString: databaseUrl });
const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

function daysFromNow(days: number, hourUtc = 18): Date {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + days);
  date.setUTCHours(hourUtc, 30, 0, 0);
  return date;
}

async function main() {
  if (process.env.NODE_ENV === 'production' && process.env.ALLOW_PROD_SEED !== 'true') {
    throw new Error('Refusing to run development seed in production without ALLOW_PROD_SEED=true.');
  }

  const adminPasswordHash = await argon2.hash('AdminDemo#2026!', {
    type: argon2.argon2id,
    memoryCost: 65536,
    timeCost: 3,
    parallelism: 1,
  });

  const userPasswordHash = await argon2.hash('CustomerDemo#2026!', {
    type: argon2.argon2id,
    memoryCost: 65536,
    timeCost: 3,
    parallelism: 1,
  });

  const admin = await prisma.user.upsert({
    where: { email: 'admin@seatharbor.dev' },
    update: {},
    create: {
      email: 'admin@seatharbor.dev',
      name: 'Maya Rao (Admin Demo)',
      passwordHash: adminPasswordHash,
      role: 'ADMIN',
    },
  });

  const customer = await prisma.user.upsert({
    where: { email: 'alex@seatharbor.dev' },
    update: {},
    create: {
      email: 'alex@seatharbor.dev',
      name: 'Alex Mercer (Customer Demo)',
      passwordHash: userPasswordHash,
      role: 'USER',
    },
  });

  const guestPatron = await prisma.user.upsert({
    where: { email: 'priya@seatharbor.dev' },
    update: {},
    create: {
      email: 'priya@seatharbor.dev',
      name: 'Priya Nair (Customer Demo)',
      passwordHash: userPasswordHash,
      role: 'USER',
    },
  });

  const existingBookingCount = await prisma.booking.count();

  // Seed capacities align exactly with seeded confirmed bookings below so
  // confirmedTicketsSold + remainingSeats === totalSeats on clean DB setup.
  const seedEvents = [
    {
      eventCode: 'SH-CONC-2026-01',
      name: 'Midnight Philharmonic: Nordic Strings',
      description:
        'An intimate late-evening chamber performance featuring contemporary Nordic string arrangements under natural acoustic lighting.',
      venue: 'Harbor Concert Hall, Mumbai',
      organizer: 'SeatHarbor Classical Series',
      category: 'CONCERT' as const,
      imageUrl: '/images/events/concert.svg',
      startsAt: daysFromNow(9, 19),
      ticketPriceCents: 6500,
      totalSeats: 150,
      availableSeats: 146, // 4 booked by Priya (SH-SEED-1002)
      status: 'PUBLISHED' as const,
    },
    {
      eventCode: 'SH-CONF-2026-02',
      name: 'Systems Craft & Reliability Summit',
      description:
        'Full-day practitioner conference covering PostgreSQL internals, deterministic testing, distributed consensus, and incident retrospectives.',
      venue: 'Convention Pavilion B, Bengaluru',
      organizer: 'Systems Engineering Guild',
      category: 'CONFERENCE' as const,
      imageUrl: '/images/events/conference.svg',
      startsAt: daysFromNow(14, 9),
      ticketPriceCents: 14900,
      totalSeats: 270,
      availableSeats: 268, // 2 booked by Alex (SH-SEED-1001)
      status: 'PUBLISHED' as const,
    },
    {
      eventCode: 'SH-SPRT-2026-03',
      name: 'Coastal Grand Prix Night Finals',
      description:
        'Floodlit championship track finals with paddock telemetry briefings and reserved grandstand seating.',
      venue: 'Marina Circuit Arena, Chennai',
      organizer: 'National Motorsport Union',
      category: 'SPORTS' as const,
      imageUrl: '/images/events/sports.svg',
      startsAt: daysFromNow(21, 17),
      ticketPriceCents: 9500,
      totalSeats: 20,
      availableSeats: 4, // 16 booked by Priya (SH-SEED-1003) -> Low-inventory showcase
      status: 'PUBLISHED' as const,
    },
    {
      eventCode: 'SH-THTR-2026-04',
      name: 'The Glass Clockmaker (Premiere)',
      description:
        'A modern two-act stage drama examining memory, precision craft, and ambition in an age of automation.',
      venue: 'Prithvi Repertory Stage, Pune',
      organizer: 'West Coast Ensemble',
      category: 'THEATRE' as const,
      imageUrl: '/images/events/theatre.svg',
      startsAt: daysFromNow(6, 18),
      ticketPriceCents: 4250,
      totalSeats: 24,
      availableSeats: 0, // All 24 booked by Priya (SH-SEED-1004) -> Sold-out showcase
      status: 'PUBLISHED' as const,
    },
    {
      eventCode: 'SH-CONC-2026-05',
      name: 'Acoustic Sessions on the Pier',
      description:
        'Open-air sunset concert featuring indie folk quartets and handcrafted soundscapes along the waterfront.',
      venue: 'Sunset Pier Amphitheatre, Goa',
      organizer: 'Harbor Acoustic Collective',
      category: 'CONCERT' as const,
      imageUrl: '/images/events/concert-pier.svg',
      startsAt: daysFromNow(18, 17),
      ticketPriceCents: 3800,
      totalSeats: 196,
      availableSeats: 196,
      status: 'PUBLISHED' as const,
    },
    {
      eventCode: 'SH-CONF-2026-06',
      name: 'Frontend Craft & Accessibility Forum',
      description:
        'Deep-dive workshops on WCAG 2.2 compliance, React rendering performance, and editorial design systems.',
      venue: 'Design District Hall, Hyderabad',
      organizer: 'Web Standards Collective',
      category: 'CONFERENCE' as const,
      imageUrl: '/images/events/conference-design.svg',
      startsAt: daysFromNow(28, 10),
      ticketPriceCents: 8900,
      totalSeats: 120,
      availableSeats: 120,
      status: 'PUBLISHED' as const,
    },
    {
      eventCode: 'SH-THTR-PAST-07',
      name: 'Autumn Monologues Archive Evening',
      description:
        'Archived past performance retained to demonstrate server-side past-event booking lock behavior.',
      venue: 'Studio Blackbox, Delhi',
      organizer: 'SeatHarbor Repertory',
      category: 'THEATRE' as const,
      imageUrl: '/images/events/theatre.svg',
      startsAt: daysFromNow(-3, 18),
      ticketPriceCents: 3000,
      totalSeats: 15,
      availableSeats: 15,
      status: 'PUBLISHED' as const,
    },
  ];

  const createdEvents = [];
  for (const evt of seedEvents) {
    const saved = await prisma.event.upsert({
      where: { eventCode: evt.eventCode },
      update: {},
      create: evt,
    });
    createdEvents.push(saved);
  }

  const byCode = new Map(createdEvents.map((e) => [e.eventCode, e]));
  const nordic = byCode.get('SH-CONC-2026-01');
  const summit = byCode.get('SH-CONF-2026-02');
  const gp = byCode.get('SH-SPRT-2026-03');
  const theatre = byCode.get('SH-THTR-2026-04');

  if (existingBookingCount === 0) {
    const seededBookings = [
      { ref: 'SH-SEED-1001', userId: customer.id, event: summit, qty: 2 },
      { ref: 'SH-SEED-1002', userId: guestPatron.id, event: nordic, qty: 4 },
      { ref: 'SH-SEED-1003', userId: guestPatron.id, event: gp, qty: 16 },
      { ref: 'SH-SEED-1004', userId: guestPatron.id, event: theatre, qty: 24 },
    ];

    for (const item of seededBookings) {
      if (!item.event) continue;
      await prisma.booking.upsert({
        where: { bookingReference: item.ref },
        update: {},
        create: {
          bookingReference: item.ref,
          userId: item.userId,
          eventId: item.event.id,
          ticketCount: item.qty,
          unitPriceCents: item.event.ticketPriceCents,
          totalPriceCents: item.event.ticketPriceCents * item.qty,
          currency: 'USD',
          status: 'CONFIRMED',
        },
      });
    }
  }

  if (nordic) {
    await prisma.savedEvent.upsert({
      where: { userId_eventId: { userId: customer.id, eventId: nordic.id } },
      update: {},
      create: {
        userId: customer.id,
        eventId: nordic.id,
      },
    });
  }

  await prisma.auditLog.create({
    data: {
      actorId: admin.id,
      actorRole: admin.role,
      action: 'SEED_DATABASE',
      entityType: 'System',
      entityId: 'development-seed',
      afterState: { seededEvents: createdEvents.length, environment: 'development' },
    },
  });

  console.log(
    `Seed complete: admin=${admin.email}, customer=${customer.email}, events=${createdEvents.length}`,
  );
}

main()
  .catch((error) => {
    console.error('Seed failed:', error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
    await pool.end();
  });
