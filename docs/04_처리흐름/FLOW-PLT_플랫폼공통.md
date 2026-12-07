# FLOW-PLT 플랫폼 공통 처리흐름

| 항목 | 내용 |
|---|---|
| 문서 ID | FLOW-PLT |
| 버전 | v1.1 |
| 작성일 | 2026-12-03 |
| 상위 문서 | [03 전체 운영명세서](../03_전체명세/03_전체_운영명세서.md) |
| 관련 명세 | [SPEC-PLT 플랫폼 공통 운영명세서](../05_파트명세/SPEC-PLT_플랫폼공통.md) |

---

## 1. 처리흐름 목록

| ID | 이름 | 관련 기능 ID | 트리거 |
|---|---|---|---|
| FLOW-PLT-01 | 공통 요청 처리 파이프라인 | PLT-F03, F06, F08, F09, F10 | 모든 쓰기 API 요청 |
| FLOW-PLT-02 | 동시성·재전송 | PLT-F10, (잠금 규칙) | 단말 재전송, 같은 대상 동시 처리 |
| FLOW-PLT-03 | 이벤트 발행(Outbox) | PLT-F09 | 업무 트랜잭션 커밋 후 / 1초 주기 |
| FLOW-PLT-04 | 채번 처리 | PLT-F07 | 각 파트의 번호 생성 호출 |
| FLOW-PLT-05 | 로그인·사이트 선택 | PLT-F03 | 사용자 로그인, 단말 작업자 사원증 스캔 |
| FLOW-PLT-06 | 설정 조회·표시 언어 결정 | PLT-F05, F06 | 업무 처리 중 설정·문구 조회 |

---

## 2. FLOW-PLT-01 공통 요청 처리 파이프라인

### 목적 / 트리거 / 참여자
- **목적**: 모든 쓰기 요청을 같은 순서(인증 → 테넌트 설정 → 멱등성 → 단위 환산 → 검증 → 잠금 → 처리 → outbox → 커밋)로 처리한다.
- **트리거**: `POST`·`PATCH`·`PUT` API 요청.
- **참여자**: 웹·단말 화면, API 계층(`RequestPipeline`), `AuthService`, `PermissionChecker`, `IdempotencyService`, `UnitService`(UNIT), 각 파트 업무 서비스, `NumberingService`, `AuditService`, `OutboxService` / 테이블 `client_request_log`, 업무 테이블, `audit_log`, `outbox_event`, `outbox_delivery`.

### 흐름도

```mermaid
flowchart TD
    A["쓰기 요청 수신"] --> B{"토큰 유효?"}
    B -->|아니오| E1["401 PLT-E001 또는 E006"]
    B -->|예| C["트랜잭션 시작 · 요청 컨텍스트(테넌트) 설정 · 잠금 대기 5초"]
    C --> D{"사이트 허용 · 권한 보유?"}
    D -->|아니오| E2["403 PLT-E003 또는 E002"]
    D -->|예| F{"client_request_id 있음?"}
    F -->|아니오| E3["400 PLT-E011"]
    F -->|예| G{"이미 처리된 ID?"}
    G -->|예| R["저장된 응답 반환"]
    G -->|아니오| H["단위 환산 UnitService.toBase"]
    H --> I{"검증 통과?"}
    I -->|오류| E4["422 파트 오류 코드 · 롤백"]
    I -->|경고 미확인| E5["409 PLT-E019 warnings · 롤백"]
    I -->|예| J["고정 순서 잠금 후 상태 재확인"]
    J -->|대기 초과| E6["409 PLT-E014 · 롤백"]
    J --> K["업무 처리 · 채번 · 이력 · 감사로그"]
    K --> L["outbox_event · outbox_delivery 기록"]
    L --> M["client_request_log 응답 저장"]
    M --> N["커밋"]
    N --> O["커밋 후 작업 실행 · 발행기 알림"]
    O --> P["응답 반환"]
```

