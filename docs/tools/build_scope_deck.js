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
    { text: { text: "MES 핵심기능 · 개발범위 v0.1", options: { x: 0.5, y: 7.05, w: 6, h: 0.3, fontSize: 10, color: C.accent5, fontFace: F, margin: 0 } } },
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
pres.title = "MES 핵심기능 · 개발범위";
STY.evt = () => ({ fill: { color: C.background1 }, line: { color: C.accent2, width: 1.75, dashType: "dash" }, color: C.text1 });
function card(s, x, y, w, h, fill = C.background2) {
  s.addShape(SH.ROUNDED_RECTANGLE, { x, y, w, h, fill: { color: fill }, line: { color: fill }, rectRadius: 0.08, objectName: "card" });
}
function num(s, n, x, y, d = 0.5, col = C.text2, tc = C.background1, size = 15) {
  s.addText(String(n), { shape: SH.OVAL, x, y, w: d, h: d, fill: { color: col }, line: { color: col }, fontFace: F, fontSize: size, bold: true, color: tc, align: "center", valign: "middle", margin: 0, objectName: `num ${n}` });
}
// decision table: rows [item, options]
function dtable(s, title, rows, x, y, w, o = {}) {
  txt(s, title, x, y, w, 0.4, { size: 15, bold: true, color: C.text2, valign: "middle" });
  const data = [["", "고려 항목", "선택지"], ...rows.map(([a, b], i) => [String(i + 1), a, b])];
  const iw = 0.4, aw = o.aw || (w - iw) * 0.42;
  const head = data[0].map((t) => ({ text: t, options: { bold: true, color: C.background1, fill: { color: C.text2 }, fontSize: 12 } }));
  const body = data.slice(1).map((r, ri) => r.map((t, ci) => ({ text: t, options: { color: ci === 0 ? C.accent5 : C.text1, bold: ci === 1, fill: { color: ri % 2 ? C.background1 : C.background2 }, fontSize: o.size || 11.5, align: ci === 0 ? "center" : "left" } })));
  s.addTable([head, ...body], { x, y: y + 0.45, w, colW: [iw, aw, w - iw - aw], fontFace: F, rowH: o.rowH || 0.52, valign: "middle", border: { type: "solid", pt: 0.5, color: "CBD5E1" }, margin: 0.06, objectName: `decision ${title}` });
}

// 1. Title
pres.addSection({ title: "표지·개요" });
{
  const s = pres.addSlide({ masterName: "TITLE", sectionTitle: "표지·개요" });
  s.addText("MES 핵심기능 · 개발범위", { placeholder: "title" });
  s.addText("MES 기능 체계, 단계별 개발 범위, 현장 운영 방식,\n그리고 프로젝트를 진행하며 정해야 할 고려 사항", { placeholder: "sub" });
  s.addText("v0.1 · 2026-12-03 · 검토용", { placeholder: "meta" });
  s.addNotes("이 자료는 MES 패키지 개발을 시작하기 전에 기능 범위와 개발 단계를 합의하고, 프로젝트를 진행하면서 정해야 할 고려 사항을 한눈에 보기 위한 자료입니다.\n고려 사항은 항목과 선택지만 정리했으며, 세부 결정은 프로젝트 진행 중에 합니다. 상세 내용은 저장소의 '00_MES_핵심기능_개발범위_정의서.md'에 있습니다.");
}

// 2. Overview
{
  const s = content("이 자료의 구성", "표지·개요");
  box(s, [{ text: "개발 원칙  ", options: { bold: true, color: C.accent2 } }, { text: "여러 고객사에 맞춰 적용하는 패키지로 만들고, 필수 기능(Core)을 먼저 완성한 뒤 추가 기능을 모듈로 붙입니다." }],
    0.5, TOP, 12.33, 0.7, "key", { size: 14, align: "left", margin: 12 });
  const P = [
    ["01", "MES 기능 체계", "국제 표준 속 MES의 위치\n6대 핵심 기능과 10개 기능 영역"],
    ["02", "단계별 개발 범위", "1차 필수 · 2차 표준 · 3차 선택\n영역별 기능 구분과 로드맵"],
    ["03", "현장 운영 방식", "바코드 · 터치패널 등 입력 수단\n업무별 입력 방식, 라벨, 현장 환경"],
    ["04", "고려 사항", "분야별로 정해야 할 항목과 선택지\n검토 순서"],
  ];
  P.forEach(([n, t, d], i) => {
    const x = 0.5 + i * 3.1, y = TOP + 1.05;
    card(s, x, y, 2.95, 3.0);
    txt(s, n, x + 0.25, y + 0.2, 1.2, 0.7, { size: 32, bold: true, color: C.accent2 });
    txt(s, t, x + 0.25, y + 1.0, 2.5, 0.45, { size: 17, bold: true, color: C.text2 });
    txt(s, d, x + 0.25, y + 1.55, 2.55, 1.2, { size: 12.5 });
  });
  box(s, [{ text: "고려 사항은 항목과 선택지만 정리했습니다. ", options: { bold: true } }, { text: "세부 결정은 프로젝트를 진행하며 정하고, 상세 문서(00_MES_핵심기능_개발범위_정의서.md)에 기록합니다." }],
    0.5, TOP + 4.4, 12.33, 0.65, "soft", { size: 13, align: "left", margin: 12 });
  s.addNotes("자료는 네 부분입니다. 01과 02는 MES가 무엇을 하고 어떤 순서로 만들지, 03은 현장에서 어떻게 쓸지, 04는 프로젝트를 진행하며 정해야 할 사항입니다.");
}

// ======================================================================
section("01", "MES 기능 체계", "국제 표준(ISA-95, MESA)과 실무 기준으로 본\nMES의 위치와 핵심 기능");
const T1 = "01 MES 기능 체계";

