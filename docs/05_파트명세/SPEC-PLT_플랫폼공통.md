# SPEC-PLT 플랫폼 공통 운영명세서

| 항목 | 내용 |
|---|---|
| 문서 ID | SPEC-PLT |
| 버전 | v1.2 |
| 작성일 | 2026-12-03 |
| 상위 문서 | [03 전체 운영명세서](../03_전체명세/03_전체_운영명세서.md) |
| 관련 처리흐름 | [FLOW-PLT 플랫폼 공통 처리흐름](../04_처리흐름/FLOW-PLT_플랫폼공통.md) |
| 관련 문서 | [01 개발범위 정의서](../01_개발범위/01_개발범위_정의서.md) · [SPEC-UNIT](SPEC-UNIT_단위.md) · [SPEC-IF](SPEC-IF_연동출력.md) |

> PLT는 모든 파트가 쓰는 **바닥 층**이다. 테넌트 격리, 로그인, 권한, 다국어, 설정, 채번, 감사로그, 이벤트(outbox), 멱등성, 오류 응답을 한 곳에서 제공한다.
> PLT는 다른 파트를 호출하지 않는다(호출 방향의 끝). 다른 파트의 정보가 필요하면 PLT가 정의한 인터페이스(SPI)를 그 파트가 구현한다.

---

## 1. 목적과 범위

### 1.1 목적
- 9개 파트가 같은 방식으로 인증·권한 검사·트랜잭션·이벤트·오류 처리를 하도록 **공통 실행 틀**을 정한다.
- 고객사(테넌트)와 공장(사이트) 데이터를 DB 수준에서 분리한다.
- 고객사별 차이(번호 형식, 동작 설정, 문구, 코드)를 코드 수정 없이 **데이터로** 바꿀 수 있게 한다.

### 1.2 포함 기능

| 기능 ID | 기능 | 단계 | 요약 |
|---|---|---|---|
| PLT-F01 | 테넌트·사이트 관리 | C | 고객사 생성(역할 복사), 공장 등록(시간대·기본 언어) |
| PLT-F02 | 사용자·역할·권한 | C | 사용자, 역할-권한 매핑, 사용자-역할, 사용자-사이트 |
| PLT-F03 | 로그인·세션 | C | 로그인, 사이트 선택, 토큰 갱신, 단말 작업자 식별·언어 |
| PLT-F04 | 공통코드 | C | 사유 코드 등 단순 코드 그룹·값 |
| PLT-F05 | 다국어 텍스트 | C | 마스터 번역, 화면 문구 덮어쓰기, 표시 언어 결정 |
| PLT-F06 | 설정 | C | 설정 값 저장·조회(범위 우선순위) |
| PLT-F07 | 채번 서비스 | C | 대상별 번호 규칙, 토큰, 일련번호 초기화 |
| PLT-F08 | 감사로그 조회 | C | 변경 전·후 기록, 조회 |
| PLT-F09 | 이벤트 발행기 | C | outbox 기록, 구독자 전달, 재시도, 실패 목록 |
| PLT-F10 | 멱등성 처리 | C | client_request_id 로 중복 처리 방지, 응답 재사용 |
| (공통) | 공통 요청 파이프라인 · 오류 응답 | C | 모든 쓰기 API의 처리 순서와 오류 형식 |
| 확장 | 알림 센터(화면·메일) | S | 이벤트 구독 모듈로 추가 |
| 확장 | 메시지 브로커 전달 | S | outbox 구독자로 Kafka 등 브로커 전달 |
| 확장 | 통합 로그인(SSO, OIDC) | A | 인증 공급자 SPI |
| 확장 | 사이트별 역할 | S | `user_role`에 사이트 범위 추가 |

### 1.3 제외
- 품목·작업자·근무조 등 기준정보(MD), 단위(UNIT), 외부 API 키(IF-F06)는 각 파트가 담당한다.
- 화면 메뉴 구성(프런트엔드 라우팅)은 권한 코드로 제어만 하고 이 문서에서 정의하지 않는다.

---

## 2. 용어

| 용어 | 뜻 |
|---|---|
| 테넌트(tenant) | 패키지를 쓰는 고객사. 데이터 격리 단위 |
| 사이트(site) | 고객사의 공장. 시간대·기본 언어를 가진다 |
| 시스템 컨텍스트 | 요청 컨텍스트에 테넌트가 지정되지 않은 상태(`RequestContext.system()`). 패키지 공급사 관리 작업과 배치만 사용 |
| 시스템 공통 행 | `tenant_id IS NULL`인 행. 모든 테넌트가 읽고, 시스템 컨텍스트만 쓴다 (예: 표준 단위, 기본 채번 규칙) |
| 저장소 기반 클래스 | 모든 쿼리에 `tenant_id` 조건을 강제하는 응용 프로그램 계층(`TenantRepository`, `SharedRepository`). MariaDB에는 행 단위 보안(RLS)이 없어 DB 대신 이 계층이 테넌트 격리를 보장한다 |
| 멱등성 키 | `client_request_id`. 단말이 요청마다 만드는 UUID. 같은 키의 재요청은 저장된 응답을 그대로 받는다 |
| outbox | 업무 처리와 같은 트랜잭션에 이벤트를 기록하는 테이블. 커밋 후 발행기가 전달 |
| 구독자(subscriber) | 이벤트를 받아 처리하는 모듈 안의 처리기. 이름 `{PART}.{처리기}` |
| 채번 | 업무 번호(LOT 번호, 작업지시 번호 등)를 규칙대로 만드는 일 |
| 범위(scope) | 설정이 적용되는 단위. SYSTEM · TENANT · SITE · ITEM_SITE |
| 업무 일자 | 사이트 시간대 기준 날짜. 채번 날짜 토큰에 사용 |
| 작업자 식별 | 공용 단말에서 사원증을 스캔해 실제 작업자를 지정하는 것. 작업자 언어가 화면에 적용된다 |

---

## 3. 설계 원칙

| ID | 원칙 | 이유 |
|---|---|---|
| P-PLT-01 | 테넌트 격리는 **저장소 기반 클래스**가 보장한다. 모든 쿼리에 `tenant_id` 조건이 자동으로 붙고, 이 계층을 거치지 않는 직접 SQL은 금지한다(MariaDB에는 RLS가 없음). 격리 누락은 통합 테스트(TS-PLT-01·02)와 코드 검사로 잡는다 | 코드 실수로 다른 고객사 데이터가 보이는 사고 방지 |
| P-PLT-02 | 사이트 접근 검사는 애플리케이션에서 한다(`user_site`) | 사이트 간 조회 요구(추적 등)가 있어 DB 강제는 과함 |
| P-PLT-03 | 모든 쓰기는 **공통 파이프라인** 한 가지 순서로 처리한다 (§6.0) | 파트마다 트랜잭션·이벤트 처리가 달라지는 것을 막음 |
| P-PLT-04 | 외부 호출(ERP, 프린터, 메일)은 트랜잭션 밖에서, outbox 구독자나 커밋 후 처리로 한다 | 외부 장애가 업무 트랜잭션을 붙잡지 않게 |
| P-PLT-05 | 고객사별 차이는 **설정 → 공통코드·번역 → 채번 규칙 → SPI** 순으로 맞춘다. 코어 코드 분기 금지 | 결정 D-BIZ-06 |
| P-PLT-06 | PLT는 다른 파트를 직접 호출하지 않는다. 필요한 정보는 PLT가 정의한 SPI를 다른 파트가 구현한다 (예: `WorkerIdentityProvider`는 MD가 구현) | 호출 방향 단방향 유지 |
| P-PLT-07 | 시간은 UTC로 저장, 업무 일자는 사이트 시간대로 계산한다. 날짜 계산은 `SiteClock.businessDate(siteId, instant)` 한 곳에서 한다 | 해외 공장, 자정 넘는 근무조 |
| P-PLT-08 | 오류는 코드 + 메시지 키로 주고, 문장은 요청 언어로 번역해 함께 준다 | 현장은 행동 중심 문장, 개발자는 코드 |
| P-PLT-09 | 감사로그·outbox 이벤트는 **추가만** 한다(트리거로 수정·삭제 차단) | 증적 보존 |

### 3.1 DB 역할(로그인 계정) 구성

| DB 계정 | 용도 | 권한 |
|---|---|---|
| `mes_owner` | DDL 실행(마이그레이션), 시드 입력 | 스키마 전체. 애플리케이션이 쓰지 않는다 |
| `mes_app` | 애플리케이션 일반 요청 | 데이터 `SELECT·INSERT·UPDATE·DELETE`. 추가 전용 테이블(`audit_log`, `inventory_txn` 등)은 `UPDATE·DELETE` 권한을 주지 않는다 |
| `mes_system` | outbox 발행기, 정합성 배치, 테넌트 생성 | `mes_app`과 같은 권한. 테넌트를 넘나드는 배치 전용(저장소 기반 클래스를 시스템 컨텍스트로 사용) |

- DB 계정 생성과 권한 부여(`CREATE USER`, `GRANT`)는 설치 스크립트가 한다(파트 DDL에 넣지 않는다).
- 요청의 테넌트·사용자·사이트는 응용 프로그램의 `RequestContext`가 가진다. DB 세션 변수는 쓰지 않는다.
- 접속마다 `SET SESSION TRANSACTION ISOLATION LEVEL READ COMMITTED`, `SET SESSION innodb_lock_wait_timeout = 5`를 실행한다(시간대는 서버 `default_time_zone = '+00:00'`). 코드 생성 가이드 §9.5.

---

## 4. 데이터 모델

```mermaid
erDiagram
    TENANT ||--o{ SITE : "공장"
    TENANT ||--o{ APP_USER : "사용자"
    APP_USER ||--o{ USER_ROLE : "역할 부여"
    ROLE ||--o{ USER_ROLE : ""
    ROLE ||--o{ ROLE_PERMISSION : "권한 묶음"
    PERMISSION ||--o{ ROLE_PERMISSION : ""
    APP_USER ||--o{ USER_SITE : "허용 사이트"
    SITE ||--o{ USER_SITE : ""
    CODE_GROUP ||--o{ CODE_VALUE : "코드 값"
    TENANT ||--o{ I18N_TEXT : "데이터 번역"
    TENANT ||--o{ I18N_MESSAGE_OVERRIDE : "문구 덮어쓰기"
    TENANT ||--o{ CONFIG_VALUE : "설정"
    SITE ||--o{ CONFIG_VALUE : "사이트 설정"
    TENANT ||--o{ NUMBERING_RULE : "번호 규칙"
    SITE ||--o{ NUMBERING_RULE : "사이트 규칙"
    TENANT ||--o{ NUMBERING_SEQUENCE : "일련번호"
    TENANT ||--o{ AUDIT_LOG : "감사로그"
    TENANT ||--o{ CLIENT_REQUEST_LOG : "멱등성"
    TENANT ||--o{ OUTBOX_EVENT : "이벤트"
    OUTBOX_EVENT ||--o{ OUTBOX_DELIVERY : "구독자별 전달"
```

| 테이블 | 이름 | 테넌트 구분 | 설명 |
|---|---|---|---|
| `tenant` | 고객사 | 자기 자신(id) | 회사 코드, 기본 언어·시간대, 지원 언어 |
| `site` | 공장 | 테넌트 | 사이트 코드, 시간대(IANA), 기본 언어 |
| `app_user` | 사용자 | 테넌트 | 로그인 ID, 비밀번호 해시, 기본 언어·사이트, 잠금 정보, 작업자 연결 |
| `role` | 역할 | 공통+테넌트 | `tenant_id NULL` = 기본 역할 템플릿 10종. 테넌트 생성 시 복사 |
| `permission` | 권한 | 공통+테넌트 | 권한 코드 `{PART}_{ACTION}`. 패키지 권한은 기동 시 등록 |
| `role_permission` | 역할-권한 | 공통+테넌트 | 역할에 묶인 권한 |
| `user_role` | 사용자-역할 | 테넌트 | 사용자에게 준 역할 |
| `user_site` | 사용자-사이트 | 테넌트 | 접근 가능한 사이트 |
| `code_group` / `code_value` | 공통코드 | 공통+테넌트 | 사유 코드 등. 시스템 그룹에 테넌트 값 추가 가능 |
| `i18n_text` | 데이터 번역 | 공통+테넌트 | (entity_type, entity_id, field, lang) → value |
| `i18n_message_override` | 문구 덮어쓰기 | 테넌트 | 메시지 키별 테넌트 문구 |
| `config_value` | 설정 | 공통+테넌트 | SYSTEM/TENANT/SITE/ITEM_SITE 범위 값 |
| `numbering_rule` | 채번 규칙 | 공통+테넌트 | 대상별 패턴·초기화 정책. 시스템 기본 11종 |
| `numbering_sequence` | 일련번호 | 테넌트 | (대상, 범위 키)별 마지막 번호 |
| `audit_log` | 감사로그 | 테넌트(시스템 행 NULL) | before/after, 사유, 요청 ID. 추가만 |
| `client_request_log` | 멱등성 기록 | 테넌트 | 요청 ID, 작업, 요청 해시, 응답 |
| `outbox_event` | 이벤트 | 테넌트 | 공통 페이로드. 추가만 |
| `outbox_delivery` | 이벤트 전달 | 테넌트 | 구독자별 전달 상태·재시도. **기준 문서 §5에 추가 제안** |

### 4.1 테넌트 구분과 격리 규칙

| 구분 | 대상 테이블 | 적용 기반 클래스 | 읽기 조건 | 쓰기 조건 |
|---|---|---|---|---|
| 테넌트 전용 | site, app_user, user_role, user_site, i18n_message_override, numbering_sequence, client_request_log, outbox_event, outbox_delivery, (다른 파트 대부분) | `TenantRepository` | `tenant_id = 현재 테넌트` | 같음. INSERT는 `tenant_id`를 요청 테넌트로 채움 |
| 공통+테넌트 | role, permission, role_permission, code_group, code_value, i18n_text, config_value, numbering_rule, (UNIT `unit`, IF `label_template`) | `SharedRepository` | `tenant_id IS NULL` 행 + 자기 테넌트 행 | 테넌트 컨텍스트: 자기 행만 / 시스템 컨텍스트: NULL 행만 |
| 특수 | tenant | `TenantRepository`(개별 규칙) | 자기 행(시스템 컨텍스트는 전체) | 수정: 자기 행 / 생성·삭제: 시스템 컨텍스트 |
| 특수 | audit_log | `AuditRepository` | 자기 행 (NULL 행은 시스템 컨텍스트만) | 추가만 (트리거가 UPDATE·DELETE 차단) |

