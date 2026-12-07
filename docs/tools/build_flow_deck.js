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
    { text: { text: "MES Core · 업무흐름도 v0.1", options: { x: 0.5, y: 7.05, w: 6, h: 0.3, fontSize: 10, color: C.accent5, fontFace: F, margin: 0 } } },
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
// 1. Title
pres.addSection({ title: "표지·개요" });
{
  const s = pres.addSlide({ masterName: "TITLE", sectionTitle: "표지·개요" });
  s.addText("MES 코어 업무흐름도", { placeholder: "title" });
  s.addText("제품·원자재 · BOM · 재고 · 작업지시 · 생산실적 · LOT 추적 · 기본 품질검사\n멀티테넌트(tenant·site)와 다국어를 전제로 한 패키지 코어 설계", { placeholder: "sub" });
  s.addText("v0.1 초안 · 2026-11-26 · 검토용", { placeholder: "meta" });
  s.addNotes(
    "이 문서는 여러 고객사에 커스터마이징해 적용할 MES 패키지의 '코어(뼈대)' 업무흐름을 정의합니다.\n" +
    "범위는 제품·원자재, BOM, 재고, 작업지시, 생산실적, LOT 추적, 기본 품질검사이며, 모든 흐름은 멀티테넌트(tenant_id, site_id)와 다국어 지원을 전제로 합니다.\n" +
    "이 흐름도를 검토·확정한 뒤 ERD, 상태 전이 명세, API·화면 목록 순으로 상세 설계를 진행합니다."
  );
}

// 2. Overview
{
  const s = content("문서 개요: 코어 범위와 확장 모듈", "표지·개요");
  txt(s, "목적", 0.5, 1.45, 4.2, 0.35, { size: 16, bold: true, color: C.text2 });
  txt(s, [
    { text: "여러 고객사에 커스터마이징해 적용할 MES 패키지의 공통 뼈대를 정의합니다.", options: { breakLine: true } },
    { text: "업종과 무관하게 동일하게 동작해야 하는 흐름만 코어에 넣고, 나머지는 확장 모듈과 설정으로 붙입니다.", options: { breakLine: true } },
    { text: "이 흐름도에서 확정한 결정 사항이 ERD·상태 전이·API 설계의 기준이 됩니다." },
  ], 0.5, 1.9, 4.2, 2.9, { size: 14, psa: 10 });

  const cards = [
    ["제품·원자재", "품목 마스터, 유형·단위·LOT 정책"],
    ["BOM", "다단계 구성, 버전·유효일 관리"],
    ["재고 관리", "트랜잭션 기반, LOT·로케이션 단위"],
    ["작업지시", "생성·확정·불출, 상태 관리"],
    ["생산실적", "작업 시작·자재 투입·양품/불량"],
    ["LOT 추적", "정방향·역방향 계보 조회"],
    ["기본 품질검사", "수입·공정·출하 검사와 판정"],
    ["라우팅 (추가)", "공정 순서, 작업지시·실적의 기준"],
  ];
  cards.forEach(([t, d], i) => {
    const cx = 5.2 + (i % 4) * 1.96, cy = 1.45 + Math.floor(i / 4) * 1.75;
    const style = i === 7 ? "warn" : "soft";
    s.addShape(SH.ROUNDED_RECTANGLE, { x: cx, y: cy, w: 1.75, h: 1.55, fill: STY[style]().fill, line: STY[style]().line, rectRadius: 0.08, objectName: `card ${t}` });
    marker(s, i + 1, cx + 0.12, cy + 0.12);
    txt(s, t, cx + 0.12, cy + 0.5, 1.55, 0.4, { size: 13, bold: true, color: C.text2 });
    txt(s, d, cx + 0.12, cy + 0.9, 1.55, 0.6, { size: 10.5 });
  });

  txt(s, "확장 모듈 (코어 완성 후 이벤트·설정으로 연결)", 0.5, 5.05, 8, 0.32, { size: 13, bold: true, color: C.text2 });
  ["설비·OEE", "SPC", "APS 스케줄링", "금형·치공구", "ERP·PLC 연동", "AI 분석"].forEach((t, i) => {
    box(s, t, 0.5 + i * 2.08, 5.45, 1.92, 0.45, "task", { size: 12 });
  });
  box(s, [{ text: "공통 기반  ", options: { bold: true, color: C.accent2 } }, { text: "멀티테넌트(tenant·site) · 다국어 · 사용자 권한 · 감사로그 · 외부 연동 API" }],
    0.5, 6.15, 12.33, 0.55, "key", { size: 13, align: "left", margin: 10 });
  s.addNotes(
    "왼쪽은 문서의 목적, 오른쪽 8개 카드는 코어 범위입니다.\n" +
    "요청 범위는 1~7번이며, 8번 '공정·라우팅'은 작업지시와 생산실적이 '어느 공정에서 무엇을 했는가'를 기록하려면 반드시 필요하므로 최소 구성으로 추가를 제안합니다(노란색 강조). 단일 공정 공장이라면 1단계짜리 라우팅으로 운영하면 됩니다.\n" +
    "아래 확장 모듈은 코어가 발행하는 도메인 이벤트를 구독하는 방식으로 붙여, 코어 코드를 고치지 않고 고객사별로 선택 적용합니다.\n" +
    "맨 아래 공통 기반은 모든 모듈이 공유하는 플랫폼 기능으로, 처음부터 코어에 포함해야 나중에 고치기 어려운 항목들입니다."
  );
}

// ======================================================================
section("01", "설계 전제", "멀티테넌트(tenant · site) 구조와 다국어 지원 원칙\n모든 업무흐름은 이 두 전제 위에서 동작합니다");

// 4. Multi-tenant
{
  const s = content("멀티테넌트 구조: Tenant → Site → 창고·작업장 → 라인 → 설비", "01 설계 전제");
  // tenant
  s.addShape(SH.ROUNDED_RECTANGLE, { x: DX, y: TOP + 0.05, w: DW, h: 5.45, fill: { color: C.background2 }, line: { color: C.text2, width: 1.5 }, rectRadius: 0.06, objectName: "tenant" });
  marker(s, 1, DX + 0.15, TOP + 0.2);
  txt(s, "Tenant  ·  고객사 A", DX + 0.55, TOP + 0.18, 3.5, 0.35, { size: 14, bold: true, color: C.text2, valign: "middle" });
  marker(s, 3, DX + 4.1, TOP + 0.2);
  box(s, "테넌트 공통: 사용자·품목·BOM·코드·다국어", DX + 4.5, TOP + 0.15, 3.75, 0.4, "warn", { size: 10.5 });
  // site A
  const sx = DX + 0.25, sy = TOP + 0.75, sw = 5.35, sh = 4.55;
  s.addShape(SH.ROUNDED_RECTANGLE, { x: sx, y: sy, w: sw, h: sh, fill: { color: C.background1 }, line: { color: C.accent1, width: 1.25 }, rectRadius: 0.06, objectName: "site A" });
  marker(s, 2, sx + 0.12, sy + 0.12);
  txt(s, "Site  ·  화성 공장 (Asia/Seoul, ko)", sx + 0.5, sy + 0.1, 4.6, 0.35, { size: 13, bold: true, color: C.accent1, valign: "middle" });
  // areas
  node(s, "원자재 창고", "WH-RM", sx + 0.2, sy + 0.65, 1.55, 0.7, "task");
  node(s, "생산 작업장", "AREA-P1", sx + 1.9, sy + 0.65, 1.55, 0.7, "task");
  node(s, "제품 창고", "WH-FG", sx + 3.6, sy + 0.65, 1.55, 0.7, "task");
  node(s, "로케이션", "A-01, A-02 …", sx + 0.2, sy + 1.75, 1.55, 0.7, "soft");
  node(s, "라인", "LINE-1", sx + 1.9, sy + 1.75, 1.55, 0.7, "soft");
  node(s, "로케이션", "F-01 …", sx + 3.6, sy + 1.75, 1.55, 0.7, "soft");
  node(s, "설비", "M-01 프레스", sx + 1.05, sy + 2.85, 1.55, 0.7, "soft");
  node(s, "설비", "M-02 용접기", sx + 2.75, sy + 2.85, 1.55, 0.7, "soft");
  [[0.975], [2.675], [4.375]].forEach(([cx]) => line(s, sx + cx, sy + 1.35, sx + cx, sy + 1.75, { width: 1 }));
  path_(s, [[sx + 2.675, sy + 2.45], [sx + 2.675, sy + 2.65], [sx + 1.825, sy + 2.65], [sx + 1.825, sy + 2.85]], { width: 1 });
  path_(s, [[sx + 2.675, sy + 2.65], [sx + 3.525, sy + 2.65], [sx + 3.525, sy + 2.85]], { width: 1 });
  box(s, "사이트 데이터: 작업지시 · 재고 · LOT · 실적 · 검사", sx + 0.2, sy + 3.8, 4.95, 0.45, "sys", { size: 11.5 });
  // site B
  const bx = sx + sw + 0.2, bw = DW - 0.25 - sw - 0.2 - 0.2;
  s.addShape(SH.ROUNDED_RECTANGLE, { x: bx, y: sy, w: bw, h: sh, fill: { color: C.background1 }, line: { color: C.accent1, width: 1.25, dashType: "dash" }, rectRadius: 0.06, objectName: "site B" });
  txt(s, "Site", bx + 0.15, sy + 0.12, bw - 0.3, 0.3, { size: 13, bold: true, color: C.accent1 });
  txt(s, "베트남 공장\n(Asia/Ho_Chi_Minh, vi)", bx + 0.15, sy + 0.45, bw - 0.3, 0.7, { size: 11 });
  txt(s, "같은 구조를 그대로 반복합니다.\n\n품목·BOM은 테넌트 공통을 사용하고, 재고·LOT·작업지시는 사이트별로 분리됩니다.", bx + 0.15, sy + 1.35, bw - 0.3, 2.6, { size: 11, color: C.accent5 });
  panel(s, [
    ["tenant_id 필수", "모든 테이블에 포함합니다. 고객사 간 데이터는 모든 쿼리에 tenant_id 조건을 강제하는 저장소 기반 클래스로 격리합니다(MariaDB에는 행 단위 보안이 없습니다)."],
    ["site_id 필수", "재고·LOT·작업지시·실적·검사 같은 트랜잭션 데이터는 반드시 한 사이트에 속합니다."],
    ["품목·BOM은 테넌트 공통", "사이트별 차이(기본 창고, LOT 정책)는 '품목-사이트 설정'으로 분리합니다."],
    ["권한은 사이트 단위", "한 사용자가 여러 공장에 접근할 수 있습니다."],
    ["시간대·언어는 사이트 속성", "시각은 UTC로 저장하고, 화면에는 사이트 현지 시각으로 표시합니다."],
    ["배포 방식 공통", "SaaS(여러 테넌트가 DB 1개 공유)와 설치형(테넌트 1개)을 같은 코드로 지원합니다."],
  ]);
  s.addNotes(
    "Tenant는 계약 단위인 고객사, Site는 물리적 공장입니다. 한 고객사가 국내·해외 여러 공장을 가질 수 있도록 처음부터 2단계로 설계합니다.\n" +
    "Site 아래는 ISA-95 설비 계층을 단순화한 구조입니다. 창고(로케이션)와 작업장(라인, 설비)을 같은 계층 테이블로 관리하면 고객사마다 계층 깊이가 달라도 대응할 수 있습니다.\n" +
    "데이터 범위 원칙: 사용자, 품목, BOM, 공통코드, 다국어 리소스는 테넌트 공통입니다. 작업지시, 재고, LOT, 실적, 검사는 사이트 소속입니다. 공장마다 BOM이 다른 고객사가 있다면 BOM에 site_id를 선택 항목으로 두는 방식으로 대응합니다.\n" +
    "구현 팁: MariaDB에는 행 단위 보안(RLS)이 없으므로 쿼리를 만드는 저장소 기반 클래스 한 곳에서 tenant_id 조건을 항상 붙이고, 파트마다 격리 테스트를 둡니다.\n" +
    "SaaS로 운영해도, 고객사 서버에 설치해도 같은 코드가 동작해야 패키지 유지보수가 가능합니다."
  );
}