// 4. ISA-95 layers
{
  const s = content("MES의 위치: ERP와 설비 사이의 '현장 운영 시스템'", T1);
  const L = [
    ["4계층", "ERP · 경영 시스템", "생산 계획, 구매, 영업, 회계 (월·주·일 단위)", "task"],
    ["3계층", "MES · 제조 운영 관리", "작업지시, 실적, 품질, 추적, 재고, 설비 운영 (시간·분 단위)", "key"],
    ["2계층", "감시 · 제어", "설비 화면(HMI), 감시 시스템 (초 단위)", "task"],
    ["1계층", "설비 제어 · 센서", "PLC, 센서, 계측기 (밀리초 단위)", "task"],
  ];
  L.forEach(([a, b, c, st], i) => {
    const y = TOP + 0.1 + i * 1.05, w = 7.3 - i * 0.0;
    box(s, a, 0.5, y, 1.1, 0.85, st === "key" ? "warn" : "soft", { size: 13, bold: true });
    box(s, [{ text: b, options: { bold: true, fontSize: 15, breakLine: true } }, { text: c, options: { fontSize: 11.5 } }], 1.7, y, w - 1.2, 0.85, st, { align: "left", margin: 12 });
  });
  line(s, 4.6, TOP + 0.95, 4.6, TOP + 1.15, { color: C.text2 });
  line(s, 4.9, TOP + 1.15, 4.9, TOP + 0.95, { color: C.text2 });
  line(s, 4.6, TOP + 2.0, 4.6, TOP + 2.2, { color: C.text2 });
  line(s, 4.9, TOP + 2.2, 4.9, TOP + 2.0, { color: C.text2 });
  txt(s, "계획이 내려오고 실적이 올라갑니다", 5.1, TOP + 0.93, 2.6, 0.25, { size: 10, color: C.accent5 });
  box(s, [{ text: "ISA-95 (IEC 62264)  ", options: { bold: true } }, { text: "기업 시스템과 현장 제어 사이의 계층과 기능을 정한 국제 표준입니다. MES는 3계층에서 생산 · 품질 · 재고 · 설비보전 네 가지 운영을 담당합니다." }],
    0.5, TOP + 4.4, 7.3, 1.1, "soft", { size: 12, align: "left", margin: 10 });
  card(s, 8.2, TOP, 4.63, 5.5);
  txt(s, "MESA-11: 업계가 정리한 MES 11개 기능", 8.4, TOP + 0.15, 4.3, 0.35, { size: 13, bold: true, color: C.text2 });
  ["자원 할당 및 상태 관리", "상세 일정 수립", "작업 배정 (Dispatching)", "문서 관리", "데이터 수집", "인력 관리", "품질 관리", "공정 관리", "설비 보전 관리", "제품 추적 및 계보", "성과 분석"].forEach((t, i) => {
    num(s, i + 1, 8.45, TOP + 0.62 + i * 0.44, 0.32, C.accent1, C.background1, 10.5);
    txt(s, t, 8.9, TOP + 0.6 + i * 0.44, 3.8, 0.36, { size: 12, valign: "middle" });
  });
  s.addNotes("MES는 ERP(경영 계획)와 설비 제어(PLC) 사이에서, ERP의 계획을 현장 작업으로 바꾸고 현장 결과를 ERP로 올려 보내는 시스템입니다.\nISA-95는 이 계층 구조를 정의한 국제 표준이고, MESA-11은 MES가 하는 일을 11개 기능으로 정리한 업계 모델입니다. 다음 장의 6대 핵심 기능은 이 11개 기능을 실무 기준으로 묶은 것입니다.");
}

// 5. Six core functions
{
  const s = content("MES 6대 핵심 기능", T1);
  const F6 = [
    ["생산 계획 · 작업 지시", "ERP 생산 계획을 바탕으로 설비·작업자별 작업 순서를 배정하고 작업지시서를 전달합니다.", "MESA: 상세 일정, 작업 배정"],
    ["실시간 생산 실적", "바코드·RFID 스캔이나 설비 연동으로 공정별 생산량, 양품·불량, 작업 시간을 집계합니다.", "MESA: 데이터 수집, 인력 관리"],
    ["품질 관리", "수입·공정·출하 검사를 기록하고, SPC로 이상 징후를 찾아 알람이나 설비 정지로 대응합니다.", "MESA: 품질 관리, 공정 관리"],
    ["추적성 관리", "완제품에 쓰인 자재 LOT과 설비·작업자·공정 조건을 연결해 원인과 영향 범위를 빠르게 찾습니다.", "MESA: 제품 추적 및 계보"],
    ["자재 · 재공 관리", "투입 자재와 공정 사이에 머무는 반제품의 위치와 수량을 파악해 결품과 과잉 재고를 막습니다.", "MESA: 자원 할당 및 상태"],
    ["설비 관리 · 효율 분석", "가동·비가동, 고장 이력, 예방보전 일정을 관리하고 설비종합효율(OEE)을 분석합니다.", "MESA: 설비 보전, 성과 분석"],
  ];
  F6.forEach(([t, d, m], i) => {
    const x = 0.5 + (i % 3) * 4.18, y = TOP + Math.floor(i / 3) * 2.75;
    card(s, x, y, 3.97, 2.55);
    num(s, i + 1, x + 0.2, y + 0.2);
    txt(s, t, x + 0.85, y + 0.2, 3.0, 0.5, { size: 16, bold: true, color: C.text2, valign: "middle" });
    txt(s, d, x + 0.25, y + 0.9, 3.5, 1.1, { size: 12.5 });
    txt(s, m, x + 0.25, y + 2.05, 3.5, 0.3, { size: 10.5, color: C.accent1, bold: true });
  });
  s.addNotes("국제 표준과 실제 사업장 기준에서 MES가 수행하는 여섯 가지 핵심 기능입니다. 각 카드 아래에 대응하는 MESA-11 기능을 적었습니다.");
}

