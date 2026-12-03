pres.title = "MariaDB 다국어 환경설정";
function code(s, text, x, y, w, h, size) {
  s.addText(text, { x, y, w, h, fontFace: "Courier New", fontSize: size || 10.5, color: C.text1, fill: { color: C.background2 }, line: { color: C.background2 }, valign: "top", margin: 8, isTextBox: true, objectName: "code" });
}
const VERIFIED = "MariaDB 10.11.14에서 실제 실행해 확인한 값";

// 1. Title
pres.addSection({ title: "표지·개요" });
{
  const s = pres.addSlide({ masterName: "TITLE", sectionTitle: "표지·개요" });
  s.addText("MariaDB 다국어 환경설정", { placeholder: "title" });
  s.addText("한국어 · 영어 · 베트남어 · 중국어 데이터를 깨짐 없이 저장·검색·정렬하기 위한\n서버 · 컬럼 · 접속 · 파일 설정과 점검 방법 (MariaDB 10.11.14에서 실제 실행해 검증)", { placeholder: "sub" });
  s.addText(`${DOCNO} ${DOCNAME} · v${VERSION} · ${DOCDATE}`, { placeholder: "meta" });
  s.addNotes("이 자료의 측정 결과는 모두 MariaDB 10.11.14에서 직접 실행해 얻은 값입니다. 원본은 docs/06_환경설정/06_MariaDB_다국어_환경설정.md이며, 서버 설정 파일(mariadb-i18n.cnf)과 점검 스크립트(mariadb-i18n-verify.sql)가 함께 있습니다.");
}
{
  const s = content("한 줄 결론과 핵심 설정", "표지·개요");
  box(s, [{ text: "한 줄 결론  ", options: { bold: true, color: C.accent2 } }, { text: "문자 집합은 utf8mb4, 이름·번역문은 unicode_ci, 코드·번호는 nopad_bin. 서버부터 접속·파일까지 전 구간이 같은 문자 집합이어야 합니다." }], 0.5, TOP, 12.33, 0.7, "key", { size: 13, align: "left", margin: 12 });
  table(s, [
    ["구간", "설정", "값"],
    ["서버", "character-set-server / collation-server", "utf8mb4 / utf8mb4_unicode_ci"],
    ["서버", "sql_mode", "STRICT_ALL_TABLES 포함 (엄격 모드)"],
    ["서버", "default_time_zone", "+00:00 (시각은 UTC 저장)"],
    ["DB · 테이블", "CHARACTER SET / COLLATE", "utf8mb4 / utf8mb4_unicode_ci (항상 명시)"],
    ["이름 · 번역문 · 메모", "VARCHAR / TEXT", "테이블 기본값 (unicode_ci)"],
    ["코드 · 번호", "컬럼 정렬 규칙", "utf8mb4_nopad_bin (대소문자·끝 공백 구분)"],
    ["언어 코드 · 상태 코드", "문자 집합", "ascii + ascii_bin"],
    ["접속", "클라이언트 문자 집합", "utf8mb4"],
    ["파일 (CSV 등)", "인코딩", "UTF-8 (BOM 제거)"],
  ], 0.5, TOP + 0.95, [2.6, 4.4, 5.33], { size: 12, hsize: 12.5, rowH: 0.44, boldFirst: true, name: "summary" });
  s.addNotes("가장 중요한 설정만 모았습니다. 한 구간이라도 utf8mb4가 아니면 저장이 거부되거나 값이 조용히 망가집니다.");
}