### 처리 단계

| No | 처리 | 담당 서비스·테이블 | 실패 시 |
|---|---|---|---|
| 1 | 토큰 서명·만료·session_epoch 확인 (외부 시스템은 API 키, SPEC-IF) | `AuthService` / `app_user` | 401 `PLT-E001`, `PLT-E006` |
| 2 | 트랜잭션 시작(접속 설정: `READ COMMITTED`, `innodb_lock_wait_timeout=5`), 요청 컨텍스트에 테넌트·사용자·사이트 설정(DB 세션 변수 없음) | `RequestPipeline` | – |
| 3 | `X-Site-Id`가 허용 사이트인지, 기능 권한 코드 보유 확인. 공용 단말이면 `X-Worker-Id` 확인 | `PermissionChecker` / `user_site`, `role_permission` | 403 `PLT-E003`, `PLT-E002`, 400 `PLT-E011` |
| 4 | 멱등성 기록 INSERT, 기존 ID면 저장 응답 반환 | `IdempotencyService` / `client_request_log` | `PLT-E016`, `PLT-E013` |
| 5 | 입력 수량을 품목 기준 단위로 환산 | `UnitService.toBase` | `UNIT-E00x` |
| 6 | 형식·참조·업무 규칙 검증, 경고 수집 | 파트 업무 서비스 | 422 / 409 `PLT-E019` |
| 7 | 고정 순서 잠금(작업지시 → 공정 LOT → 자재 LOT → 재고 잔량), 잠근 뒤 상태·수량·version 재확인 | 파트 업무 서비스 | 409 `PLT-E014`, `PLT-E015` |
| 8 | 업무 데이터 변경, 채번(마지막에), 상태 이력, 감사로그 | 파트 서비스, `NumberingService`, `AuditService` | 롤백 |
| 9 | 이벤트 기록 | `OutboxService.append` / `outbox_event`, `outbox_delivery` | 롤백 |
| 10 | 응답 저장 후 커밋 | `client_request_log` | `PLT-E014`, `PLT-E099` |
| 11 | 커밋 후 작업(프린터 전송 등), 발행기 알림, 응답 반환 | `AfterCommitHooks` | 업무 결과는 유지, 응답에 별도 상태 |

### 트랜잭션·잠금
- 1~10단계가 하나의 DB 트랜잭션이다. 어느 단계든 실패하면 전체 롤백되고 `client_request_log` 행도 사라진다.
- 외부 호출은 11단계(커밋 후) 또는 outbox 구독자에서만 한다.
- 잠금 대기 제한 5초. 잠금 대기 초과(MariaDB 오류 1205)·교착(1213)은 `PLT-E014`로 바꾼다.

### 생성·변경 데이터

| 테이블 | 변경 |
|---|---|
| `client_request_log` | INSERT(4단계) → UPDATE 응답(10단계) |
| 업무 테이블 | 파트별 |
| `numbering_sequence` | 채번 시 증가 |
| `audit_log` | 마스터·설정·권한·강제 상태 변경·취소 시 INSERT |
| `outbox_event`, `outbox_delivery` | 이벤트 1건 + 구독자 수만큼 |

### 이벤트
- 업무 이벤트는 각 파트가 정의한다. 파이프라인은 기록만 보장한다.

### 순서도 (sequenceDiagram)

```mermaid
sequenceDiagram
    participant C as 단말
    participant P as RequestPipeline
    participant I as IdempotencyService
    participant S as 파트 업무 서비스
    participant DB as MariaDB
    C->>P: POST 요청 (client_request_id, X-Site-Id)
    P->>P: 토큰 검증
    P->>DB: START TRANSACTION (테넌트는 요청 컨텍스트에 설정)
    P->>P: 사이트·권한 검사
    P->>I: run(id, op, fn)
    I->>DB: INSERT IGNORE client_request_log
    I->>S: fn() 실행
    S->>DB: 검증용 조회
    S->>DB: SELECT FOR UPDATE (고정 순서)
    S->>DB: 업무 변경 · 채번 · audit_log
    S->>DB: INSERT outbox_event, outbox_delivery
    I->>DB: UPDATE client_request_log 응답
    P->>DB: COMMIT
    P->>P: 커밋 후 작업 · 발행기 알림
    P-->>C: 200 응답
```

