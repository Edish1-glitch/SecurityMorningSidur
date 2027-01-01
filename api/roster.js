// Shared name list. GET with the team code reads it, PUT with the admin code replaces it.
// Names never live in the (public) repository: they are stored in Upstash Redis.
// Environment: TEAM_CODE, ADMIN_CODE and the KV_REST_API_* pair that Vercel adds with the database.
import { createHash, timingSafeEqual } from "node:crypto";

const MIN_CODE = 8, MAX_FAILS = 20, WINDOW = 900, MAX_NAMES = 500;
const LEVELS = ["strong", "mid", "achmash"], ROLES = ["מאבטח", "מאבטחת"];
const hash = (s) => createHash("sha256").update(s).digest();
const same = (a, b) => timingSafeEqual(hash(a), hash(b));

async function redis(...command) {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  const r = await fetch(url, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify(command) });
  const j = await r.json();
  if (!r.ok || j.error) throw new Error("storage");
  return j.result;
}

function clean(names) {
  if (!Array.isArray(names) || names.length > MAX_NAMES) return null;
  const out = [];
  for (const n of names) {
    if (typeof n?.name !== "string" || !n.name.trim() || n.name.length > 60) return null;
    const e = { name: n.name.trim() };
    if (LEVELS.includes(n.level)) e.level = n.level;
    if (ROLES.includes(n.role)) e.role = n.role;
    out.push(e);
  }
  return out;
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const { TEAM_CODE: team = "", ADMIN_CODE: admin = "" } = process.env;
  const ready = team.length >= MIN_CODE && admin.length >= MIN_CODE && team !== admin && (process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL);
  if (!ready) return res.status(503).json({ error: "not_configured" });
  if (req.method !== "GET" && req.method !== "PUT") return res.status(405).json({ error: "method" });
  try {
    const ip = String(req.headers["x-forwarded-for"] || "unknown").split(",")[0].trim();
    const failKey = `fail:${ip}`;
    if (+(await redis("GET", failKey)) >= MAX_FAILS) return res.status(429).json({ error: "too_many" });
    let code = "";
    try { code = decodeURIComponent(req.headers["x-code"] || ""); } catch { /* malformed header counts as a wrong code */ }
    if (!code) return res.status(401).json({ error: "code" }); // the app's "is this switched on?" probe
    const isAdmin = same(code, admin);
    if (!isAdmin && !same(code, team)) {
      if ((await redis("INCR", failKey)) === 1) await redis("EXPIRE", failKey, WINDOW);
      return res.status(401).json({ error: "code" });
    }
    if (req.method === "PUT") {
      if (!isAdmin) return res.status(403).json({ error: "admin_only" });
      const names = clean(req.body?.names);
      if (!names) return res.status(400).json({ error: "names" });
      await redis("SET", "roster", JSON.stringify(names));
      return res.status(200).json({ names, admin: true });
    }
    return res.status(200).json({ names: JSON.parse((await redis("GET", "roster")) || "[]"), admin: isAdmin });
  } catch {
    return res.status(502).json({ error: "storage" });
  }
}
