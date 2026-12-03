const path = require("path");
const pptxgen = require("pptxgenjs");
const SKILL = process.env.SKILL_DIR;
const { applyTheme } = require(path.join(SKILL, "scripts/apply_theme.js"));
const OUT = process.argv[2] || "deck.pptx";

const THEME = {
  name: "MES Core",
  headFontFace: "Malgun Gothic",
  bodyFontFace: "Malgun Gothic",
  colors: {
    dk1: "1F2937", lt1: "FFFFFF", dk2: "17324D", lt2: "EEF2F7",
    accent1: "1F5F8B", accent2: "F2A900", accent3: "0F7B6C", accent4: "C0392B",
    accent5: "64748B", accent6: "2E8B57", hlink: "1F5F8B", folHlink: "64748B",
  },
};

const pres = new pptxgen();
pres.layout = "LAYOUT_WIDE"; // 13.333 x 7.5
pres.title = "MES 코어 업무흐름도";
pres.author = "MES Project";
pres.theme = { headFontFace: THEME.headFontFace, bodyFontFace: THEME.bodyFontFace };
const C = pres.SchemeColor;
const F = "Malgun Gothic";
const SH = pres.shapes;

// geometry
const DX = 0.5, DW = 8.4;            // diagram area
const PX = 9.15, PW = 3.68;          // annotation panel
const TOP = 1.35, BOTTOM = 6.85;

// ---------- layouts ----------
pres.defineSlideMaster({
  title: "TITLE",
  background: { color: C.text2 },
  objects: [
    { placeholder: { options: { name: "title", type: "title", align: "left", x: 0.8, y: 2.3, w: 11.7, h: 1.3, fontSize: 44, bold: true, color: C.background1, fontFace: F, margin: 0, valign: "bottom" }, text: "" } },
    { placeholder: { options: { name: "sub", type: "body", x: 0.8, y: 3.85, w: 11.7, h: 1.1, fontSize: 18, color: C.background2, fontFace: F, margin: 0, valign: "top" }, text: "" } },
    { placeholder: { options: { name: "meta", type: "body", x: 0.8, y: 6.2, w: 11.7, h: 0.5, fontSize: 14, color: C.accent2, fontFace: F, margin: 0 }, text: "" } },
  ],
});
pres.defineSlideMaster({
  title: "SECTION",
  background: { color: C.text2 },
  objects: [
    { placeholder: { options: { name: "num", type: "body", x: 0.8, y: 2.0, w: 4, h: 1.2, fontSize: 60, bold: true, color: C.accent2, fontFace: F, margin: 0, valign: "bottom" }, text: "" } },
    { placeholder: { options: { name: "title", type: "title", align: "left", x: 0.8, y: 3.3, w: 11.7, h: 1.0, fontSize: 38, bold: true, color: C.background1, fontFace: F, margin: 0, valign: "top" }, text: "" } },
    { placeholder: { options: { name: "desc", type: "body", x: 0.8, y: 4.45, w: 11.0, h: 1.2, fontSize: 18, color: C.background2, fontFace: F, margin: 0, valign: "top" }, text: "" } },
  ],
});
pres.defineSlideMaster({
  title: "CONTENT",
  background: { color: C.background1 },
  objects: [
    { placeholder: { options: { name: "title", type: "title", align: "left", x: 0.5, y: 0.3, w: 12.33, h: 0.8, fontSize: 28, bold: true, color: C.text2, fontFace: F, margin: 0, valign: "middle" }, text: "" } },
    { text: { text: FOOTER, options: { x: 0.5, y: 7.05, w: 6, h: 0.3, fontSize: 10, color: C.accent5, fontFace: F, margin: 0 } } },
  ],
  slideNumber: { x: 12.23, y: 7.05, w: 0.6, h: 0.3, fontSize: 10, color: C.accent5, fontFace: F, align: "right" },
});

