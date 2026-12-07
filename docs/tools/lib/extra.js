// ======================================================================
// Process-flow deck: extra helpers
STY.evt = () => ({ fill: { color: C.background1 }, line: { color: C.accent2, width: 1.75, dashType: "dash" }, color: C.text1 });
const TYPE = { io: "key", proc: "task", db: "sys", dec: "warn", evt: "evt", err: "ng", ok: "ok", note: "soft" };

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


function card(s, x, y, w, h, fill = C.background2) {
  s.addShape(SH.ROUNDED_RECTANGLE, { x, y, w, h, fill: { color: fill }, line: { color: fill }, rectRadius: 0.08, objectName: "card" });
}
function num(s, n, x, y, d = 0.5, col = C.text2, tc = C.background1, size = 15) {
  s.addText(String(n), { shape: SH.OVAL, x, y, w: d, h: d, fill: { color: col }, line: { color: col }, fontFace: F, fontSize: size, bold: true, color: tc, align: "center", valign: "middle", margin: 0, objectName: `num ${n}` });
}
// decision table: rows [item, options]
function dtable(s, title, rows, x, y, w, o = {}) {
  txt(s, title, x, y, w, 0.4, { size: 15, bold: true, color: C.text2, valign: "middle" });
  const data = [["", o.h1 || "고려 항목", o.h2 || "선택지"], ...rows.map(([a, b], i) => [o.ids ? o.ids[i] : String(i + 1), a, b])];
  const iw = o.iw || 0.4, aw = o.aw || (w - iw) * 0.42;
  const head = data[0].map((t) => ({ text: t, options: { bold: true, color: C.background1, fill: { color: C.text2 }, fontSize: 12 } }));
  const body = data.slice(1).map((r, ri) => r.map((t, ci) => ({ text: t, options: { color: ci === 0 ? C.accent5 : C.text1, bold: ci === 1, fill: { color: ri % 2 ? C.background1 : C.background2 }, fontSize: o.size || 11.5, align: ci === 0 ? "center" : "left" } })));
  s.addTable([head, ...body], { x, y: y + 0.45, w, colW: [iw, aw, w - iw - aw], fontFace: F, rowH: o.rowH || 0.52, valign: "middle", border: { type: "solid", pt: 0.5, color: "CBD5E1" }, margin: 0.06, objectName: `table ${title}` });
}
// document set map; cur = 1..5
const DOCSET = [
  ["01", "개발범위 정의서", "기능 범위 · 단계 · 고려 사항", "01_개발범위"],
  ["02", "전체 업무흐름도", "입고부터 출하까지 업무 흐름", "02_업무흐름"],
  ["03", "전체 운영명세서", "전체 구조 · 공통 규칙 · 파트 연결", "03_전체명세"],
  ["04", "파트별 처리흐름도", "기능별 처리 순서 · 분기 · 데이터", "04_처리흐름"],
  ["05", "파트별 운영명세서", "파트별 데이터 · 기능 · 규칙 · API", "05_파트명세"],
];
function docSetSlide(sectionTitle, cur) {
  const s = content("문서 체계와 이 문서의 위치", sectionTitle);
  const w = (12.33 - 4 * 0.15) / 5;
  DOCSET.forEach(([n, t, d, dir], i) => {
    const x = 0.5 + i * (w + 0.15), on = i + 1 === cur;
    s.addShape(SH.ROUNDED_RECTANGLE, { x, y: TOP, w, h: 2.6, fill: { color: on ? C.accent2 : C.background2 }, line: { color: on ? C.accent2 : C.background2 }, rectRadius: 0.08, objectName: `doc ${n}` });
    txt(s, n, x + 0.2, TOP + 0.15, 1.0, 0.55, { size: 26, bold: true, color: on ? C.text1 : C.accent2 });
    txt(s, t, x + 0.2, TOP + 0.8, w - 0.3, 0.4, { size: 15, bold: true, color: C.text2 });
    txt(s, d, x + 0.2, TOP + 1.3, w - 0.35, 0.7, { size: 11.5 });
    txt(s, "docs/" + dir, x + 0.2, TOP + 2.1, w - 0.3, 0.3, { size: 9.5, color: C.accent5 });
    if (i < 4) line(s, x + w + 0.01, TOP + 1.3, x + w + 0.14, TOP + 1.3, { color: C.text2 });
  });
  box(s, [{ text: "PPT  ", options: { bold: true, color: C.accent2 } }, { text: "사람이 검토·공유하는 자료 (01~05 각 1개)" }], 0.5, TOP + 2.9, 6.05, 0.6, "key", { size: 12.5, align: "left", margin: 12 });
  box(s, [{ text: "Markdown  ", options: { bold: true, color: C.accent2 } }, { text: "계속 보완하는 원본 · 프로그램 소스 생성 기준" }], 6.78, TOP + 2.9, 6.05, 0.6, "key", { size: 12.5, align: "left", margin: 12 });
  const P = [["PLT", "플랫폼 공통"], ["MD", "기준정보"], ["UNIT", "단위"], ["INV", "재고·출하"], ["LOT", "LOT·추적"], ["WO", "작업지시"], ["PRD", "생산실적"], ["QC", "품질검사"], ["IF", "연동·출력"]];
  txt(s, "04 · 05 문서의 9개 파트", 0.5, TOP + 3.75, 6, 0.35, { size: 13, bold: true, color: C.text2 });
  P.forEach(([c, n], i) => {
    const x = 0.5 + i * 1.37;
    box(s, [{ text: c, options: { bold: true, fontSize: 13, breakLine: true } }, { text: n, options: { fontSize: 10.5 } }], x, TOP + 4.15, 1.27, 0.8, cur >= 4 ? "warn" : "soft", { margin: 2 });
  });
  txt(s, "코드 생성 가이드: docs/dev/코드생성_가이드.md · 전체 DB 스키마: docs/dev/schema.sql", 0.5, TOP + 5.1, 12.33, 0.3, { size: 11, color: C.accent5 });
  s.addNotes("MES 문서는 01~05 다섯 종류이며 각각 PPT(검토·공유용)와 Markdown(원본, 프로그램 소스 생성 기준)으로 관리합니다. 04 처리흐름도와 05 운영명세서는 9개 파트로 나뉩니다. 노란색이 지금 보고 있는 문서입니다.");
  return s;
}

