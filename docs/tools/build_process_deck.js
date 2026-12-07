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
    { text: { text: "MES Core · 처리흐름도 v0.2", options: { x: 0.5, y: 7.05, w: 6, h: 0.3, fontSize: 10, color: C.accent5, fontFace: F, margin: 0 } } },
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


// ======================================================================
// Process-flow deck: extra helpers
pres.title = "MES 코어 처리흐름도";
STY.evt = () => ({ fill: { color: C.background1 }, line: { color: C.accent2, width: 1.75, dashType: "dash" }, color: C.text1 });
const TYPE = { io: "key", proc: "task", db: "sys", dec: "warn", evt: "evt", err: "ng", ok: "ok", note: "soft" };
const FOOT = "MES Core · 처리흐름도 v0.2";

class Flow {
  constructor(s, o) {
    Object.assign(this, { x: DX, y: TOP, w: DW, h: BOTTOM - TOP, nw: 1.9, nh: 0.5, dw: 2.1, dh: 0.62 }, o);
    this.s = s; this.cw = this.w / this.cols; this.rh = this.h / this.rows; this.n = {};
  }
  cx(c) { return this.x + this.cw * (c + 0.5); }
  cy(r) { return this.y + this.rh * (r + 0.5); }
  add(id, c, r, type, title, detail, o = {}) {
    const dec = type === "dec";
    const w = o.w || (dec ? this.dw : this.nw), h = o.h || (dec ? this.dh : this.nh);
    const x = this.cx(c) - w / 2 + (o.dx || 0), y = this.cy(r) - h / 2 + (o.dy || 0);
    node(this.s, title, detail, x, y, w, h, TYPE[type], { shape: dec ? SH.DIAMOND : SH.ROUNDED_RECTANGLE, tsize: o.ts || (dec ? 10.5 : 11), dsize: o.ds || 9.5, margin: dec ? 0 : 3 });
    this.n[id] = { x, y, w, h, cx: x + w / 2, cy: y + h / 2 };
    if (o.m) marker(this.s, o.m, x - 0.13, y - 0.13, 0.26);
    return this;
  }
  edge(a, b, o = {}) {
    const A = this.n[a], B = this.n[b];
    let pts;
    const sameC = Math.abs(A.cx - B.cx) < 0.02, sameR = Math.abs(A.cy - B.cy) < 0.02;
    const down = B.cy > A.cy, right = B.cx > A.cx;
    if (o.pts) pts = o.pts(A, B);
    else if (sameC) pts = [[A.cx, down ? A.y + A.h : A.y], [B.cx, down ? B.y : B.y + B.h]];
    else if (sameR) pts = [[right ? A.x + A.w : A.x, A.cy], [right ? B.x : B.x + B.w, B.cy]];
    else if (o.via === "h") pts = [[right ? A.x + A.w : A.x, A.cy], [B.cx, A.cy], [B.cx, down ? B.y : B.y + B.h]];
    else pts = [[A.cx, down ? A.y + A.h : A.y], [A.cx, B.cy], [right ? B.x : B.x + B.w, B.cy]];
    const color = o.color || (o.kind === "no" ? C.accent4 : o.kind === "yes" ? C.accent6 : C.accent5);
    path_(this.s, pts, { color, dash: o.dash, width: 1.25 });
    if (o.label) {
      const [p, q] = [pts[0], pts[1]];
      const vert = Math.abs(p[0] - q[0]) < 0.01;
      if (vert) label(this.s, o.label, p[0] + 0.05 + (o.lx || 0), Math.min(p[1], q[1]) + 0.02 + (o.ly || 0), o.lw || 1.0, { color, align: "left" });
      else label(this.s, o.label, Math.min(p[0], q[0]) + (o.lx || 0), p[1] - 0.27 + (o.ly || 0), o.lw || Math.max(Math.abs(q[0] - p[0]), 0.6), { color, align: "center" });
    }
    return this;
  }
}
function errLabel(s, text, x, y, w = 1.6) { txt(s, text, x, y, w, 0.26, { size: 9.5, color: C.accent4, bold: true, valign: "middle", name: "error label" }); }

// sequence diagram
function seq(s, parts, msgs, o = {}) {
  const x = o.x || DX, y = o.y || TOP, w = o.w || DW, h = o.h || BOTTOM - TOP;
  const cw = w / parts.length, hx = (i) => x + cw * (i + 0.5);
  const hh = 0.5, top = y + hh + 0.15, step = (y + h - top) / msgs.length;
  parts.forEach((p, i) => {
    box(s, p, hx(i) - (cw - 0.2) / 2, y, cw - 0.2, hh, i === o.sysIdx ? "sys" : "key", { size: 11.5, bold: true });
    line(s, hx(i), y + hh, hx(i), y + h, { arrow: false, dash: "dash", color: C.accent5, width: 0.75 });
  });
  msgs.forEach(([f, t, text, mo = {}], k) => {
    const yy = top + step * (k + 0.62);
    const color = mo.color || C.text2;
    if (f === t) {
      box(s, text, hx(f) + 0.08, yy - 0.2, cw - 0.25, 0.36, mo.style || "soft", { size: 9.5, align: "left", margin: 4 });
    } else {
      line(s, hx(f), yy, hx(t), yy, { color, dash: mo.dash, width: 1.25 });
      const lx = Math.min(hx(f), hx(t)), lw = Math.abs(hx(t) - hx(f));
      txt(s, text, lx + 0.05, yy - 0.27, lw - 0.1, 0.25, { size: 9.5, color, align: "center", valign: "bottom", name: "message" });
    }
    if (mo.m) marker(s, mo.m, x - 0.05, yy - 0.13, 0.26);
  });
}
function contentP(title, section) {
  const s = content(title, section);
  return s;
}

// ======================================================================
// 1. Title
pres.addSection({ title: "표지·개요" });
{
  const s = pres.addSlide({ masterName: "TITLE", sectionTitle: "표지·개요" });
  s.addText("MES 코어 처리흐름도", { placeholder: "title" });
  s.addText("LOT 번호 운영체계 · 단위 사용체계, 그리고 SPEC-LOT-001 · SPEC-UOM-001\n기능을 어떤 순서와 구조로 처리·구현할지 정리한 문서", { placeholder: "sub" });
  s.addText("v0.2 · 2026-12-02 · 검토용", { placeholder: "meta" });
  s.addNotes("이 문서는 업무흐름도(무엇을 하는가)와 운영명세서(규칙과 데이터)를 바탕으로, 각 기능을 프로그램에서 어떤 순서로 처리하고 어디에 무엇을 저장하는지를 흐름도로 정리한 구현 설계 문서입니다.\n운영명세서는 이후 구체화하면서 보완하고, 이 처리흐름도는 개발 착수 전 처리 방식에 대한 합의를 목적으로 합니다.");
}

// 2. Overview + legend
{
  const s = content("문서 개요와 흐름도 읽는 법", "표지·개요");
  txt(s, "목적", 0.5, 1.45, 5.6, 0.35, { size: 16, bold: true, color: C.text2 });
  txt(s, [
    { text: "명세서의 각 기능이 요청부터 응답까지 어떤 순서로 처리되는지 보여줍니다.", options: { breakLine: true } },
    { text: "분기 조건, DB에 쓰는 시점, 이벤트 발행 시점, 오류가 나는 지점을 한 장에서 확인할 수 있게 그렸습니다.", options: { breakLine: true } },
    { text: "앞부분(01·02)은 운영 방식을, 뒷부분(03~05)은 구현 방식을 설명하고, 개발 상세는 부록에 있습니다." },
  ], 0.5, 1.9, 5.6, 2.4, { size: 14, psa: 10 });
  txt(s, "흐름도 기호", 6.6, 1.45, 6, 0.35, { size: 16, bold: true, color: C.text2 });
  const L = [
    ["io", "입력 · 출력", "API 요청, 응답, 시작·끝"],
    ["proc", "처리 로직", "계산, 환산, 검증 등 메모리 처리"],
    ["dec", "판단", "조건 분기"],
    ["db", "DB 쓰기", "INSERT · UPDATE · 재고 반영"],
    ["evt", "이벤트 · 외부", "outbox 기록, 외부 연동"],
    ["err", "오류", "롤백 후 오류 코드 응답"],
  ];
  L.forEach(([t, a, b], i) => {
    const cx = 6.6 + (i % 2) * 3.15, cy = 1.95 + Math.floor(i / 2) * 0.85;
    const w = t === "dec" ? 1.05 : 1.0, h = t === "dec" ? 0.6 : 0.5;
    box(s, "", cx, cy + (0.6 - h) / 2, w, h, TYPE[t], { shape: t === "dec" ? SH.DIAMOND : SH.ROUNDED_RECTANGLE });
    txt(s, a, cx + 1.2, cy, 1.9, 0.3, { size: 12, bold: true, color: C.text2 });
    txt(s, b, cx + 1.2, cy + 0.3, 1.95, 0.3, { size: 10, color: C.accent5 });
  });
  marker(s, 1, 6.6, 4.62);
  txt(s, "번호 마커는 오른쪽 '구현 주석' 패널의 번호와 연결됩니다", 7.0, 4.6, 5.8, 0.32, { size: 12, valign: "middle" });
  const parts = [["01", "LOT 번호 운영체계", "번호 생성·유지, 역추적·순추적"], ["02", "단위 사용체계", "입고·작업지시·공정·생산·포장"], ["03", "LOT 기능별 처리흐름", "입고, 상태, 공정 실행, 취소, 추적"], ["04", "단위 기능별 처리흐름", "환산, 이중 단위, 소요량"], ["05", "구현 계획", "개발 순서, 테스트, 확인 사항"]];
  parts.forEach(([n, t, d], i) => {
    const x = 0.5 + i * 2.48;
    s.addShape(SH.ROUNDED_RECTANGLE, { x, y: 5.3, w: 2.36, h: 1.35, fill: { color: C.background2 }, line: { color: C.background2 }, rectRadius: 0.08, objectName: `part ${n}` });
    txt(s, n, x + 0.15, 5.4, 0.6, 0.45, { size: 18, bold: true, color: C.accent2 });
    txt(s, t, x + 0.7, 5.4, 1.6, 0.5, { size: 12, bold: true, color: C.text2, valign: "middle" });
    txt(s, d, x + 0.15, 5.95, 2.1, 0.65, { size: 10.5 });
  });
  s.addNotes("흐름도는 여섯 가지 기호로 그렸습니다. 특히 청록색 'DB 쓰기' 상자가 실제로 데이터가 바뀌는 지점이고, 하나의 요청 안에서 이 상자들은 모두 같은 DB 트랜잭션입니다. 주황 점선 상자는 outbox 기록 또는 외부 연동이며, 실제 외부 전송은 커밋 이후에 일어납니다.\n문서는 공통 처리 구조 → LOT → 단위 → 구현 계획 순서입니다.");
}


// ======================================================================
section("01", "LOT 번호 운영체계", "LOT 번호가 언제 생기고, 어떻게 이어지며,\n그 연결로 어떻게 역추적 · 순추적을 하는지");
const S1 = "01 LOT 번호 운영체계";

// N1. LOT number basics
{
  const s = content("LOT 번호, 이것만 알면 됩니다", S1);
  box(s, [{ text: "LOT 번호란?  ", options: { bold: true, color: C.accent2 } }, { text: "같은 조건에서 들어오거나 만들어진 물건 묶음에 붙이는 '주민번호'입니다. 물건이 움직일 때마다 이 번호를 스캔해서 기록합니다." }],
    0.5, TOP, 12.33, 0.7, "key", { size: 14, align: "left", margin: 12 });
  txt(s, "★ 새 번호가 생기는 4가지 순간", 0.5, TOP + 0.95, 6.0, 0.35, { size: 15, bold: true, color: C.text2 });
  const NEW = [
    ["외부에서 들어올 때", "원자재 입고", "R261201-0001"],
    ["생산을 시작할 때", "작업지시로 작업 시작", "S261202-0001"],
    ["쪼갤 때", "불량 분리 · 일부 이동", "S261202-0001-01"],
    ["합치거나 성질이 바뀔 때", "병합 · 배합 · 열처리 배치", "S261204-0002"],
  ];
  NEW.forEach(([t, d, ex], i) => {
    const x = 0.5 + (i % 2) * 3.05, y = TOP + 1.4 + Math.floor(i / 2) * 1.65;
    s.addShape(SH.ROUNDED_RECTANGLE, { x, y, w: 2.9, h: 1.5, fill: { color: C.accent2, transparency: 75 }, line: { color: C.accent2, width: 1.25 }, rectRadius: 0.08, objectName: `new ${t}` });
    marker(s, i + 1, x + 0.15, y + 0.15, 0.3);
    txt(s, t, x + 0.55, y + 0.13, 2.25, 0.35, { size: 14, bold: true, color: C.text2, valign: "middle" });
    txt(s, d, x + 0.2, y + 0.6, 2.6, 0.3, { size: 12 });
    txt(s, "예) " + ex, x + 0.2, y + 0.98, 2.6, 0.35, { size: 12, bold: true, color: C.accent1 });
  });
  txt(s, "번호가 그대로인 순간", 6.83, TOP + 0.95, 6.0, 0.35, { size: 15, bold: true, color: C.text2 });
  const KEEP = [
    ["검사 합격 · 불합격", "상태만 바뀝니다 (검사대기 → 가용 / 보류)"],
    ["창고 이동 · 현장 불출", "위치만 바뀝니다"],
    ["공정 이동 (프레스 → 용접 → 도장)", "같은 번호로 공정 기록만 쌓입니다"],
    ["생산 완료 후 창고 입고", "생산 때 받은 번호 그대로 재고가 됩니다"],
  ];
  KEEP.forEach(([t, d], i) => {
    const y = TOP + 1.4 + i * 0.82;
    s.addShape(SH.ROUNDED_RECTANGLE, { x: 6.83, y, w: 6.0, h: 0.7, fill: { color: C.background2 }, line: { color: C.background2 }, rectRadius: 0.06, objectName: `keep ${t}` });
    txt(s, t, 7.0, y, 2.9, 0.7, { size: 12.5, bold: true, color: C.text2, valign: "middle" });
    txt(s, d, 9.9, y, 2.85, 0.7, { size: 11.5, valign: "middle" });
  });
  box(s, [{ text: "추적이 되는 이유  ", options: { bold: true, color: C.accent2 } }, { text: "새 번호가 생길 때마다 시스템이 '어느 번호에서 왔는지(부모 → 자식)'를 자동으로 기록합니다. 작업자는 바코드만 스캔하면 됩니다." }],
    0.5, TOP + 4.85, 12.33, 0.65, "key", { size: 13, align: "left", margin: 12 });
  s.addNotes("LOT 번호 운영의 핵심은 '꼭 필요할 때만 새 번호를 만든다'입니다.\n새 번호가 생기는 경우는 네 가지뿐입니다: 외부에서 들어올 때, 생산을 시작할 때, 쪼갤 때, 합치거나 성질이 바뀔 때. 나머지(검사, 이동, 공정 이동, 창고 입고)는 번호를 그대로 두고 상태나 위치만 바꿉니다.\n이렇게 하면 현장은 물건 하나에 라벨 하나만 관리하면 되고, 시스템은 번호가 바뀌는 순간마다 부모-자식 관계를 기록해 추적을 가능하게 합니다.");
}