// ======================================================================
section("01", "문자 집합과 서버 설정", "utf8mb4를 쓰는 이유와 서버 · DB · 테이블 설정");
const A = "01 문자 집합과 서버 설정";
{
  const s = content("왜 utf8mb4인가: MariaDB의 utf8은 3바이트입니다", A);
  const C1 = [
    ["utf8 (= utf8mb3)", "한 글자 최대 3바이트", "한글·영문·중문은 저장\n이모지·희귀 한자는 거부\nIncorrect string value (오류 1366)", "ng"],
    ["utf8mb4", "한 글자 최대 4바이트", "모든 문자 저장\nMES 표준", "ok"],
  ];
  C1.forEach(([t, a, b, st], i) => {
    const y = TOP + i * 1.75;
    box(s, [{ text: t, options: { bold: true, fontSize: 15, breakLine: true } }, { text: a, options: { fontSize: 11 } }], 0.5, y, 2.5, 1.55, st, { margin: 6 });
    card(s, 3.15, y, 3.0, 1.55);
    txt(s, b, 3.3, y + 0.15, 2.75, 1.3, { size: 12 });
  });
  box(s, "NVARCHAR · NCHAR도 utf8mb3로 잡혀 이점이 없습니다. 쓰지 않습니다.", 0.5, TOP + 3.65, 5.65, 0.55, "soft", { size: 11.5, align: "left", margin: 10 });
  txt(s, "언어별 저장 결과 (" + VERIFIED + ")", 6.5, TOP, 6.3, 0.35, { size: 13, bold: true, color: C.text2 });
  table(s, [
    ["언어", "예", "글자", "바이트"],
    ["한국어", "알루미늄 판재 1.0T", "12", "24"],
    ["영어", "Aluminum Sheet 1.0T", "19", "19"],
    ["베트남어", "Tấm nhôm 1.0T", "13", "16"],
    ["중국어", "铝板 1.0T", "7", "11"],
    ["일본어", "アルミ板 1.0T", "9", "17"],
    ["태국어", "แผ่นอะลูมิเนียม 1.0T", "20", "50"],
    ["이모지·희귀 한자", "품질 ✅ 🔧 𠮷", "8", "20"],
  ], 6.5, TOP + 0.4, [1.5, 2.75, 0.9, 1.18], { size: 11, hsize: 12, rowH: 0.46, boldFirst: true, name: "langs" });
  txt(s, "VARCHAR(n)의 n은 글자 수입니다. 바이트는 언어마다 다릅니다 (한글 3, 이모지 4).", 6.5, TOP + 4.35, 6.3, 0.5, { size: 11.5, color: C.accent5 });
  s.addNotes("MariaDB에서 utf8은 utf8mb3의 별칭입니다. 한글은 3바이트라 저장되지만 이모지와 일부 한자는 4바이트라 거부됩니다. 새 시스템은 처음부터 utf8mb4로 만듭니다.");
}
{
  const s = content("서버 설정 (mariadb-i18n.cnf)", A);
  code(s, "[client]\ndefault-character-set = utf8mb4\n[mysql]\ndefault-character-set = utf8mb4\n[mysqldump]\ndefault-character-set = utf8mb4\n\n[mysqld]\ncharacter-set-server = utf8mb4\ncollation-server     = utf8mb4_unicode_ci\nsql_mode = STRICT_ALL_TABLES,\n  ERROR_FOR_DIVISION_BY_ZERO,\n  NO_ZERO_DATE,NO_ZERO_IN_DATE,\n  NO_ENGINE_SUBSTITUTION\ndefault_time_zone = +00:00\ninnodb_default_row_format = dynamic", 0.5, TOP, 6.2, 4.9, 10.5);
  table(s, [
    ["설정", "왜 필요한가"],
    ["character-set-server\ncollation-server", "새 DB·테이블의 기본값. 빠뜨리면 옛 기본값(latin1 등)으로 만들어져 한글이 깨짐"],
    ["[client] [mysql]\n[mysqldump]", "명령줄 도구가 UTF-8로 주고받게 함"],
    ["STRICT_ALL_TABLES", "엄격 모드. 길이 초과를 조용히 자르지 않고 오류(1406)"],
    ["default_time_zone", "시각을 UTC로 저장, 화면에서 공장 시간대로 변환"],
    ["innodb_default_row_format", "긴 문자열 인덱스 지원 (dynamic, 명시)"],
  ], 6.9, TOP, [2.4, 3.53], { size: 10.5, hsize: 11.5, rowH: 0.72, boldFirst: true, name: "cnf" });
  box(s, "설정 파일에 넣고 서버를 재시작합니다.", 6.9, TOP + 4.5, 5.93, 0.4, "soft", { size: 11, align: "left", margin: 10 });
  s.addNotes("권장 설정 파일은 docs/06_환경설정/mariadb-i18n.cnf에 있습니다. 이 파일로 기동한 서버에서 점검 스크립트 20개 항목이 모두 통과했습니다.");
}
{
  const s = content("DB · 테이블 · 컬럼 만들기", A);
  code(s, "CREATE DATABASE mes\n  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;\n\nCREATE TABLE item (\n  id        UUID NOT NULL PRIMARY KEY,\n  tenant_id UUID NOT NULL,\n  item_code VARCHAR(30)\n    CHARACTER SET utf8mb4\n    COLLATE utf8mb4_nopad_bin NOT NULL,\n  item_name VARCHAR(200) NOT NULL,\n  ext       JSON NOT NULL DEFAULT '{}',\n  UNIQUE KEY uq_item_code (tenant_id, item_code)\n) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4\n  COLLATE=utf8mb4_unicode_ci;", 0.5, TOP, 6.4, 4.9, 10.5);
  const R = ["DB와 테이블에 utf8mb4 + utf8mb4_unicode_ci를 항상 명시 (서버 기본값에 기대지 않음)", "코드·번호 컬럼만 컬럼 단위로 utf8mb4_nopad_bin", "문자 집합을 utf8로 쓰지 않음 (utf8mb3)", "NVARCHAR · NCHAR 사용 금지", "같은 의미의 컬럼은 모든 테이블에서 같은 정렬 규칙"];
  R.forEach((t, i) => { num(s, i + 1, 7.2, TOP + i * 0.95, 0.42, C.text2, C.background1, 12); txt(s, t, 7.8, TOP + i * 0.95 - 0.03, 5.0, 0.85, { size: 12.5, valign: "middle" }); });
  s.addNotes("이름 컬럼은 테이블 기본값(unicode_ci)을 그대로 쓰고, 코드·번호만 nopad_bin을 지정합니다.");
}