// 5. i18n
{
  const s = content("다국어 설계 원칙: 문구 · 데이터 · 코드 · 지역화", "01 설계 전제");
  const cards = [
    ["UI 문구 리소스", "화면 라벨과 메시지는 메시지 키로 관리합니다.\n예) wo.status.released\n언어 파일만 추가하면 새 언어를 지원합니다."],
    ["마스터 데이터 번역", "품목명·불량유형명·검사항목명은 번역 테이블에 언어별로 저장합니다. 번역이 없으면 테넌트 기본 언어로 표시합니다."],
    ["코드는 언어 중립", "DB에는 상태·유형을 영문 코드로 저장합니다(RELEASED, PASS). 번역은 화면과 보고서에서만 합니다."],
    ["지역화 (L10n)", "날짜·숫자 형식, 시간대(UTC 저장), 단위(UNIT) 환산을 처리합니다. 라벨·성적서는 출력 언어를 따로 고릅니다."],
  ];
  cards.forEach(([t, d], i) => {
    const cx = DX + (i % 2) * 4.3, cy = TOP + Math.floor(i / 2) * 2.75;
    s.addShape(SH.ROUNDED_RECTANGLE, { x: cx, y: cy, w: 4.1, h: 2.55, fill: { color: C.background2 }, line: { color: C.background2 }, rectRadius: 0.08, objectName: `card ${t}` });
    marker(s, i + 1, cx + 0.2, cy + 0.22, 0.34);
    txt(s, t, cx + 0.68, cy + 0.2, 3.2, 0.4, { size: 15, bold: true, color: C.text2, valign: "middle" });
    txt(s, d, cx + 0.25, cy + 0.8, 3.6, 1.65, { size: 13 });
  });
  // example panel
  s.addShape(SH.ROUNDED_RECTANGLE, { x: PX, y: TOP, w: PW, h: 5.5, fill: { color: C.background1 }, line: { color: C.accent1, width: 1 }, rectRadius: 0.08, objectName: "example panel" });
  txt(s, "예시 ② 품목명 번역 테이블", PX + 0.2, TOP + 0.15, PW - 0.4, 0.3, { size: 13, bold: true, color: C.text2 });
  table(s, [["언어", "RM-0001 품목명"], ["ko", "알루미늄 판재 1.0T"], ["en", "Aluminum Sheet 1.0T"], ["vi", "Tấm nhôm 1.0T"]], PX + 0.2, TOP + 0.55, [0.7, 2.58], { size: 11, hsize: 11, rowH: 0.36 });
  txt(s, "예시 ③ 상태 코드 표시", PX + 0.2, TOP + 2.2, PW - 0.4, 0.3, { size: 13, bold: true, color: C.text2 });
  table(s, [["저장값", "ko / en / vi"], ["RELEASED", "확정 / Released / Đã phát hành"], ["PASS", "합격 / Pass / Đạt"]], PX + 0.2, TOP + 2.6, [1.05, 2.23], { size: 11, hsize: 11, rowH: 0.36 });
  txt(s, "대체 순서: 사용자 언어 → 사이트 기본 언어 → 테넌트 기본 언어 → 코드값", PX + 0.2, TOP + 4.0, PW - 0.4, 0.9, { size: 11.5, color: C.accent5 });
  s.addNotes(
    "다국어는 네 층으로 나눠 생각해야 빠짐이 없습니다.\n" +
    "① UI 문구: 프런트엔드 i18n 리소스(JSON 등)로 관리합니다. 고객사가 용어를 바꾸고 싶어하는 경우(예: '작업지시'를 '제조오더'로)가 많으므로, 테넌트별 문구 덮어쓰기(override)를 허용하면 커스터마이징 비용이 크게 줄어듭니다.\n" +
    "② 마스터 데이터: 품목명처럼 사용자가 입력하는 데이터는 별도 번역 테이블(entity_type, entity_id, field, lang, value)에 저장합니다. 기본 언어 값은 원본 테이블에도 두면 조회 성능과 단순성이 좋아집니다.\n" +
    "③ 코드: 상태값을 한글로 저장하면 다국어, 연동, 통계가 모두 깨집니다. 반드시 언어 중립 코드로 저장합니다.\n" +
    "④ 지역화: 해외 공장은 시간대가 다르므로 '오늘의 작업' 같은 날짜 기준은 사이트 시간대로 계산합니다. 단위 환산(KG↔G, M↔MM)은 품목별 환산표로 처리합니다.\n" +
    "라벨과 성적서는 현장 언어와 고객 언어가 다를 수 있어 출력 언어를 따로 고를 수 있어야 합니다."
  );
}

// ======================================================================
section("02", "전체 업무흐름", "원자재 입고부터 제품 출하까지, 10단계와 4개 담당 영역");

// 7. Overview flow
{
  const s = content("전체 업무흐름: 입고부터 출하까지 10단계", "02 전체 업무흐름");
  const LX = 0.5, LW = 12.33, LY = TOP, LH = 1.15, lw = 1.15;
  lanes(s, ["계획·관리", "자재·창고", "생산 현장", "품질"], LX, LY, LW, LH, lw);
  const steps = [
    [0, "기준정보 등록", "품목·BOM·라우팅"],
    [1, "원자재 입고", "LOT 생성"],
    [3, "수입검사", "합격 → 가용"],
    [0, "작업지시", "생성·확정"],
    [1, "자재 불출", "현장으로 이동"],
    [2, "작업·실적", "투입·양품·불량"],
    [3, "공정검사", "지정 공정"],
    [1, "제품 입고", "제품 LOT"],
    [3, "출하검사", "합격 → 가용"],
    [1, "출하", "LOT 스캔·확정"],
  ];
  const x0 = LX + lw + 0.12, colW = (LW - lw - 0.12) / 10, bw = colW - 0.16, bh = 0.78;
  const pos = steps.map(([lane], i) => ({ x: x0 + i * colW, y: LY + lane * LH + (LH - bh) / 2 }));
  steps.forEach(([lane, t, d], i) => {
    const style = lane === 3 ? "warn" : i === 5 ? "key" : "task";
    node(s, t, d, pos[i].x, pos[i].y, bw, bh, style, { tsize: 11.5, dsize: 9.5 });
    marker(s, i + 1, pos[i].x - 0.1, pos[i].y - 0.13, 0.26);
  });
  for (let i = 0; i < 9; i++) {
    const a = pos[i], b = pos[i + 1];
    const ya = a.y + bh / 2, yb = b.y + bh / 2, xm = a.x + bw + 0.08;
    if (Math.abs(ya - yb) < 0.01) line(s, a.x + bw, ya, b.x, yb);
    else path_(s, [[a.x + bw, ya], [xm, ya], [xm, yb], [b.x, yb]]);
  }
  box(s, [{ text: "LOT 추적 · 재고 트랜잭션  ", options: { bold: true } }, { text: "모든 단계의 이동이 LOT 단위 이력으로 연결되어 정방향·역방향 추적의 원천 데이터가 됩니다" }],
    LX, LY + 4 * LH + 0.2, LW, 0.5, "warn", { size: 12.5, align: "left", margin: 10 });
  txt(s, "범례:  흰 상자 = 담당자 업무   노란 상자 = 품질 판정   남색 상자 = 코어의 핵심 트랜잭션", LX, LY + 4 * LH + 0.82, LW, 0.3, { size: 11, color: C.accent5 });
  s.addNotes(
    "전체 흐름을 4개 담당 영역(스윔레인)으로 나눠 표시했습니다.\n" +
    "1 기준정보 등록: 품목, BOM, 라우팅, 검사기준, 창고를 먼저 등록합니다.\n" +
    "2 원자재 입고: 입고 시점에 LOT을 생성하고 라벨을 붙입니다. 검사 대상이면 '검사대기' 상태가 됩니다.\n" +
    "3 수입검사: 합격하면 '가용', 불합격하면 '보류' 후 반품·특채·폐기합니다.\n" +
    "4 작업지시: 생성 시 BOM·라우팅 스냅샷을 만들고, 확정(릴리즈)하면 현장에 배포됩니다.\n" +
    "5 자재 불출: 창고에서 현장 로케이션으로 LOT을 이동합니다(재고 이동 트랜잭션).\n" +
    "6 작업·실적: 코어의 심장입니다. 투입 LOT 차감, 산출 LOT 생성, 계보 연결, 진척 갱신이 한 번에 처리됩니다.\n" +
    "7 공정검사: 지정된 공정에서만 수행합니다. 다공정이면 6과 7이 공정 수만큼 반복됩니다.\n" +
    "8 제품 입고: 최종 공정 실적이 곧 제품 LOT 생성입니다.\n" +
    "9 출하검사, 10 출하: 출하 시 LOT 스캔으로 고객별 출하 이력이 남아 정방향 추적의 끝점이 됩니다.\n" +
    "이후 슬라이드에서 각 단계를 상세 흐름으로 설명합니다."
  );
}

// ======================================================================
section("03", "기준정보", "품목 · BOM · 라우팅 · 검사기준 · 창고\n모든 트랜잭션이 참조하는 기초 데이터");