// 확장 모듈 명칭 설명 슬라이드 2장 (01·02·03 공통)
function extGlossary(sec) {
{
  const s = content("확장 모듈 명칭 (1/2): 대표 6가지", sec);
  const M = [
    ["설비 · OEE", "Overall Equipment Effectiveness (설비종합효율)", "설비 가동·비가동을 기록하고 가용률 × 성능 × 품질로 설비 효율을 계산합니다. 정지 원인도 분석합니다.", "2차"],
    ["SPC", "Statistical Process Control (통계적 공정 관리)", "검사 측정값을 관리도로 보며 불량이 나기 전에 이상 징후를 찾습니다. 공정 능력 지수(Cp·Cpk)도 계산합니다.", "2차"],
    ["APS 스케줄링", "Advanced Planning and Scheduling (고급 계획·일정)", "설비 능력·납기·준비 시간을 함께 고려해 작업 순서를 자동으로 편성합니다. 1차는 사람이 순서를 정합니다.", "3차"],
    ["금형 · 치공구", "금형, 치공구 (작업을 고정·보조하는 도구)", "금형·도구별 사용 횟수(타수)를 누적하고 교체·수리 시기를 알려줍니다.", "3차"],
    ["ERP · PLC 연동", "ERP 경영 시스템 / PLC 설비 제어용 컴퓨터", "ERP는 작업지시·품목을 받고 실적·재고를 보냅니다. PLC는 설비에서 수량·상태를 사람 입력 없이 자동 수집합니다.", "ERP 2차 · PLC 3차"],
    ["AI 분석", "인공지능 기반 분석", "쌓인 데이터로 불량 원인과 예측을 분석합니다. 데이터가 충분히 쌓인 뒤에 의미가 있습니다.", "3차"],
  ];
  M.forEach(([t, full, d, st], i) => {
    const x = 0.5 + (i % 3) * 4.18, y = TOP + Math.floor(i / 3) * 2.75;
    card(s, x, y, 3.97, 2.55);
    num(s, i + 1, x + 0.2, y + 0.2, 0.5);
    txt(s, t, x + 0.85, y + 0.2, 3.0, 0.5, { size: 16, bold: true, color: C.text2, valign: "middle" });
    txt(s, full, x + 0.25, y + 0.85, 3.5, 0.5, { size: 10.5, color: C.accent1, bold: true });
    txt(s, d, x + 0.25, y + 1.4, 3.5, 0.85, { size: 11.5 });
    txt(s, st, x + 0.25, y + 2.2, 3.5, 0.28, { size: 10.5, bold: true, color: C.accent5 });
  });
  s.addNotes("확장 모듈은 1차(Core)를 고치지 않고 이벤트와 설정으로 붙이는 기능입니다. 02 전체 업무흐름도 개요에 표시한 대표 6가지입니다.");
}
{
  const s = content("확장 모듈 명칭 (2/2): 2차 · 3차 확장 항목", sec);
  txt(s, "2차 표준 확장", 0.5, TOP, 6, 0.35, { size: 14, bold: true, color: C.accent1 });
  table(s, [["명칭", "설명"],
    ["비가동 사유 · 분석", "설비가 멈춘 이유를 버튼으로 입력·집계 (OEE의 재료)"],
    ["예방보전 (PM)", "고장 전에 정해진 주기로 점검·정비"],
    ["고장 · 수리 이력", "고장 접수, 수리 내용, 걸린 시간 기록"],
    ["이상 알람", "관리 한계 이탈 시 화면·메일·메신저 알림"],
    ["초 · 중 · 종물 검사", "작업 시작·중간·종료 시점 확인 검사"],
    ["검사성적서", "고객 제출용 검사 결과 문서 출력"],
    ["대시보드 · 전광판 · KPI", "목표 대비 실적, 핵심 지표 보고"],
    ["ERP 표준 어댑터", "ERP 종류별 형식 변환 부품"],
    ["저울 · 계측기 · 재고 실사", "자동 입력 / 스캔으로 실제 재고 확인"],
    ["박스 번호 · 외주 가공 · 알림 센터", "포장 단위 추적 / 외주 재고 / 알림 통합"],
  ], 0.5, TOP + 0.4, [2.4, 3.65], { size: 10.5, hsize: 11.5, rowH: 0.47, boldFirst: true, name: "ext 2nd" });
  txt(s, "3차 선택 확장", 6.78, TOP, 6, 0.35, { size: 14, bold: true, color: C.accent5 });
  table(s, [["명칭", "설명"],
    ["설비 인터록", "이상 시 설비를 자동으로 멈춤 (PLC 연동 필요)"],
    ["엣지 게이트웨이", "여러 설비 데이터를 모아 MES로 보내는 중계 장치"],
    ["시리얼(개체) 추적", "제품 한 개 한 개에 번호를 붙여 추적"],
    ["예지보전", "센서 데이터로 고장을 미리 예측 (예방보전은 주기 기준)"],
    ["클레임 · 8D", "고객 클레임 이력, 8단계 문제 해결 보고"],
    ["측정기 자동 연동 · MSA", "측정값 자동 입력 / 측정기 정확도 검증"],
    ["AQL 샘플링", "몇 개를 뽑아 검사할지 정하는 통계 기준표"],
    ["창고 고급 기능", "보관 위치 추천, 피킹 경로 최적화"],
    ["사용자 정의 리포트 · SSO", "고객사 보고서 직접 작성 / 통합 로그인"],
  ], 6.78, TOP + 0.4, [2.4, 3.65], { size: 10.5, hsize: 11.5, rowH: 0.47, boldFirst: true, name: "ext 3rd" });
  s.addNotes("2차는 대부분의 고객사가 선택하는 표준 확장, 3차는 특정 설비·업종·고객에만 필요한 선택 확장입니다. 전체 설명은 01 개발범위 정의서 10.2절에 있습니다.");
}
}
