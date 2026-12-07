# MES 프로젝트

여러 고객사에 맞춰 적용하는 MES 패키지. 현재는 설계 문서 단계이며, 프로그램 소스는 문서를 기준으로 생성한다.

## 문서 위치
- 문서 목록: `docs/README.md`
- 기준 규칙: `docs/03_전체명세/03_전체_운영명세서.md` (파트 구조, 이름 규칙, 상태·이벤트·오류 코드, 테이블 소유)
- 파트별 명세: `docs/05_파트명세/SPEC-*.md`, 처리흐름: `docs/04_처리흐름/FLOW-*.md`
- DB 스키마: `docs/dev/schema.sql` (MariaDB 10.11 기준, 실행 검증됨. 원본은 각 SPEC의 §14 DDL이며 `python3 docs/tools/build_schema.py`로 만든다. DDL 규칙은 SPEC-PLT §14.1)
- MariaDB 다국어 설정: `docs/06_환경설정/06_MariaDB_다국어_환경설정.md` — 문자 집합 `utf8mb4`, 코드 컬럼 `utf8mb4_nopad_bin`, 이름 컬럼 `utf8mb4_unicode_ci`, 시각 `DATETIME(6)`(UTC)
- 코드 생성 절차와 규칙: `docs/dev/코드생성_가이드.md` — 소스를 만들거나 고치기 전에 반드시 읽는다

## 핵심 규칙
- 문서의 테이블·컬럼·상태 코드·기능 ID·이벤트·오류 코드 이름을 바꾸지 않는다.
- 재고 변경은 `InventoryService.post`, LOT 상태는 `LotStateMachine`, 채번은 `NumberingService`, 단위 환산은 `UnitService`로만 한다.
- 수량은 고정 소수 `Quantity(value, unit)`. float/double 금지.
- 파트 호출 방향과 테이블 소유를 지킨다. 반대 방향은 outbox 이벤트로.
- 문서와 소스가 다르면 문서를 먼저 고치고(변경 이력 포함) 소스를 맞춘다.

## PPT 재생성
`docs/tools/build_all.js` (덱 본문은 `docs/tools/decks/`, 공통 도우미는 `docs/tools/lib/`).

## 문서 버전 규칙
- 문서 내용을 바꾸면 **버전도 함께 올린다**: 헤더 버전 · 변경 이력 · PPT 파일명(`_v버전.pptx`) · README 링크. 번호 문서(01~05)는 md와 PPT가 같은 버전.
- 오타·설명·정정 = 패치(x.y.Z), 기능·항목·슬라이드·규칙 추가 = 마이너(x.Y), 구조 개편 = 메이저(X).
- 버전 원본은 `docs/tools/versions.json`. `python3 docs/tools/bump_version.py <01~05|SPEC-XXX> <버전> "<내용>"`로 올리고 PPT를 다시 만든 뒤, 커밋 전에 `python3 docs/tools/check_versions.py`로 점검한다.

## 기술 스택 (확정)
- **Python + MariaDB, 웹서비스**로 구현한다(D-TEC-01·03, D-FLD-11). 웹 프레임워크·Python 버전·MariaDB 버전은 미정.
- Python 패키지 이름: PLT=`plt`(`platform`은 표준 모듈과 충돌), IF=`integration`(`if`는 예약어). 나머지는 파트 코드 소문자. URL 경로는 문서 그대로(`/api/v1/if/...`).
- 수량은 `decimal.Decimal`(문자열로 생성)만. `float`는 DB에 오류 없이 반올림되어 들어가므로 API 입구에서 막는다.
- MariaDB는 RLS가 없다. 모든 쿼리는 저장소 공통 기반 클래스를 거쳐 `tenant_id` 조건이 항상 붙어야 한다.
- 접속마다 격리 수준 `READ COMMITTED`와 `innodb_lock_wait_timeout=5`를 설정한다(기본은 REPEATABLE-READ, 50초).
- 상세 규칙: `docs/dev/코드생성_가이드.md` §7, §9.