// 6. Ten areas
{
  const s = content("패키지 기능 영역: 6대 기능 + 구축에 필요한 4개 영역", T1);
  box(s, "ERP  ·  생산 계획 · 품목 · 거래처", 0.5, TOP, 12.33, 0.45, "soft", { size: 12, bold: true });
  const A = [["A", "기준정보", "task", 0.5], ["B", "계획 · 작업지시", "warn", 2.95], ["C", "생산 실적", "warn", 5.4], ["F", "자재 · 재공", "warn", 7.85], ["", "출하", "task", 10.3]];
  const y = TOP + 1.0;
  A.forEach(([k, t, st, x], i) => {
    box(s, k ? `${k}  ${t}` : t, x, y, 2.1, 0.75, st, { size: 14, bold: true });
    if (i < 4) line(s, x + 2.1, y + 0.375, x + 2.45, y + 0.375, { color: C.text2, width: 1.75 });
  });
  box(s, "D  품질", 5.4, y + 1.25, 2.1, 0.7, "warn", { size: 14, bold: true });
  box(s, "G  설비 · OEE", 2.95, y + 1.25, 2.1, 0.7, "warn", { size: 14, bold: true });
  line(s, 6.45, y + 0.75, 6.45, y + 1.25, { color: C.text2 });
  line(s, 4.0, y + 0.75, 4.0, y + 1.25, { color: C.text2 });
  box(s, "E  추적성  (모든 단계의 LOT 연결)", 0.5, y + 2.25, 12.33, 0.55, "warn", { size: 14, bold: true });
  box(s, "H  모니터링 · 리포트", 0.5, y + 3.0, 4.0, 0.55, "task", { size: 13, bold: true });
  box(s, "I  연동 (ERP · 설비 · 프린터 · 계측기)", 4.67, y + 3.0, 4.0, 0.55, "task", { size: 13, bold: true });
  box(s, "J  플랫폼 공통 (고객사 · 권한 · 다국어)", 8.83, y + 3.0, 4.0, 0.55, "task", { size: 13, bold: true });
  line(s, 1.55, TOP + 0.45, 1.55, y, { color: C.accent5 }); line(s, 4.0, TOP + 0.45, 4.0, y, { color: C.accent5 });
  line(s, 8.9, y, 8.9, TOP + 0.45, { color: C.accent5 });
  label(s, "실적 · 재고 보고", 8.95, TOP + 0.5, 1.6, { align: "left" });
  box(s, "", 0.5, y + 3.8, 0.4, 0.35, "warn", {});
  txt(s, "6대 핵심 기능 영역", 1.0, y + 3.8, 2.5, 0.35, { size: 11.5, valign: "middle" });
  box(s, "", 3.6, y + 3.8, 0.4, 0.35, "task", {});
  txt(s, "구축에 필요한 추가 영역", 4.1, y + 3.8, 3.0, 0.35, { size: 11.5, valign: "middle" });
  s.addNotes("6대 핵심 기능(노란색)에 실제 구축에 꼭 필요한 기준정보, 모니터링·리포트, 연동, 플랫폼 공통(흰색)을 더해 10개 영역으로 개발 범위를 관리합니다.\n추적성은 별도 단계가 아니라 입고부터 출하까지 모든 단계의 LOT을 연결하는 기능이라 아래에 가로로 표시했습니다.");
}

// ======================================================================
section("02", "단계별 개발 범위", "필수 기능을 먼저 완성하고\n추가 기능은 모듈로 붙이는 3단계 구성");
const T2 = "02 단계별 개발 범위";

// 8. Stage definition
{
  const s = content("개발 단계 구분: 1차 필수 · 2차 표준 · 3차 선택", T2);
  const D = [
    ["1차", "Core 필수", "어느 고객사에나 반드시 필요한 뼈대", "이것만으로 '입고 → 생산 → 검사 → 출하 → 추적'이 돌아가야 합니다", "모든 고객사", C.text2],
    ["2차", "Standard 표준", "대부분의 고객사가 원하는 기능", "없어도 운영은 되지만 효율·품질 관리를 높입니다", "고객사가 모듈 선택", C.accent1],
    ["3차", "Advanced 선택", "특정 설비 · 업종 · 고객 요구", "설비 통신, 고급 분석 등 별도 준비가 필요합니다", "고객사 · 업종별", C.accent5],
  ];
  D.forEach(([a, b, c, d, e, col], i) => {
    const x = 0.5 + i * 4.18, y = TOP;
    s.addText([{ text: a, options: { fontSize: 26, bold: true, breakLine: true } }, { text: b, options: { fontSize: 15 } }], { shape: SH.ROUNDED_RECTANGLE, x, y, w: 3.97, h: 1.25, rectRadius: 0.08, fill: { color: col }, line: { color: col }, fontFace: F, color: C.background1, align: "center", valign: "middle", margin: 0, objectName: `stage ${a}` });
    card(s, x, y + 1.4, 3.97, 2.6);
    txt(s, c, x + 0.25, y + 1.6, 3.5, 0.7, { size: 15, bold: true, color: C.text2 });
    txt(s, d, x + 0.25, y + 2.35, 3.5, 0.9, { size: 12.5 });
    txt(s, "적용: " + e, x + 0.25, y + 3.4, 3.5, 0.35, { size: 12, bold: true, color: col });
    if (i < 2) line(s, x + 3.97, y + 0.62, x + 4.18, y + 0.62, { color: C.text2, width: 2 });
  });
  box(s, [{ text: "판단 기준  ", options: { bold: true, color: C.accent2 } }, { text: "없으면 현장 운영이 안 되는가? → 1차   ·   대부분 쓰지만 없어도 되는가? → 2차   ·   특정 설비·업종·고객에게만 필요한가? → 3차" }],
    0.5, TOP + 4.3, 12.33, 0.7, "key", { size: 13, align: "left", margin: 12 });
  s.addNotes("모든 기능을 세 단계로 나눕니다. 1차 필수 기능만으로도 현장 운영이 완결되어야 하고, 2차와 3차는 고객사가 필요에 따라 켜는 모듈입니다.");
}