// N2. Number format
{
  const s = content("LOT 번호 구조: 번호만 봐도 무엇인지 알 수 있게", S1);
  const segs = [["P", "구분 문자", "R 자재 · S 반제품 · P 완제품", "accent2"], ["261203", "날짜", "입고일 또는 작업 시작일 (YYMMDD)", "text2"], ["0001", "순번", "사이트별로 매일 0001부터", "accent1"], ["01", "분할 순번", "쪼갰을 때만 붙음", "accent5"]];
  let x = 0.6;
  const ws = [1.4, 2.3, 1.7, 1.1];
  segs.forEach(([v, t, d, col], i) => {
    s.addText(v, { shape: SH.ROUNDED_RECTANGLE, x, y: TOP + 0.1, w: ws[i], h: 0.9, rectRadius: 0.06, fill: { color: C[col] }, line: { color: C[col] }, fontFace: F, fontSize: 30, bold: true, color: col === "accent2" ? C.text1 : C.background1, align: "center", valign: "middle", margin: 0, objectName: `seg ${t}` });
    txt(s, t, x, TOP + 1.08, ws[i] + 0.25, 0.3, { size: 13, bold: true, color: C.text2 });
    txt(s, d, x, TOP + 1.38, ws[i] + 0.25, 0.6, { size: 10.5, color: C.accent5 });
    x += ws[i];
    if (i < 3) { txt(s, "-", x, TOP + 0.1, 0.35, 0.9, { size: 30, bold: true, color: C.text2, align: "center", valign: "middle" }); x += 0.35; }
  });
  txt(s, "= 완제품, 2026년 12월 3일 생산 시작, 그날 첫 번째 LOT을 쪼갠 첫 번째 묶음", 8.45, TOP + 0.2, 4.38, 0.8, { size: 13, color: C.text2, bold: true });
  table(s, [
    ["구분", "번호 예시", "언제 생기나", "날짜 기준", "라벨은 어디에"],
    ["자재 LOT", "R261201-0001", "입고 등록할 때", "입고일", "입고한 자재 포장(코일·롤·박스)"],
    ["반제품 LOT", "S261202-0001", "생산 작업을 시작할 때", "작업 시작일", "공정을 따라 다니는 작업표(런카드)"],
    ["완제품 LOT", "P261203-0001", "생산 작업을 시작할 때", "작업 시작일", "런카드 → 포장 후 제품 라벨"],
    ["분할 LOT", "S261202-0001-01", "불량 분리 · 일부 이동", "(부모 번호 사용)", "떼어낸 물건"],
    ["병합 · 배치 LOT", "S261204-0002", "합치거나 배치 공정에서", "처리일", "합친 물건"],
    ["(참고) 출하번호", "SH261205-001", "출하 확정할 때", "출하일", "출하 서류 · 팔레트"],
  ], 0.5, TOP + 2.1, [1.8, 2.3, 2.6, 1.9, 3.73], { size: 12, hsize: 12.5, rowH: 0.44, boldFirst: true, name: "lot number table" });
  s.addNotes("기본 번호 형식을 제안합니다: 구분 문자 1자리 + 날짜 6자리 + 순번 4자리, 분할하면 뒤에 2자리를 붙입니다.\n공급사가 붙인 LOT 번호는 우리 번호에 넣지 않고 별도 항목으로 기록합니다. 공급사마다 형식이 제각각이기 때문입니다. 대신 역추적 결과에는 공급사 LOT이 함께 표시됩니다.\n번호 형식은 고객사마다 설정으로 바꿀 수 있습니다. 예를 들어 사출처럼 설비·교대별로 LOT을 나누는 공장은 P261203-M02A-001처럼 설비 코드와 교대를 넣을 수 있습니다. 다만 운영을 시작한 뒤에는 형식을 바꾸지 않는 것이 좋습니다.\n출하번호는 LOT 번호가 아니지만, 어느 LOT이 어느 고객에게 갔는지 연결하는 순추적의 마지막 고리입니다.");
}

// N3. LOT numbers on the business flow
{
  const s = content("업무흐름 위의 LOT 번호 한눈에 보기", S1);
  const LX = 0.5, lw = 1.0, x0 = LX + lw + 0.08, cwid = (12.83 - x0) / 7, nw = cwid - 0.14;
  const CX = (c) => x0 + c * cwid + 0.07;
  const heads = ["① 입고", "② 수입검사", "③ 반제품 생산", "④ 반제품 입고", "⑤ 완제품 생산", "⑥ 출하검사", "⑦ 출하"];
  heads.forEach((h, i) => box(s, h, CX(i), TOP, nw, 0.42, "key", { size: 12, bold: true }));
  const lanes_ = [["자재", TOP + 0.55, 1.65], ["반제품", TOP + 2.28, 1.35], ["완제품\n· 출하", TOP + 3.71, 1.0]];
  lanes_.forEach(([t, y, h], i) => {
    s.addShape(SH.RECTANGLE, { x: LX, y, w: 12.33, h, fill: { color: i % 2 ? C.background1 : C.background2 }, line: { color: C.accent5, width: 0.5 }, objectName: `lane ${t}` });
    box(s, t, LX, y, lw, h, "key", { shape: SH.RECTANGLE, size: 12, bold: true });
  });
  // RM lots
  const rm = [["R261201-0001 ★", "코일"], ["R261201-0002 ★", "볼트"], ["R261201-0003 ★", "도료"]];
  rm.forEach(([a, b], i) => node(s, a, b, CX(0), TOP + 0.65 + i * 0.52, nw, 0.45, "warn", { tsize: 10.5, dsize: 9 }));
  node(s, "번호 그대로", "3개 LOT 모두 합격\n상태만 '가용'으로", CX(1), TOP + 0.65, nw, 1.49, "soft", { tsize: 11.5, dsize: 10 });
  line(s, CX(0) + nw, TOP + 1.39, CX(1), TOP + 1.39, { dash: "dash", color: C.accent5 });
  // SF
  node(s, "S261202-0001 ★", "WO-261202-001\n프레스→도장 번호 유지", CX(2), TOP + 2.36, nw, 0.75, "warn", { tsize: 11, dsize: 9 });
  node(s, "-0001-01 ★ 불량 20 EA 보류", "", CX(2), TOP + 3.2, nw, 0.36, "ng", { tsize: 9.5 });
  line(s, CX(2) + nw / 2, TOP + 3.11, CX(2) + nw / 2, TOP + 3.2, { color: C.accent4 });
  node(s, "S261202-0001", "반제품 창고 980 EA\n(번호 그대로)", CX(3), TOP + 2.36, nw, 0.75, "soft", { tsize: 11, dsize: 9 });
  line(s, CX(2) + nw, TOP + 2.73, CX(3), TOP + 2.73, { dash: "dash", color: C.accent5 });
  // FG
  node(s, "P261203-0001 ★", "WO-261203-002 · 조립 → 포장\n24 EA/BOX", CX(4), TOP + 3.79, nw, 0.84, "warn", { tsize: 11, dsize: 9 });
  node(s, "P261203-0001", "합격 → 제품 창고\n(번호 그대로)", CX(5), TOP + 3.79, nw, 0.84, "soft", { tsize: 11, dsize: 9 });
  node(s, "SH261205-001", "고객 A · 20 BOX\nP261203-0001 연결", CX(6), TOP + 3.79, nw, 0.84, "evt", { tsize: 11, dsize: 9 });
  line(s, CX(4) + nw, TOP + 4.21, CX(5), TOP + 4.21, { dash: "dash", color: C.accent5 });
  line(s, CX(5) + nw, TOP + 4.21, CX(6), TOP + 4.21, { color: C.text2 });
  // consumption arrows
  path_(s, [[CX(1) + nw, TOP + 1.0], [CX(2) + nw / 2, TOP + 1.0], [CX(2) + nw / 2, TOP + 2.36]], { color: C.text2, width: 2 });
  label(s, "코일·도료 투입", CX(2) + nw / 2 + 0.05, TOP + 1.95, 1.4, { color: C.text2, align: "left", bold: true });
  path_(s, [[CX(1) + nw, TOP + 1.8], [CX(4) + nw * 0.3, TOP + 1.8], [CX(4) + nw * 0.3, TOP + 3.79]], { color: C.text2, width: 2 });
  label(s, "볼트 투입", CX(4) + nw * 0.3 + 0.05, TOP + 2.0, 1.0, { color: C.text2, align: "left", bold: true });
  path_(s, [[CX(3) + nw, TOP + 2.95], [CX(4) + nw * 0.7, TOP + 2.95], [CX(4) + nw * 0.7, TOP + 3.79]], { color: C.text2, width: 2 });
  label(s, "반제품 투입", CX(4) + nw * 0.7 + 0.05, TOP + 3.2, 1.1, { color: C.text2, align: "left", bold: true });
  // legend
  const ly = TOP + 4.95;
  box(s, "★", 0.5, ly, 0.45, 0.4, "warn", { size: 13, bold: true });
  txt(s, "새 LOT 번호 생성 (라벨 출력)", 1.0, ly, 2.6, 0.4, { size: 11.5, valign: "middle" });
  line(s, 3.7, ly + 0.2, 4.4, ly + 0.2, { dash: "dash", color: C.accent5 });
  txt(s, "같은 번호 유지 (상태·위치만 변경)", 4.5, ly, 3.0, 0.4, { size: 11.5, valign: "middle" });
  line(s, 7.6, ly + 0.2, 8.3, ly + 0.2, { color: C.text2, width: 2 });
  txt(s, "투입: 부모 → 자식 연결 자동 기록 (추적의 근거)", 8.4, ly, 4.4, 0.4, { size: 11.5, valign: "middle", bold: true });
  s.addNotes("예시 이야기: 브래킷(완제품)을 만드는 공장입니다.\n① 12월 1일 코일·볼트·도료가 입고되어 R261201-0001~0003 세 번호가 생기고 라벨을 붙입니다. 코일의 공급사 LOT(A-7781)은 따로 기록합니다.\n② 수입검사에 합격해도 번호는 그대로이고 상태만 '가용'이 됩니다.\n③ 12월 2일 반제품(블랭크) 작업을 시작하면 S261202-0001이 생기고, 코일과 도료를 스캔해 투입하면 'R0001·R0003 → S0001' 연결이 자동 기록됩니다. 프레스에서 도장으로 공정이 바뀌어도 번호는 그대로입니다. 불량 20개는 S261202-0001-01로 떼어 보류합니다.\n④ 반제품은 같은 번호로 반제품 창고에 들어갑니다.\n⑤ 12월 3일 완제품 조립을 시작하면 P261203-0001이 생기고, 반제품과 볼트를 투입합니다.\n⑥ 출하검사에 합격해도 번호는 그대로입니다.\n⑦ 12월 5일 고객 A에게 출하하면 출하번호 SH261205-001에 P261203-0001이 연결됩니다.\n결과적으로 '고객 A의 제품 ↔ 완제품 LOT ↔ 반제품 LOT ↔ 원자재 LOT ↔ 공급사 LOT'이 모두 이어집니다.");
}

// N4. Trace at a glance
{
  const s = content("역추적 · 순추적 한눈에 보기", S1);
  const x0 = 2.0, pitch = 1.8, nw = 1.62, nh = 0.62;
  const X = (c) => x0 + c * pitch;
  // backward
  const y1 = TOP, h1 = 2.45;
  s.addShape(SH.ROUNDED_RECTANGLE, { x: 0.5, y: y1, w: 12.33, h: h1, fill: { color: C.background2 }, line: { color: C.accent1, width: 1.25 }, rectRadius: 0.06, objectName: "backward band" });
  box(s, [{ text: "◀ 역추적", options: { bold: true, fontSize: 15, breakLine: true } }, { text: "제품에서\n원인 찾기", options: { fontSize: 11 } }], 0.6, y1 + 0.1, 1.25, h1 - 0.2, "key", { margin: 4 });
  txt(s, "질문: 고객 A가 브래킷 불량을 신고했다. 무엇으로 만들었나?", X(0), y1 + 0.08, 9.5, 0.32, { size: 12.5, bold: true, color: C.accent1 });
  const by = y1 + 0.55;
  node(s, "SH261205-001", "고객 A 출하", X(0), by + 0.5, nw, nh, "evt");
  node(s, "P261203-0001", "완제품", X(1), by + 0.5, nw, nh, "task");
  node(s, "S261202-0001", "반제품", X(2), by, nw, nh, "task");
  node(s, "R261201-0002", "볼트", X(2), by + 1.0, nw, nh, "task");
  node(s, "R261201-0001", "코일", X(3), by, nw, nh, "task");
  node(s, "R261201-0003", "도료", X(3), by + 1.0, nw, nh, "task");
  node(s, "공급사 LOT A-7781", "코일 공급사", X(4), by, nw, nh, "task");
  const c1 = C.accent1;
  line(s, X(0) + nw, by + 0.81, X(1), by + 0.81, { color: c1, width: 1.75 });
  path_(s, [[X(1) + nw, by + 0.81], [X(1) + nw + 0.09, by + 0.81], [X(1) + nw + 0.09, by + 0.31], [X(2), by + 0.31]], { color: c1, width: 1.75 });
  path_(s, [[X(1) + nw + 0.09, by + 0.81], [X(1) + nw + 0.09, by + 1.31], [X(2), by + 1.31]], { color: c1, width: 1.75 });
  line(s, X(2) + nw, by + 0.31, X(3), by + 0.31, { color: c1, width: 1.75 });
  path_(s, [[X(2) + nw + 0.09, by + 0.31], [X(2) + nw + 0.09, by + 1.31], [X(3), by + 1.31]], { color: c1, width: 1.75 });
  line(s, X(3) + nw, by + 0.31, X(4), by + 0.31, { color: c1, width: 1.75 });
  box(s, [{ text: "답 ", options: { bold: true, breakLine: true } }, { text: "원인 후보: 반제품 S261202-0001, 볼트·코일·도료 LOT, 코일 공급사 LOT A-7781 → 각 LOT의 검사 결과·작업 기록 확인" }], X(5) - 0.05, by - 0.05, 12.83 - X(5) - 0.05, 1.75, "key", { size: 10.5, align: "left", margin: 6 });
  // forward
  const y2 = TOP + 2.65, h2 = 2.45;
  s.addShape(SH.ROUNDED_RECTANGLE, { x: 0.5, y: y2, w: 12.33, h: h2, fill: { color: C.background2 }, line: { color: C.accent4, width: 1.25 }, rectRadius: 0.06, objectName: "forward band" });
  box(s, [{ text: "순추적 ▶", options: { bold: true, fontSize: 15, breakLine: true } }, { text: "원인에서\n영향 범위 찾기", options: { fontSize: 11 } }], 0.6, y2 + 0.1, 1.25, h2 - 0.2, "ng", { margin: 4 });
  txt(s, "질문: 코일 R261201-0001에 결함이 발견됐다. 어디까지 퍼졌나?", X(0), y2 + 0.08, 9.5, 0.32, { size: 12.5, bold: true, color: C.accent4 });
  const fy = y2 + 0.55;
  node(s, "R261201-0001", "코일 (결함)", X(0), fy + 0.5, nw, nh, "ng");
  node(s, "S261202-0001", "반제품 (+ 보류분 -01)", X(1), fy + 0.5, nw, nh, "task");
  node(s, "P261203-0001", "완제품 500 EA", X(2), fy, nw, nh, "task");
  node(s, "P261203-0002", "완제품 480 EA", X(2), fy + 1.0, nw, nh, "task");
  node(s, "SH261205-001", "고객 A", X(3), fy, nw, nh, "evt");
  node(s, "SH261206-004", "고객 B", X(3), fy + 1.0, nw, nh, "evt");
  node(s, "창고 재고", "남은 LOT 일괄 보류", X(4), fy + 0.5, nw, nh, "task");
  const c2 = C.accent4;
  line(s, X(0) + nw, fy + 0.81, X(1), fy + 0.81, { color: c2, width: 1.75 });
  path_(s, [[X(1) + nw, fy + 0.81], [X(1) + nw + 0.09, fy + 0.81], [X(1) + nw + 0.09, fy + 0.31], [X(2), fy + 0.31]], { color: c2, width: 1.75 });
  path_(s, [[X(1) + nw + 0.09, fy + 0.81], [X(1) + nw + 0.09, fy + 1.31], [X(2), fy + 1.31]], { color: c2, width: 1.75 });
  line(s, X(2) + nw, fy + 0.31, X(3), fy + 0.31, { color: c2, width: 1.75 });
  line(s, X(2) + nw, fy + 1.31, X(3), fy + 1.31, { color: c2, width: 1.75 });
  path_(s, [[X(3) + nw, fy + 0.31], [X(3) + nw + 0.09, fy + 0.31], [X(3) + nw + 0.09, fy + 0.81], [X(4), fy + 0.81]], { color: c2, width: 1.75, dash: "dash" });
  path_(s, [[X(3) + nw, fy + 1.31], [X(3) + nw + 0.09, fy + 1.31], [X(3) + nw + 0.09, fy + 0.81]], { color: c2, width: 1.75, dash: "dash", arrow: false });
  box(s, [{ text: "답 ", options: { bold: true, breakLine: true } }, { text: "회수 대상: 고객 A·B 출하분\n즉시 조치: 창고에 남은 관련 LOT 일괄 보류 (화면에서 한 번에)" }], X(5) - 0.05, fy - 0.05, 12.83 - X(5) - 0.05, 1.75, "ng", { size: 10.5, align: "left", margin: 6 });
  box(s, "두 추적 모두 같은 '부모 → 자식' 연결 기록을 반대 방향으로 따라가는 것입니다. 별도 입력 없이 화면에서 LOT 번호 하나로 조회합니다.", 0.5, TOP + 5.2, 12.33, 0.42, "soft", { size: 12, align: "left", margin: 10 });
  s.addNotes("역추적(제품 → 원인): 고객 클레임이 들어오면 출하번호나 제품 LOT으로 시작해, 그 제품을 만들 때 투입된 반제품, 원자재, 공급사 LOT까지 거슬러 올라갑니다. 각 LOT의 검사 결과, 작업 설비, 작업자, 작업 시각이 함께 표시되어 원인 조사의 출발점이 됩니다.\n순추적(원인 → 영향 범위): 특정 원자재에 결함이 발견되면, 그 원자재가 들어간 반제품, 완제품, 출하처를 따라 내려가 회수 범위를 정합니다. 아직 창고에 남은 관련 LOT은 화면에서 한 번에 보류해 출하를 막습니다.\n예시에서 반제품 S261202-0001(980 EA)은 두 개의 완제품 LOT(500 EA, 480 EA)으로 나뉘어 들어갔고, 각각 고객 A와 B에게 출하되었습니다. 그래서 코일 결함 하나가 두 고객에게 영향을 줍니다.");
}