// ======================================================================
section("02", "컬럼 타입과 정렬 규칙", "무엇을 어떤 타입으로 만들고,\n어떤 정렬 규칙을 쓸지");
const B = "02 컬럼 타입과 정렬 규칙";
{
  const s = content("컬럼 타입 기준표", B);
  table(s, [
    ["컬럼 종류", "예", "타입", "문자 집합 · 정렬 규칙"],
    ["업무 번호 · 코드", "item_code, lot_no, wo_no", "VARCHAR(30~50)", "utf8mb4 · nopad_bin"],
    ["상태 · 유형 값", "status, lot_class", "VARCHAR(20)", "ascii · ascii_bin"],
    ["언어 코드", "lang (ko, en, vi, zh-CN)", "VARCHAR(10)", "ascii · ascii_bin"],
    ["이름", "item_name, partner_name", "VARCHAR(200)", "utf8mb4 · unicode_ci"],
    ["번역문", "i18n_text.value", "VARCHAR(1000)", "utf8mb4 · unicode_ci"],
    ["메모 · 사유", "memo, reason", "TEXT", "utf8mb4 · unicode_ci"],
    ["라벨 템플릿 본문", "label_template.body", "MEDIUMTEXT", "utf8mb4 · utf8mb4_bin"],
    ["고객사 확장 속성", "ext", "JSON", "자동 (LONGTEXT, utf8mb4_bin)"],
    ["일시 / 업무 일자", "created_at / plan_date", "DATETIME(6) / DATE", "UTC 저장 / 공장 현지 날짜"],
    ["수량 / 식별자", "qty / id", "DECIMAL(18,6) / UUID", "UUID는 10.7 이상"],
  ], 0.5, TOP, [2.4, 3.4, 2.5, 4.03], { size: 11.5, hsize: 12.5, rowH: 0.46, boldFirst: true, name: "types" });
  box(s, "JSON은 별도 형식이 아니라 LONGTEXT입니다. JSON으로 선언하면 utf8mb4_bin과 JSON_VALID 검사가 자동으로 붙고, 한글 키·값 조회와 잘못된 JSON 거부(오류 4025)를 확인했습니다.", 0.5, TOP + 5.15, 12.33, 0.4, "soft", { size: 10.5, align: "left", margin: 8 });
  s.addNotes("고객사 코드에는 한글이 섞일 수 있어 코드 컬럼은 ascii로 제한하지 않고 utf8mb4_nopad_bin을 씁니다. 상태 값과 언어 코드는 영문만 들어가므로 ascii를 씁니다.");
}
{
  const s = content("정렬 규칙: 같다고 보는 범위가 다릅니다", B);
  txt(s, VERIFIED, 0.5, TOP - 0.05, 8, 0.3, { size: 11, color: C.accent5 });
  table(s, [
    ["비교", "utf8mb4_unicode_ci", "utf8mb4_bin", "utf8mb4_nopad_bin"],
    ["'A' = 'a'  (대소문자)", "같음", "다름", "다름"],
    ["'dung' = 'dũng'  (악센트)", "같음", "다름", "다름"],
    ["'a' = 'a␠'  (끝 공백)", "같음", "같음", "다름"],
  ], 0.5, TOP + 0.35, [4.2, 2.8, 2.6, 2.73], { size: 13, hsize: 13, rowH: 0.55, boldFirst: true, name: "collation" });
  const K = [
    ["이름 · 번역문 → unicode_ci", "대소문자·악센트 구분 없이 검색됩니다. LIKE '%dung%'이 Nguyễn Văn Dũng, NGUYEN VAN DUNG 둘 다 찾았습니다."],
    ["코드 · 번호 → nopad_bin", "끝 공백까지 구분합니다. utf8mb4_bin은 PAD SPACE라서 'a'와 'a '를 같게 봅니다."],
  ];
  K.forEach(([t, d], i) => {
    const x = 0.5 + i * 6.27;
    card(s, x, TOP + 3.0, 6.06, 2.05);
    txt(s, t, x + 0.25, TOP + 3.15, 5.6, 0.4, { size: 15, bold: true, color: C.text2 });
    txt(s, d, x + 0.25, TOP + 3.7, 5.6, 1.2, { size: 12.5 });
  });
  s.addNotes("이름은 사람이 검색하므로 구분 없이, 코드는 바코드 스캔값을 정확히 비교해야 하므로 엄격하게 비교합니다.");
}
{
  const s = content("코드 UNIQUE와 한국어 정렬 (시험 결과)", B);
  const T = [
    ["코드 컬럼 (nopad_bin)", "LOT-1 · lot-1 · LOT-1␠ 를 차례로 저장", "3건 모두 저장됨\n서로 다른 값으로 구분", "ok"],
    ["이름 컬럼 (unicode_ci) UNIQUE", "LOT-1 저장 후 lot-1 저장", "오류 1062 Duplicate entry\n같은 값으로 봄", "ng"],
  ];
  T.forEach(([t, a, b, st], i) => {
    const x = 0.5 + i * 6.27;
    card(s, x, TOP, 6.06, 2.5);
    txt(s, t, x + 0.25, TOP + 0.15, 5.6, 0.4, { size: 14, bold: true, color: C.text2 });
    txt(s, a, x + 0.25, TOP + 0.65, 5.6, 0.6, { size: 12 });
    box(s, b, x + 0.25, TOP + 1.4, 5.55, 0.9, st, { size: 12.5, bold: true });
  });
  card(s, 0.5, TOP + 2.75, 12.33, 2.3);
  txt(s, "한국어 정렬 (utf8mb4_unicode_ci)", 0.75, TOP + 2.9, 11.8, 0.4, { size: 14, bold: true, color: C.text2 });
  box(s, "Apple  <  banana  <  가  <  가나  <  각  <  나  <  다  <  마  <  하", 0.75, TOP + 3.4, 11.83, 0.65, "key", { size: 15, bold: true });
  txt(s, "영문 다음에 한글 가나다 순으로 정렬됩니다. 초성 검색(ㄱㅊㅅ → 김철수)은 DB가 제공하지 않으므로 응용 프로그램에서 처리합니다.", 0.75, TOP + 4.2, 11.8, 0.7, { size: 12 });
  s.addNotes("코드를 사람이 입력할 때 실수가 생기지 않도록, 입력 시 대문자·공백 제거로 정규화하는 규칙을 응용 프로그램에 두는 것을 권장합니다(미결 OI-ENV-03).");
}
{
  const s = content("정렬 규칙 섞임 오류 (1267)", B);
  txt(s, VERIFIED, 0.5, TOP - 0.05, 8, 0.3, { size: 11, color: C.accent5 });
  table(s, [
    ["서로 다른 컬럼을 = · JOIN으로 비교", "결과"],
    ["unicode_ci  ↔  general_ci", "오류 1267  Illegal mix of collations"],
    ["unicode_ci  ↔  nopad_bin", "오류 없음"],
    ["utf8mb4  ↔  latin1 (문자 집합이 다름)", "오류 없음 — 자동 변환되며 느려질 수 있어 피함"],
  ], 0.5, TOP + 0.35, [6.0, 6.33], { size: 12.5, hsize: 13, rowH: 0.62, boldFirst: true, name: "mix" });
  const R = [["컬럼 규칙을 통일", "같은 의미의 컬럼은 모든 테이블에서 같은 규칙. general_ci를 일부 테이블에만 쓰지 않습니다."], ["급할 때는 명시", "ON a.code = b.code COLLATE utf8mb4_unicode_ci"], ["새 정렬 규칙", "utf8mb4_uca1400_ai_ci(UCA 14.0)도 10.11.14에서 사용 가능. 기본값은 unicode_ci 권장 (미결 OI-ENV-02)"]];
  R.forEach(([t, d], i) => {
    const x = 0.5 + i * 4.18;
    card(s, x, TOP + 3.2, 3.97, 1.85);
    txt(s, t, x + 0.2, TOP + 3.3, 3.6, 0.4, { size: 14, bold: true, color: C.text2 });
    txt(s, d, x + 0.2, TOP + 3.8, 3.6, 1.2, { size: 11.5 });
  });
  s.addNotes("이 오류는 JOIN을 처음 쓰는 순간에 나므로 컬럼 정렬 규칙을 처음부터 통일해 두는 것이 가장 안전합니다.");
}
{
  const s = content("인덱스 · 행 크기 · 시각의 한계", B);
  const L = [
    ["인덱스 키 3,072바이트", "utf8mb4는 한 글자 4바이트\n→ VARCHAR(768)까지 단독 인덱스", ["VARCHAR(768) UNIQUE: 정상", "VARCHAR(769) 인덱스: 오류가 아니라 경고 1071, 앞 768자만 인덱싱", "769자 UNIQUE: 끝만 다른 값은 저장, 완전 동일 값은 오류 1062", "ascii VARCHAR(3072) UNIQUE: 정상"]],
    ["행 크기 65,535바이트", "VARCHAR(n)은 최대 n×4바이트로 계산", ["VARCHAR(4000) 5개: 오류 1118", "VARCHAR(4000) 1개 + TEXT 2개: 정상", "긴 텍스트는 TEXT로"]],
    ["TIMESTAMP 2038년", "10.11의 TIMESTAMP는 2038년까지", ["2040-01-01 삽입: 오류 1292", "DATETIME(6): 2040년 정상 저장", "시각은 DATETIME(6) + UTC"]],
  ];
  L.forEach(([t, d, items], i) => {
    const x = 0.5 + i * 4.18;
    card(s, x, TOP, 3.97, 4.55);
    txt(s, t, x + 0.2, TOP + 0.15, 3.6, 0.45, { size: 15, bold: true, color: C.text2 });
    txt(s, d, x + 0.2, TOP + 0.7, 3.6, 0.8, { size: 11.5, color: C.accent1, bold: true });
    items.forEach((it, k) => { s.addShape(SH.OVAL, { x: x + 0.22, y: TOP + 1.78 + k * 0.62, w: 0.13, h: 0.13, fill: { color: C.accent2 }, line: { color: C.accent2 }, objectName: "dot" }); txt(s, it, x + 0.5, TOP + 1.65 + k * 0.62, 3.3, 0.6, { size: 11 }); });
  });
  box(s, "규칙: 인덱스 컬럼은 VARCHAR(200) 이하, 복합 키 합계 3,072바이트 이하. 경고(1071)는 눈에 띄지 않으므로 DDL 실행 후 SHOW WARNINGS를 확인합니다.", 0.5, TOP + 4.7, 12.33, 0.6, "key", { size: 12, align: "left", margin: 12 });
  s.addNotes("실측값입니다. 특히 769자 인덱스가 오류가 아니라 경고로 끝나는 점을 놓치기 쉬워 DDL 실행 뒤 경고를 확인하는 습관이 필요합니다.");
}