// 9. Master data flow
{
  const s = content("기준정보 등록 흐름과 핵심 속성", "03 기준정보");
  const rows = [
    ["공통코드·단위", "단위(EA, KG, M) · 단위 환산 · 불량유형 · 창고유형 · 채번 규칙", "task"],
    ["품목", "유형(원자재 / 반제품 / 제품) · 기본 단위 · LOT 관리 여부 · 검사 대상 여부 · 유효기간", "key"],
    ["BOM", "상위-하위 품목 · 소요량 · 로스율 · 버전 · 유효일", "key"],
    ["공정·라우팅", "공정 순서 · 작업장/설비 · 공정검사 여부 · 마지막 공정 = 제품 입고", "warn"],
    ["검사기준", "품목 × 검사유형(수입/공정/출하) · 검사항목 · 규격 상·하한 · 샘플 수", "task"],
    ["창고·로케이션", "원자재 / 현장 / 제품 / 불량 창고 · 로케이션 · 사이트별 구성", "task"],
  ];
  const rh = 0.72, gap = 0.17;
  rows.forEach(([t, d, st], i) => {
    const y = TOP + 0.05 + i * (rh + gap);
    marker(s, i + 1, DX, y + rh / 2 - 0.15);
    box(s, t, DX + 0.45, y, 2.1, rh, st, { size: 13, bold: true });
    s.addShape(SH.ROUNDED_RECTANGLE, { x: DX + 2.75, y, w: DW - 2.75, h: rh, fill: { color: C.background2 }, line: { color: C.background2 }, rectRadius: 0.06, objectName: `detail ${t}` });
    txt(s, d, DX + 2.92, y, DW - 3.05, rh, { size: 12, valign: "middle" });
    if (i < rows.length - 1) line(s, DX + 1.5, y + rh, DX + 1.5, y + rh + gap, { width: 1.25 });
  });
  panel(s, [
    ["등록 순서가 곧 참조 순서", "품목 → BOM → 라우팅 → 검사기준 순으로 등록해야 참조 무결성이 맞습니다."],
    ["품목 유형은 확장 가능", "기본 3종에 고객사별 유형(소모품, 포장재 등)을 코드로 추가합니다."],
    ["라우팅은 최소 구성으로 포함", "요청 범위에는 없지만 작업지시·실적의 기준입니다. 단일 공정이면 1단계로 운영합니다."],
    ["변경은 버전으로", "BOM·라우팅은 버전과 유효일로 관리하고, 진행 중 작업지시에는 영향이 없습니다."],
    ["엑셀 일괄 업로드", "도입 초기 데이터 이관을 위해 검증 기능이 있는 업로드가 꼭 필요합니다."],
  ]);
  s.addNotes(
    "기준정보는 6단계로 등록합니다. 남색은 코어 중의 코어(품목, BOM), 노란색은 이번에 범위에 추가를 제안하는 라우팅입니다.\n" +
    "품목의 'LOT 관리 여부'와 '검사 대상 여부' 두 속성이 이후 모든 흐름의 분기를 결정합니다. LOT 관리 품목만 LOT을 생성하고, 검사 대상 품목만 '검사대기'로 입고됩니다.\n" +
    "라우팅의 마지막 공정 실적은 제품(또는 반제품) 생산입고로 처리됩니다. 중간 공정을 반제품 품목으로 정의할지, 같은 품목의 공정 진행 상태(WIP)로 볼지는 '결정 필요 사항'에서 다룹니다.\n" +
    "채번 규칙(LOT 번호, 작업지시 번호 형식)은 고객사마다 반드시 다르므로 코드가 아닌 설정으로 관리합니다."
  );
}

// 10. BOM
{
  const s = content("BOM 구조: 다단계 구성과 버전 관리", "03 기준정보");
  const W = 2.2, H = 0.85;
  const P = { x: DX + 3.1, y: TOP + 0.15 };
  const A = { x: DX + 0.8, y: TOP + 1.75 }, B = { x: DX + 3.1, y: TOP + 1.75 }, K = { x: DX + 5.4, y: TOP + 1.75 };
  const A1 = { x: DX + 0.0, y: TOP + 3.35 }, A2 = { x: DX + 2.3, y: TOP + 3.35 };
  node(s, "FG-100  제품", "조립 완제품 · 기준 1 EA", P.x, P.y, W, H, "key");
  node(s, "SA-10  반제품", "소요 1 EA · 로스 0%", A.x, A.y, W, H, "task");
  node(s, "RM-03  원자재", "볼트 · 소요 4 EA · 로스 1%", B.x, B.y, W, H, "task");
  node(s, "PK-01  포장재", "박스 · 소요 1 EA", K.x, K.y, W, H, "task");
  node(s, "RM-01  원자재", "판재 · 소요 2 EA · 로스 2%", A1.x, A1.y, W, H, "soft");
  node(s, "RM-02  원자재", "분체도료 · 소요 0.5 KG", A2.x, A2.y, W, H, "soft");
  const busY = P.y + H + 0.35;
  line(s, P.x + W / 2, P.y + H, P.x + W / 2, busY, { arrow: false });
  line(s, A.x + W / 2, busY, K.x + W / 2, busY, { arrow: false });
  [A, B, K].forEach((c) => line(s, c.x + W / 2, busY, c.x + W / 2, c.y));
  const bus2 = A.y + H + 0.35;
  line(s, A.x + W / 2, A.y + H, A.x + W / 2, bus2, { arrow: false });
  line(s, A1.x + W / 2, bus2, A2.x + W / 2, bus2, { arrow: false });
  [A1, A2].forEach((c) => line(s, c.x + W / 2, bus2, c.x + W / 2, c.y));
  txt(s, "레벨 0", DX + 7.65, P.y + 0.25, 0.7, 0.3, { size: 10, color: C.accent5 });
  txt(s, "레벨 1", DX + 7.65, A.y + 0.25, 0.7, 0.3, { size: 10, color: C.accent5 });
  txt(s, "레벨 2", DX + 7.65, A1.y + 0.25, 0.7, 0.3, { size: 10, color: C.accent5 });
  marker(s, 1, A.x - 0.15, A.y - 0.15);
  marker(s, 2, A1.x + W - 0.15, A1.y - 0.15);
  box(s, [{ text: "BOM 헤더  ", options: { bold: true } }, { text: "FG-100 · v2 · 유효 2026-11-01 ~ · 승인" }], DX, TOP + 4.6, 5.2, 0.5, "warn", { size: 12, align: "left", margin: 10 });
  marker(s, 3, DX + 5.0, TOP + 4.5);
  box(s, [{ text: "작업지시 WO-1201  ", options: { bold: true } }, { text: "BOM v2 스냅샷 보관" }], DX, TOP + 5.2, 5.2, 0.5, "sys", { size: 12, align: "left", margin: 10 });
  marker(s, 4, DX + 5.0, TOP + 5.1);
  panel(s, [
    ["다단계 BOM", "반제품을 중간 단계로 두면 공정 사이의 재공품도 LOT으로 추적할 수 있습니다."],
    ["소요량 계산", "기준 소요량 × (1 + 로스율)로 계산합니다. 단위가 다르면 단위 환산을 적용합니다."],
    ["버전과 유효일", "새 버전은 승인 후 적용되고, 이전 버전은 이력으로 보존합니다."],
    ["작업지시 스냅샷", "지시 생성 시점의 BOM을 복사합니다. 이후 BOM이 바뀌어도 진행 중인 지시는 그대로입니다."],
    ["확장 여지", "대체자재와 공정별 투입 지정은 코어 이후 확장 항목으로 설계 여지만 둡니다."],
  ]);
  s.addNotes(
    "예시 BOM: 제품 FG-100은 반제품 SA-10 1개, 볼트 RM-03 4개, 포장재 PK-01 1개로 구성되고, SA-10은 다시 판재 RM-01 2개와 도료 RM-02 0.5KG으로 구성됩니다.\n" +
    "BOM은 헤더(상위 품목, 버전, 유효일, 승인 상태)와 라인(하위 품목, 소요량, 단위, 로스율)으로 나눕니다.\n" +
    "가장 중요한 설계 결정은 '스냅샷'입니다. 작업지시가 BOM을 참조만 하면, BOM이 수정되는 순간 진행 중인 작업지시의 소요량과 투입 검증이 바뀌어 버립니다. 반드시 지시 시점의 BOM을 작업지시 자재 목록으로 복사해 둡니다.\n" +
    "로스율은 소요량 계산(불출량)에만 쓰고, 실제 투입량은 실적 시점에 기록된 값을 사용합니다."
  );
}

// ======================================================================
section("04", "자재 · 재고", "원자재 입고와 수입검사, 트랜잭션 기반 재고 모델");

