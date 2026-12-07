pres.title = "MES 전체 운영명세서";
const PARTS = [
  ["PLT", "플랫폼 공통", "테넌트·사이트 · 사용자·권한 · 다국어 · 감사로그 · 채번 · 설정 · 이벤트"],
  ["MD", "기준정보", "품목 · BOM · 공정·라우팅 · 작업장·설비 · 창고 · 작업자 · 검사기준 · 거래처"],
  ["UNIT", "단위", "단위 마스터 · 환산 · 이중 단위 · 정밀도"],
  ["INV", "재고·출하", "재고 기록·잔량 · 입고 · 이동·불출 · 조정 · 출하 · 정합성"],
  ["LOT", "LOT·추적", "LOT 생성·채번·라벨 · 상태 · 분할·병합 · 계보 · 추적"],
  ["WO", "작업지시", "생성·확정·배정 · 스냅샷 · 소요량 · 자재 요청 · 상태"],
  ["PRD", "생산실적", "공정 LOT · 작업 시작 · 투입 · 실적 · 생산입고 · 취소"],
  ["QC", "품질검사", "검사 의뢰 · 결과 · 판정 · 불합격 처리 · 특채"],
  ["IF", "연동·출력", "엑셀 · ERP 수신·송신 · 라벨 출력 · 외부 API"],
];

// 1. Title
pres.addSection({ title: "표지·개요" });
{
  const s = pres.addSlide({ masterName: "TITLE", sectionTitle: "표지·개요" });
  s.addText("MES 전체 운영명세서", { placeholder: "title" });
  s.addText("전체 구조 · 9개 파트 구성 · 공통 규칙 · 데이터와 상태 · 파트 간 연결\n모든 파트별 문서와 프로그램 소스가 따르는 기준", { placeholder: "sub" });
  s.addText(`${DOCNO} ${DOCNAME} · v${VERSION} · ${DOCDATE}`, { placeholder: "meta" });
  s.addNotes("이 문서는 MES 패키지 1차(Core)의 전체 구조와 공통 규칙을 정한 기준 문서입니다. 파트별 처리흐름도(04)와 운영명세서(05), 그리고 이후 생성할 프로그램 소스는 모두 이 규칙을 따릅니다. 원본은 docs/03_전체명세/03_전체_운영명세서.md 입니다.");
}
docSetSlide("표지·개요", 3);
{
  const s = content("이 문서의 역할", "표지·개요");
  const R = [
    ["기준 문서", "파트 구분, 테이블 소유, 기능 ID, 상태 코드, 이벤트, 오류 코드 범위, 이름 규칙을 정합니다."],
    ["충돌 시 우선", "파트별 문서와 다르면 이 문서가 우선합니다. 바꿀 때는 이 문서를 먼저 고칩니다."],
    ["사람과 프로그램 모두를 위한 규칙", "업무 담당자는 전체 구조를, 개발자와 코드 생성 도구는 이름·타입·처리 순서를 그대로 따릅니다."],
    ["1차 범위 기준", "1차(Core) 기능을 상세히 정하고, 2차·3차 기능은 확장 지점만 정합니다."],
  ];
  R.forEach(([t, d], i) => {
    const y = TOP + i * 1.25;
    num(s, i + 1, 0.5, y + 0.2, 0.6);
    card(s, 1.3, y, 11.53, 1.05);
    txt(s, t, 1.55, y, 3.2, 1.05, { size: 16, bold: true, color: C.text2, valign: "middle" });
    txt(s, d, 4.8, y, 7.9, 1.05, { size: 13.5, valign: "middle" });
  });
  s.addNotes("전체 운영명세서는 여러 파트 문서가 서로 어긋나지 않도록 공통 기준을 한곳에 모은 문서입니다.");
}

