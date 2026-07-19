import { processDue } from "@/lib/sequence";

// The heartbeat: sends whatever step is due right now (step 1 for new enrolments,
// follow-ups whose delay has elapsed). Point a scheduler at this — e.g. a Vercel
// Cron every hour, or an external uptime pinger. Protect it with CRON_SECRET.
//
//   GET /api/cron/run?key=YOUR_CRON_SECRET
//
// `limit` caps sends per run (warm-up throttle): /api/cron/run?key=...&limit=20
export async function GET(req: Request) {
  const url = new URL(req.url);
  const secret = process.env.CRON_SECRET;
  if (secret && url.searchParams.get("key") !== secret) {
    return Response.json({ error: "unauthorised" }, { status: 401 });
  }
  const limit = Math.min(Math.max(Number(url.searchParams.get("limit")) || 50, 1), 200);
  const result = await processDue(limit);
  return Response.json({ ok: true, ...result, at: new Date().toISOString() });
}
