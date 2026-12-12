import { z } from 'zod';
import { EVENT_CATEGORIES, EVENT_STATUSES, normalizeEventCategory } from './domain.js';
import { MAX_TICKETS_PER_REQUEST, parseMajorPriceToCents } from './money.js';

export const registerSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Name must be at least 2 characters')
    .max(100, 'Name must be at most 100 characters'),
  email: z.string().trim().toLowerCase().email('Please enter a valid email address'),
  password: z
    .string()
    .refine((val) => val.trim().length >= 8, 'Password must be at least 8 non-space characters')
    .refine((val) => val.length <= 128, 'Password must be at most 128 characters'),
});

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Please enter a valid email address'),
  password: z.string().min(1, 'Password is required').max(128),
});

export const categoryInputSchema = z
  .string()
  .transform((val) => normalizeEventCategory(val))
  .refine((val): val is (typeof EVENT_CATEGORIES)[number] => val !== null, {
    message: 'Category must be one of concerts, conferences, sports, or theatre',
  });

const imageUrlSchema = z
  .string()
  .trim()
  .max(500, 'Image URL must be at most 500 characters')
  .refine(
    (val) => val === '' || /^(https?:\/\/[^\s]+|\/images\/[A-Za-z0-9/_.-]+)$/i.test(val),
    'Image URL must be an http(s) URL or a valid /images/ asset path',
  );

const ticketPriceSchema = z
  .number({ message: 'Ticket price must be a valid number' })
  .min(0, 'Ticket price cannot be negative')
  .max(1_000_000, 'Ticket price cannot exceed $1,000,000')
  .refine((val) => {
    try {
      parseMajorPriceToCents(val);
      return true;
    } catch {
      return false;
    }
  }, 'Ticket price can have at most 2 decimal places');

const organizerSchema = z
  .string()
  .trim()
  .max(120, 'Organizer must be at most 120 characters')
  .refine((val) => val === '' || val.length >= 2, 'Organizer must be at least 2 characters');

const eventCoreFields = {
  eventCode: z
    .string()
    .trim()
    .min(2, 'Event code must be at least 2 characters')
    .max(40, 'Event code must be at most 40 characters')
    .regex(
      /^[A-Za-z0-9_-]+$/,
      'Event code can only contain letters, numbers, hyphens, and underscores',
    ),
  name: z
    .string()
    .trim()
    .min(3, 'Event name must be at least 3 characters')
    .max(160, 'Event name must be at most 160 characters'),
  description: z
    .string()
    .trim()
    .max(4000, 'Description must be at most 4000 characters')
    .optional()
    .or(z.literal('')),
  venue: z
    .string()
    .trim()
    .min(2, 'Venue must be at least 2 characters')
    .max(200, 'Venue must be at most 200 characters'),
  organizer: organizerSchema.optional(),
  category: categoryInputSchema,
  startsAt: z
    .string()
    .trim()
    .min(1, 'Start date and time are required')
    .refine((val) => !Number.isNaN(Date.parse(val)), 'Please enter a valid date and time'),
  ticketPrice: ticketPriceSchema,
  imageUrl: imageUrlSchema.optional(),
};

export const createEventSchema = z.object({
  ...eventCoreFields,
  availableSeats: z
    .number({ message: 'Available seats must be a valid number' })
    .int('Seats must be a whole number')
    .min(1, 'Seats must be at least 1')
    .max(
      MAX_TICKETS_PER_REQUEST,
      `Seats cannot exceed ${MAX_TICKETS_PER_REQUEST.toLocaleString()}`,
    ),
});

export const updateEventSchema = z.object({
  ...eventCoreFields,
  status: z.enum(EVENT_STATUSES).optional(),
});

export const bookTicketsSchema = z.object({
  tickets: z
    .number({ message: 'Ticket count must be a whole number' })
    .int('Ticket count must be a whole number')
    .min(1, 'Select at least 1 ticket')
    .max(
      MAX_TICKETS_PER_REQUEST,
      `Cannot book more than ${MAX_TICKETS_PER_REQUEST.toLocaleString()} tickets in a single request`,
    ),
});

export const addSeatsSchema = z.object({
  seats: z
    .number({ message: 'Seat count must be a whole number' })
    .int('Seat count must be a whole number')
    .min(1, 'Must add at least 1 seat')
    .max(100_000, 'Cannot add more than 100,000 seats in a single request'),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type CreateEventInput = z.infer<typeof createEventSchema>;
export type UpdateEventInput = z.infer<typeof updateEventSchema>;
export type BookTicketsInput = z.infer<typeof bookTicketsSchema>;
export type AddSeatsInput = z.infer<typeof addSeatsSchema>;
