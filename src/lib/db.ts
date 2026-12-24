import { SCHEMA_SQL } from "./schema";
import restaurantsData from "../../data/restaurants.json";
import dishesData from "../../data/dishes.json";

export type Row = Record<string, any>;

export interface Queryable {
  query<T = Row>(sql: string, params?: unknown[]): Promise<T[]>;
}

export interface Db extends Queryable {
  tx<T>(fn: (q: Queryable) => Promise<T>): Promise<T>;
  exec(sql: string): Promise<void>;
}

async function createPgDb(url: string): Promise<Db> {
  const { Pool } = (await import("pg")).default;
  const pool = new Pool({
    connectionString: url,
    max: 3,
    ssl: url.includes("localhost") ? undefined : { rejectUnauthorized: false },
  });
  return {
    async query(sql, params = []) {
      const r = await pool.query(sql, params as any[]);
      return r.rows;
    },
    async exec(sql) {
      await pool.query(sql);
    },
    async tx(fn) {
      const client = await pool.connect();
      try {
        await client.query("begin");
        const out = await fn({ query: async (s, p = []) => (await client.query(s, p as any[])).rows });
        await client.query("commit");
        return out;
      } catch (e) {
        await client.query("rollback");
        throw e;
      } finally {
        client.release();
      }
    },
  };
}

async function createPgliteDb(dir?: string): Promise<Db> {
  const { PGlite } = await import("@electric-sql/pglite");
  const pg = new PGlite(dir);
  let chain: Promise<unknown> = Promise.resolve();
  const serial = <T>(fn: () => Promise<T>): Promise<T> => {
    const next = chain.then(fn, fn);
    chain = next.catch(() => undefined);
    return next;
  };
  const q: Queryable = { query: async (s, p = []) => (await pg.query<any>(s, p as any[])).rows };
  return {
    query: (s, p) => serial(() => q.query(s, p)),
    exec: (s) => serial(async () => void (await pg.exec(s))),
    tx: (fn) => serial(() => pg.transaction(async (t) => fn({ query: async (s, p = []) => (await t.query<any>(s, p as any[])).rows }))),
  };
}

async function seed(db: Db): Promise<void> {
  const [{ n }] = await db.query<{ n: string }>("select count(*)::text as n from dishes");
  if (Number(n) >= dishesData.length) return;
  await db.tx(async (t) => {
    for (const r of restaurantsData) {
      await t.query(
        `insert into restaurants (id,name,city,cuisine,description,lat,lng,rating,open_hours,is_open,price_band)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) on conflict (id) do nothing`,
        [r.id, r.name, r.city, r.cuisine, r.description, r.lat, r.lng, r.rating, r.open_hours, r.is_open, r.price_band],
      );
    }
    const chunk = 250;
    for (let i = 0; i < dishesData.length; i += chunk) {
      const part = dishesData.slice(i, i + chunk);
      const values: unknown[] = [];
      const tuples = part.map((d, j) => {
        const b = j * 10;
        values.push(d.id, d.restaurant_id, d.name, d.veg_type, d.jain_friendly, d.spice_level, d.allergens, d.price, d.prep_minutes, d.rating);
        return `($${b + 1},$${b + 2},$${b + 3},$${b + 4},$${b + 5},$${b + 6},$${b + 7},$${b + 8},$${b + 9},$${b + 10})`;
      });
      await t.query(
        `insert into dishes (id,restaurant_id,name,veg_type,jain_friendly,spice_level,allergens,price,prep_minutes,rating)
         values ${tuples.join(",")} on conflict (id) do nothing`,
        values,
      );
    }
  });
}

const globalStore = globalThis as unknown as { __twiggyDb?: Promise<Db> };

export function getDb(): Promise<Db> {
  if (!globalStore.__twiggyDb) {
    globalStore.__twiggyDb = (async () => {
      const url = process.env.DATABASE_URL;
      const db = url ? await createPgDb(url) : await createPgliteDb(process.env.PGLITE_DIR || undefined);
      await db.exec(SCHEMA_SQL);
      await seed(db);
      return db;
    })();
    globalStore.__twiggyDb.catch(() => {
      globalStore.__twiggyDb = undefined;
    });
  }
  return globalStore.__twiggyDb;
}

export function resetDbForTests(): void {
  globalStore.__twiggyDb = undefined;
}