// N5. Field rules
{
  const s = content("LOT 번호 현장 운영 규칙", S1);
  const R = [
    ["번호는 시스템이 만든다", "사람이 번호를 정하거나 입력하지 않습니다. 형식과 순번은 시스템 설정을 따릅니다."],
    ["생기면 바로 라벨", "자재는 입고할 때, 생산은 작업 시작할 때(런카드), 분할은 쪼갤 때 바로 출력해 붙입니다."],
    ["모든 기록은 스캔으로", "이동·투입·실적·출하는 라벨 바코드를 스캔해서 합니다. 손으로 번호를 치지 않습니다."],
    ["라벨 재발행", "분실·훼손 시 같은 번호로 다시 출력합니다. 재발행 사유와 횟수를 기록합니다."],
    ["공급사 정보는 따로", "공급사 LOT·제조일·유효기간은 입고 때 함께 입력합니다. 우리 번호에는 넣지 않습니다."],
    ["형식은 고객사별 설정", "설비·교대 코드를 넣는 등 바꿀 수 있지만, 운영을 시작한 뒤에는 바꾸지 않습니다."],
  ];
  R.forEach(([t, d], i) => {
    const x = 0.5 + (i % 3) * 4.18, y = TOP + Math.floor(i / 3) * 2.35;
    s.addShape(SH.ROUNDED_RECTANGLE, { x, y, w: 3.97, h: 2.15, fill: { color: C.background2 }, line: { color: C.background2 }, rectRadius: 0.08, objectName: `rule ${t}` });
    s.addText(String(i + 1), { shape: SH.OVAL, x: x + 0.2, y: y + 0.2, w: 0.55, h: 0.55, fill: { color: C.text2 }, line: { color: C.text2 }, fontFace: F, fontSize: 16, bold: true, color: C.background1, align: "center", valign: "middle", margin: 0, objectName: `rule num ${i + 1}` });
    txt(s, t, x + 0.9, y + 0.2, 2.9, 0.55, { size: 15, bold: true, color: C.text2, valign: "middle" });
    txt(s, d, x + 0.25, y + 0.95, 3.5, 1.1, { size: 12.5 });
  });
  box(s, [{ text: "확인 필요  ", options: { bold: true, color: C.accent2 } }, { text: "박스·팔레트마다 별도 번호(예: P261203-0001-B001)를 붙여 박스 단위까지 추적할지는 고객사 요구에 따라 정합니다 (OI-LOT-10)." }],
    0.5, TOP + 4.75, 12.33, 0.65, "key", { size: 12.5, align: "left", margin: 12 });
  s.addNotes("현장에서 LOT 번호가 제대로 운영되려면 '스캔 없이는 아무것도 기록하지 않는다'는 원칙이 지켜져야 합니다. 손으로 번호를 입력하면 오타가 생기고, 한 번 틀린 연결은 추적 전체를 망가뜨립니다.\n포장 단위 번호(박스 번호)는 자동차 부품처럼 박스 단위 추적을 요구하는 고객이 있는 경우에만 쓰는 선택 기능으로 둡니다. 쓰는 경우 박스 번호는 제품 LOT 아래에 붙는 하위 번호입니다.");
}

// ======================================================================
section("02", "단위 사용체계", "입고 · 작업지시 · 단위공정 · 생산 · 포장 단계별로\n어떤 단위를 쓰고 무엇을 관리하는지");
const S2 = "02 단위 사용체계";

// B1. Principle
{
  const s = content("단위 사용 원칙: 입력은 현장 단위로, 저장은 하나로", S2);
  const ins = ["2 BOX", "1 ROLL (실측 98.5 M)", "250 SHOT", "50 YD", "3 COIL (실측 15.6 TON)"];
  txt(s, "현장에서 입력하는 단위", 0.5, TOP, 3.2, 0.35, { size: 13, bold: true, color: C.text2 });
  ins.forEach((t, i) => box(s, t, 0.5, TOP + 0.45 + i * 0.55, 3.0, 0.45, "task", { size: 12 }));
  box(s, [{ text: "단위 환산", options: { bold: true, fontSize: 16, breakLine: true } }, { text: "품목별 환산표와\nLOT 실측값으로 계산", options: { fontSize: 11 } }], 4.3, TOP + 0.9, 2.4, 1.6, "sys", {});
  path_(s, [[3.5, TOP + 1.7], [4.3, TOP + 1.7]], { color: C.text2, width: 2 });
  box(s, [{ text: "저장은 기준 단위 하나", options: { bold: true, fontSize: 15, breakLine: true } }, { text: "품목마다 하나: EA · M · KG · KL\n재고 · 실적 · 원가 계산은 모두 이 단위", options: { fontSize: 11 } }], 7.5, TOP + 0.9, 2.9, 1.6, "key", {});
  line(s, 6.7, TOP + 1.7, 7.5, TOP + 1.7, { color: C.text2, width: 2 });
  box(s, [{ text: "보여줄 때는 다시 원하는 단위로", options: { bold: true, fontSize: 12, breakLine: true } }, { text: "−48 EA = 2 BOX\n입력한 원래 값도 함께 보관", options: { fontSize: 10.5 } }], 11.0, TOP + 0.9, 1.83, 1.6, "evt", { margin: 4 });
  line(s, 10.4, TOP + 1.7, 11.0, TOP + 1.7, { color: C.text2, width: 2 });
  txt(s, "환산값은 세 가지 방식으로 정합니다", 0.5, TOP + 3.35, 8, 0.35, { size: 14, bold: true, color: C.text2 });
  const K = [
    ["고정 환산", "누구에게나 같은 값", "1 KG = 1,000 G\n1 YD = 0.9144 M", "시스템 기본 제공"],
    ["품목별 환산", "품목마다 정한 값", "브래킷 1 BOX = 24 EA\n커버 1 SHOT = 4 EA", "기준정보에 등록"],
    ["LOT별 실측", "물건마다 다른 값", "롤 ROLL-12 = 98.5 M\n코일 COIL-3 = 5,230 KG", "입고·생산 때 측정 입력"],
    ["이중 단위", "두 단위를 모두 기록", "원단: 길이 M + 무게 KG\n정유: 부피 KL + 무게 TON", "실측값을 함께 저장"],
  ];
  K.forEach(([t, a, ex, who], i) => {
    const x = 0.5 + i * 3.1, y = TOP + 3.8;
    s.addShape(SH.ROUNDED_RECTANGLE, { x, y, w: 2.95, h: 1.7, fill: { color: C.background2 }, line: { color: C.background2 }, rectRadius: 0.08, objectName: `kind ${t}` });
    txt(s, t, x + 0.2, y + 0.1, 1.5, 0.35, { size: 14, bold: true, color: C.text2 });
    txt(s, a, x + 1.55, y + 0.13, 1.35, 0.3, { size: 10, color: C.accent5, align: "right" });
    txt(s, ex, x + 0.2, y + 0.55, 2.6, 0.65, { size: 12 });
    txt(s, who, x + 0.2, y + 1.25, 2.6, 0.3, { size: 10.5, bold: true, color: C.accent1 });
  });
  s.addNotes("단위 운영의 원칙은 한 문장입니다: 현장은 익숙한 단위로 입력하고, 시스템은 품목마다 정한 기준 단위 하나로 저장합니다.\n그래야 재고 합계, 수율, 원가 계산이 단위 때문에 틀어지지 않습니다. 화면과 출력물에는 다시 원하는 단위(박스, 롤, 야드 등)로 바꿔 보여주고, 작업자가 입력한 원래 값도 함께 보관합니다.\n환산값은 고정 환산(물리 단위), 품목별 환산(포장 입수, 캐비티 수), LOT별 실측(롤 길이, 코일 무게) 세 가지 방식으로 정하고, 길이와 무게처럼 두 값을 모두 관리해야 하는 품목은 이중 단위로 실측값을 함께 저장합니다.");
}

// B2. Stage by stage
{
  const s = content("업무 단계별 단위 운영과 관리 포인트", S2);
  const ST = [
    ["입고", "구매·포장 단위\nTON · COIL · ROLL · DRUM · BOX", "기준 단위로 바꿔 재고에 저장\n입력 원본 보관",
      ["포장 단위는 LOT별 실측 입력 (코일 무게, 롤 길이)", "이중 단위 품목은 길이·무게 모두 입력", "구매 단위와 재고 단위가 다르면 환산표 확인"]],
    ["작업지시", "생산 품목 기준 단위\nEA · M · KL", "BOM으로 자재 소요량 계산 후\n자재 기준 단위로 환산",
      ["BOM 단위와 자재 단위가 다르면 환산 (제품 EA → 코일 KG)", "로스율 포함: 수량 × 소요량 × (1+로스)", "개수 자재는 올림 (37.2 → 38 EA)"]],
    ["단위공정", "공정별 입력 단위\nSHOT · M · BBL(관측)", "공정 단위 → 기준 단위로 환산\n공정 입력값도 보관",
      ["공정마다 입력 단위를 라우팅에 지정", "설비 카운터 값과 대조", "다음 공정으로 넘어가는 수량은 기준 단위"]],
    ["생산 (실적·입고)", "양품·불량: 기준 단위\n필요 시 실측 무게·길이", "제품 LOT 수량 = 기준 단위\n재고 입고",
      ["이중 단위 품목은 저울로 실측 입력", "롤·코일 생산은 LOT별 실측 기록", "투입 대비 산출(수율)은 같은 단위로 비교"]],
    ["포장 · 출하", "포장 단위 BOX · PLT · ROLL\n판매 단위 YD · TON", "포장 계층으로 환산해\n기준 단위로 출하 차감",
      ["포장 입수 변경은 적용 날짜로 관리", "\"2 PLT 5 BOX\" 혼합 표시", "ERP에는 판매 단위로 회신"]],
  ];
  const w = (12.33 - 4 * 0.12) / 5;
  ST.forEach(([t, inU, sys, pts], i) => {
    const x = 0.5 + i * (w + 0.12);
    s.addText(`${i + 1}. ${t}`, { shape: i < 4 ? SH.CHEVRON || SH.RIGHT_ARROW : SH.PENTAGON || SH.RECTANGLE, x, y: TOP, w: i < 4 ? w + 0.1 : w, h: 0.55, fill: { color: C.text2 }, line: { color: C.text2 }, fontFace: F, fontSize: 13, bold: true, color: C.background1, align: "center", valign: "middle", margin: 0, objectName: `stage ${t}` });
    const y0 = TOP + 0.7;
    s.addShape(SH.ROUNDED_RECTANGLE, { x, y: y0, w, h: 4.85, fill: { color: C.background2 }, line: { color: C.background2 }, rectRadius: 0.06, objectName: `stage card ${t}` });
    txt(s, "현장 입력 단위", x + 0.12, y0 + 0.1, w - 0.24, 0.28, { size: 10.5, bold: true, color: C.accent1 });
    box(s, inU, x + 0.12, y0 + 0.4, w - 0.24, 0.75, "task", { size: 10.5 });
    txt(s, "시스템 처리", x + 0.12, y0 + 1.27, w - 0.24, 0.28, { size: 10.5, bold: true, color: C.accent3 });
    box(s, sys, x + 0.12, y0 + 1.57, w - 0.24, 0.75, "sys", { size: 10.5 });
    txt(s, "관리 포인트", x + 0.12, y0 + 2.45, w - 0.24, 0.28, { size: 10.5, bold: true, color: C.accent4 });
    pts.forEach((p, k) => {
      marker(s, k + 1, x + 0.12, y0 + 2.8 + k * 0.67, 0.24);
      txt(s, p, x + 0.42, y0 + 2.77 + k * 0.67, w - 0.52, 0.62, { size: 10.5 });
    });
  });
  s.addNotes("업무흐름의 다섯 단계마다 단위를 어떻게 다루는지 정리했습니다.\n입고: 구매·포장 단위로 입력하되, 코일이나 롤처럼 물건마다 양이 다른 포장은 반드시 실측값을 함께 입력합니다.\n작업지시: 지시 수량은 생산 품목의 기준 단위이고, BOM으로 자재 소요량을 계산할 때 자재 단위로 환산합니다. 볼트처럼 개수로 세는 자재는 소수점이 나오면 올립니다.\n단위공정: 사출의 SHOT, 원단의 M, 정유의 관측 BBL처럼 공정마다 현장에서 쓰는 단위로 입력받아 기준 단위로 환산합니다. 설비 카운터와 대조할 수 있도록 입력 원본을 남깁니다.\n생산: 실적과 제품 LOT 수량은 기준 단위입니다. 무게도 관리하는 품목은 저울 실측값을 함께 저장합니다.\n포장·출하: 박스·팔레트 같은 포장 계층으로 출하하고, 차감은 기준 단위로 합니다. 포장 입수가 바뀌면 적용 날짜를 두고 새로 등록합니다.");
}

// B3. Industry examples
{
  const s = content("업종별 단계별 단위 예시", S2);
  table(s, [
    ["업종 · 제품 (기준 단위)", "1. 입고", "2. 작업지시", "3. 단위공정", "4. 생산", "5. 포장 · 출하"],
    ["자동차부품\n브래킷 (EA)", "코일 3 COIL\n실측 15.6 TON → KG", "1,000 EA 지시\n→ 코일 875.5 KG\n(0.85 KG/EA, 로스 3%)", "프레스 · 용접 · 도장\n모두 EA", "양품 980 EA\n불량 20 EA", "1 BOX = 24 EA\n1 PLT = 40 BOX\n2 PLT 5 BOX = 2,040 EA"],
    ["사출\n커버 (EA)", "수지 25 KG 포대\n→ KG", "10,000 EA 지시\n→ 수지 KG 계산", "사출 SHOT 입력\n1 SHOT = 4 EA", "250 SHOT\n= 1,000 EA 저장", "1 BOX = 100 EA"],
    ["원단\n가공원단 (M, 보조 KG)", "원사 BAG\n실측 KG", "5,000 M 지시\n→ 원사 1,500 KG\n(0.3 KG/M)", "제직 · 염색 M\n권취 ROLL (실측 M)", "ROLL별 M + KG\n저울 실측", "ROLL 단위 출하\n판매 YD 가능"],
    ["정유\n경유 (KL 표준온도, 보조 TON)", "원유 BBL 관측\n→ 표준 온도 환산", "KL 단위 지시", "증류 BBL(관측)\n→ 표준 부피 환산", "탱크 KL\n+ 밀도로 TON", "출하 L · KL\n정산 TON"],
  ], 0.5, TOP, [2.25, 2.0, 2.15, 2.0, 1.85, 2.08], { size: 11, hsize: 12, rowH: 0.98, boldFirst: true, name: "industry examples" });
  box(s, [{ text: "공통 규칙  ", options: { bold: true, color: C.accent2 } }, { text: "어느 업종이든 저장은 기준 단위 하나 · 작업자가 입력한 원래 단위와 값은 함께 보관 · 소수점 자릿수는 단위마다 정함 (EA 0자리, KG 3자리)" }],
    0.5, TOP + 5.05, 12.33, 0.5, "key", { size: 12, align: "left", margin: 10 });
  s.addNotes("같은 다섯 단계를 업종별로 적용한 예시입니다.\n자동차부품은 개수(EA) 중심이라 단순하지만, 원자재(코일)는 무게로 들어오고 제품은 박스·팔레트로 나갑니다.\n사출은 설비가 SHOT 단위로 세므로 공정 단위를 SHOT으로 두고 캐비티 수로 EA를 계산합니다.\n원단은 길이와 무게를 모두 관리하는 이중 단위 품목입니다. 롤마다 길이와 무게를 실측합니다. 0.3 KG/M는 폭 1,500 mm, 평량 200 g/m² 원단의 예입니다.\n정유는 온도에 따라 부피가 변하므로 관측 부피를 표준 온도 부피로 환산하고, 밀도로 무게를 계산합니다. 이 계산은 업종 확장 기능으로 제공합니다.");
}
// ======================================================================
section("03", "LOT 기능별 처리흐름", "SPEC-LOT-001의 기능을 처리 순서대로 구현하는 방법\n입고 · 상태 · 이동·분할·병합 · 공정 LOT 실행 · 취소 · 추적");

