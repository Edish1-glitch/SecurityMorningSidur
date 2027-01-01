// Scheduling algorithm and its display helpers. Pure JS, no React.
// ─── Constants ────────────────────────────────────────────────────────────────
const HOURS = [
  "07:00-08:00","08:00-09:00","09:00-10:00","10:00-11:00",
  "11:00-12:00","12:00-13:00","13:00-14:00","14:00-15:00",
];
const SL = {
  cico: "CICO", lenel: "Lenel", bosh: "Bosh",
  break: "הפסקה", siyurim: "סיורים", shaar: "שער",
};
const REST = new Set(["break", "siyurim", "shaar"]);

// ─── Scheduling Logic ─────────────────────────────────────────────────────────
function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// cfg = { gateDown, cicoDown, isShortage, maxRest }
function assignable(h, cfg = {}) {
  const s = ["lenel", "bosh", "break"];
  if (h > 0 && !cfg.cicoDown) s.push("cico");
  // Siyurim: all hours when gate+CICO both down; otherwise normal schedule (07, 10–14)
  if (cfg.gateDown && cfg.cicoDown) {
    s.push("siyurim"); // gate+CICO both down → siyurim covers all hours
  } else {
    if (h === 0 || h >= 3) s.push("siyurim"); // normal (regardless of gateDown alone)
  }
  if (!cfg.gateDown && h <= 2) s.push("shaar");
  return s;
}

function consec(h, g, sched) {
  let c = 0;
  for (let i = h - 1; i >= 0; i--) {
    if (sched[i][g] && !REST.has(sched[i][g])) c++; else break;
  }
  return c;
}

function cicoLimit(gIdx, guards) {
  const g = guards[gIdx];
  const achmashCount = guards.filter(x => x.level === "achmash").length;
  const nonAchmash = guards.filter(x => x.level !== "achmash");
  const nonAchmashCount = nonAchmash.length;

  if (g.level === "achmash") {
    if (nonAchmashCount === 0) return Math.ceil(7 / achmashCount);
    const nonAchmashCapacity = nonAchmash.reduce((sum, _, i) => {
      const realIdx = guards.indexOf(nonAchmash[i]);
      const isGate = guards[realIdx].isGate;
      const cap = isGate ? 2 : (guards[realIdx].level === "strong" ? 1 : 2);
      return sum + cap;
    }, 0);
    const deficit = Math.max(0, 7 - nonAchmashCapacity);
    if (deficit === 0) return 0;
    return Math.ceil(deficit / achmashCount);
  }

  const hasAchmash = achmashCount > 0;
  if (g.isGate) return hasAchmash ? 2 : 1;
  if (hasAchmash) {
    if (nonAchmashCount === 0) return 0;
    return Math.ceil(7 / nonAchmashCount);
  }

  const baseLimit = g.level === "strong" ? 1 : 2;
  const totalCapacity = guards.reduce((sum, guard) => {
    if (guard.level === "achmash") return sum;
    return sum + (guard.isGate ? 1 : (guard.level === "strong" ? 1 : 2));
  }, 0);
  if (totalCapacity >= 7) return baseLimit;
  const nonGateEligible = guards.filter(x => x.level !== "achmash" && !x.isGate).length;
  if (nonGateEligible === 0) return baseLimit;
  return baseLimit + Math.ceil((7 - totalCapacity) / nonGateEligible);
}

function canPlaceFix(h, g, st, sched, guards, cfg = {}) {
  if (!assignable(h, cfg).includes(st)) return false;
  if (h > 0 && sched[h - 1][g] === "cico" && st !== "break") return false;
  if (!REST.has(st) && consec(h, g, sched) >= 3) return false;
  if (st === "cico") {
    const cnt = sched.map(r => r[g]).filter(s => s === "cico").length;
    if (cnt >= cicoLimit(g, guards)) return false;
  }
  if (st === "siyurim" && h > 0 && sched[h - 1][g] === "siyurim") return false;
  if (st === "siyurim" && h < 7 && sched[h + 1][g] === "siyurim") return false;
  if (st === "break" && h > 0 && sched[h - 1][g] === "break") return false;
  if (sched[h].some((s, gi) => gi !== g && s === st)) return false;
  return true;
}