// 12. Receiving
{
  const s = content("원자재 입고 · 수입검사 흐름", "04 자재 · 재고");
  const lw = 0.95, LH = 1.3, ys = TOP;
  lanes(s, ["구매·공급사", "자재 창고", "시스템", "품질"], DX, ys, DW, LH, lw);
  const x0 = DX + lw + 0.12, col = (DW - lw - 0.12) / 6, bw = col - 0.2, bh = 0.85;
  const P = (c, l) => ({ x: x0 + c * col, y: ys + l * LH + (LH - bh) / 2 });
  const n1 = P(0, 0), n2 = P(1, 1), n3 = P(2, 2), n4 = P(3, 3), n5 = P(4, 3), n6 = P(5, 2), n7 = P(5, 3);
  node(s, "입고 예정", "발주·ERP", n1.x, n1.y, bw, bh, "task");
  node(s, "입고 등록", "수량·공급사LOT", n2.x, n2.y, bw, bh, "task");
  node(s, "LOT 생성", "라벨 발행·검사대기", n3.x, n3.y, bw, bh, "sys");
  node(s, "수입검사", "결과 입력", n4.x, n4.y, bw, bh, "task");
  box(s, "판정", n5.x, n5.y, bw, bh, "warn", { shape: SH.DIAMOND, bold: true });
  node(s, "가용", "작업 투입 가능", n6.x, n6.y, bw, bh, "ok");
  node(s, "보류", "반품·특채·폐기", n7.x, n7.y, bw, bh, "ng");
  const mid = (n) => n.y + bh / 2;
  path_(s, [[n1.x + bw, mid(n1)], [n1.x + bw + 0.1, mid(n1)], [n1.x + bw + 0.1, mid(n2)], [n2.x, mid(n2)]]);
  path_(s, [[n2.x + bw, mid(n2)], [n2.x + bw + 0.1, mid(n2)], [n2.x + bw + 0.1, mid(n3)], [n3.x, mid(n3)]]);
  path_(s, [[n3.x + bw, mid(n3)], [n3.x + bw + 0.1, mid(n3)], [n3.x + bw + 0.1, mid(n4)], [n4.x, mid(n4)]]);
  line(s, n4.x + bw, mid(n4), n5.x, mid(n5));
  line(s, n5.x + bw, mid(n5), n7.x, mid(n7), { color: C.accent4 });
  label(s, "불합격", n5.x + bw - 0.45, n5.y + bh + 0.02, 0.7, { color: C.accent4 });
  path_(s, [[n5.x + bw / 2, n5.y], [n5.x + bw / 2, mid(n6)], [n6.x, mid(n6)]], { color: C.accent6 });
  label(s, "합격", n5.x + bw / 2 + 0.02, mid(n6) - 0.3, 0.6, { color: C.accent6, align: "left" });
  // no-inspection shortcut
  path_(s, [[n3.x + bw / 2, n3.y], [n3.x + bw / 2, n3.y - 0.18], [n6.x + bw / 2, n3.y - 0.18], [n6.x + bw / 2, n6.y]], { dash: "dash", color: C.accent5 });
  label(s, "무검사 품목은 바로 가용", n3.x + bw / 2 + 0.1, n3.y - 0.44, 2.6, { align: "left" });
  [[1, n1], [2, n2], [3, n3], [4, n4], [5, n5], [6, n7]].forEach(([k, n]) => marker(s, k, n.x - 0.12, n.y - 0.14, 0.26));
  panel(s, [
    ["입고 예정", "ERP 발주 연동 또는 수동 등록입니다."],
    ["공급사 LOT 기록", "제조일·유효기간과 함께 기록해 역추적을 공급사까지 연결합니다."],
    ["LOT은 입고 시점에 생성", "채번 규칙(예: RM-YYMMDD-순번)은 테넌트별로 설정합니다."],
    ["검사 대상 품목만 검사대기", "무검사 품목은 입고 즉시 가용 상태가 됩니다."],
    ["판정이 상태를 바꿈", "사람이 재고 상태를 직접 바꾸지 않고, 판정 결과가 LOT 상태를 자동으로 변경합니다."],
    ["불합격 처리", "반품, 특채(승인 필요), 폐기 중에서 고릅니다."],
  ]);
  s.addNotes(
    "원자재 입고는 LOT의 출발점입니다.\n" +
    "입고 등록 시 수량, 공급사 LOT, 제조일, 유효기간을 입력하면 시스템이 내부 LOT 번호를 채번하고 라벨을 출력합니다. 한 입고 건에 여러 공급사 LOT이 섞여 있으면 공급사 LOT별로 내부 LOT을 분리합니다.\n" +
    "재고 트랜잭션: 입고(RCV) 트랜잭션으로 재고가 증가하며, 상태는 '검사대기'입니다. 검사대기 재고는 수량에는 잡히지만 투입·출하에는 쓸 수 없습니다.\n" +
    "수입검사 판정은 상태변경(STS) 트랜잭션을 만듭니다. 불합격 후 반품하면 반품(RTN), 폐기하면 폐기(SCR) 트랜잭션이 됩니다.\n" +
    "특채는 품질 책임자 승인을 거쳐 '가용'으로 바꾸고, 승인자와 사유를 반드시 기록합니다(감사로그)."
  );
}

// 13. Inventory transactions
{
  const s = content("재고 트랜잭션 모델: 재고는 트랜잭션의 합", "04 자재 · 재고");
  table(s, [
    ["코드", "트랜잭션", "재고", "발생 시점"],
    ["RCV", "입고", "+", "원자재 입고 등록"],
    ["ISS", "불출(이동)", "±", "창고 → 현장 로케이션"],
    ["CON", "투입(소비)", "−", "생산실적 자재 투입"],
    ["PRD", "생산입고", "+", "실적 등록 시 산출 LOT 생성"],
    ["MOV", "이동", "±", "창고·로케이션 간 이동"],
    ["SHP", "출하", "−", "출하 확정"],
    ["ADJ", "재고 조정", "±", "실사 차이 반영 (사유 필수)"],
    ["SCR", "폐기", "−", "불합격·불량품 폐기"],
    ["RTN", "반품", "−", "공급사 반품"],
    ["STS", "상태 변경", "0", "검사 판정·보류 (수량 불변)"],
  ], DX, TOP, [1.0, 1.9, 0.9, 4.6], { size: 13, hsize: 13, rowH: 0.5, boldFirst: true, name: "transaction types" });
  panel(s, [
    ["재고 = 트랜잭션 누적", "재고 수량을 직접 고치는 화면은 만들지 않습니다."],
    ["재고 키", "테넌트 · 사이트 · 창고 · 로케이션 · 품목 · LOT · 상태 조합이 재고 한 건입니다."],
    ["정정은 역분개", "잘못된 트랜잭션은 삭제하지 않고 취소 트랜잭션을 만들어 이력을 보존합니다."],
    ["참조 문서 연결", "모든 트랜잭션에 입고번호·작업지시 같은 근거 문서를 연결합니다. LOT 추적의 원천 데이터입니다."],
    ["마감 옵션", "월 마감 이후에는 소급 수정을 막을 수 있게 설정으로 둡니다."],
  ]);
  s.addNotes(
    "재고 설계의 핵심 원칙은 '현재고 테이블은 트랜잭션의 결과일 뿐'이라는 것입니다.\n" +
    "구현은 트랜잭션 테이블(불변, append-only)과 현재고 테이블(조회 성능용 집계)로 나누고, 둘은 같은 DB 트랜잭션 안에서 함께 갱신합니다. 주기적으로 '트랜잭션 합계 = 현재고'를 검증하는 배치를 두면 데이터 오류를 일찍 찾을 수 있습니다.\n" +
    "STS(상태 변경)는 수량이 변하지 않지만, '검사대기 100 감소 + 가용 100 증가'처럼 상태별 재고가 이동하는 것으로 기록하면 상태별 재고 조회가 단순해집니다.\n" +
    "고객사마다 필요한 트랜잭션 유형(예: 외주 출고, 사급 입고)은 유형 코드를 추가하는 방식으로 확장합니다."
  );
}

// ======================================================================
section("05", "작업지시 · 생산실적", "작업지시 생성부터 현장 실적 등록까지\n코어의 심장인 실적 처리 트랜잭션");

// 15. Work order flow
{
  const s = content("작업지시 흐름: 생성 · 스냅샷 · 확정 · 불출", "05 작업지시 · 생산실적");
  const lw = 0.95, LH = 1.3, ys = TOP;
  lanes(s, ["생산 관리", "시스템", "자재 창고", "생산 현장"], DX, ys, DW, LH, lw);
  const x0 = DX + lw + 0.12, col = (DW - lw - 0.12) / 6, bw = col - 0.2, bh = 0.85;
  const P = (c, l) => ({ x: x0 + c * col, y: ys + l * LH + (LH - bh) / 2 });
  const N = [P(0, 0), P(1, 1), P(2, 1), P(3, 0), P(4, 2), P(5, 3)];
  const D = [
    ["작업지시 생성", "수동·ERP·계획", "task"],
    ["스냅샷", "BOM·라우팅 복사", "sys"],
    ["소요량 계산", "가용 재고 확인", "sys"],
    ["확정", "릴리즈", "key"],
    ["자재 불출", "LOT 지정·이동", "task"],
    ["작업 목록", "현장 단말 표시", "task"],
  ];
  N.forEach((n, i) => { node(s, D[i][0], D[i][1], n.x, n.y, bw, bh, D[i][2]); marker(s, i + 1, n.x - 0.12, n.y - 0.14, 0.26); });
  for (let i = 0; i < 5; i++) {
    const a = N[i], b = N[i + 1], ya = a.y + bh / 2, yb = b.y + bh / 2;
    if (Math.abs(ya - yb) < 0.01) line(s, a.x + bw, ya, b.x, yb);
    else path_(s, [[a.x + bw, ya], [a.x + bw + 0.1, ya], [a.x + bw + 0.1, yb], [b.x, yb]]);
  }
  panel(s, [
    ["생성 경로 3가지", "수동 등록, ERP 생산오더 수신, 생산계획 전환 모두 같은 작업지시로 합칩니다."],
    ["스냅샷", "지시 시점의 BOM·라우팅을 복사해 이후 기준정보 변경과 분리합니다."],
    ["재고 부족 경고", "가용 재고가 모자라면 경고합니다. 확정을 막을지는 설정으로 둡니다."],
    ["확정 전후 구분", "확정 전에는 자유롭게 수정하고, 확정 후에는 변경 이력을 남깁니다."],
    ["불출 = 이동", "창고에서 현장 로케이션으로 이동합니다. 백플러시 품목은 불출을 생략할 수 있습니다."],
    ["현장 단말", "태블릿·키오스크에는 확정된 지시만 표시합니다."],
  ]);
  s.addNotes(
    "작업지시는 '무엇을, 얼마나, 어떤 BOM과 공정으로, 언제까지' 만들지 정의한 문서입니다.\n" +
    "작업지시 데이터 구조: 헤더(품목, 지시 수량, 계획 일자, 사이트, 상태), 공정 목록(라우팅 스냅샷: 공정 순서, 작업장, 공정별 목표·실적 수량), 자재 목록(BOM 스냅샷: 품목, 소요량, 불출량, 투입량).\n" +
    "ERP 연동 고객사는 ERP 생산오더 번호를 외부 참조 키로 저장하고, 실적을 ERP에 되돌려 보냅니다. 이 연동은 코어가 아니라 연동 어댑터에서 처리합니다.\n" +
    "불출은 선택 단계입니다. 현장 자재를 창고처럼 관리하지 않는 고객사도 많으므로, '불출 없이 창고에서 바로 투입'도 설정으로 허용합니다."
  );
}