- 요청 컨텍스트에 테넌트가 없는데 테넌트 전용 테이블을 조회·변경하려 하면 저장소 기반 클래스가 **쿼리를 실행하지 않고 예외**를 낸다(조건 누락으로 전체 행이 보이는 일이 없게 한다). 시스템 컨텍스트로 명시한 경우만 `tenant_id` 조건 없이(또는 `IS NULL`로) 실행한다.
- 저장소 기반 클래스는 SQL을 만들 때 `tenant_id` 조건을 자동으로 붙이는 한 곳(쿼리 빌더)에서만 쿼리를 만든다. 서비스 코드는 SQL 문자열을 직접 쓰지 않는다.
- 로그인 전처럼 테넌트를 모를 때는 `TenantRepository.resolveByCode(code)`(시스템 컨텍스트 전용)로 활성 테넌트 ID만 얻는다. IF의 API 키 확인도 같은 방식이다.
- DB 쪽 보강은 ① 계정 권한(`mes_app`에 추가 전용 테이블의 UPDATE·DELETE 미부여) ② 불변 테이블 트리거 ③ 외래 키 두 가지다. 테넌트 조건 자체는 DB가 강제하지 못한다.

---

## 5. 상태 모델

### 5.1 이벤트 전달 (`outbox_delivery.status`)

```mermaid
stateDiagram-v2
    [*] --> PENDING : 이벤트 기록(구독자별 행 생성)
    PENDING --> DONE : 구독자 처리 성공
    PENDING --> PENDING : 실패 · 재시도 대기(next_attempt_at)
    PENDING --> FAILED : 최대 시도 초과 또는 재시도 불가 오류
    FAILED --> PENDING : 관리자 재처리
    DONE --> [*]
```

| 전이 | 조건 | 처리 |
|---|---|---|
| → PENDING | `OutboxService.append` 시 등록된 구독자마다 1행 | `next_attempt_at = now()` |
| PENDING → DONE | 구독자 처리기 성공 | 처리기와 **같은 트랜잭션**에서 DONE, `done_at` |
| PENDING → PENDING | 처리기 예외(재시도 가능) | `attempts+1`, `next_attempt_at = now() + backoff` |
| PENDING → FAILED | `attempts ≥ plt.outbox_max_attempts` 또는 `NonRetryableException` | `last_error_code`, `last_error` 기록 |
| FAILED → PENDING | W-PLT-10에서 재처리 (권한 `PLT_EVENT_RETRY`) | `attempts = 0`, 감사로그 |

### 5.2 사용자 계정 (컬럼 조합)

| 상태 | 조건 | 로그인 |
|---|---|---|
| 사용 | `is_active = true`, `locked_until` 없음 또는 지남 | 가능 |
| 잠김 | `locked_until > now()` | `PLT-E004` |
| 비밀번호 변경 필요 | `must_change_password = true` | 로그인은 되지만 비밀번호 변경 API만 허용 (`PLT-E005`) |
| 비활성 | `is_active = false` | `PLT-E001` (존재 여부를 알려주지 않음) |

---

## 6. 기능 명세

### 6.0 공통 요청 파이프라인 (모든 쓰기 API)

| 순서 | 단계 | 내용 | 실패 시 |
|---|---|---|---|
| 1 | 인증 | 토큰 서명·만료 확인, `session_epoch` 일치 확인. 외부 시스템은 API 키(SPEC-IF) | `PLT-E001`(401), 만료 `PLT-E006`(401) |
| 2 | 트랜잭션 시작·컨텍스트 설정 | `START TRANSACTION`(접속에 `READ COMMITTED`, `innodb_lock_wait_timeout=5` 설정됨) → `RequestContext`에 테넌트·사용자·사이트 설정 | – |
| 3 | 사이트·권한 검사 | `X-Site-Id`가 `user_site`에 있는지, 기능 권한 코드 보유 | `PLT-E003`(403), `PLT-E002`(403) |
| 4 | 멱등성 | `IdempotencyService.run(clientRequestId, op, fn)`. 이미 처리된 ID면 저장 응답 반환 후 종료 | 누락 `PLT-E011`, 다른 내용 `PLT-E016`, 처리 중 대기 초과 `PLT-E013` |
| 5 | 단위 환산 | 입력 `Quantity`를 `UnitService.toBase`로 기준 단위 변환 | `UNIT-E00x` |
| 6 | 검증 | 형식·참조·업무 규칙 검증(잠금 없이 가능한 것). WARN 규칙은 모아 둔다 | 각 파트 오류 코드(422). 경고가 있고 `confirmWarnings`가 아니면 409 + `warnings` (`PLT-E019`) |
| 7 | 잠금 | 고정 순서로 `SELECT … FOR UPDATE` (§6.0.2). 잠금 후 상태·수량을 **다시** 확인 | `PLT-E014`(409) |
| 8 | 처리 | 업무 데이터 변경, 채번(`NumberingService.next`), 이력, 감사로그(`AuditService.record`) | 롤백 |
| 9 | outbox | `OutboxService.append(event)` (같은 트랜잭션) | 롤백 |
| 10 | 커밋 | `client_request_log`에 응답 저장 → `COMMIT` → 커밋 후 작업(프린터 전송 등) 실행 | 커밋 실패 시 `PLT-E014` 또는 `PLT-E099` |

- 조회 API는 1~3단계만 거친다(트랜잭션은 읽기 전용).
- 6단계에서 잠금 없이 한 검증은 7단계 이후 바뀔 수 있다. **상태·잔량·버전은 잠근 뒤 다시 확인**한다.
- 커밋 후 작업이 실패해도 업무 결과는 유지된다. 응답에 별도 필드(예: `printStatus`)로 알린다.

#### 6.0.1 오류 응답 형식

```json
{
  "code": "PRD-E006",
  "messageKey": "prd.error.qty_exceeded",
  "message": "실적 수량이 남은 수량보다 많습니다.",
  "details": { "remainingQty": { "value": "20", "unit": "EA" } },
  "traceId": "0193a8f2…"
}
```

경고 응답 (409):

```json
{
  "code": "PLT-E019",
  "messageKey": "plt.error.confirm_required",
  "message": "확인이 필요한 경고가 있습니다.",
  "warnings": [
    { "code": "PRD-W004", "messageKey": "prd.warn.fifo_violation", "message": "더 오래된 LOT이 있습니다.", "details": { "olderLotNo": "R261128-0003" } }
  ]
}
```

| HTTP | 경우 |
|---|---|
| 400 | 입력 형식·필수값 (`PLT-E010`, `PLT-E011`) |
| 401 | 인증 실패·만료 (`PLT-E001`, `PLT-E006`) |
| 403 | 권한·사이트·잠금 계정 (`PLT-E002`, `PLT-E003`, `PLT-E004`, `PLT-E005`, `PLT-E018`) |
| 404 | 대상 없음 (`PLT-E012`, 각 파트 "없음" 코드) |
| 409 | 동시성·중복·경고 확인 (`PLT-E013`~`E017`, `PLT-E019`) |
| 422 | 업무 규칙 위반 (각 파트 `{PART}-Ennn`) |
| 500 | 내부 오류 (`PLT-E099`, 상세는 로그에만) |

- 경고 코드는 `{PART}-W{3자리}` 형식을 쓴다. 클라이언트는 사용자가 확인하면 **같은 `client_request_id`**와 `confirmWarnings: true`로 재요청한다(경고 응답은 멱등성 기록에 저장하지 않으므로 재처리된다).
- `message`는 요청 언어(§6.5.3)로 번역한다. 현장 단말용 메시지 키는 행동 중심 문장으로 작성한다.

#### 6.0.2 잠금 순서와 동시성

| 순서 | 대상 | 방식 |
|---|---|---|
| 1 | 작업지시 (`work_order`) | `FOR UPDATE` |
| 2 | 공정 LOT | `FOR UPDATE` |
| 3 | 자재 LOT | `id` 오름차순 `FOR UPDATE` |
| 4 | 재고 잔량 (`inventory_balance`) | `id` 오름차순 `FOR UPDATE` (또는 조건부 UPDATE) |
| 5 | 채번 시퀀스 (`numbering_sequence`) | `INSERT … ON DUPLICATE KEY UPDATE` (행 잠금) |
| – | 멱등성 기록 (`client_request_log`) | 파이프라인 4단계에서 먼저 INSERT. 같은 키 동시 요청만 서로 기다림 |

- 격리 수준 `READ COMMITTED`. 마스터 화면 편집은 `version` 낙관적 잠금(`UPDATE … WHERE id = ? AND version = ?`, 0행이면 `PLT-E015`).
- 잠금 대기 초과(MariaDB 오류 1205) · 교착(오류 1213, SQLSTATE `40001`)은 모두 `PLT-E014`로 바꾼다. 서버는 자동 재시도하지 않는다(단말이 같은 `client_request_id`로 재전송).
- 채번 시퀀스를 마지막에 잠그므로 번호 행 잠금 시간이 짧다.

---

### PLT-F01 테넌트·사이트 관리

| 항목 | 내용 |
|---|---|
| 단계 | C |
| 호출 | W-PLT-01 테넌트 관리, W-PLT-02 사이트 관리 / `POST /api/v1/plt/tenants`, `PATCH /api/v1/plt/tenants/{id}`, `POST·PATCH /api/v1/plt/sites` |
| 권한 | 테넌트 생성 `PLT_TENANT_MANAGE`(SYS_ADMIN), 사이트 `PLT_SITE_MANAGE` |
| 입력 | 테넌트: tenant_code, tenant_name, default_lang, default_time_zone, supported_langs, 첫 관리자(login_id, user_name, 임시 비밀번호) / 사이트: site_code, site_name, time_zone, default_lang, country_code |
| 검증 | ① 코드 형식 `^[A-Z0-9_-]+$` (`PLT-E010`) ② 코드 중복 (`PLT-E017`) ③ 시간대가 IANA 목록(응용 프로그램의 `zoneinfo.available_timezones()`)에 있음 (`PLT-E010`) ④ 언어가 테넌트 `supported_langs`에 있음 (`PLT-E040`) ⑤ 사이트 비활성화 시 미완료 작업지시·재고가 있으면 경고 (`PLT-W001`) |
| 처리 (테넌트 생성, 시스템 컨텍스트, `mes_system`) | 1. `tenant` INSERT 2. 기본 역할 10종 복사: `role`(tenant_id NULL) → 테넌트 역할(`is_system=true`) 3. `role_permission` 기본 매핑 복사 4. 첫 관리자 `app_user` + `user_role`(TENANT_ADMIN) 5. 감사로그(tenant_id NULL, action CREATE) |
| 처리 (사이트) | 1. `site` INSERT/UPDATE 2. 등록자에게 `user_site` 자동 부여 3. 감사로그 |
| 출력 | tenant_id / site_id |
| 이벤트 | 없음 (1차) |

- 설치 직후 첫 테넌트와 SYS_ADMIN 사용자는 **부트스트랩 명령**(`mes-admin bootstrap --tenant SYSTEM --admin admin`)으로 만든다. DDL 시드에는 넣지 않는다.
- 사이트 시간대 변경은 이미 저장된 업무 일자를 바꾸지 않는다. 변경 시 경고하고 감사로그를 남긴다.

### PLT-F02 사용자·역할·권한

| 항목 | 내용 |
|---|---|
| 단계 | C |
| 호출 | W-PLT-03 사용자 관리, W-PLT-04 역할·권한 / `/api/v1/plt/users`, `/api/v1/plt/roles`, `/api/v1/plt/permissions` |
| 권한 | `PLT_USER_MANAGE`, `PLT_ROLE_MANAGE` |
| 입력 | 사용자: login_id, user_name, email, default_lang, default_site_id, 역할 목록, 사이트 목록, worker_id(선택), 임시 비밀번호 / 역할: role_code, role_name, 권한 코드 목록 |
| 검증 | ① login_id 테넌트 안 중복(대소문자 무시) `PLT-E017` ② 비밀번호 정책(길이 `plt.password_min_length`, 영문+숫자) `PLT-E010` ③ 기본 사이트가 허용 사이트 안 `PLT-E010` ④ 시스템 역할(`is_system`)의 코드 변경·삭제 금지 `PLT-E018` ⑤ 자기 자신의 TENANT_ADMIN 제거 금지 `PLT-E018` ⑥ version 일치 `PLT-E015` |
| 처리 | 1. `app_user` 저장(비밀번호는 argon2id 해시, `must_change_password=true`) 2. `user_role`, `user_site` 차집합 반영 3. 역할·사이트·비밀번호·활성 변경 시 `session_epoch + 1`(기존 토큰 무효) 4. 감사로그(PERMISSION_CHANGE / UPDATE, 비밀번호 해시는 기록하지 않음) |
| 출력 | user_id / role_id |
| 이벤트 | 없음 |

**권한 등록 방식**
- 각 파트는 운영명세서 §9의 권한 표를 코드의 `PermissionRegistry`에 선언한다. 애플리케이션 기동 시 시스템 컨텍스트로 `permission`(tenant_id NULL)을 upsert 하고, 기본 역할 템플릿의 `role_permission`을 맞춘다.
- 새 버전에서 **새로 생긴** 권한은 각 테넌트의 같은 `role_code` 역할에 기본 매핑대로 추가한다. 테넌트가 이미 조정한 기존 매핑은 건드리지 않는다.
- 권한 검사: 사용자 권한 집합 = 사용자 역할들의 권한 합집합(활성 역할·활성 권한만). 요청마다 캐시(사용자 ID + session_epoch 키, 5분)에서 확인한다.

### PLT-F03 로그인·세션 (사이트 선택, 작업자 언어)

| 항목 | 내용 |
|---|---|
| 단계 | C |
| 호출 | W-PLT-11 로그인, T-PLT-01 단말 로그인, T-PLT-02 작업자 식별 / `POST /api/v1/plt/auth/login`, `/auth/refresh`, `/auth/logout`, `/auth/password`, `POST /api/v1/plt/auth/worker-sessions`, `GET /api/v1/plt/me` |
| 권한 | 없음(로그인), 로그인 사용자 |
| 입력 | 로그인: tenant_code, login_id, password, client_type(WEB/TERMINAL), device_id(단말) / 작업자 식별: badge_no |
| 검증 | ① `plt_resolve_tenant(tenant_code)` 결과 있음 ② 사용자 존재·활성 ③ `locked_until` 지남 (`PLT-E004`) ④ 비밀번호 일치 ⑤ 허용 사이트 1개 이상 (`PLT-E003`) — ②④ 실패는 모두 `PLT-E001`(어느 것이 틀렸는지 알려주지 않음) |
| 처리 | 1. 비밀번호 불일치: `failed_login_count+1`, `plt.login_max_failures` 도달 시 `locked_until = now() + plt.login_lock_minutes`, 감사로그(LOGIN_FAILED) 2. 성공: 실패 횟수 0, `last_login_at`, 감사로그(LOGIN) 3. 액세스 토큰(JWT) + 갱신 토큰 발급 4. 응답에 허용 사이트 목록·기본 사이트·표시 언어·권한 코드 목록 |
| 출력 | accessToken, refreshToken, expiresIn, user{id, name, lang}, sites[{id, code, name, timeZone, defaultLang}], defaultSiteId, permissions[], mustChangePassword |
| 이벤트 | 없음 |

