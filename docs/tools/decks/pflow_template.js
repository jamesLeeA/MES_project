// 04 파트별 처리흐름도 — 손으로 그린 흐름(HAND) + 요약 JSON의 흐름을 자동 배치
pres.title = "MES 파트별 처리흐름도";
const _fs = require("fs"), _path = require("path");
const PART_ORDER = ["PLT", "MD", "UNIT", "INV", "LOT", "WO", "PRD", "QC", "IF"];
const PARTS_DIR = process.env.PARTS_JSON || _path.join(process.cwd(), "parts");
const PJ = PART_ORDER.map((p) => JSON.parse(_fs.readFileSync(_path.join(PARTS_DIR, p + ".json"), "utf8")));
const FLOWFILE = { PLT: "FLOW-PLT_플랫폼공통", MD: "FLOW-MD_기준정보", UNIT: "FLOW-UNIT_단위", INV: "FLOW-INV_재고출하", LOT: "FLOW-LOT_LOT추적", WO: "FLOW-WO_작업지시", PRD: "FLOW-PRD_생산실적", QC: "FLOW-QC_품질검사", IF: "FLOW-IF_연동출력" };
let CUR_SEC = "";
function cut(s, n) { s = String(s || ""); return s.length > n ? s.slice(0, n - 1) + "…" : s; }

/*HAND*/

function drawFlow(s, fl, x, w) {
  const steps = fl.steps.slice(0, 8);
  txt(s, [{ text: fl.id + "  ", options: { color: C.accent1, bold: true } }, { text: cut(fl.name, 24), options: { bold: true, color: C.text2 } }], x, TOP - 0.02, w, 0.4, { size: 13.5, valign: "middle" });
  const rows = Math.max(steps.length, 5);
  const f = new Flow(s, { x, y: TOP + 0.45, w, h: 5.05, cols: 2, rows, nw: 2.75, nh: Math.min(0.56, 5.05 / rows - 0.14), dw: 2.75, dh: Math.min(0.66, 5.05 / rows - 0.06) });
  f.cx = (c) => (c === 0 ? x + 1.55 : x + w - 1.2);
  steps.forEach((st, i) => {
    f.add("n" + i, 0, i, st.t || "proc", cut(st.title, 12), st.t === "dec" ? "" : cut(st.detail, 24), { ts: st.t === "dec" ? 10 : 11, ds: 9 });
    if (st.t === "dec" && st.no) {
      f.add("e" + i, 1, i, "err", cut(st.no, 20), "", { w: 2.1, h: 0.42, ts: 9.5 });
      f.edge("n" + i, "e" + i, { label: "아니오", kind: "no" });
    }
  });
  for (let i = 0; i < steps.length - 1; i++) f.edge("n" + i, "n" + (i + 1), steps[i].t === "dec" ? { label: "예", kind: "yes" } : {});
}