// 16. Work order states
{
  const s = content("작업지시 상태 전이", "05 작업지시 · 생산실적");
  const bw = 1.4, bh = 0.85, y = TOP + 1.0, gap = (DW - 5 * bw) / 4;
  const X = (i) => DX + i * (bw + gap);
  const st = [
    ["계획", "PLANNED", "task"], ["확정", "RELEASED", "task"], ["진행", "IN_PROGRESS", "key"], ["완료", "COMPLETED", "task"], ["마감", "CLOSED", "end"],
  ];
  st.forEach(([k, e, sty], i) => node(s, k, e, X(i), y, bw, bh, sty, { tsize: 14, dsize: 9.5 }));
  for (let i = 0; i < 4; i++) line(s, X(i) + bw, y + bh / 2, X(i + 1), y + bh / 2);
  [[0, 1], [1, 2], [2, 3], [3, 4]].forEach(([a], i) => marker(s, i + 1, X(a) + bw + gap / 2 - 0.13, y + bh / 2 - 0.42, 0.26));
  // back: released -> planned
  path_(s, [[X(1) + bw / 2, y], [X(1) + bw / 2, y - 0.45], [X(0) + bw / 2, y - 0.45], [X(0) + bw / 2, y]], { dash: "dash" });
  label(s, "확정 해제", X(0) + bw / 2, y - 0.72, X(1) - X(0), { align: "center" });
  // hold
  const hy = y + 2.0;
  node(s, "보류", "ON_HOLD", X(2), hy, bw, bh, "ng", { tsize: 14, dsize: 9.5 });
  line(s, X(2) + bw * 0.35, y + bh, X(2) + bw * 0.35, hy);
  line(s, X(2) + bw * 0.65, hy, X(2) + bw * 0.65, y + bh, { color: C.accent6 });
  label(s, "보류", X(2) - 0.6, y + bh + 0.5, 0.65, { align: "right" });
  label(s, "재개", X(2) + bw * 0.7, y + bh + 0.5, 0.6, { align: "left", color: C.accent6 });
  marker(s, 5, X(2) + bw + 0.05, hy - 0.1, 0.26);
  // cancel
  const cx = X(0) + (X(1) - X(0)) / 2;
  node(s, "취소", "CANCELLED", cx, hy, bw, bh, "end", { tsize: 14, dsize: 9.5 });
  line(s, X(0) + bw / 2, y + bh, cx + bw * 0.3, hy, { color: C.accent5 });
  line(s, X(1) + bw / 2, y + bh, cx + bw * 0.7, hy, { color: C.accent5 });
  marker(s, 6, cx + bw + 0.05, hy - 0.1, 0.26);
  box(s, "상태 코드는 영문으로 저장하고 화면은 다국어로 표시합니다 · 모든 전이는 사용자·시각·사유와 함께 이력에 남습니다", DX, TOP + 4.7, DW, 0.55, "soft", { size: 12, align: "left", margin: 10 });
  panel(s, [
    ["계획 → 확정", "품목·수량·라우팅 검증을 통과해야 합니다."],
    ["확정 → 진행", "첫 작업 시작 시 자동으로 전환됩니다."],
    ["진행 → 완료", "목표 수량에 도달하면 자동, 또는 잔량을 처리하고 수동 완료합니다."],
    ["완료 → 마감", "실적·투입 정정을 끝낸 뒤 관리자가 마감합니다. 마감 후에는 수정할 수 없습니다."],
    ["보류", "설비 고장·자재 문제 시 사용합니다. 보류 중에는 실적 등록을 막습니다."],
    ["취소", "실적이 하나도 없는 지시만 취소할 수 있습니다."],
  ]);
  s.addNotes(
    "작업지시는 6개 상태로 관리합니다. 상태 전이 규칙은 코어에서 강제하고, 고객사가 바꿀 수 있는 것은 '자동 완료 여부', '초과 생산 허용률' 같은 파라미터뿐입니다.\n" +
    "완료와 마감을 나누는 이유: 완료 후에도 실적 정정이나 투입 누락 보정이 생기므로, 원가·ERP 전송 기준이 되는 '마감'을 별도로 둡니다.\n" +
    "다공정 작업지시는 지시 상태와 별도로 '공정별 상태'(대기, 진행, 완료)를 가집니다. 지시 상태는 공정 상태에서 자동 계산되도록 설계하면 불일치가 생기지 않습니다.\n" +
    "상태 전이 이벤트(WorkOrderReleased 등)는 확장 모듈의 연결 지점이 됩니다."
  );
}

// 17. Production execution flow
{
  const s = content("생산실적 흐름: 작업 시작부터 실적 등록까지", "05 작업지시 · 생산실적");
  const lw = 0.95, LH = 2.6, ys = TOP;
  lanes(s, ["작업자", "시스템"], DX, ys, DW, LH, lw);
  const x0 = DX + lw + 0.12, col = (DW - lw - 0.12) / 6, bw = col - 0.2, bh = 0.95;
  const P = (c, l, dy = 0) => ({ x: x0 + c * col, y: ys + l * LH + (LH - bh) / 2 + dy });
  const a = P(0, 0), b = P(1, 0), c = P(2, 0), d = P(2, 1), e = P(3, 0), f = P(4, 1), g = P(5, 1, 0.75), h = P(5, 0);
  node(s, "작업 선택", "지시·공정", a.x, a.y, bw, bh);
  node(s, "작업 시작", "설비·작업자", b.x, b.y, bw, bh);
  node(s, "자재 투입", "LOT 바코드 스캔", c.x, c.y, bw, bh);
  node(s, "투입 검증", "품목·상태·FIFO", d.x, d.y, bw, bh, "sys");
  node(s, "실적 입력", "양품·불량·유형", e.x, e.y, bw, bh);
  node(s, "실적 처리", "단일 트랜잭션", f.x, f.y, bw, bh, "key");
  node(s, "공정검사", "의뢰 자동 생성", g.x, g.y, bw, bh, "warn");
  node(s, "작업 종료", "다음 공정 시작", h.x, h.y, bw, bh);
  const m = (n) => n.y + bh / 2;
  line(s, a.x + bw, m(a), b.x, m(b));
  line(s, b.x + bw, m(b), c.x, m(c));
  line(s, c.x + bw * 0.35, c.y + bh, d.x + bw * 0.35, d.y);
  line(s, d.x + bw * 0.65, d.y, c.x + bw * 0.65, c.y + bh, { color: C.accent4, dash: "dash" });
  label(s, "오류 시 재스캔", c.x + bw * 0.7, c.y + bh + 0.35, 1.3, { color: C.accent4, align: "left" });
  path_(s, [[d.x + bw, m(d)], [d.x + bw + 0.1, m(d)], [d.x + bw + 0.1, m(e)], [e.x, m(e)]], { color: C.accent6 });
  label(s, "통과", d.x + bw + 0.12, m(d) - 0.3, 0.6, { color: C.accent6, align: "left" });
  path_(s, [[e.x + bw, m(e)], [e.x + bw + 0.1, m(e)], [e.x + bw + 0.1, m(f)], [f.x, m(f)]]);
  path_(s, [[f.x + bw, m(f)], [f.x + bw + 0.1, m(f)], [f.x + bw + 0.1, m(h)], [h.x, m(h)]]);
  path_(s, [[f.x + bw + 0.1, m(f)], [f.x + bw + 0.1, m(g)], [g.x, m(g)]], { dash: "dash" });
  // repeat loop
  path_(s, [[e.x + bw / 2, e.y], [e.x + bw / 2, e.y - 0.35], [c.x + bw / 2, e.y - 0.35], [c.x + bw / 2, c.y]], { dash: "dash" });
  label(s, "부분 실적 반복", c.x + bw / 2, e.y - 0.62, e.x - c.x, { align: "center" });
  [[1, a], [2, b], [3, d], [4, e], [5, c], [6, g]].forEach(([k, n]) => marker(s, k, n.x - 0.12, n.y - 0.14, 0.26));
  panel(s, [
    ["작업 선택", "'오늘 내 작업' 목록에서 고르거나 작업지시 바코드를 스캔합니다."],
    ["작업 시작", "시작 시각·설비·작업자를 기록합니다. 나중에 설비가동률·생산성 확장의 기초가 됩니다."],
    ["투입 검증", "BOM에 있는 품목인지, LOT이 가용 상태인지, 유효기간·선입선출 위반이 없는지 확인합니다."],
    ["실적 입력", "여러 번 나눠 등록할 수 있고(부분 실적), 불량은 유형 코드로 입력합니다."],
    ["백플러시 옵션", "스캔 없이 실적 수량 × BOM 소요량만큼 자동 차감합니다. 품목별로 설정합니다."],
    ["공정검사", "대상 공정이면 검사 의뢰를 자동으로 만듭니다."],
  ]);
  s.addNotes(
    "현장 작업자의 흐름입니다. 현장 단말은 장갑을 낀 손으로도 쓸 수 있게 큰 버튼과 바코드 스캔 중심으로 설계해야 합니다.\n" +
    "투입 검증은 코어에서 강제하는 규칙과, 고객사별로 켜고 끌 수 있는 규칙으로 나눕니다. 예를 들어 '가용 상태 LOT만 투입'은 항상 강제하고, '선입선출 위반 차단'은 경고·차단·무시 중에서 고르게 합니다. 이 검증 로직은 교체 가능한 확장 포인트(검증 훅)로 설계합니다.\n" +
    "실적 입력은 공정 단위입니다. 다공정이면 각 공정에서 이 흐름이 반복되고, 앞 공정의 양품 수량이 뒷 공정 투입 가능 수량의 상한이 됩니다.\n" +
    "작업 일시정지(비가동 사유 입력)는 코어에서는 단순 기록만 하고, 상세 분석은 설비·OEE 확장 모듈에서 처리합니다."
  );
}

// 18. Production report transaction
{
  const s = content("실적 등록 시 시스템 처리: 하나의 트랜잭션", "05 작업지시 · 생산실적");
  const cw = 2.5, ch = 1.15, cx = DX + (DW - cw) / 2, cy = TOP + 2.15;
  box(s, [{ text: "생산실적 등록", options: { bold: true, fontSize: 16, breakLine: true } }, { text: "단일 DB 트랜잭션", options: { fontSize: 11 } }], cx, cy, cw, ch, "key", { shadow: true });
  const bw = 2.7, bh = 1.2, lx = DX, rx = DX + DW - bw;
  const items = [
    [lx, TOP + 0.15, "투입 재고 차감", "투입 LOT 수량 감소\nCON 트랜잭션"],
    [rx, TOP + 0.15, "산출 LOT 생성", "양품 수량으로 반제품·제품 LOT\nPRD 트랜잭션"],
    [lx, TOP + 2.13, "불량 기록", "불량 유형·수량 저장\n불량 창고 이동(옵션)"],
    [rx, TOP + 2.13, "LOT 계보 연결", "투입 LOT → 산출 LOT\n관계 저장"],
    [lx, TOP + 4.1, "작업지시 진척", "누적 양품·불량 갱신\n상태 자동 전환"],
    [rx, TOP + 4.1, "이벤트 발행", "ProductionReported\nERP 전송·알림 등 확장"],
  ];
  items.forEach(([x, y, t, d], i) => {
    node(s, t, d, x, y, bw, bh, i === 5 ? "warn" : "task", { tsize: 13, dsize: 11 });
    marker(s, i + 1, x - 0.12, y - 0.12, 0.28);
    const left = x < cx;
    const ex = left ? x + bw : x, ey = y + bh / 2;
    const sx = left ? cx : cx + cw, sy = Math.min(Math.max(ey, cy + 0.15), cy + ch - 0.15);
    line(s, sx, sy, ex, ey, { color: C.text2 });
  });
  panel(s, [
    ["원자성", "여섯 처리는 하나의 트랜잭션입니다. 하나라도 실패하면 모두 취소해 재고·계보 불일치를 막습니다."],
    ["실적 취소", "삭제하지 않고 역트랜잭션을 생성해 이력을 보존합니다."],
    ["산출 LOT 단위", "실적 건별, 작업지시별, 포장 단위 중에서 고르도록 설정으로 둡니다."],
    ["커밋 후 이벤트", "Outbox 패턴으로 발행합니다. 외부 연동이 실패해도 생산은 멈추지 않습니다."],
    ["코어의 심장", "이 처리 로직을 가장 먼저 만들고 가장 엄격하게 테스트합니다."],
  ]);
  s.addNotes(
    "실적 등록 한 번에 일어나는 일을 정리했습니다. 이 부분이 MES 코어에서 가장 중요하고, 버그가 나면 재고·추적·품질 데이터가 모두 틀어집니다.\n" +
    "처리 순서: 1) 투입 LOT 재고 차감(CON) → 2) 양품 수량만큼 산출 LOT 생성 또는 기존 LOT에 누적(PRD) → 3) 불량 수량과 유형 기록 → 4) 계보 테이블에 (투입 LOT, 산출 LOT, 수량) 저장 → 5) 작업지시·공정 진척 갱신과 상태 전이 → 6) Outbox 테이블에 이벤트 기록.\n" +
    "1~6이 같은 DB 트랜잭션에서 커밋되고, Outbox에 기록된 이벤트는 커밋 후 별도 프로세스가 전달합니다. 그래서 ERP가 멈춰 있어도 현장 실적 등록은 계속됩니다.\n" +
    "동시성: 같은 LOT을 두 작업자가 동시에 투입하는 경우를 막기 위해 재고 행에 잠금(SELECT FOR UPDATE)이나 낙관적 잠금(버전 컬럼)을 적용합니다.\n" +
    "테스트 권장: 정상 실적, 부분 실적, 초과 투입, 동시 투입, 실적 취소 후 재등록 시나리오를 자동 테스트로 만들어 두고 모든 고객사 배포 전에 실행합니다."
  );
}