// ======================================================================
section("01", "시스템 구성", "사용자 채널 · 9개 파트 · 데이터 저장소와\n파트 사이의 호출 방향");
const T1 = "01 시스템 구성";
{
  const s = content("논리 구성: 채널 → API → 9개 파트 → 데이터", T1);
  const ch = [["관리자 웹 (PC)", "기준정보 · 계획 · 조회 · 설정"], ["현장 단말", "터치 패널 · 핸디 · 태블릿"], ["외부 시스템", "ERP · 라벨 프린터 · 저울"]];
  ch.forEach(([a, b], i) => node(s, a, b, 0.5 + i * 4.18, TOP, 3.97, 0.75, "task", { tsize: 14, dsize: 11 }));
  box(s, "API 계층  ·  /api/v1/{파트}/...  ·  인증 · 공장 선택 · 중복 요청 방지", 0.5, TOP + 1.0, 12.33, 0.5, "key", { size: 13, bold: true });
  ch.forEach((_, i) => line(s, 0.5 + i * 4.18 + 1.98, TOP + 0.75, 0.5 + i * 4.18 + 1.98, TOP + 1.0, { color: C.text2 }));
  const w = (12.33 - 8 * 0.1) / 9;
  PARTS.forEach(([c, n], i) => {
    const x = 0.5 + i * (w + 0.1);
    box(s, [{ text: c, options: { bold: true, fontSize: 15, breakLine: true } }, { text: n, options: { fontSize: 10.5 } }], x, TOP + 1.8, w, 1.0, i === 0 ? "soft" : "warn", { margin: 2 });
  });
  txt(s, "애플리케이션: 하나의 프로그램 안에서 9개 파트(모듈)로 나눔", 0.5, TOP + 2.88, 12.33, 0.3, { size: 11.5, color: C.accent5, align: "center" });
  line(s, 6.67, TOP + 3.2, 6.67, TOP + 3.5, { color: C.text2 });
  box(s, [{ text: "데이터베이스 (MariaDB 10.11)  ", options: { bold: true } }, { text: "고객사별 행 격리 · 업무 데이터 · 이벤트 대기열(outbox)" }], 0.5, TOP + 3.5, 12.33, 0.6, "sys", { size: 13 });
  box(s, [{ text: "이벤트 발행기  ", options: { bold: true } }, { text: "저장이 끝난 뒤 ERP 전송 · 라벨 출력 · 검사 의뢰 등 후속 처리를 따로 실행 (현장 작업은 기다리지 않음)" }], 0.5, TOP + 4.35, 12.33, 0.6, "evt", { size: 12.5, align: "left", margin: 12 });
  s.addNotes("사용자 채널은 관리자 웹, 현장 단말, 외부 시스템 세 가지이고, 모두 같은 API를 사용합니다. 애플리케이션은 하나의 프로그램이지만 9개 파트로 나눠 각자 책임을 가집니다. 저장 후 처리해야 하는 외부 연동은 이벤트 발행기가 따로 처리합니다.");
}
{
  const s = content("파트 간 호출 방향", T1);
  const pos = { PRD: [0.7, TOP + 0.3], WO: [3.3, TOP + 0.3], LOT: [0.7, TOP + 1.8], INV: [3.3, TOP + 1.8], UNIT: [5.9, TOP + 1.8], MD: [5.9, TOP + 3.3], PLT: [5.9, TOP + 4.6], QC: [0.7, TOP + 3.3], IF: [0.7, TOP + 4.6] };
  const bw = 2.0, bh = 0.75;
  Object.entries(pos).forEach(([k, [x, y]]) => {
    const n = PARTS.find((p) => p[0] === k)[1];
    box(s, [{ text: k, options: { bold: true, fontSize: 15, breakLine: true } }, { text: n, options: { fontSize: 10.5 } }], x, y, bw, bh, k === "PLT" ? "soft" : "warn", { margin: 2 });
  });
  const C2 = (k) => [pos[k][0] + bw / 2, pos[k][1] + bh / 2];
  const arrow = (a, b, o = {}) => {
    const [ax, ay] = pos[a], [bx, by] = pos[b];
    if (Math.abs(ay - by) < 0.01) line(s, bx > ax ? ax + bw : ax, ay + bh / 2, bx > ax ? bx : bx + bw, by + bh / 2, { color: C.text2, width: 1.75, ...o });
    else if (Math.abs(ax - bx) < 0.01) line(s, ax + bw / 2, ay + (by > ay ? bh : 0), bx + bw / 2, by + (by > ay ? 0 : bh), { color: C.text2, width: 1.75, ...o });
    else path_(s, [[ax + bw, ay + bh / 2], [bx + bw / 2, ay + bh / 2], [bx + bw / 2, by + (by > ay ? 0 : bh)]], { color: C.text2, width: 1.75, ...o });
  };
  arrow("PRD", "WO"); arrow("PRD", "LOT"); arrow("LOT", "INV"); arrow("INV", "UNIT"); arrow("UNIT", "MD"); arrow("MD", "PLT", {}); arrow("QC", "LOT"); arrow("WO", "INV", { dash: "dash" });
  path_(s, [[pos.QC[0] + bw, pos.QC[1] + bh / 2], [pos.INV[0] + bw / 2, pos.QC[1] + bh / 2], [pos.INV[0] + bw / 2, pos.INV[1] + bh]], { color: C.text2, width: 1.75 });
  label(s, "조회", pos.WO[0] + bw / 2 + 0.05, pos.WO[1] + bh + 0.25, 0.6, { align: "left" });
  txt(s, "IF → 각 파트의 공개 서비스", pos.IF[0] + bw + 0.15, pos.IF[1], 3.6, bh, { size: 12, valign: "middle", color: C.accent5 });
  panel(s, [
    ["화살표 방향으로만 직접 호출", "반대 방향은 이벤트로 연결합니다. 예: 작업지시 확정 → 공정 LOT 생성, 불출 → 자재 요청 갱신."],
    ["다른 파트 데이터는 조회만", "변경은 소유 파트 서비스로만."],
    ["재고 변경 창구는 하나", "모든 재고 변경은 재고 파트의 등록 서비스 한 곳으로 들어갑니다."],
    ["의존 역전", "MD가 검증기 인터페이스를 정의하고 UNIT·INV·WO가 구현해 등록합니다."],
    ["LOT 상태도 한 곳에서", "상태 변경 규칙은 LOT 파트에서만 검사합니다."],
    ["공통 기능", "모든 파트는 플랫폼 공통(PLT)과 기준정보 조회를 사용합니다."],
  ], { title: "규칙" });
  s.addNotes("파트끼리 서로 마구 호출하면 수정할 때 영향 범위를 알 수 없게 됩니다. 그래서 호출 방향을 한 방향으로 정하고, 반대 방향으로 알려야 할 일은 이벤트로 처리합니다. 생산실적(PRD)은 같은 처리 안에서 작업지시 진척을 갱신해야 하므로 PRD → WO 방향을 허용했습니다.");
}
{
  const s = content("9개 파트와 책임", T1);
  table(s, [["코드", "파트", "책임"], ...PARTS.map(([c, n, d]) => [c, n, d])], 0.5, TOP, [1.1, 1.9, 9.33], { size: 12.5, hsize: 13, rowH: 0.56, boldFirst: true, name: "parts" });
  s.addNotes("1차 범위의 기능을 9개 파트로 나눴습니다. 파트마다 처리흐름도(04)와 운영명세서(05)가 하나씩 있습니다.");
}