pres.addSection({ title: "표지·개요" });
{
  const s = pres.addSlide({ masterName: "TITLE", sectionTitle: "표지·개요" });
  s.addText("MES 파트별 처리흐름도", { placeholder: "title" });
  s.addText("9개 파트의 기능이 어떤 순서로 처리되고, 어디서 판단하고,\n언제 데이터를 저장하고 이벤트를 보내는지", { placeholder: "sub" });
  s.addText(`${DOCNO} ${DOCNAME} · v${VERSION} · ${DOCDATE}`, { placeholder: "meta" });
  s.addNotes("파트별 처리흐름도의 요약본입니다. 원본은 docs/04_처리흐름/FLOW-{파트}.md이며, 흐름마다 처리 단계표, 트랜잭션·잠금, 생성 데이터, 이벤트가 정리되어 있습니다.");
}
docSetSlide("표지·개요", 4);
{
  const s = content("흐름도 읽는 법", "표지·개요");
  const L = [["io", "입력 · 출력", "요청, 응답, 시작·끝"], ["proc", "처리", "계산, 환산, 검증"], ["dec", "판단", "조건 분기 (아니오 → 오른쪽)"], ["db", "DB 쓰기", "저장 · 재고 반영"], ["evt", "이벤트 · 외부", "outbox 기록, 외부 연동"], ["err", "오류", "전체 취소 후 오류 코드"]];
  L.forEach(([t, a, b], i) => {
    const x = 0.5 + (i % 3) * 4.18, y = TOP + Math.floor(i / 3) * 1.3;
    card(s, x, y, 3.97, 1.1);
    box(s, "", x + 0.2, y + 0.25, t === "dec" ? 1.0 : 0.95, 0.6, TYPE[t], { shape: t === "dec" ? SH.DIAMOND : SH.ROUNDED_RECTANGLE });
    txt(s, a, x + 1.4, y + 0.18, 2.4, 0.35, { size: 14, bold: true, color: C.text2 });
    txt(s, b, x + 1.4, y + 0.58, 2.45, 0.35, { size: 11.5 });
  });
  box(s, [{ text: "모든 쓰기 처리의 공통 순서  ", options: { bold: true, color: C.accent2 } }, { text: "인증 → 공장 설정 → 중복 요청 확인 → 단위 환산 → 입력 검증 → 잠금 → 업무 검증 → 처리 → 이벤트 기록 → 저장 → 응답 (상세: PLT 파트)" }], 0.5, TOP + 2.8, 12.33, 0.75, "key", { size: 12.5, align: "left", margin: 12 });
  box(s, "청록색 DB 쓰기 상자들은 한 요청 안에서 모두 같은 트랜잭션입니다. 하나라도 실패하면 전부 취소됩니다. 기능 ID는 05 파트별 운영명세서와 같습니다.", 0.5, TOP + 3.8, 12.33, 0.6, "soft", { size: 12.5, align: "left", margin: 12 });
  s.addNotes("흐름도는 여섯 가지 기호로 그렸습니다. 판단(마름모)에서 '아니오'는 오른쪽으로 빠지며 대부분 오류 코드로 끝납니다.");
}

PJ.forEach((p) => {
  const SEC = `${p.part} ${p.name}`;
  CUR_SEC = SEC;
  pres.addSection({ title: SEC });
  {
    const s = pres.addSlide({ masterName: "SECTION", sectionTitle: SEC });
    s.addText(p.part, { placeholder: "num" });
    s.addText(p.name + " 처리흐름", { placeholder: "title" });
    s.addText(cut(p.purpose, 120), { placeholder: "desc" });
  }
  {
    const s = content(`${p.part} 처리흐름 목록`, SEC);
    const hand = (HAND[p.part] || []).length;
    const rows = p.flows.map((f) => [f.id, cut(f.name, 26), String(f.steps.length) + "단계", f.ppt === false ? "상세 그림" : "단계 그림"]);
    table(s, [["흐름 ID", "이름", "단계", "이 PPT"], ...rows], 0.5, TOP, [2.0, 6.0, 1.6, 2.73], { size: 12, hsize: 12.5, rowH: 0.48, boldFirst: true, name: "flows" });
    box(s, `원본: docs/04_처리흐름/${FLOWFILE[p.part]}.md  ·  상세 그림 ${hand}장 + 단계 그림 ${p.flows.filter((f) => f.ppt !== false).length}개`, 0.5, TOP + 5.0, 12.33, 0.42, "soft", { size: 11, align: "left", margin: 10 });
    s.addNotes("'상세 그림'은 이전 처리흐름도에서 자세히 그린 슬라이드, '단계 그림'은 처리 단계를 순서대로 보여주는 슬라이드입니다.");
  }
  (HAND[p.part] || []).forEach((fn) => fn());
  const gen = p.flows.filter((f) => f.ppt !== false);
  for (let i = 0; i < gen.length; i += 2) {
    const a = gen[i], b = gen[i + 1];
    const s = content(`${p.part} 처리 단계: ${cut(a.name, 18)}${b ? " · " + cut(b.name, 18) : ""}`, SEC);
    drawFlow(s, a, 0.5, 6.05);
    if (b) { drawFlow(s, b, 6.78, 6.05); line(s, 6.66, TOP, 6.66, BOTTOM, { arrow: false, color: C.background2, width: 1 }); }
    s.addNotes(`${a.id}${b ? ", " + b.id : ""}의 처리 단계입니다. 단계별 담당 서비스, 실패 시 처리, 트랜잭션 경계는 docs/04_처리흐름/${FLOWFILE[p.part]}.md에 있습니다.`);
  }
});
