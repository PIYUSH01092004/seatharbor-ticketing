const MAX_SAFE_PRICE_CENTS = 100_000_000; // $1,000,000.00 ceiling per ticket
export const MAX_INT4_CENTS = 2_147_483_647; // PostgreSQL INT4 max ($21,474,836.47)
export const MAX_TICKETS_PER_REQUEST = 500_000;

/**
 * Parses a major currency amount (number or string like "49.99" or 50)
 * into exact integer minor units (cents) without IEEE-754 floating-point drift.
 */
export function parseMajorPriceToCents(value: number | string): number {
  const raw = typeof value === 'number' ? value.toString() : value.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(raw)) {
    throw new Error(
      `Invalid monetary amount "${raw}": expected non-negative value with at most 2 decimals.`,
    );
  }

  const [wholePart = '0', fractionalPart = ''] = raw.split('.');
  const cents = Number(wholePart) * 100 + Number(fractionalPart.padEnd(2, '0'));

  if (!Number.isSafeInteger(cents) || cents < 0 || cents > MAX_SAFE_PRICE_CENTS) {
    throw new Error(`Monetary amount out of allowed range: ${raw}`);
  }

  return cents;
}

/**
 * Converts integer minor units (cents) back to a clean 2-decimal major number
 * suitable for JSON contracts while keeping exact arithmetic in minor units.
 */
export function centsToMajorAmount(cents: number): number {
  if (!Number.isSafeInteger(cents) || cents < 0) {
    throw new Error(`Invalid minor unit amount: ${cents}`);
  }
  return Number((cents / 100).toFixed(2));
}

/**
 * Computes exact total price in minor units using integer multiplication,
 * guarding against PostgreSQL INT4 column overflow.
 */
export function calculateBookingTotalCents(unitPriceCents: number, ticketCount: number): number {
  if (!Number.isInteger(unitPriceCents) || unitPriceCents < 0) {
    throw new Error(`Invalid unitPriceCents: ${unitPriceCents}`);
  }
  if (!Number.isInteger(ticketCount) || ticketCount < 1) {
    throw new Error(`Invalid ticketCount: ${ticketCount}`);
  }

  const total = unitPriceCents * ticketCount;
  if (!Number.isSafeInteger(total) || total > MAX_INT4_CENTS) {
    throw new Error('Booking total exceeds maximum supported transaction limit.');
  }
  return total;
}

export function formatCurrencyCents(cents: number, currency = 'USD'): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(cents / 100);
}
