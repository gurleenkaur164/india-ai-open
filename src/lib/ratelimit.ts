import { getDb } from "./db";

export interface Limit {
  ok: boolean;
  message?: string;
}

const PER_USER_WINDOW_MIN = 10;

export async function checkChatLimit(userId: string): Promise<Limit> {
  const perUser = Number(process.env.CHAT_LIMIT_PER_10_MIN ?? 30);
  const perDay = Number(process.env.CHAT_LIMIT_PER_DAY ?? 3000);
  const db = await getDb();
  const [r] = await db.query<{ mine: number; total: number }>(
    `select
       (select count(*) from rate_events where kind='chat' and user_id=$1 and at > now() - make_interval(mins => $2))::int as mine,
       (select count(*) from rate_events where kind='chat' and at > now() - interval '1 day')::int as total`,
    [userId, PER_USER_WINDOW_MIN],
  );
  if (r.mine >= perUser) return { ok: false, message: `You've sent ${perUser} messages in ${PER_USER_WINDOW_MIN} minutes. Take a short break and try again.` };
  if (r.total >= perDay) return { ok: false, message: "Genie has reached today's demo limit. Please try again tomorrow." };
  await db.query("insert into rate_events (user_id, kind) values ($1, 'chat')", [userId]);
  if (Math.random() < 0.02) await db.query("delete from rate_events where at < now() - interval '2 days'");
  return { ok: true };
}