// ======================================================================
section("02", "공통 규칙", "모든 파트가 같은 방식으로 지키는 규칙\n고객사 구분 · 이름 · 수량 · 처리 방식 · 권한 · 번호");
const T2 = "02 공통 규칙";
{
  const s = content("고객사 구분 · 시간 · 다국어", T2);
  const K = [
    ["고객사 · 공장 구분", ["모든 데이터에 고객사 구분값", "재고·LOT·작업지시·실적·검사·출하는 공장 소속", "품목·BOM·단위·거래처는 고객사 공통", "모든 쿼리에 고객사 조건을 자동으로 붙여 격리", "사용자는 허용된 공장만 처리"]],
    ["시간", ["시각은 표준시(UTC)로 저장", "화면은 공장 시간대로 표시", "계획일·입고일·LOT 날짜는 공장 현지 날짜", "자정을 넘는 근무조는 시작일 기준"]],
    ["다국어", ["화면 문구는 메시지 키 + 언어 파일", "고객사별 문구 바꾸기 허용", "품목명 등은 번역 표에 언어별 저장", "상태·코드는 영문 저장, 표시만 번역", "표시 순서: 사용자 → 공장 → 고객사 언어"]],
  ];
  K.forEach(([t, items], i) => {
    const x = 0.5 + i * 4.18;
    card(s, x, TOP, 3.97, 5.0);
    txt(s, t, x + 0.25, TOP + 0.2, 3.5, 0.45, { size: 17, bold: true, color: C.text2 });
    items.forEach((it, k) => { s.addShape(SH.OVAL, { x: x + 0.28, y: TOP + 0.98 + k * 0.82, w: 0.14, h: 0.14, fill: { color: C.accent2 }, line: { color: C.accent2 }, objectName: "dot" }); txt(s, it, x + 0.55, TOP + 0.85 + k * 0.82, 3.2, 0.7, { size: 13 }); });
  });
  txt(s, "DB가 MariaDB이면 문자 집합·컬럼 타입·정렬 규칙은 06 MariaDB 다국어 환경설정을 따릅니다.", 0.5, TOP + 5.15, 12.33, 0.3, { size: 11.5, color: C.accent5 });
  s.addNotes("여러 고객사가 같은 프로그램을 쓰므로 데이터는 고객사별로 철저히 나뉩니다. 해외 공장을 고려해 시각은 표준시로 저장하고, 업무 날짜는 공장 현지 날짜로 계산합니다.");
}
{
  const s = content("이름 붙이는 규칙", T2);
  table(s, [
    ["대상", "규칙", "예"],
    ["테이블", "영문 소문자, 단어는 밑줄로 연결", "work_order, inventory_txn"],
    ["업무 번호", "{대상}_no, 시스템이 채번", "wo_no, lot_no"],
    ["상태 · 유형 값", "영문 대문자", "RELEASED, PENDING_QC"],
    ["수량", "qty 또는 {의미}_qty, 고정 소수", "good_qty"],
    ["일시 / 업무 일자", "{의미}_at (표준시) / {의미}_date (현지)", "started_at / plan_date"],
    ["기능 ID", "{파트}-F{번호}", "PRD-F04"],
    ["업무 규칙", "BR-{파트}-{번호}", "BR-INV-03"],
    ["오류 코드", "{파트}-E{3자리}", "PRD-E006"],
    ["설정 키", "{파트}.{이름}", "prd.over_production_rate"],
    ["권한 코드", "{파트}_{동작}", "PRD_REPORT_CANCEL"],
    ["화면 ID", "웹 W-{파트}-nn / 단말 T-{파트}-nn", "T-PRD-02"],
    ["이벤트", "영문, 일어난 일(과거형)", "WorkOrderReleased"],
  ], 0.5, TOP, [2.6, 5.6, 4.13], { size: 12, hsize: 12.5, rowH: 0.41, boldFirst: true, name: "naming" });
  s.addNotes("이름 규칙을 통일해야 파트별 문서와 프로그램 소스가 서로 맞물립니다. 코드 생성 시에도 이 이름을 그대로 사용합니다.");
}
{
  const s = content("데이터 공통 원칙: 수량 · 재고 · LOT", T2);
  const K = [
    ["수량과 단위", "모든 재고·실적 수량은 품목 기준 단위 하나로 저장하고, 입력한 원래 단위와 값도 함께 남깁니다. 계산은 소수 오차가 없는 고정 소수로 합니다."],
    ["재고", "재고는 입출고 기록의 합입니다. 수량을 직접 고치지 않고, 정정은 반대 기록으로 합니다. 마이너스 재고는 허용하지 않습니다."],
    ["LOT 미관리 품목", "LOT을 관리하지 않는 품목도 품목·공장별 '기본 LOT' 하나에 모아 같은 방식으로 관리합니다."],
    ["LOT", "자재·반제품·완제품 LOT을 한 곳에 저장하고 구분값으로 나눕니다. 정체성이 바뀔 때만 새 번호를 만듭니다."],
    ["공통 항목", "모든 표에 생성·수정 일시와 사용자, 수정 충돌 방지 번호, 고객사 확장 항목을 둡니다."],
    ["삭제하지 않기", "마스터는 비활성으로, 업무 기록은 취소 기록으로 처리합니다. 이력이 모두 남습니다."],
  ];
  K.forEach(([t, d], i) => {
    const x = 0.5 + (i % 2) * 6.27, y = TOP + Math.floor(i / 2) * 1.82;
    card(s, x, y, 6.06, 1.68);
    num(s, i + 1, x + 0.2, y + 0.2, 0.45, C.text2, C.background1, 13);
    txt(s, t, x + 0.8, y + 0.18, 5.0, 0.45, { size: 15, bold: true, color: C.text2, valign: "middle" });
    txt(s, d, x + 0.25, y + 0.75, 5.6, 0.85, { size: 12.5 });
  });
  s.addNotes("수량·재고·LOT은 모든 파트가 함께 다루는 데이터라 같은 원칙을 지켜야 합니다. 특히 LOT 미관리 품목도 기본 LOT을 쓰게 해 재고와 투입 처리를 하나의 방식으로 유지합니다.");
}
{
  const s = content("처리 공통 원칙: 6가지 안전장치", T2);
  const K = [
    ["한 요청 = 한 번에 처리", "처리 중 하나라도 실패하면 전부 취소합니다. 반만 저장되지 않습니다."],
    ["중복 요청 방지", "요청마다 번호를 붙여, 같은 요청이 두 번 와도 한 번만 처리합니다."],
    ["동시 처리 순서", "같은 자재를 동시에 쓰면 정해진 순서로 처리하고 최신 잔량으로 다시 확인합니다."],
    ["외부 연동은 저장 후", "ERP·프린터 연동은 저장이 끝난 뒤 따로 처리해 현장 작업이 멈추지 않습니다."],
    ["알기 쉬운 오류", "오류는 코드와 번역된 안내 문장으로 돌려줍니다. 경고는 확인 후 다시 요청합니다."],
    ["변경 기록", "기준정보·설정·권한 변경과 보류 해제·특채·취소는 전후 값을 기록합니다."],
  ];
  K.forEach(([t, d], i) => {
    const x = 0.5 + (i % 3) * 4.18, y = TOP + Math.floor(i / 3) * 2.75;
    card(s, x, y, 3.97, 2.55);
    num(s, i + 1, x + 0.2, y + 0.2);
    txt(s, t, x + 0.85, y + 0.2, 3.0, 0.5, { size: 15, bold: true, color: C.text2, valign: "middle" });
    txt(s, d, x + 0.25, y + 0.95, 3.5, 1.4, { size: 13 });
  });
  s.addNotes("모든 쓰기 처리는 같은 순서(인증 → 공장 설정 → 중복 확인 → 단위 환산 → 검증 → 잠금 → 처리 → 이벤트 기록 → 저장)로 진행합니다. 개발 상세는 SPEC-PLT와 FLOW-PLT에 있습니다.");
}
{
  const s = content("역할과 권한", T2);
  table(s, [
    ["역할", "이름", "주요 업무"],
    ["SYS_ADMIN", "시스템 관리자", "고객사 생성, 시스템 설정 (패키지 공급사)"],
    ["TENANT_ADMIN", "고객사 관리자", "사용자 · 권한 · 설정 · 기준정보 전체"],
    ["MASTER_MGR", "기준정보 담당", "품목 · BOM · 라우팅 · 검사기준"],
    ["PLANNER", "생산관리", "작업지시 생성 · 확정 · 마감"],
    ["WAREHOUSE", "자재 · 창고", "입고 · 이동 · 불출 · 출하 · 조정 요청"],
    ["OPERATOR", "작업자", "작업 시작 · 자재 투입 · 실적"],
    ["LEADER", "반장 · 조장", "작업자 업무 + 실적 취소 · 작업지시 보류"],
    ["QC", "품질", "검사 · 판정 · 보류 · 해제 · 특채 요청"],
    ["QC_MGR", "품질 관리자", "특채 승인 · 불합격 처리 확정"],
    ["VIEWER", "조회", "조회 · 리포트"],
  ], 0.5, TOP, [2.6, 2.4, 7.33], { size: 12.5, hsize: 13, rowH: 0.46, boldFirst: true, name: "roles" });
  s.addNotes("기본 역할 10개를 제공하고, 역할별 세부 권한은 고객사가 조정할 수 있습니다. 파트별 권한 코드는 각 운영명세서에 있습니다.");
}
{
  const s = content("업무 번호(채번) 체계", T2);
  table(s, [
    ["대상", "기본 형식", "예", "초기화"],
    ["자재 LOT", "R + 날짜 + 순번 4자리", "R261201-0001", "매일"],
    ["반제품 LOT", "S + 날짜 + 순번 4자리", "S261202-0001", "매일"],
    ["완제품 LOT", "P + 날짜 + 순번 4자리", "P261203-0001", "매일"],
    ["분할 LOT", "부모 번호 + 순번 2자리", "S261202-0001-01", "부모별"],
    ["입고", "RC + 날짜 + 순번", "RC261201-001", "매일"],
    ["작업지시", "WO- + 날짜 + 순번", "WO-261202-001", "매일"],
    ["자재 요청", "MR + 날짜 + 순번", "MR261202-001", "매일"],
    ["검사 의뢰", "IR + 날짜 + 순번", "IR261201-0001", "매일"],
    ["출하 지시 / 출하", "SO · SH + 날짜 + 순번", "SO261205-001 / SH261205-001", "매일"],
    ["재고 조정", "AJ + 날짜 + 순번", "AJ261210-001", "매일"],
  ], 0.5, TOP, [2.6, 3.8, 3.8, 2.13], { size: 12.5, hsize: 13, rowH: 0.45, boldFirst: true, name: "numbering" });
  txt(s, "날짜는 공장 현지 날짜, 순번은 공장별 · 형식은 고객사 설정으로 바꿀 수 있음 (운영 시작 후에는 변경하지 않음)", 0.5, TOP + 5.1, 12.33, 0.3, { size: 11.5, color: C.accent5 });
  s.addNotes("모든 업무 번호는 시스템이 자동으로 만듭니다. 번호만 봐도 무엇인지 알 수 있도록 앞 글자로 종류를 구분합니다.");
}