// Plain common principles
{
  const s = content("모든 처리에 공통으로 적용하는 5가지 안전장치", "03 LOT 기능별 처리흐름");
  txt(s, "현장에서 생기는 상황", 0.5, TOP, 5.2, 0.35, { size: 13, bold: true, color: C.accent4 });
  txt(s, "시스템이 하는 일", 6.4, TOP, 6.4, 0.35, { size: 13, bold: true, color: C.accent3 });
  const R = [
    ["스캐너를 두 번 눌렀다 / 통신이 끊겨 다시 보냈다", "요청마다 붙은 번호로 이미 처리한 요청인지 확인해 한 번만 처리합니다. 자재가 두 번 빠지지 않습니다."],
    ["두 사람이 같은 자재 LOT을 동시에 투입했다", "먼저 온 요청부터 처리하고, 나중 요청은 최신 잔량으로 다시 확인합니다. 부족하면 '잔량 부족'을 안내합니다."],
    ["BOX, ROLL, SHOT처럼 단위가 제각각 들어온다", "처리 시작 전에 기준 단위로 바꿉니다. 이후 계산은 모두 같은 단위로 합니다."],
    ["처리 도중 한 단계가 실패했다", "그 요청에서 한 일을 전부 취소합니다. 재고만 빠지고 실적은 없는 식의 '반쪽 저장'이 생기지 않습니다."],
    ["ERP가 멈춰 있다", "현장 처리는 먼저 저장하고, ERP 전송은 따로 모아 두었다가 자동으로 다시 보냅니다. 현장 작업은 멈추지 않습니다."],
  ];
  R.forEach(([a, b], i) => {
    const y = TOP + 0.45 + i * 0.95;
    s.addText(String(i + 1), { shape: SH.OVAL, x: 0.5, y: y + 0.12, w: 0.55, h: 0.55, fill: { color: C.text2 }, line: { color: C.text2 }, fontFace: F, fontSize: 16, bold: true, color: C.background1, align: "center", valign: "middle", margin: 0, objectName: `principle ${i + 1}` });
    box(s, a, 1.2, y, 4.5, 0.8, "task", { size: 12.5, align: "left", margin: 10, bold: true });
    line(s, 5.75, y + 0.4, 6.35, y + 0.4, { color: C.text2, width: 2 });
    box(s, b, 6.4, y, 6.43, 0.8, "soft", { size: 12, align: "left", margin: 10 });
  });
  txt(s, "개발용 상세 설계(모듈 구조, 처리 순서, 잠금 방식, 이벤트 전송)는 문서 끝 '부록'에 있습니다.", 0.5, TOP + 5.25, 12.33, 0.3, { size: 11, color: C.accent5 });
  s.addNotes("이 장의 기능별 처리흐름에 모두 공통으로 깔려 있는 다섯 가지 안전장치입니다. 개발 용어로는 각각 멱등성, 동시성 제어(행 잠금), 입구 단위 환산, 트랜잭션 원자성, Outbox 패턴이라고 부르며, 부록 A1~A4에 개발자용 상세가 있습니다.\n현장 입장에서는 '두 번 눌러도, 동시에 해도, 단위가 달라도, 중간에 실패해도, ERP가 멈춰도 데이터가 틀어지지 않는다'로 이해하면 됩니다.");
}

// 9. F01 receipt
{
  const s = content("LOT-F01 자재 입고 LOT 생성", "03 LOT 기능별 처리흐름");
  const f = new Flow(s, { cols: 3, rows: 7, nw: 2.3, nh: 0.52, dw: 2.3, dh: 0.66 });
  f.add("a", 1, 0, "io", "입고 요청", "품목 · 입력 단위 수량 · 공급사 LOT", { m: 1 })
    .add("b", 1, 1, "dec", "LOT 관리 품목?", "")
    .add("b2", 2, 1, "note", "품목 기본 LOT에 누적", "확인 필요 (OI-LOT-09)", { w: 2.4 })
    .add("c", 1, 2, "dec", "포장 단위 입력?", "", { m: 2 })
    .add("c2", 0, 2, "proc", "LOT별 실측 확인", "없으면 UNIT-E004", { w: 2.4 })
    .add("d", 1, 3, "proc", "생성할 LOT 수 결정", "lot_gen_rule", { m: 3 })
    .add("e", 1, 4, "db", "채번 · LOT 생성 (반복)", "검사 대상 ? 검사대기 : 가용", { m: 4 })
    .add("g", 1, 5, "db", "재고 반영", "RCV post · 상태 이력 · 실측 저장", { m: 5 })
    .add("h", 1, 6, "evt", "outbox · 응답", "LotCreated · MaterialReceived", { m: 6 });
  f.edge("a", "b").edge("b", "c", { label: "예", kind: "yes" }).edge("b", "b2", { label: "아니오", kind: "no" })
    .edge("c", "d", { label: "아니오" }).edge("c", "c2", { label: "예", kind: "yes" })
    .edge("c2", "d", { via: "v" }).edge("d", "e").edge("e", "g").edge("g", "h");
  panel(s, [
    ["공통 파이프라인 후 시작", "멱등성 확인과 단위 환산은 이미 끝난 상태에서 이 흐름이 실행됩니다."],
    ["가변 포장 단위", "ROLL·COIL 등으로 입력하면 LOT마다 실측 수량이 있어야 합니다(SPEC-UNIT)."],
    ["LOT 수 결정", "입고 행, 공급사 LOT, 포장 단위 중 품목 설정에 따라 LOT을 몇 개 만들지 정합니다."],
    ["채번은 같은 트랜잭션", "시퀀스 행을 잠그고 번호를 올려, 롤백 시 번호가 건너뛰지 않게 합니다."],
    ["재고 반영은 한 번에", "InventoryService.post에 RCV 트랜잭션 목록을 넘겨 잔량을 함께 갱신합니다."],
    ["검사 의뢰는 이벤트로", "검사 대상이면 MaterialReceived 이벤트를 품질 모듈이 받아 의뢰를 만듭니다."],
  ], { title: "구현 주석" });
  s.addNotes("입고는 LOT의 출발점입니다. 처리 순서: 품목 확인 → 포장 단위 실측 확인 → 생성 LOT 수 결정 → LOT별 채번과 INSERT → 재고 트랜잭션 → 이벤트.\n새로 확인이 필요한 점(OI-LOT-09): 명세서의 inventory_balance는 lot_id를 필수로 두었는데, LOT 관리를 하지 않는 품목(볼트처럼 추적이 필요 없는 소모품)을 어떻게 저장할지 정해야 합니다. 권장안은 '품목·사이트별 내부 기본 LOT 1개를 자동으로 두고 거기에 누적'하는 방식입니다. 이렇게 하면 재고 테이블 구조와 투입 로직을 하나로 유지할 수 있습니다.\n라벨 출력은 응답 이후 단말이 별도로 요청(LOT-F02)하거나 LotCreated 이벤트 구독자가 자동 출력합니다.");
}

// 10. F03/F04
{
  const s = content("LOT-F03 · F04 검사 판정 반영과 보류 · 해제", "03 LOT 기능별 처리흐름");
  const f = new Flow(s, { cols: 3, rows: 6, nw: 2.3, nh: 0.56, dw: 2.3, dh: 0.7 });
  f.add("a", 1, 0, "io", "상태 변경 요청", "판정 결과 / 보류 / 해제", { m: 1 })
    .add("b", 1, 1, "dec", "종료 상태 LOT?", "")
    .add("b2", 2, 1, "err", "LOT-E002", "변경 불가")
    .add("c", 1, 2, "dec", "요청 종류", "", { m: 2 })
    .add("c0", 0, 2, "proc", "→ 가용", "합격 · 특채 · 해제(권한)")
    .add("c2", 2, 2, "proc", "→ 보류", "불합격 · 보류 지정")
    .add("d", 1, 3, "dec", "재고 단계?", "", { m: 3 })
    .add("d0", 0, 4, "db", "STS 트랜잭션", "잔량을 새 상태로 이동")
    .add("d2", 2, 4, "db", "상태만 변경", "공정 중 작업·실적 차단", { m: 4 })
    .add("e", 1, 5, "evt", "상태 이력 · outbox", "LotStatusChanged", { m: 5 });
  f.edge("a", "b").edge("b", "b2", { label: "예", kind: "no" }).edge("b", "c", { label: "아니오" })
    .edge("c", "c0", { label: "가용" }).edge("c", "c2", { label: "보류" })
    .edge("c0", "d", { via: "v" }).edge("c2", "d", { via: "v" })
    .edge("d", "d0", { label: "STOCK", via: "h" }).edge("d", "d2", { label: "PROCESS", via: "h" })
    .edge("d0", "e", { via: "v" }).edge("d2", "e", { via: "v" });
  panel(s, [
    ["상태 기계 한 곳", "허용되는 전이는 LotStateMachine 클래스 하나에서만 검사합니다."],
    ["해제는 권한·사유 필수", "보류 해제와 특채는 LOT_HOLD_RELEASE 권한과 사유가 있어야 합니다."],
    ["재고 단계", "STS 트랜잭션(수량 0)으로 잔량 행을 상태별로 옮겨 상태별 재고 조회를 단순하게 합니다."],
    ["공정 단계", "재고 트랜잭션 없이 status만 바꾸고, 작업 시작·실적 API가 이를 보고 차단합니다."],
    ["일괄 처리", "추적 결과로 여러 LOT을 보류할 때도 같은 흐름을 LOT id 순서로 반복합니다."],
  ], { title: "구현 주석" });
  s.addNotes("검사 판정(F03)과 보류·해제(F04)는 'LOT 상태를 바꾼다'는 같은 처리이므로 하나의 흐름으로 구현합니다. 차이는 요청 출처(품질 모듈 내부 호출 vs 사용자 요청)와 권한 확인뿐입니다.\n상태 전이 표(명세서 6.1)를 코드의 상태 기계로 옮기고, 허용되지 않는 전이는 예외로 처리합니다. 이 클래스에 대한 단위 테스트로 모든 전이 조합을 검증합니다.\n재고 단계 LOT이 여러 로케이션에 나뉘어 있으면 로케이션마다 STS 트랜잭션을 만듭니다.");
}

// 11. F05/F06/F07
{
  const s = content("LOT-F05 · F06 · F07 이동 · 분할 · 병합", "03 LOT 기능별 처리흐름");
  const cw = 2.7, gx = (DW - 3 * cw) / 2;
  const cols = [
    ["이동", [["io", "이동 요청", "출발·도착 위치, 수량"], ["dec", "잔량 ≥ 수량?", ""], ["db", "MOV 2건 기록", "출발 −, 도착 +, 같은 묶음 ID"], ["db", "잔량 갱신", "LOT 번호는 그대로"], ["evt", "LotMoved", ""]], "E006"],
    ["분할", [["io", "분할 요청", "분할 수량 목록, 자식 상태"], ["dec", "분할 가능?", ""], ["db", "자식 LOT 생성", "채번 · 속성 상속"], ["db", "계보 SPLIT · 수량 이동", "재고: MOV / 공정: qty"], ["evt", "LotSplit", ""]], "E006·E010"],
    ["병합", [["io", "병합 요청", "원 LOT 목록"], ["dec", "병합 호환?", ""], ["db", "새 LOT 생성", "유효기간 = 가장 이른 날짜"], ["db", "원 LOT 소진 · 계보 MERGE", "원 LOT 잔량 0"], ["evt", "LotMerged", ""]], "E011"],
  ];
  cols.forEach(([t, steps, err], ci) => {
    const x = DX + ci * (cw + gx);
    txt(s, t, x, TOP, cw, 0.35, { size: 15, bold: true, color: C.text2, align: "center" });
    marker(s, ci + 1, x + 0.2, TOP + 0.03, 0.28);
    const f = new Flow(s, { x, y: TOP + 0.45, w: cw, h: 5.05, cols: 1, rows: 5, nw: 2.3, nh: 0.62, dw: 2.0, dh: 0.72 });
    steps.forEach(([ty, a, b], i) => f.add("n" + i, 0, i, ty, a, b));
    for (let i = 0; i < 4; i++) f.edge("n" + i, "n" + (i + 1), i === 1 ? { label: "예", kind: "yes" } : {});
    errLabel(s, "아니오 → " + err, x + cw / 2 + 0.1, f.n.n1.y + f.n.n1.h - 0.08, 1.6);
  });
  panel(s, [
    ["이동은 LOT 유지", "위치만 바뀌므로 LOT 번호와 계보는 그대로이고 MOV 트랜잭션 두 건만 생깁니다."],
    ["분할 조건", "분할 합계 < 잔량이어야 하고, 공정 중이면 현재 공정의 allow_split을 확인합니다."],
    ["병합 조건", "품목·사이트·단계가 같고 모두 가용이어야 합니다. 업종별 조건은 LotMergeRule SPI로 추가합니다."],
    ["속성 상속", "분할 LOT은 공급사 LOT·유효기간·작업지시를 그대로 물려받습니다."],
    ["라벨", "분할·병합으로 생긴 LOT은 LotCreated 이벤트로 라벨을 자동 출력할 수 있습니다."],
  ], { title: "구현 주석" });
  s.addNotes("세 기능 모두 'LOT 잔량을 다른 곳으로 옮긴다'는 점은 같지만, 새 LOT을 만드는지와 계보를 남기는지가 다릅니다.\n이동: 새 LOT 없음, 계보 없음, 재고 트랜잭션 2건.\n분할: 자식 LOT 생성, 계보 SPLIT. 재고 단계면 원 LOT에서 자식 LOT으로 잔량을 옮기는 트랜잭션, 공정 단계면 lot.qty만 옮깁니다.\n병합: 새 LOT 생성, 계보 MERGE(원 LOT마다 1건), 원 LOT은 잔량 0이 되어 소진 상태가 됩니다.\n분할·병합은 라벨을 다시 붙여야 하므로 현장 단말 화면에서 처리 직후 라벨 출력 버튼을 함께 보여줍니다.");
}

// 12. F08/F09
{
  const s = content("LOT-F08 · F09 공정 LOT 생성과 작업 시작", "03 LOT 기능별 처리흐름");
  const cw = 4.1;
  txt(s, "공정 LOT 생성", DX, TOP, cw, 0.35, { size: 15, bold: true, color: C.text2, align: "center" });
  txt(s, "작업 시작", DX + cw + 0.2, TOP, cw, 0.35, { size: 15, bold: true, color: C.text2, align: "center" });
  const L = new Flow(s, { x: DX, y: TOP + 0.4, w: cw, h: 5.1, cols: 1, rows: 6, nw: 2.9, nh: 0.58, dw: 2.6, dh: 0.68 });
  L.add("a", 0, 0, "io", "생성 시점 도래", "확정 · 첫 작업 시작 · 첫 실적 중 설정값", { m: 1 })
    .add("b", 0, 1, "dec", "지시 상태 확정·진행?", "")
    .add("c", 0, 2, "dec", "LOT 합계 ≤ 지시 × 허용률?", "", { ts: 10 })
    .add("d", 0, 3, "db", "채번 · LOT INSERT", "공정 단계 · 가용 · 대기 · 첫 공정")
    .add("e", 0, 4, "proc", "런카드 라벨", "공정을 따라 이동")
    .add("g", 0, 5, "evt", "LotCreated", "재고 트랜잭션 없음", { m: 2 });
  ["a", "b", "c", "d", "e", "g"].reduce((p, c) => (L.edge(p, c), c));
  errLabel(s, "→ E012", DX + cw / 2 + 1.33, L.n.b.cy - 0.13, 0.75);
  errLabel(s, "→ E006", DX + cw / 2 + 1.33, L.n.c.cy - 0.13, 0.75);
  const R = new Flow(s, { x: DX + cw + 0.2, y: TOP + 0.4, w: cw, h: 5.1, cols: 1, rows: 7, nw: 2.9, nh: 0.52, dw: 2.6, dh: 0.62 });
  R.add("a", 0, 0, "io", "LOT 스캔", "설비 · 작업자", { m: 3 })
    .add("b", 0, 1, "dec", "가용 · 대기 상태?", "")
    .add("c", 0, 2, "dec", "현재 공정과 일치?", "", { m: 4 })
    .add("d", 0, 3, "dec", "이전 공정 완료 · 허용 설비?", "", { ts: 10 })
    .add("e", 0, 4, "db", "공정 실적 행 생성", "RUNNING, in_qty = lot.qty")
    .add("g", 0, 5, "db", "LOT 작업 중 · 지시 진행", "확정 → 진행 자동 전환", { m: 5 })
    .add("h", 0, 6, "evt", "WipOperationStarted", "");
  ["a", "b", "c", "d", "e", "g", "h"].reduce((p, c) => (R.edge(p, c), c));
  const rx = DX + cw + 0.2 + cw / 2 + 1.33;
  errLabel(s, "E009·E016", rx, R.n.b.cy - 0.13, 0.8);
  errLabel(s, "→ E008", rx, R.n.c.cy - 0.13, 0.8);
  errLabel(s, "→ E012", rx, R.n.d.cy - 0.13, 0.8);
  panel(s, [
    ["생성 시점은 설정", "CFG-LOT-03에 따라 작업지시 확정, 첫 작업 시작, 첫 실적 중 한 곳에서 같은 함수를 호출합니다."],
    ["재고 반영 없음", "공정 LOT은 재고가 아니므로 inventory_txn을 만들지 않습니다(P-05)."],
    ["스캔 한 번", "작업자는 런카드 바코드만 스캔하고, 공정은 LOT의 현재 공정에서 자동으로 정해집니다."],
    ["공정 순서 강제", "다른 공정에서 스캔하면 E008로 막아 공정 건너뛰기를 방지합니다."],
    ["중복 시작 방지", "같은 LOT의 RUNNING 행은 DB 유일 인덱스(생성 열)로도 한 번 더 막습니다."],
  ], { title: "구현 주석" });
  s.addNotes("왼쪽은 공정 LOT을 만드는 흐름, 오른쪽은 현장에서 작업을 시작하는 흐름입니다.\n생성 시점이 '작업 시작'으로 설정된 경우, 오른쪽 흐름의 맨 앞에서 왼쪽 흐름이 먼저 실행됩니다(작업지시 바코드 스캔 → LOT 생성 → 바로 작업 시작).\nLOT 수량: lot_size가 있으면 지시 수량을 lot_size 단위로 나눠 여러 LOT을 만들고, 없으면 지시 잔량으로 1개를 만듭니다.\n중복 시작 방지는 애플리케이션 검증과 DB 부분 유일 인덱스(uq_wop_running) 두 겹으로 처리합니다.");
}

