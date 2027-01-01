import { SL, HOURS, guardFirstName } from "./scheduling.js";
// The shared picture is always light so every chat and printout looks the same.
const c = {
  bg: "#ffffff",
  text: "#14213d",
  mute: "#5a6781",
  line: "#dde3ec",
  accent: "#1f4fd8",
  lenel: ["#d9f2e1", "#135f35"],
  bosh: ["#e8e0fb", "#53309b"],
  cico: ["#d3ebfb", "#0b5580"],
  break: ["#ffedc4", "#7a4b00"],
  siyurim: ["#dde5fb", "#2c47a0"],
  shaar: ["#fbdcdc", "#98252a"],
};
export async function drawImage(sched, guards, dateText) {
  await Promise.all(
    [800, 600].flatMap((w) => [
      document.fonts.load(`${w} 30px "Assistant Variable"`, "א"),
      document.fonts.load(`${w} 30px "Assistant Variable"`, "A1"),
    ]),
  );
  const W = 1080,
    M = 40,
    TW = 190,
    N = guards.length,
    cw = (W - 2 * M - TW) / N,
    RH = 92,
    top = 240,
    H = top + 8 * RH + 40,
    cv = document.createElement("canvas");
  cv.width = W;
  cv.height = H;
  const x = cv.getContext("2d");
  const txt = (s, px, py, sz, wt, col, al = "center", dir = "rtl", max) => {
    x.font = `${wt} ${sz}px "Assistant Variable", Arial`;
    x.fillStyle = col;
    x.textAlign = al;
    x.direction = dir;
    x.textBaseline = "middle";
    while (max && x.measureText(s).width > max && s.length > 2) s = s.replace(/…$/, "").slice(0, -1) + "…";
    x.fillText(s, px, py);
  };
  x.fillStyle = c.bg;
  x.fillRect(0, 0, W, H);
  x.fillStyle = c.accent;
  x.fillRect(0, 0, W, 12);
  txt("סידור משמרת בוקר", W - M, 72, 54, 800, c.text, "right");
  txt(dateText, W - M, 132, 36, 600, c.accent, "right");
  txt("07:00–15:00", M, 72, 36, 600, c.mute, "left", "ltr");
  const col = (i) => W - M - TW - (i + 1) * cw;
  guards.forEach((g, i) =>
    txt(guardFirstName(g, i, guards), col(i) + cw / 2, top - 32, 32, 800, c.text, "center", "rtl", cw - 8),
  );
  HOURS.forEach((hr, h) => {
    const y = top + h * RH;
    x.fillStyle = c.line;
    x.fillRect(M, y - 1, W - 2 * M, 2);
    txt(hr.replace("-", "–"), W - M - TW / 2 + 6, y + RH / 2, 29, 600, c.mute, "center", "ltr");
    guards.forEach((_, i) => {
      const s = sched[h][i];
      if (!s) return;
      x.fillStyle = c[s][0];
      x.beginPath();
      x.roundRect(col(i) + 5, y + 7, cw - 10, RH - 14, 14);
      x.fill();
      txt(SL[s], col(i) + cw / 2, y + RH / 2 + 1, 32, 800, c[s][1]);
    });
  });
  // Deliberately faint copyright line
  txt("© כל הזכויות שמורות ל-GOAT", W / 2, H - 20, 20, 600, "#c3cbd8");
  return cv;
}