// ======================================================================
section("03", "MES 다국어 구조 적용", "번역 테이블, 표시 언어 우선순위,\n접속·파일 입출력");
const Cc = "03 MES 다국어 구조 적용";
{
  const s = content("번역 테이블과 표시 언어 우선순위", Cc);
  code(s, "CREATE TABLE i18n_text (\n  id          UUID NOT NULL PRIMARY KEY,\n  tenant_id   UUID NOT NULL,\n  entity_type VARCHAR(30) CHARACTER SET ascii\n              COLLATE ascii_bin NOT NULL,\n  entity_id   UUID NOT NULL,\n  field       VARCHAR(30) CHARACTER SET ascii\n              COLLATE ascii_bin NOT NULL,\n  lang        VARCHAR(10) CHARACTER SET ascii\n              COLLATE ascii_bin NOT NULL,\n  value       VARCHAR(1000) NOT NULL,\n  UNIQUE KEY uq_i18n\n   (tenant_id,entity_type,entity_id,field,lang)\n) DEFAULT CHARSET=utf8mb4\n  COLLATE=utf8mb4_unicode_ci;", 0.5, TOP, 6.2, 4.3, 10);
  txt(s, "고유 키 크기: 16 + 30 + 16 + 30 + 10 = 102바이트 (한도 3,072)", 0.5, TOP + 4.4, 6.2, 0.4, { size: 11, color: C.accent5 });
  txt(s, "표시 언어를 찾는 순서", 7.0, TOP, 5.8, 0.35, { size: 14, bold: true, color: C.text2 });
  ["사용자 언어 (i18n_text)", "공장 기본 언어 (i18n_text)", "고객사 기본 언어 (원본 *_name)", "코드값"].forEach((t, i) => { box(s, `${i + 1}  ${t}`, 7.0, TOP + 0.45 + i * 0.62, 5.83, 0.5, i === 2 ? "warn" : "soft", { size: 12, align: "left", margin: 10 }); });
  txt(s, "실행 결과 (사용자 vi · 공장 en · 고객사 ko)", 7.0, TOP + 3.05, 5.8, 0.35, { size: 12, bold: true, color: C.text2 });
  table(s, [["품목", "표시 이름", "찾은 곳"], ["RM-0001", "Tấm nhôm", "사용자 언어(vi)"], ["RM-0002", "Bolt M8", "공장 언어(en)로 대체"], ["RM-0003", "도료", "원본(ko)"]], 7.0, TOP + 3.4, [1.3, 1.9, 2.63], { size: 11, hsize: 11.5, rowH: 0.4, boldFirst: true, name: "fallback" });
  s.addNotes("기본 언어 값은 원본 테이블의 *_name에 두고 다른 언어만 i18n_text에 둡니다. COALESCE로 우선순위 순서대로 찾는 조회를 실제로 실행해 결과를 확인했습니다.");
}
{
  const s = content("접속 구간: 하나라도 어긋나면 조용히 깨집니다", Cc);
  const N = ["클라이언트\n(앱·드라이버)", "접속\n(connection)", "서버", "데이터베이스", "테이블", "컬럼"];
  const w = 1.85, gap = (12.33 - 6 * w) / 5;
  N.forEach((t, i) => { const x = 0.5 + i * (w + gap); box(s, [{ text: t, options: { bold: true, fontSize: 11.5, breakLine: true } }, { text: "utf8mb4", options: { fontSize: 11 } }], x, TOP, w, 0.95, "key", { margin: 4 }); if (i < 5) line(s, x + w, TOP + 0.47, x + w + gap, TOP + 0.47, { color: C.text2, width: 1.75 }); });
  card(s, 0.5, TOP + 1.25, 6.06, 3.8);
  txt(s, "시험: latin1로 접속해 '한글 테스트' 저장", 0.75, TOP + 1.4, 5.6, 0.4, { size: 13.5, bold: true, color: C.text2 });
  code(s, "저장된 바이트:\nC3ADE280A2C593C3AA...\n(UTF-8이 한 번 더 인코딩됨)\n\nutf8mb4로 읽으면:\ní•œê¸€ í…ŒìŠ¤íŠ¸\n\nlatin1로 읽으면: 멀쩡해 보임", 0.75, TOP + 1.9, 5.56, 2.0, 10.5);
  box(s, "저장 시점에 이미 망가진 값 — 복구가 어렵습니다", 0.75, TOP + 4.1, 5.56, 0.7, "ng", { size: 12.5, bold: true });
  txt(s, "드라이버별 일반적인 설정 (적용 환경에서 확인)", 6.8, TOP + 1.3, 6.0, 0.4, { size: 13.5, bold: true, color: C.text2 });
  table(s, [["클라이언트", "설정"], ["공통", "접속 직후 SET NAMES utf8mb4"], ["Java (JDBC)", "Connector/J 기본 utf8mb4, characterEncoding=UTF-8 병기 가능"], ["Python", "charset='utf8mb4' (PyMySQL로 확인)"], [".NET (MySqlConnector)", "CharSet=utf8mb4"], ["Node.js (mysql2)", "charset: 'utf8mb4'"]], 6.8, TOP + 1.75, [2.2, 3.83], { size: 10.5, hsize: 11.5, rowH: 0.52, boldFirst: true, name: "drivers" });
  txt(s, "※ Python(PyMySQL)만 실행해 확인했고 나머지는 일반적인 값입니다.", 6.8, TOP + 4.95, 6.0, 0.3, { size: 10, color: C.accent5 });
  s.addNotes("접속 문자 집합이 틀리면 에러 없이 저장되어서 가장 위험합니다. 적용 후 점검 스크립트를 애플리케이션과 같은 접속 조건으로 실행해 확인합니다.");
}
{
  const s = content("CSV · 엑셀 파일과 덤프·복원", Cc);
  const P = [
    ["CSV의 BOM", ["엑셀 'CSV UTF-8'은 파일 맨 앞에 BOM(EF BB BF)을 붙임", "그대로 적재하면 첫 칸 값 앞에 BOM이 붙음", "시험: 머리글 code가 EFBBBF636F… (5글자)로 저장되어 code = 'code' 비교 실패"], "업로드 처리(IF-F01)에서 BOM 제거, 적재 시 CHARACTER SET utf8mb4 명시"],
    ["덤프 · 복원", ["mariadb-dump --default-character-set=utf8mb4", "다른 DB로 복원해 비교: 10건 모두 값 동일", "latin1로 덤프하면 한글이 ?? 로 저장되어 데이터가 사라짐"], "백업 스크립트에 문자 집합을 반드시 명시"],
  ];
  P.forEach(([t, items, fix], i) => {
    const x = 0.5 + i * 6.27;
    card(s, x, TOP, 6.06, 5.1);
    txt(s, t, x + 0.25, TOP + 0.15, 5.6, 0.45, { size: 16, bold: true, color: C.text2 });
    items.forEach((it, k) => { s.addShape(SH.OVAL, { x: x + 0.28, y: TOP + 0.95 + k * 0.95, w: 0.13, h: 0.13, fill: { color: C.accent2 }, line: { color: C.accent2 }, objectName: "dot" }); txt(s, it, x + 0.55, TOP + 0.8 + k * 0.95, 5.3, 0.9, { size: 12 }); });
    box(s, [{ text: "대책  ", options: { bold: true, color: C.accent2 } }, { text: fix }], x + 0.25, TOP + 3.95, 5.56, 0.9, "key", { size: 11.5, align: "left", margin: 10 });
  });
  s.addNotes("파일은 UTF-8, 덤프는 utf8mb4로 하되 BOM은 업로드 단계에서 제거합니다.");
}

