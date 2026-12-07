// 05 파트별 운영명세서 — docs/tools/parts/{PART}.json 요약으로 생성
pres.title = "MES 파트별 운영명세서";
const _fs = require("fs"), _path = require("path");
const PART_ORDER = ["PLT", "MD", "UNIT", "INV", "LOT", "WO", "PRD", "QC", "IF"];
const PARTS_DIR = process.env.PARTS_JSON || _path.join(process.cwd(), "parts");
const PJ = PART_ORDER.map((p) => JSON.parse(_fs.readFileSync(_path.join(PARTS_DIR, p + ".json"), "utf8")));
const STAGE = { C: ["1차", "key"], S: ["2차", "task"], A: ["3차", "soft"] };
const SPECFILE = { PLT: "SPEC-PLT_플랫폼공통", MD: "SPEC-MD_기준정보", UNIT: "SPEC-UNIT_단위", INV: "SPEC-INV_재고출하", LOT: "SPEC-LOT_LOT추적", WO: "SPEC-WO_작업지시", PRD: "SPEC-PRD_생산실적", QC: "SPEC-QC_품질검사", IF: "SPEC-IF_연동출력" };
function cut(s, n) { s = String(s || ""); return s.length > n ? s.slice(0, n - 1) + "…" : s; }
function rowsTable(s, head, rows, x, y, colW, o = {}) {
  if (!rows.length) return;
  table(s, [head, ...rows], x, y, colW, { size: o.size || 11, hsize: 12, rowH: o.rowH || 0.4, boldFirst: o.boldFirst !== false, name: o.name || head[0] });
}

// Title
pres.addSection({ title: "표지·개요" });
{
  const s = pres.addSlide({ masterName: "TITLE", sectionTitle: "표지·개요" });
  s.addText("MES 파트별 운영명세서", { placeholder: "title" });
  s.addText("9개 파트의 목적 · 데이터 · 기능 · 상태 · 업무 규칙 · 설정 · 이벤트 · 화면\n상세(DDL · API · 검증 순서 · 테스트)는 파트별 Markdown 원본에 있습니다", { placeholder: "sub" });
  s.addText(`${DOCNO} ${DOCNAME} · v${VERSION} · ${DOCDATE}`, { placeholder: "meta" });
  s.addNotes("파트별 운영명세서의 요약본입니다. 원본은 docs/05_파트명세/SPEC-{파트}.md이며, 코드 생성에 필요한 DDL, API, 기능별 검증 순서, 테스트 시나리오가 모두 들어 있습니다.");
}
docSetSlide("표지·개요", 5);
{
  const s = content("9개 파트 한눈에 보기", "표지·개요");
  PJ.forEach((p, i) => {
    const x = 0.5 + (i % 3) * 4.18, y = TOP + Math.floor(i / 3) * 1.85;
    card(s, x, y, 3.97, 1.7);
    box(s, p.part, x + 0.15, y + 0.15, 0.95, 0.45, "key", { size: 13, bold: true });
    txt(s, p.name, x + 1.2, y + 0.15, 2.6, 0.45, { size: 15, bold: true, color: C.text2, valign: "middle" });
    txt(s, cut(p.purpose, 80), x + 0.2, y + 0.7, 3.6, 0.65, { size: 11 });
    txt(s, `기능 ${p.functions.length} · 테이블 ${p.entities.length} · 규칙 ${p.rules.length}`, x + 0.2, y + 1.33, 3.6, 0.3, { size: 10.5, color: C.accent1, bold: true });
  });
  s.addNotes("파트마다 목적과 기능·테이블·규칙 수를 정리했습니다. 이어서 파트별로 개요, 기능, 상태·규칙, 설정·이벤트, 화면·미결 사항 순서로 설명합니다.");
}