**토큰 내용 (JWT claims)**: `sub`(user_id), `tid`(tenant_id), `ep`(session_epoch), `ct`(client_type), `exp`. 사이트는 토큰에 넣지 않고 요청 헤더 `X-Site-Id`로 보낸다(기준 문서 §4.18).

**사이트 선택**
1. 허용 사이트가 1개면 자동 선택, 여러 개면 사이트 선택 화면.
2. 선택한 사이트는 클라이언트가 보관하고 모든 요청에 `X-Site-Id`로 보낸다. 서버는 요청마다 `user_site`로 검사한다.
3. `PATCH /api/v1/plt/me {defaultSiteId}`로 다음 로그인 기본값을 바꿀 수 있다.

**현장 단말과 작업자 언어**
- 단말은 공용 계정(`is_service_account=true`, 역할 OPERATOR 등) 또는 개인 계정으로 로그인한다. 유효 시간은 `plt.terminal_token_hours`.
- 공용 단말에서는 작업 전 **사원증 스캔**(T-PLT-02)으로 작업자를 식별한다: PLT가 정의한 SPI `WorkerIdentityProvider.findByBadge(badgeNo, siteId)`를 MD가 구현해 작업자 ID·이름·언어·활성 여부를 돌려준다.
- 이후 요청은 헤더 `X-Worker-Id`를 함께 보내고, 서버는 요청마다 작업자 활성·사이트 소속을 확인한다(없으면 `PLT-E012`). 실적·투입 기록의 작업자는 이 값이다.
- 표시 언어: **작업자 언어 → 사용자 언어 → 사이트 기본 언어 → 테넌트 기본 언어** (§6.5.3). 작업자가 바뀌면 화면 언어도 즉시 바뀐다.
- `plt.require_worker_scan`(SITE, 기본 true)이 true면 공용 계정 단말의 쓰기 요청에 `X-Worker-Id`가 없을 때 `PLT-E011`.

**토큰 무효화**: 비밀번호 변경·역할 변경·비활성화 시 `session_epoch`를 올린다. 갱신 토큰도 `ep`를 확인하므로 즉시 무효가 된다. 로그아웃은 클라이언트 토큰 삭제 + 갱신 토큰 차단 목록(메모리 캐시, 만료까지).

### PLT-F04 공통코드

| 항목 | 내용 |
|---|---|
| 단계 | C |
| 호출 | W-PLT-05 공통코드 / `GET /api/v1/plt/code-groups/{groupCode}/values`, `POST·PATCH /api/v1/plt/code-groups`, `/code-values` |
| 권한 | 조회: 로그인 사용자, 변경 `PLT_CODE_MANAGE` |
| 입력 | group_code, group_name / value_code, value_name, sort_order, attrs, 번역(lang별 이름) |
| 검증 | ① 코드 형식 ② 같은 그룹 안 중복(시스템 값 포함) `PLT-E017` ③ 시스템 그룹이 `allow_tenant_values=false`면 값 추가 금지 `PLT-E018` ④ 시스템 행(tenant_id NULL) 수정 금지 `PLT-E018` |
| 처리 | 1. 저장(테넌트 행) 2. 이름 번역은 `i18n_text`(entity_type `CODE_VALUE`, field `name`) 3. 감사로그 |
| 출력 | 값 목록 (시스템 값 + 테넌트 값, sort_order 순, 요청 언어로 이름 번역) |

- 상태 코드(LOT 상태 등)는 공통코드로 관리하지 않는다. 코드값은 프로그램 상수이고 표시명만 메시지 키(`lot.status.available`)로 번역한다.
- 시스템 그룹: HOLD_REASON, RELEASE_REASON, CANCEL_REASON, ADJUST_REASON, SCRAP_REASON, REPRINT_REASON, DOWNTIME_REASON(2차). 다른 파트가 새 그룹을 쓰려면 이 표에 추가하고 시드를 넣는다.
- 테넌트는 시스템 값을 숨길 수 없다. 숨기려면 테넌트 설정 `plt.hidden_code_values`(TENANT, `{"HOLD_REASON": ["OTHER"]}`)를 쓴다.

### PLT-F05 다국어 텍스트

| 항목 | 내용 |
|---|---|
| 단계 | C |
| 호출 | W-PLT-06 다국어 / `GET·PUT /api/v1/plt/i18n/texts?entityType=&entityId=`, `GET·PUT /api/v1/plt/i18n/messages?lang=`, `GET /api/v1/plt/i18n/bundles/{lang}` |
| 권한 | 조회: 로그인 사용자, 변경 `PLT_I18N_MANAGE` |
| 입력 | 데이터 번역: entity_type, entity_id, field, lang, value / 문구: message_key, lang, value |
| 검증 | ① lang 이 테넌트 지원 언어 `PLT-E040` ② message_key 가 패키지 리소스에 존재 `PLT-E012` ③ 값 길이 2,000자 이하 `PLT-E010` |
| 처리 | upsert, 감사로그. 문구 덮어쓰기 저장 시 번들 캐시 버전 증가 |
| 출력 | 번역 목록 / 언어 번들(JSON: 패키지 리소스 + 테넌트 덮어쓰기 병합, ETag) |

#### 6.5.1 화면 문구
- 패키지 리소스 파일: `messages_{lang}.json` (키 → 문장). 1차 언어 ko, en. 고객 요청 언어 추가는 리소스 파일 추가로 한다.
- 메시지 키 형식: `{part}.{영역}.{이름}` (예: `wo.status.released`, `prd.error.qty_exceeded`).
- 매개변수: `{name}` 자리표시자. 수량은 서버가 단위 정밀도로 포맷한 문자열을 넣는다.

#### 6.5.2 데이터 번역
- 기본 언어 값은 원본 테이블 `*_name`에 둔다(테넌트 기본 언어로 입력). 다른 언어는 `i18n_text`.
- 조회 API는 요청 언어의 번역이 있으면 그 값을 `name`으로, 원본을 `nameOriginal`로 준다. 목록 조회는 번역을 한 번에 조인한다(N+1 금지).
- 엔티티 삭제 대신 비활성이므로 번역 행은 지우지 않는다.

#### 6.5.3 표시 언어 결정과 대체 순서

| 순서 | 언어 후보 |
|---|---|
| 1 | 요청 헤더 `X-Lang` (명시 전환, 지원 언어일 때) |
| 2 | 작업자 언어 (단말, `X-Worker-Id`) |
| 3 | 사용자 언어 `app_user.default_lang` |
| 4 | 사이트 기본 언어 `site.default_lang` |
| 5 | 테넌트 기본 언어 `tenant.default_lang` |

- 문구 찾기: 결정된 언어부터 순서대로 `i18n_message_override(테넌트, 키, 언어)` → 패키지 리소스(언어) 를 찾고, 모두 없으면 **메시지 키 자체**를 보여준다.
- 데이터 이름 찾기: 후보 언어 순서대로 `i18n_text` → 없으면 원본 `*_name` → 코드값.
- 출력물(라벨·작업지시서)은 출력 요청의 언어(없으면 사이트 기본 언어)를 쓴다.

### PLT-F06 설정

| 항목 | 내용 |
|---|---|
| 단계 | C |
| 호출 | W-PLT-07 설정 / `GET /api/v1/plt/configs?key=&siteId=&itemId=`, `PUT /api/v1/plt/configs/{key}` |
| 권한 | 조회 `PLT_CONFIG_VIEW`, 변경 `PLT_CONFIG_MANAGE` (SYSTEM 범위는 SYS_ADMIN) |
| 입력 | config_key, scope, site_id, item_id, value(JSON), memo |
| 검증 | ① 키가 `ConfigRegistry`에 등록됨 `PLT-E031` ② 범위가 키의 허용 범위 `PLT-E032` ③ 값 타입·허용값·범위 `PLT-E030` ④ site·item 존재 `PLT-E012` |
| 처리 | 1. upsert (고유 키 `uq_config_value`(생성 열 `uk_config_value`가 NULL을 같은 값으로 취급)) 2. 감사로그 3. 설정 캐시 무효화 |
| 출력 | 저장 값 + 현재 유효 값과 출처 범위 |
| 이벤트 | 없음 |

**조회 순서** `ConfigService.get(key, scopeCtx{siteId, itemId})`:

| 우선 | 범위 | 조건 |
|---|---|---|
| 1 | ITEM_SITE | 키가 ITEM_SITE 허용이고 itemId·siteId가 주어짐 |
| 2 | SITE | siteId가 주어짐 |
| 3 | TENANT | 현재 테넌트 |
| 4 | SYSTEM | tenant_id NULL 행 |
| 5 | 코드 기본값 | `ConfigRegistry`의 기본값 (각 파트 §8) |

- 결과는 `ConfigValue{value, sourceScope}`. 타입 변환은 레지스트리의 타입으로 한다(boolean, integer, decimal 문자열, string, enum, string[], object).
- 캐시: 요청 단위 캐시 + 노드 캐시(30초). 변경 노드는 즉시 무효화한다. 30초 지연이 문제인 키는 레지스트리에 `noCache`로 표시한다.
- 품목·사이트 고정 속성(LOT 관리 여부, 검사 대상 등 MD `item_site` 컬럼)은 설정이 아니다. 설정은 **동작 방식**만 다룬다.

### PLT-F07 채번 서비스

| 항목 | 내용 |
|---|---|
| 단계 | C |
| 호출 | 내부 `NumberingService.next(target, ctx)` / 규칙 관리 W-PLT-08, `GET·POST·PATCH /api/v1/plt/numbering-rules`, `POST /api/v1/plt/numbering-rules/preview` |
| 권한 | 규칙 변경 `PLT_NUMBERING_MANAGE` |
| 입력 | target, ctx{siteId, businessDate?, itemCode?, lineCode?, eqpCode?, shiftCode?, parentNo?} |
| 검증 | ① 규칙 존재 `PLT-E020` ② 패턴에 필요한 토큰 값이 ctx에 있음 `PLT-E022` ③ 일련번호가 자릿수 초과 안 함 `PLT-E023` |
| 처리 | 아래 알고리즘 (호출자 트랜잭션 안에서) |
| 출력 | 번호 문자열 |
| 이벤트 | 없음 |

#### 6.7.1 토큰

| 토큰 | 값 | 출처 |
|---|---|---|
| `{PFX}` | 규칙의 `prefix` | numbering_rule |
| `{SITE}` | 사이트 코드 | site.site_code |
| `{ITEM}` | 품목 코드 | ctx.itemCode |
| `{LINE}` | 라인 코드 | ctx.lineCode (MD work_center) |
| `{EQP}` | 설비 코드 | ctx.eqpCode |
| `{SHIFT}` | 근무조 코드 | ctx.shiftCode |
| `{YYYY}` `{YY}` `{MM}` `{DD}` | 연·월·일 | 업무 일자(사이트 시간대). ctx.businessDate 없으면 `SiteClock.businessDate(siteId, now)` |
| `{JJJ}` | 연중 일수 3자리 (001~366) | 업무 일자 |
| `{SEQ:n}` | n자리 0채움 일련번호 (n=1~18) | numbering_sequence |
| `{PARENT}` | 부모 번호 | ctx.parentNo (분할 LOT) |

예: `{PFX}{YY}{MM}{DD}-{SEQ:4}` + PFX=R, 2026-12-01 → `R261201-0001` / `{SITE}{EQP}{YY}{JJJ}{SHIFT}{SEQ:3}` → `HSM0226336A001` / `{PARENT}-{SEQ:2}` → `S261202-0001-01`

#### 6.7.2 규칙 찾기
1. (테넌트, 사이트, target) 활성 규칙 → 2. (테넌트, NULL, target) → 3. (NULL, NULL, target) 시스템 기본 → 없으면 `PLT-E020`.

#### 6.7.3 범위 키(scope_key)와 초기화

| reset_policy | 기간 키 | 패턴 필수 토큰 (규칙 저장 시 검사) |
|---|---|---|
| DAILY | `D:yyyyMMdd` | `{DD}` 또는 `{JJJ}` |
| MONTHLY | `M:yyyyMM` | `{MM}` (또는 더 세밀한 날짜) |
| YEARLY | `Y:yyyy` | `{YY}` 또는 `{YYYY}` |
| NONE | `N` | – |
| PARENT | `P:{parentNo}` | `{PARENT}` |

- `scope_key` = 기간 키 + 패턴에 있는 **값이 바뀌는 토큰**의 값(`|S:{SITE}`, `|I:{ITEM}`, `|L:{LINE}`, `|E:{EQP}`, `|F:{SHIFT}`, `|X:{PFX}`)을 이어 붙인 것. 예: `D:20261201|X:R`.
- 시퀀스 행은 (tenant_id, target, scope_key)로 찾는다. 규칙 ID가 아니라 **결과 번호의 앞부분**으로 나누므로, 같은 형식을 쓰는 사이트별 규칙이 있어도 번호가 겹치지 않는다.
- 패턴에 `{SITE}`가 없으면 일련번호는 테넌트 전체에서 하나로 이어진다(기준 문서 §4.16 "일련번호는 사이트별"은 패턴에 `{SITE}`가 있을 때만 성립. §16 OI-PLT-01).

#### 6.7.4 번호 생성 알고리즘

```
next(target, ctx):
    rule  = findRule(tenant, ctx.siteId, target)            # 6.7.2, 요청 단위 캐시
    date  = ctx.businessDate ?: SiteClock.businessDate(ctx.siteId, now())
    vals  = resolveTokens(rule.pattern, ctx, date)           # 값 없으면 PLT-E022
    key   = scopeKey(rule.reset_policy, rule.pattern, vals, date)
    seq   = SQL:
            INSERT INTO numbering_sequence (tenant_id, target, scope_key, last_value)
            VALUES (:tenant, :target, :key, :seq_start)
            ON DUPLICATE KEY UPDATE last_value = last_value + 1, updated_at = current_timestamp(6)
            RETURNING last_value                              # MariaDB 10.5+. 갱신 후 값을 돌려줌
    if digits(seq) > n of {SEQ:n}: throw PLT-E023          # 롤백되므로 번호 소비 없음
    return render(rule.pattern, vals, lpad(seq, n, '0'))
```