// ======================================================================
section("04", "점검 · 오류 · 후속 작업", "환경 점검 스크립트, 자주 나는 오류,\nDDL 변환 결과(MariaDB로 바꾼 항목)");
const D = "04 점검 · 오류 · 후속 작업";
{
  const s = content("환경 점검 스크립트: 20개 항목", D);
  table(s, [
    ["구분", "항목"],
    ["서버 · 접속 (1~8)", "서버 문자 집합 · 기본 정렬 규칙 · 접속 문자 집합 3가지 · 엄격 모드 · 시간대 · 행 형식"],
    ["저장 (9~11)", "한국어 글자 수 · 이모지 포함 저장 · 베트남어 바이트 수"],
    ["거부해야 하는 것 (12~13)", "utf8mb3 컬럼의 이모지 · 길이 초과 입력"],
    ["정렬 규칙 (14~17)", "코드 대소문자·공백 구분 · 이름 검색 · 정렬 규칙 섞임 오류와 해결"],
    ["기타 (18~20)", "JSON 한글 값 · 잘못된 JSON 거부 · DATETIME(6) 2040년"],
  ], 0.5, TOP, [3.2, 9.13], { size: 12, hsize: 12.5, rowH: 0.52, boldFirst: true, name: "checks" });
  code(s, "mariadb --default-character-set=utf8mb4 -u root -p < mariadb-i18n-verify.sql", 0.5, TOP + 3.3, 12.33, 0.55, 11);
  const R = [["권장 설정으로 기동한 서버", "20개 전체 통과", "ok"], ["접속 문자 집합을 latin1로", "8건 FAIL", "ng"], ["엄격 모드를 끔", "2건 FAIL", "ng"]];
  R.forEach(([t, d, st], i) => { const x = 0.5 + i * 4.18; box(s, [{ text: t, options: { fontSize: 11.5, breakLine: true } }, { text: d, options: { bold: true, fontSize: 16 } }], x, TOP + 4.1, 3.97, 1.05, st, { margin: 6 }); });
  s.addNotes("서버를 만들거나 옮길 때, 접속 설정을 바꿀 때 실행합니다. 스크립트 자체도 정상 환경에서는 통과하고 틀린 설정에서는 실패하는 것을 확인했습니다.");
}
{
  const s = content("자주 나는 오류와 해결", D);
  table(s, [
    ["증상 · 오류", "원인", "해결"],
    ["한글이 ??? / í•œê¸€", "접속·덤프·파일 중 한 구간이 utf8mb4가 아님", "접속 설정 점검. 이미 저장된 값은 복구 어려움"],
    ["Incorrect string value (1366)", "컬럼이 utf8mb3, 4바이트 문자 거부", "컬럼·테이블을 utf8mb4로"],
    ["Data too long (1406)", "엄격 모드에서 길이 초과", "길이 늘리기·입력 검증, 엄격 모드는 끄지 않음"],
    ["Row size too large (1118)", "VARCHAR 합계 65,535바이트 초과", "긴 컬럼을 TEXT로"],
    ["Illegal mix of collations (1267)", "정렬 규칙이 다른 컬럼 비교", "규칙 통일 또는 COLLATE 명시"],
    ["Specified key was too long (경고 1071)", "인덱스 키 3,072바이트 초과", "컬럼 길이 축소, 복합 키 합계 확인"],
    ["Incorrect datetime value (1292)", "TIMESTAMP에 2038년 이후 값", "DATETIME(6) 사용"],
    ["CSV 첫 칸 값이 불일치", "파일 앞의 BOM", "업로드에서 BOM 제거"],
    ["기존 테이블이 utf8", "utf8 = utf8mb3", "ALTER TABLE … CONVERT TO CHARACTER SET utf8mb4 (인덱스 길이 재확인)"],
  ], 0.5, TOP, [3.6, 4.2, 4.53], { size: 10.5, hsize: 12, rowH: 0.5, boldFirst: true, name: "errors" });
  s.addNotes("실제로 나온 오류 번호와 메시지입니다.");
}
{
  const s = content("DDL 변환 결과: MariaDB로 바꾼 항목", D);
  box(s, [{ text: "확인  ", options: { bold: true, color: C.accent2 } }, { text: "03 전체 운영명세서, 05 파트별 DDL(§14), docs/dev/schema.sql은 MariaDB 10.11 기준이며 9개 파트를 실제 실행해 확인했습니다 (테이블 75 · 외래 키 212 · 트리거 9 · 프로시저 1)." }], 0.5, TOP, 12.33, 0.65, "key", { size: 12.5, align: "left", margin: 12 });
  table(s, [
    ["설계 구문", "MariaDB에서 쓰는 방식"],
    ["고객사별 행 격리 (RLS)", "DB에 없음 → 저장소 기반 클래스가 tenant_id 조건 강제 (가장 큰 설계 변경)"],
    ["컬럼 정의 안의 REFERENCES", "MariaDB가 무시함 → CONSTRAINT … FOREIGN KEY로 작성"],
    ["조건부 유일 인덱스 · NULL 같은 값 유일 키", "보이지 않는 생성 열(INVISIBLE)에 UNIQUE"],
    ["시각 · JSON · 배열", "DATETIME(6)(UTC) · JSON · JSON 배열 (GIN 인덱스 없음)"],
    ["도메인 타입 · 함수 인덱스", "컬럼에 직접 DECIMAL(18,6) · 로그인 ID는 unicode_nopad_ci 정렬"],
    ["불변 테이블 · 추적 함수", "UPDATE/DELETE 분리 트리거(SIGNAL) · lot_trace 프로시저(재귀 CTE)"],
    ["중복 무시 · 채번 · 행 잠금", "INSERT IGNORE · ON DUPLICATE KEY UPDATE … RETURNING · SKIP LOCKED"],
  ], 0.5, TOP + 0.85, [4.4, 7.93], { size: 11.5, hsize: 12, rowH: 0.5, boldFirst: true, name: "ddl changes" });
  const F = ["아직 미확인: 대용량 성능", "생성 열 유일 키 · JSON_CONTAINS 전체 검사", "10.11 외 버전 (OI-ENV-01)", "마이그레이션 도구의 DELIMITER 처리"];
  F.forEach((t, i) => { const x = 0.5 + i * 3.1; box(s, t, x, TOP + 4.6, 2.95, 0.75, "soft", { size: 11, align: "left", margin: 8 }); });
  s.addNotes("DDL은 MariaDB 10.11에서 실제로 실행해 확인했습니다. 특히 RLS가 없다는 점이 보안 설계를 바꿔, 저장소 기반 클래스가 tenant_id를 강제합니다. 대용량 성능과 다른 버전은 아직 확인하지 못했습니다.");
}
{
  const s = content("미결 사항", D);
  table(s, [
    ["ID", "내용", "영향"],
    ["OI-ENV-01", "MariaDB 버전 확정. 10.11.14에서 검증. UUID 타입은 10.7+, SKIP LOCKED는 10.6+ 필요. 지원 종료일은 공식 페이지 확인", "전체 DDL"],
    ["OI-ENV-02", "기본 정렬 규칙: utf8mb4_unicode_ci(기본안) vs utf8mb4_uca1400_ai_ci", "정렬·검색 결과"],
    ["OI-ENV-03", "코드 대소문자 구분(기본안) vs 입력 시 대문자 통일 후 무시", "코드 컬럼 규칙"],
    ["OI-ENV-04", "지원 언어 확정(태국어 등). 저장은 문제없으나 화면·라벨 프린터 글꼴 확인 필요", "라벨 출력(IF)"],
    ["OI-ENV-05", "미확인 사항: 드라이버별 설정, 복제·Galera, 10.6 이하·11.x 차이, Docker 이미지 기본 설정", "적용 환경에서 점검"],
  ], 0.5, TOP, [1.6, 8.7, 2.03], { size: 11.5, hsize: 12, rowH: 0.8, boldFirst: true, name: "open issues" });
  box(s, "원본: docs/06_환경설정/06_MariaDB_다국어_환경설정.md · mariadb-i18n.cnf · mariadb-i18n-verify.sql", 0.5, TOP + 5.1, 12.33, 0.4, "soft", { size: 11, align: "left", margin: 10 });
  s.addNotes("특히 OI-ENV-05는 이 환경에서 확인하지 못한 항목입니다. 실제 적용 환경에서 점검 스크립트로 확인해야 합니다.");
}
