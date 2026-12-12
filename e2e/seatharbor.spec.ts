import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const screenshotsDir = path.resolve(process.cwd(), 'screenshots');
fs.mkdirSync(screenshotsDir, { recursive: true });

async function assertNoHorizontalOverflow(page: Page) {
  const hasOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 1,
  );
  expect(hasOverflow).toBe(false);
}

test.describe('SeatHarbor End-to-End Customer, Admin, Accessibility & Responsive Suite', () => {
  test('Customer journey: landing discovery, search/filters & URL sync, register/login, booking Back/validation, digital ticket, cancellation, saved, profile, and 404', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const unexpectedConsoleErrors: string[] = [];
    let expectIntentionalNetworkError = false;

    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const text = msg.text();
        if (expectIntentionalNetworkError && (text.includes('401') || text.includes('ERR_FAILED'))) {
          return;
        }
        unexpectedConsoleErrors.push(text);
      }
    });

    // 1. Landing Page + Accessibility scan + Desktop screenshot
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    await expect(page.getByRole('heading', { name: /Curated live events/i })).toBeVisible();
    await expect(page.getByText('Midnight Philharmonic: Nordic Strings')).toBeVisible();
    await assertNoHorizontalOverflow(page);

    const axeHome = await new AxeBuilder({ page }).analyze();
    expect(axeHome.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious')).toEqual([]);
    await page.screenshot({ path: path.join(screenshotsDir, '01-landing-desktop.png'), fullPage: true });

    // Mobile & Tablet responsive check
    await page.setViewportSize({ width: 375, height: 812 });
    await assertNoHorizontalOverflow(page);
    await page.screenshot({ path: path.join(screenshotsDir, '02-landing-mobile.png'), fullPage: false });

    await page.setViewportSize({ width: 768, height: 1024 });
    await assertNoHorizontalOverflow(page);
    await page.setViewportSize({ width: 1440, height: 900 });

    // 2. Search & Filter including URL checkbox sync across Discover navigation (HIGH-01 regression)
    await page.goto('/events');
    await page.getByLabel('Include past events').check();
    await page.getByLabel('Available seats only').check();
    await expect(page).toHaveURL(/includePast=true/);
    await expect(page).toHaveURL(/onlyAvailable=true/);
    await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Discover' }).click();
    await expect(page).toHaveURL(/\/events$/);
    await expect(page.getByLabel('Include past events')).not.toBeChecked();
    await expect(page.getByLabel('Available seats only')).not.toBeChecked();

    await page.getByLabel('Include past events').check();
    await expect(page.getByText('Autumn Monologues Archive Evening')).toBeVisible();
    await expect(page.getByText('The Glass Clockmaker (Premiere)')).toBeVisible();

    await expect(
      page.getByRole('button', { name: 'Sold Out — The Glass Clockmaker (Premiere)' }),
    ).toBeDisabled();
    await expect(
      page.getByRole('button', { name: 'Started — Autumn Monologues Archive Evening' }),
    ).toBeDisabled();

    // Filter by category and keyword
    await page.getByLabel('Category').selectOption('CONFERENCE');
    await page.getByLabel('Event name or keyword').fill('Reliability');
    await expect(page.getByText('Systems Craft & Reliability Summit')).toBeVisible();
    await expect(page.getByText('Frontend Craft & Accessibility Forum')).toBeHidden();
    await expect(page.getByText('Midnight Philharmonic: Nordic Strings')).toBeHidden();
    await page.screenshot({ path: path.join(screenshotsDir, '03-events-discovery-filtered.png'), fullPage: true });

    // Mobile check on /events
    await page.setViewportSize({ width: 375, height: 812 });
    await assertNoHorizontalOverflow(page);
    await page.setViewportSize({ width: 1440, height: 900 });

    // Empty search state + invalid price range check
    await page.getByLabel('Min price (USD)').fill('500');
    await page.getByLabel('Max price (USD)').fill('100');
    await expect(page.getByRole('alert')).toContainText('Minimum price must be less than or equal');
    await page.getByRole('button', { name: 'Clear all filters' }).click();

    await page.getByLabel('Event name or keyword').fill('NonExistentEventXYZ123');
    await expect(page.getByRole('heading', { name: 'No matching events' })).toBeVisible();
    await page.getByRole('button', { name: 'Clear all filters' }).click();

    // 3. Invalid Login test
    await page.goto('/login');
    await page.getByLabel('Email address').fill('alex@seatharbor.dev');
    await page.getByLabel('Password').fill('WrongPassword999!');
    expectIntentionalNetworkError = true;
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('alert')).toContainText('Invalid email or password.');
    expectIntentionalNetworkError = false;

    // 4. Register fresh customer
    const uniqueEmail = `e2e-buyer-${Date.now()}@example.com`;
    await page.goto('/register');
    await page.getByLabel('Full name').fill('E2E Customer');
    await page.getByLabel('Email address').fill(uniqueEmail);
    await page.getByLabel('Password').fill('CustomerPass123!');
    await page.getByRole('button', { name: 'Create account' }).click();
    await expect(page).toHaveURL(/\/events/);

    // 5. Save Event -> /saved -> /profile -> Open Event Details & Book 2 tickets
    await page
      .getByRole('button', { name: 'Save Midnight Philharmonic: Nordic Strings' })
      .first()
      .click();
    await page.goto('/saved');
    await expect(page.getByText('Midnight Philharmonic: Nordic Strings')).toBeVisible();

    await page.goto('/profile');
    await expect(page.getByText(uniqueEmail)).toBeVisible();

    await page.goto('/events');
    await page.getByRole('link', { name: 'Midnight Philharmonic: Nordic Strings' }).click();
    await expect(page.getByRole('heading', { name: 'Midnight Philharmonic: Nordic Strings' })).toBeVisible();
    const initialSeatsText = await page.getByText(/seats remaining/i).textContent();
    expect(initialSeatsText).toContain('146 of 150');

    // Keyboard Escape closes booking modal
    await page.getByRole('button', { name: 'Book Tickets' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);

    // Inline quantity error + Review -> Back flow
    await page.getByRole('button', { name: 'Book Tickets' }).click();
    await page.getByLabel('Number of tickets').fill('0');
    await expect(page.getByRole('alert')).toContainText('whole number of at least 1');
    await page.getByLabel('Number of tickets').fill('1');
    await page.getByRole('button', { name: 'Increase ticket count' }).click();
    await page.getByRole('button', { name: 'Review Booking' }).click();
    await expect(page.getByText(/no real payment is collected/i)).toBeVisible();
    await page.getByRole('button', { name: 'Back' }).click();
    await expect(page.getByLabel('Number of tickets')).toHaveValue('2');
    await page.getByRole('button', { name: 'Review Booking' }).click();

    // Simulate transient network failure on first confirmation click: must show error and NOT confirm
    expectIntentionalNetworkError = true;
    await page.route('**/api/events/*/book', (route) => route.abort('failed'), { times: 1 });
    await page.getByRole('button', { name: 'Confirm Booking' }).click();
    await expect(page.getByRole('alert')).toContainText(/Unable to complete/i);
    await expect(page.getByText('Your seats are confirmed')).toHaveCount(0);
    expectIntentionalNetworkError = false;

    // Retry same checkout dialog with preserved Idempotency-Key -> succeeds cleanly
    await page.getByRole('button', { name: 'Confirm Booking' }).click();
    await expect(page.getByText('Your seats are confirmed')).toBeVisible();
    await page.screenshot({ path: path.join(screenshotsDir, '04-booking-confirmed-modal.png') });

    // 6. Digital Ticket view
    await page.getByRole('link', { name: 'View Digital Ticket' }).click();
    await expect(page.getByText('SeatHarbor Pass')).toBeVisible();
    await expect(page.getByAltText(/Verification QR code/i)).toBeVisible();
    await page.screenshot({ path: path.join(screenshotsDir, '05-digital-ticket-pass.png'), fullPage: true });

    // 7. My Bookings + Refresh + Mobile width + Cancellation + Inventory restoration
    await page.goto('/bookings');
    await expect(page.getByText('Midnight Philharmonic: Nordic Strings')).toBeVisible();
    await page.reload();
    await expect(page.getByText('Midnight Philharmonic: Nordic Strings')).toBeVisible();
    await page.screenshot({ path: path.join(screenshotsDir, '06-my-bookings.png'), fullPage: true });

    await page.setViewportSize({ width: 375, height: 812 });
    await assertNoHorizontalOverflow(page);
    await page.setViewportSize({ width: 1440, height: 900 });

    await page.getByRole('button', { name: 'Cancel' }).first().click();
    await page.getByRole('button', { name: 'Confirm Cancellation' }).click();
    await expect(page.locator('article').getByText('CANCELLED', { exact: true })).toBeVisible();

    await page.getByRole('link', { name: 'Midnight Philharmonic: Nordic Strings' }).click();
    await expect(page.getByText(/146 of 150 seats remaining/i)).toBeVisible();

    // 8. Unauthorized customer blocked from /admin
    await page.goto('/admin');
    await expect(page).toHaveURL('/');

    // 9. Accessibility sweep on /bookings + 404 Not Found + Sign out
    await page.goto('/bookings');
    const axeBookings = await new AxeBuilder({ page }).analyze();
    expect(axeBookings.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious')).toEqual([]);

    await page.goto('/does-not-exist-route');
    await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();

    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page.getByRole('link', { name: 'Sign in', exact: true })).toBeVisible();

    expect(pageErrors).toEqual([]);
    expect(unexpectedConsoleErrors).toEqual([]);
  });

  test('Admin journey: login, analytics, create event, duplicate code, Dialog real keystrokes (CRIT-01), add seats, filters, CSV export, and delete event', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });

    await page.goto('/login');
    await page.getByLabel('Email address').fill('admin@seatharbor.dev');
    await page.getByLabel('Password').fill('AdminDemo#2026!');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/admin/);

    await expect(page.getByRole('heading', { name: 'SeatHarbor Administration' })).toBeVisible();
    await expect(page.getByText('Confirmed Revenue')).toBeVisible();
    await page.screenshot({ path: path.join(screenshotsDir, '07-admin-overview.png'), fullPage: true });

    await page.getByRole('link', { name: 'Events & Inventory' }).click();
    await expect(page.getByText('Events & Inventory', { exact: true })).toBeVisible();

    const uniqueCode = `E2E-EVT-${Date.now().toString().slice(-5)}`;

    // Create Event
    await page.getByRole('button', { name: 'Create Event' }).click();
    await page.getByLabel('Event Code').fill(uniqueCode);
    await page.getByLabel('Event Name').fill('Playwright Verified Gala');
    await page.getByLabel('Venue').fill('Grand Pavilion');
    await page.getByLabel('Ticket Price (USD)').fill('85');
    await page.getByLabel('Initial Seats').fill('40');
    await page.getByLabel('Description').fill('Created during Playwright end-to-end verification.');
    await page.getByRole('button', { name: 'Publish Event' }).click();
    await expect(page.getByText('Playwright Verified Gala')).toBeVisible();

    // Duplicate event code -> rejected cleanly
    await page.getByRole('button', { name: 'Create Event' }).click();
    await page.getByLabel('Event Code').fill(uniqueCode);
    await page.getByLabel('Event Name').fill('Duplicate Attempt');
    await page.getByLabel('Venue').fill('Hall 2');
    await page.getByLabel('Ticket Price (USD)').fill('50');
    await page.getByLabel('Initial Seats').fill('10');
    await page.getByLabel('Description').fill('Should be rejected by backend duplicate code check.');
    await page.getByRole('button', { name: 'Publish Event' }).click();
    await expect(page.getByRole('alert')).toContainText('already in use');
    await page.getByRole('button', { name: 'Close dialog' }).click();

    // Edit Event using real sequential keystrokes (CRIT-01 focus-trap regression check!)
    await page.getByRole('button', { name: 'Edit Playwright Verified Gala' }).click();
    const editNameInput = page.getByLabel('Event Name');
    await editNameInput.click();
    await editNameInput.pressSequentially(' II');
    await expect(editNameInput).toBeFocused();
    await expect(editNameInput).toHaveValue('Playwright Verified Gala II');
    await page.getByRole('button', { name: 'Save Changes' }).click();
    await expect(page.getByText('Playwright Verified Gala II')).toBeVisible();

    // Add Seats
    await page.getByRole('button', { name: 'Add seats to Playwright Verified Gala II' }).click();
    await page.getByLabel('Additional seats to release').fill('15');
    await page.getByRole('dialog').getByRole('button', { name: 'Add Seats', exact: true }).click();
    await expect(page.getByText('55 / 55')).toBeVisible();
    await page.screenshot({ path: path.join(screenshotsDir, '08-admin-events.png'), fullPage: true });

    // Delete unbooked event
    await page.getByRole('button', { name: 'Delete Playwright Verified Gala II' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Confirm Delete' }).click();
    await expect(page.getByRole('table').getByText('Playwright Verified Gala II')).toBeHidden();

    // Bookings Ledger filter + CSV download + Audit Log filter
    await page.getByRole('link', { name: 'Bookings', exact: true }).click();
    await expect(page.getByText('SH-SEED-1001')).toBeVisible();
    await page.getByLabel('Search bookings by reference, customer, or event').fill('SH-SEED-1001');
    await expect(page.getByText('SH-SEED-1001')).toBeVisible();

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Export CSV' }).click(),
    ]);
    expect(download.suggestedFilename()).toBe('seatharbor-bookings.csv');

    await page.getByRole('link', { name: 'Audit Log', exact: true }).click();
    await page.getByLabel('Filter by audit action').selectOption('EVENT_CREATED');
    await expect(page.locator('article').getByText('EVENT_CREATED').first()).toBeVisible();
    await page.screenshot({ path: path.join(screenshotsDir, '09-admin-audit.png'), fullPage: true });
  });
});
