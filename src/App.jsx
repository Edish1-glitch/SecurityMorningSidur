import React, { useState, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import {
  generate,
  validateSched,
  assignable,
  guardDisplayName as full,
  guardFirstName as first,
  guardPlaceholder,
  SL,
  HOURS,
} from "./scheduling.js";
import {
  ARMED_TOKEN as TOKEN,
  CUTOFF_HOUR,
  DEFAULT_MESSAGE,
  LEVELS as LV,
  addDays as add,
  autoDate,
  buildMessage,
  buildReport,
  defaultTakken,
  formatDate as fmt,
  israelNow as il,
  ltr,
  mergeRoster,
  parseRoster,
  rollToToday,
  rosterToText,
  suggest,
  weekday as wd,
} from "./shift.js";
import { fetchRoster, publishRoster } from "./rosterApi.js";
import { drawImage } from "./image.js";
import { P } from "./icons.js";

const VERSION = __APP_VERSION__,
  ROLES = ["מאבטח", "מאבטחת", "חמוש"];
const STATE_KEY = "mgr_state_v2",
  PROFILE_KEY = "mgr_profile_v1"; // the profile key predates v2, so existing users keep their details
const mk = (level, o = {}) => ({ name: "", level, role: "מאבטח", isDouble: false, isGate: false, isAbsent: false, ...o });
const emptyTeam = () => ({
  guards: [mk("strong"), mk("strong"), mk("mid"), mk("mid"), mk("mid", { isGate: true })],
  armed: [{ name: "" }, { name: "" }],
  plan: null,
  down: { gate: false, cico: false },
});
const read = (k) => {
  try {
    return JSON.parse(localStorage.getItem(k));
  } catch {
    return null;
  }
};
const write = (k, v) => {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch {
    /* private mode: keep working without saving */
  }
};
export const loadState = () =>
  rollToToday({
    theme: "system",
    msg: null,
    toured: false,
    date: autoDate(),
    ...emptyTeam(),
    local: [],
    prefs: {},
    shared: [],
    code: "",
    admin: false,
    ...read(STATE_KEY),
    profile: { name: "", role: 'אחמ"ש', ...read(PROFILE_KEY) },
  });
export const applyTheme = (theme) => {
  document.documentElement.dataset.m =
    theme === "system" ? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light") : theme;
};
const rel = (d) => {
  const t = il().day;
  return d === t ? "היום" : d === add(t, 1) ? "מחר" : "";
};
const Time = ({ children }) => <span className="ltr">{children}</span>;
const I = ({ n, s = 22 }) => (
  <svg
    width={s}
    height={s}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    style={{ flex: "none" }}
  >
    <path d={P[n]} />
  </svg>
);
function Sheet({ title, onClose, children }) {
  const r = useRef(),
    [vv, setVv] = useState(null);
  useEffect(() => {
    r.current?.focus();
    const k = (e) => e.key === "Escape" && onClose(),
      v = visualViewport,
      f = () => setVv({ top: v.offsetTop, height: v.height, bottom: "auto" });
    addEventListener("keydown", k);
    v?.addEventListener("resize", f);
    v?.addEventListener("scroll", f);
    return () => {
      removeEventListener("keydown", k);
      v?.removeEventListener("resize", f);
      v?.removeEventListener("scroll", f);
    };
  }, []);
  return (
    <div className="shade" style={vv || undefined} onClick={onClose}>
      <div
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        ref={r}
        style={{ outline: 0, maxHeight: vv ? vv.height * 0.94 : undefined }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="top">
          <h2>{title}</h2>
          <button className="icon" aria-label="סגירה" onClick={onClose}>
            <I n="x" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
const Switch = ({ on, set, children, disabled }) => (
  <button className="check" role="switch" aria-checked={on} disabled={disabled} onClick={() => set(!on)}>
    <span>{children}</span>
    <span className="sw">
      <i />
    </span>
  </button>
);
const Seg = ({ value, set, items }) => (
  <div className="seg">
    {items.map(([k, l]) => (
      <button key={k} aria-pressed={value === k} onClick={() => set(k)}>
        {l}
      </button>
    ))}
  </div>
);
const Row = ({ title, meta, onClick, cls = "" }) => (
  <button className="row" onClick={onClick}>
    <span className="who">
      <b className={cls}>{title}</b>
      {meta && <span className="meta">{meta}</span>}
    </span>
    <I n="go" s={18} />
  </button>
);
function NameField({ value, roster, taken, onChange, onPick, placeholder }) {
  const [open, setOpen] = useState(false);
  const hits = open ? suggest(roster, value, taken) : [];
  return (
    <>
      <label htmlFor="nm">שם מלא</label>
      <input
        id="nm"
        className="field"
        autoComplete="off"
        value={value}
        placeholder={placeholder}
        onChange={(e) => {
          setOpen(true);
          onChange(e.target.value);
        }}
      />
      {hits.length > 0 && (
        <div className="sugg">
          {hits.map((r) => (
            <button
              key={r.name}
              onClick={() => {
                onPick(r);
                setOpen(false);
              }}
            >
              {r.name}
              <span className="meta">{LV[r.level]}</span>
            </button>
          ))}
        </div>
      )}
    </>
  );
}
const STEPS = [
  [".guards", "מי במשמרת?", "לוחצים על מאבטח כדי לשנות שם, רמה, כפולה או חוסר. אחרי כמה אותיות השם יושלם לבד."],
  [".day", "לאיזה יום?", "מ-16:00 הסידור מוכן אוטומטית למחר. לחיצה על התאריך משנה אותו."],
  [".bar .primary", "יוצרים סידור", "לחיצה אחת מחלקת את כל העמדות לפי הכללים."],
  ["nav button:nth-child(2)", "בודקים ומשתפים", "כאן נמצאת הטבלה. לחיצה על משבצת מחליפה עמדה, ו״סידור אחר״ מציע חלוקה חדשה."],
  ["nav button:nth-child(3)", "דו״ח נוכחות", "הדו״ח מוכן לבד. נשאר לבדוק ולשלוח."],
  [".gear", "הגדרות", "כאן משנים תצוגה, הודעת וואטסאפ ורשימת שמות, ואפשר להפעיל שוב את הסיור."],
];
function Tour({ done }) {
  const [i, setI] = useState(0),
    [b, setB] = useState(null),
    [sel, h, p] = STEPS[i];
  // Measure on every render: rows above the target can appear while the tour is open
  useLayoutEffect(() => {
    const r = document.querySelector(sel)?.getBoundingClientRect();
    if (r && (!b || r.top !== b.top || r.left !== b.left || r.height !== b.height || r.width !== b.width)) setB(r);
  });
  if (!b) return null;
  const low = b.top + b.height / 2 > innerHeight / 2;
  return (
    <>
      <div className="cover" />
      <div className="spot" style={{ left: b.left - 4, top: b.top - 4, width: b.width + 8, height: b.height + 8 }} />
      <div
        className="tip"
        role="dialog"
        aria-label={h}
        style={low ? { bottom: innerHeight - b.top + 20 } : { top: b.bottom + 20 }}
      >
        <h3>{h}</h3>
        <p>{ltr(p)}</p>
        <footer>
          <button className="link" onClick={done}>
            {i < STEPS.length - 1 ? "דלג" : ""}
          </button>
          <span className="meta">
            <Time>
              {i + 1} / {STEPS.length}
            </Time>
          </span>
          <button className="btn primary" onClick={() => (i < STEPS.length - 1 ? setI(i + 1) : done())}>
            {i < STEPS.length - 1 ? "הבא" : "סיום"}
          </button>
        </footer>
      </div>
    </>
  );
}
export default function App() {
  const [t, setT] = useState(loadState),
    { profile, guards, armed, plan, date, down } = t,
    up = (o) => setT((p) => ({ ...p, ...(typeof o === "function" ? o(p) : o) }));
  const [tab, setTab] = useState(() => (t.plan ? "plan" : "team")),
    [edit, setEdit] = useState(null),
    [cell, setCell] = useState(null),
    [sheet, setSheet] = useState(null),
    [showErr, setShowErr] = useState(false),
    [big, setBig] = useState(false),
    [busy, setBusy] = useState(false),
    [toast, setToast] = useState("");
  const [takken, setTakken] = useState(null),
    [draft, setDraft] = useState(null),
    [rosterText, setRosterText] = useState(""),
    [codeText, setCodeText] = useState(""),
    [linkable, setLinkable] = useState(false),
    [linking, setLinking] = useState(false);
  const setDown = (down) => up({ down }),
    roster = useMemo(() => mergeRoster(t.shared, t.local, t.prefs), [t.shared, t.local, t.prefs]);
  useEffect(() => {
    const { profile, ...rest } = t;
    write(STATE_KEY, rest);
    write(PROFILE_KEY, profile);
  }, [t]);
  // Refresh the shared names quietly; any failure just keeps the last copy on this phone.
  const sync = async () => {
    const r = await fetchRoster(t.code);
    if (r.ok) up({ shared: r.names, admin: r.admin });
    else if (r.error === "code") {
      setLinkable(true);
      if (t.code) up({ code: "", admin: false });
    }
  };
  useEffect(() => {
    const f = () => {
      if (document.visibilityState !== "visible") return;
      setT((p) => rollToToday(p));
      sync();
    };
    sync();
    document.addEventListener("visibilitychange", f);
    return () => document.removeEventListener("visibilitychange", f);
  }, [t.code]);
  useEffect(() => {
    const q = matchMedia("(prefers-color-scheme: dark)"),
      f = () => applyTheme(t.theme);
    f();
    q.addEventListener("change", f);
    return () => q.removeEventListener("change", f);
  }, [t.theme]);
  useEffect(() => {
    if (!toast) return;
    const x = setTimeout(() => setToast(""), 2400);
    return () => clearTimeout(x);
  }, [toast]);
  const active = guards.filter((g) => !g.isAbsent),
    absent = guards.find((g) => g.isAbsent),
    short = !!absent,
    gateDown = short && (absent.isGate || down.gate),
    cicoDown = short && down.cico,
    cfg = { gateDown, cicoDown, isShortage: short };
  const sig = JSON.stringify([active.map((g) => [g.level, g.isGate, g.isDouble]), cfg, guards.indexOf(absent)]),
    sched = plan && plan.s[0].length === active.length ? plan.s : null,
    stale = sched && plan.sig !== sig;
  const errors = useMemo(() => (sched ? validateSched(sched, active, cfg) : []), [t]),
    edited = sched && sched.some((r, h) => r.some((c, g) => c !== plan.o[h][g]));
  const upG = (i, o) =>
    up((p) => ({ guards: p.guards.map((g, j) => (j === i ? { ...g, ...o } : o.isAbsent ? { ...g, isAbsent: false } : g)) }));
  const upA = (i, name) => up((p) => ({ armed: p.armed.map((a, j) => (j === i ? { name } : a)) }));
  const taken = [...guards, ...armed].map((g) => g.name.trim());
  const make = () => {
    setBusy(true);
    setTimeout(() => {
      const old = sched && !stale ? JSON.stringify(plan.o) : "";
      let s,
        best = null,
        be = 1e9;
      for (let k = 0; k < 6; k++) {
        s = generate(active, cfg, Math.floor(Math.random() * 1e9));
        const e = validateSched(s, active, cfg).length;
        if (JSON.stringify(s) !== old && e < be) {
          best = s;
          be = e;
        }
        if (be === 0 || (e > 0 && k > 0)) break;
      }
      s = best || s;
      // Remember new names and how each person was last set up, for autocomplete
      up((p) => {
        const prefs = { ...p.prefs },
          known = new Set([...p.shared, ...p.local].map((r) => r.name)),
          local = [...p.local];
        const learn = (name, pref) => {
          name = name.trim().replace(/\s+/g, " ");
          if (!name) return;
          if (pref) prefs[name] = pref;
          if (!known.has(name)) {
            known.add(name);
            local.push({ name });
          }
        };
        p.guards.forEach((g) =>
          learn(g.name, g.isGate ? { ...prefs[g.name.trim()], role: g.role } : { level: g.level, role: g.role }),
        );
        p.armed.forEach((x) => learn(x.name));
        return { plan: { s, o: s.map((r) => [...r]), sig }, prefs, local };
      });
      setBusy(false);
      setTab("plan");
    }, 30);
  };
  const put = (h, g, st) => sched.map((r, i) => r.map((c, j) => (i === h && j === g ? st : c)));
  const dateText = `יום ${wd(date)}, ${fmt(date)}`,
    tpl = t.msg ?? DEFAULT_MESSAGE,
    message = buildMessage(t.msg, armed);
  const share = async () => {
    const cv = await drawImage(sched, active, dateText),
      b = await new Promise((r) => cv.toBlob(r, "image/png")),
      f = new File([b], "sidur-avtaha.png", { type: "image/png" });
    try {
      if (navigator.canShare?.({ files: [f] })) return await navigator.share({ files: [f], title: "סידור אבטחה", text: message });
    } catch (e) {
      if (e.name === "AbortError") return;
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(b);
    a.download = f.name;
    a.click();
    setToast("התמונה נשמרה");
  };
  const copy = async (s) => {
    try {
      await navigator.clipboard.writeText(s);
      setToast("הועתק");
    } catch {
      setToast("ההעתקה לא זמינה כאן");
    }
  };
  const tk = takken ?? defaultTakken(short),
    report =
      draft ??
      buildReport({
        date,
        profile,
        armed,
        takken: tk,
        guards: active.map((g, i) => ({ name: full(g, i, active.length), role: g.role })),
      });
  const eg = typeof edit === "number" ? guards[edit] : null,
    ai = typeof edit === "string" ? +edit[1] : -1,
    close = () => setSheet(null);
  const Main = (
    <button className="btn primary grow" disabled={busy} onClick={make}>
      {busy ? "מחשב…" : stale ? "עדכן סידור" : sched ? "צור סידור אחר" : "צור סידור"}
    </button>
  );
  const openRoster = () => {
    setRosterText(rosterToText(t.admin ? t.shared : t.local.map((r) => ({ ...r, ...t.prefs[r.name] }))));
    setCodeText("");
    setSheet("roster");
  };
  const ERR = {
    code: "הקוד לא נכון",
    too_many: "יותר מדי ניסיונות. נסה שוב בעוד רבע שעה.",
    not_configured: "הרשימה המשותפת עוד לא הופעלה",
    admin_only: "רק מנהל הרשימה יכול לפרסם",
  };
  const link = async () => {
    const code = codeText.trim();
    if (!code) return;
    setLinking(true);
    const r = await fetchRoster(code);
    setLinking(false);
    if (!r.ok) return setToast(ERR[r.error] || "אין חיבור כרגע. נסה שוב.");
    up({ code, shared: r.names, admin: r.admin });
    setRosterText(rosterToText(r.names));
    setToast(`התחברת, ${r.names.length} שמות`);
    if (!r.admin) setSheet(null);
  };
  const saveRoster = async () => {
    const names = parseRoster(rosterText);
    if (t.admin) {
      setLinking(true);
      const r = await publishRoster(t.code, names);
      setLinking(false);
      if (!r.ok) return setToast(ERR[r.error] || "הפרסום לא הצליח. נסה שוב.");
      // the published level/role should win over what this phone remembered
      up((p) => ({
        shared: r.names,
        prefs: Object.fromEntries(Object.entries(p.prefs).filter(([n]) => !r.names.some((x) => x.name === n))),
      }));
      setToast(`פורסמו ${r.names.length} שמות לכולם`);
    } else {
      up({ local: names, prefs: {} });
      setToast(`נשמרו ${names.length} שמות`);
    }
    setSheet("settings");
  };
  return (
    <div className={"app" + (big ? " full" : "")}>
      <header>
        <div>
          <h1>{{ team: "הצוות", plan: "סידור", report: 'דו"ח נוכחות' }[tab]}</h1>
          <button className="day" onClick={() => setSheet("date")}>
            <I n="cal" s={17} />
            {rel(date) && rel(date) + ", "}
            {wd(date)} {fmt(date)}
          </button>
        </div>
        {tab === "plan" && sched && (
          <button className="icon" aria-label={big ? "יציאה ממסך מלא" : "מסך מלא"} onClick={() => setBig(!big)}>
            <I n={big ? "x" : "big"} />
          </button>
        )}
        {!big && (
          <button className="icon gear" aria-label="הגדרות" onClick={() => setSheet("settings")}>
            <I n="gear" />
          </button>
        )}
      </header>
      <main key={tab}>
        {tab === "team" && (
          <>
            {!profile.name && (
              <div className="list">
                <Row title="הוסף את השם שלך" meta="יופיע ראשון בדו״ח הנוכחות" onClick={() => setSheet("me")} />
              </div>
            )}
            {!t.code && linkable && (
              <div className="list" style={{ marginTop: profile.name ? 0 : 10 }}>
                <Row title="חיבור לרשימת השמות" meta="מכניסים קוד צוות פעם אחת" onClick={openRoster} />
              </div>
            )}
            <div className="group" style={{ marginTop: profile.name && (t.code || !linkable) ? 4 : 16 }}>
              <span>מאבטחים</span>
              <span>
                {active.length} מתוך {guards.length} במשמרת
              </span>
            </div>
            <div className="list guards">
              {guards.map((g, i) => (
                <button key={i} className={"row" + (g.isAbsent ? " off" : "")} onClick={() => setEdit(i)}>
                  <span className="who">
                    <b className={g.name ? "" : "empty"}>{g.name || guardPlaceholder(i, guards.length)}</b>
                    <span className="meta">{g.isGate ? "שוער" : LV[g.level]}</span>
                  </span>
                  {g.isDouble && <span className="tag">כפולה</span>}
                  {g.isAbsent && <span className="tag bad">חוסר</span>}
                  <I n="go" s={18} />
                </button>
              ))}
            </div>
            {short && (
              <div className="note">
                <strong>מצב חוסר</strong>
                <div className="meta">אילו עמדות להוריד?</div>
                <Switch on={gateDown} disabled={absent.isGate} set={(v) => setDown({ ...down, gate: v })}>
                  שער{absent.isGate ? " (יורד אוטומטית)" : ""}
                </Switch>
                <Switch on={cicoDown} set={(v) => setDown({ ...down, cico: v })}>
                  CICO
                </Switch>
              </div>
            )}
            <div className="group">
              <span>חמושים, לדו"ח ולהודעה</span>
            </div>
            <div className="list">
              {armed.map((a, i) => (
                <Row key={i} title={a.name || `חמוש ${i + 1}`} cls={a.name ? "" : "empty"} onClick={() => setEdit("a" + i)} />
              ))}
            </div>
          </>
        )}
        {tab === "plan" &&
          (!sched ? (
            <div className="blank">
              <h2>עוד אין סידור</h2>
              <p>{active.length} מאבטחים במשמרת. אפשר ליצור עכשיו או לעדכן קודם את הצוות.</p>
            </div>
          ) : (
            <>
              {!big &&
                (stale ? (
                  <div className="status stale">
                    <I n="warn" s={20} />
                    <span>הצוות השתנה מאז שנוצר הסידור</span>
                  </div>
                ) : errors.length ? (
                  <button className="status bad" aria-expanded={showErr} onClick={() => setShowErr(!showErr)}>
                    <I n="warn" s={20} />
                    <span>{errors.length === 1 ? "כלל אחד לא מתקיים" : `${errors.length} כללים לא מתקיימים`}</span>
                    {showErr ? "הסתר" : "הצג"}
                  </button>
                ) : (
                  <div className="status ok">
                    <I n="ok" s={20} />
                    <span>הסידור תקין</span>
                  </div>
                ))}
              {!big && !stale && showErr && errors.length > 0 && (
                <ul className="errs">
                  {errors.map((e, i) => (
                    <li key={i}>{ltr(e)}</li>
                  ))}
                </ul>
              )}
              <div className="grid" style={{ gridTemplateColumns: `44px repeat(${active.length},minmax(0,1fr))` }}>
                <div />
                {active.map((g, i) => (
                  <div key={i} className="gh">
                    {first(g, i, active)}
                  </div>
                ))}
                {HOURS.map((hr, h) => (
                  <React.Fragment key={h}>
                    <div className={"hr" + (date === il().day && h === il().hour - 7 ? " now" : "")}>{hr.slice(0, 5)}</div>
                    {active.map((g, i) => {
                      const s = sched[h][i];
                      return (
                        <button
                          key={i}
                          className={"cell st-" + s + (plan.o[h][i] !== s ? " edited" : "")}
                          aria-label={`${hr} ${first(g, i, active)} ${SL[s] || "ריק"}`}
                          onClick={() =>
                            stale
                              ? setToast("קודם צריך לעדכן את הסידור")
                              : g.isGate && h < 3 && !gateDown
                                ? setToast("השוער קבוע בשער עד 10:00")
                                : setCell({ h, i })
                          }
                        >
                          {SL[s] || "—"}
                        </button>
                      );
                    })}
                  </React.Fragment>
                ))}
              </div>
              {!big && (
                <>
                  <div className="group">
                    <span>שעות לכל מאבטח</span>
                  </div>
                  <table>
                    <thead>
                      <tr>
                        <th />
                        {Object.keys(SL).map((k) => (
                          <th key={k}>{SL[k]}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {active.map((g, i) => (
                        <tr key={i}>
                          <td>{first(g, i, active)}</td>
                          {Object.keys(SL).map((k) => {
                            const n = sched.filter((r) => r[i] === k).length;
                            return (
                              <td key={k} className={n ? "" : "z"}>
                                {n}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </>
              )}
            </>
          ))}
        {tab === "report" && (
          <>
            <div className="list">
              {active.map((g, i) => {
                const k = guards.indexOf(g);
                return (
                  <div className="row" key={k}>
                    <span className="who">
                      <b>{full(g, i, active.length)}</b>
                    </span>
                    <select
                      className="field"
                      aria-label={"תפקיד " + full(g, i, active.length)}
                      value={g.role}
                      onChange={(e) => {
                        upG(k, { role: e.target.value });
                        setDraft(null);
                      }}
                    >
                      {ROLES.map((r) => (
                        <option key={r}>{r}</option>
                      ))}
                    </select>
                  </div>
                );
              })}
            </div>
            <label htmlFor="tk">תקן</label>
            <input
              id="tk"
              className="field"
              value={ltr(tk)}
              onChange={(e) => {
                setTakken(e.target.value);
                setDraft(null);
              }}
            />
            <div className="group">
              <span>הטקסט שיישלח, אפשר לערוך</span>
              {draft !== null && (
                <button className="link" onClick={() => setDraft(null)}>
                  בטל עריכה
                </button>
              )}
            </div>
            <textarea className="field" aria-label='טקסט הדו"ח' value={report} onChange={(e) => setDraft(e.target.value)} />
          </>
        )}
      </main>
      {!big && (
        <div className="bar">
          {tab === "team" && Main}
          {tab === "plan" &&
            (!sched || stale ? (
              Main
            ) : (
              <>
                {edited ? (
                  <button className="btn" onClick={() => up({ plan: { ...plan, s: plan.o.map((r) => [...r]) } })}>
                    <I n="undo" s={20} />
                    בטל שינויים
                  </button>
                ) : (
                  <button className="btn" disabled={busy} onClick={make}>
                    <I n="swap" s={20} />
                    {busy ? "מחשב…" : "סידור אחר"}
                  </button>
                )}
                <button className="btn primary grow" onClick={share}>
                  <I n="share" s={20} />
                  שתף סידור
                </button>
              </>
            ))}
          {tab === "report" && (
            <>
              <button className="btn" onClick={() => copy(report)}>
                העתק
              </button>
              <button
                className="btn primary grow"
                onClick={() => open("https://wa.me/?text=" + encodeURIComponent(report), "_blank")}
              >
                <I n="share" s={20} />
                שלח ב-WhatsApp
              </button>
            </>
          )}
        </div>
      )}
      {!big && (
        <nav>
          {[
            ["team", "team", "צוות"],
            ["plan", "grid", "סידור"],
            ["report", "doc", 'דו"ח'],
          ].map(([k, n, l]) => (
            <button key={k} aria-current={tab === k ? "page" : undefined} onClick={() => setTab(k)}>
              <I n={n} />
              {l}
              {k === "plan" && sched && (stale || errors.length > 0) && <span className="dot" />}
            </button>
          ))}
        </nav>
      )}
      {eg && (
        <Sheet key={edit} title={eg.isGate ? "שוער" : `מאבטח ${edit + 1}`} onClose={() => setEdit(null)}>
          <NameField
            value={eg.name}
            roster={roster}
            taken={taken}
            placeholder={guardPlaceholder(edit, guards.length)}
            onChange={(name) => upG(edit, { name })}
            onPick={(r) => upG(edit, eg.isGate ? { name: r.name, role: r.role } : { ...r })}
          />
          {!eg.isGate && (
            <>
              <label>רמה</label>
              <Seg value={eg.level} set={(level) => upG(edit, { level })} items={Object.entries(LV)} />
            </>
          )}
          <div style={{ margin: "10px 2px" }}>
            <Switch on={eg.isDouble} set={(v) => upG(edit, { isDouble: v })}>
              משמרת כפולה
            </Switch>
            <Switch
              on={eg.isAbsent}
              set={(v) => {
                upG(edit, { isAbsent: v });
                setDown({ gate: false, cico: false });
                setTakken(null);
                setDraft(null);
              }}
            >
              לא מגיע למשמרת (חוסר)
            </Switch>
          </div>
          <div style={{ display: "flex", gap: 10 }}>
            {edit < guards.length - 1 && (
              <button className="btn grow" onClick={() => setEdit(edit + 1)}>
                המאבטח הבא
              </button>
            )}
            <button className="btn primary grow" onClick={() => setEdit(null)}>
              סיום
            </button>
          </div>
        </Sheet>
      )}
      {ai >= 0 && (
        <Sheet title={`חמוש ${ai + 1}`} onClose={() => setEdit(null)}>
          <NameField
            value={armed[ai].name}
            roster={roster}
            taken={taken}
            onChange={(n) => upA(ai, n)}
            onPick={(r) => upA(ai, r.name)}
          />
          <button className="btn primary" style={{ width: "100%", marginTop: 14 }} onClick={() => setEdit(null)}>
            סיום
          </button>
        </Sheet>
      )}
      {cell && sched && (
        <Sheet
          title={
            <>
              {first(active[cell.i], cell.i, active)}, <Time>{HOURS[cell.h].replace("-", "–")}</Time>
            </>
          }
          onClose={() => setCell(null)}
        >
          {[...new Set([...assignable(cell.h, cfg), ...(gateDown ? [] : ["shaar"])])].map((o) => {
            const cur = sched[cell.h][cell.i] === o,
              who = sched[cell.h].findIndex((s, j) => s === o && j !== cell.i),
              n = validateSched(put(cell.h, cell.i, o), active, cfg).length - errors.length;
            return (
              <button
                key={o}
                className="opt"
                onClick={() => {
                  up({ plan: { ...plan, s: put(cell.h, cell.i, o) } });
                  setCell(null);
                }}
              >
                <span className={"chip st-" + o}>{SL[o]}</span>
                <small>
                  {cur
                    ? "העמדה הנוכחית"
                    : who >= 0
                      ? `כרגע אצל ${first(active[who], who, active)}`
                      : n > 0
                        ? "יפר כללים"
                        : "פנוי"}
                </small>
                {cur ? (
                  <I n="ok" />
                ) : (
                  n > 0 && (
                    <span style={{ color: "var(--warn)" }}>
                      <I n="warn" s={20} />
                    </span>
                  )
                )}
              </button>
            );
          })}
        </Sheet>
      )}
      {sheet === "date" && (
        <Sheet title="לאיזה יום הסידור?" onClose={close}>
          <Seg
            value={date}
            set={(d) => {
              up({ date: d });
              setDraft(null);
              close();
            }}
            items={[
              [il().day, `היום, ${wd(il().day)}`],
              [add(il().day, 1), `מחר, ${wd(add(il().day, 1))}`],
            ]}
          />
          <p className="hint">{ltr(`מ-${CUTOFF_HOUR}:00 נבחר מחר אוטומטית. התאריך מופיע בתמונה ובדו״ח.`)}</p>
        </Sheet>
      )}
      {sheet === "settings" && (
        <Sheet title="הגדרות" onClose={close}>
          <label>תצוגה</label>
          <Seg
            value={t.theme}
            set={(theme) => up({ theme })}
            items={[
              ["light", "בהיר"],
              ["dark", "כהה"],
              ["system", "לפי המכשיר"],
            ]}
          />
          <div className="group">
            <span>אישי</span>
          </div>
          <div className="list" style={{ background: "var(--bg)", boxShadow: "none" }}>
            <Row title="הפרטים שלי" meta={`${profile.name || "לא הוגדר"}, ${profile.role}`} onClick={() => setSheet("me")} />
            <Row title="הודעת וואטסאפ" meta={t.msg === null ? "ברירת מחדל" : "נוסח אישי"} onClick={() => setSheet("msg")} />
            <Row title="רשימת שמות" meta={`${roster.length} שמות${t.code ? ", מתעדכנת אוטומטית" : ""}`} onClick={openRoster} />
          </div>
          <div className="group">
            <span>עזרה</span>
          </div>
          <div className="list" style={{ background: "var(--bg)", boxShadow: "none" }}>
            <Row
              title="איך משתמשים באפליקציה"
              onClick={() => {
                close();
                setTab("team");
                setTimeout(() => up({ toured: false }), 60);
              }}
            />
            <Row title="כללי השיבוץ" onClick={() => setSheet("rules")} />
          </div>
          <button className="link danger" style={{ marginTop: 10 }} onClick={() => setSheet("clear")}>
            נקה את הצוות
          </button>
          <div className="meta" style={{ textAlign: "center" }}>
            גרסה <Time>{VERSION}</Time>
          </div>
        </Sheet>
      )}
      {sheet === "clear" && (
        <Sheet title="לנקות את הצוות?" onClose={close}>
          <p className="hint">השמות, הכפולות והסידור הנוכחי יימחקו. רשימת השמות והפרטים שלך יישארו.</p>
          <div style={{ display: "flex", gap: 10 }}>
            <button className="btn grow" onClick={() => setSheet("settings")}>
              ביטול
            </button>
            <button
              className="btn grow danger"
              onClick={() => {
                up(emptyTeam());
                setDraft(null);
                setTab("team");
                close();
                setToast("הצוות נוקה");
              }}
            >
              נקה
            </button>
          </div>
        </Sheet>
      )}
      {sheet === "me" && (
        <Sheet title="הפרטים שלי" onClose={close}>
          <label htmlFor="nm">שם מלא</label>
          <input
            id="nm"
            className="field"
            value={profile.name}
            onChange={(e) => up({ profile: { ...profile, name: e.target.value } })}
          />
          <label>תפקיד</label>
          <Seg
            value={profile.role}
            set={(role) => up({ profile: { ...profile, role } })}
            items={['אחמ"ש', 'אחמ"שית'].map((r) => [r, r])}
          />
          <button className="btn primary" style={{ width: "100%", marginTop: 14 }} onClick={close}>
            סיום
          </button>
        </Sheet>
      )}
      {sheet === "msg" && (
        <Sheet title="הודעת וואטסאפ" onClose={() => setSheet("settings")}>
          <p className="hint">נשלחת יחד עם תמונת הסידור. במקום {TOKEN} ייכנסו שמות החמושים.</p>
          <textarea
            className="field"
            aria-label="נוסח ההודעה"
            style={{ minHeight: 250 }}
            value={tpl}
            onChange={(e) => up({ msg: e.target.value === DEFAULT_MESSAGE ? null : e.target.value })}
          />
          {!tpl.includes(TOKEN) && <p className="hint danger">{TOKEN} לא מופיע בנוסח, ולכן שמות החמושים לא יישלחו.</p>}
          <label>כך זה ייראה</label>
          <div className="prev">{message}</div>
          <div style={{ display: "flex", gap: 10, marginTop: 14 }}>
            <button className="btn" disabled={t.msg === null} onClick={() => up({ msg: null })}>
              החזר לברירת מחדל
            </button>
            <button className="btn primary grow" onClick={() => setSheet("settings")}>
              סיום
            </button>
          </div>
        </Sheet>
      )}
      {sheet === "roster" && (
        <Sheet title="רשימת שמות" onClose={() => setSheet("settings")}>
          {!t.code && linkable && (
            <>
              <p className="hint">מכניסים קוד צוות פעם אחת, והשמות מתעדכנים לבד בכל פתיחה.</p>
              <label htmlFor="code">קוד צוות</label>
              <div style={{ display: "flex", gap: 10 }}>
                <input
                  id="code"
                  className="field"
                  dir="ltr"
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={codeText}
                  onChange={(e) => setCodeText(e.target.value)}
                />
                <button className="btn primary" disabled={linking || !codeText.trim()} onClick={link}>
                  {linking ? "מתחבר…" : "התחבר"}
                </button>
              </div>
              <div className="group">
                <span>שמות שנשמרו רק בטלפון הזה</span>
              </div>
            </>
          )}
          {t.code && !t.admin ? (
            <>
              <p className="hint">הרשימה מנוהלת במרוכז ומתעדכנת לבד.</p>
              <div className="prev" style={{ maxHeight: 340, overflow: "auto" }}>
                {rosterToText(t.shared) || "הרשימה עוד ריקה"}
              </div>
            </>
          ) : (
            <>
              <p className="hint">
                {t.admin ? "שינוי כאן מגיע לכל מי שמחובר. " : ""}שם אחד בכל שורה. אפשר להוסיף רמה ותפקיד, למשל: נועה ברק - ותיק,
                מאבטחת
              </p>
              <textarea
                className="field"
                aria-label="רשימת השמות"
                style={{ minHeight: 260 }}
                value={rosterText}
                onChange={(e) => setRosterText(e.target.value)}
              />
              <button className="btn primary" style={{ width: "100%", marginTop: 12 }} disabled={linking} onClick={saveRoster}>
                {t.admin ? (linking ? "מפרסם…" : `פרסם ${parseRoster(rosterText).length} שמות לכולם`) : "שמור"}
              </button>
            </>
          )}
          {t.code && (
            <button
              className="link"
              style={{ marginTop: 8 }}
              onClick={() => {
                up({ code: "", admin: false, shared: [] });
                setLinkable(true);
                setSheet("settings");
              }}
            >
              התנתק מהרשימה
            </button>
          )}
        </Sheet>
      )}
      {sheet === "rules" && (
        <Sheet title="כללי השיבוץ" onClose={() => setSheet("settings")}>
          <ul className="rules">
            {[
              "Lenel ו-Bosh מאוישות בכל שעה",
              "CICO פעיל מ-08:00",
              "שער פעיל 07:00–10:00",
              "סיורים ב-07:00–08:00 וב-10:00–15:00",
              "אחרי CICO חובה הפסקה",
              "עד 3 שעות פעילות ברצף",
              "אין שתי הפסקות או שני סיורים ברצף",
              "הפרש של שעת מנוחה אחת לכל היותר בין המאבטחים",
              "כפולה מסיימת ב-CICO",
              "כשגם השער וגם CICO יורדים, סיורים פעיל בכל השעות",
            ].map((r) => (
              <li key={r}>{ltr(r)}</li>
            ))}
          </ul>
        </Sheet>
      )}
      {!t.toured && <Tour done={() => up({ toured: true })} />}
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}