// ======================================================================
section("03", "데이터와 상태", "어느 파트가 어떤 데이터를 책임지는지,\n상태 · 이벤트 · 오류 코드 총괄");
const T3 = "03 데이터와 상태";
{
  const s = content("데이터 소유 지도: 각 데이터는 한 파트만 변경", T3);
  const OWN = {
    PLT: ["tenant", "site", "app_user", "role · permission", "code_group · value", "i18n_text", "config_value", "numbering_rule", "audit_log", "outbox_event", "outbox_delivery"],
    MD: ["item · item_site", "bom_header · line", "operation", "routing · operation", "work_center", "equipment", "routing_op_equipment", "warehouse · location", "worker · shift", "defect_code", "partner", "inspection_spec"],
    UNIT: ["unit_dimension", "unit", "item_unit", "lot_unit_measure"],
    INV: ["inventory_txn", "inventory_balance", "receipt · line", "inventory_adjustment", "ship_order · line", "shipment · line"],
    LOT: ["lot", "lot_status_history", "lot_genealogy", "lot_label_print"],
    WO: ["work_order", "wo_operation", "wo_op_equipment", "wo_material", "wo_status_history", "material_request · line"],
    PRD: ["wip_op_record", "material_consumption", "defect_record"],
    QC: ["inspection_request", "inspection_result", "result_item", "qc_disposition"],
    IF: ["interface_job", "interface_job_error", "erp_inbound_message", "erp_outbound", "print_job", "label_template", "printer", "api_client"],
  };
  const w = (12.33 - 8 * 0.08) / 9;
  Object.entries(OWN).forEach(([k, list], i) => {
    const x = 0.5 + i * (w + 0.08);
    box(s, k, x, TOP, w, 0.45, i === 0 ? "soft" : "key", { size: 13, bold: true });
    list.forEach((t, j) => box(s, t, x, TOP + 0.55 + j * 0.375, w, 0.32, "soft", { size: 8.5 }));
  });
  txt(s, "다른 파트의 데이터는 조회만 하고, 바꿀 때는 소유 파트의 서비스를 호출합니다. 컬럼 상세는 05 파트별 운영명세서의 DDL에 있습니다. (총 75개 테이블)", 0.5, TOP + 5.5, 12.33, 0.35, { size: 11.5, color: C.accent5 });
  s.addNotes("각 데이터(테이블)는 한 파트만 만들고 바꿉니다. 이렇게 해야 문제가 생겼을 때 책임 파트가 분명하고, 파트별로 나눠 개발해도 충돌하지 않습니다.");
}
{
  const s = content("상태 코드 총괄", T3);
  table(s, [
    ["대상", "상태 값"],
    ["LOT 상태", "PENDING_QC 검사대기 · AVAILABLE 가용 · ON_HOLD 보류 · CONSUMED 소진 · SHIPPED 출하 · SCRAPPED 폐기 · RETURNED 반품"],
    ["LOT 단계 / 공정 상태", "STOCK 재고 · PROCESS 공정 중  /  QUEUED 대기 · RUNNING 작업 중"],
    ["작업지시", "PLANNED 계획 · RELEASED 확정 · IN_PROGRESS 진행 · COMPLETED 완료 · CLOSED 마감 · ON_HOLD 보류 · CANCELLED 취소"],
    ["작업지시 공정 / 공정 실적", "WAITING · IN_PROGRESS · COMPLETED  /  RUNNING · DONE · CANCELLED"],
    ["자재 요청", "REQUESTED 요청 · PARTIAL 일부 불출 · FULFILLED 완료 · CANCELLED 취소"],
    ["입고 / 출하 지시", "DRAFT · CONFIRMED · CANCELLED  /  OPEN · PICKING · SHIPPED · CANCELLED"],
    ["검사 의뢰 / 판정", "REQUESTED · IN_PROGRESS · JUDGED · CANCELLED  /  PASS · FAIL · CONDITIONAL"],
    ["불합격 처리", "RETURN 반품 · CONCESSION 특채 · SCRAP 폐기 · REWORK 재작업"],
    ["BOM · 라우팅 · 검사기준", "DRAFT 작성 · APPROVED 승인 · OBSOLETE 폐기"],
    ["연동 작업", "QUEUED · RUNNING · SUCCESS · PARTIAL · FAILED"],
  ], 0.5, TOP, [3.2, 9.13], { size: 12, hsize: 13, rowH: 0.48, boldFirst: true, name: "states" });
  s.addNotes("상태 값은 영문으로 저장하고 화면에는 번역해서 보여줍니다. 상태를 바꾸는 규칙은 각 파트의 상태 기계 한 곳에서만 검사합니다.");
}
{
  const s = content("업무 이벤트 총괄", T3);
  table(s, [
    ["이벤트", "발행", "받는 곳 (1차)"],
    ["MaterialReceived", "INV", "품질(수입검사 의뢰) · 연동(ERP 입고)"],
    ["LotCreated / LotSplit / LotMerged", "LOT", "(알림, 2차)"],
    ["LabelPrintRequested", "LOT", "연동(라벨 출력 후 결과를 LOT에 기록)"],
    ["MasterDataChanged", "MD", "단위(캐시 무효화) · 각 파트 캐시"],
    ["MaterialRequestCancelled", "WO", "재고(불출 대기 목록 정리)"],
    ["StockMoved", "INV", "작업지시(자재 요청 불출 반영)"],
    ["WorkOrderReleased", "WO", "생산실적(설정 시 공정 LOT 생성) · 연동(런카드)"],
    ["MaterialRequested", "WO", "재고(불출 작업 목록)"],
    ["WipOperationReported", "PRD", "품질(공정검사) · 연동(ERP 실적) · 2차 OEE"],
    ["ProductionReceived", "PRD", "품질(출하검사) · 연동(ERP 생산입고)"],
    ["ProductionReportReversed", "PRD", "연동(ERP 취소)"],
    ["InspectionJudged", "QC", "2차 SPC"],
    ["QcDispositionDecided", "QC", "작업지시(재작업 지시 생성)"],
    ["ShipmentConfirmed", "INV", "연동(ERP 출하)"],
  ], 0.5, TOP, [4.3, 1.4, 6.63], { size: 11.5, hsize: 12.5, rowH: 0.37, boldFirst: true, name: "events" });
  s.addNotes("이벤트는 업무 데이터와 함께 저장되고, 저장이 끝난 뒤 받는 곳으로 전달됩니다. 2차·3차 기능은 이 이벤트를 받아서 붙입니다.");
}
{
  const s = content("오류 코드 · API · 화면 규칙", T3);
  dtable(s, "오류 코드 범위", [["PLT-E", "인증 · 권한 · 입력 형식 · 동시 수정 · 채번"], ["MD- / UNIT- / INV-E", "기준정보 · 단위 환산 · 재고 수량"], ["LOT-E", "없음 · 가용 아님 · 유효기간 · 보류 · 분할 · 병합"], ["WO- / PRD-E", "작업지시 상태 · 다른 공정 · 수량 초과 · 취소 불가"], ["QC- / IF-E", "검사 · 판정 · 연동 · 출력"]], 0.5, TOP, 6.05, { rowH: 0.62, h1: "범위", h2: "주요 의미", aw: 2.0 });
  const R = [["API", "/api/v1/{파트}/{자원} · 동작은 POST /{id}/{동작} · 수량은 문자열 값과 단위 · 날짜는 ISO 형식 · 공장은 요청 헤더로 지정"], ["오류 응답", "코드 · 메시지 키 · 번역 문장 · 상세 정보 / 경고는 확인 후 재요청"], ["화면", "웹 W-{파트}-nn (사무실) · 단말 T-{파트}-nn (현장, 스캔 중심, 큰 버튼, 1초 응답) · 1차는 웹 기반으로 둘 다"]];
  R.forEach(([t, d], i) => {
    const y = TOP + i * 1.75;
    card(s, 6.78, y, 6.05, 1.6);
    txt(s, t, 7.0, y + 0.15, 5.6, 0.4, { size: 15, bold: true, color: C.text2 });
    txt(s, d, 7.0, y + 0.6, 5.65, 0.95, { size: 12.5 });
  });
  s.addNotes("오류 코드는 파트 이름으로 시작해 어디서 난 오류인지 바로 알 수 있습니다. API와 화면 ID도 같은 규칙을 따릅니다.");
}