---

## 3. FLOW-PLT-02 동시성·재전송

### 목적 / 트리거 / 참여자
- **목적**: 무선망 재전송·이중 클릭·같은 대상 동시 처리에서 중복 반영과 교착을 막는다.
- **트리거**: 단말이 응답을 받지 못해 같은 `client_request_id`로 재전송, 또는 두 사용자가 같은 LOT·재고를 동시에 처리.
- **참여자**: 현장 단말, `IdempotencyService`, 파트 업무 서비스 / `client_request_log`, `lot`, `inventory_balance`, `numbering_sequence`.

### 흐름도

```mermaid
flowchart TD
    A["요청 도착 (client_request_id)"] --> B["client_request_log INSERT 시도"]
    B --> C{"같은 ID 행이 커밋되어 있음?"}
    C -->|예| D{"operation · request_hash 같음?"}
    D -->|아니오| E1["409 PLT-E016"]
    D -->|예| R["저장된 응답 반환 (Idempotent-Replay)"]
    C -->|처리 중 다른 트랜잭션| W{"5초 안에 끝남?"}
    W -->|아니오| E2["409 PLT-E013 처리 중"]
    W -->|커밋됨| D
    W -->|롤백됨| N["새 요청으로 처리"]
    C -->|없음| N
    N --> L["고정 순서 잠금 (작업지시 → 공정 LOT → 자재 LOT id순 → 잔량 id순 → 채번)"]
    L --> X{"잠금 대기 5초 안?"}
    X -->|아니오| E3["409 PLT-E014 · 롤백"]
    X -->|예| Y["잠근 뒤 상태 · 수량 · version 재확인"]
    Y --> Z["처리 · 커밋"]
    Z --> R2["응답 (단말은 수신 못 하면 같은 ID로 재전송)"]
```

### 처리 단계

| No | 처리 | 담당 서비스·테이블 | 실패 시 |
|---|---|---|---|
| 1 | 단말은 업무 동작마다 UUID를 만들고, 응답이 올 때까지 같은 ID로 재전송(최대 3회, 2·4·8초 간격) | 단말 | 3회 실패 시 "처리 결과 확인" 화면 |
| 2 | `INSERT IGNORE`(영향 행 1이면 신규). 같은 ID가 다른 트랜잭션에서 처리 중이면 PK 잠금을 기다림 | `client_request_log` | 5초 초과 `PLT-E013` |
| 3 | 기존 행이 있으면 작업 이름·요청 해시 비교 후 저장 응답 반환 | `IdempotencyService` | 다르면 `PLT-E016` |
| 4 | 대상 행을 고정 순서로 잠금 | 파트 서비스 | `PLT-E014` |
| 5 | 잠근 뒤 재확인(상태, 잔량, version) | 파트 서비스 | 파트 오류 코드, `PLT-E015` |
| 6 | 처리·커밋 | 파트 서비스 | 롤백 |

### 트랜잭션·잠금
- 멱등성 행 잠금은 **같은 ID 요청끼리만** 서로 기다리게 한다. 서로 다른 요청은 업무 행 잠금에서만 만난다.
- 잠금 순서가 모든 파트에서 같으므로 교착이 생기지 않는다. 같은 종류 여러 행은 `id` 오름차순으로 잠근다.
- 서버는 `PLT-E014`를 자동 재시도하지 않는다. 단말이 같은 ID로 다시 보내면 안전하게 재처리된다.

### 생성·변경 데이터

