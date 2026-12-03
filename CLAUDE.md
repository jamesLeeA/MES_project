# MES 프로젝트

여러 고객사에 맞춰 적용하는 MES 패키지. 현재는 설계 문서 단계이며, 프로그램 소스는 문서를 기준으로 생성한다.

## 문서 위치
- 문서 목록: `docs/README.md`
- 기준 규칙: `docs/03_전체명세/03_전체_운영명세서.md` (파트 구조, 이름 규칙, 상태·이벤트·오류 코드, 테이블 소유)
- 파트별 명세: `docs/05_파트명세/SPEC-*.md`, 처리흐름: `docs/04_처리흐름/FLOW-*.md`
- DB 스키마: `docs/dev/schema.sql`
- 코드 생성 절차와 규칙: `docs/dev/코드생성_가이드.md` — 소스를 만들거나 고치기 전에 반드시 읽는다

## 핵심 규칙
- 문서의 테이블·컬럼·상태 코드·기능 ID·이벤트·오류 코드 이름을 바꾸지 않는다.
- 재고 변경은 `InventoryService.post`, LOT 상태는 `LotStateMachine`, 채번은 `NumberingService`, 단위 환산은 `UomService`로만 한다.
- 수량은 고정 소수 `Quantity(value, uom)`. float/double 금지.
- 파트 호출 방향과 테이블 소유를 지킨다. 반대 방향은 outbox 이벤트로.
- 문서와 소스가 다르면 문서를 먼저 고치고(변경 이력 포함) 소스를 맞춘다.

## PPT 재생성
`docs/tools/build_all.js` (덱 본문은 `docs/tools/decks/`, 공통 도우미는 `docs/tools/lib/`).
