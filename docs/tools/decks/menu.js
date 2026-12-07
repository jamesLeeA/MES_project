pres.title = "MES 메뉴 구성도";
const MJ = JSON.parse(require("fs").readFileSync(process.env.MENU_JSON || "docs/07_메뉴구성/menu.json", "utf8"));
const MENUS = MJ.menus, MODS = MJ.modules;
const STG = { 1: "1차", 2: "2차", 3: "3차" };
const AREAS = MENUS.filter((m) => m.level === 1);
const GRP = (a) => MENUS.filter((m) => m.level === 2 && m.parent === a);
const LEAF = (g) => MENUS.filter((m) => m.level === 3 && m.parent === g);
const ALL = MENUS.filter((m) => m.level === 3);
const ST_COLOR = { "기존": C.accent6, "신규": C.accent4, "확장": C.accent2 };
const AREA_STYLE = { SYS: "key", SAS: "ng", MES: "sys" };
function legend(s, y) {
  let x = 0.5;
  [["기존", "명세에 화면 있음"], ["신규", "1차 범위, 화면 설계 필요"], ["확장", "2·3차 확장 모듈"]].forEach(([k, d]) => {
    txt(s, [{ text: "● ", options: { color: ST_COLOR[k], bold: true } }, { text: `${k} = ${d}` }], x, y, 3.3, 0.3, { size: 10.5, color: C.accent5 });
    x += 3.3;
  });
  txt(s, "W 웹 · T 현장 단말 · B 전광판", x, y, 3, 0.3, { size: 10.5, color: C.accent5 });
}
function groupCard(s, g, x, y, w, h, style) {
  box(s, [{ text: g.id + "  ", options: { fontSize: 10.5 } }, { text: g.name, options: { bold: true, fontSize: 12.5 } }], x, y, w, 0.5, style, { align: "left", margin: 8 });
  card(s, x, y + 0.5, w, h - 0.5);
  const runs = [];
  LEAF(g.id).forEach((m) => {
    const tag = m.status === "확장" ? ` ${STG[m.stage]}` : "";
    runs.push({ text: "● ", options: { color: ST_COLOR[m.status], fontSize: 9 } });
    runs.push({ text: m.name + tag, options: { fontSize: 10.5, color: C.text1 } });
    runs.push({ text: (m.screen ? "  " + m.screen : "  –"), options: { fontSize: 8.5, color: C.accent5, breakLine: true } });
  });
  s.addText(runs, { x: x + 0.1, y: y + 0.58, w: w - 0.2, h: h - 0.65, fontFace: F, valign: "top", margin: 0, paraSpaceAfter: 2.5, isTextBox: true, objectName: "menus " + g.id });
}
const SECT = { SYS: "01 시스템 관리 (SYS)", SAS: "02 SaaS 운영 (SAS)", MES: "03 MES 업무 (MES)" };
function areaSlides(a, perSlide, cols) {
  const gs = GRP(a.id);
  for (let i = 0; i < gs.length; i += perSlide) {
    const part = gs.slice(i, i + perSlide);
    const s = content(`${a.name} 메뉴${gs.length > perSlide ? ` (${Math.floor(i / perSlide) + 1}/${Math.ceil(gs.length / perSlide)})` : ""}`, SECT[a.id]);
    const w = (12.33 - (cols - 1) * 0.15) / cols;
    const rows = Math.ceil(part.length / cols), rh = rows === 1 ? 4.95 : 2.45;
    part.forEach((g, j) => groupCard(s, g, 0.5 + (j % cols) * (w + 0.15), TOP + Math.floor(j / cols) * (rh + 0.1), w, rh, AREA_STYLE[a.id]));
    legend(s, 6.55);
    s.addNotes(`${a.name}: ${a.desc} 각 메뉴 옆의 회색 글씨는 05 명세 §10의 화면 ID이며, 같은 화면을 여러 메뉴가 쓸 수 있습니다. 자세한 표는 07 메뉴구성도.md §3에 있습니다.`);
  }
}