| 테이블 | 변경 |
|---|---|
| `client_request_log` | 처리 성공 시 1행 (응답 포함) |
| 업무 테이블 | 한 번만 반영 |

### 이벤트
- 재전송으로 업무가 다시 실행되지 않으므로 이벤트도 한 번만 기록된다.

### 순서도 (sequenceDiagram)

```mermaid
sequenceDiagram
    participant T as 단말
    participant A as API 노드 1
    participant B as API 노드 2
    participant DB as MariaDB
    T->>A: 실적 보고 (id=X)
    A->>DB: INSERT client_request_log X
    Note over T,A: 무선 끊김 · 응답 지연
    T->>B: 재전송 (id=X)
    B->>DB: INSERT client_request_log X
    Note over B,DB: X 행 잠금 대기
    A->>DB: 업무 처리 · COMMIT
    DB-->>B: 충돌 (이미 존재)
    B->>DB: SELECT 저장 응답
    B-->>T: 저장 응답 (Idempotent-Replay true)
```

---

## 4. FLOW-PLT-03 이벤트 발행(Outbox)

### 목적 / 트리거 / 참여자
- **목적**: 업무와 같은 트랜잭션에 기록한 이벤트를 커밋 후 구독자에게 최소 한 번, 집계 단위 순서대로 전달한다.
- **트리거**: 업무 커밋 직후 알림, 1초 주기 폴링.
- **참여자**: `OutboxService`, `OutboxPublisher`(DB 역할 `mes_system`), `SubscriberRegistry`, 각 파트 구독자 / `outbox_event`, `outbox_delivery`, W-PLT-10.

### 흐름도

```mermaid
flowchart TD
    A["업무 트랜잭션: OutboxService.append"] --> B["outbox_event INSERT"]
    B --> C["구독자마다 outbox_delivery PENDING INSERT"]
    C --> D["커밋 · 발행기 알림"]
    D --> E["발행기: 처리할 전달 조회 (PENDING · 시각 도래 · 앞선 이벤트 완료)"]
    E --> F["전달 1건 FOR UPDATE SKIP LOCKED"]
    F --> G{"잠금 획득?"}
    G -->|아니오| E
    G -->|예| H["요청 컨텍스트에 테넌트 설정 · 구독자 handle 실행"]
    H --> I{"성공?"}
    I -->|예| J["status DONE · 커밋"]
    I -->|아니오| K["롤백 · 새 트랜잭션에서 attempts 증가"]
    K --> L{"재시도 가능 · 최대 횟수 미만?"}
    L -->|예| M["next_attempt_at = 지수 백오프"]
    L -->|아니오| N["status FAILED · 실패 목록"]
    N --> O["관리자 재처리 W-PLT-10"]
    O --> P["status PENDING · attempts 0 · 감사로그"]
    M --> E
    P --> E
```

### 처리 단계

| No | 처리 | 담당 서비스·테이블 | 실패 시 |
|---|---|---|---|
| 1 | 공통 페이로드 구성(eventId, eventType, eventVersion, occurredAt, tenantId, siteId, userId, aggregate, data) | `OutboxService` | 업무 롤백 |
| 2 | `outbox_event` INSERT, 구독자별 `outbox_delivery` INSERT | `outbox_event`, `outbox_delivery` | 업무 롤백 |
| 3 | 처리할 전달 조회 (최대 100건, 같은 구독자·집계의 앞선 미완료 건이 있으면 제외) | `OutboxPublisher` | 다음 주기 |
| 4 | 전달 1건을 `FOR UPDATE SKIP LOCKED`로 잡고 요청 컨텍스트에 테넌트 설정 | `outbox_delivery` | 다른 노드가 처리 중이면 건너뜀 |
| 5 | 구독자 `handle(event)` 실행, 성공 시 같은 트랜잭션에서 DONE | 각 파트 구독자 | 6단계 |
| 6 | 실패 기록: attempts+1, 오류 저장, 백오프 `min(10초 × 2^(n-1), 1시간) ± 20%` | `outbox_delivery` | – |
| 7 | 최대 횟수(10) 초과 또는 재시도 불가 오류 → FAILED | `outbox_delivery` | 모니터에 표시 |
| 8 | 관리자 재처리 → PENDING, attempts 0, 감사로그 EVENT_RETRY | W-PLT-10, `audit_log` | `PLT-E050` |