// ======================================================================
section("04", "파트 간 연결", "입고부터 출하까지 파트들이 어떤 순서로\n서로 호출하고 이벤트를 주고받는지");
const T4 = "04 파트 간 연결";
{
  const s = content("업무 단계별 파트 연결 (입고 → 출하)", T4);
  table(s, [
    ["단계", "시작", "처리 순서"],
    ["원자재 입고", "INV-F01", "재고 → LOT 생성·채번 → 재고 기록(입고) → 이벤트 → 품질 검사 의뢰"],
    ["수입검사", "QC-F02·F03", "품질 → LOT 상태 → 재고 상태 이동 → (불합격) 반품·폐기·특채·재작업"],
    ["작업지시", "WO-F01·F03", "작업지시 → 스냅샷·소요량(단위) → 자재 요청 이벤트"],
    ["불출", "INV-F03", "재고 기록(창고 → 현장) → 이벤트 → 자재 요청 갱신"],
    ["작업 시작", "PRD-F01·F02", "생산실적 → 공정 LOT 생성 → 작업지시 진행 상태"],
    ["자재 투입", "PRD-F03", "검증 → 재고 기록(투입) → LOT 연결(투입)"],
    ["공정 실적", "PRD-F04", "자동 차감 → 불량 분리 → 작업지시 진척 → 이벤트 → 공정검사"],
    ["생산입고", "PRD-F05", "LOT 재고 단계 → 재고 기록(생산입고) → 이벤트 → 출하검사"],
    ["출하", "INV-F07~F09", "피킹 검증 → 재고 기록(출하) → LOT 종료 → 이벤트 → ERP"],
    ["추적", "LOT-F07", "LOT 연결 조회 + 공정 이력 + 검사 결과 + 출하처"],
    ["실적 취소", "PRD-F06", "반대 기록 → LOT 연결 취소 표시 → 작업지시 진척 복귀"],
  ], 0.5, TOP, [2.0, 1.9, 8.43], { size: 12, hsize: 13, rowH: 0.44, boldFirst: true, name: "e2e" });
  s.addNotes("업무흐름도의 각 단계가 어떤 파트의 어떤 기능에서 시작해 어느 파트로 이어지는지 정리했습니다. 상세 처리 순서는 04 파트별 처리흐름도에 있습니다.");
}
{
  const s = content("기능 ID 총괄 (1차)", T4);
  const F = [
    ["PLT", "F01 고객사·공장 · F02 사용자·권한 · F03 로그인 · F04 공통코드 · F05 다국어 · F06 설정 · F07 채번 · F08 변경 기록 · F09 이벤트 발행 · F10 중복 방지"],
    ["MD", "F01 품목 · F02 품목-공장 설정 · F03 BOM · F04 공정 · F05 라우팅 · F06 작업장·라인 · F07 설비 · F08 창고 · F09 작업자·근무조 · F10 불량코드 · F11 거래처 · F12 검사기준 · F13 엑셀 등록"],
    ["UNIT", "F01 단위 · F02 품목 단위·환산 · F03 LOT 실측 · F04 환산 서비스 · F05 이중 단위 검사 · F06 소요량 계산 · F07 기준정보 단위 검증"],
    ["INV", "F01 입고 · F02 이동 · F03 불출 · F04 조정 · F05 폐기 · F06 반품 · F07 출하 지시 · F08 피킹 · F09 출하 확정 · F10 조회 · F11 정합성 검증"],
    ["LOT", "F01 LOT 생성 · F02 라벨 · F03 판정 반영 · F04 보류·해제 · F05 분할 · F06 병합 · F07 추적 · F08 이력"],
    ["WO", "F01 생성 · F02 수정·취소 · F03 확정 · F04 배정 · F05 자재 요청 · F06 보류·재개 · F07 완료·마감 · F08 출력 · F09 현장 작업 목록"],
    ["PRD", "F01 공정 LOT 생성 · F02 작업 시작 · F03 자재 투입 · F04 공정 실적 · F05 생산입고 · F06 실적 취소"],
    ["QC", "F01 검사 의뢰 · F02 결과 입력 · F03 판정 · F04 불합격 처리 · F05 특채 승인 · F06 불량 집계"],
    ["IF", "F01 엑셀 업로드 · F02 엑셀 다운로드 · F03 ERP 수신 · F04 ERP 송신 · F05 라벨 출력 · F06 외부 API 키"],
  ];
  F.forEach(([k, d], i) => {
    const y = TOP + i * 0.6;
    box(s, k, 0.5, y, 1.1, 0.52, "key", { size: 13, bold: true });
    box(s, d, 1.7, y, 11.13, 0.52, "soft", { size: 11, align: "left", margin: 10 });
  });
  s.addNotes("파트별 기능 번호입니다. 업무흐름도, 처리흐름도, 운영명세서, 프로그램 소스에서 같은 번호를 사용해 서로 찾아갈 수 있게 합니다.");
}
{
  const s = content("확장 지점과 비기능 요구사항", T4);
  dtable(s, "확장 방식 (2차 · 3차 대비)", [["설정", "선입선출 경고·차단, 초과 생산 허용률 등"], ["확장 항목", "고객사 추가 필드"], ["코드 추가", "검사 유형·불량 유형 추가"], ["이벤트 구독", "OEE·SPC·ERP 연동을 이벤트로 연결"], ["교체 가능 규칙", "채번·투입 검증·병합 조건·라벨·환산·ERP 어댑터"]], 0.5, TOP, 6.05, { rowH: 0.62, h1: "방식", h2: "예", aw: 1.8 });
  dtable(s, "비기능 요구사항 (기본안)", [["스캔 응답", "1초 이내"], ["일반 조회", "3초 이내"], ["추적 조회", "10단계 · 1,000건 이하 3초 이내"], ["백업", "매일 전체 백업 + 바이너리 로그 보관"], ["보안", "역할 권한 · 고객사 격리 · 통신 암호화 · 변경 기록"]], 6.78, TOP, 6.05, { rowH: 0.62, h1: "항목", h2: "목표", aw: 1.8 });
  box(s, [{ text: "1차에서 미리 남겨 두는 데이터  ", options: { bold: true, color: C.accent2 } }, { text: "실적의 설비·시작·종료 시각(OEE) · 검사 측정값(SPC) · 작업 중단 시각(비가동) · 업무 이벤트(연동)" }], 0.5, TOP + 4.6, 12.33, 0.65, "key", { size: 12.5, align: "left", margin: 12 });
  s.addNotes("2차·3차 기능은 코어를 고치지 않고 설정, 확장 항목, 이벤트 구독, 교체 가능한 규칙으로 붙입니다.");
}
{
  const s = content("이 문서가 전제한 기본안", T4);
  table(s, [
    ["결정 항목", "전제한 기본안", "영향 파트"],
    ["공정 범위", "여러 공정(라우팅) 지원", "MD · WO · PRD"],
    ["자재 투입 방식", "바코드 스캔 + 자동 차감, 품목별 선택", "PRD"],
    ["생산 LOT 발행 시점", "작업 시작 시", "PRD"],
    ["LOT 번호 형식", "R · S · P + 날짜 + 순번", "LOT · PLT"],
    ["LOT 미관리 품목", "품목·공장별 기본 LOT", "LOT · INV"],
    ["마이너스 재고", "불허", "INV"],
    ["현장 화면 방식", "웹 기반", "전체"],
    ["데이터베이스", "MariaDB 확정 (10.11 기준 DDL 변환·검증 완료)", "전체"],
    ["개발 기술", "Python 웹서비스 확정 (웹 프레임워크·버전 미정)", "전체"],
    ["ERP 연동 수준", "1차 엑셀·파일, 실시간 연결은 2차", "IF"],
  ], 0.5, TOP, [3.3, 5.8, 3.23], { size: 12.5, hsize: 13, rowH: 0.48, boldFirst: true, name: "assumptions" });
  txt(s, "01 개발범위 정의서의 결정 체크리스트에서 다르게 결정되면 이 문서와 해당 파트 문서를 함께 고칩니다.", 0.5, TOP + 5.0, 12.33, 0.35, { size: 12, color: C.accent5 });
  s.addNotes("아직 결정되지 않은 항목은 권장안을 전제로 작성했습니다. 프로젝트 진행 중 결정이 바뀌면 영향받는 파트 문서를 함께 수정합니다.");
}
{
  const s = content("문서 버전 규칙: 내용이 바뀌면 버전도 함께", "04 파트 간 연결");
  dtable(s, "올리는 자리", [
    ["문서 헤더", "버전 칸 (vX.Y.Z)"],
    ["변경 이력", "마지막 행에 새 버전·날짜·내용 (헤더 버전과 같아야 함)"],
    ["PPT 파일명", "..._v{버전}.pptx — 옛 버전 파일은 삭제"],
    ["PPT 푸터 · 표지", "자동 (versions.json에서 읽음)"],
    ["README 링크", "자동 (bump 도구가 갱신)"],
  ], 0.5, TOP, 6.05, { rowH: 0.5, size: 11, h1: "자리", h2: "내용", aw: 1.9 });
  dtable(s, "변경 종류별 올리는 단위", [
    ["오타 · 설명 보강 · 정정", "패치 x.y.Z  (v1.0 → v1.0.1)"],
    ["기능 · 항목 · 슬라이드 · 규칙 추가", "마이너 x.Y  (v1.0.2 → v1.1)"],
    ["구조 · 체계 개편", "메이저 X  (v1.1 → v2.0)"],
  ], 6.78, TOP, 6.05, { rowH: 0.5, size: 11, h1: "변경 종류", h2: "올리는 단위", aw: 2.5 });
  box(s, [{ text: "한 문서 = 한 버전  ", options: { bold: true, color: C.accent2 } }, { text: "번호 문서(01~05)는 Markdown과 PPT가 같은 버전을 씁니다. 어느 한쪽만 바뀌어도 올립니다. 파트 문서(SPEC·FLOW)는 파일별 버전이 있습니다." }], 0.5, TOP + 3.95, 12.33, 0.75, "key", { size: 12.5, align: "left", margin: 12 });
  box(s, [{ text: "도구  ", options: { bold: true, color: C.accent2 } }, { text: "bump_version.py (버전 올리기) → PPT 다시 만들기(build_all.js) → check_versions.py (어긋남 점검)" }], 0.5, TOP + 4.85, 12.33, 0.6, "soft", { size: 12, align: "left", margin: 12 });
  s.addNotes("문서마다 버전을 한 곳(tools/versions.json)에서 관리하고, 올릴 때 헤더·변경 이력·PPT 파일명·푸터·README를 함께 맞춥니다. check_versions.py가 어긋남을 찾아 줍니다.");
}
extGlossary("04 파트 간 연결");