// 1 표지
pres.addSection({ title: "표지·개요" });
{
  const s = pres.addSlide({ masterName: "TITLE", sectionTitle: "표지·개요" });
  s.addText("MES 메뉴 구성도", { placeholder: "title" });
  s.addText("시스템 관리 · SaaS 운영 · MES 업무 — 3개 영역의 메뉴와 모듈별 개발 분기 기준", { placeholder: "sub" });
  s.addText(`${DOCNO} ${DOCNAME} · v${VERSION} · ${DOCDATE}`, { placeholder: "meta" });
  s.addNotes("이 메뉴 구성은 이후 모듈별 기능 개발의 분기 기준으로 사용합니다. 원본 데이터는 docs/07_메뉴구성/menu.json, 설명 문서는 07_메뉴구성도.md입니다.");
}
{
  const s = content("메뉴는 3개 영역, 3단계 구조입니다", "표지·개요");
  const w = (12.33 - 0.4) / 3;
  AREAS.forEach((a, i) => {
    const x = 0.5 + i * (w + 0.2), ls = ALL.filter((m) => m.id.startsWith(a.id));
    box(s, [{ text: a.name, options: { bold: true, fontSize: 18, breakLine: true } }, { text: a.en, options: { fontSize: 11 } }], x, TOP, w, 0.95, AREA_STYLE[a.id], { margin: 8 });
    card(s, x, TOP + 0.95, w, 2.9);
    txt(s, a.desc, x + 0.15, TOP + 1.08, w - 0.3, 1.2, { size: 11.5 });
    txt(s, [{ text: `그룹 ${GRP(a.id).length}`, options: { bold: true } }, { text: `  ·  메뉴 ${ls.length}`, options: { bold: true } }, { text: `\n기존 ${ls.filter((m) => m.status === "기존").length} · 신규 ${ls.filter((m) => m.status === "신규").length} · 확장 ${ls.filter((m) => m.status === "확장").length}`, options: { color: C.accent5 } }], x + 0.15, TOP + 2.45, w - 0.3, 0.9, { size: 12.5 });
    txt(s, "대상: " + a.scope, x + 0.15, TOP + 3.4, w - 0.3, 0.35, { size: 10.5, color: C.accent5 });
  });
  box(s, [{ text: "구조  ", options: { bold: true, color: C.accent2 } }, { text: "영역 (SYS / SAS / MES)  →  그룹 (예: MES-07 생산실적 관리)  →  메뉴 (예: MES-07-03 실적 입력). 그룹이 기능 개발의 묶음 단위입니다." }], 0.5, TOP + 4.1, 12.33, 0.65, "key", { size: 12.5, align: "left", margin: 12 });
  txt(s, "모든 메뉴에는 메뉴 ID · 기능 모듈 키 · 05 명세 화면 ID · 역할 · 단계가 붙어 있습니다.", 0.5, TOP + 4.95, 12.33, 0.35, { size: 11.5, color: C.accent5 });
  s.addNotes("영역은 세 개입니다. 시스템 관리는 고객사 관리자도 일부 쓰고, SaaS 운영은 플랫폼 운영자만 봅니다. MES 업무는 공장 사용자가 로그인 후 공장을 선택해 사용합니다.");
}
{
  const s = content("메뉴 한 줄이 가지는 정보와 읽는 법", "표지·개요");
  table(s, [
    ["속성", "내용", "개발 분기에서의 쓰임"],
    ["메뉴 ID", "MES-07-03 형식 (영역-그룹-메뉴). 한번 정하면 바꾸지 않음", "권한·고객사 설정이 참조하는 고정 키"],
    ["기능 모듈 키", "예: MES_QC. 고객사별로 켜고 끄는 단위", "모듈 비활성 시 메뉴 숨김 · API 거부"],
    ["파트 / 기능 ID", "05 명세의 파트(PLT·MD…)와 03 §6 기능 ID", "소스 패키지·담당 파트 결정"],
    ["화면 ID", "05 명세 §10의 W-(웹) / T-(현장) 화면", "화면 → API(§11) → 테이블(§14) 추적"],
    ["단계", "1차 Core · 2차 Standard · 3차 Advanced", "개발 순서"],
    ["역할", "메뉴를 볼 수 있는 기본 역할", "역할별 메뉴 권한의 초기값"],
    ["상태", "기존(명세에 화면 있음) · 신규(설계 필요) · 확장(2·3차)", "추가 설계 필요 범위 파악"],
  ], 0.5, TOP, [1.9, 5.9, 4.53], { size: 11.5, hsize: 12, rowH: 0.52, boldFirst: true, name: "attrs" });
  legend(s, TOP + 4.5);
  s.addNotes("메뉴 하나를 개발 항목으로 보면 이 표의 속성이 모두 정해져 있어야 합니다. 상태가 신규인 메뉴는 개발 전에 화면·API·테이블 설계가 먼저 필요합니다.");
}