// ---------- helpers ----------
let cur = "";
function content(title, section) {
  const s = pres.addSlide({ masterName: "CONTENT", sectionTitle: section });
  s.addText(title, { placeholder: "title" });
  cur = title;
  return s;
}
function section(num, title, desc) {
  pres.addSection({ title: `${num} ${title}` });
  const s = pres.addSlide({ masterName: "SECTION", sectionTitle: `${num} ${title}` });
  s.addText(num, { placeholder: "num" });
  s.addText(title, { placeholder: "title" });
  s.addText(desc, { placeholder: "desc" });
  return s;
}

const STY = {
  task: () => ({ fill: { color: C.background1 }, line: { color: C.accent1, width: 1.25 }, color: C.text1 }),
  sys: () => ({ fill: { color: C.accent3 }, line: { color: C.accent3, width: 1 }, color: C.background1 }),
  key: () => ({ fill: { color: C.text2 }, line: { color: C.text2, width: 1 }, color: C.background1 }),
  ok: () => ({ fill: { color: C.accent6 }, line: { color: C.accent6, width: 1 }, color: C.background1 }),
  ng: () => ({ fill: { color: C.accent4 }, line: { color: C.accent4, width: 1 }, color: C.background1 }),
  warn: () => ({ fill: { color: C.accent2, transparency: 70 }, line: { color: C.accent2, width: 1.25 }, color: C.text1 }),
  soft: () => ({ fill: { color: C.background2 }, line: { color: C.background2, width: 1 }, color: C.text1 }),
  end: () => ({ fill: { color: C.accent5 }, line: { color: C.accent5, width: 1 }, color: C.background1 }),
};