### 트랜잭션·잠금
- 전달 1건 = 트랜잭션 1개. 구독자 처리와 DONE 갱신이 함께 커밋되어 DB 처리는 한 번만 반영된다.
- `SKIP LOCKED`로 여러 노드·스레드가 겹치지 않고 나눠 처리한다.
- 구독자는 외부 호출을 하지 않는다(IF는 `interface_job`을 만들고 별도 작업기가 전송).

### 생성·변경 데이터

| 테이블 | 변경 |
|---|---|
| `outbox_event` | INSERT (수정 금지, 보관 기간 후 삭제) |
| `outbox_delivery` | INSERT → status·attempts·next_attempt_at 갱신 |
| `audit_log` | 재처리 시 EVENT_RETRY |

### 이벤트
- 이 흐름은 모든 파트 이벤트(기준 문서 §8)를 전달한다. PLT 자신은 이벤트를 발행하지 않는다.

---

## 5. FLOW-PLT-04 채번 처리

### 목적 / 트리거 / 참여자
- **목적**: 대상별 규칙으로 업무 번호를 겹침·건너뜀 없이 만든다.
- **트리거**: 각 파트 서비스가 `NumberingService.next(target, ctx)` 호출 (LOT 생성, 입고, 작업지시, 검사 의뢰, 출하 등).
- **참여자**: 호출 파트 서비스, `NumberingService`, `SiteClock` / `numbering_rule`, `numbering_sequence`, `site`.

### 흐름도

```mermaid
flowchart TD
    A["next(target, ctx) 호출"] --> B["규칙 찾기: 테넌트+사이트 → 테넌트 → 시스템"]
    B --> C{"규칙 있음?"}
    C -->|아니오| E1["PLT-E020"]
    C -->|예| D["업무 일자 계산 (사이트 시간대)"]
    D --> F["토큰 값 채우기 PFX SITE ITEM LINE EQP SHIFT PARENT 날짜"]
    F --> G{"필요한 토큰 값 모두 있음?"}
    G -->|아니오| E2["PLT-E022"]
    G -->|예| H["범위 키 계산 (초기화 주기 + 가변 토큰 값)"]
    H --> I["numbering_sequence UPSERT +1 RETURNING (행 잠금)"]
    I --> J{"자릿수 안?"}
    J -->|아니오| E3["PLT-E023 · 롤백"]
    J -->|예| K["패턴에 값 넣어 번호 완성"]
    K --> L["번호 반환 (호출 트랜잭션 커밋 시 확정)"]
```

### 처리 단계

| No | 처리 | 담당 서비스·테이블 | 실패 시 |
|---|---|---|---|
| 1 | 활성 규칙 찾기 (사이트 규칙 > 테넌트 규칙 > 시스템 기본) | `numbering_rule` | `PLT-E020` |
| 2 | 업무 일자 = ctx.businessDate 또는 `SiteClock.businessDate(siteId, now)` | `site.time_zone` | – |
| 3 | 토큰 값 채우기 (`{SITE}`는 site_code, `{PARENT}`는 ctx.parentNo 등) | `NumberingService` | `PLT-E022` |
| 4 | 범위 키 = 기간 키(D/M/Y/N/P) + 가변 토큰 값. 예 `D:20261201\|X:R` | `NumberingService` | – |
| 5 | `INSERT … ON DUPLICATE KEY UPDATE last_value = last_value + 1 RETURNING last_value` | `numbering_sequence` | 잠금 대기 초과 `PLT-E014` |
| 6 | 자릿수 확인 후 0 채움, 번호 완성 | `NumberingService` | `PLT-E023` |