// 영역별
const SA = AREAS.find((a) => a.id === "SYS"), SS = AREAS.find((a) => a.id === "SAS"), SM = AREAS.find((a) => a.id === "MES");
section("01", "시스템 관리 (SYS)", "백본: 사용자 · 권한 · 기준코드 · 메뉴 · 로그 · 설정 · 연동");
areaSlides(SA, 4, 4);
section("02", "SaaS 운영 (SAS)", "고객사 운영: 기능 설정 · DB 연결 · 백업·복구 · 이용 한도 · 구독·계약 (플랫폼 운영자 전용)");
areaSlides(SS, 4, 4);
{
  const s = content("SaaS 운영은 새 파트(SAS) 설계가 필요합니다", "02 SaaS 운영 (SAS)");
  table(s, [
    ["기능 (제안)", "메뉴", "핵심 내용"],
    ["SAS-F01 고객사 수명주기", "SAS-01", "등록 · 활성/중지/해지 · 초기 세팅(프로비저닝) · 관리자 계정"],
    ["SAS-F02 기능 설정", "SAS-02", "모듈 활성화 · 고객사별 설정 · 업종 프로파일(단위 기본값 시드)"],
    ["SAS-F03 DB 연결", "SAS-03", "접속 정보(암호화) · 공유/전용 DB · 스키마 버전·마이그레이션"],
    ["SAS-F04 백업·복구", "SAS-04", "정책 · 실행 이력 · 복구(2인 승인, 감사로그)"],
    ["SAS-F05 이용 한도", "SAS-05", "사용자·공장 수 제한 · 사용 현황 · 초과 알림"],
    ["SAS-F06 구독·계약", "SAS-06", "플랜(포함 모듈·한도) · 계약 · 갱신 알림 · 청구(2차)"],
    ["SAS-F07 운영 현황", "SAS-07", "고객사 서비스 현황 · 공지 (제안)"],
  ], 0.5, TOP, [3.0, 1.3, 8.03], { size: 11.5, hsize: 12, rowH: 0.5, boldFirst: true, name: "sas" });
  box(s, "SAS 기능 ID와 파트는 이 문서의 제안입니다. 승인되면 03 전체 운영명세서(파트·테이블 소유·기능 ID)와 SPEC/FLOW-SAS를 새로 만듭니다. 호출 방향: SAS → PLT. 업무 파트는 SAS를 직접 호출하지 않고 PLT의 설정·권한 조회를 경유합니다.", 0.5, TOP + 4.35, 12.33, 0.9, "warn", { size: 11.5, align: "left", margin: 12 });
  s.addNotes("현재 9개 파트에는 요금제·계약·한도·백업·DB 연결이 없습니다. 이 메뉴 요구에 맞추려면 SAS 파트를 새로 설계해야 합니다.");
}
section("03", "MES 업무 (MES)", "공장 업무 메뉴: 기준정보 · 계획·작업지시 · 실적 · 품질 · LOT · 재고 · 설비 · 대시보드");
areaSlides(SM, 3, 3);

// 모듈
section("04", "기능 모듈과 개발 분기", "고객사별 켜기·끄기 단위와 개발 분기 규칙");
{
  const half = Math.ceil(MODS.length / 2);
  [MODS.slice(0, half), MODS.slice(half)].forEach((ms, i) => {
    const s = content(`기능 모듈 카탈로그 (${i + 1}/2)`, "04 기능 모듈과 개발 분기");
    table(s, [["모듈 키", "모듈", "구분", "단계", "메뉴", "설명"]].concat(ms.map((m) => [m.key, m.name, m.kind, STG[m.stage], String(ALL.filter((x) => x.module === m.key).length), m.desc])), 0.5, TOP, [1.8, 3.0, 1.2, 0.8, 0.8, 4.73], { size: 11, hsize: 12, rowH: 0.36, boldFirst: true, name: "modules" });
    if (i === 1) box(s, "필수 모듈은 끌 수 없고, 선택 모듈은 SaaS 운영 > 고객사별 기능 설정에서 켭니다. 구독 플랜이 포함한 모듈만 켤 수 있습니다. 꺼진 모듈은 메뉴를 숨기고 API를 거부하며 데이터는 지우지 않습니다.", 0.5, TOP + 4.3, 12.33, 0.85, "key", { size: 12, align: "left", margin: 12 });
    s.addNotes("모듈 키는 고객사별 기능 설정과 메뉴 표시, API 접근 제어에 모두 쓰입니다. 한 메뉴는 정확히 한 모듈에 속합니다.");
  });
}
{
  const s = content("모듈별 개발 분기 규칙", "04 기능 모듈과 개발 분기");
  table(s, [
    ["항목", "규칙"],
    ["개발 단위", "그룹(2단계) 하나 = 기능 개발 묶음 하나. 예: MES-07 생산실적 관리"],
    ["브랜치", "feature/{그룹 ID 소문자}-{영문 키워드}. 예: feature/mes-07-production-result"],
    ["추적 경로", "메뉴 ID → 화면 ID(05 §10) → API(§11) → 테이블(§14)"],
    ["소스 패키지", "메뉴의 파트: plt · md · unit · inv · lot · wo · prd · qc · integration · (신규) sas"],
    ["메뉴 ID", "한번 정하면 변경하지 않음. 없앨 때는 '폐기' 표시"],
    ["개발 순서", "SYS-01~03 → SYS-04 → 기준정보(MES-01~03) → 작업지시(MES-06) → 재고·LOT(MES-10·09) → 실적(MES-07) → 품질(MES-08) → SAS"],
  ], 0.5, TOP, [2.2, 10.13], { size: 12, hsize: 12.5, rowH: 0.62, boldFirst: true, name: "branch" });
  box(s, "SAS-01~03(고객사 등록·기능 설정·DB 연결)은 멀티테넌시 방식 결정 뒤에 앞당겨야 할 수 있습니다.", 0.5, TOP + 4.6, 12.33, 0.55, "warn", { size: 12, align: "left", margin: 12 });
  s.addNotes("개발은 메뉴 그룹 단위로 분기합니다. 같은 화면을 여러 메뉴가 공유할 수 있으므로 화면 ID 기준으로 중복 개발을 피합니다.");
}

