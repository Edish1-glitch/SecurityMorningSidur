import { generate, validateSched } from "../scheduling.js";
import { autoDate, buildMessage, buildReport, DEFAULT_MESSAGE, ltr, mergeRoster, parseRoster, rollToToday, rosterToText, suggest, weekday } from "../shift.js";

const at = (iso) => new Date(iso);
const g = (level, o = {}) => ({ name: "", level, isGate: false, isDouble: false, isAbsent: false, ...o });
const team = [g("strong"), g("strong"), g("mid"), g("mid"), g("mid", { isGate: true })];

describe("shift date (Israel time)", () => {
  test.each([
    ["winter 15:59", "2027-01-02T13:59:00Z", "2027-01-02"],
    ["winter 16:00", "2027-01-02T14:00:00Z", "2027-01-03"],
    ["summer 16:00", "2027-07-01T13:00:00Z", "2027-07-02"],
    ["after midnight", "2027-01-02T22:30:00Z", "2027-01-03"],
    ["month and year end", "2026-12-31T18:00:00Z", "2027-01-01"],
  ])("%s", (_, now, want) => expect(autoDate(at(now))).toBe(want));
  test("weekday", () => expect(weekday("2027-01-03")).toBe("ראשון"));

  const t = { date: "2027-01-03", plan: {}, guards: [g("mid", { name: "א", isDouble: true, isAbsent: true })] };
  test("evening schedule survives until the shift", () => expect(rollToToday(t, at("2027-01-03T05:00:00Z"))).toBe(t));
  test("next shift day clears plan and flags, keeps names", () => {
    const n = rollToToday(t, at("2027-01-03T14:00:00Z"));
    expect(n).toMatchObject({ date: "2027-01-04", plan: null });
    expect(n.guards[0]).toMatchObject({ name: "א", isDouble: false, isAbsent: false });
  });
});

describe("texts", () => {
  test("default message has the control-room briefing and armed names", () => {
    expect(DEFAULT_MESSAGE).toContain("06:50 בבקרה");
    expect(buildMessage(null, [{ name: "אורי" }, { name: "" }])).toContain("*חמושים:*\nאורי\n\n");
  });
  test("custom message with $ is kept literally", () => expect(buildMessage("{חמושים}!", [{ name: "$&" }])).toBe("$&!"));
  test("time ranges are isolated left-to-right, once", () => expect(ltr(ltr("07:00-15:00"))).toBe("\u200e07:00\u200e–\u200e15:00\u200e"));
  test("report numbering and count", () => {
    const r = buildReport({ date: "2027-01-03", profile: { name: "", role: 'אחמ"ש' }, guards: [{ name: "דן", role: "מאבטח" }], armed: [{ name: "" }, { name: "גיל" }], takken: "מלא" });
    expect(r).toContain("(4)");
    expect(r).toContain("*2.* דן - (מאבטח)");
    expect(r).toContain("*4.* גיל - (חמוש)");
  });
});

describe("roster", () => {
  test("parses pasted lists", () =>
    expect(parseRoster('1. דן לוי\n\n• נועה  ברק - ותיק, מאבטחת\nדן לוי\nטל אור - אחמ״ש\nבן-ציון כץ')).toEqual([
      { name: "בן-ציון כץ" }, { name: "דן לוי" }, { name: "טל אור", level: "achmash" }, { name: "נועה ברק", level: "strong", role: "מאבטחת" },
    ]));
  test("text round-trips", () => { const l = parseRoster("א ב - ותיק, מאבטחת\nג ד"); expect(parseRoster(rosterToText(l))).toEqual(l); });
  test("phone preference > shared > default", () =>
    expect(mergeRoster([{ name: "א", level: "strong" }], [{ name: "א" }, { name: "ב" }], { ב: { level: "achmash" } })).toEqual([
      { name: "א", level: "strong", role: "מאבטח" }, { name: "ב", level: "achmash", role: "מאבטח" },
    ]));
  test("suggests by first or last name, without people already in the team", () => {
    const r = [{ name: "דן לוי" }, { name: "לוטם דר" }, { name: "גל לב" }];
    expect(suggest(r, "ל", ["גל לב"]).map((x) => x.name)).toEqual(["דן לוי", "לוטם דר"]);
  });
});

test("different starting seeds give different valid schedules", () => {
  const all = [0, 5e5, 9e7, 8e8].map((s) => generate(team, {}, s));
  all.forEach((s) => expect(validateSched(s, team)).toEqual([]));
  expect(new Set(all.map((s) => JSON.stringify(s))).size).toBe(4);
});