function validateSched(sched, guards, cfg = {}) {
  const maxRest = cfg.maxRest || 3;
  const errs = [];
  const achmashCount = guards.filter(x => x.level === "achmash").length;

  for (let h = 0; h < 8; h++) {
    const seen = {};
    sched[h].forEach((s) => {
      if (!s) return;
      if (seen[s]) errs.push(`כפילות ב-${HOURS[h]}: ${SL[s] || s}`);
      seen[s] = true;
    });
  }

  guards.forEach((guard, g) => {
    const gName = guardDisplayName(guard, g, guards.length);
    const row = sched.map(r => r[g]);
    let c = 0;
    row.forEach((s, h) => {
      if (s && !REST.has(s)) c++; else c = 0;
      if (c > 3) errs.push(`${gName}: >3 ברצף@${HOURS[h]}`);
    });
    for (let h = 0; h < 7; h++) {
      if (row[h] === "cico" && row[h + 1] && row[h + 1] !== "break")
        errs.push(`${gName}: אחרי CICO ללא הפסקה`);
    }
    for (let h = 0; h < 7; h++) {
      if (row[h] === "break" && row[h + 1] === "break")
        errs.push(`${gName}: הפסקות ברצף@${HOURS[h]}`);
    }
    const cc = row.filter(s => s === "cico").length;
    const lim = cicoLimit(g, guards);
    if (cc > lim) errs.push(`${gName}: ${cc} CICO (מקס׳ ${lim})`);
    if (guard.isDouble && guard.level !== "achmash" && row[7] !== "cico") {
      // Only flag if no other double guard already occupies CICO at hour 7
      const anotherDoubleHasCico = guards.some((g2, gi2) => gi2 !== g && g2.isDouble && sched[7][gi2] === "cico");
      if (!anotherDoubleHasCico) errs.push(`${gName}: כפולה חייב CICO בשעה האחרונה`);
    }
    for (let h = 0; h < 7; h++) {
      if (row[h] === "siyurim" && row[h + 1] === "siyurim")
        errs.push(`${gName}: סיורים רצוף@${HOURS[h]}`);
    }

    // Required stations per guard (shortage mode relaxes siyurim requirement)
    if (guard.level === "achmash") {
      const required = ["lenel", "bosh", "break"];
      if (achmashCount >= 2 && !cfg.cicoDown) required.push("cico");
      if (!cfg.isShortage) required.push("siyurim");
      required.forEach(r => {
        if (!row.includes(r)) errs.push(`${gName}: חסר ${SL[r] || r}`);
      });
    } else if (guard.isGate) {
      if (!cfg.cicoDown && !row.includes("cico")) errs.push(`${gName}: חסר CICO`);
    } else {
      const required = ["lenel", "bosh", "break"];
      if (!cfg.cicoDown) required.push("cico");
      if (!cfg.isShortage) required.push("siyurim");
      required.forEach(r => {
        if (!row.includes(r)) errs.push(`${gName}: חסר ${SL[r] || r}`);
      });
    }

    // In shortage mode the rest cap is omitted — fewer guards means more rest is unavoidable.
    // The balance check (below) ensures fairness between guards.
    const restCnt = row.filter(s => s === "break" || s === "siyurim").length;
    if (!cfg.isShortage && restCnt > maxRest)
      errs.push(`${gName}: ${restCnt} שעות מנוחה (מקס׳ ${maxRest})`);
  });

  for (let h = 0; h < 8; h++) {
    if (!sched[h].includes("lenel")) errs.push(`${HOURS[h]}: Lenel לא מאויישת`);
    if (!sched[h].includes("bosh"))  errs.push(`${HOURS[h]}: Bosh לא מאויישת`);
  }

  const nonGate = guards.map((g, i) => ({ g, i })).filter(({ g }) => !g.isGate);
  if (nonGate.length > 1) {
    const restCounts = nonGate.map(({ i }) => {
      const row = sched.map(r => r[i]);
      return row.filter(s => s === "break" || s === "siyurim").length;
    });
    const mx = Math.max(...restCounts);
    const mn = Math.min(...restCounts);
    if (mx - mn > 1) errs.push(`חוסר איזון בהפסקות: פער של ${mx - mn} שעות`);
  }
  return errs;
}