// ======================================================================
section("06", "기본 품질검사", "수입 · 공정 · 출하 검사를 하나의 검사 엔진으로");

// 20. Inspection
{
  const s = content("기본 품질검사: 하나의 엔진, 세 가지 검사 유형", "06 기본 품질검사");
  const steps = [["검사기준", "품목×유형"], ["검사의뢰", "이벤트로 자동"], ["결과 입력", "측정값·합부"], ["자동 판정", "규격 비교"], ["LOT 상태 반영", "가용·보류"], ["불합격 처리", "반품·재작업 등"]];
  const bw = 1.2, gap = (DW - 6 * bw) / 5, y = TOP + 0.15, bh = 0.95;
  steps.forEach(([t, d], i) => {
    const x = DX + i * (bw + gap);
    node(s, t, d, x, y, bw, bh, i === 3 ? "warn" : i === 4 ? "sys" : "task", { tsize: 11.5, dsize: 10 });
    marker(s, i + 1, x - 0.1, y - 0.12, 0.26);
    if (i < 5) line(s, x + bw, y + bh / 2, x + bw + gap, y + bh / 2);
  });
  table(s, [
    ["구분", "검사 시점 (트리거)", "대상", "불합격 시 처리"],
    ["수입검사", "원자재 입고 등록", "원자재 LOT", "반품 · 특채 · 폐기"],
    ["공정검사", "지정 공정 실적 등록", "반제품 LOT · 공정", "재작업 · 보류 · 폐기"],
    ["출하검사", "제품 생산입고", "제품 LOT", "재작업 · 폐기"],
  ], DX, TOP + 1.55, [1.4, 2.5, 2.0, 2.5], { size: 12.5, hsize: 13, rowH: 0.5, boldFirst: true, name: "inspection types" });
  box(s, [{ text: "검사 결과 입력 방식  ", options: { bold: true } }, { text: "측정값(규격 상·하한 비교) · 합격/불합격 선택 · 불량 수량과 유형. 검사항목마다 방식을 정합니다." }],
    DX, TOP + 3.85, DW, 0.75, "soft", { size: 12, align: "left", margin: 10 });
  box(s, [{ text: "검사 데이터 활용  ", options: { bold: true } }, { text: "측정값은 그대로 SPC(확장 모듈)의 입력이 되고, 성적서 출력과 LOT 추적 화면에 함께 표시됩니다." }],
    DX, TOP + 4.75, DW, 0.75, "soft", { size: 12, align: "left", margin: 10 });
  panel(s, [
    ["엔진은 하나", "세 검사는 검사유형 코드만 다릅니다. 초품검사 같은 고객사 검사는 유형을 추가해 확장합니다."],
    ["검사기준 단위", "품목 × 검사유형마다 항목·규격·샘플 수·판정 방식을 정의합니다."],
    ["의뢰 자동 생성", "입고·실적·생산입고 이벤트가 검사 의뢰를 만듭니다."],
    ["자동 판정", "측정값이 규격을 벗어나면 불합격으로 제안하고, 최종 판정은 검사자가 확정합니다."],
    ["LOT 상태 연동", "판정이 확정되면 LOT 상태가 자동으로 바뀝니다."],
    ["불합격 처리", "처리 방법과 승인자를 기록하고, 재작업은 새 작업지시로 만듭니다."],
  ]);
  s.addNotes(
    "기본 품질검사는 '검사기준 → 의뢰 → 결과 → 판정 → 상태 반영 → 불합격 처리'의 공통 흐름 하나로 세 검사를 모두 처리합니다. 이렇게 해야 고객사가 새 검사 유형을 요청해도 코드 수정 없이 대응할 수 있습니다.\n" +
    "검사 데이터 구조: 검사기준(품목, 검사유형, 버전) → 검사항목(항목명[다국어], 방식, 규격 상·하한, 단위, 샘플 수) / 검사 의뢰(대상 LOT, 출처 문서, 상태) → 검사 결과(항목별 측정값, 판정) → 최종 판정.\n" +
    "공정검사는 두 종류가 있습니다. LOT 단위 판정(해당 LOT을 보류)과 공정 확인(초·중·종물 검사처럼 기록만 하는 것)입니다. 코어에서는 둘 다 같은 구조로 저장하고, LOT 상태에 반영할지만 검사유형 설정으로 정합니다.\n" +
    "재작업은 원래 작업지시에 섞지 않고 '재작업 작업지시'를 새로 만들어 계보와 원가를 분리하는 것을 권장합니다."
  );
}

// ======================================================================
section("07", "LOT 추적 · 출하", "LOT 상태 전이, 계보 기반 정·역방향 추적, 제품 출하");

// 22. LOT states
{
  const s = content("LOT 상태 전이", "07 LOT 추적 · 출하");
  const bw = 1.9, bh = 0.85;
  const Pn = { x: DX + 0.1, y: TOP + 0.45 }, Av = { x: DX + 3.2, y: TOP + 0.45 }, Cn = { x: DX + 6.3, y: TOP + 0.45 };
  const Hd = { x: DX + 2.4, y: TOP + 2.45 }, Sh = { x: DX + 6.3, y: TOP + 2.45 };
  const Sc = { x: DX + 0.1, y: TOP + 4.35 }, Rt = { x: DX + 3.2, y: TOP + 4.35 };
  node(s, "검사대기", "PENDING_QC", Pn.x, Pn.y, bw, bh, "warn", { tsize: 14, dsize: 9.5 });
  node(s, "가용", "AVAILABLE", Av.x, Av.y, bw, bh, "ok", { tsize: 14, dsize: 9.5 });
  node(s, "소진", "CONSUMED", Cn.x, Cn.y, bw, bh, "end", { tsize: 14, dsize: 9.5 });
  node(s, "보류", "ON_HOLD", Hd.x, Hd.y, bw, bh, "ng", { tsize: 14, dsize: 9.5 });
  node(s, "출하", "SHIPPED", Sh.x, Sh.y, bw, bh, "end", { tsize: 14, dsize: 9.5 });
  node(s, "폐기", "SCRAPPED", Sc.x, Sc.y, bw, bh, "end", { tsize: 14, dsize: 9.5 });
  node(s, "반품", "RETURNED", Rt.x, Rt.y, bw, bh, "end", { tsize: 14, dsize: 9.5 });
  const my = (n) => n.y + bh / 2;
  line(s, Pn.x + bw, my(Pn), Av.x, my(Av), { color: C.accent6 }); label(s, "합격", Pn.x + bw, my(Pn) - 0.3, Av.x - Pn.x - bw, { color: C.accent6 });
  line(s, Av.x + bw, my(Av), Cn.x, my(Cn)); label(s, "투입 완료", Av.x + bw, my(Av) - 0.3, Cn.x - Av.x - bw);
  path_(s, [[Av.x + bw - 0.3, Av.y + bh], [Av.x + bw - 0.3, my(Sh)], [Sh.x, my(Sh)]]); label(s, "출하 확정", Av.x + bw - 0.25, my(Sh) - 0.3, 1.2, { align: "left" });
  path_(s, [[Pn.x + bw / 2, Pn.y + bh], [Pn.x + bw / 2, my(Hd)], [Hd.x, my(Hd)]], { color: C.accent4 }); label(s, "불합격", Pn.x + bw / 2 + 0.05, my(Hd) - 0.3, 1.0, { color: C.accent4, align: "left" });
  line(s, Av.x + 0.95, Av.y + bh, Av.x + 0.95, Hd.y, { color: C.accent4 }); label(s, "보류 지정", Av.x + 1.0, Av.y + bh + 0.35, 1.0, { color: C.accent4, align: "left" });
  line(s, Av.x + 0.35, Hd.y, Av.x + 0.35, Av.y + bh, { color: C.accent6 }); label(s, "해제·특채", Av.x - 0.7, Av.y + bh + 0.35, 1.0, { color: C.accent6, align: "right" });
  path_(s, [[Hd.x + 0.4, Hd.y + bh], [Hd.x + 0.4, Sc.y - 0.3], [Sc.x + bw / 2, Sc.y - 0.3], [Sc.x + bw / 2, Sc.y]]); label(s, "폐기", Sc.x + bw / 2 + 0.05, Sc.y - 0.6, 1.0, { align: "left" });
  line(s, Rt.x + 0.6, Hd.y + bh, Rt.x + 0.6, Rt.y); label(s, "반품", Rt.x + 0.65, Hd.y + bh + 0.3, 0.8, { align: "left" });
  marker(s, 1, Av.x - 0.12, Av.y - 0.14, 0.26);
  marker(s, 2, Av.x + bw - 0.14, Av.y - 0.14, 0.26);
  marker(s, 3, Hd.x - 0.12, Hd.y - 0.14, 0.26);
  marker(s, 4, Cn.x + bw - 0.14, Cn.y - 0.14, 0.26);
  txt(s, "회색 상자 = 종료 상태 (수량 0)", DX + 5.6, TOP + 4.55, 2.8, 0.4, { size: 11, color: C.accent5 });
  panel(s, [
    ["업무가 상태를 바꿈", "LOT 상태는 사용자가 직접 바꾸지 않습니다. 검사 판정·투입·출하 같은 업무 이벤트가 바꿉니다."],
    ["가용만 사용", "가용 LOT만 투입·출하할 수 있고, 시스템이 스캔 시점에 막습니다."],
    ["보류", "품질 이슈나 클레임 조사 중 사용을 멈춥니다. 해제할 때는 사유를 남깁니다."],
    ["종료 상태", "소진·출하·폐기·반품은 종료 상태이고, 수량이 0이 되면 자동으로 전환됩니다."],
    ["분할·병합", "일부 출하(분할)와 소량 통합(병합)은 계보에 부모-자식 관계로 기록합니다."],
  ]);
  s.addNotes(
    "LOT은 7개 상태를 가집니다. 시작 상태는 검사 대상이면 '검사대기', 아니면 '가용'입니다.\n" +
    "부분 수량 처리: 100개 LOT 중 30개만 투입하면 LOT은 '가용' 70개로 남습니다. 상태는 LOT 단위, 수량은 재고 단위로 관리하고, 필요하면 재고 테이블에 상태별 수량을 둡니다.\n" +
    "보류는 품질만의 기능이 아닙니다. 고객 클레임이 들어오면 역추적으로 찾은 관련 LOT 전체를 일괄 보류해 출하를 막는 데 씁니다.\n" +
    "LOT 분할(예: 1000개 LOT에서 200개를 다른 로케이션으로 이동하며 새 LOT 번호 부여)과 병합은 계보 테이블에 같은 방식으로 기록해야 추적이 끊기지 않습니다.\n" +
    "상태 전이 규칙은 코어에서 강제합니다. 고객사별로 상태를 추가해야 하면(예: '재작업 대기') 상태 코드 확장 메커니즘으로 처리합니다."
  );
}