// 9-10. Area matrix
function areaMatrix(s, rows) {
  const data = [["영역", "1차 필수 (Core)", "2차 표준 (Standard)", "3차 선택 (Advanced)"], ...rows];
  const head = data[0].map((t, i) => ({ text: t, options: { bold: true, color: i === 0 ? C.background1 : i === 1 ? C.background1 : C.background1, fill: { color: i === 2 ? C.accent1 : i === 3 ? C.accent5 : C.text2 }, fontSize: 12.5 } }));
  const body = data.slice(1).map((r, ri) => r.map((t, ci) => ({ text: t, options: { color: C.text1, bold: ci === 0, fill: { color: ri % 2 ? C.background1 : C.background2 }, fontSize: ci === 0 ? 12.5 : 11 } })));
  s.addTable([head, ...body], { x: 0.5, y: TOP, w: 12.33, colW: [1.9, 4.2, 3.43, 2.8], fontFace: F, rowH: [0.5, 0.98, 0.98, 0.98, 0.98, 0.98], valign: "middle", border: { type: "solid", pt: 0.5, color: "CBD5E1" }, margin: 0.08, objectName: "area matrix" });
}
{
  const s = content("영역별 개발 범위 (1/2)", T2);
  areaMatrix(s, [
    ["A 기준정보", "회사·공장 계층, 품목·단위, BOM, 공정·라우팅, 창고, 설비, 작업자·근무조, 불량 코드, 검사기준, 거래처, 엑셀 일괄 등록", "근무 캘린더, 비가동 사유 코드, 대체 자재, 작업표준서·도면 연결", "금형·치공구"],
    ["B 계획 · 작업지시", "작업지시 생성(직접·엑셀·ERP), 라인·설비 배정, 작업지시서·런카드 출력, 자재 소요량·불출 요청, 상태 관리", "작업 순서 조정, 생산계획 등록, 자재 결품 사전 경고", "자동 스케줄링 (APS)"],
    ["C 생산 실적", "작업 시작·종료, 스캔 자재 투입, 양품·불량 입력, 자동 차감(백플러시), 실적 취소, 현장 단위 입력", "작업 일시정지·사유, 작업일보", "설비 카운터 자동 수집, 공정 조건 수집"],
    ["D 품질", "수입·공정·출하 검사와 판정, 불합격 처리·보류, 불량 집계", "검사성적서, 초·중·종물 검사, SPC, 이상 알람", "설비 인터록, 측정기 자동 연동, 클레임 관리"],
    ["E 추적성", "LOT 번호·라벨, 투입 연결 자동 기록, 역추적·순추적, 설비·작업자 연결, 일괄 보류", "박스·팔레트 번호, 리콜 보고서", "공정 조건 연결, 시리얼(개체) 추적"],
  ]);
  s.addNotes("기능 영역 A~E의 단계별 범위입니다. 1차 칸의 기능만으로 현장 운영이 가능해야 합니다.");
}
{
  const s = content("영역별 개발 범위 (2/2)", T2);
  areaMatrix(s, [
    ["F 자재 · 재공", "입고·이동·불출·조정, 재고·재공 조회, 선입선출·유효기간, 출하(지시·피킹·확정)", "재고 실사, 안전재고 경고, 외주 가공, 재공 대기 장소 관리", "창고 고급 기능 (적치 추천 등)"],
    ["G 설비 · OEE", "설비 목록과 현재 작업 표시", "가동·비가동 기록, 고장·수리 이력, 예방보전, OEE 분석", "설비 상태 자동 수집, 금형 수명, 예지보전"],
    ["H 모니터링 · 리포트", "기본 조회 화면, 엑셀 다운로드", "생산 현황 대시보드, 라인 전광판, KPI 리포트", "사용자 정의 리포트, AI 분석"],
    ["I 연동", "엑셀 업로드·다운로드, 외부 연결 창구, 라벨 프린터, 바코드 스캐너", "ERP 연동, 저울·계측기, 메일·메신저 알림", "설비(PLC) 연동"],
    ["J 플랫폼 공통", "고객사·공장 구분, 사용자·권한, 다국어, 변경 이력, 고객사별 설정, 기능 확장 구조", "알림 센터", "통합 로그인 (SSO)"],
  ]);
  s.addNotes("기능 영역 F~J의 단계별 범위입니다. 설비·OEE는 1차에서 설비 목록과 현재 작업만 보여주고, 비가동·OEE 분석은 2차에서 붙입니다. 1차 실적에 설비와 작업 시각이 기록되므로 2차에서 과거 데이터도 활용할 수 있습니다.");
}

// 11. Core at a glance
{
  const s = content("1차(Core) 범위 한눈에 보기", T2);
  const R = [
    ["기준정보", "품목 · 단위 · BOM · 라우팅 · 창고 · 설비 · 작업자 · 불량코드 · 검사기준 · 거래처 · 엑셀 등록"],
    ["작업지시", "생성(직접·엑셀·ERP) · 배정 · 출력 · 소요량 · 상태 관리"],
    ["생산 실적", "작업 시작·종료 · 스캔 투입 · 양품/불량 · 자동 차감 · 취소 · 현장 단위"],
    ["품질", "수입·공정·출하 검사 · 판정 · 불합격 처리 · 불량 집계"],
    ["추적성", "LOT 번호·라벨 · 투입 연결 기록 · 역추적·순추적 · 일괄 보류"],
    ["자재 · 재공", "입고 · 이동 · 불출 · 조정 · 재고/재공 조회 · 선입선출 · 출하"],
    ["설비", "설비 목록 · 현재 작업 (OEE는 2차)"],
    ["리포트 · 연동", "기본 조회 · 엑셀 · 라벨 프린터 · 바코드 스캐너 · 외부 연결 창구"],
    ["플랫폼", "고객사·공장 구분 · 권한 · 다국어 · 변경 이력 · 고객사별 설정 · 확장 구조"],
  ];
  R.forEach(([a, b], i) => {
    const y = TOP + i * 0.6;
    box(s, a, 0.5, y, 2.2, 0.5, "key", { size: 13, bold: true });
    box(s, b, 2.8, y, 10.03, 0.5, "soft", { size: 12.5, align: "left", margin: 12 });
  });
  s.addNotes("1차 출시에 들어가는 범위를 한 장으로 정리했습니다. 이 범위로 파일럿 공장에서 입고부터 출하, 추적까지 종이 없이 운영하는 것이 1차 목표입니다.");
}

