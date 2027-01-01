// Shift date, texts and roster helpers. Pure JS, no React.
export const CUTOFF_HOUR = 16; // from this hour (Israel time) a schedule is for tomorrow
export const ARMED_TOKEN = "{חמושים}";
export const DEFAULT_MESSAGE = `בוקר טוב *משמרת בוקר*

*תדריך ב 06:50 בבקרה*
*במצב של איחור יש להתקשר!!!*

*חמושים:*
${ARMED_TOKEN}

*שימו לב לסיורים*
*משמרת נעימה לכולם* 🚀`;
const DAYS = ["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שבת"];
const BLANK = "_____________";

// LRM marks keep "07:00–15:00" reading left to right inside Hebrew text.
export const ltr = (s) =>
  s.replace(/\u200e?(\d\d:\d\d)\u200e?\s*[-–]\s*\u200e?(\d\d:\d\d)\u200e?/g, "\u200e$1\u200e–\u200e$2\u200e");

export function israelNow(now = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jerusalem", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23",
  }).formatToParts(now).map((x) => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, hour: +p.hour };
}
export function addDays(day, n) {
  const d = new Date(day + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export function autoDate(now) {
  const { day, hour } = israelNow(now);
  return hour >= CUTOFF_HOUR ? addDays(day, 1) : day;
}
export const weekday = (day) => DAYS[new Date(day + "T12:00:00Z").getUTCDay()];
export const formatDate = (day) => { const [y, m, d] = day.split("-"); return `${+d}/${+m}/${y}`; };

// A new shift day drops the old schedule and day-specific flags but keeps the names.
export function rollToToday(t, now) {
  const date = autoDate(now);
  if (t.date >= date) return t;
  return { ...t, date, plan: null, down: { gate: false, cico: false }, guards: t.guards.map((g) => ({ ...g, isDouble: false, isAbsent: false })) };
}

export const buildMessage = (template, armed) =>
  ltr((template ?? DEFAULT_MESSAGE).replaceAll(ARMED_TOKEN, () => armed.map((a) => a.name.trim()).filter(Boolean).join("\n")));

export const defaultTakken = (isShortage) => (isShortage ? "חוסר מאבטח לא חמוש בין 07:00–15:00" : "מלא");

export function buildReport({ date, profile, guards, armed, takken }) {
  const lines = [
    `${profile.name || BLANK} - (${profile.role})`,
    ...guards.map((g) => `${g.name} - (${g.role})`),
    ...armed.map((a) => `${a.name || BLANK} - (חמוש)`),
  ];
  return ltr(['*דו"ח נוכחות – TLV62*', "", `תאריך: ${formatDate(date)}`, `יום: ${weekday(date)}`, "משמרת: בוקר", "",
    `*צוות 3:* (${lines.length})`, ...lines.map((l, i) => `*${i + 1}.* ${l}`), "", `תקן: ${takken}`].join("\n"));
}

// ── Roster ── one name per line, optionally followed by level / role: "נועה ברק - ותיק, מאבטחת"
export const LEVELS = { strong: "ותיק", mid: "חדש", achmash: "אחמ״ש" };
const WORDS = { "ותיק": { level: "strong" }, "ותיקה": { level: "strong", role: "מאבטחת" }, "חדש": { level: "mid" }, "חדשה": { level: "mid", role: "מאבטחת" }, 'אחמ"ש': { level: "achmash" }, "מאבטח": { role: "מאבטח" }, "מאבטחת": { role: "מאבטחת" } };
export function parseRoster(text) {
  const m = new Map();
  for (const line of text.split("\n")) {
    const [raw, ...rest] = line.replace(/[״”“]/g, '"').split(/\s+[-–]\s+|,/);
    const name = raw.replace(/^[\s\d.)*•\u200e\u200f]+/, "").trim().replace(/\s+/g, " ");
    if (name) m.set(name, Object.assign({ name }, ...rest.map((w) => WORDS[w.trim()] || {})));
  }
  return [...m.values()].sort((a, b) => a.name.localeCompare(b.name, "he"));
}
export const rosterToText = (list) =>
  list.map((r) => [r.name, [LEVELS[r.level], r.role === "מאבטחת" && r.role].filter(Boolean).join(", ")].filter(Boolean).join(" - ")).join("\n");

// What this phone last used for a person wins over the shared list; shared wins over defaults.
export function mergeRoster(shared, local, prefs) {
  const m = new Map();
  for (const r of [...local, ...shared]) m.set(r.name, { level: "mid", role: "מאבטח", ...r, ...prefs[r.name] });
  return [...m.values()].sort((a, b) => a.name.localeCompare(b.name, "he"));
}
export function suggest(roster, query, taken) {
  const q = query.trim();
  if (!q) return [];
  return roster.filter((r) => r.name !== q && !taken.includes(r.name) && (r.name.startsWith(q) || r.name.split(" ").some((w) => w.startsWith(q)))).slice(0, 4);
}