function tryGen(seed, guards, cfg = {}) {
  const rand = mulberry32(seed);
  const N = guards.length;
  const sched = Array.from({ length: 8 }, () => Array(N).fill(""));
  const shuffle = (arr) => {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  const free = (h, g) => !sched[h][g];
  const needsBreak = (h, g) => h > 0 && sched[h - 1][g] === "cico";
  const activeConsec = (h, g) => {
    let c = 0;
    for (let i = h - 1; i >= 0; i--) {
      if (sched[i][g] && !REST.has(sched[i][g])) c++; else break;
    }
    return c;
  };

  // Gate guard gets shaar only if station is active
  guards.forEach((g, gi) => {
    if (g.isGate && !cfg.gateDown) for (let h = 0; h < 3; h++) sched[h][gi] = "shaar";
    if (g.isDouble && !sched[7].includes("cico")) sched[7][gi] = "cico";
  });

  // CICO assignment (skip entirely if cicoDown)
  if (!cfg.cicoDown) {
    const achmashCount = guards.filter(x => x.level === "achmash").length;
    const cicoGuards = shuffle(Array.from({ length: N }, (_, i) => i))
      .filter(g => guards[g].level !== "achmash" || achmashCount >= 2);
    for (const g of cicoGuards) {
      const lim = cicoLimit(g, guards);
      const cur = sched.map(r => r[g]).filter(s => s === "cico").length;
      const need = lim - cur;
      if (need <= 0) continue;
      const validHours = shuffle([1, 2, 3, 4, 5, 6, 7]).filter(h =>
        free(h, g) && !sched[h].includes("cico") && activeConsec(h, g) < 3
      );
      let assigned = 0;
      for (const h of validHours) {
        if (assigned >= need) break;
        if (!free(h, g)) continue; // re-check: slot may have been filled by break-after-cico from an earlier iteration
        if (h < 7 && !free(h + 1, g) && sched[h + 1][g] !== "break") continue;
        if (h < 7 && free(h + 1, g) && sched[h + 1].includes("break")) continue;
        // Guard against placing CICO when too few guards remain for mandatory stations at h
        const mandNeed = (sched[h].includes("lenel") ? 0 : 1) + (sched[h].includes("bosh") ? 0 : 1);
        if (mandNeed > 0) {
          const activeCands = Array.from({ length: N }, (_, gi) => gi).filter(gi => {
            if (gi === g) return false;
            if (sched[h][gi]) return false;
            if (guards[gi].isGate && !cfg.gateDown && h < 3) return false;
            if (h > 0 && sched[h - 1][gi] === "cico") return false;
            return true;
          }).length;
          if (activeCands < mandNeed) continue;
        }
        sched[h][g] = "cico";
        if (h < 7 && free(h + 1, g)) sched[h + 1][g] = "break";
        assigned++;
      }
    }
  }

  // Lenel — fallback relaxes consecutive constraint if no ideal candidate
  for (const h of shuffle([0, 1, 2, 3, 4, 5, 6, 7])) {
    if (sched[h].includes("lenel")) continue;
    let cands = shuffle(Array.from({ length: N }, (_, i) => i)).filter(g =>
      free(h, g) && !needsBreak(h, g) && activeConsec(h, g) < 3
    );
    if (!cands.length) cands = shuffle(Array.from({ length: N }, (_, i) => i)).filter(g =>
      free(h, g) && !needsBreak(h, g)
    );
    if (cands.length) sched[h][cands[0]] = "lenel";
  }

  // Bosh — fallback relaxes consecutive constraint if no ideal candidate
  for (const h of shuffle([0, 1, 2, 3, 4, 5, 6, 7])) {
    if (sched[h].includes("bosh")) continue;
    let cands = shuffle(Array.from({ length: N }, (_, i) => i)).filter(g =>
      free(h, g) && !needsBreak(h, g) && activeConsec(h, g) < 3
    );
    if (!cands.length) cands = shuffle(Array.from({ length: N }, (_, i) => i)).filter(g =>
      free(h, g) && !needsBreak(h, g)
    );
    if (cands.length) sched[h][cands[0]] = "bosh";
  }

  // Siyurim — all hours when gate+CICO both down; otherwise normal (07, 10–14)
  const malsHours = (cfg.gateDown && cfg.cicoDown)
    ? [0, 1, 2, 3, 4, 5, 6, 7]
    : [0, 3, 4, 5, 6, 7];

  const maxRest = cfg.maxRest || 3;
  for (const h of shuffle(malsHours)) {
    if (sched[h].includes("siyurim")) continue;
    const cands = shuffle(Array.from({ length: N }, (_, i) => i)).filter(g => {
      if (!free(h, g) || needsBreak(h, g)) return false;
      const curMals   = sched.map(r => r[g]).filter(s => s === "siyurim").length;
      const curBreaks = sched.map(r => r[g]).filter(s => s === "break").length;
      const emptySlots = sched.map(r => r[g]).filter(s => !s).length;
      return (curMals + 1) + curBreaks + (emptySlots - 1) <= maxRest;
    });
    if (cands.length) sched[h][cands[0]] = "siyurim";
  }

  // Fill remaining empty slots
  for (let h = 0; h < 8; h++) {
    for (let g = 0; g < N; g++) {
      if (sched[h][g]) continue;
      const hourBreakTaken = sched[h].some((s, gi) => gi !== g && s === "break");
      const hourMalsTaken  = sched[h].some((s, gi) => gi !== g && s === "siyurim");
      const prevMals       = h > 0 && sched[h - 1][g] === "siyurim";
      const prevBreak      = h > 0 && sched[h - 1][g] === "break";
      const nextMals       = h < 7 && sched[h + 1][g] === "siyurim";
      const malsValid = malsHours.includes(h) && !prevMals && !nextMals && !hourMalsTaken;
      if (malsValid && prevBreak) {
        sched[h][g] = "siyurim";
      } else if (!hourBreakTaken && !prevBreak) {
        sched[h][g] = "break";
      } else if (malsValid) {
        sched[h][g] = "siyurim";
      } else {
        sched[h][g] = "break";
      }
    }
  }
  return sched;
}

function postFix(sched, guards, cfg = {}) {
  const maxRest = cfg.maxRest || 3;
  for (let iter = 0; iter < 20; iter++) {
    let improved = false;
    const errs = validateSched(sched, guards, cfg);
    if (!errs.length) break;

    // Pass 1: assign missing required stations per guard
    const achmashCount = guards.filter(x => x.level === "achmash").length;
    for (let g = 0; g < guards.length && !improved; g++) {
      let needed;
      if (guards[g].level === "achmash") {
        needed = ["lenel", "bosh", "break"];
        if (achmashCount >= 2 && !cfg.cicoDown) needed.push("cico");
        if (!cfg.isShortage) needed.push("siyurim");
      } else if (guards[g].isGate) {
        needed = cfg.cicoDown ? [] : ["cico"];
      } else {
        needed = ["lenel", "bosh", "break"];
        if (!cfg.cicoDown) needed.push("cico");
        if (!cfg.isShortage) needed.push("siyurim");
      }
      for (const need of needed) {
        if (sched.map(r => r[g]).includes(need)) continue;
        for (let h = 0; h < 8; h++) {
          const cur = sched[h][g];
          if (cur === "shaar" || cur === need) continue;
          sched[h][g] = need;
          if (canPlaceFix(h, g, need, sched, guards, cfg) &&
              validateSched(sched, guards, cfg).length < errs.length) {
            improved = true; break;
          }
          sched[h][g] = cur;
        }
        if (improved) break;
      }
    }

    // Pass 2: fix simultaneous breaks → swap to siyurim
    for (let h = 0; h < 8 && !improved; h++) {
      const breakGuards = sched[h].map((s, gi) => gi).filter(gi => sched[h][gi] === "break");
      if (breakGuards.length <= 1) continue;
      for (let k = 1; k < breakGuards.length && !improved; k++) {
        const g = breakGuards[k];
        if (sched[h][g] === "shaar") continue;
        const prev = sched[h][g];
        sched[h][g] = "siyurim";
        if (canPlaceFix(h, g, "siyurim", sched, guards, cfg) &&
            validateSched(sched, guards, cfg).length < errs.length) {
          improved = true;
        } else {
          sched[h][g] = prev;
        }
      }
    }

    // Pass 3: fix rest-limit violations via swap
    for (let g = 0; g < guards.length && !improved; g++) {
      const restCnt = sched.map(r => r[g]).filter(s => s === "break" || s === "siyurim").length;
      if (restCnt <= maxRest) continue;
      for (let h = 0; h < 8 && !improved; h++) {
        const curSt = sched[h][g];
        if (curSt !== "break" && curSt !== "siyurim") continue;
        for (let g2 = 0; g2 < guards.length && !improved; g2++) {
          if (g2 === g) continue;
          const st2 = sched[h][g2];
          if (!st2 || REST.has(st2)) continue;
          const rested2 = sched.map(r => r[g2]).filter(s => s === "break" || s === "siyurim").length;
          if (rested2 >= maxRest) continue;
          sched[h][g]  = st2;
          sched[h][g2] = curSt;
          if (validateSched(sched, guards, cfg).length < errs.length) { improved = true; break; }
          sched[h][g]  = curSt;
          sched[h][g2] = st2;
        }
      }
    }

    // Pass 4: fix consecutive breaks → replace with siyurim
    for (let g = 0; g < guards.length && !improved; g++) {
      for (let h = 1; h < 8 && !improved; h++) {
        if (sched[h][g] !== "break" || sched[h - 1][g] !== "break") continue;
        if (assignable(h, cfg).includes("siyurim") &&
            !sched[h].some((s, gi) => gi !== g && s === "siyurim") &&
            !(h < 7 && sched[h + 1][g] === "siyurim")) {
          sched[h][g] = "siyurim";
          if (validateSched(sched, guards, cfg).length < errs.length) { improved = true; break; }
          sched[h][g] = "break";
        }
        if (!improved &&
            assignable(h - 1, cfg).includes("siyurim") &&
            !sched[h - 1].some((s, gi) => gi !== g && s === "siyurim") &&
            !(h > 1 && sched[h - 2][g] === "siyurim")) {
          sched[h - 1][g] = "siyurim";
          if (validateSched(sched, guards, cfg).length < errs.length) { improved = true; break; }
          sched[h - 1][g] = "break";
        }
      }
    }

    // Pass 5: generic pairwise swap in same hour
    for (let h = 0; h < 8 && !improved; h++) {
      for (let g = 0; g < guards.length && !improved; g++) {
        for (let g2 = g + 1; g2 < guards.length && !improved; g2++) {
          const s1 = sched[h][g], s2 = sched[h][g2];
          if (!s1 || !s2 || s1 === s2) continue;
          if (s1 === "shaar" || s2 === "shaar") continue;
          sched[h][g] = s2; sched[h][g2] = s1;
          if (canPlaceFix(h, g, s2, sched, guards, cfg) &&
              canPlaceFix(h, g2, s1, sched, guards, cfg) &&
              validateSched(sched, guards, cfg).length < errs.length) {
            improved = true;
          } else {
            sched[h][g] = s1; sched[h][g2] = s2;
          }
        }
      }
    }

    if (!improved) break;
  }
}

// `start` is the first seed tried; pass a random one to get a different valid schedule.
function generate(guards, cfg = {}, start = 0) {
  const tryWith = (mr) => {
    const c = { ...cfg, maxRest: mr };
    let best = null, bestE = 9999;
    for (let seed = start; seed < start + 3000; seed++) {
      const s = tryGen(seed, guards, c);
      postFix(s, guards, c);
      const e = validateSched(s, guards, c).length;
      if (e < bestE) { bestE = e; best = s.map(r => [...r]); }
      if (bestE === 0) break;
    }
    return { sched: best, errs: bestE };
  };

  // In shortage mode: no hard rest cap (validateSched skips it).
  // Use a high maxRest so tryGen doesn't over-constrain siyurim assignment.
  // Fairness is enforced by the balance check in validateSched.
  if (cfg.isShortage) {
    const r = tryWith(8);
    return r.sched ?? Array.from({ length: 8 }, () => Array(guards.length).fill(""));
  }

  const r = tryWith(cfg.maxRest || 3);
  return r.sched ?? Array.from({ length: 8 }, () => Array(guards.length).fill(""));
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
function guardPlaceholder(i, total) {
  return i === total - 1 ? "מאבטח שער" : `מאבטח ${i + 1}`;
}
function guardDisplayName(g, i, total) {
  return g.name || guardPlaceholder(i, total);
}
// First name only for schedule table.
// If two guards share the same first name → append first letter of last name: "עידן י."
function guardFirstName(g, i, allGuards) {
  if (!g.name) return guardPlaceholder(i, allGuards.length);
  const parts     = g.name.trim().split(/\s+/);
  const firstName = parts[0];
  // Check if another guard has the same first name
  const hasDup = allGuards.some((g2, j) => {
    if (j === i || !g2.name) return false;
    return g2.name.trim().split(/\s+/)[0] === firstName;
  });
  if (!hasDup) return firstName;
  // Disambiguate with first letter of last name (if available)
  return parts.length >= 2 && parts[1]
    ? `${firstName} ${parts[1][0]}.`
    : firstName;
}

export { generate, validateSched, tryGen, postFix, cicoLimit, mulberry32, assignable, guardPlaceholder, guardDisplayName, guardFirstName, HOURS, SL };
