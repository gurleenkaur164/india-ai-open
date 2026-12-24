for (const f of [".env.local", ".env"]) {
  try {
    process.loadEnvFile(f);
  } catch {}
}

const { getDb } = await import("../src/lib/db");
const db = await getDb();
const [r] = await db.query<{ restaurants: number; dishes: number }>("select (select count(*) from restaurants)::int as restaurants, (select count(*) from dishes)::int as dishes");
console.log(`Schema ready. Seeded ${r.restaurants} restaurants and ${r.dishes} dishes into ${process.env.DATABASE_URL ? "Postgres" : "PGlite"}.`);
process.exit(0);
export {};