// 12. Roadmap
{
  const s = content("개발 로드맵", T2);
  const R = [
    ["1차 Core", "뼈대 + 현장 스캔 운영", ["기준정보 · 작업지시 · 실적", "기본 품질검사 · LOT 추적", "재고 · 출하 · 기본 조회"], "파일럿 공장에서 입고 → 생산 → 검사 → 출하 → 추적을 종이 없이 운영", C.text2],
    ["2차 Standard", "효율 · 품질 분석 · ERP", ["비가동 · OEE · 예방보전", "SPC · 이상 알람", "대시보드 · 전광판 · ERP 연동", "재고 실사 · 박스 번호 · 외주"], "파일럿 고객 요구 기능 적용, 두 번째 고객사 구축", C.accent1],
    ["3차 Advanced", "설비 자동화 · 고급 분석", ["설비(PLC) 자동 수집 · 인터록", "자동 스케줄링 (APS)", "시리얼 추적 · 예지보전 · AI", "업종 확장 (연속 공정 등)"], "고객 · 업종별 프로젝트로 적용", C.accent5],
  ];
  R.forEach(([t, sub, items, done, col], i) => {
    const x = 0.5 + i * 4.18;
    s.addText([{ text: t, options: { fontSize: 18, bold: true, breakLine: true } }, { text: sub, options: { fontSize: 12 } }], { shape: i < 2 ? SH.CHEVRON : SH.PENTAGON, x, y: TOP, w: 4.1, h: 1.0, fill: { color: col }, line: { color: col }, fontFace: F, color: C.background1, align: "center", valign: "middle", margin: 0, objectName: `road ${t}` });
    card(s, x, TOP + 1.2, 3.97, 2.75);
    items.forEach((it, k) => { s.addShape(SH.OVAL, { x: x + 0.25, y: TOP + 1.47 + k * 0.58, w: 0.14, h: 0.14, fill: { color: col }, line: { color: col }, objectName: "dot" }); txt(s, it, x + 0.5, TOP + 1.35 + k * 0.58, 3.35, 0.4, { size: 12.5, valign: "middle" }); });
    box(s, [{ text: "완료 기준\n", options: { bold: true, fontSize: 11 } }, { text: done, options: { fontSize: 11.5 } }], x, TOP + 4.1, 3.97, 1.1, "task", { align: "left", margin: 10 });
  });
  s.addNotes("1차는 모든 고객사에 들어가는 뼈대, 2차는 대부분의 고객사가 선택하는 표준 모듈, 3차는 고객·업종별 프로젝트입니다. 2차 기능의 순서는 파일럿 고객의 요구에 따라 정합니다.");
}

// ======================================================================
section("03", "현장 운영 방식", "바코드, 터치패널 등 현장에서 어떻게 입력하고\n어떤 환경을 준비할지 검토할 내용");
const T3 = "03 현장 운영 방식";

// 14. Input means
{
  const s = content("현장 입력 수단의 종류", T3);
  const M = [
    ["핸디 터미널", "창고 입고 · 불출 · 출하 · 실사", "들고 다니며 스캔 · 화면이 작음, 무선망 필요"],
    ["터치 패널 + 스캐너", "생산 라인 작업 시작 · 투입 · 실적", "큰 화면, 고정 설치 · 설치 공간, 먼지·물 보호"],
    ["태블릿 + 블루투스 스캐너", "검사, 관리자 순회, 소규모 공장", "저렴하고 휴대 쉬움 · 내구성, 충전 관리"],
    ["공용 키오스크", "여러 작업자가 함께 쓰는 공정", "한 대로 여러 명 사용 · 로그인 관리"],
    ["사무실 PC", "기준정보, 계획, 조회, 리포트", "추가 비용 적음 · 현장 입력에는 부적합"],
    ["RFID", "팔레트 · 대차 · 금형 · 사원증", "여러 개를 한 번에 비접촉 인식 · 태그 비용, 금속 간섭"],
    ["설비 자동 수집 (PLC)", "생산 수량, 가동 상태", "입력 없이 정확 · 설비마다 연결 방식이 다름"],
    ["저울 · 계측기 연동", "무게 실측, 검사 측정값", "입력 실수 제거 · 기기별 연결 확인"],
    ["라인 전광판", "목표 대비 실적 표시", "현장에서 바로 확인 · 표시 내용 설계 필요"],
  ];
  M.forEach(([t, a, b], i) => {
    const x = 0.5 + (i % 3) * 4.18, y = TOP + Math.floor(i / 3) * 1.85;
    card(s, x, y, 3.97, 1.7);
    txt(s, t, x + 0.2, y + 0.12, 3.6, 0.4, { size: 15, bold: true, color: C.text2 });
    txt(s, "적합: " + a, x + 0.2, y + 0.6, 3.6, 0.45, { size: 11.5, bold: true, color: C.accent1 });
    txt(s, b, x + 0.2, y + 1.05, 3.6, 0.55, { size: 11.5 });
  });
  s.addNotes("현장에서 데이터를 입력하는 수단은 크게 아홉 가지입니다. 공장 규모, 업무 위치, 설비 상태에 따라 섞어서 씁니다. 다음 장에서 업무별로 검토할 입력 방식을 정리했습니다.");
}