### 트랜잭션·잠금
- 호출자 트랜잭션 안에서 실행한다. 롤백되면 번호도 되돌아간다(건너뜀 없음).
- 시퀀스 행 잠금은 커밋까지 유지되므로 잠금 순서의 마지막에 호출한다.
- 같은 형식 번호는 규칙이 달라도 같은 시퀀스 행을 쓰므로 겹치지 않는다.

### 생성·변경 데이터

| 테이블 | 변경 |
|---|---|
| `numbering_sequence` | 새 범위 키면 INSERT(seq_start), 아니면 last_value +1 |

### 이벤트
- 없음. 번호를 쓰는 업무 이벤트(`LotCreated` 등)에 번호가 담긴다.

---

## 6. FLOW-PLT-05 로그인·사이트 선택

### 목적 / 트리거 / 참여자
- **목적**: 사용자를 인증하고, 작업할 사이트와 화면 언어를 정한다. 공용 단말에서는 사원증으로 실제 작업자와 언어를 정한다.
- **트리거**: W-PLT-11·T-PLT-01 로그인, T-PLT-02 사원증 스캔.
- **참여자**: 화면, `AuthService`, `WorkerIdentityProvider`(MD 구현) / `tenant`(`plt_resolve_tenant`), `app_user`, `user_role`, `user_site`, `site`, `audit_log`.

### 흐름도

```mermaid
flowchart TD
    A["회사 코드 · ID · 비밀번호 입력"] --> B["plt_resolve_tenant(회사 코드)"]
    B --> C{"테넌트 · 사용자 활성?"}
    C -->|아니오| E1["PLT-E001"]
    C -->|예| D{"잠김?"}
    D -->|예| E2["PLT-E004"]
    D -->|아니오| F{"비밀번호 일치?"}
    F -->|아니오| G["실패 횟수 증가 · 한도면 잠금 · 감사로그"]
    G --> E1
    F -->|예| H["실패 횟수 0 · 토큰 발급 · 감사로그 LOGIN"]
    H --> I{"비밀번호 변경 필요?"}
    I -->|예| J["비밀번호 변경 화면"]
    I -->|아니오| K{"허용 사이트 수"}
    J --> K
    K -->|0개| E3["PLT-E003"]
    K -->|1개| M["자동 선택"]
    K -->|여러 개| L["사이트 선택 화면"]
    L --> M
    M --> N["X-Site-Id 저장 · 표시 언어 결정"]
    N --> O{"공용 단말?"}
    O -->|아니오| Q["업무 화면"]
    O -->|예| P["사원증 스캔 → 작업자 · 언어 적용"]
    P --> Q
```

### 처리 단계

| No | 처리 | 담당 서비스·테이블 | 실패 시 |
|---|---|---|---|
| 1 | 회사 코드로 테넌트 ID 확인(`TenantRepository.resolveByCode`, 시스템 컨텍스트), 이후 요청 컨텍스트에 테넌트 설정 | `tenant` | `PLT-E001` |
| 2 | 로그인 ID(대소문자 무시)로 사용자 조회, 활성·잠금 확인 | `app_user` | `PLT-E001`, `PLT-E004` |
| 3 | 비밀번호 해시 비교. 실패 시 실패 횟수·잠금 갱신, 감사로그 LOGIN_FAILED | `app_user`, `audit_log` | `PLT-E001` |
| 4 | 토큰 발급(sub, tid, ep, ct, exp), 감사로그 LOGIN | `AuthService` | – |
| 5 | 허용 사이트 목록 반환, 1개면 자동 선택 | `user_site`, `site` | `PLT-E003` |
| 6 | 표시 언어 결정(사용자 → 사이트 → 테넌트), 언어 번들 내려받기 | `I18nService` | – |
| 7 | (공용 단말) 사원증 스캔 → `WorkerIdentityProvider.findByBadge` → 작업자 ID·언어 | MD 구현 | `PLT-E012` |
| 8 | 이후 요청에 `X-Site-Id`, `X-Worker-Id` 포함, 서버가 요청마다 검사 | `RequestPipeline` | `PLT-E003`, `PLT-E011` |

