// Client for /api/roster. Always resolves to {ok:true,names,admin} or {ok:false,error}.
async function call(code, init = {}) {
  try {
    const r = await fetch("/api/roster", { cache: "no-store", ...init, headers: { "x-code": encodeURIComponent(code), ...init.headers } });
    const j = await r.json();
    return r.ok && Array.isArray(j.names) ? { ok: true, ...j } : { ok: false, error: j.error };
  } catch {
    return { ok: false, error: "offline" };
  }
}
export const fetchRoster = (code) => call(code);
export const publishRoster = (code, names) =>
  call(code, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ names }) });