// 결정
section("05", "새로 정해야 할 것", "이 메뉴 구성 때문에 생기는 결정·설계 항목");
{
  const s = content("멀티테넌시 방식 결정이 가장 큽니다 (D-ARC-01 제안)", "05 새로 정해야 할 것");
  const O = [
    ["① 공유 DB 전용", "모든 고객사가 한 DB, tenant_id로 구분", "운영 단순 · 비용 낮음\n고객사별 백업·복구가 어렵고 이웃 영향", "warn"],
    ["② 고객사별 DB 전용", "고객사마다 DB 1개", "격리·백업·복구 쉬움\n운영·마이그레이션 부담 큼", "soft"],
    ["③ 혼합 (권장 검토)", "기본 공유, 요구 시 전용 DB + 관리 DB(control plane)", "메뉴 요구 모두 충족\ntenant_id는 전 테이블 유지, 접속만 고객사별 라우팅", "ok"],
  ];
  O.forEach(([t, a, b, st], i) => {
    const x = 0.5 + i * 4.15;
    box(s, [{ text: t, options: { bold: true, fontSize: 14, breakLine: true } }, { text: a, options: { fontSize: 10.5 } }], x, TOP, 4.03, 1.0, st, { margin: 8 });
    card(s, x, TOP + 1.0, 4.03, 1.7);
    txt(s, b, x + 0.15, TOP + 1.15, 3.75, 1.4, { size: 12 });
  });
  box(s, "'고객사별 DB 연결'과 '고객사별 백업·복구' 메뉴는 ②·③을 전제합니다. 현재 03·DDL은 ①입니다. MariaDB에는 RLS가 없으므로 어느 방식이든 저장소 공통 기반 클래스가 tenant_id 조건을 강제해야 합니다.", 0.5, TOP + 2.95, 12.33, 0.85, "key", { size: 12, align: "left", margin: 12 });
  txt(s, "영향: 03 §3·§13 · 코드 생성 가이드 §9 · DDL(MariaDB 변환) · SAS 설계 · 백업·복구", 0.5, TOP + 4.0, 12.33, 0.35, { size: 11.5, color: C.accent5 });
  s.addNotes("고객사별 DB 연결이라는 메뉴가 있다는 것은 고객사마다 DB가 따로일 수 있다는 뜻입니다. 현재 문서는 공유 DB를 가정하므로 방식을 결정해야 합니다.");
}
{
  const s = content("그 밖의 신규·확인 항목", "05 새로 정해야 할 것");
  table(s, [
    ["#", "항목", "내용"],
    ["1", "SAS 파트 신설", "SAS-F01~F07 제안. 03 파트·테이블 소유·기능 ID 반영 필요"],
    ["2", "메뉴 마스터 (PLT-F11)", "메뉴 트리·다국어명·역할·모듈 매핑 테이블. menu.json이 시드"],
    ["3", "로그 관리 (PLT-F12)", "접속·API 호출·오류 로그의 종류와 보관 기간"],
    ["4", "설비그룹", "현재 MD는 설비→작업장(AREA/LINE)만. equipment_group 추가 여부"],
    ["5", "SaaS 전용 역할", "SAAS_OPS, SAAS_BILLING 신설. TENANT_ADMIN은 SaaS 메뉴 불가"],
    ["6", "설비 모니터링·대시보드", "명세에 화면·테이블 없음. 1차는 설비 현황만, OEE 등은 2차"],
    ["7", "전광판(B) 인증", "로그인 없는 표시 전용 화면의 인증 방식"],
    ["8", "구독 플랜·한도 항목", "플랜 종류, 사용자·공장 수 외 한도(저장 용량·API 호출량)"],
    ["9", "청구·정산", "자체 구현 vs 외부 결제 서비스"],
  ], 0.5, TOP, [0.5, 3.2, 8.63], { size: 11.5, hsize: 12, rowH: 0.5, name: "open" });
  s.addNotes("모두 이 메뉴 구성에서 새로 생긴 항목입니다. 결정되면 03 전체 운영명세서와 01 결정 체크리스트에 반영하고 버전을 올립니다.");
}