### 트랜잭션·잠금
- 로그인 실패 횟수 갱신은 짧은 트랜잭션 하나(사용자 행 잠금). 로그인은 멱등성 대상이 아니다.
- 토큰 무효화는 `session_epoch` 증가로 한다(서버 세션 테이블 없음).

### 생성·변경 데이터

| 테이블 | 변경 |
|---|---|
| `app_user` | failed_login_count, locked_until, last_login_at |
| `audit_log` | LOGIN, LOGIN_FAILED, PASSWORD_CHANGE |

### 이벤트
- 없음.

---

## 7. FLOW-PLT-06 설정 조회·표시 언어 결정

### 목적 / 트리거 / 참여자
- **목적**: 업무 처리 중 설정 값과 화면 문구를 정해진 우선순위로 찾는다.
- **트리거**: `ConfigService.get(key, scopeCtx)`, `I18nService.message(key, args)` 호출.
- **참여자**: 각 파트 서비스, `ConfigService`, `I18nService` / `config_value`, `i18n_message_override`, `i18n_text`, 패키지 리소스.

### 흐름도

```mermaid
flowchart TD
    A["ConfigService.get(key, 사이트, 품목)"] --> B{"ITEM_SITE 값?"}
    B -->|예| Z["값 반환 + 출처 범위"]
    B -->|아니오| C{"SITE 값?"}
    C -->|예| Z
    C -->|아니오| D{"TENANT 값?"}
    D -->|예| Z
    D -->|아니오| E{"SYSTEM 값?"}
    E -->|예| Z
    E -->|아니오| F["레지스트리 기본값"]
    F --> Z
```

### 처리 단계

| No | 처리 | 담당 서비스·테이블 | 실패 시 |
|---|---|---|---|
| 1 | 키가 레지스트리에 있는지 확인 | `ConfigRegistry` | `PLT-E031` (개발 오류) |
| 2 | ITEM_SITE → SITE → TENANT → SYSTEM 순으로 값 조회 (한 번의 쿼리로 모두 읽고 우선순위 선택) | `config_value` | – |
| 3 | 없으면 레지스트리 기본값, 타입 변환 | `ConfigRegistry` | `PLT-E030` |
| 4 | 문구: 언어 후보(요청 → 작업자 → 사용자 → 사이트 → 테넌트)마다 덮어쓰기 → 리소스 확인, 모두 없으면 키 표시 | `i18n_message_override`, 리소스 | – |
| 5 | 데이터 이름: 언어 후보마다 `i18n_text` → 원본 `*_name` | `i18n_text` | – |

### 트랜잭션·잠금
- 읽기만 한다. 노드 캐시 30초, 변경한 노드는 즉시 무효화.

### 생성·변경 데이터
- 없음.

### 이벤트
- 없음.

---

## 변경 이력

| 버전 | 날짜 | 내용 |
|---|---|---|
| v1.0 | 2026-12-03 | 통합본 최초 작성 |
| v1.0.1 | 2026-12-03 | PostgreSQL 전용 표현(ON CONFLICT, set_config, RLS 등)을 MariaDB 기준(INSERT IGNORE, ON DUPLICATE KEY UPDATE, 요청 컨텍스트)으로 정정 |
| v1.1 | 2026-12-07 | 용어 변경: 단위 약어 uom을 unit으로 통일(테이블 unit·item_unit·unit_dimension·lot_unit_measure, 컬럼 *_unit_id·unit_code, UnitService, 파트 코드 UNIT, URL /api/v1/unit) |