// 13. F10 consumption
{
  const s = content("LOT-F10 자재 투입: 검증 체인과 처리", "03 LOT 기능별 처리흐름");
  const f = new Flow(s, { cols: 7, rows: 5, nw: 1.05, nh: 0.78 });
  const V = [["가용 상태", "E002 · E009"], ["BOM 품목", "E003"], ["현장 위치", "E019(설정)"], ["유효기간", "E005"], ["선입선출", "E004·경고"], ["잔량", "E006"]];
  f.add("in", 0, 0, "io", "자재 LOT 스캔", "투입 수량", { m: 1 });
  V.forEach(([t, e], i) => {
    f.add("v" + i, i + 1, 0, "proc", t, "검증", { m: i === 0 ? 2 : i === 4 ? 3 : undefined });
    f.add("e" + i, i + 1, 1, "err", e, "", { h: 0.45, ts: 9.5 });
    f.edge("v" + i, "e" + i, { kind: "no", dash: "dash" });
  });
  f.edge("in", "v0");
  for (let i = 0; i < 5; i++) f.edge("v" + i, "v" + (i + 1), { kind: "yes" });
  const P = [["db", "투입 기록", "consumption 행"], ["db", "재고 차감", "CON post"], ["dec", "잔량 0?", ""], ["db", "계보 연결", "CONSUME"], ["evt", "이벤트", "Material\nConsumed"]];
  P.forEach(([t, a, b], i) => f.add("p" + i, i + 1, 2.6, t, a, b, { w: t === "dec" ? 1.1 : 1.05, h: t === "dec" ? 0.8 : 0.78, ts: t === "dec" ? 10 : 11 }));
  path_(s, [[f.n.v5.x + f.n.v5.w, f.n.v5.cy], [f.n.v5.x + f.n.v5.w + 0.1, f.n.v5.cy], [f.n.v5.x + f.n.v5.w + 0.1, f.n.p0.y - 0.25], [f.n.p0.cx, f.n.p0.y - 0.25], [f.n.p0.cx, f.n.p0.y]], { color: C.accent6, width: 1.25 });
  label(s, "모두 통과", f.n.p0.cx + 0.05, f.n.p0.y - 0.5, 1.0, { color: C.accent6, align: "left" });
  for (let i = 0; i < 4; i++) f.edge("p" + i, "p" + (i + 1));
  label(s, "예 → 자재 LOT 소진", f.n.p2.x - 0.2, f.n.p2.y + f.n.p2.h + 0.02, 1.5, { color: C.accent5 });
  marker(s, 4, f.n.p0.x - 0.13, f.n.p0.y - 0.13, 0.26);
  box(s, [{ text: "경고 규칙 처리  ", options: { bold: true } }, { text: "선입선출이 '경고'로 설정되면 1차 요청은 처리하지 않고 경고 목록만 돌려줍니다. 작업자가 확인하면 confirmWarnings = true로 다시 요청하고, 확인 이력을 남깁니다." }],
    DX, TOP + 4.55, DW, 0.85, "soft", { size: 11.5, align: "left", margin: 10 });
  marker(s, 5, DX - 0.1, TOP + 4.45);
  panel(s, [
    ["스캔 입력", "투입 수량을 비우면 남은 소요량과 LOT 잔량 중 작은 값을 기본값으로 씁니다."],
    ["검증 체인", "ConsumptionValidator 목록을 순서대로 실행합니다. 고객사 규칙은 체인에 추가합니다."],
    ["설정형 규칙", "선입선출은 무시·경고·차단, 위치 검증은 켜기·끄기를 품목·사이트별로 정합니다."],
    ["처리 순서", "투입 기록 → 재고 차감 → 소진 판단 → 계보 → 이벤트 순으로 한 트랜잭션에서 처리합니다."],
    ["경고 확인", "경고를 무시하고 진행한 기록은 품질 감사 때 근거가 됩니다."],
  ], { title: "구현 주석" });
  s.addNotes("자재 투입의 핵심은 검증 체인입니다. 각 검증기는 '통과 / 경고 / 차단' 중 하나를 돌려주고, 차단이 하나라도 있으면 오류, 경고만 있으면 확인 요청, 모두 통과면 처리로 넘어갑니다.\n검증기 인터페이스 예: validate(context) → ValidationResult[ ]. context에는 공정 LOT, 자재 LOT, 작업지시 자재 목록, 설정값이 들어 있습니다.\n백플러시는 이 흐름을 실적 처리 안에서 재사용하되, 스캔 대신 issue_rule 순서로 LOT을 자동 선택합니다(단위 처리흐름의 소요량 계산 장 참조).");
}

// 14. F11 part1
{
  const s = content("LOT-F11 공정 실적 처리 (1/2): 수량 검증부터 누적까지", "03 LOT 기능별 처리흐름");
  const f = new Flow(s, { cols: 3, rows: 8, nw: 2.35, nh: 0.48, dw: 2.5, dh: 0.6 });
  f.add("a", 1, 0, "io", "실적 요청", "양품 · 불량(공정 단위) · 완료 여부", { m: 1 })
    .add("b", 1, 1, "proc", "잠금 · 상태 확인", "공정 실적 RUNNING · LOT 가용")
    .add("c", 1, 2, "proc", "단위 환산", "공정 단위 → 기준 단위", { m: 2 })
    .add("d", 1, 3, "dec", "양품+불량 ≤ 투입 가능?", "", { ts: 10 })
    .add("d2", 2, 3, "err", "LOT-E006", "", { w: 1.4 })
    .add("e", 1, 4, "db", "백플러시", "설정된 자재만 자동 차감", { m: 3 })
    .add("g", 1, 5, "dec", "불량 처리 방식", "", { m: 4 })
    .add("g0", 0, 5, "db", "불량 분할 · 보류", "자식 LOT ON_HOLD", { w: 2.2 })
    .add("g2", 2, 5, "db", "불량 기록만", "defect_record", { w: 2.2 })
    .add("h", 1, 6, "db", "공정 실적 누적", "good_qty · defect_qty")
    .add("i", 1, 7, "dec", "공정 완료?", "", { m: 5 })
    .add("i0", 0, 7, "evt", "진척 갱신 · 응답", "부분 실적", { w: 2.2 })
    .add("i2", 2, 7, "io", "완료 처리 ▶", "다음 장", { w: 2.0 });
  f.edge("a", "b").edge("b", "c").edge("c", "d").edge("d", "d2", { label: "아니오", kind: "no" }).edge("d", "e", { label: "예", kind: "yes" })
    .edge("e", "g").edge("g", "g0", { label: "분할" }).edge("g", "g2", { label: "기록" })
    .edge("g0", "h", { via: "v" }).edge("g2", "h", { via: "v" }).edge("h", "i")
    .edge("i", "i0", { label: "아니오" }).edge("i", "i2", { label: "예", kind: "yes" });
  panel(s, [
    ["입력", "단말은 공정 단위로 입력하고, 원본 값은 op_good_qty에 그대로 남깁니다."],
    ["환산 먼저", "수량 검증과 재고 처리는 모두 기준 단위로 합니다."],
    ["백플러시 위치", "실적 수량이 확정된 뒤, 불량 처리 전에 자재를 차감합니다. 부족하면 전체 롤백합니다."],
    ["불량 처리 방식", "품목 설정에 따라 불량을 자식 LOT으로 떼어 보류하거나 기록만 남깁니다."],
    ["부분 실적", "완료가 아니면 누적만 하고 LOT은 같은 공정에서 계속 작업 중 상태로 둡니다."],
  ], { title: "구현 주석" });
  s.addNotes("공정 실적은 코어에서 가장 중요한 처리입니다. 두 장으로 나눠 그렸지만 실제로는 하나의 트랜잭션입니다.\n1장은 모든 실적(부분 실적 포함)에 공통인 부분입니다: 잠금, 환산, 수량 검증, 백플러시, 불량 처리, 누적.\n투입 가능 수량 = 공정 시작 시점의 in_qty × (1 + 초과 생산 허용률). 부분 실적이 여러 번이면 누적값으로 비교합니다.\n불량 분할 방식에서는 불량 수량만큼 자식 LOT을 만들고(LOT-F06 재사용), 공정 LOT의 qty를 그만큼 줄입니다.");
}

// 15. F11 part2
{
  const s = content("LOT-F11 공정 실적 처리 (2/2): 완료 처리와 생산입고", "03 LOT 기능별 처리흐름");
  const f = new Flow(s, { cols: 3, rows: 7, nw: 2.35, nh: 0.52, dw: 2.4, dh: 0.66 });
  f.add("a", 1, 0, "io", "완료 처리 시작", "")
    .add("b", 1, 1, "db", "LOT 수량 = 양품 수량", "다음 공정 투입 가능 수량", { m: 1 })
    .add("c", 1, 2, "dec", "새 LOT 정책?", "", { m: 2 })
    .add("c2", 2, 2, "db", "새 LOT 생성", "계보 TRANSFORM · 원 LOT 소진", { w: 2.25 })
    .add("d", 1, 3, "dec", "입고점 공정?", "", { m: 3 })
    .add("d0", 0, 4, "db", "생산입고 (F12)", "재고 단계 · PRD · 검사대기", { w: 2.25 })
    .add("d2", 2, 4, "db", "다음 공정으로", "현재 공정 이동 · 대기", { w: 2.25 })
    .add("e", 1, 5, "db", "작업지시 진척 · 상태", "공정·지시 누적, 자동 완료", { m: 4 })
    .add("g", 1, 6, "evt", "outbox · 응답", "WipOperationReported 외", { m: 5 });
  f.edge("a", "b").edge("b", "c").edge("c", "c2", { label: "예", kind: "yes" }).edge("c", "d", { label: "아니오" })
    .edge("c2", "d", { via: "v" }).edge("d", "d0", { label: "예", via: "h", kind: "yes" }).edge("d", "d2", { label: "아니오", via: "h" })
    .edge("d0", "e", { via: "v" }).edge("d2", "e", { via: "v" }).edge("e", "g");
  panel(s, [
    ["다음 공정 수량", "완료 공정의 양품 수량이 다음 공정에서 시작할 수 있는 최대 수량이 됩니다."],
    ["새 LOT 정책", "열처리·배합처럼 LOT 단위가 바뀌는 공정만 새 LOT을 만들고 계보로 연결합니다."],
    ["생산입고", "입고점이면 재고 단계로 바꾸고 PRD 트랜잭션을 만듭니다. 검사 대상이면 검사대기입니다."],
    ["지시 상태 자동 계산", "공정별 누적 수량으로 작업지시 진척과 완료 여부를 계산합니다."],
    ["이벤트 묶음", "실적, 생산입고, 검사 의뢰 이벤트를 같은 outbox에 순서대로 기록합니다."],
  ], { title: "구현 주석" });
  s.addNotes("2장은 '공정 완료' 요청일 때만 실행되는 부분입니다.\n분기 순서가 중요합니다: 먼저 새 LOT 정책을 적용하고(LOT이 바뀔 수 있으므로), 그다음 입고점 여부를 판단합니다. 새 LOT이 생겼다면 이후 처리는 새 LOT 기준입니다.\n공정검사 대상 공정이면(qc_required) InspectionRequested 이벤트를 추가로 기록합니다. 그림에서는 outbox 상자에 포함했습니다.\n생산입고 위치: 공정에 지정된 입고 창고가 있으면 그곳, 없으면 품목 기본 창고입니다.");
}

// 16. F13 reversal
{
  const s = content("LOT-F13 실적 취소: 처리 순서를 거꾸로 되돌리기", "03 LOT 기능별 처리흐름");
  s.addShape(SH.ROUNDED_RECTANGLE, { x: DX, y: TOP, w: DW, h: 0.95, fill: { color: C.background2 }, line: { color: C.background2 }, rectRadius: 0.06, objectName: "precheck" });
  txt(s, "취소 전 확인", DX + 0.2, TOP + 0.08, 2, 0.3, { size: 12, bold: true, color: C.text2 });
  marker(s, 1, DX - 0.1, TOP - 0.1);
  ["작업지시 마감 전", "뒤 공정 실적 없음", "생산 LOT 미사용·미출하", "취소 권한 · 사유"].forEach((t, i) => box(s, t, DX + 0.2 + i * 2.05, TOP + 0.45, 1.9, 0.38, "task", { size: 10.5 }));
  const bw = 1.22, gap = (DW - 6 * bw) / 5, y1 = TOP + 1.7, y2 = TOP + 3.35, bh = 0.78;
  const X = (i) => DX + i * (bw + gap);
  txt(s, "실적 처리 순서 →", DX, y1 - 0.35, 3, 0.3, { size: 12, bold: true, color: C.accent1 });
  txt(s, "← 취소 처리 순서 (역순)", DX + DW - 3, y2 + bh + 0.07, 3, 0.3, { size: 12, bold: true, color: C.accent4, align: "right" });
  const fw = [["자재 투입", "CON −"], ["불량 분할", "자식 LOT"], ["실적 누적", "good · defect"], ["다음 공정", "위치·qty"], ["생산입고", "PRD +"], ["이벤트", "Reported"]];
  const rv = [["CON 역분개", "자재 잔량 복귀"], ["자식 LOT 복귀", "원 LOT으로"], ["실적 행 취소", "CANCELLED"], ["공정 복귀", "현재 공정·qty"], ["PRD 역분개", "재고 단계 해제"], ["이벤트", "Reversed"]];
  fw.forEach(([a, b], i) => { node(s, a, b, X(i), y1, bw, bh, "task"); if (i < 5) line(s, X(i) + bw, y1 + bh / 2, X(i + 1), y1 + bh / 2); });
  rv.forEach(([a, b], i) => { node(s, a, b, X(i), y2, bw, bh, i === 5 ? "evt" : "sys"); if (i > 0) line(s, X(i), y2 + bh / 2, X(i - 1) + bw, y2 + bh / 2, { color: C.accent4 }); line(s, X(i) + bw / 2, y1 + bh, X(i) + bw / 2, y2, { arrow: false, dash: "sysDot", color: C.accent5, width: 0.75 }); });
  marker(s, 2, X(5) - 0.13, y2 - 0.13, 0.26);
  marker(s, 3, X(0) - 0.13, y2 - 0.13, 0.26);
  box(s, [{ text: "삭제하지 않는다  ", options: { bold: true } }, { text: "inventory_txn.reversal_of_txn_id · lot_genealogy.reversed · material_consumption.reversed · lot 상태 이력으로 원래 기록과 취소 기록을 모두 남깁니다." }],
    DX, TOP + 4.65, DW, 0.75, "soft", { size: 11.5, align: "left", margin: 10 });
  marker(s, 4, DX - 0.1, TOP + 4.55);
  panel(s, [
    ["취소 가능 조건", "네 가지를 모두 만족해야 합니다. 뒤 공정 실적이 있으면 뒤에서부터 차례로 취소합니다."],
    ["역순 처리", "실적을 처리한 순서의 반대로 되돌려야 잔량이 음수가 되는 중간 상태가 생기지 않습니다."],
    ["상태 복귀", "소진됐던 자재 LOT은 잔량이 생기면 직전 상태(가용)로 돌아갑니다."],
    ["기록 보존", "취소도 하나의 트랜잭션 기록입니다. 원래 트랜잭션을 찾아 반대 부호로 만듭니다."],
    ["ERP 연동", "ProductionReportReversed 이벤트로 ERP에도 취소를 전달합니다."],
  ], { title: "구현 주석" });
  s.addNotes("실적 취소는 '원래 처리에서 만든 기록을 모두 찾아 반대 기록을 만드는 것'입니다. 그래서 실적 처리 때 같은 txn_group_id와 ref_doc_id(실적 ID)를 모든 트랜잭션·계보·투입 기록에 남겨 두는 것이 중요합니다. 취소 시 이 ID로 대상을 한 번에 찾습니다.\n위 줄은 원래 실적 처리 순서, 아래 줄은 취소 처리 순서이며 점선으로 짝을 표시했습니다.\n생산입고된 LOT이 이미 다음 작업지시에 투입됐거나 출하됐다면 취소할 수 없습니다(LOT-E017). 이 경우 재고 조정과 별도 처리 절차로 대응합니다.");
}