// 15. By task
{
  const s = content("업무별로 검토할 입력 방식", T3);
  table(s, [
    ["업무", "장소", "검토할 입력 방식", "스캔·입력 대상"],
    ["원자재 입고", "자재 창고", "핸디 터미널 / 태블릿 + 라벨 프린터", "입고 예정서, 공급사 라벨 → 우리 LOT 라벨 출력"],
    ["수입검사", "검사실", "태블릿 / PC / 측정기 연동", "자재 LOT, 측정값"],
    ["자재 불출", "창고 → 현장", "핸디 터미널", "자재 LOT, 로케이션"],
    ["작업 시작", "생산 라인", "터치 패널 + 스캐너 / 태블릿 / 키오스크", "런카드(작업지시), 사원증, 설비"],
    ["자재 투입", "생산 라인", "라인 스캐너 / 자동 차감", "자재 LOT"],
    ["실적 입력", "생산 라인", "터치 패널 숫자 입력 / 설비 카운터 자동", "양품 · 불량 수량, 불량 유형"],
    ["공정검사", "라인 · 검사대", "태블릿 / 측정기 연동", "공정 LOT, 측정값"],
    ["포장", "포장 라인", "터치 패널 + 라벨 프린터", "제품 LOT → 제품 · 박스 라벨"],
    ["출하", "제품 창고", "핸디 터미널", "출하 지시, 제품 LOT · 박스"],
    ["재고 실사", "창고", "핸디 터미널", "로케이션, LOT"],
    ["설비 비가동", "생산 라인", "사유 버튼 입력 / 설비 자동", "설비, 정지 사유"],
  ], 0.5, TOP, [1.7, 1.7, 4.3, 4.63], { size: 11.5, hsize: 12.5, rowH: 0.44, boldFirst: true, name: "input by task" });
  s.addNotes("업무마다 장소와 입력 대상이 다르므로 입력 방식을 따로 정합니다. 표의 '검토할 입력 방식'은 선택지이며, 실제 선택은 파일럿 공장의 환경을 보고 정합니다.");
}

// 16. Labels & barcodes
{
  const s = content("라벨과 바코드", T3);
  txt(s, "필요한 라벨 종류", 0.5, TOP, 6, 0.35, { size: 15, bold: true, color: C.text2 });
  const L = [["자재 LOT 라벨", "입고 시"], ["런카드 (작업표)", "작업 시작 시"], ["제품 LOT 라벨", "생산 완료 · 포장 시"], ["박스 · 팔레트 라벨", "포장 시"], ["로케이션 라벨", "창고 구축 시"], ["설비 라벨", "설비 등록 시"], ["사원증 바코드", "작업자 등록 시"], ["고객 지정 라벨", "출하 시 (고객 양식)"]];
  L.forEach(([a, b], i) => {
    const x = 0.5 + (i % 2) * 3.0, y = TOP + 0.45 + Math.floor(i / 2) * 0.95;
    card(s, x, y, 2.85, 0.82);
    txt(s, a, x + 0.18, y + 0.08, 2.6, 0.38, { size: 13, bold: true, color: C.text2 });
    txt(s, b, x + 0.18, y + 0.45, 2.6, 0.3, { size: 11, color: C.accent5 });
  });
  txt(s, "바코드 종류", 6.83, TOP, 6, 0.35, { size: 15, bold: true, color: C.text2 });
  const B = [["1차원 바코드 (Code128)", "단순하고 오래된 스캐너도 읽음 · 라벨 공간을 많이 씀"], ["QR 코드", "정보를 많이 담고 휴대폰으로도 읽힘"], ["DataMatrix", "아주 작게 인쇄 가능 · 부품에 직접 새길 수 있음"]];
  B.forEach(([a, b], i) => {
    const y = TOP + 0.45 + i * 1.05;
    card(s, 6.83, y, 6.0, 0.9);
    txt(s, a, 7.0, y + 0.1, 5.7, 0.35, { size: 13.5, bold: true, color: C.text2 });
    txt(s, b, 7.0, y + 0.47, 5.7, 0.35, { size: 11.5 });
  });
  box(s, [{ text: "함께 검토할 것  ", options: { bold: true, color: C.accent2, breakLine: true } }, { text: "바코드에 LOT 번호만 담을지, 여러 정보를 담을지 · 라벨 프린터 종류와 라벨 크기 · 고객이 요구하는 라벨 표준" }],
    6.83, TOP + 3.65, 6.0, 1.15, "key", { size: 12, align: "left", margin: 12 });
  s.addNotes("현장에서 쓰는 라벨은 여덟 종류 정도입니다. 바코드 종류는 스캐너 종류와 라벨 크기, 고객 요구에 따라 정합니다.");
}

// 17. Screen & environment
{
  const s = content("현장 화면과 환경에서 고려할 점", T3);
  txt(s, "현장 화면", 0.5, TOP, 6, 0.35, { size: 15, bold: true, color: C.text2 });
  const P = ["스캔 중심으로 키보드 입력을 최소화", "장갑을 낀 손으로도 누를 수 있는 큰 버튼", "한 화면에 한 작업, 순서대로 안내", "정상·오류를 색과 소리로 즉시 알림", "외국인 작업자를 위한 언어 전환", "오류는 무엇을 해야 하는지 알려주는 문장으로", "스캔 후 기다리지 않는 빠른 응답"];
  P.forEach((t, i) => { num(s, i + 1, 0.5, TOP + 0.5 + i * 0.68, 0.42, C.text2, C.background1, 13); txt(s, t, 1.1, TOP + 0.5 + i * 0.68, 5.0, 0.42, { size: 13, valign: "middle" }); });
  txt(s, "현장 환경", 6.83, TOP, 6, 0.35, { size: 15, bold: true, color: C.text2 });
  const E = [["무선망", "창고·라인 전체에 신호가 닿는지, 금속 구조물로 끊기지 않는지"], ["유선 연결", "라인 단말을 유선으로 연결할 수 있는지"], ["장애 대비", "네트워크·서버가 멈추면 현장을 어떻게 운영할지"], ["단말 관리", "단말이 많을 때 프로그램 배포·분실 대응 방법"], ["작업자 식별", "사원증 바코드, RFID 카드, 비밀번호 중 무엇으로 할지"]];
  E.forEach(([a, b], i) => {
    const y = TOP + 0.5 + i * 0.96;
    card(s, 6.83, y, 6.0, 0.84);
    txt(s, a, 7.0, y, 1.6, 0.84, { size: 13, bold: true, color: C.text2, valign: "middle" });
    txt(s, b, 8.6, y, 4.1, 0.84, { size: 12, valign: "middle" });
  });
  s.addNotes("현장 화면은 사무실 화면과 설계 원칙이 다릅니다. 또 무선망과 장애 대비 같은 환경 준비가 시스템만큼 중요합니다. 파일럿 공장 현장 조사 때 이 항목들을 확인합니다.");
}

