import pg from 'pg';

export async function resetE2eDatabase(databaseUrl, ClientClass = pg.Client) {
  const client = new ClientClass({ connectionString: databaseUrl });
  await client.connect();
  try {
    await client.query(
      'TRUNCATE TABLE "audit_logs", "booking_idempotency_keys", "saved_events", "bookings", "events", "users" RESTART IDENTITY CASCADE;',
    );
  } finally {
    await client.end();
  }
}
