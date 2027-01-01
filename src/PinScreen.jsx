import { useState, useEffect, useRef } from "react";

// A convenience lock only: it is checked in the browser and visible in the source.
const APP_PIN = "1234";
export const SESSION_KEY = "mgr_auth_v1";

export function PinScreen({ onAuth }) {
  const [digits, setDigits] = useState(["", "", "", ""]);
  const [error, setError] = useState(false);
  const [shake, setShake] = useState(false);
  const box = useRef();
  const focus = (i) => box.current?.children[i]?.focus();
  useEffect(() => focus(0), []);

  const change = (i, val) => {
    if (!/^\d*$/.test(val)) return;
    const next = digits.map((d, j) => (j === i ? val.slice(-1) : d));
    setDigits(next);
    setError(false);
    if (!val) return;
    if (i < 3) return focus(i + 1);
    if (next.join("") === APP_PIN) {
      sessionStorage.setItem(SESSION_KEY, "1");
      return onAuth();
    }
    setError(true); setShake(true); setDigits(["", "", "", ""]);
    setTimeout(() => { setShake(false); focus(0); }, 450);
  };

  return (
    <div className="pin">
      <h1>מנהל משמרות אבטחה</h1>
      <p className="sub">הכנס קוד גישה להמשך</p>
      <div ref={box} className={`boxes${error ? " err" : ""}${shake ? " shake" : ""}`}>
        {digits.map((d, i) => (
          <input key={i} type="password" inputMode="numeric" maxLength={1} value={d} aria-label={`ספרה ${i + 1}`}
            onChange={(e) => change(i, e.target.value)}
            onKeyDown={(e) => e.key === "Backspace" && !d && i > 0 && focus(i - 1)} />
        ))}
      </div>
      <p className="danger" role="alert">{error ? "קוד שגוי, נסה שוב" : "\u00a0"}</p>
    </div>
  );
}