// ======================================================================
section("04", "고려 사항", "프로젝트를 진행하며 정해야 할 항목과 선택지\n세부 결정은 진행 중에 정합니다");
const T4 = "04 고려 사항";
function dslide(title, left, right) {
  const s = content(title, T4);
  dtable(s, left[0], left[1], 0.5, TOP, 6.05, { rowH: left[2] || 0.52 });
  dtable(s, right[0], right[1], 6.78, TOP, 6.05, { rowH: right[2] || 0.52 });
  s.addNotes(`${left[0]}과 ${right[0]} 분야에서 정해야 할 항목과 선택지입니다. 세부 결정은 프로젝트를 진행하며 정하고 상세 문서의 결정 체크리스트에 기록합니다.`);
  return s;
}
dslide("고려 사항 ① 사업 · 범위 / 기준정보",
  ["사업 · 범위", [
    ["1차 목표 업종", "자동차부품 / 사출 / 원단 / 정유 / 식품 / 기타"],
    ["첫 적용(파일럿) 고객사", "후보 고객사 중 선정"],
    ["1차 출시 범위", "Core 범위 그대로 / 기능 추가 / 기능 축소"],
    ["2차 기능 우선순위", "OEE · SPC · 대시보드 · ERP 연동 · 재고 실사 등"],
    ["판매 방식", "구독(클라우드) / 설치형 / 둘 다"],
    ["고객사별 맞춤 방식", "설정 · 추가 모듈로만 / 고객사별 수정 허용"],
  ], 0.62],
  ["기준정보", [
    ["공정 범위", "단일 공정 / 여러 공정(라우팅)"],
    ["품목 정보 관리 범위", "회사 공통 / 공장별"],
    ["품목 코드", "고객사 기존 코드 / 새 코드 체계"],
    ["기준정보 원본", "ERP / MES"],
    ["공정 중간 재고", "반제품으로 관리 / 공정 진행 상태만"],
    ["지원 언어", "한국어 / 영어 / 베트남어 / 중국어 / 기타"],
  ], 0.62]);
dslide("고려 사항 ② 생산 계획 · 작업지시 / 생산 실적",
  ["생산 계획 · 작업지시", [
    ["작업지시 생성 방식", "직접 입력 / 엑셀 / ERP에서 받기"],
    ["배정 단위", "라인 / 설비 / 작업자"],
    ["작업지시서 종이 출력", "출력 / 화면만"],
    ["재고 부족 시 작업지시 확정", "경고만 / 확정 막기"],
    ["자동 스케줄링", "도입 / 도입 안 함 (도입 시기)"],
  ], 0.62],
  ["생산 실적", [
    ["자재 투입 방식", "바코드 스캔 / 자동 차감 / 품목별 선택"],
    ["생산 LOT 번호 발행 시점", "작업지시 확정 / 작업 시작 / 첫 실적"],
    ["불량품 처리", "수량 기록만 / 불량품 분리 · 보류"],
    ["초과 생산", "불허 / 허용 범위 지정"],
    ["공정 순서", "순서 강제 / 자유"],
    ["여러 작업자 동시 작업", "대표 1명 기록 / 전원 기록"],
    ["실적 취소 권한", "작업자 / 반장 / 관리자"],
  ], 0.6]);
dslide("고려 사항 ③ 품질 / 추적성",
  ["품질", [
    ["검사 결과 입력", "합격 · 불합격만 / 측정값 입력"],
    ["검사 판정", "자동 판정 / 검사자 확정"],
    ["특채(조건부 합격) 승인", "품질팀장 / 지정 승인자"],
    ["재작업 처리", "원래 작업지시에 추가 / 재작업 지시 별도"],
    ["SPC 관리도", "도입 시기 · 관리도 종류"],
    ["설비 인터록", "도입 / 도입 안 함"],
  ], 0.62],
  ["추적성", [
    ["LOT 번호 형식", "기본 형식(R·S·P + 날짜 + 순번) / 고객사 형식"],
    ["LOT 관리 안 하는 품목", "기본 LOT으로 묶어 관리 / LOT 없이 관리"],
    ["자재 LOT 단위", "입고 건 / 공급사 LOT / 포장 단위"],
    ["박스 · 팔레트 번호", "LOT까지만 / 박스 · 팔레트까지"],
    ["제품 개별(시리얼) 추적", "도입 / 도입 안 함"],
  ], 0.62]);
dslide("고려 사항 ④ 자재 · 재공 / 설비 · OEE",
  ["자재 · 재공", [
    ["현장 불출", "불출 후 투입 / 창고에서 바로 투입"],
    ["선입선출 위반", "무시 / 경고 / 차단"],
    ["유효기간 지난 자재", "경고 / 차단"],
    ["마이너스 재고", "허용 / 불허"],
    ["재고 마감", "마감 없음 / 월 마감"],
    ["외주 가공", "관리 / 관리 안 함"],
  ], 0.62],
  ["설비 · OEE", [
    ["비가동 기록", "작업자 입력 / 설비 자동"],
    ["OEE 기준 시간", "휴식 · 셋업 시간 포함 여부"],
    ["예방보전 범위", "점검 일정만 / 부품 · 작업까지"],
    ["설비 데이터 수집", "설비 직접 연결 / 중계 장치 / 센서 부착"],
  ], 0.62]);
dslide("고려 사항 ⑤ 현장 운영",
  ["입력 기기 · 라벨", [
    ["창고 입력 기기", "핸디 터미널 / 태블릿 + 스캐너"],
    ["라인 입력 기기", "터치 패널 + 스캐너 / 태블릿 / 키오스크"],
    ["바코드 종류", "1차원 / QR / DataMatrix"],
    ["바코드에 담을 내용", "LOT 번호만 / 여러 정보"],
    ["라벨 출력", "라벨 프린터 전용 / 일반 출력(PDF)"],
    ["RFID", "사용 안 함 / 팔레트 · 금형만 / 전면"],
  ], 0.62],
  ["운영 방식", [
    ["작업자 식별", "사원증 바코드 / RFID 카드 / 비밀번호"],
    ["네트워크 장애 시", "종이 기록 후 입력 / 단말에서 임시 저장"],
    ["현장 화면 언어", "단말별 / 작업자별"],
    ["라인 전광판", "도입 / 도입 안 함"],
    ["현장 화면 방식", "웹 화면 / 전용 앱"],
  ], 0.62]);