// 23. Genealogy
{
  const s = content("LOT 계보와 정방향 · 역방향 추적", "07 LOT 추적 · 출하");
  const bw = 1.75, bh = 0.72;
  const colX = [DX, DX + 2.2, DX + 4.4, DX + 6.6];
  ["원자재 LOT", "반제품 LOT", "제품 LOT", "출하"].forEach((t, i) => txt(s, t, colX[i], TOP, bw, 0.3, { size: 12, bold: true, color: C.accent5, align: "center" }));
  const r1 = { x: colX[0], y: TOP + 0.4 }, r2 = { x: colX[0], y: TOP + 1.3 }, r3 = { x: colX[0], y: TOP + 2.45 };
  const sa = { x: colX[1], y: TOP + 0.85 };
  const f1 = { x: colX[2], y: TOP + 0.85 }, f2 = { x: colX[2], y: TOP + 2.0 };
  const s1 = { x: colX[3], y: TOP + 0.85 }, s2 = { x: colX[3], y: TOP + 2.0 };
  node(s, "RM-01", "L261101-01", r1.x, r1.y, bw, bh, "soft");
  node(s, "RM-02", "L261102-03", r2.x, r2.y, bw, bh, "ng");
  node(s, "RM-03", "L261105-02", r3.x, r3.y, bw, bh, "soft");
  node(s, "SA-10", "S261110-01", sa.x, sa.y, bw, bh, "task");
  node(s, "FG-100", "P261112-01", f1.x, f1.y, bw, bh, "key");
  node(s, "FG-100", "P261112-02", f2.x, f2.y, bw, bh, "key");
  node(s, "SH-0451", "고객 A", s1.x, s1.y, bw, bh, "task");
  node(s, "SH-0457", "고객 B", s2.x, s2.y, bw, bh, "task");
  const R = (n) => [n.x + bw, n.y + bh / 2], L = (n, dy = 0) => [n.x, n.y + bh / 2 + dy];
  [[r1, sa, -0.15], [r2, sa, 0.15]].forEach(([a, b, dy]) => line(s, ...R(a), ...L(b, dy), { width: 1.25 }));
  [[sa, f1, 0], [sa, f2, -0.15], [r3, f2, 0.15]].forEach(([a, b, dy]) => line(s, ...R(a), ...L(b, dy), { width: 1.25 }));
  path_(s, [R(r3), [r3.x + bw + 0.25, r3.y + bh / 2], [r3.x + bw + 0.25, TOP + 0.6], [f1.x + 0.3, TOP + 0.6], [f1.x + 0.3, f1.y]], { width: 1.25 });
  line(s, ...R(f1), ...L(s1), { width: 1.25 });
  line(s, ...R(f2), ...L(s2), { width: 1.25 });
  marker(s, 1, sa.x + bw - 0.14, sa.y + bh - 0.12, 0.26);
  // trace boxes
  const ty = TOP + 3.45, tw = 4.1, th = 1.95;
  s.addShape(SH.ROUNDED_RECTANGLE, { x: DX, y: ty, w: tw, h: th, fill: { color: C.background2 }, line: { color: C.accent1, width: 1.25 }, rectRadius: 0.08, objectName: "backward trace" });
  txt(s, "◀ 역방향 추적 (Backward)", DX + 0.2, ty + 0.15, tw - 0.4, 0.35, { size: 14, bold: true, color: C.accent1 });
  txt(s, "고객 B 클레임 → 제품 LOT P261112-02 → 사용된 반제품 S261110-01, 원자재 RM-03 → 원자재 RM-01, RM-02 → 공급사 LOT까지 확인", DX + 0.2, ty + 0.6, tw - 0.4, 1.3, { size: 12 });
  s.addShape(SH.ROUNDED_RECTANGLE, { x: DX + 4.3, y: ty, w: tw, h: th, fill: { color: C.background2 }, line: { color: C.accent4, width: 1.25 }, rectRadius: 0.08, objectName: "forward trace" });
  txt(s, "정방향 추적 (Forward) ▶", DX + 4.5, ty + 0.15, tw - 0.4, 0.35, { size: 14, bold: true, color: C.accent4 });
  txt(s, "불량 원자재 RM-02 L261102-03 → 반제품 S261110-01 → 제품 P261112-01, -02 → 출하처 고객 A, B → 회수 범위 결정과 재고 LOT 일괄 보류", DX + 4.5, ty + 0.6, tw - 0.4, 1.3, { size: 12 });
  marker(s, 2, DX - 0.1, ty - 0.12, 0.26);
  marker(s, 3, DX + 4.2, ty - 0.12, 0.26);
  panel(s, [
    ["계보는 자동 생성", "실적 등록 때 투입 LOT과 산출 LOT의 관계가 저장됩니다. 따로 입력하지 않습니다."],
    ["역방향 추적", "제품에서 원자재·공급사 LOT까지 거슬러 올라가 원인을 찾습니다."],
    ["정방향 추적", "문제 원자재가 들어간 제품과 출하처를 찾아 회수 범위를 정합니다."],
    ["함께 보여줄 정보", "검사 결과, 작업자, 설비, 작업 시각을 추적 결과와 같이 표시합니다."],
    ["성능 목표", "다단계 재귀 조회로 수 초 안에 결과를 내도록 인덱스를 설계합니다."],
  ]);
  s.addNotes(
    "계보(Genealogy)는 '어떤 LOT이 어떤 LOT으로 만들어졌는가'를 기록한 관계 데이터입니다. 테이블 구조는 (부모 LOT, 자식 LOT, 수량, 근거 실적 ID, 관계 유형: 투입/분할/병합)입니다.\n" +
    "예시에서 원자재 RM-02의 LOT L261102-03에 불량이 발견됐다고 가정하면, 정방향 추적으로 반제품 S261110-01 → 제품 P261112-01·02 → 고객 A·B 출하까지 찾아 회수 범위를 정합니다.\n" +
    "반대로 고객 B가 클레임을 제기하면 역방향 추적으로 원자재 3종의 LOT과 각 공급사 LOT까지 찾아 원인 조사를 시작합니다.\n" +
    "구현: MariaDB의 재귀 CTE(WITH RECURSIVE, 10.2.2 이상)로 다단계 탐색이 가능합니다. 순환 참조 방지와 깊이 제한을 둡니다.\n" +
    "식품·의약품·자동차 고객사는 법규·인증상 추적성이 필수이므로, 이 기능이 패키지의 핵심 판매 포인트가 됩니다."
  );
}

// 24. Finished goods & shipping
{
  const s = content("제품 입고 · 출하검사 · 출하 흐름", "07 LOT 추적 · 출하");
  const bw = 1.8, bh = 1.0, gap = (DW - 4 * bw) / 3;
  const X = (i) => DX + i * (bw + gap);
  const y1 = TOP + 0.3, y2 = TOP + 2.2;
  const N = [
    [X(0), y1, "최종 공정 실적", "생산입고 PRD", "key"],
    [X(1), y1, "제품 LOT 생성", "검사대기", "sys"],
    [X(2), y1, "출하검사", "판정", "warn"],
    [X(3), y1, "제품 창고", "가용", "ok"],
    [X(3), y2, "출하 지시", "수동·ERP 수주", "task"],
    [X(2), y2, "피킹", "LOT 스캔·FIFO", "task"],
    [X(1), y2, "출하 확정", "SHP·출하 이력", "key"],
  ];
  N.forEach(([x, y, t, d, st], i) => { node(s, t, d, x, y, bw, bh, st); marker(s, i + 1, x - 0.12, y - 0.14, 0.26); });
  for (let i = 0; i < 3; i++) line(s, X(i) + bw, y1 + bh / 2, X(i + 1), y1 + bh / 2);
  line(s, X(3) + bw / 2, y1 + bh, X(3) + bw / 2, y2);
  line(s, X(3), y2 + bh / 2, X(2) + bw, y2 + bh / 2);
  line(s, X(2), y2 + bh / 2, X(1) + bw, y2 + bh / 2);
  // fail branch
  line(s, X(2) + bw / 2, y1 + bh, X(2) + bw / 2, y1 + bh + 0.45, { color: C.accent4 });
  label(s, "불합격 → 보류 · 재작업", X(2) + bw / 2 + 0.05, y1 + bh + 0.08, 2.0, { color: C.accent4, align: "left" });
  box(s, [{ text: "출하 이력  ", options: { bold: true } }, { text: "출하번호 · 고객 · 제품 LOT · 수량 · 출하일 → 정방향 추적의 끝점이자 고객별 품질 이력의 원천" }],
    DX, TOP + 3.75, DW, 0.7, "warn", { size: 12, align: "left", margin: 10 });
  box(s, [{ text: "출력물 (고객사별 양식)  ", options: { bold: true } }, { text: "제품 라벨 · 출하 라벨 · 거래명세서 · 검사성적서 · 출력 언어 선택 가능" }],
    DX, TOP + 4.6, DW, 0.7, "soft", { size: 12, align: "left", margin: 10 });
  panel(s, [
    ["최종 공정 실적 = 생산입고", "별도로 입고 등록을 하지 않습니다."],
    ["제품 LOT", "출하검사 대상만 검사대기가 되고, 무검사 품목은 바로 가용입니다."],
    ["출하검사", "공통 검사 엔진을 사용합니다. 불합격이면 보류 후 재작업이나 폐기합니다."],
    ["가용 재고", "제품 창고에 가용 상태로 보관하고 출하 지시를 기다립니다."],
    ["출하 지시", "ERP 수주·출하 요청을 연동하거나 수동으로 등록합니다."],
    ["피킹 검증", "LOT 스캔으로 지시 품목·가용 상태·선입선출을 확인합니다."],
    ["출하 확정", "SHP 트랜잭션과 출하 이력이 고객별 LOT 추적을 완성합니다."],
  ], { pt: 11.5 });
  s.addNotes(
    "최종 공정에서 실적을 등록하면 제품 LOT이 생성되면서 생산입고가 완료됩니다. 고객사에 따라 '포장 공정'을 최종 공정으로 두고 포장 단위로 제품 LOT을 만들기도 합니다.\n" +
    "출하 단계는 코어에서 최소 기능만 제공합니다(지시, 피킹, 확정). 배차·운송 관리나 고객사 포털 연동은 확장 영역입니다.\n" +
    "피킹 시 선입선출(FIFO)이나 유효기간 임박 순서(FEFO)를 어떻게 강제할지는 품목별 설정으로 둡니다.\n" +
    "출력물(라벨, 거래명세서, 성적서)은 고객사마다 가장 많이 바뀌는 부분입니다. 코드가 아닌 템플릿 파일로 관리하고, 템플릿 엔진으로 출력하는 구조를 권장합니다."
  );
}