PJ.forEach((p) => {
  const SEC = `${p.part} ${p.name}`;
  pres.addSection({ title: SEC });
  {
    const s = pres.addSlide({ masterName: "SECTION", sectionTitle: SEC });
    s.addText(p.part, { placeholder: "num" });
    s.addText(p.name, { placeholder: "title" });
    s.addText(cut(p.purpose, 120), { placeholder: "desc" });
  }
  // overview
  {
    const s = content(`${p.part} 개요: 범위와 데이터`, SEC);
    box(s, [{ text: "목적  ", options: { bold: true, color: C.accent2 } }, { text: cut(p.purpose, 110) }], 0.5, TOP, 12.33, 0.62, "key", { size: 13, align: "left", margin: 12 });
    txt(s, "포함 기능", 0.5, TOP + 0.85, 5.5, 0.35, { size: 14, bold: true, color: C.text2 });
    const sc = p.scope.slice(0, 14);
    sc.forEach(([n, st], i) => {
      const x = 0.5 + (i % 2) * 2.95, y = TOP + 1.25 + Math.floor(i / 2) * 0.58;
      const [lab, sty] = STAGE[st] || ["", "soft"];
      box(s, lab, x, y, 0.55, 0.46, sty, { size: 10, bold: true });
      box(s, cut(n, 14), x + 0.6, y, 2.25, 0.46, "soft", { size: 11, align: "left", margin: 6 });
    });
    txt(s, "주요 테이블", 6.6, TOP + 0.85, 6, 0.35, { size: 14, bold: true, color: C.text2 });
    const ent = p.entities.slice(0, 8);
    rowsTable(s, ["테이블", "이름", "설명"], ent.map(([t, n, d]) => [t, n, cut(d, 30)]), 6.6, TOP + 1.25, [2.3, 1.45, 2.48], { size: 10, rowH: 0.4, name: "entities" });
    if (p.entities.length > 8) txt(s, `외 ${p.entities.length - 8}개 테이블은 원본 문서 참조`, 6.6, TOP + 5.1, 6.2, 0.3, { size: 10.5, color: C.accent5 });
    s.addNotes(`${p.name} 파트의 목적, 단계별 포함 기능, 주요 테이블입니다. 상세 DDL은 docs/05_파트명세/${SPECFILE[p.part]}.md §14에 있습니다.`);
  }
  // functions
  {
    const s = content(`${p.part} 기능 목록`, SEC);
    const f = p.functions.slice(0, 12);
    rowsTable(s, ["기능 ID", "기능", "설명", "단계"], f.map(([id, n, d, st]) => [id, cut(n, 16), cut(d, 44), (STAGE[st] || [st])[0]]), 0.5, TOP, [1.4, 2.6, 7.43, 0.9], { size: 11.5, rowH: f.length > 10 ? 0.4 : 0.44, name: "functions" });
    s.addNotes(`기능별 입력, 검증 순서와 오류 코드, 처리 순서, 이벤트는 원본 문서 §6에, 처리 흐름은 04 파트별 처리흐름도에 있습니다.`);
  }
  // states + rules
  {
    const s = content(`${p.part} 상태와 업무 규칙`, SEC);
    const hasStates = p.states && p.states.length;
    const rx = hasStates ? 6.78 : 0.5, rw = hasStates ? 6.05 : 12.33;
    if (hasStates) {
      txt(s, "상태 코드", 0.5, TOP, 6, 0.35, { size: 14, bold: true, color: C.text2 });
      let y = TOP + 0.45;
      p.states.slice(0, 4).forEach((st) => {
        txt(s, st.entity, 0.5, y, 6.05, 0.3, { size: 11.5, bold: true, color: C.accent1 });
        y += 0.32;
        const codes = st.codes.slice(0, 8);
        codes.forEach(([c, n], i) => {
          const x = 0.5 + (i % 4) * 1.53, yy = y + Math.floor(i / 4) * 0.62;
          box(s, [{ text: n, options: { bold: true, fontSize: 11, breakLine: true } }, { text: c, options: { fontSize: 8 } }], x, yy, 1.45, 0.55, "soft", { margin: 2 });
        });
        y += Math.ceil(codes.length / 4) * 0.62 + 0.12;
      });
    }
    txt(s, "업무 규칙", rx, TOP, rw, 0.35, { size: 14, bold: true, color: C.text2 });
    const r = p.rules.slice(0, 11);
    rowsTable(s, ["ID", "규칙"], r.map(([id, t]) => [id, cut(t, hasStates ? 48 : 90)]), rx, TOP + 0.45, [1.25, rw - 1.25], { size: 10.5, rowH: 0.42, name: "rules" });
    s.addNotes("상태는 영문 코드로 저장하고 화면에서 번역해 보여줍니다. 업무 규칙의 강제 수준(코어 강제·설정)은 원본 문서 §7에 있습니다.");
  }
  // configs + events
  {
    const s = content(`${p.part} 설정과 이벤트`, SEC);
    txt(s, "설정 항목", 0.5, TOP, 6, 0.35, { size: 14, bold: true, color: C.text2 });
    if (p.configs.length) rowsTable(s, ["설정 키", "기본값", "설명"], p.configs.slice(0, 9).map(([k, d, t]) => [k, cut(d, 12), cut(t, 26)]), 0.5, TOP + 0.45, [2.55, 1.05, 2.45], { size: 9.5, rowH: 0.44, name: "configs" });
    else txt(s, "파트 고유 설정 없음", 0.5, TOP + 0.5, 6, 0.3, { size: 12, color: C.accent5 });
    txt(s, "이벤트", 6.78, TOP, 6, 0.35, { size: 14, bold: true, color: C.text2 });
    if (p.events.length) rowsTable(s, ["이벤트", "구분", "내용"], p.events.slice(0, 10).map(([e, k, d]) => [e, k, cut(d, 30)]), 6.78, TOP + 0.45, [2.5, 0.75, 2.8], { size: 9.5, rowH: 0.44, name: "events" });
    else txt(s, "발행·구독 이벤트 없음", 6.78, TOP + 0.5, 6, 0.3, { size: 12, color: C.accent5 });
    s.addNotes("설정은 고객사·공장·품목별로 바꿀 수 있는 동작이고, 이벤트는 다른 파트나 확장 모듈과 연결되는 지점입니다.");
  }
  // screens + open issues
  {
    const s = content(`${p.part} 화면과 미결 사항`, SEC);
    txt(s, "화면", 0.5, TOP, 6, 0.35, { size: 14, bold: true, color: C.text2 });
    if (p.screens.length) rowsTable(s, ["화면 ID", "이름", "사용자"], p.screens.slice(0, 9).map(([id, n, u]) => [id, cut(n, 18), cut(u, 12)]), 0.5, TOP + 0.45, [1.3, 3.0, 1.75], { size: 10.5, rowH: 0.44, name: "screens" });
    else txt(s, "전용 화면 없음 (다른 파트 화면에서 사용)", 0.5, TOP + 0.5, 6, 0.3, { size: 12, color: C.accent5 });
    txt(s, "미결 사항", 6.78, TOP, 6, 0.35, { size: 14, bold: true, color: C.text2 });
    if (p.open_issues.length) rowsTable(s, ["ID", "내용"], p.open_issues.slice(0, 9).map(([id, t]) => [id, cut(t, 52)]), 6.78, TOP + 0.45, [1.25, 4.8], { size: 10.5, rowH: 0.44, name: "open issues" });
    else txt(s, "없음", 6.78, TOP + 0.5, 6, 0.3, { size: 12, color: C.accent5 });
    box(s, `원본: docs/05_파트명세/${SPECFILE[p.part]}.md  ·  처리흐름: docs/04_처리흐름/${SPECFILE[p.part].replace("SPEC", "FLOW")}.md`, 0.5, TOP + 5.0, 12.33, 0.42, "soft", { size: 11, align: "left", margin: 10 });
    s.addNotes("화면 ID는 W-(웹, 사무실)와 T-(현장 단말)로 구분합니다. 미결 사항은 프로젝트를 진행하며 정하고 원본 문서와 01 개발범위 정의서의 결정 체크리스트에 기록합니다.");
  }
});