function box(s, text, x, y, w, h, style = "task", o = {}) {
  const st = STY[style]();
  const shape = o.shape || SH.ROUNDED_RECTANGLE;
  const opts = {
    shape, x, y, w, h, fill: st.fill, line: st.line,
    fontFace: F, fontSize: o.size || 12, color: st.color, bold: o.bold !== undefined ? o.bold : false,
    align: o.align || "center", valign: o.valign || "middle", margin: o.margin !== undefined ? o.margin : 4,
    objectName: o.name || `node: ${String(Array.isArray(text) ? text[0].text : text).slice(0, 30)}`,
  };
  if (shape === SH.ROUNDED_RECTANGLE) opts.rectRadius = o.r || 0.08;
  if (o.shadow) opts.shadow = { type: "outer", color: "1F2937", opacity: 0.18, blur: 4, offset: 2, angle: 90 };
  s.addText(text, opts);
}
// two-line node: bold title + small detail
function node(s, title, detail, x, y, w, h, style = "task", o = {}) {
  const runs = [{ text: title, options: { bold: true, fontSize: o.tsize || 12, breakLine: !!detail } }];
  if (detail) runs.push({ text: detail, options: { fontSize: o.dsize || 10.5 } });
  box(s, runs, x, y, w, h, style, { ...o, name: `node: ${title}` });
}
function txt(s, text, x, y, w, h, o = {}) {
  s.addText(text, {
    x, y, w, h, fontFace: F, fontSize: o.size || 12, color: o.color || C.text1, bold: !!o.bold,
    align: o.align || "left", valign: o.valign || "top", margin: o.margin !== undefined ? o.margin : 0,
    italic: !!o.italic, isTextBox: true, objectName: o.name || "text",
    paraSpaceAfter: o.psa || 0,
  });
}
function line(s, x1, y1, x2, y2, o = {}) {
  s.addShape(SH.LINE, {
    x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1), h: Math.abs(y2 - y1),
    flipH: x2 < x1, flipV: y2 < y1,
    line: { color: o.color || C.accent5, width: o.width || 1.5, dashType: o.dash || "solid", endArrowType: o.arrow === false ? undefined : "triangle" },
    objectName: "connector",
  });
}
// polyline: arrow head only on last segment
function path_(s, pts, o = {}) {
  for (let i = 0; i < pts.length - 1; i++) {
    const last = i === pts.length - 2;
    line(s, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], { ...o, arrow: last ? o.arrow : false });
  }
}
function label(s, text, x, y, w = 1.2, o = {}) {
  txt(s, text, x, y, w, 0.26, { size: 10, color: o.color || C.accent5, align: o.align || "center", valign: "middle", bold: !!o.bold, name: "edge label" });
}
function marker(s, n, x, y, d = 0.3) {
  s.addText(String(n), {
    shape: SH.OVAL, x, y, w: d, h: d, fill: { color: C.accent2 }, line: { color: C.background1, width: 0.75 },
    fontFace: F, fontSize: 11, bold: true, color: C.text1, align: "center", valign: "middle", margin: 0,
    objectName: `marker ${n}`,
  });
}
function units(str) {
  let u = 0;
  for (const ch of str) u += /[ᄀ-ᇿ㄰-㆏가-힯一-鿿]/.test(ch) ? 1 : 0.56;
  return u;
}
function estLines(str, w, pt) {
  const cap = (w * 72) / pt;
  return str.split("\n").reduce((a, p) => a + Math.max(1, Math.ceil((units(p) * 1.04) / cap)), 0);
}
// annotation panel: items = [[title, body], ...]
function panel(s, items, o = {}) {
  const x = o.x || PX, y = o.y || TOP, w = o.w || PW, h = o.h || BOTTOM - TOP;
  const pt = o.pt || 12;
  s.addShape(SH.ROUNDED_RECTANGLE, { x, y, w, h, fill: { color: C.background2 }, line: { color: C.background2 }, rectRadius: 0.08, objectName: "annotation panel" });
  txt(s, o.title || "설계 주석", x + 0.22, y + 0.15, w - 0.44, 0.32, { size: 13, bold: true, color: C.text2 });
  let cy = y + 0.62;
  const tw = w - 0.8;
  items.forEach(([t, b], i) => {
    const lines = estLines(`${t} ${b}`, tw, pt);
    const hh = lines * (pt * 1.22 / 72) + 0.06;
    marker(s, i + 1, x + 0.2, cy, 0.28);
    s.addText([{ text: t + " ", options: { bold: true, color: C.text2 } }, { text: b }], {
      x: x + 0.6, y: cy - 0.02, w: tw, h: hh, fontFace: F, fontSize: pt, color: C.text1, margin: 0, valign: "top", isTextBox: true, objectName: `annotation ${i + 1}`,
    });
    cy += hh + 0.13;
  });
  if (cy > y + h + 0.02) console.warn(`[panel overflow] "${cur}" needs ${(cy - y).toFixed(2)} of ${h.toFixed(2)}`);
}
// swimlanes
function lanes(s, labels, x, y, w, laneH, lw = 0.95) {
  labels.forEach((lb, i) => {
    const ly = y + i * laneH;
    s.addShape(SH.RECTANGLE, { x, y: ly, w, h: laneH, fill: { color: i % 2 ? C.background1 : C.background2 }, line: { color: C.accent5, width: 0.5 }, objectName: `lane ${lb}` });
    box(s, lb, x, ly, lw, laneH, "key", { shape: SH.RECTANGLE, size: 11.5, bold: true, name: `lane label ${lb}` });
  });
}
function table(s, rows, x, y, colW, o = {}) {
  const head = rows[0].map((t) => ({ text: t, options: { bold: true, color: C.background1, fill: { color: C.text2 }, fontSize: o.hsize || 12 } }));
  const body = rows.slice(1).map((r, ri) =>
    r.map((t, ci) => ({ text: t, options: { color: C.text1, fill: { color: ri % 2 ? C.background1 : C.background2 }, fontSize: o.size || 12, bold: ci === 0 && o.boldFirst } }))
  );
  s.addTable([head, ...body], {
    x, y, w: colW.reduce((a, b) => a + b, 0), colW, fontFace: F, rowH: o.rowH || 0.4, valign: "middle",
    border: { type: "solid", pt: 0.5, color: "CBD5E1" }, margin: 0.06, objectName: o.name || "table",
  });
}