dslide("고려 사항 ⑥ 연동 / 시스템 · 프로젝트 운영",
  ["연동", [
    ["ERP 연동 수준", "연동 없음(엑셀) / 파일 / 실시간 연결"],
    ["ERP 종류", "더존 / 영림원 / SAP / 기타"],
    ["ERP 전송 시점", "실시간 / 주기적"],
    ["저울 · 계측기", "1차 포함 / 2차"],
    ["알림 방법", "화면 / 메일 / 메신저"],
  ], 0.62],
  ["시스템 · 프로젝트 운영", [
    ["시스템 설치 형태", "클라우드 / 고객사 서버 / 둘 다"],
    ["개발 기술", "개발팀 역량 기준으로 선정"],
    ["공장 가동 시간", "주간 / 2교대 / 24시간"],
    ["데이터 보관 기간", "고객사 규정에 따름"],
    ["백업 · 복구", "백업 주기 · 복구 목표 시간"],
    ["유지보수 지원", "원격 / 방문 / 지원 시간대"],
    ["개발 인력 · 1차 일정", "인력 구성 · 목표 기간"],
    ["테스트 방식", "내부 테스트 / 현장 시범 운영"],
  ], 0.54]);

// Review order
{
  const s = content("고려 사항 검토 순서", T4);
  const O = [
    ["사업 범위", "목표 업종 · 파일럿 고객사\n1차 범위 · 판매 방식\n맞춤 방식"],
    ["시스템 기반", "설치 형태 · 개발 기술\n인력 · 일정"],
    ["데이터 구조", "공정 범위 · 자재 투입 방식\nLOT 번호 형식 · 발행 시점\nLOT 미관리 품목 · 마이너스 재고"],
    ["현장 운영", "창고 · 라인 입력 기기\n바코드 종류 · 라벨 출력\n장애 시 운영 · 화면 방식"],
    ["연동", "작업지시 생성 방식\nERP 연동 수준"],
  ];
  const w = (12.33 - 4 * 0.1) / 5;
  O.forEach(([t, d], i) => {
    const x = 0.5 + i * (w + 0.1);
    s.addText(`${i + 1}. ${t}`, { shape: i < 4 ? SH.CHEVRON : SH.PENTAGON, x, y: TOP, w: i < 4 ? w + 0.1 : w, h: 0.8, fill: { color: i === 0 ? C.accent2 : C.text2 }, line: { color: i === 0 ? C.accent2 : C.text2 }, fontFace: F, fontSize: 14, bold: true, color: i === 0 ? C.text1 : C.background1, align: "center", valign: "middle", margin: 0, objectName: `order ${t}` });
    card(s, x, TOP + 1.0, w, 2.3);
    txt(s, d, x + 0.18, TOP + 1.15, w - 0.3, 2.0, { size: 12.5 });
  });
  box(s, [{ text: "왜 이 순서인가  ", options: { bold: true, color: C.accent2 } }, { text: "누구를 위해 무엇을 먼저 만드는지가 정해져야 시스템 기반과 데이터 구조를 정할 수 있고, 데이터 구조가 정해져야 현장 화면과 연동을 설계할 수 있습니다." }],
    0.5, TOP + 3.6, 12.33, 0.8, "key", { size: 13, align: "left", margin: 12 });
  box(s, "나머지 항목은 설계 중이나 고객사 구축 때마다 정합니다. 결정한 내용은 상세 문서의 결정 체크리스트에 기록합니다.", 0.5, TOP + 4.6, 12.33, 0.55, "soft", { size: 12.5, align: "left", margin: 12 });
  s.addNotes("모든 항목을 한꺼번에 정할 필요는 없습니다. 앞 단계의 결정이 뒤 단계의 기준이 되므로 이 순서로 묶어서 검토하는 것을 제안합니다.");
}

// Glossary
{
  const s = content("용어 설명", T4);
  table(s, [
    ["용어", "설명", "용어", "설명"],
    ["ISA-95", "기업 시스템과 현장 제어 사이의 계층·기능 국제 표준", "백플러시", "실적 수량에 맞춰 자재를 자동 차감"],
    ["MESA-11", "MES 기능을 11개로 정리한 업계 모델", "특채", "불합격품을 조건부로 쓰도록 승인"],
    ["작업 배정", "작업지시를 라인·설비·작업자에게 배정해 전달", "SPC", "측정값 흐름을 관리도로 보고 이상을 미리 찾음"],
    ["재공 (WIP)", "공정 중이거나 공정 사이에 있는 반제품", "인터록", "이상 시 설비가 다음 동작을 못 하게 막음"],
    ["LOT", "같은 조건으로 들어오거나 만든 물건 묶음", "OEE", "설비종합효율 = 가용률 × 성능 × 품질"],
    ["런카드", "생산 LOT을 따라 공정을 이동하는 작업표", "예방보전", "고장 전에 주기적으로 점검·정비"],
    ["핸디 터미널", "스캐너가 달린 휴대용 산업 단말", "APS", "설비 능력·납기를 고려한 자동 작업 순서 계획"],
    ["RFID", "전파로 태그를 비접촉 인식하는 기술", "PLC", "설비를 제어하는 산업용 컴퓨터"],
  ], 0.5, TOP, [1.6, 4.5, 1.6, 4.63], { size: 11.5, hsize: 12.5, rowH: 0.58, name: "glossary" });
  s.addNotes("자료에 나오는 주요 용어입니다.");
}

(async () => {
  await pres.writeFile({ fileName: OUT });
  await applyTheme(OUT, THEME);
  console.log("wrote", OUT);
})();