- 호출자 트랜잭션 안에서 실행한다. 롤백되면 번호도 되돌아가 **번호 건너뜀이 없다**. 행 잠금은 커밋까지 유지되므로 잠금 순서의 **마지막**에 호출한다.
- 처리량이 매우 많은 고객사는 SPI `LotNumberGenerator`(LOT) 또는 `NumberSequenceStrategy`(PLT, DB 시퀀스 방식, 건너뜀 허용)로 바꾼다.
- 미리보기 API는 시퀀스를 증가시키지 않고 다음 번호를 계산해 보여준다.
- 규칙 변경은 미래 번호에만 적용된다. 패턴을 바꿔 기존 번호와 겹칠 수 있으면(같은 접두어·날짜) 저장 시 경고 `PLT-W002`.

### PLT-F08 감사로그 조회

| 항목 | 내용 |
|---|---|
| 단계 | C |
| 호출 | 기록: 내부 `AuditService.record(entity, id, before, after, reason)` / 조회: W-PLT-09, `GET /api/v1/plt/audit-logs?entityType=&entityId=&userId=&from=&to=&action=` |
| 권한 | 조회 `PLT_AUDIT_VIEW` |
| 입력 | 기록: entity(type, no), id, before(객체 또는 null), after, reason{code, text}, action(생략 시 before/after로 CREATE·UPDATE 판단) |
| 검증 | 조회 기간 최대 93일 `PLT-E010` |
| 처리 | 기록: 1. before/after를 JSON으로 직렬화(비밀 필드 `password_hash`, `key_hash` 제외) 2. 바뀐 필드 계산(`changed_fields`) 3. 요청 컨텍스트에서 user_id, worker_id, client_request_id, IP, User-Agent 채움 4. INSERT (같은 트랜잭션) |
| 출력 | 목록 (시간 역순, 바뀐 필드 비교 표시) |

**기록 대상 (기준 문서 §4.14)**: 마스터·설정·권한 변경, 상태 강제 변경(보류 해제, 특채), 취소·조정, 로그인 성공·실패, API 키 발급·폐기, 이벤트 재처리. 업무 트랜잭션(재고, 실적)은 기록하지 않는다.

| action 표준 값 | 뜻 |
|---|---|
| CREATE / UPDATE / DEACTIVATE / ACTIVATE | 마스터·설정 |
| STATUS_FORCE | 상태 강제 변경 (보류 해제, 특채 등) |
| CANCEL / ADJUST / APPROVE | 업무 문서 취소·조정·승인 |
| PERMISSION_CHANGE | 역할·권한·사이트 변경 |
| LOGIN / LOGIN_FAILED / LOGOUT / PASSWORD_CHANGE | 인증 |
| KEY_ISSUE / KEY_REVOKE | API 키 (IF) |
| EVENT_RETRY | 이벤트 재처리 |

- 보관 기간: `plt.audit_retention_days`(기본 0 = 무기한, 결정 D-NFR-02). 1년 이상 쌓이면 월 단위 파티션으로 바꾸는 것을 2차에 검토.

### PLT-F09 이벤트 발행기 (outbox)

| 항목 | 내용 |
|---|---|
| 단계 | C |
| 호출 | 기록: 내부 `OutboxService.append(event)` / 발행: 백그라운드 `OutboxPublisher` / 모니터: W-PLT-10, `GET /api/v1/plt/event-deliveries?status=FAILED`, `POST /api/v1/plt/event-deliveries/{id}/retry` |
| 권한 | 모니터 조회 `PLT_EVENT_VIEW`, 재처리 `PLT_EVENT_RETRY` |
| 입력 | event{eventType, eventVersion, siteId, aggregate{type,id,no}, data} |
| 검증 | ① eventType 이 `EventRegistry`에 등록 ② data 직렬화 가능(수량은 문자열) |
| 처리 | 아래 |
| 출력 | eventId |

**기록 (`append`)** — 업무 트랜잭션 안
1. eventId(UUID v7) 생성, 공통 페이로드 구성: `eventId, eventType, eventVersion, occurredAt(UTC), tenantId, siteId, userId, aggregate{type,id,no}, data{}`.
2. `outbox_event` INSERT.
3. `SubscriberRegistry`에서 이 eventType의 구독자 목록을 얻어 구독자마다 `outbox_delivery`(PENDING) INSERT.
4. 커밋 후 발행기에 알림(같은 프로세스 신호. 다른 노드는 폴링 1초).

**발행 (`OutboxPublisher`, `mes_system` 연결)**

```
loop every 1s (또는 알림 즉시):
    ids = SELECT d.id FROM outbox_delivery d
          WHERE d.status = 'PENDING' AND d.next_attempt_at <= now()
            AND NOT EXISTS (SELECT 1 FROM outbox_delivery p              -- 같은 구독자·같은 집계의
                            WHERE p.subscriber = d.subscriber            -- 앞선 이벤트가 끝나지 않았으면 대기
                              AND p.aggregate_id = d.aggregate_id
                              AND p.status <> 'DONE'
                              AND (p.occurred_at, p.id) < (d.occurred_at, d.id))
          ORDER BY d.occurred_at, d.id LIMIT 100
    for id in ids:                                   # 작업 스레드 여러 개
        BEGIN
          row = SELECT * FROM outbox_delivery WHERE id = :id AND status = 'PENDING'
                FOR UPDATE SKIP LOCKED               # 다른 노드가 잡았으면 건너뜀
          if none: ROLLBACK; continue
          ctx = RequestContext(tenant = row.tenant_id)   # 구독자도 해당 테넌트 컨텍스트로 처리
          handler(subscriber).handle(event)          # 구독자 업무 처리 (같은 트랜잭션)
          UPDATE outbox_delivery SET status='DONE', done_at=now(), attempts=attempts+1
        COMMIT
        on error:
          ROLLBACK
          BEGIN  -- 별도 트랜잭션
            attempts+1, last_error_code, last_error(앞 2,000자)
            if retryable and attempts < plt.outbox_max_attempts:
                next_attempt_at = now() + min(10s × 2^(attempts-1), 1h) × (0.8~1.2 무작위)
            else: status = 'FAILED'
          COMMIT
```

- **최소 한 번 전달**: 구독자 처리와 DONE 기록이 한 트랜잭션이므로 DB 안 처리는 정확히 한 번 반영된다. 외부 전송(ERP, 프린터)은 다시 보낼 수 있으므로 구독자는 `eventId`로 중복을 막는다(예: IF `interface_job.source_event_id` UNIQUE).
- **순서 보장**: 같은 구독자 안에서 `aggregate_id` 단위로 발생 순서대로 처리한다. 앞 이벤트가 FAILED면 뒤 이벤트는 멈춘다(모니터에 "대기 중" 건수 표시).
- 구독자 처리기는 트랜잭션 안에서 외부 호출을 하지 않는다. 외부 호출이 필요하면 자기 파트 테이블에 작업을 만들고(예: IF `interface_job`) 별도 작업기로 보낸다.
- 보관: DONE 전달과 이벤트는 `plt.outbox_retention_days`(30일) 후 배치로 삭제(`mes_system`, 트리거는 UPDATE만 막는다).
- 2차: 메시지 브로커 전달은 구독자 `PLT.BrokerForwarder`를 추가하는 방식으로 한다.

### PLT-F10 멱등성 처리

| 항목 | 내용 |
|---|---|
| 단계 | C |
| 호출 | 내부 `IdempotencyService.run(clientRequestId, op, fn)` (파이프라인 4단계) |
| 권한 | – |
| 입력 | client_request_id(UUID 문자열, 필수), operation 이름, 요청 본문 |
| 검증 | ① 쓰기 요청에 ID 있음 `PLT-E011` ② 형식 `PLT-E010` ③ 같은 ID의 기존 기록이 있으면 operation·request_hash 일치 `PLT-E016` |
| 처리 | 아래 |
| 출력 | 처리 결과 또는 저장된 응답(헤더 `Idempotent-Replay: true`) |

```
run(id, op, fn):                                   # 업무 트랜잭션 안
    hash = sha256(canonicalJson(requestBody without confirmWarnings))
    inserted = INSERT IGNORE INTO client_request_log (tenant_id, client_request_id, operation, request_hash, user_id, site_id)
               VALUES (...)                                   # 영향 행 1이면 신규. 같은 ID가 처리 중이면 여기서 대기(innodb_lock_wait_timeout 5초)
    if not inserted:
        row = SELECT ... WHERE (tenant_id, client_request_id) = (...)
        if row.operation <> op or row.request_hash <> hash: throw PLT-E016
        ROLLBACK; return replay(row.response_status, row.response)
    result = fn()                                  # 업무 처리
    UPDATE client_request_log SET response_status, response = result, completed_at = now()
    return result                                  # 이후 COMMIT
```

- 기록 INSERT와 업무 처리가 **같은 트랜잭션**이다. 업무가 실패해 롤백되면 기록도 사라져, 같은 ID로 다시 보내면 다시 처리된다(오류 응답은 저장하지 않음).
- 같은 ID 동시 요청: 두 번째 요청은 첫 번째의 기본 키 잠금을 기다린다. 첫 요청이 커밋되면 저장 응답을 받고, 5초를 넘기면 `PLT-E013`(409, "처리 중")을 받는다. 단말은 잠시 후 같은 ID로 재조회한다.
- 보관: `plt.idempotency_retention_days`(7일) 후 배치 삭제.
- 경고 확인 재요청(`confirmWarnings: true`)은 같은 ID를 쓴다. 해시 계산에서 이 필드를 뺀다.

---

## 7. 비즈니스 규칙

| ID | 규칙 | 강제 수준 |
|---|---|---|
| BR-PLT-01 | 모든 테넌트 데이터 조회·변경은 테넌트가 설정된 요청 컨텍스트에서 저장소 기반 클래스를 거쳐 한다 | 응용(저장소 기반 클래스) |
| BR-PLT-02 | 사용자는 `user_site`에 있는 사이트의 데이터만 처리한다 | 코어 강제 |
| BR-PLT-03 | 모든 쓰기 API는 `client_request_id`를 받고, 같은 ID 재요청은 저장된 응답을 반환한다 | 코어 강제 |
| BR-PLT-04 | 한 요청 = 한 트랜잭션. 외부 호출은 트랜잭션 밖(outbox 구독, 커밋 후 처리) | 코어 강제 |
| BR-PLT-05 | 잠금 순서: 작업지시 → 공정 LOT → 자재 LOT → 재고 잔량 → 채번 시퀀스. 대기 5초 초과 시 `PLT-E014` | 코어 강제 |
| BR-PLT-06 | 업무 번호는 `NumberingService`로만 만든다. 번호는 롤백 시 되돌아가 건너뜀이 없다 | 코어 강제 |
| BR-PLT-07 | 채번 규칙의 초기화 주기는 패턴의 날짜 토큰과 맞아야 한다(DAILY면 `{DD}` 또는 `{JJJ}`) | 저장 시 검사 |
| BR-PLT-08 | 이벤트는 업무와 같은 트랜잭션에서 outbox에 기록한다. 직접 발행 금지 | 코어 강제 |
| BR-PLT-09 | 감사로그·outbox 이벤트는 수정하지 않는다 | DB(트리거) |
| BR-PLT-10 | 시스템 공통 행(tenant_id NULL)은 테넌트가 수정할 수 없다 | 응용(`SharedRepository`) |
| BR-PLT-11 | 로그인 실패가 `plt.login_max_failures`회 이어지면 계정을 `plt.login_lock_minutes`분 잠근다 | 코어 강제 |
| BR-PLT-12 | 비밀번호·역할·사이트·활성 변경 시 기존 토큰을 무효화한다(`session_epoch`) | 코어 강제 |
| BR-PLT-13 | 설정 값은 ITEM_SITE > SITE > TENANT > SYSTEM > 코드 기본값 순으로 적용한다 | 코어 강제 |
| BR-PLT-14 | 업무 일자·날짜 토큰은 사이트 시간대 기준으로 계산한다 | 코어 강제 |
| BR-PLT-15 | 공용 단말 계정의 쓰기 요청은 작업자 식별(`X-Worker-Id`)이 있어야 한다 | 설정(`plt.require_worker_scan`) |

---

## 8. 설정 항목

| 키 | 범위 | 기본값 | 설명 |
|---|---|---|---|
| `plt.supported_langs` | TENANT | `["ko","en"]` | 지원 언어 (tenant.supported_langs 와 동기) |
| `plt.access_token_minutes` | TENANT | 60 | 웹 액세스 토큰 유효 시간 |
| `plt.refresh_token_hours` | TENANT | 12 | 웹 갱신 토큰 유효 시간 |
| `plt.terminal_token_hours` | SITE | 14 | 단말 토큰 유효 시간 (근무조 + 여유) |
| `plt.require_worker_scan` | SITE | true | 공용 단말 쓰기 요청에 작업자 식별 필수 |
| `plt.password_min_length` | TENANT | 8 | 비밀번호 최소 길이 |
| `plt.login_max_failures` | TENANT | 5 | 연속 실패 허용 횟수 |
| `plt.login_lock_minutes` | TENANT | 15 | 계정 잠금 시간 |
| `plt.lock_timeout_ms` | SYSTEM | 5000 | 잠금 대기 제한. 접속 시 `innodb_lock_wait_timeout`(초, 올림)로 반영 |
| `plt.idempotency_retention_days` | SYSTEM | 7 | 멱등성 기록 보관 |
| `plt.outbox_max_attempts` | SYSTEM | 10 | 이벤트 전달 최대 시도 |
| `plt.outbox_retention_days` | SYSTEM | 30 | 전달 완료 이벤트 보관 |
| `plt.audit_retention_days` | TENANT | 0 | 감사로그 보관(0 = 무기한) |
| `plt.hidden_code_values` | TENANT | `{}` | 숨길 시스템 공통코드 값 |

---

## 9. 권한

### 9.1 역할 기본 세트 (기준 문서 §4.15)

| 역할 코드 | 이름 | 주요 업무 |
|---|---|---|
| SYS_ADMIN | 시스템 관리자 | 테넌트 생성, 시스템 설정 (패키지 공급사) |
| TENANT_ADMIN | 고객사 관리자 | 사용자·권한·설정·기준정보 전체 |
| MASTER_MGR | 기준정보 담당 | 품목·BOM·라우팅·검사기준 |
| PLANNER | 생산관리 | 작업지시 생성·확정·마감 |
| WAREHOUSE | 자재·창고 | 입고, 이동, 불출, 출하, 조정 요청 |
| OPERATOR | 작업자 | 작업 시작, 투입, 실적 |
| LEADER | 반장·조장 | 작업자 업무 + 실적 취소, 작업지시 보류 |
| QC | 품질 | 검사, 판정, 보류·해제, 특채 요청 |
| QC_MGR | 품질 관리자 | 특채 승인, 불합격 처리 확정 |
| VIEWER | 조회 | 조회·리포트 |