// 17. Trace
{
  const s = content("LOT-F15 추적 조회 처리", "03 LOT 기능별 처리흐름");
  const f = new Flow(s, { cols: 3, rows: 7, nw: 2.35, nh: 0.52, dw: 2.4, dh: 0.66 });
  f.add("a", 1, 0, "io", "추적 요청", "LOT · 방향 · 최대 깊이", { m: 1 })
    .add("b", 1, 1, "proc", "시작 LOT 확인", "테넌트 조건(저장소 클래스)")
    .add("c", 1, 2, "db", "재귀 조회 (읽기)", "순환 방지 · 깊이 제한", { m: 2 })
    .add("d", 1, 3, "dec", "결과가 한도 초과?", "")
    .add("d2", 2, 3, "proc", "부분 결과 + 경고", "더 보기로 이어서 조회", { w: 2.2 })
    .add("e", 1, 4, "proc", "LOT 정보 일괄 조회", "한 번에 IN 조회", { m: 3 })
    .add("f0", 0, 5, "proc", "공정 이력", "설비 · 작업자 · 시각", { w: 2.2 })
    .add("f1", 1, 5, "proc", "검사 결과", "판정 · 불합격 항목", { m: 4 })
    .add("f2", 2, 5, "proc", "출하처", "출하번호 · 고객", { w: 2.2 })
    .add("g", 1, 6, "io", "트리 조립 · 응답", "", { m: 5 })
    .add("h", 2, 6, "evt", "일괄 보류 (F04)", "선택 LOT", { w: 2.2 });
  f.edge("a", "b").edge("b", "c").edge("c", "d").edge("d", "d2", { label: "예" }).edge("d", "e", { label: "아니오" })
    .edge("e", "f0", { via: "h" }).edge("e", "f1").edge("e", "f2", { via: "h" })
    .edge("f0", "g", { pts: (A, B) => { const m = (A.y + A.h + B.y) / 2; return [[A.cx, A.y + A.h], [A.cx, m], [B.cx - 0.5, m], [B.cx - 0.5, B.y]]; } }).edge("f1", "g").edge("f2", "g", { pts: (A, B) => { const m = (A.y + A.h + B.y) / 2; return [[A.cx, A.y + A.h], [A.cx, m], [B.cx + 0.5, m], [B.cx + 0.5, B.y]]; } })
    .edge("g", "h", { dash: "dash", label: "사용자 선택" });
  panel(s, [
    ["입력", "방향(역방향·정방향)과 깊이(기본 30)를 받습니다."],
    ["재귀 조회", "계보 테이블을 WITH RECURSIVE로 탐색하며 취소된 계보는 제외합니다."],
    ["N+1 방지", "결과 LOT id를 모아 LOT·품목 정보를 한 번에 조회합니다."],
    ["보강 조회", "공정 이력·검사·출하는 서로 독립이라 병렬로 조회해 응답 시간을 줄입니다."],
    ["바로 조치", "추적 화면에서 결과 LOT을 골라 바로 일괄 보류할 수 있게 연결합니다."],
  ], { title: "구현 주석" });
  s.addNotes("추적은 읽기 전용 처리라 트랜잭션 잠금이 필요 없습니다. 읽기 전용 복제 DB가 있다면 그쪽으로 보내 운영 DB 부담을 줄일 수 있습니다.\n성능 목표: 깊이 10단계, 결과 1,000건 이하에서 3초 이내. 목표를 넘는 고객사가 생기면 계보 폐포 테이블(모든 조상-자손 쌍을 미리 저장)을 검토합니다(OI-LOT-06).\n응답 형식은 트리(노드 = LOT, 간선 = 관계 유형·수량)로 주고, 화면에서 펼침·접힘으로 표시합니다.");
}

// 18. Consistency batch
{
  const s = content("정합성 검증 배치", "03 LOT 기능별 처리흐름");
  const f = new Flow(s, { cols: 3, rows: 6, nw: 2.6, nh: 0.58, dw: 2.4, dh: 0.7 });
  f.add("a", 1, 0, "io", "일일 스케줄", "사이트별 야간 실행", { m: 1 })
    .add("b", 1, 1, "proc", "검사 1", "LOT 수량 = 위치별 잔량 합계", { m: 2 })
    .add("c", 1, 2, "proc", "검사 2", "잔량 = 트랜잭션 누적")
    .add("d", 1, 3, "proc", "검사 3", "보조 수량 · 종료 상태 잔량 0")
    .add("e", 1, 4, "dec", "불일치 있음?", "", { m: 3 })
    .add("e0", 0, 4, "ok", "정상 기록", "실행 이력", { w: 2.0 })
    .add("e2", 2, 4, "err", "리포트 · 알림", "운영자·관리자", { w: 2.0 })
    .add("g", 2, 5, "proc", "원인 조사 → 재고 조정", "자동 수정하지 않음", { w: 2.4, m: 4 });
  f.edge("a", "b").edge("b", "c").edge("c", "d").edge("d", "e").edge("e", "e0", { label: "아니오", kind: "yes" }).edge("e", "e2", { label: "예", kind: "no" }).edge("e2", "g");
  panel(s, [
    ["읽기 전용 실행", "운영 시간 외에 실행하고, 결과만 기록합니다."],
    ["세 가지 검사", "명세서 §10.4 쿼리를 그대로 씁니다. 불일치는 코드 버그나 직접 DB 수정의 신호입니다."],
    ["알림", "불일치 건수와 대상 LOT 목록을 운영자에게 보냅니다."],
    ["수정은 조정으로", "배치가 데이터를 고치지 않습니다. 확인 후 재고 조정(ADJ)으로 바로잡아 기록을 남깁니다."],
  ], { title: "구현 주석" });
  s.addNotes("정합성 배치는 개발 단계에서 특히 유용합니다. 통합 테스트 마지막에 이 검사를 실행해 불일치가 0인지 확인하면, 재고 처리 버그를 일찍 찾을 수 있습니다.\n운영에서는 매일 실행하고, 불일치가 생기면 원인(코드 버그, DB 직접 수정, 동시성 문제)을 조사합니다.");
}

// ======================================================================
section("04", "단위 기능별 처리흐름", "SPEC-UOM-001의 환산·저장 규칙을 구현하는 방법\n수량 파이프라인 · 환산 해석 · 이중 단위 · 소요량 · 기준정보 검증");

// 20. Quantity pipeline
{
  const s = content("수량 입력에서 저장까지의 처리", "04 단위 기능별 처리흐름");
  const steps = [["io", "API 입력", "{ value, unit }"], ["proc", "Quantity 생성", "값 + 단위"], ["proc", "입력 검증", "허용 단위 · 정수"], ["proc", "기준 단위 환산", "toBase(ctx)"], ["proc", "저장 반올림", "소수 6자리"], ["proc", "도메인 처리", "기준 단위만"], ["db", "저장", "기준 + 입력 원본"]];
  const ex = ["\"value\": \"2\"\n\"unit\": \"BOX\"", "Quantity(2, BOX)", "BOX = 출하 허용\n정수 단위 OK", "f(BOX) = 24\n→ 48 EA", "48.000000 EA", "출하: 부호 −\n−48 EA", "qty_delta −48\ninput 2 BOX"];
  const bw = 1.1, gap = (DW - 7 * bw) / 6, y = TOP + 0.35, bh = 0.85;
  txt(s, "처리 단계", DX, TOP, 3, 0.3, { size: 12, bold: true, color: C.text2 });
  txt(s, "예: 브래킷(기준 단위 EA, 1 BOX = 24 EA) 2 BOX 출하", DX, y + bh + 0.3, DW, 0.3, { size: 12, bold: true, color: C.text2 });
  steps.forEach(([t, a, b], i) => {
    const x = DX + i * (bw + gap);
    node(s, a, b, x, y, bw, bh, TYPE[t], { tsize: 11, dsize: 9.5 });
    if (i < 6) line(s, x + bw, y + bh / 2, x + bw + gap, y + bh / 2);
    box(s, ex[i], x, y + bh + 0.7, bw, 0.95, "soft", { size: 9.5 });
  });
  [[1, 0], [2, 2], [3, 3], [4, 4], [5, 6]].forEach(([k, i]) => marker(s, k, DX + i * (bw + gap) - 0.13, y - 0.13, 0.26));
  box(s, [{ text: "응답  ", options: { bold: true } }, { text: "기준 단위 −48 EA와 요청한 표시 단위 2 BOX를 함께 돌려줍니다 (표시용 반올림은 단위 자릿수 기준)." }], DX, TOP + 3.0, DW, 0.6, "key", { size: 12, align: "left", margin: 10 });
  box(s, [{ text: "금지 사항  ", options: { bold: true } }, { text: "수량에 float/double 사용 · 단위 없는 숫자 전달 · 계산 중간 반올림 · 환산 실패를 0이나 1로 대체" }], DX, TOP + 3.8, DW, 0.6, "ng", { size: 12, align: "left", margin: 10 });
  box(s, [{ text: "ERP 연동  ", options: { bold: true } }, { text: "입력 원본(2 BOX)을 남겨 두므로 ERP가 판매 단위로 수량을 요구해도 그대로 돌려줄 수 있습니다." }], DX, TOP + 4.6, DW, 0.6, "soft", { size: 12, align: "left", margin: 10 });
  panel(s, [
    ["문자열 수량", "API는 수량을 문자열로 받아 고정 소수로 바로 바꿉니다. JSON 숫자는 정밀도를 잃을 수 있습니다."],
    ["허용 단위 확인", "품목의 용도별 단위(구매·투입·판매 등)에 없는 단위는 UNIT-E008입니다."],
    ["환산 위치", "애플리케이션 서비스 입구에서 한 번만 환산합니다(공통 파이프라인 ③)."],
    ["반올림 한 번", "저장 직전에 6자리로 한 번만 반올림합니다. 표시용 반올림은 응답에서만 합니다."],
    ["원본 보존", "input_unit과 input_qty를 트랜잭션에 함께 저장합니다."],
  ], { title: "구현 주석" });
  s.addNotes("모든 수량 입력은 이 7단계를 거칩니다. 예시는 브래킷 2 BOX 출하입니다.\n구현 팁: Quantity 값 객체에 단위가 다른 수량끼리 더하거나 빼면 예외를 내도록 만들어 두면, 단위를 섞어 계산하는 버그를 컴파일·테스트 단계에서 잡을 수 있습니다.\n언어별 고정 소수 타입: Java BigDecimal, C# decimal, Python Decimal, JavaScript는 decimal.js 같은 라이브러리. DB는 numeric(18,6).");
}

// 21. Conversion resolution
{
  const s = content("환산 해석 흐름: 어떤 계수를 쓸지 정하는 순서", "04 단위 기능별 처리흐름");
  const f = new Flow(s, { cols: 3, rows: 8, nw: 2.2, nh: 0.48, dw: 2.75, dh: 0.58 });
  const D = [
    ["d1", "같은 단위?", "그대로 반환", ""],
    ["d2", "같은 차원 · 고정 계수?", "공통 계수 비율", "KG → G"],
    ["d3", "품목 정보 있음?", null, ""],
    ["d4", "LOT 실측 있음?", "LOT별 계수", "ROLL = 98.5 M"],
    ["d5", "품목 환산 있음?", "품목별 계수", "BOX = 24 EA"],
    ["d6", "기준 단위와 같은 차원?", "공통 계수", "YD → M"],
    ["d7", "같은 차원 품목 환산 경유?", "공통 × 품목", "G → KG → EA"],
    ["d8", "파생 Provider 있음?", "업종 SPI", "원단 · 정유"],
  ];
  D.forEach(([id, q, ok, ex], i) => {
    f.add(id, 1, i, "dec", q, "", { ts: 10, m: [1, 0, 2, 3, 0, 0, 0, 4][i] || undefined });
    if (ok) { f.add(id + "y", 2, i, "ok", ok, ex, { w: 2.0, h: 0.46, ds: 9 }); f.edge(id, id + "y", { label: "예", kind: "yes" }); }
  });
  D.forEach(([id], i) => { if (i < 7) f.edge(id, D[i + 1][0], { label: i === 2 ? "예" : "아니오", kind: i === 2 ? "yes" : undefined }); });
  f.add("e3", 0, 2, "err", "UNIT-E001", "", { w: 1.4, h: 0.42 }).edge("d3", "e3", { label: "아니오", kind: "no" });
  f.add("e8", 0, 7, "err", "UNIT-E001", "", { w: 1.4, h: 0.42 }).edge("d8", "e8", { label: "아니오", kind: "no" });
  txt(s, "▼ 여기부터 from · to 단위 각각 f(u)를 구함", DX, f.n.d3.y + f.n.d3.h + 0.1, 2.0, 0.45, { size: 9.5, color: C.accent1, bold: true });
  panel(s, [
    ["빠른 경로", "같은 단위나 같은 차원의 고정 단위는 품목 정보 없이 바로 계산합니다."],
    ["품목 필수 구간", "포장 단위나 다른 차원 사이의 환산은 품목(필요하면 LOT) 정보가 있어야 합니다."],
    ["구체적인 값 우선", "LOT 실측 → 품목 환산 → 공통 → 파생 순으로 찾습니다. 가변 포장 단위인데 LOT 실측이 없으면 UNIT-E004입니다."],
    ["파생 환산", "원단 폭·평량, 정유 밀도·온도 같은 업종 계산은 Provider를 등록한 고객사에서만 동작합니다."],
    ["결과 계산", "결과 = 수량 × f(from) ÷ f(to). 계산은 고정 소수로 하고 반올림은 저장 시 한 번만 합니다."],
  ], { title: "구현 주석" });
  s.addNotes("UnitService.factorToBase의 구현 순서를 그대로 그린 그림입니다.\n예시 — 원단(기준 단위 M)에서 50 YD를 KG으로: f(YD) = 0.9144(⑥ 같은 길이 차원), f(KG) = 1 ÷ 0.3(⑤ 품목 환산 또는 ⑧ 폭·평량 파생). 결과 = 50 × 0.9144 ÷ 3.333… = 13.716 KG.\n캐시: 단위 마스터와 품목 환산은 테넌트별로 캐시하고 기준정보 저장 이벤트로 무효화합니다. LOT 실측은 입고 직후 바로 쓰이므로 캐시하지 않습니다.\n이 함수는 순수 계산에 가까우므로 단위 테스트로 업종별 예시(TS-UNIT-01~17)를 모두 자동 검증합니다.");
}

// 22. Catch weight
{
  const s = content("이중 단위(보조 수량) 처리 흐름", "04 단위 기능별 처리흐름");
  const f = new Flow(s, { cols: 3, rows: 7, nw: 2.3, nh: 0.52, dw: 2.4, dh: 0.64 });
  f.add("a", 1, 0, "io", "재고 변동 처리", "입고 · 실적 · 출하 · 이동 · 조정", { m: 1 })
    .add("b", 1, 1, "dec", "이중 단위 품목?", "")
    .add("b0", 0, 1, "proc", "기준 수량만 저장", "", { w: 2.1 })
    .add("c", 1, 2, "dec", "보조 수량 입력 업무?", "", { ts: 10, m: 2 })
    .add("c0", 0, 3, "db", "평균 비율로 계산", "수량 × LOT 보조/기준", { w: 2.1, m: 3 })
    .add("d", 1, 3, "proc", "보조 수량 입력", "저울 · 계량기 연동")
    .add("e", 1, 4, "dec", "편차 허용 범위?", "", { m: 4 })
    .add("e2", 2, 4, "err", "설정: 무시·경고·차단", "UNIT-E006", { w: 2.1 })
    .add("g", 1, 5, "dec", "LOT 잔량 0?", "")
    .add("g2", 2, 5, "db", "보조 잔량도 0 정리", "끝자리 오차 제거", { w: 2.1, m: 5 })
    .add("h", 1, 6, "db", "qty · qty2 저장", "트랜잭션 · 잔량 · LOT");
  f.edge("a", "b").edge("b", "b0", { label: "아니오" }).edge("b", "c", { label: "예", kind: "yes" })
    .edge("c", "d", { label: "예", kind: "yes" }).edge("c", "c0", { label: "아니오", via: "h" })
    .edge("d", "e").edge("e", "e2", { label: "아니오", kind: "no" }).edge("e", "g", { label: "예", kind: "yes" })
    .edge("c0", "g", { via: "v" }).edge("g", "g2", { label: "예" }).edge("g", "h", { label: "아니오" })
    .edge("g2", "h", { via: "v", pts: (A, B) => [[A.cx, A.y + A.h], [A.cx, B.cy], [B.x + B.w, B.cy]] });
  panel(s, [
    ["대상 업무", "재고가 바뀌는 모든 처리에서 실행되며, 이중 단위가 아닌 품목은 바로 빠져나갑니다."],
    ["입력하는 업무", "입고·생산 실적·출하·조정은 실측 보조 수량을 입력받습니다."],
    ["입력 안 하는 업무", "이동처럼 실측이 없는 처리는 LOT의 평균 비율로 보조 수량을 계산합니다."],
    ["편차 검사", "기대 비율과 비교해 허용 편차(예: ±3%)를 넘으면 설정에 따라 경고하거나 막습니다."],
    ["0 정리", "비율 계산으로 생긴 끝자리 오차는 LOT 잔량이 0이 될 때 보조 잔량도 0으로 맞춰 정리합니다."],
  ], { title: "구현 주석" });
  s.addNotes("이중 단위는 원단(M와 KG), 정유(KL와 TON)처럼 두 단위의 비율이 LOT마다 다른 품목에 씁니다.\n예: 원단 ROLL 98.5 M, 30.1 KG 입고. 기대 비율 0.3 KG/M이면 기대값 29.55 KG, 편차 +1.86%로 허용 범위 ±3% 안이라 통과합니다. 이 ROLL에서 40 M를 이동하면 보조 수량은 40 × 30.1 ÷ 98.5 = 12.223350 KG으로 계산합니다.\n저울 연동: 현장 단말이 저울 값을 읽어 보조 수량 입력란에 자동으로 채우고, 출처(SCALE)를 함께 저장합니다.");
}