// ======================================================================
section("08", "확장 설계 · 결정 사항", "코어를 고치지 않고 고객사별로 확장하는 방법\n다음 설계 단계로 가기 전에 정해야 할 것");

// 26. Domain events
{
  const s = content("확장 포인트: 코어가 발행하는 도메인 이벤트", "08 확장 설계 · 결정 사항");
  table(s, [
    ["이벤트", "발생 시점", "확장 활용 예"],
    ["MaterialReceived", "원자재 입고 등록", "ERP 입고 전송, 수입검사 의뢰"],
    ["LotCreated", "LOT 생성", "고객사별 라벨 양식 출력"],
    ["InspectionJudged", "검사 판정 확정", "LOT 상태 변경, SPC 적재, 알림"],
    ["WorkOrderReleased", "작업지시 확정", "현장 전광판, 자재 불출 요청"],
    ["OperationStarted", "작업 시작", "설비 데이터 수집 시작"],
    ["ProductionReported", "생산실적 등록", "ERP 실적 전송, 공정검사, OEE"],
    ["LotStatusChanged", "LOT 상태 변경", "보류 알림, 품질 대시보드"],
    ["Shipped", "출하 확정", "ERP 매출 연동, 성적서 발행"],
  ], DX, TOP, [2.5, 2.2, 3.7], { size: 12, hsize: 13, rowH: 0.52, boldFirst: true, name: "domain events" });
  panel(s, [
    ["코어는 발행만", "고객사별 로직은 이벤트 구독자(플러그인)로 구현해 코어 코드를 고치지 않습니다."],
    ["공통 페이로드", "tenant_id, site_id, 발생 시각(UTC), 사용자, 대상 ID를 항상 포함합니다."],
    ["동기 확장점", "투입 검증, 채번 규칙, 라벨 양식은 교체할 수 있는 인터페이스로 둡니다."],
    ["모듈 간 연결", "설비·SPC·APS 같은 부가 모듈도 같은 이벤트로 연결해 결합도를 낮춥니다."],
    ["커스터마이징 3단계", "설정 → 확장 속성·템플릿 → 플러그인 순으로 시도하고, 코어 수정은 마지막입니다."],
  ]);
  s.addNotes(
    "여러 고객사에 적용하는 패키지에서 가장 중요한 원칙은 '고객사별 코어 수정(포크) 금지'입니다. 그래야 코어를 업그레이드할 때 모든 고객사가 함께 혜택을 받습니다.\n" +
    "이를 위해 확장 수단을 세 단계로 준비합니다.\n" +
    "1단계 설정: 채번 규칙, 검증 규칙 켜기·끄기, 자동 완료 여부, 화면 필드 표시 여부.\n" +
    "2단계 확장 속성·템플릿: 고객사 추가 필드는 JSON 확장 속성으로, 라벨·성적서는 템플릿 파일로 처리합니다.\n" +
    "3단계 플러그인: 표의 도메인 이벤트를 구독하는 비동기 확장(ERP 전송, 알림)과, 검증·채번 같은 동기 확장 인터페이스.\n" +
    "이벤트 이름과 페이로드는 한 번 공개하면 바꾸기 어려우므로 버전을 붙여 관리합니다(예: ProductionReported.v1)."
  );
}

// 27. Open decisions
{
  const s = content("결정 필요 사항: 상세 설계 전에 확정할 7가지", "08 확장 설계 · 결정 사항");
  table(s, [
    ["#", "결정 항목", "선택지", "권장안"],
    ["1", "공정·라우팅 범위", "단일 공정 / 다공정", "다공정 지원 (단일 공정은 1단계 라우팅)"],
    ["2", "자재 투입 방식", "LOT 스캔 투입 / 백플러시", "둘 다 지원, 품목별 설정"],
    ["3", "LOT 생성 단위", "입고 건별 / 포장 단위 / 작업지시별", "채번·생성 단위를 설정으로"],
    ["4", "공정 간 재공품 관리", "반제품 LOT / 공정 진행 상태만", "반제품 품목이 있으면 LOT, 없으면 공정 상태"],
    ["5", "불량품 재고 처리", "즉시 폐기 / 불량 창고 이동", "불량 창고 이동 후 폐기·재작업 판정"],
    ["6", "지원 언어", "ko·en / + vi·zh 등", "ko·en 기본, 언어 리소스로 추가"],
    ["7", "품목 마스터 범위", "테넌트 공통 / 사이트별", "테넌트 공통 + 품목-사이트 설정"],
  ], 0.5, TOP, [0.5, 2.7, 4.2, 4.93], { size: 13, hsize: 13, rowH: 0.7, name: "open decisions" });
  s.addNotes(
    "이 7가지는 ERD 구조에 직접 영향을 주므로 상세 설계 전에 확정해야 합니다. 권장안은 '여러 고객사 적용'을 기준으로 가장 유연한 쪽을 골랐습니다.\n" +
    "1 라우팅: 다공정을 지원하면 단일 공정도 자연히 지원됩니다. 반대로 단일 공정으로 시작하면 나중에 구조를 바꾸기 어렵습니다.\n" +
    "2 투입 방식: 고가 원자재는 스캔 투입, 볼트·도료 같은 소모성 자재는 백플러시가 현실적입니다.\n" +
    "3 LOT 생성 단위: 업종별 차이가 가장 큰 부분입니다. 식품은 생산일·배치 단위, 전자는 릴·박스 단위가 일반적입니다.\n" +
    "4 재공품: 공정마다 품목 코드를 만들면 기준정보가 늘어나므로, 추적이 필요한 지점만 반제품 품목으로 정의하는 것을 권장합니다.\n" +
    "5~7은 권장안 그대로 진행해도 무리가 없는 항목입니다."
  );
}

// 28. Next steps
{
  const s = content("다음 단계: 흐름도에서 코드까지", "08 확장 설계 · 결정 사항");
  const steps = [
    ["흐름도 검토", "결정 사항 7가지 확정, 누락 흐름 보완"],
    ["ERD 설계", "핵심 엔티티·관계, tenant·site 키, 다국어 테이블"],
    ["상태·이벤트 명세", "작업지시·LOT·검사 상태표, 이벤트 페이로드"],
    ["API·화면 목록", "관리자 웹 화면, 현장 단말 화면, 외부 API"],
    ["골격 + MVP", "기준정보 → 작업지시 → 실적 → LOT 추적이 도는 최소 제품"],
  ];
  const w = 2.25, gap = (12.33 - 5 * w) / 4, y = TOP + 1.2;
  line(s, 0.5 + 0.4, y + 0.4, 0.5 + 12.33 - 0.4, y + 0.4, { arrow: false, color: C.background2, width: 3 });
  steps.forEach(([t, d], i) => {
    const x = 0.5 + i * (w + gap);
    s.addText(String(i + 1), { shape: SH.OVAL, x: x + w / 2 - 0.4, y, w: 0.8, h: 0.8, fill: { color: i === 0 ? C.accent2 : C.text2 }, line: { color: C.background1, width: 2 }, fontFace: F, fontSize: 22, bold: true, color: i === 0 ? C.text1 : C.background1, align: "center", valign: "middle", margin: 0, objectName: `step ${i + 1}` });
    txt(s, t, x, y + 1.05, w, 0.4, { size: 15, bold: true, color: C.text2, align: "center" });
    txt(s, d, x + 0.1, y + 1.5, w - 0.2, 1.2, { size: 12, align: "center" });
  });
  box(s, [{ text: "지금 할 일  ", options: { bold: true, color: C.accent2 } }, { text: "이 문서의 '결정 필요 사항' 7가지에 대한 의견을 주시면, 확정안을 반영해 ERD 설계로 넘어갑니다." }],
    0.5, TOP + 4.6, 12.33, 0.7, "key", { size: 14, align: "left", margin: 12 });
  s.addNotes(
    "흐름도를 확정한 뒤 진행할 5단계입니다.\n" +
    "1 흐름도 검토: 결정 사항 7가지를 확정하고, 실제 고객사 현장 사례 1~2개에 흐름을 대입해 빠진 부분을 찾습니다.\n" +
    "2 ERD: 이 흐름도의 명사(품목, LOT, 작업지시 등)가 엔티티, 동사(입고, 투입, 판정)가 트랜잭션이 됩니다.\n" +
    "3 상태·이벤트 명세: 상태 전이표와 이벤트 페이로드를 문서로 고정합니다. 확장 모듈 개발의 계약서 역할을 합니다.\n" +
    "4 API·화면 목록: 관리자용 웹과 현장 단말 화면을 구분합니다.\n" +
    "5 MVP: 기준정보 → 작업지시 → 실적 → LOT 추적의 한 바퀴가 도는 최소 제품을 만들고, 품질검사와 출하를 붙입니다."
  );
}

(async () => {
  await pres.writeFile({ fileName: OUT });
  await applyTheme(OUT, THEME);
  console.log("wrote", OUT);
})();