- 기본 역할은 DDL 시드(`role`, tenant_id NULL)로 들어가고, 테넌트 생성 시 복사된다. 테넌트는 역할을 추가하고 매핑을 조정할 수 있다.

### 9.2 PLT 권한 코드

| 권한 코드 | 설명 | 기본 부여 역할 |
|---|---|---|
| `PLT_TENANT_MANAGE` | 테넌트 생성·수정, SYSTEM 범위 설정 | SYS_ADMIN |
| `PLT_SITE_MANAGE` | 사이트 등록·수정 | SYS_ADMIN, TENANT_ADMIN |
| `PLT_USER_MANAGE` | 사용자 등록·수정·잠금 해제·비밀번호 초기화 | TENANT_ADMIN |
| `PLT_ROLE_MANAGE` | 역할·권한 매핑 | TENANT_ADMIN |
| `PLT_CODE_MANAGE` | 공통코드 | TENANT_ADMIN, MASTER_MGR |
| `PLT_I18N_MANAGE` | 데이터 번역·문구 덮어쓰기 | TENANT_ADMIN, MASTER_MGR |
| `PLT_CONFIG_VIEW` | 설정 조회 | TENANT_ADMIN, MASTER_MGR, PLANNER, QC_MGR |
| `PLT_CONFIG_MANAGE` | 설정 변경 | TENANT_ADMIN |
| `PLT_NUMBERING_MANAGE` | 채번 규칙 | TENANT_ADMIN |
| `PLT_AUDIT_VIEW` | 감사로그 조회 | TENANT_ADMIN, QC_MGR |
| `PLT_EVENT_VIEW` | 이벤트 전달 모니터 | TENANT_ADMIN |
| `PLT_EVENT_RETRY` | 실패 이벤트 재처리 | TENANT_ADMIN |

- 로그인·내 정보·공통코드 조회·언어 번들 조회는 권한 코드 없이 로그인 사용자 모두 가능하다.

---

## 10. 화면

| 화면 ID | 이름 | 사용자 | 주요 항목·동작 |
|---|---|---|---|
| W-PLT-01 | 테넌트 관리 | SYS_ADMIN | 회사 코드·이름·기본 언어·시간대·지원 언어, 첫 관리자 생성 |
| W-PLT-02 | 사이트 관리 | 고객사 관리자 | 사이트 코드·이름·시간대·기본 언어, 활성 |
| W-PLT-03 | 사용자 관리 | 고객사 관리자 | 목록·검색, 역할·사이트 지정, 잠금 해제, 비밀번호 초기화, 작업자 연결 |
| W-PLT-04 | 역할·권한 | 고객사 관리자 | 역할 목록, 파트별 권한 체크 표 |
| W-PLT-05 | 공통코드 | 기준정보 담당 | 그룹 → 값 목록, 정렬, 번역 |
| W-PLT-06 | 다국어 | 기준정보 담당 | 데이터 번역 일괄 편집(엑셀), 화면 문구 덮어쓰기 검색·편집 |
| W-PLT-07 | 설정 | 고객사 관리자 | 파트별 설정 목록, 범위별 값·유효 값 출처 표시, 변경 이력 |
| W-PLT-08 | 채번 규칙 | 고객사 관리자 | 대상별 패턴·초기화·사이트 규칙, 미리보기 |
| W-PLT-09 | 감사로그 | 고객사 관리자 | 기간·대상·사용자 검색, 변경 전·후 비교 |
| W-PLT-10 | 이벤트 전달 모니터 | 고객사 관리자 | 구독자별 대기·실패 건수, 실패 목록·오류 내용, 재처리 |
| W-PLT-11 | 로그인·사이트 선택 | 전체 | 회사 코드(기억), ID·비밀번호, 사이트 선택, 비밀번호 변경 |
| T-PLT-01 | 단말 로그인 | 작업자·창고 | 회사 코드·ID·비밀번호(또는 공용 계정), 사이트 선택, 큰 버튼 |
| T-PLT-02 | 작업자 식별 | 작업자 | 사원증 스캔 → 이름·사진 확인, 언어 자동 전환, 작업자 교대 |

---

## 11. API

| 메서드 | 경로 | 기능 ID | 요청 주요 필드 | 응답 주요 필드 |
|---|---|---|---|---|
| POST | `/api/v1/plt/auth/login` | PLT-F03 | tenantCode, loginId, password, clientType, deviceId | accessToken, refreshToken, user, sites[], defaultSiteId, permissions[], mustChangePassword |
| POST | `/api/v1/plt/auth/refresh` | PLT-F03 | refreshToken | accessToken, refreshToken |
| POST | `/api/v1/plt/auth/logout` | PLT-F03 | refreshToken | – |
| POST | `/api/v1/plt/auth/password` | PLT-F03 | currentPassword, newPassword | – |
| POST | `/api/v1/plt/auth/worker-sessions` | PLT-F03 | badgeNo (헤더 X-Site-Id) | workerId, workerName, lang |
| GET·PATCH | `/api/v1/plt/me` | PLT-F03 | defaultSiteId, defaultLang | 사용자 정보, 권한, 사이트 |
| POST·PATCH | `/api/v1/plt/tenants` | PLT-F01 | tenantCode, tenantName, defaultLang, defaultTimeZone, supportedLangs, admin{} | id |
| GET·POST·PATCH | `/api/v1/plt/sites` | PLT-F01 | siteCode, siteName, timeZone, defaultLang, version | id |
| GET·POST·PATCH | `/api/v1/plt/users` | PLT-F02 | loginId, userName, roles[], sites[], defaultSiteId, defaultLang, workerId, version | id |
| POST | `/api/v1/plt/users/{id}/unlock`, `/reset-password` | PLT-F02 | client_request_id | 임시 비밀번호(초기화) |
| GET·POST·PATCH | `/api/v1/plt/roles` | PLT-F02 | roleCode, roleName, permissionCodes[] | id |
| GET | `/api/v1/plt/permissions` | PLT-F02 | part | 권한 코드 목록 |
| GET | `/api/v1/plt/code-groups/{groupCode}/values` | PLT-F04 | lang | values[{code, name, sortOrder, attrs}] |
| POST·PATCH | `/api/v1/plt/code-groups`, `/api/v1/plt/code-values` | PLT-F04 | groupCode, valueCode, valueName, translations{} | id |
| GET·PUT | `/api/v1/plt/i18n/texts` | PLT-F05 | entityType, entityId, field, lang, value | 번역 목록 |
| GET·PUT | `/api/v1/plt/i18n/messages` | PLT-F05 | messageKey, lang, value | 덮어쓰기 목록 |
| GET | `/api/v1/plt/i18n/bundles/{lang}` | PLT-F05 | (ETag) | 키 → 문장 |
| GET | `/api/v1/plt/configs` | PLT-F06 | key, siteId, itemId | value, sourceScope, 범위별 값 |
| PUT | `/api/v1/plt/configs/{key}` | PLT-F06 | scope, siteId, itemId, value, memo | value |
| GET·POST·PATCH | `/api/v1/plt/numbering-rules` | PLT-F07 | target, siteId, pattern, prefix, resetPolicy, seqStart | id |
| POST | `/api/v1/plt/numbering-rules/preview` | PLT-F07 | pattern, resetPolicy, ctx | sampleNo |
| GET | `/api/v1/plt/audit-logs` | PLT-F08 | entityType, entityId, userId, action, from, to | items[] |
| GET | `/api/v1/plt/event-deliveries` | PLT-F09 | status, subscriber, eventType, from, to | items[], 구독자별 집계 |
| POST | `/api/v1/plt/event-deliveries/{id}/retry` | PLT-F09 | client_request_id | status |

- 모든 쓰기 요청은 본문에 `client_request_id`를 넣는다(PLT-F10). 위 표에서는 생략했다.

**내부 서비스 인터페이스 (다른 파트가 호출)**

| 서비스.메서드 | 용도 |
|---|---|
| `NumberingService.next(target, ctx)` | 채번 (같은 트랜잭션, 시퀀스 행 잠금) |
| `OutboxService.append(event)` | 이벤트 기록 |
| `IdempotencyService.run(clientRequestId, op, fn)` | 멱등성 처리 (보통 파이프라인이 자동 적용) |
| `AuditService.record(entity, id, before, after, reason)` | 감사로그 |
| `ConfigService.get(key, scopeCtx)` | 설정 조회 |
| `I18nTextService.put(entityType, entityId, field, translations)` / `get(entityType, entityId, field, lang)` | 마스터 데이터 이름 번역 저장·조회 (호출자 트랜잭션에 참여) |
| `I18nService.message(key, args, lang?)` / `I18nService.name(entityType, entityId, field, fallback)` | 문구·데이터 번역 |
| `SiteClock.businessDate(siteId, instant)` / `SiteClock.zone(siteId)` | 사이트 업무 일자·시간대 |
| `RequestContext.current()` | tenantId, siteId, userId, workerId, lang, clientRequestId |
| `PermissionChecker.require(code)` | 권한 검사 |

**PLT가 정의하고 다른 파트가 구현하는 SPI**

| SPI | 구현 파트 | 용도 |
|---|---|---|
| `WorkerIdentityProvider.findByBadge(badgeNo, siteId)` | MD | 사원증 → 작업자 ID·이름·언어·활성 |
| `EventSubscriber.handle(event)` | 각 파트 | outbox 구독자 |
| `ConfigRegistry` / `PermissionRegistry` / `EventRegistry` 선언 | 각 파트 | 설정 키·권한·이벤트 등록 |
| `NumberSequenceStrategy` | (선택) | 시퀀스 방식 교체 |

---

## 12. 이벤트

| 구분 | 이벤트 | 시점 | data 필드 |
|---|---|---|---|
| 발행 | (없음) | – | PLT는 1차에 업무 이벤트를 발행하지 않는다 |
| 구독 | (없음) | – | PLT는 이벤트를 구독하지 않고 전달만 한다 |

- 이벤트 페이로드 공통 형식과 버전 규칙(형식 변경 시 `eventVersion` 증가, 이전 버전 병행 발행)은 PLT-F09가 강제한다.

---

## 13. 오류 코드

| 코드 | 메시지 키 | 의미 |
|---|---|---|
| PLT-E001 | plt.error.unauthenticated | 인증 실패 (ID·비밀번호 불일치, 토큰 무효, 비활성 사용자) |
| PLT-E002 | plt.error.forbidden | 권한 없음 |
| PLT-E003 | plt.error.site_forbidden | 사이트 접근 불가 (허용 사이트 아님, 사이트 비활성) |
| PLT-E004 | plt.error.account_locked | 계정 잠김 (`details.lockedUntil`) |
| PLT-E005 | plt.error.password_change_required | 비밀번호 변경 필요 |
| PLT-E006 | plt.error.token_expired | 토큰 만료 (갱신 필요) |
| PLT-E010 | plt.error.invalid_format | 입력 형식 오류 (`details.field`) |
| PLT-E011 | plt.error.required | 필수값 누락 (client_request_id, X-Worker-Id 포함) |
| PLT-E012 | plt.error.not_found | 대상 없음 |
| PLT-E013 | plt.error.request_in_progress | 같은 요청이 처리 중 (잠시 후 같은 ID로 재시도) |
| PLT-E014 | plt.error.lock_conflict | 동시 수정 충돌·잠금 대기 초과·교착 |
| PLT-E015 | plt.error.version_mismatch | 다른 사용자가 먼저 수정함 (화면 새로고침) |
| PLT-E016 | plt.error.request_id_reused | 같은 요청 ID에 다른 내용 |
| PLT-E017 | plt.error.duplicate | 코드·ID 중복 |
| PLT-E018 | plt.error.system_data_readonly | 시스템 데이터·보호 대상 변경 불가 |
| PLT-E019 | plt.error.confirm_required | 확인이 필요한 경고 있음 (`warnings[]`) |
| PLT-E020 | plt.error.numbering_rule_missing | 채번 규칙 없음 |
| PLT-E021 | plt.error.numbering_pattern_invalid | 채번 패턴 오류 (토큰 오류, 초기화 주기와 날짜 토큰 불일치) |
| PLT-E022 | plt.error.numbering_token_missing | 패턴 토큰 값 없음 (`details.token`) |
| PLT-E023 | plt.error.numbering_overflow | 일련번호 자릿수 초과 |
| PLT-E030 | plt.error.config_invalid | 설정 값 오류 |
| PLT-E031 | plt.error.config_key_unknown | 등록되지 않은 설정 키 |
| PLT-E032 | plt.error.config_scope_invalid | 허용되지 않은 설정 범위 |
| PLT-E040 | plt.error.lang_unsupported | 지원하지 않는 언어 |
| PLT-E050 | plt.error.delivery_not_retryable | 재처리할 수 없는 전달 상태 (FAILED 아님) |
| PLT-E099 | plt.error.internal | 내부 오류 (traceId 로 로그 확인) |
| PLT-W001 | plt.warn.site_has_open_work | 미완료 작업이 있는 사이트 비활성화 |
| PLT-W002 | plt.warn.numbering_may_collide | 채번 규칙 변경으로 기존 번호와 겹칠 수 있음 |

---

## 14. DDL

> 실행 순서 첫 번째. MariaDB 10.11 기준. 공통 규칙(§14.1)을 정하고, 다른 파트는 이를 따른다. 문장 구분은 `DELIMITER //`(트리거·프로시저)를 쓰므로 `mariadb` 클라이언트로 실행한다.
> PK 기본값 `uuid()`는 DB 직접 입력(시드·운영 스크립트)용이다. 애플리케이션은 UUID v7을 만들어 넣는다.

### 14.1 공통 규칙 (MariaDB)

이 파트의 DDL 앞에서 정해 두는 규칙이다. 다른 파트 DDL도 모두 이 규칙을 따른다. (공통 도메인·RLS 함수는 MariaDB에 없어 만들지 않는다.)