// 23. BOM requirement / backflush
{
  const s = content("BOM 소요량 계산과 백플러시 차감", "04 단위 기능별 처리흐름");
  const f = new Flow(s, { cols: 3, rows: 8, nw: 2.3, nh: 0.48, dw: 2.2, dh: 0.6 });
  f.add("a", 1, 0, "io", "생산 수량", "작업지시 또는 실적", { m: 1 })
    .add("b", 1, 1, "proc", "상위 기준 단위로 환산", "")
    .add("c", 1, 2, "proc", "라인 소요량 계산", "÷ 기준수량 × 소요량 × (1+로스)", { m: 2 })
    .add("d", 1, 3, "proc", "자재 기준 단위로 환산", "라인 단위 → 자재 단위")
    .add("e", 1, 4, "dec", "정수 단위?", "", { m: 3 })
    .add("e0", 0, 4, "proc", "올림 (CEIL)", "", { w: 1.6 })
    .add("e2", 2, 4, "proc", "6자리 반올림", "", { w: 1.6 })
    .add("g", 1, 5, "dec", "백플러시?", "")
    .add("g0", 0, 5, "io", "불출 요청 수량", "", { w: 1.6 })
    .add("h", 1, 6, "db", "가용 LOT 순서 조회", "현장 위치 · FIFO/FEFO", { m: 4 })
    .add("i", 1, 7, "dec", "잔량 충분?", "")
    .add("i0", 0, 7, "db", "LOT별 CON 차감", "", { w: 1.6 })
    .add("i2", 2, 7, "err", "E006 또는 음수 허용", "", { w: 1.8, m: 5 });
  f.edge("a", "b").edge("b", "c").edge("c", "d").edge("d", "e")
    .edge("e", "e0", { label: "예" }).edge("e", "e2", { label: "아니오" })
    .edge("e0", "g", { via: "v", pts: (A, B) => [[A.cx, A.y + A.h], [A.cx, A.y + A.h + 0.08], [B.cx, A.y + A.h + 0.08], [B.cx, B.y]] })
    .edge("e2", "g", { pts: (A, B) => [[A.cx, A.y + A.h], [A.cx, A.y + A.h + 0.08], [B.cx, A.y + A.h + 0.08]] })
    .edge("g", "g0", { label: "아니오" }).edge("g", "h", { label: "예", kind: "yes" }).edge("h", "i")
    .edge("i", "i0", { label: "예", kind: "yes" }).edge("i", "i2", { label: "아니오", kind: "no" });
  panel(s, [
    ["입력", "작업지시 생성(불출 계획)과 실적 등록(백플러시) 두 곳에서 같은 계산 함수를 씁니다."],
    ["계산 예", "블랭크 1,000 EA × 코일 0.85 KG × 1.03 = 875.5 KG"],
    ["정수 자재", "볼트 0.31 EA × 120 = 37.2 → 38 EA로 올립니다. 소수 자재는 6자리 반올림입니다."],
    ["LOT 선택", "현장 위치의 가용 LOT을 선입선출(또는 유효기간 순)로 골라 필요한 만큼 나눠 차감합니다."],
    ["부족할 때", "기본은 전체 롤백(E006)입니다. 음수 재고 허용은 권장하지 않는 예외 설정입니다."],
  ], { title: "계산 · 구현 주석" });
  s.addNotes("소요량 계산식: 필요량(라인 단위) = 생산 수량(상위 기준 단위) ÷ BOM 기준 수량 × 라인 소요량 × (1 + 로스율). 그다음 라인 단위를 자재 기준 단위로 환산하고 반올림합니다.\n로스율은 불출 계획과 백플러시에만 씁니다. 스캔 투입의 실제 투입량은 작업자가 입력한 값입니다.\n백플러시 LOT 선택: 여러 LOT에서 나눠 차감할 수 있으며, 차감한 LOT마다 투입 기록·재고 트랜잭션·계보를 각각 만듭니다.");
}

// 24. Op unit & master data validation
{
  const s = content("공정 단위 실적과 기준정보 저장 검증", "04 단위 기능별 처리흐름");
  const cw = 4.1;
  txt(s, "공정 단위 실적 (예: 사출, 1 SHOT = 4 EA)", DX, TOP, cw, 0.35, { size: 13, bold: true, color: C.text2, align: "center" });
  txt(s, "품목 · 라우팅 저장 검증", DX + cw + 0.2, TOP, cw, 0.35, { size: 13, bold: true, color: C.text2, align: "center" });
  const L = new Flow(s, { x: DX, y: TOP + 0.45, w: cw, h: 5.05, cols: 1, rows: 5, nw: 2.9, nh: 0.62 });
  L.add("a", 0, 0, "io", "실적 입력 250 SHOT", "단말은 공정 단위로 입력", { m: 1 })
    .add("b", 0, 1, "proc", "공정 단위 확인", "라우팅 공정 op_unit = SHOT")
    .add("c", 0, 2, "proc", "f(SHOT) = 4 EA", "품목 환산")
    .add("d", 0, 3, "db", "기준 단위 1,000 EA 저장", "op_good_qty = 250 보존", { m: 2 })
    .add("e", 0, 4, "evt", "표시: 250 SHOT (1,000 EA)", "");
  ["a", "b", "c", "d", "e"].reduce((p, c) => (L.edge(p, c), c));
  const R = new Flow(s, { x: DX + cw + 0.2, y: TOP + 0.45, w: cw, h: 5.05, cols: 1, rows: 6, nw: 2.9, nh: 0.56, dw: 2.7, dh: 0.62 });
  R.add("a", 0, 0, "io", "품목 · 라우팅 저장", "", { m: 3 })
    .add("b", 0, 1, "dec", "기준 단위가 포장 단위?", "", { ts: 10 })
    .add("c", 0, 2, "dec", "기준 단위 변경 + 재고 있음?", "", { ts: 10, m: 4 })
    .add("d", 0, 3, "dec", "보조 단위 차원 = 기준?", "", { ts: 10 })
    .add("e", 0, 4, "dec", "공정 단위 환산 불가?", "", { ts: 10 })
    .add("g", 0, 5, "db", "저장 · 캐시 무효화", "포장 입수 변경은 새 행", { m: 5 });
  ["a", "b", "c", "d", "e", "g"].reduce((p, c) => (R.edge(p, c, p === "a" ? {} : { label: "아니오" }), c));
  const rx = DX + cw + 0.2 + cw / 2 + 1.38;
  errLabel(s, "→ 거부", rx, R.n.b.cy - 0.13, 0.7);
  errLabel(s, "→ E007", rx, R.n.c.cy - 0.13, 0.7);
  errLabel(s, "→ 거부", rx, R.n.d.cy - 0.13, 0.7);
  errLabel(s, "→ E005", rx, R.n.e.cy - 0.13, 0.7);
  panel(s, [
    ["공정 단위 입력", "현장에서 익숙한 단위(SHOT, ROLL, BBL)로 입력받아 작업자 실수를 줄입니다."],
    ["원본 보존", "공정 단위 값은 실적 행에 남겨 설비 카운터와 대조할 수 있게 합니다."],
    ["기준정보 검증", "잘못된 단위 설정은 이후 모든 처리를 틀리게 하므로 저장 시점에 막습니다."],
    ["기준 단위 변경 잠금", "재고·진행 중 지시·미결 문서가 있으면 기준 단위를 바꿀 수 없습니다."],
    ["변경 이력", "포장 입수 변경은 유효일이 있는 새 행으로 추가하고 단위 캐시를 무효화합니다."],
  ], { title: "구현 주석" });
  s.addNotes("왼쪽: 사출 공정에서 1 SHOT에 캐비티 4개로 4 EA가 나오는 경우입니다. 작업자는 설비 카운터 그대로 SHOT 수를 입력하고, 시스템은 EA로 환산해 저장합니다.\n오른쪽: 품목과 라우팅을 저장할 때의 단위 검증 순서입니다. 하나라도 걸리면 저장하지 않고 오류를 돌려줍니다.\n기준 단위 변경이 꼭 필요하면 재고를 0으로 만든 뒤 변경하거나, 새 품목 코드를 만드는 것을 운영 가이드로 안내합니다.");
}

// ======================================================================
section("05", "구현 계획", "개발 순서, 테스트 전략, 착수 전 확인할 사항");

// 26. Roadmap
{
  const s = content("구현 순서: 의존 관계에 따른 6단계", "05 구현 계획");
  const P = [
    ["플랫폼 공통", "테넌트 격리\n멱등성 · outbox\n채번 · 다국어 · 오류 코드", "TS-LOT-03, 17"],
    ["단위 (UNIT)", "단위 마스터 · 시드\nQuantity · UnitService\n업종 프로파일", "TS-UNIT 전체"],
    ["재고", "트랜잭션 · 잔량\n재고 변경 단일 진입점\n정합성 배치", "TS-LOT-18"],
    ["자재 LOT", "입고 · 검사 반영 · 보류\n이동 · 분할 · 병합\n라벨", "TS-LOT-01, 02, 14"],
    ["공정 LOT", "생성 · 시작 · 투입\n실적 · 생산입고\n취소", "TS-LOT-04~13"],
    ["추적 · 이력", "정 · 역방향 추적\nLOT 타임라인\n일괄 보류", "TS-LOT-15, 16"],
  ];
  const w = 1.9, gap = (12.33 - 6 * w) / 5, y = TOP + 0.2;
  P.forEach(([t, d, done], i) => {
    const x = 0.5 + i * (w + gap);
    s.addShape(SH.ROUNDED_RECTANGLE, { x, y, w, h: 3.6, fill: { color: C.background2 }, line: { color: C.background2 }, rectRadius: 0.08, objectName: `phase ${i + 1}` });
    s.addText(String(i + 1), { shape: SH.OVAL, x: x + 0.15, y: y + 0.15, w: 0.55, h: 0.55, fill: { color: i < 3 ? C.text2 : C.accent1 }, line: { color: C.background1, width: 1 }, fontFace: F, fontSize: 16, bold: true, color: C.background1, align: "center", valign: "middle", margin: 0, objectName: `phase num ${i + 1}` });
    txt(s, t, x + 0.8, y + 0.15, w - 0.9, 0.55, { size: 14, bold: true, color: C.text2, valign: "middle" });
    txt(s, d, x + 0.18, y + 0.9, w - 0.3, 1.6, { size: 12 });
    box(s, [{ text: "완료 기준\n", options: { bold: true, fontSize: 10 } }, { text: done, options: { fontSize: 10.5 } }], x + 0.15, y + 2.7, w - 0.3, 0.75, "task", { align: "left", margin: 6 });
    if (i < 5) line(s, x + w + 0.02, y + 0.42, x + w + gap - 0.02, y + 0.42, { color: C.text2 });
  });
  box(s, [{ text: "병렬로 진행할 수 있는 부분  ", options: { bold: true, color: C.accent2 } }, { text: "1단계가 끝나면 2단계(단위)와 3단계(재고)는 동시에 개발할 수 있습니다. 기준정보(품목·BOM·라우팅) 최소 기능은 2단계와 함께 만듭니다." }],
    0.5, TOP + 4.1, 12.33, 0.7, "key", { size: 12.5, align: "left", margin: 12 });
  txt(s, "남색 번호 = 기반 단계 (이후 모든 기능이 의존), 파란 번호 = 업무 기능 단계", 0.5, TOP + 4.95, 12.33, 0.3, { size: 11, color: C.accent5 });
  s.addNotes("구현 순서는 의존 관계를 따릅니다. 재고 처리는 단위 환산에, LOT은 재고 처리에, 공정 LOT은 자재 LOT에 의존합니다.\n각 단계의 '완료 기준'은 운영명세서의 테스트 시나리오 ID입니다. 해당 시나리오가 자동 테스트로 통과하면 다음 단계로 넘어갑니다.\n1~3단계는 화면이 거의 없는 기반 작업이므로, 진행 상황을 보여주기 위해 4단계부터 현장 단말 화면을 함께 만드는 것을 권장합니다.");
}

// 27. Test strategy
{
  const s = content("테스트 전략", "05 구현 계획");
  const L = [
    ["E2E 시나리오", "입고 → 투입 → 실적 → 생산입고 → 추적 한 바퀴", 3.6, "evt"],
    ["동시성 · 멱등성", "동시 투입, 재전송, 잠금 대기 시간 초과", 5.0, "warn"],
    ["통합 테스트", "실제 MariaDB로 기능별 TS-LOT 시나리오, 마지막에 정합성 검사", 6.6, "sys"],
    ["단위 테스트", "UnitService 계산(TS-UNIT), LOT 상태 기계, 채번 패턴, 검증기", 8.2, "key"],
  ];
  L.forEach(([t, d, w, st], i) => {
    const x = DX + (DW - w) / 2, y = TOP + 0.2 + i * 1.2;
    box(s, [{ text: t, options: { bold: true, fontSize: 14, breakLine: true } }, { text: d, options: { fontSize: 11 } }], x, y, w, 1.0, st, { margin: 6 });
    marker(s, i + 1, x - 0.15, y - 0.12, 0.28);
  });
  txt(s, "위로 갈수록 느리고 개수가 적음 · 아래로 갈수록 빠르고 개수가 많음", DX, TOP + 5.1, DW, 0.3, { size: 11, color: C.accent5, align: "center" });
  panel(s, [
    ["E2E", "업무흐름 전체가 이어지는지 확인합니다. 업종 프로파일별로 1개씩 둡니다."],
    ["동시성", "여러 스레드로 같은 LOT을 동시에 투입해 음수 재고와 중복 처리가 없는지 확인합니다."],
    ["통합", "DB 제약·잠금·트리거까지 실제로 확인하려면 메모리 DB(SQLite 등)가 아닌 실제 MariaDB를 씁니다."],
    ["단위", "환산 계산과 상태 전이는 순수 로직이라 빠르게 많이 검증할 수 있습니다."],
  ], { title: "구현 주석" });
  s.addNotes("명세서의 테스트 시나리오(TS-LOT 18개, TS-UNIT 17개)를 이 네 층에 배치합니다.\n통합 테스트는 테스트마다 트랜잭션을 롤백하거나 테스트용 테넌트를 새로 만들어 서로 영향을 주지 않게 합니다. 테넌트를 새로 만드는 방식은 테넌트 격리 검증도 함께 됩니다.\n모든 통합 테스트가 끝난 뒤 정합성 검증 쿼리를 실행해 불일치 0건을 확인하는 단계를 CI에 넣습니다.");
}

