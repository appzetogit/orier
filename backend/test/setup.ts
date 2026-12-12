/** Fresh database + empty Redis before the run. Refuses to touch a database whose name doesn't end in _test. */
export async function setup() {
  if (!/\/[^/?]+_test(\?|$)/.test(process.env.MONGODB_URL!)) throw new Error('MONGODB_URL must point at a *_test database');
  const { C, db, mongo } = await import('../src/lib/db.ts');
  const { redis } = await import('../src/lib/redis.ts');
  const { migrate } = await import('../src/db/migrate.ts');
  await db.dropDatabase();
  await migrate();
  // Minimum content the tests rely on: a topic for rooms, and terms/privacy v1 for consent
  await C.taxonomy.insertOne({ _id: 'interest:startup', kind: 'interest', id: 'startup', label: 'Startup', emoji: '🚀', iconUrl: null, position: 0 });
  const data = { title: 'Test terms', intro: '', effectiveDate: '1 Jan 2026', sections: [{ title: 'One', paragraphs: ['Text'] }] };
  for (const doc of ['terms', 'privacy'])
    await C.legal.insertOne({ _id: `${doc}:1`, doc, version: 1, data, note: 'Test', publishedBy: 'system', publishedAt: new Date() });
  await redis.flushdb();
  await mongo.close();
  redis.disconnect();
}
