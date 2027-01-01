import handler from "../../api/roster.js";

let db;
const call = async (method, code, names, ip = "1.1.1.1") => {
  const out = {};
  const res = { setHeader() {}, status(s) { out.status = s; return this; }, json(b) { out.body = b; } };
  await handler({ method, headers: { "x-code": code && encodeURIComponent(code), "x-forwarded-for": ip }, body: { names } }, res);
  return out;
};
beforeEach(() => {
  db = {};
  Object.assign(process.env, { TEAM_CODE: "team-code-1", ADMIN_CODE: "מנהל-קוד-9", KV_REST_API_URL: "http://db", KV_REST_API_TOKEN: "t" });
  global.fetch = async (_, { body }) => {
    const [c, k, v] = JSON.parse(body);
    const result = c === "GET" ? db[k] ?? null : c === "SET" ? (db[k] = v, "OK") : c === "INCR" ? (db[k] = (db[k] || 0) + 1) : 1;
    return { ok: true, json: async () => ({ result }) };
  };
});

test("admin publishes, team reads", async () => {
  expect((await call("PUT", "מנהל-קוד-9", [{ name: " דן ", level: "strong", role: "x", extra: 1 }])).status).toBe(200);
  expect(await call("GET", "team-code-1")).toEqual({ status: 200, body: { names: [{ name: "דן", level: "strong" }], admin: false } });
});
test("team cannot publish", async () => { expect((await call("PUT", "team-code-1", [])).status).toBe(403); expect(db.roster).toBeUndefined(); });
test("wrong or missing code gets no names", async () => {
  db.roster = '[{"name":"סוד"}]';
  for (const c of ["nope", ""]) expect(await call("GET", c)).toEqual({ status: 401, body: { error: "code" } });
});
test("guessing is blocked per address", async () => {
  for (let i = 0; i < 20; i++) await call("GET", "bad" + i);
  expect((await call("GET", "team-code-1")).status).toBe(429);
  expect((await call("GET", "team-code-1", null, "2.2.2.2")).status).toBe(200);
});
test("rejects malformed lists", async () => { for (const n of [null, [{}], [{ name: "א".repeat(61) }]]) expect((await call("PUT", "מנהל-קוד-9", n)).status).toBe(400); });
test("stays off until configured with long, different codes", async () => {
  process.env.TEAM_CODE = "1234"; expect((await call("GET", "1234")).status).toBe(503);
  process.env.TEAM_CODE = process.env.ADMIN_CODE; expect((await call("GET", "x")).status).toBe(503);
});