// 28. Open items
{
  const s = content("착수 전 확인할 사항", "05 구현 계획");
  table(s, [
    ["#", "항목", "선택지", "영향", "권장안"],
    ["1", "LOT 미관리 품목 저장 (신규 OI-LOT-09)", "기본 LOT 자동 사용 / lot_id 비워 두기", "잔량 키, 백플러시", "품목·사이트별 기본 LOT"],
    ["2", "백엔드 기술 스택", "Java·Spring / .NET / Python 등", "코드 골격, 라이브러리", "팀 역량 기준 결정"],
    ["3", "이벤트 전달 방식", "내부 버스 + 폴링 / 메시지 브로커", "발행기 구현", "초기는 내부 버스"],
    ["4", "현장 단말 오프라인", "온라인 전용 / 오프라인 입력 후 동기화", "멱등성·충돌 처리", "초기는 온라인 전용"],
    ["5", "라벨 출력 방식", "프린터 명령(ZPL) 직접 / PDF", "LabelRenderer", "ZPL 기본 + PDF 대체"],
    ["6", "박스·팔레트 번호 (신규 OI-LOT-10)", "LOT까지만 / 박스 번호까지", "포장 라벨, 출하 스캔", "고객 요구 시 선택 기능"],
  ], 0.5, TOP, [0.45, 3.2, 3.4, 2.4, 2.88], { size: 12, hsize: 12.5, rowH: 0.62, name: "open items" });
  box(s, [{ text: "다음 단계  ", options: { bold: true, color: C.accent2 } }, { text: "위 6가지가 정해지면 1단계(플랫폼 공통) 프로젝트 골격과 DB 마이그레이션 스크립트부터 만들 수 있습니다." }],
    0.5, TOP + 4.65, 12.33, 0.7, "key", { size: 13, align: "left", margin: 12 });
  s.addNotes("1번은 처리흐름을 그리면서 새로 발견한 항목입니다. 명세서에서는 재고 잔량에 LOT이 필수인데, LOT 관리를 하지 않는 품목을 어떻게 저장할지 정해야 합니다. 기본 LOT 방식을 쓰면 재고·투입 로직을 하나로 유지할 수 있어 권장합니다.\n2~5번은 구현 방식에 영향을 주는 기술 결정입니다. 특히 기술 스택이 정해져야 프로젝트 골격을 만들 수 있습니다.");
}

// ======================================================================
section("부록", "개발 상세: 공통 처리 구조", "개발자용 참고 자료\n모듈 구성, 요청 처리 순서, 동시 처리 제어, 이벤트 전송 방식");

// 4. Modules
{
  const s = content("부록 A1 · 모듈 구성과 호출 방향", "부록 개발 상세: 공통 처리 구조");
  box(s, [{ text: "API 계층  ", options: { bold: true } }, { text: "관리자 웹 · 현장 단말 · ERP 연동 어댑터 (모두 같은 API 사용)" }], DX, TOP, DW, 0.5, "key", { size: 12, align: "left", margin: 10 });
  const mods = [
    ["quality", "검사 의뢰·결과·판정\nQcService"],
    ["production", "작업지시 · 공정 LOT 실행\nWipService"],
    ["lot", "LOT · 계보 · 추적 · 라벨\nLotService · TraceService"],
    ["inventory", "재고 트랜잭션 · 잔량\nInventoryService.post"],
    ["platform", "테넌트 · 멱등성 · 채번 · outbox · UNIT · 다국어"],
  ];
  const mw = 1.55, gap = (DW - 5 * mw) / 4, my = TOP + 0.95, mh = 1.7;
  const MX = (i) => DX + i * (mw + gap);
  mods.forEach(([t, d], i) => {
    node(s, t, d, MX(i), my, mw, mh, i === 3 ? "sys" : i === 4 ? "soft" : "task", { tsize: 13, dsize: 10 });
    line(s, MX(i) + mw / 2, TOP + 0.5, MX(i) + mw / 2, my, { width: 1 });
  });
  for (let i = 1; i < 4; i++) line(s, MX(i) + mw, my + mh / 2, MX(i + 1), my + mh / 2, { color: C.text2 });
  path_(s, [[MX(0) + mw / 2, my + mh], [MX(0) + mw / 2, my + mh + 0.3], [MX(2) + mw / 2, my + mh + 0.3], [MX(2) + mw / 2, my + mh]], { color: C.text2 });
  label(s, "applyQcResult", MX(0) + mw / 2, my + mh + 0.32, MX(2) - MX(0), { align: "center" });
  [[1, 1], [2, 3], [3, 0]].forEach(([k, i]) => marker(s, k, MX(i) - 0.12, my - 0.14, 0.26));
  box(s, [{ text: "Outbox → 이벤트 발행기 → 구독자  ", options: { bold: true } }, { text: "ERP 어댑터 · 라벨 출력 · 검사 의뢰 · 확장 모듈(설비, SPC)" }], DX, TOP + 3.35, DW, 0.55, "evt", { size: 12, align: "left", margin: 10 });
  marker(s, 4, DX - 0.1, TOP + 3.22);
  box(s, [{ text: "extension-spi  ", options: { bold: true } }, { text: "LotNumberGenerator · ConsumptionValidator · LotMergeRule · LabelRenderer · DerivedConversionProvider" }], DX, TOP + 4.1, DW, 0.55, "soft", { size: 11.5, align: "left", margin: 10 });
  marker(s, 5, DX - 0.1, TOP + 3.97);
  txt(s, "화살표 = 호출 방향 (역방향 호출 금지)", DX, TOP + 4.85, DW, 0.3, { size: 11, color: C.accent5 });
  panel(s, [
    ["한 방향 호출", "production → lot → inventory → platform 순서로만 호출합니다. 반대 방향은 이벤트로 연결합니다."],
    ["재고 변경 진입점은 하나", "모든 재고 변경은 InventoryService.post만 거칩니다. 다른 모듈은 잔량 테이블을 직접 바꾸지 않습니다."],
    ["품질은 LOT 서비스 호출", "판정 결과는 lot.applyQcResult로 반영해 상태 규칙을 한 곳에서 관리합니다."],
    ["모듈 간 느슨한 연결", "ERP 전송, 라벨, 확장 모듈은 이벤트 구독자로 붙여 코어 처리에 영향을 주지 않습니다."],
    ["고객사 확장", "검증·채번·라벨·환산처럼 고객사마다 다른 로직은 SPI 구현체를 교체해 처리합니다."],
  ], { title: "구현 주석" });
  s.addNotes("모듈러 모놀리스 구조입니다. 하나의 애플리케이션으로 배포하지만 모듈 경계와 호출 방향은 엄격히 지킵니다. 나중에 특정 모듈을 별도 서비스로 분리할 때 이 경계가 그대로 서비스 경계가 됩니다.\n호출 방향 규칙은 아키텍처 테스트(예: 패키지 의존성 검사)로 빌드 시 자동 검증하는 것을 권장합니다.\nplatform 모듈에는 업무 로직이 없고, 모든 모듈이 공통으로 쓰는 기능만 둡니다.");
}

// 5. Pipeline
{
  const s = content("부록 A2 · 공통 요청 처리 파이프라인 (모든 쓰기 기능)", "부록 개발 상세: 공통 처리 구조");
  const f = new Flow(s, { cols: 5, rows: 4, nw: 1.42, nh: 0.78, dw: 1.5, dh: 0.9 });
  f.add("dup", 2, 0, "io", "저장된 응답 반환", "같은 결과 재전송", { h: 0.62 })
    .add("a1", 0, 1, "io", "요청 수신", "client_request_id", { m: 1 })
    .add("a2", 1, 1, "proc", "인증 · 테넌트", "요청 컨텍스트에 테넌트 설정")
    .add("a3", 2, 1, "dec", "처리 이력 있음?", "", { m: 2 })
    .add("a4", 3, 1, "proc", "단위 환산", "Quantity → 기준 단위", { m: 3 })
    .add("a5", 4, 1, "proc", "입력 검증", "형식 · 권한")
    .add("a6", 4, 2, "db", "트랜잭션 · 잠금", "고정 순서", { m: 4 })
    .add("a7", 3, 2, "proc", "업무 검증", "상태 · 수량 · SPI")
    .add("a8", 2, 2, "db", "업무 처리", "도메인 + 재고 post")
    .add("a9", 1, 2, "evt", "outbox · 요청 로그", "같은 트랜잭션", { m: 5 })
    .add("a10", 0, 2, "io", "커밋 · 응답", "")
    .add("er", 2, 3, "err", "롤백 → 오류 응답", "{ code, messageKey, message, details }", { w: 4.2, h: 0.62, m: 6 });
  f.edge("a1", "a2").edge("a2", "a3").edge("a3", "a4", { label: "없음", kind: "yes" }).edge("a3", "dup", { label: "있음", kind: "no" })
    .edge("a4", "a5").edge("a5", "a6").edge("a6", "a7").edge("a7", "a8").edge("a8", "a9").edge("a9", "a10")
    .edge("a7", "er", { kind: "no", dash: "dash", label: "실패", via: "v", pts: (A, B) => [[A.cx, A.y + A.h], [A.cx, B.y]] });
  path_(s, [[f.n.a6.x + f.n.a6.w, f.n.a6.cy], [f.n.a6.x + f.n.a6.w + 0.08, f.n.a6.cy], [f.n.a6.x + f.n.a6.w + 0.08, f.n.er.cy], [f.n.er.x + f.n.er.w, f.n.er.cy]], { color: C.accent4, dash: "dash", width: 1.25 });
  panel(s, [
    ["멱등성 키", "단말은 요청마다 UUID를 만들고, 응답이 없으면 같은 ID로 재전송합니다."],
    ["재요청 처리", "이미 처리된 ID면 업무 로직을 다시 실행하지 않고 저장된 응답을 그대로 돌려줍니다."],
    ["환산은 입구에서", "트랜잭션 전에 기준 단위로 바꿉니다. 이후 로직은 기준 단위만 다룹니다."],
    ["잠금 순서 고정", "작업지시 → 공정 LOT → 자재 LOT(id 순) → 잔량(id 순). 교착 상태를 막습니다."],
    ["outbox와 요청 로그", "업무 데이터와 같은 트랜잭션에 기록해 이벤트 누락을 막습니다."],
    ["오류는 전부 롤백", "중간 실패도 전체 취소합니다. 오류 메시지는 메시지 키로 다국어 처리합니다."],
  ], { title: "구현 주석" });
  s.addNotes("모든 쓰기 API(입고, 이동, 분할, 작업 시작, 투입, 실적, 취소 등)는 이 10단계 파이프라인을 공통으로 거칩니다. 기능별 처리흐름도에서는 이 공통 부분을 생략하고 '업무 검증'과 '업무 처리'에 해당하는 부분만 그립니다.\n구현 방법: ①~⑤와 ⑨~⑩은 공통 미들웨어나 애플리케이션 서비스의 템플릿 메서드로 한 번만 구현하고, 기능별 서비스는 ⑦ 검증과 ⑧ 처리만 구현합니다.\n테넌트 컨텍스트: 요청마다 요청 컨텍스트에 테넌트를 설정하고, 저장소 기반 클래스가 모든 쿼리에 tenant_id 조건을 붙입니다. 요청 컨텍스트는 요청이 끝나면 반드시 버립니다.");
}

// 6. Concurrency sequence
{
  const s = content("부록 A3 · 동시성 제어와 재전송 처리 (시퀀스)", "부록 개발 상세: 공통 처리 구조");
  seq(s, ["단말 A", "단말 B", "API 서비스", "DB"], [
    [0, 2, "투입 요청 req-1 (LOT R-01, 10 KG)", { m: 1 }],
    [2, 3, "잠금: 작업지시 → 공정 LOT → R-01 → 잔량"],
    [1, 2, "투입 요청 req-2 (같은 R-01, 10 KG)"],
    [2, 3, "같은 순서로 잠금 시도 → 대기", { dash: "dash", m: 2 }],
    [2, 3, "A 처리 · 요청 로그 저장 · 커밋"],
    [2, 0, "응답 유실 (네트워크 끊김)", { color: C.accent4, dash: "dash" }],
    [3, 2, "B 잠금 획득 → R-01 잔량 0", { m: 3 }],
    [2, 1, "LOT-E006 수량 초과 → 다른 LOT 스캔 안내", { color: C.accent4 }],
    [0, 2, "응답 없음 → 같은 req-1 재전송", { m: 4 }],
    [2, 3, "client_request_log 조회 → 이미 처리됨"],
    [2, 0, "저장된 응답 반환 (중복 투입 없음)", { color: C.accent6 }],
  ], { sysIdx: 2 });
  panel(s, [
    ["행 잠금", "재고를 차감하기 전에 대상 행을 SELECT … FOR UPDATE로 잠그고 잔량을 다시 확인합니다."],
    ["대기 후 재검증", "B는 A가 끝날 때까지 기다린 뒤 최신 잔량으로 검증하므로 음수 재고가 생기지 않습니다."],
    ["명확한 오류", "잔량 부족은 LOT-E006으로 응답하고, 단말은 다른 LOT 스캔을 안내합니다."],
    ["재전송 안전", "응답을 못 받은 A가 재전송해도 요청 로그로 걸러져 두 번 투입되지 않습니다."],
    ["잠금 대기 제한", "잠금 대기 제한(innodb_lock_wait_timeout, 예: 5초)을 넘기면 LOT-E014로 응답해 단말이 다시 시도하게 합니다."],
  ], { title: "구현 주석" });
  s.addNotes("현장에서 가장 자주 생기는 동시성 상황은 같은 자재 LOT을 두 작업자가 동시에 투입하는 경우와, 무선망 문제로 같은 요청이 두 번 들어오는 경우입니다. 두 경우를 이 시퀀스처럼 처리합니다.\n잠금 범위는 필요한 행만으로 제한하고, 트랜잭션 안에서 외부 호출(ERP, 프린터)을 하지 않습니다. 외부 호출은 모두 outbox를 통해 커밋 이후에 합니다.\n테스트: TS-LOT-10(동시 투입), TS-LOT-03(재전송)을 자동화된 동시성 테스트로 구현합니다.");
}

// 7. Outbox
{
  const s = content("부록 A4 · 이벤트 발행 흐름 (Outbox)", "부록 개발 상세: 공통 처리 구조");
  const f = new Flow(s, { cols: 4, rows: 3, nw: 1.75, nh: 0.85, dw: 1.75, dh: 0.95 });
  f.add("t", 0, 0, "db", "업무 트랜잭션", "도메인 변경 + outbox INSERT", { m: 1 })
    .add("c", 1, 0, "proc", "커밋", "이벤트 확정")
    .add("p", 2, 0, "proc", "발행기 (폴링)", "미발행 조회 SKIP LOCKED", { m: 2 })
    .add("b", 3, 0, "io", "이벤트 버스", "내부 버스 또는 브로커")
    .add("d", 2, 1, "dec", "전송 성공?", "", { m: 3 })
    .add("sub", 3, 1, "evt", "구독자", "ERP · 라벨 · 검사 의뢰 · 확장", { m: 4 })
    .add("r", 1, 1, "proc", "재시도 대기", "attempts + 1, 지수 백오프")
    .add("ok", 2, 2, "db", "published_at 기록", "")
    .add("x", 1, 2, "err", "한도 초과", "실패 목록 · 운영 알림", { m: 5 });
  f.edge("t", "c").edge("c", "p").edge("p", "b", { label: "전송" }).edge("p", "d").edge("b", "sub")
    .edge("d", "ok", { label: "예", kind: "yes" }).edge("d", "r", { label: "아니오", kind: "no" })
    .edge("r", "p", { dash: "dash", label: "다음 주기", pts: (A, B) => [[A.cx, A.y], [A.cx, B.y + B.h + 0.25], [B.cx - 0.5, B.y + B.h + 0.25], [B.cx - 0.5, B.y + B.h]] })
    .edge("r", "x", { kind: "no", label: "한도 초과" });
  panel(s, [
    ["같은 트랜잭션에 기록", "업무 처리가 롤백되면 이벤트도 함께 사라지고, 커밋되면 반드시 발행됩니다."],
    ["여러 발행기도 안전", "FOR UPDATE SKIP LOCKED로 조회해 발행기를 여러 개 띄워도 같은 이벤트를 나눠 처리합니다."],
    ["최소 한 번 전달", "전송 후 기록 전에 장애가 나면 중복 전송될 수 있으므로 구독자는 eventId로 중복을 거릅니다."],
    ["순서 보장 단위", "같은 LOT·작업지시(aggregate_id)의 이벤트는 발생 순서대로 전달합니다."],
    ["실패 관리", "재시도 한도를 넘긴 이벤트는 실패 목록에 남기고 운영자에게 알립니다. 생산 처리는 계속됩니다."],
  ], { title: "구현 주석" });
  s.addNotes("Outbox 패턴을 쓰는 이유는 'DB에는 실적이 저장됐는데 ERP 전송 이벤트는 사라지는' 상황과 'ERP가 멈춰서 현장 실적 등록이 막히는' 상황을 동시에 막기 위해서입니다.\n초기에는 별도 메시지 브로커 없이 애플리케이션 내부 버스와 폴링 발행기로 시작하고, 이벤트 양이 늘거나 외부 시스템 구독이 많아지면 Kafka·RabbitMQ 같은 브로커로 바꿉니다. 발행기 인터페이스만 맞추면 업무 코드는 바뀌지 않습니다.\n발행이 끝난 outbox 행은 보관 기간(예: 30일) 후 별도 보관 테이블로 옮기거나 삭제합니다.");
}

(async () => {
  await pres.writeFile({ fileName: OUT });
  await applyTheme(OUT, THEME);
  console.log("wrote", OUT);
})();