| 항목 | MariaDB 규칙 |
|---|---|
| 식별자 | `uuid`(10.7+ 네이티브 UUID 타입). 응용이 UUID v7을 만들어 넣고, 기본값 `uuid()`는 직접 입력용 |
| 수량·계수·비율 | `DECIMAL(18,6)`, `DECIMAL(38,18)`(+ `CHECK (> 0)`), `DECIMAL(7,4)`. 응용은 `decimal.Decimal` |
| 코드·번호 컬럼 | `VARCHAR(n) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin` (대소문자·끝 공백 구분) |
| 열거·상태·언어 코드 | `VARCHAR(n) CHARACTER SET ascii COLLATE ascii_bin` |
| 이름·번역문·메모 | 테이블 기본값 `utf8mb4_unicode_ci` |
| 로그인 ID | `utf8mb4_unicode_nopad_ci` (대소문자 무시, 끝 공백 구분 → 함수 인덱스 없이 유일 키) |
| 일시 | `DATETIME(6)` (UTC). 기본값 `current_timestamp(6)` |
| `ext` · 배열 · 응답 본문 | `JSON`(= LONGTEXT + JSON_VALID 검사). 배열(`text[]`, `uuid[]`)도 JSON 배열 |
| 외래 키 | 컬럼 정의에 쓴 `REFERENCES`는 MariaDB가 **무시**하므로 항상 `CONSTRAINT fk_… FOREIGN KEY`로 쓴다 |
| 조건부 유일 인덱스 (`WHERE …`) | MariaDB에 없음 → **보이지 않는 생성 열**(`uk_…`, `INVISIBLE`)에 조건이 참일 때만 키를 넣고 거기에 `UNIQUE`. NULL은 유일 검사에서 제외됨 |
| NULL을 같은 값으로 보는 유일 키 | `UNIQUE NULLS NOT DISTINCT` 없음 → 생성 열 `uk_…`가 NULL을 `'~'`로 바꾼 키 문자열을 만들고 거기에 `UNIQUE` |
| 조건부 일반 인덱스 | 조건 없이 같은 컬럼으로 만든다 |
| GIN(배열 검색) 인덱스 | 없음. 배열 안의 값 검색은 `JSON_CONTAINS`(전체 검사) |
| 정규식 CHECK | `col REGEXP '…'` (PCRE, 문자열 안의 `\`는 두 번 쓴다) |
| 불변 테이블 | `BEFORE UPDATE`·`BEFORE DELETE` 트리거를 따로 만들고 `SIGNAL SQLSTATE '45000'`으로 거부 |
| 재귀 조회 | `lot_trace` 프로시저(재귀 CTE). 경로는 쉼표 구분 문자열 |
| 행 단위 보안(RLS) | 없음. 저장소 기반 클래스가 `tenant_id` 조건을 강제(§3, §4.1) |
| 문자 집합 | 서버·DB·테이블 모두 `utf8mb4`, 기본 `utf8mb4_unicode_ci` ([06 환경설정](../06_환경설정/06_MariaDB_다국어_환경설정.md)) |
| 테이블 옵션 | 모든 테이블 끝에 `ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci` |

### 14.2 테넌트 · 사이트 · 사용자

```sql
CREATE TABLE tenant (
    id                 uuid PRIMARY KEY DEFAULT uuid(),
    tenant_code        varchar(30) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin NOT NULL,
    tenant_name        varchar(100) NOT NULL,
    default_lang       varchar(10) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'ko',
    default_time_zone  varchar(50) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'Asia/Seoul',
    supported_langs    json NOT NULL DEFAULT '["ko","en"]',
    is_active          boolean NOT NULL DEFAULT true,
    created_at         datetime(6) NOT NULL DEFAULT current_timestamp(6),
    created_by         uuid NOT NULL,
    updated_at         datetime(6) NOT NULL DEFAULT current_timestamp(6),
    updated_by         uuid NOT NULL,
    version            int NOT NULL DEFAULT 0,
    ext                json NOT NULL DEFAULT '{}',
    CONSTRAINT uq_tenant_code UNIQUE (tenant_code),
    CONSTRAINT ck_tenant_code CHECK (tenant_code REGEXP '^[A-Z0-9_-]+$'),
    CONSTRAINT ck_tenant_lang CHECK (JSON_CONTAINS(supported_langs, JSON_QUOTE(default_lang)))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
-- tenant 는 tenant_id 가 없다: 자기 행(id)만 조회·수정, 생성·삭제는 시스템 컨텍스트만

-- 로그인 전(테넌트 미설정) 회사 코드 → 테넌트 ID 확인용. 소유자 권한으로 실행

CREATE TABLE site (
    id             uuid PRIMARY KEY DEFAULT uuid(),
    tenant_id      uuid NOT NULL,
    site_code      varchar(30) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin NOT NULL,
    site_name      varchar(100) NOT NULL,
    time_zone      varchar(50) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,              -- IANA 이름 (예: Asia/Seoul, Asia/Ho_Chi_Minh)
    default_lang   varchar(10) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    country_code   char(2) CHARACTER SET ascii COLLATE ascii_bin,
    address        varchar(300),
    is_active      boolean NOT NULL DEFAULT true,
    created_at     datetime(6) NOT NULL DEFAULT current_timestamp(6),
    created_by     uuid NOT NULL,
    updated_at     datetime(6) NOT NULL DEFAULT current_timestamp(6),
    updated_by     uuid NOT NULL,
    version        int NOT NULL DEFAULT 0,
    ext            json NOT NULL DEFAULT '{}',
    CONSTRAINT uq_site_code UNIQUE (tenant_id, site_code),
    CONSTRAINT ck_site_code CHECK (site_code REGEXP '^[A-Z0-9_-]+$'),
    CONSTRAINT fk_site_tenant_id FOREIGN KEY (tenant_id) REFERENCES tenant(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE app_user (
    id                    uuid PRIMARY KEY DEFAULT uuid(),
    tenant_id             uuid NOT NULL,
    login_id              varchar(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_nopad_ci NOT NULL,
    user_name             varchar(100) NOT NULL,
    email                 varchar(200),
    password_hash         varchar(255) CHARACTER SET ascii COLLATE ascii_bin,                 -- argon2id 형식 문자열. API 전용 서비스 사용자는 NULL
    default_lang          varchar(10) CHARACTER SET ascii COLLATE ascii_bin,                  -- NULL 이면 사이트 기본 언어
    default_site_id       uuid,
    worker_id             uuid,                         -- ref: worker(id)  (MD, 사원증 로그인 연결 · 선택)
    is_service_account    boolean NOT NULL DEFAULT false,  -- 외부 API(api_client)·공용 단말 계정
    is_active             boolean NOT NULL DEFAULT true,
    must_change_password  boolean NOT NULL DEFAULT true,
    failed_login_count    int NOT NULL DEFAULT 0,
    locked_until          datetime(6),
    password_changed_at   datetime(6),
    last_login_at         datetime(6),
    session_epoch         int NOT NULL DEFAULT 0,   -- 증가시키면 발급된 토큰 모두 무효
    created_at            datetime(6) NOT NULL DEFAULT current_timestamp(6),
    created_by            uuid NOT NULL,
    updated_at            datetime(6) NOT NULL DEFAULT current_timestamp(6),
    updated_by            uuid NOT NULL,
    version               int NOT NULL DEFAULT 0,
    ext                   json NOT NULL DEFAULT '{}',
    CONSTRAINT ck_app_user_pw CHECK (is_service_account OR password_hash IS NOT NULL),
    CONSTRAINT fk_app_user_tenant_id FOREIGN KEY (tenant_id) REFERENCES tenant(id),
    CONSTRAINT fk_app_user_default_site_id FOREIGN KEY (default_site_id) REFERENCES site(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE UNIQUE INDEX uq_app_user_login ON app_user (tenant_id, login_id);
CREATE INDEX ix_app_user_worker ON app_user (tenant_id, worker_id);
```

### 14.3 역할 · 권한

```sql
CREATE TABLE role (
    id                 uuid PRIMARY KEY DEFAULT uuid(),
    tenant_id          uuid,     -- NULL = 시스템 기본 역할(템플릿)
    role_code          varchar(30) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin NOT NULL,
    role_name          varchar(100) NOT NULL,
    description        varchar(300),
    is_system          boolean NOT NULL DEFAULT false,    -- 기본 세트에서 복사된 역할 (코드 변경·삭제 금지)
    is_active          boolean NOT NULL DEFAULT true,
    created_at         datetime(6) NOT NULL DEFAULT current_timestamp(6),
    created_by         uuid NOT NULL,
    updated_at         datetime(6) NOT NULL DEFAULT current_timestamp(6),
    updated_by         uuid NOT NULL,
    version            int NOT NULL DEFAULT 0,
    uk_role_code varchar(78) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin AS (CONCAT_WS('|', IFNULL(CAST(tenant_id AS CHAR),'~'), role_code)) PERSISTENT INVISIBLE,
    CONSTRAINT uq_role_code UNIQUE (uk_role_code),
    CONSTRAINT ck_role_code CHECK (role_code REGEXP '^[A-Z0-9_]+$'),
    CONSTRAINT fk_role_tenant_id FOREIGN KEY (tenant_id) REFERENCES tenant(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE permission (
    id                 uuid PRIMARY KEY DEFAULT uuid(),
    tenant_id          uuid,     -- NULL = 패키지 권한 (애플리케이션이 기동 시 등록)
    permission_code    varchar(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin NOT NULL,                  -- {PART}_{ACTION}
    part_code          varchar(10) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin NOT NULL,                  -- PLT, MD, UNIT, INV, LOT, WO, PRD, QC, IF, (확장 모듈)
    name_key           varchar(150) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin NOT NULL,                  -- 화면 표시 메시지 키
    is_active          boolean NOT NULL DEFAULT true,
    created_at         datetime(6) NOT NULL DEFAULT current_timestamp(6),
    created_by         uuid NOT NULL,
    updated_at         datetime(6) NOT NULL DEFAULT current_timestamp(6),
    updated_by         uuid NOT NULL,
    version            int NOT NULL DEFAULT 0,
    uk_permission_code varchar(88) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin AS (CONCAT_WS('|', IFNULL(CAST(tenant_id AS CHAR),'~'), permission_code)) PERSISTENT INVISIBLE,
    CONSTRAINT uq_permission_code UNIQUE (uk_permission_code),
    CONSTRAINT ck_permission_code CHECK (permission_code REGEXP '^[A-Z]+_[A-Z0-9_]+$'),
    CONSTRAINT fk_permission_tenant_id FOREIGN KEY (tenant_id) REFERENCES tenant(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE role_permission (
    role_id        uuid NOT NULL,
    permission_id  uuid NOT NULL,
    tenant_id      uuid,          -- role.tenant_id 와 같은 값
    created_at     datetime(6) NOT NULL DEFAULT current_timestamp(6),
    created_by     uuid NOT NULL,
    PRIMARY KEY (role_id, permission_id),
    CONSTRAINT fk_role_permission_role_id FOREIGN KEY (role_id) REFERENCES role(id),
    CONSTRAINT fk_role_permission_permission_id FOREIGN KEY (permission_id) REFERENCES permission(id),
    CONSTRAINT fk_role_permission_tenant_id FOREIGN KEY (tenant_id) REFERENCES tenant(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_role_permission_perm ON role_permission (permission_id);

CREATE TABLE user_role (
    tenant_id   uuid NOT NULL,
    user_id     uuid NOT NULL,
    role_id     uuid NOT NULL,
    created_at  datetime(6) NOT NULL DEFAULT current_timestamp(6),
    created_by  uuid NOT NULL,
    PRIMARY KEY (user_id, role_id),
    CONSTRAINT fk_user_role_tenant_id FOREIGN KEY (tenant_id) REFERENCES tenant(id),
    CONSTRAINT fk_user_role_user_id FOREIGN KEY (user_id) REFERENCES app_user(id),
    CONSTRAINT fk_user_role_role_id FOREIGN KEY (role_id) REFERENCES role(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_user_role_role ON user_role (tenant_id, role_id);

CREATE TABLE user_site (
    tenant_id   uuid NOT NULL,
    user_id     uuid NOT NULL,
    site_id     uuid NOT NULL,
    created_at  datetime(6) NOT NULL DEFAULT current_timestamp(6),
    created_by  uuid NOT NULL,
    PRIMARY KEY (user_id, site_id),
    CONSTRAINT fk_user_site_tenant_id FOREIGN KEY (tenant_id) REFERENCES tenant(id),
    CONSTRAINT fk_user_site_user_id FOREIGN KEY (user_id) REFERENCES app_user(id),
    CONSTRAINT fk_user_site_site_id FOREIGN KEY (site_id) REFERENCES site(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_user_site_site ON user_site (tenant_id, site_id);
```

### 14.4 공통코드 · 다국어

```sql
CREATE TABLE code_group (
    id                   uuid PRIMARY KEY DEFAULT uuid(),
    tenant_id            uuid,   -- NULL = 시스템 공통 그룹
    group_code           varchar(30) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin NOT NULL,
    group_name           varchar(100) NOT NULL,
    description          varchar(300),
    allow_tenant_values  boolean NOT NULL DEFAULT true,   -- 시스템 그룹에 테넌트 값 추가 허용
    is_active            boolean NOT NULL DEFAULT true,
    created_at           datetime(6) NOT NULL DEFAULT current_timestamp(6),
    created_by           uuid NOT NULL,
    updated_at           datetime(6) NOT NULL DEFAULT current_timestamp(6),
    updated_by           uuid NOT NULL,
    version              int NOT NULL DEFAULT 0,
    ext                  json NOT NULL DEFAULT '{}',
    uk_code_group varchar(78) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin AS (CONCAT_WS('|', IFNULL(CAST(tenant_id AS CHAR),'~'), group_code)) PERSISTENT INVISIBLE,
    CONSTRAINT uq_code_group UNIQUE (uk_code_group),
    CONSTRAINT ck_code_group_code CHECK (group_code REGEXP '^[A-Z0-9_]+$'),
    CONSTRAINT fk_code_group_tenant_id FOREIGN KEY (tenant_id) REFERENCES tenant(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE code_value (
    id             uuid PRIMARY KEY DEFAULT uuid(),
    tenant_id      uuid,         -- NULL = 시스템 공통 값
    code_group_id  uuid NOT NULL,
    value_code     varchar(30) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin NOT NULL,
    value_name     varchar(100) NOT NULL,                      -- 기본 언어 이름. 번역은 i18n_text(entity_type='CODE_VALUE')
    sort_order     int NOT NULL DEFAULT 0,
    attrs          json NOT NULL DEFAULT '{}',  -- 예: {"requiresMemo": true}
    is_active      boolean NOT NULL DEFAULT true,
    created_at     datetime(6) NOT NULL DEFAULT current_timestamp(6),
    created_by     uuid NOT NULL,
    updated_at     datetime(6) NOT NULL DEFAULT current_timestamp(6),
    updated_by     uuid NOT NULL,
    version        int NOT NULL DEFAULT 0,
    uk_code_value varchar(115) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin AS (CONCAT_WS('|', IFNULL(CAST(tenant_id AS CHAR),'~'), code_group_id, value_code)) PERSISTENT INVISIBLE,
    CONSTRAINT uq_code_value UNIQUE (uk_code_value),
    CONSTRAINT ck_code_value_code CHECK (value_code REGEXP '^[A-Z0-9_-]+$'),
    CONSTRAINT fk_code_value_tenant_id FOREIGN KEY (tenant_id) REFERENCES tenant(id),
    CONSTRAINT fk_code_value_code_group_id FOREIGN KEY (code_group_id) REFERENCES code_group(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_code_value_group ON code_value (code_group_id, sort_order);

CREATE TABLE i18n_text (
    id           uuid PRIMARY KEY DEFAULT uuid(),
    tenant_id    uuid,           -- NULL = 시스템 공통 데이터 번역 (표준 단위 등)
    entity_type  varchar(40) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,                        -- ITEM, UNIT, CODE_VALUE, DEFECT_CODE, OPERATION ...
    entity_id    uuid NOT NULL,
    field        varchar(40) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,                        -- name, symbol, description ...
    lang         varchar(10) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    value        text         NOT NULL,
    created_at   datetime(6) NOT NULL DEFAULT current_timestamp(6),
    created_by   uuid NOT NULL,
    updated_at   datetime(6) NOT NULL DEFAULT current_timestamp(6),
    updated_by   uuid NOT NULL,
    version      int NOT NULL DEFAULT 0,
    uk_i18n_text varchar(167) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin AS (CONCAT_WS('|', IFNULL(CAST(tenant_id AS CHAR),'~'), entity_type, entity_id, field, lang)) PERSISTENT INVISIBLE,
    CONSTRAINT uq_i18n_text UNIQUE (uk_i18n_text),
    CONSTRAINT ck_i18n_text_lang CHECK (lang REGEXP '^[a-z]{2,3}(-[A-Za-z0-9]{2,8})?$'),
    CONSTRAINT fk_i18n_text_tenant_id FOREIGN KEY (tenant_id) REFERENCES tenant(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_i18n_text_entity ON i18n_text (entity_type, entity_id, lang);

CREATE TABLE i18n_message_override (
    id           uuid PRIMARY KEY DEFAULT uuid(),
    tenant_id    uuid NOT NULL,
    message_key  varchar(150) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin NOT NULL,                        -- 예: wo.status.released
    lang         varchar(10) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    value        text         NOT NULL,
    created_at   datetime(6) NOT NULL DEFAULT current_timestamp(6),
    created_by   uuid NOT NULL,
    updated_at   datetime(6) NOT NULL DEFAULT current_timestamp(6),
    updated_by   uuid NOT NULL,
    version      int NOT NULL DEFAULT 0,
    CONSTRAINT uq_i18n_msg_override UNIQUE (tenant_id, message_key, lang),
    CONSTRAINT ck_i18n_msg_lang CHECK (lang REGEXP '^[a-z]{2,3}(-[A-Za-z0-9]{2,8})?$'),
    CONSTRAINT fk_i18n_message_override_tenant_id FOREIGN KEY (tenant_id) REFERENCES tenant(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
```

### 14.5 설정 · 채번

```sql
CREATE TABLE config_value (
    id          uuid PRIMARY KEY DEFAULT uuid(),
    tenant_id   uuid,            -- SYSTEM 범위만 NULL
    scope       varchar(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,                         -- SYSTEM / TENANT / SITE / ITEM_SITE
    site_id     uuid,              -- SITE, ITEM_SITE
    item_id     uuid,                                          -- ref: item(id)  (MD) ITEM_SITE 만
    config_key  varchar(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin NOT NULL,                         -- {part}.{snake_key}
    value       json NOT NULL,
    memo        varchar(300),
    created_at  datetime(6) NOT NULL DEFAULT current_timestamp(6),
    created_by  uuid NOT NULL,
    updated_at  datetime(6) NOT NULL DEFAULT current_timestamp(6),
    updated_by  uuid NOT NULL,
    version     int NOT NULL DEFAULT 0,
    uk_config_value varchar(233) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin AS (CONCAT_WS('|', IFNULL(CAST(tenant_id AS CHAR),'~'), scope, IFNULL(CAST(site_id AS CHAR),'~'), IFNULL(CAST(item_id AS CHAR),'~'), config_key)) PERSISTENT INVISIBLE,
    CONSTRAINT uq_config_value UNIQUE (uk_config_value),
    CONSTRAINT ck_config_scope CHECK (scope IN ('SYSTEM','TENANT','SITE','ITEM_SITE')),
    CONSTRAINT ck_config_scope_cols CHECK (
        (scope = 'SYSTEM'    AND tenant_id IS NULL     AND site_id IS NULL     AND item_id IS NULL) OR
        (scope = 'TENANT'    AND tenant_id IS NOT NULL AND site_id IS NULL     AND item_id IS NULL) OR
        (scope = 'SITE'      AND tenant_id IS NOT NULL AND site_id IS NOT NULL AND item_id IS NULL) OR
        (scope = 'ITEM_SITE' AND tenant_id IS NOT NULL AND site_id IS NOT NULL AND item_id IS NOT NULL)),
    CONSTRAINT ck_config_key CHECK (config_key REGEXP '^[a-z]+\\.[a-z0-9_]+$'),
    CONSTRAINT fk_config_value_tenant_id FOREIGN KEY (tenant_id) REFERENCES tenant(id),
    CONSTRAINT fk_config_value_site_id FOREIGN KEY (site_id) REFERENCES site(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_config_lookup ON config_value (tenant_id, config_key);

CREATE TABLE numbering_rule (
    id            uuid PRIMARY KEY DEFAULT uuid(),
    tenant_id     uuid,          -- NULL = 시스템 기본 규칙
    site_id       uuid,            -- NULL = 테넌트 공통
    target        varchar(30) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,                       -- LOT_RM, LOT_SF, LOT_FG, LOT_SPLIT, RECEIPT, WORK_ORDER ...
    pattern       varchar(100) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,                       -- 예: {PFX}{YY}{MM}{DD}-{SEQ:4}
    prefix        varchar(10) CHARACTER SET ascii COLLATE ascii_bin,                                 -- {PFX} 값
    reset_policy  varchar(10) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'DAILY',
    seq_start     int NOT NULL DEFAULT 1,
    description   varchar(300),
    is_active     boolean NOT NULL DEFAULT true,
    created_at    datetime(6) NOT NULL DEFAULT current_timestamp(6),
    created_by    uuid NOT NULL,
    updated_at    datetime(6) NOT NULL DEFAULT current_timestamp(6),
    updated_by    uuid NOT NULL,
    version       int NOT NULL DEFAULT 0,
    uk_numbering_rule varchar(105) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin AS (CONCAT_WS('|', IFNULL(CAST(tenant_id AS CHAR),'~'), IFNULL(CAST(site_id AS CHAR),'~'), target)) PERSISTENT INVISIBLE,
    CONSTRAINT uq_numbering_rule UNIQUE (uk_numbering_rule),
    CONSTRAINT ck_numbering_reset CHECK (reset_policy IN ('NONE','DAILY','MONTHLY','YEARLY','PARENT')),
    CONSTRAINT ck_numbering_site CHECK (site_id IS NULL OR tenant_id IS NOT NULL),
    CONSTRAINT ck_numbering_seq CHECK (pattern REGEXP '\\{SEQ:[1-9][0-9]?\\}' AND seq_start >= 0),
    CONSTRAINT ck_numbering_target CHECK (target REGEXP '^[A-Z][A-Z0-9_]*$'),
    CONSTRAINT fk_numbering_rule_tenant_id FOREIGN KEY (tenant_id) REFERENCES tenant(id),
    CONSTRAINT fk_numbering_rule_site_id FOREIGN KEY (site_id) REFERENCES site(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE numbering_sequence (
    tenant_id   uuid NOT NULL,
    target      varchar(30) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    scope_key   varchar(200) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin NOT NULL,                         -- 예: 'D:20261201' , 'D:20261201|S:HS' , 'P:S261202-0001'
    last_value  bigint       NOT NULL,
    created_at  datetime(6) NOT NULL DEFAULT current_timestamp(6),
    updated_at  datetime(6) NOT NULL DEFAULT current_timestamp(6),
    PRIMARY KEY (tenant_id, target, scope_key),
    CONSTRAINT fk_numbering_sequence_tenant_id FOREIGN KEY (tenant_id) REFERENCES tenant(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
```

### 14.6 감사로그 · 멱등성 · 이벤트(outbox)

```sql
CREATE TABLE audit_log (
    id                 uuid PRIMARY KEY DEFAULT uuid(),
    tenant_id          uuid,     -- NULL = 시스템 범위 작업 (테넌트 생성, SYSTEM 설정)
    site_id            uuid,                                   -- 사이트 소속 대상일 때 (FK 없음: 이력 보존)
    entity_type        varchar(40) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,                  -- 테이블 이름 대문자 (ITEM, APP_USER, CONFIG_VALUE ...)
    entity_id          uuid,
    entity_no          varchar(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin,                           -- 코드·번호 (검색용)
    action             varchar(30) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,                  -- CREATE, UPDATE, DEACTIVATE, STATUS_FORCE, CANCEL ...
    before_data        json,
    after_data         json,
    changed_fields     json,
    reason_code        varchar(30) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin,
    reason             text,
    actor_type         varchar(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'USER',
    user_id            uuid,                                   -- 사용자 또는 api_client 서비스 사용자
    worker_id          uuid,                                   -- 단말 작업자 (있을 때)
    client_request_id  varchar(64) CHARACTER SET ascii COLLATE ascii_bin,
    ip_address         varchar(45) CHARACTER SET ascii COLLATE ascii_bin,
    user_agent         varchar(300),
    occurred_at        datetime(6) NOT NULL DEFAULT current_timestamp(6),
    CONSTRAINT ck_audit_action CHECK (action REGEXP '^[A-Z][A-Z0-9_]*$'),
    CONSTRAINT ck_audit_actor CHECK (actor_type IN ('USER','API_CLIENT','SYSTEM')),
    CONSTRAINT fk_audit_log_tenant_id FOREIGN KEY (tenant_id) REFERENCES tenant(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_audit_entity ON audit_log (tenant_id, entity_type, entity_id, occurred_at DESC);
CREATE INDEX ix_audit_time ON audit_log (tenant_id, occurred_at DESC);
CREATE INDEX ix_audit_user ON audit_log (tenant_id, user_id, occurred_at DESC);
-- 테넌트 행은 그 테넌트만, 시스템 행(tenant_id NULL)은 시스템 컨텍스트만 조회
DELIMITER //
CREATE TRIGGER tg_audit_log_no_update BEFORE UPDATE ON audit_log FOR EACH ROW
BEGIN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'PLT audit_log is append-only';
END//
CREATE TRIGGER tg_audit_log_no_delete BEFORE DELETE ON audit_log FOR EACH ROW
BEGIN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'PLT audit_log is append-only';
END//
DELIMITER ;

CREATE TABLE client_request_log (
    tenant_id          uuid NOT NULL,
    client_request_id  varchar(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    operation          varchar(60) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin NOT NULL,                  -- 예: PRD.reportOperation
    request_hash       char(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,                  -- 요청 본문 SHA-256 (같은 ID 다른 요청 검출)
    user_id            uuid NOT NULL,
    site_id            uuid,
    response_status    smallint,
    response           json,                                  -- 처리 완료 시 저장. 재요청 시 그대로 반환
    created_at         datetime(6) NOT NULL DEFAULT current_timestamp(6),
    completed_at       datetime(6),
    PRIMARY KEY (tenant_id, client_request_id),
    CONSTRAINT ck_crl_id CHECK (client_request_id REGEXP '^[0-9A-Za-z-]{8,64}$'),
    CONSTRAINT fk_client_request_log_tenant_id FOREIGN KEY (tenant_id) REFERENCES tenant(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_crl_created ON client_request_log (created_at);

CREATE TABLE outbox_event (
    id                 uuid PRIMARY KEY DEFAULT uuid(),   -- = eventId
    tenant_id          uuid NOT NULL,
    site_id            uuid,
    event_type         varchar(60) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,                  -- PascalCase 과거형
    event_version      int NOT NULL DEFAULT 1,
    aggregate_type     varchar(30) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,                  -- LOT, WORK_ORDER, SHIPMENT ...
    aggregate_id       uuid NOT NULL,
    aggregate_no       varchar(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin,
    user_id            uuid,
    client_request_id  varchar(64) CHARACTER SET ascii COLLATE ascii_bin,                            -- 원인 요청 추적
    payload            json NOT NULL,                  -- 공통 페이로드 전체 (§4.12)
    occurred_at        datetime(6) NOT NULL DEFAULT current_timestamp(6),
    CONSTRAINT ck_outbox_type CHECK (event_type REGEXP '^[A-Z][A-Za-z0-9]+$'),
    CONSTRAINT fk_outbox_event_tenant_id FOREIGN KEY (tenant_id) REFERENCES tenant(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_outbox_event_agg ON outbox_event (tenant_id, aggregate_type, aggregate_id, occurred_at);
CREATE INDEX ix_outbox_event_type ON outbox_event (tenant_id, event_type, occurred_at);
DELIMITER //
CREATE TRIGGER tg_outbox_event_no_update BEFORE UPDATE ON outbox_event FOR EACH ROW
BEGIN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'PLT outbox_event is append-only';
END//
DELIMITER ;

-- 구독자별 전달 상태 (이벤트 1건 × 구독자 1건). 기준 문서 §5 에 추가 제안하는 테이블
CREATE TABLE outbox_delivery (
    id               uuid PRIMARY KEY DEFAULT uuid(),
    tenant_id        uuid NOT NULL,
    event_id         uuid NOT NULL,
    subscriber       varchar(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin NOT NULL,                    -- 예: QC.IncomingInspectionRequester, IF.ErpOutbound
    aggregate_id     uuid NOT NULL,                    -- 순서 보장용 (outbox_event 복사)
    occurred_at      datetime(6) NOT NULL,                    -- 순서 보장용 (outbox_event 복사)
    status           varchar(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'PENDING',
    attempts         int NOT NULL DEFAULT 0,
    next_attempt_at  datetime(6) NOT NULL DEFAULT current_timestamp(6),
    last_error_code  varchar(20) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin,
    last_error       text,
    done_at          datetime(6),
    created_at       datetime(6) NOT NULL DEFAULT current_timestamp(6),
    updated_at       datetime(6) NOT NULL DEFAULT current_timestamp(6),
    CONSTRAINT uq_outbox_delivery UNIQUE (event_id, subscriber),
    CONSTRAINT ck_outbox_delivery_status CHECK (status IN ('PENDING','DONE','FAILED')),
    CONSTRAINT fk_outbox_delivery_tenant_id FOREIGN KEY (tenant_id) REFERENCES tenant(id),
    CONSTRAINT fk_outbox_delivery_event_id FOREIGN KEY (event_id) REFERENCES outbox_event(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_outbox_delivery_due ON outbox_delivery (next_attempt_at);
CREATE INDEX ix_outbox_delivery_order ON outbox_delivery (subscriber, aggregate_id, occurred_at);
CREATE INDEX ix_outbox_delivery_fail ON outbox_delivery (tenant_id, updated_at DESC);
```

### 14.7 시드 데이터 (시스템 공통 행만, tenant_id NULL)

```sql
-- =====================================================================
-- 14.7 시드 데이터 (시스템 공통 행만, tenant_id NULL)
--   created_by 의 00000000-0000-0000-0000-000000000000 = 시스템 사용자
-- =====================================================================
-- 기본 역할 템플릿 (테넌트 생성 시 테넌트 역할로 복사)
INSERT INTO role (tenant_id, role_code, role_name, description, is_system, created_by, updated_by)
SELECT NULL, v.code, v.name, v.descr, true,
       '00000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-000000000000'
FROM (SELECT 'SYS_ADMIN' AS code, '시스템 관리자' AS name, '테넌트 생성, 시스템 설정 (패키지 공급사)' AS descr
  UNION ALL SELECT 'TENANT_ADMIN', '고객사 관리자', '사용자·권한·설정·기준정보 전체'
  UNION ALL SELECT 'MASTER_MGR', '기준정보 담당', '품목·BOM·라우팅·검사기준'
  UNION ALL SELECT 'PLANNER', '생산관리', '작업지시 생성·확정·마감'
  UNION ALL SELECT 'WAREHOUSE', '자재·창고', '입고, 이동, 불출, 출하, 조정 요청'
  UNION ALL SELECT 'OPERATOR', '작업자', '작업 시작, 투입, 실적'
  UNION ALL SELECT 'LEADER', '반장·조장', '작업자 업무 + 실적 취소, 작업지시 보류'
  UNION ALL SELECT 'QC', '품질', '검사, 판정, 보류·해제, 특채 요청'
  UNION ALL SELECT 'QC_MGR', '품질 관리자', '특채 승인, 불합격 처리 확정'
  UNION ALL SELECT 'VIEWER', '조회', '조회·리포트') AS v;

-- 시스템 기본 채번 규칙 (기준 문서 §4.16)
INSERT INTO numbering_rule (tenant_id, site_id, target, pattern, prefix, reset_policy, description, created_by, updated_by)
SELECT NULL, NULL, v.target, v.pattern, v.pfx, v.reset, v.descr,
       '00000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-000000000000'
FROM (SELECT 'LOT_RM' AS target, '{PFX}{YY}{MM}{DD}-{SEQ:4}' AS pattern, 'R' AS pfx, 'DAILY' AS reset, '자재 LOT' AS descr
  UNION ALL SELECT 'LOT_SF', '{PFX}{YY}{MM}{DD}-{SEQ:4}', 'S', 'DAILY', '반제품 LOT'
  UNION ALL SELECT 'LOT_FG', '{PFX}{YY}{MM}{DD}-{SEQ:4}', 'P', 'DAILY', '완제품 LOT'
  UNION ALL SELECT 'LOT_SPLIT', '{PARENT}-{SEQ:2}', NULL, 'PARENT', '분할 LOT'
  UNION ALL SELECT 'RECEIPT', '{PFX}{YY}{MM}{DD}-{SEQ:3}', 'RC', 'DAILY', '입고'
  UNION ALL SELECT 'WORK_ORDER', '{PFX}-{YY}{MM}{DD}-{SEQ:3}', 'WO', 'DAILY', '작업지시'
  UNION ALL SELECT 'MAT_REQUEST', '{PFX}{YY}{MM}{DD}-{SEQ:3}', 'MR', 'DAILY', '자재 요청'
  UNION ALL SELECT 'INSP_REQUEST', '{PFX}{YY}{MM}{DD}-{SEQ:4}', 'IR', 'DAILY', '검사 의뢰'
  UNION ALL SELECT 'SHIP_ORDER', '{PFX}{YY}{MM}{DD}-{SEQ:3}', 'SO', 'DAILY', '출하 지시'
  UNION ALL SELECT 'SHIPMENT', '{PFX}{YY}{MM}{DD}-{SEQ:3}', 'SH', 'DAILY', '출하'
  UNION ALL SELECT 'ADJUSTMENT', '{PFX}{YY}{MM}{DD}-{SEQ:3}', 'AJ', 'DAILY', '재고 조정') AS v;

-- 시스템 공통코드 그룹 (값은 테넌트가 추가 가능)
INSERT INTO code_group (tenant_id, group_code, group_name, description, allow_tenant_values, created_by, updated_by)
SELECT NULL, v.code, v.name, v.descr, true,
       '00000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-000000000000'
FROM (SELECT 'HOLD_REASON' AS code, '보류 사유' AS name, 'LOT·작업지시 보류' AS descr
  UNION ALL SELECT 'RELEASE_REASON', '보류 해제 사유', 'LOT·작업지시 보류 해제'
  UNION ALL SELECT 'CANCEL_REASON', '취소 사유', '실적·문서 취소'
  UNION ALL SELECT 'ADJUST_REASON', '재고 조정 사유', '재고 조정'
  UNION ALL SELECT 'SCRAP_REASON', '폐기 사유', '재고 폐기'
  UNION ALL SELECT 'REPRINT_REASON', '라벨 재발행 사유', 'LOT 라벨 재발행'
  UNION ALL SELECT 'DOWNTIME_REASON', '비가동 사유', '설비 비가동 (2차 OEE)') AS v;

INSERT INTO code_value (tenant_id, code_group_id, value_code, value_name, sort_order, created_by, updated_by)
SELECT NULL, g.id, v.code, v.name, v.ord,
       '00000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-000000000000'
FROM (SELECT 'HOLD_REASON' AS grp, 'QUALITY_SUSPECT' AS code, '품질 의심' AS name, 10 AS ord
  UNION ALL SELECT 'HOLD_REASON', 'CUSTOMER_CLAIM', '고객 클레임', 20
  UNION ALL SELECT 'HOLD_REASON', 'OTHER', '기타', 99
  UNION ALL SELECT 'RELEASE_REASON', 'INSPECTED_OK', '재검사 이상 없음', 10
  UNION ALL SELECT 'RELEASE_REASON', 'OTHER', '기타', 99
  UNION ALL SELECT 'CANCEL_REASON', 'INPUT_ERROR', '입력 오류', 10
  UNION ALL SELECT 'CANCEL_REASON', 'OTHER', '기타', 99
  UNION ALL SELECT 'ADJUST_REASON', 'COUNT_DIFF', '실사 차이', 10
  UNION ALL SELECT 'ADJUST_REASON', 'OTHER', '기타', 99
  UNION ALL SELECT 'SCRAP_REASON', 'DAMAGED', '파손', 10
  UNION ALL SELECT 'SCRAP_REASON', 'EXPIRED', '유효기간 경과', 20
  UNION ALL SELECT 'SCRAP_REASON', 'OTHER', '기타', 99
  UNION ALL SELECT 'REPRINT_REASON', 'DAMAGED', '라벨 훼손', 10
  UNION ALL SELECT 'REPRINT_REASON', 'LOST', '라벨 분실', 20
  UNION ALL SELECT 'REPRINT_REASON', 'PRINT_FAILED', '출력 실패', 30
  UNION ALL SELECT 'REPRINT_REASON', 'OTHER', '기타', 99) AS v
JOIN code_group g ON g.group_code = v.grp AND g.tenant_id IS NULL;
```

---

## 15. 테스트 시나리오

| ID | 시나리오 | 기대 결과 |
|---|---|---|
| TS-PLT-01 | 테넌트가 없는 요청 컨텍스트로 `site` 조회 | 저장소 기반 클래스가 쿼리를 실행하지 않고 예외 |
| TS-PLT-02 | 테넌트 A 컨텍스트에서 테넌트 B의 `tenant_id`로 INSERT | 저장소 기반 클래스가 거부(`tenant_id`를 요청 테넌트로 채우므로 B 값은 무시되거나 오류) |
| TS-PLT-03 | 트랜잭션 범위로 tenant 설정 후 커밋, 같은 연결에서 다시 조회 | 빈 문자열이 되어도 오류 없이 0행 |
| TS-PLT-04 | 테넌트 컨텍스트에서 `role` 조회 | 시스템 기본 역할 10개 + 자기 역할만 보임 |
| TS-PLT-05 | 테넌트 컨텍스트에서 시스템 행(`tenant_id NULL`) UPDATE·INSERT | 0행 갱신 / 정책 위반 |
| TS-PLT-06 | 시스템 컨텍스트에서 `numbering_rule` 시스템 행 수정 | 성공 |
| TS-PLT-07 | 같은 `client_request_id`로 실적 보고 2회 순차 전송 | 두 번째는 첫 응답 그대로, 데이터 1건, 헤더 `Idempotent-Replay: true` |
| TS-PLT-08 | 같은 ID 동시 2건 | 하나만 처리, 다른 하나는 저장 응답 또는 `PLT-E013` |
| TS-PLT-09 | 같은 ID, 다른 수량으로 재전송 | `PLT-E016` |
| TS-PLT-10 | 업무 검증 실패 후 같은 ID로 재전송 | 다시 처리됨 (오류는 저장 안 함) |
| TS-PLT-11 | 경고 응답 후 같은 ID + `confirmWarnings: true` | 처리 성공 |
| TS-PLT-12 | LOT_RM 채번, 사이트 시간대 Asia/Seoul, UTC 2026-11-30T16:00Z | `R261201-0001` (현지 날짜 기준) |
| TS-PLT-13 | 같은 날 2번째 채번 후 트랜잭션 롤백, 다시 채번 | 번호 건너뜀 없이 `-0002` |
| TS-PLT-14 | 날짜가 바뀐 뒤 채번 | `-0001`부터 다시 시작 |
| TS-PLT-15 | LOT_SPLIT, parentNo `S261202-0001` 두 번 | `S261202-0001-01`, `-02` |
| TS-PLT-16 | `{SEQ:3}`에서 1000번째 채번 | `PLT-E023`, 롤백 |
| TS-PLT-17 | DAILY 규칙에 `{DD}` 없는 패턴 저장 | `PLT-E021` |
| TS-PLT-18 | 두 사이트가 같은 시스템 규칙으로 같은 날 채번 | 번호 중복 없음 (테넌트 공통 일련번호) |
| TS-PLT-19 | 동시 채번 50건 | 모두 다른 번호, 빈 번호 없음 |
| TS-PLT-20 | 설정: SYSTEM·TENANT·SITE·ITEM_SITE 모두 값이 있을 때 품목·사이트 조회 | ITEM_SITE 값, sourceScope=ITEM_SITE |
| TS-PLT-21 | 설정: 등록되지 않은 키 저장 / 허용 안 된 범위 저장 | `PLT-E031` / `PLT-E032` |
| TS-PLT-22 | 언어: 작업자 vi, 사용자 ko, vi 번역 없음 | 문구는 ko 리소스, 품목명은 ko 번역 → 원본 이름 순 |
| TS-PLT-23 | 테넌트 문구 덮어쓰기 후 번들 조회 | 덮어쓴 문장, ETag 변경 |
| TS-PLT-24 | 비밀번호 5회 실패 | 계정 잠김, 6번째 시도 `PLT-E004`, 감사로그 LOGIN_FAILED 5건 |
| TS-PLT-25 | 역할 변경 후 기존 토큰으로 요청 | `PLT-E001` (session_epoch 불일치) |
| TS-PLT-26 | 허용되지 않은 `X-Site-Id`로 요청 | `PLT-E003` |
| TS-PLT-27 | 공용 단말에서 `X-Worker-Id` 없이 실적 보고 | `PLT-E011` |
| TS-PLT-28 | 사원증 스캔 후 작업자 언어 vi | 이후 응답 메시지 vi |
| TS-PLT-29 | 구독자 처리기 예외 3회 후 성공 | attempts=4, DONE, 업무 반영 1회 |
| TS-PLT-30 | 구독자 10회 실패 | FAILED, 같은 집계의 다음 이벤트는 대기 |
| TS-PLT-31 | FAILED 재처리 | PENDING → DONE, 감사로그 EVENT_RETRY |
| TS-PLT-32 | 발행기 2개 노드 동시 실행 | 같은 전달을 두 번 처리하지 않음 (SKIP LOCKED) |
| TS-PLT-33 | 업무 트랜잭션 롤백 | outbox_event·outbox_delivery 행 없음 |
| TS-PLT-34 | 감사로그 UPDATE 시도 | 트리거 오류 |
| TS-PLT-35 | 잠금 대기 5초 초과 | `PLT-E014`, 409 |
| TS-PLT-36 | 마스터 수정 시 version 불일치 | `PLT-E015` |
| TS-PLT-37 | 테넌트 생성 | 테넌트 역할 10개 복사, 관리자 1명, 감사로그 |

---

## 16. 미결 사항

| ID | 내용 | 기본안 |
|---|---|---|
| OI-PLT-01 | 기준 문서 §4.16 "일련번호는 사이트별"과 기본 패턴(`{SITE}` 없음) + LOT 번호 테넌트 내 유일이 충돌 | 패턴에 `{SITE}`가 있을 때만 사이트별, 없으면 테넌트 공통 일련번호 |
| OI-PLT-02 | `outbox_delivery` 테이블이 기준 문서 §5 소유 목록에 없음 | PLT 소유로 추가 (구독자별 재시도·순서·실패 목록) |
| OI-PLT-03 | 기준 문서 §4.17 `config_value(scope, scope_id, …)` 대신 `site_id`, `item_id` 두 컬럼 사용 | ITEM_SITE 범위에 품목·사이트 둘 다 필요해 분리 |
| OI-PLT-04 | 공용 단말 작업자 식별 방식(사원증 바코드 기본, RFID는 고객별) | D-FLD-07 결정 후 확정 |
| OI-PLT-05 | 감사로그 보관 기간과 파티션 | D-NFR-02 결정 후 |
| OI-PLT-06 | 사이트별 역할(공장마다 다른 역할) 필요 여부 | 1차 미지원, 2차 `user_role.site_id` 추가 |
| OI-PLT-07 | 테넌트별 비밀번호 정책 세부(만료 주기, 재사용 금지) | 1차 길이·조합만 |

---

## 17. 변경 이력

| 버전 | 날짜 | 내용 |
|---|---|---|
| v1.0 | 2026-12-03 | 통합본 작성. v0.1 LOT 명세의 채번·멱등성·outbox·RLS 내용을 PLT로 옮기고 확장 |
| v1.1 | 2026-12-03 | DDL(§14)를 MariaDB 10.11 기준으로 변환해 실제 실행 검증 (FK 별도 선언, 조건부·NULL 유일 키는 생성 열, 불변 트리거 분리). PostgreSQL 전용 구문 제거 |
| v1.2 | 2026-12-07 | 용어 변경: 단위 약어 uom을 unit으로 통일(테이블 unit·item_unit·unit_dimension·lot_unit_measure, 컬럼 *_unit_id·unit_code, UnitService, 파트 코드 UNIT, URL /api/v1/unit) |
