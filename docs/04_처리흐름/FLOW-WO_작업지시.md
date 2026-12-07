# FLOW-WO 작업지시 처리흐름

| 항목 | 내용 |
|---|---|
| 문서 ID | FLOW-WO |
| 버전 | v1.3 |
| 작성일 | 2026-12-03 |
| 상위 문서 | [03 전체 운영명세서](../03_전체명세/03_전체_운영명세서.md) |
| 관련 SPEC | [SPEC-WO 작업지시 운영명세서](../05_파트명세/SPEC-WO_작업지시.md) |

> 처리 단계는 모두 하나의 DB 트랜잭션이다(SPEC-ALL §4.10). 잠금 순서: 작업지시 → 공정 LOT → 자재 LOT → 재고 잔량 → 채번 시퀀스.
> 오류가 나면 전체 롤백하고 오류 코드로 응답한다. 경고는 저장하지 않고 409로 돌려준다.

---

## 1. 처리흐름 목록

| ID | 이름 | 관련 기능 ID | 트리거 |
|---|---|---|---|
| FLOW-WO-01 | 작업지시 생성 (수동·엑셀·ERP·재작업) | WO-F01 | 화면 등록, IF 엑셀·ERP 호출, `QcDispositionDecided`(REWORK) |
| FLOW-WO-02 | 작업지시 확정 (스냅샷·소요량) | WO-F03 | 생산관리 [확정], 재작업 자동 확정 설정 |
| FLOW-WO-03 | 자재 요청과 불출 반영 | WO-F05 | [자재 요청], 확정 시 자동(설정), `StockMoved` 이벤트 |
| FLOW-WO-04 | 보류·완료·마감 | WO-F06, WO-F07 | [보류]·[재개]·[완료]·[마감], PRD 진척 호출(자동 완료) |

---

## 2. FLOW-WO-01 작업지시 생성

### 목적
수동·엑셀·ERP·재작업 네 경로의 작업지시를 **같은 서비스**로 검증해 계획(PLANNED) 상태로 만든다.

### 트리거
- W-WO-01 [신규] 저장, W-WO-03 엑셀 업로드(IF-F01이 행마다 호출)
- IF-F03 ERP 생산오더 수신(파일·API)
- `QcDispositionDecided` 이벤트(disposition = REWORK)

### 참여자
| 구분 | 대상 |
|---|---|
| 화면 | W-WO-01, W-WO-03 |
| 서비스 | `WoService.create`, `UnitService.toBase`, `NumberingService.next('WORK_ORDER')`, `ConfigService.get`, `OutboxService.append`, `IdempotencyService.run` |
| 테이블 | 쓰기: `work_order`, `wo_status_history`, `outbox_event` / 조회: `item`, `item_site`, `work_center`, `equipment`, `bom_header`, `routing`, `lot`(재작업) |

### 흐름도

```mermaid
flowchart TD
    A["생성 요청 - 수동·엑셀·ERP·재작업"] --> B{"같은 요청 처리 이력?"}
    B -->|예| B1["저장된 응답 반환"]
    B -->|아니오| C{"필수값·품목 생산 가능?"}
    C -->|아니오| E1["PLT-E011 · WO-E002"]
    C -->|예| D["단위 환산 - 기준 단위 수량"]
    D --> F{"수량 > 0 · 일정 맞음?"}
    F -->|아니오| E2["WO-E005 · WO-E006"]
    F -->|예| G{"라인·설비가 있으면 사이트·소속 일치?"}
    G -->|아니오| E3["WO-E009"]
    G -->|예| H{"출처가 ERP?"}
    H -->|예| H1{"같은 ERP 오더 있음?"}
    H1 -->|PLANNED| H2["기존 지시 갱신 - WO-F02"]
    H1 -->|확정 이후| E4["WO-E011"]
    H1 -->|없음| I["채번 WORK_ORDER"]
    H -->|아니오| I
    I --> J["초과 허용률 초기값 - item_site 또는 설정"]
    J --> K["work_order INSERT - PLANNED"]
    K --> L["wo_status_history INSERT"]
    L --> M["outbox WorkOrderCreated"]
    M --> N{"재작업 자동 확정 설정?"}
    N -->|예| O["FLOW-WO-02 확정 이어서 실행"]
    N -->|아니오| P["응답 - 지시번호·상태"]
    O --> P
```

### 처리 단계

| No | 처리 | 담당 서비스·테이블 | 실패 시 |
|---|---|---|---|
| 1 | 멱등성 확인(`client_request_id`, 이벤트는 `evt:eventId`) | `IdempotencyService.run` / `client_request_log` | 저장된 응답 반환 |
| 2 | 필수값, 품목 활성·생산 품목(SF/FG)·`item_site` 존재 | `item`, `item_site` 조회 | PLT-E011, WO-E002 |
| 3 | 입력 수량 → 기준 단위 환산, 정수 단위 확인 | `UnitService.toBase` | UNIT-E001, UNIT-E003 |
| 4 | 수량 > 0, 시작 ≤ 종료, 납기 ≥ 시작 | – | WO-E005, WO-E006 |
| 5 | 라인·설비는 선택. 있으면 라인 활성·같은 사이트·유형 LINE, 설비는 그 라인 소속 | `work_center`, `equipment` 조회 | WO-E009 |
| 6 | ERP: 같은 사이트 ERP 오더 조회 → PLANNED면 갱신으로 전환 | `work_order` (`uq_work_order_erp`) | WO-E011 |
| 7 | 재작업: `rework_lot_id` 필수, LOT 품목 = 지시 품목 | `lot` 조회 | WO-E018 |
| 8 | 지시번호 채번(사이트 현지 날짜) | `NumberingService.next` | PLT-E020 |
| 9 | 초과 생산 허용률 초기값 | `item_site`, `ConfigService.get('prd.over_production_rate')` | – |
| 10 | 지시 INSERT, 이력 INSERT | `work_order`, `wo_status_history` | PLT-E014(잠금) |
| 11 | 이벤트 기록 | `OutboxService.append(WorkOrderCreated)` | 롤백 |

### 트랜잭션·잠금
- 요청 1건 = 트랜잭션 1개. 엑셀 업로드는 **행마다 독립 트랜잭션**(IF-F01 정책), 실패 행은 오류 목록으로 돌려준다.
- 채번 시퀀스 행 잠금(`numbering_sequence FOR UPDATE`)은 트랜잭션 마지막 쪽에서 잡아 대기 시간을 줄인다.
- ERP 중복은 부분 UNIQUE 인덱스(`uq_work_order_erp`)로 최종 보장한다. 동시 수신 시 한 건은 UNIQUE 위반 → 재시도 시 갱신 경로로 처리.
- 재작업 중복은 `uq_work_order_rework_disp`로 보장한다.

### 생성·변경 데이터
| 테이블 | 내용 |
|---|---|
| `work_order` | 신규 1행(status PLANNED, `source`, `input_qty`·`input_unit_id`, `over_production_rate`) 또는 ERP 갱신 |
| `wo_status_history` | NULL → PLANNED, reason `CREATE_MANUAL` / `CREATE_EXCEL` / `CREATE_ERP` / `CREATE_REWORK` |
| `client_request_log` | 응답 저장 |
| `outbox_event` | `WorkOrderCreated` |

### 이벤트
| 이벤트 | 구독 |
|---|---|
| `WorkOrderCreated` | (1차 구독 없음) 2차 알림·계획 모듈 |

---

## 3. FLOW-WO-02 작업지시 확정 (스냅샷·소요량)

### 목적
계획 상태 지시를 현장에 내보낸다. 승인된 BOM·라우팅을 지시 전용 테이블에 복사하고, 자재 소요량을 계산하고, 재고 부족을 알려 준다.

### 트리거
- W-WO-01·02 [확정], 일괄 확정(건별 독립 트랜잭션)
- 재작업 지시 자동 확정(`wo.rework_auto_release = true`)

### 참여자
| 구분 | 대상 |
|---|---|
| 화면 | W-WO-01, W-WO-02 |
| 서비스 | `WoService.release`, `WorkOrderStateMachine`, `RequirementCalculator.calc`, `UnitService`, `InventoryQuery.available`, `ConfigService.get`, `OutboxService.append` |
| 테이블 | 쓰기: `work_order`, `wo_operation`, `wo_op_equipment`, `wo_material`, `wo_status_history`, (설정 시) `material_request`·`material_request_line` / 조회: `bom_header`, `bom_line`, `routing`, `routing_operation`, `item_site`, `inventory_balance` |

### 흐름도

```mermaid
flowchart TD
    A["확정 요청 - 지시 선택"] --> B["work_order 행 잠금"]
    B --> C{"상태 PLANNED?"}
    C -->|아니오| E1["WO-E001"]
    C -->|예| D{"승인 BOM 유효?"}
    D -->|아니오| E2["WO-E003"]
    D -->|예| F{"승인 라우팅 유효 · 공정 있음?"}
    F -->|아니오| E3["WO-E004 · WO-E019"]
    F -->|예| G["공정 스냅샷 - routing_operation 복사"]
    G --> G1["마지막 공정 입고점 고정"]
    G1 --> H["자재 스냅샷 - bom_line 복사"]
    H --> I["소요량 계산 - RequirementCalculator"]
    I --> J["가용 재고 조회 - InventoryQuery"]
    J --> K{"재고 부족?"}
    K -->|아니오| N["상태 RELEASED · 이력"]
    K -->|예| L{"확정 차단 설정?"}
    L -->|예| E4["WO-E010 오류"]
    L -->|아니오| M{"경고 확인됨?"}
    M -->|아니오| W["409 경고 반환 - 저장 안 함"]
    M -->|예| M1["부족 목록 ext 기록"]
    M1 --> N
    N --> O{"자동 자재 요청 설정?"}
    O -->|예| P["FLOW-WO-03 요청 생성"]
    O -->|아니오| Q["outbox WorkOrderReleased · StatusChanged"]
    P --> Q
    Q --> R["응답 - 공정·자재·경고"]
```

### 처리 단계

| No | 처리 | 담당 서비스·테이블 | 실패 시 |
|---|---|---|---|
| 1 | 지시 행 잠금, 상태 PLANNED 확인 | `work_order FOR UPDATE`, `WorkOrderStateMachine` | WO-E001 |
| 2 | 기준일 결정(`wo.snapshot_date_basis`) | `ConfigService.get` | – |
| 3 | BOM 선택: 지정 버전 또는 같은 품목·APPROVED·기준일 유효 | `bom_header` | WO-E003 |
| 4 | 라우팅 선택: 같은 조건, 공정 1개 이상, `op_unit` 환산 가능 | `routing`, `routing_operation`, `UnitService` | WO-E004, WO-E019, UNIT-E005 |
| 5 | `wo_operation` INSERT(op_seq 순, `area_id`·라인 복사, 마지막 공정 `is_receipt_point = true`, 입고 위치 기본값), `wo_op_equipment`에 허용 설비 복사(배정 설비 `equipment_id`는 비워 둠) | `wo_operation`, `wo_op_equipment` | – |
| 6 | `wo_material` INSERT(라인 복사, 공정 미지정은 첫 공정, 투입 방식은 자재 `item_site`) | `wo_material`, `item_site` | – |
| 7 | 소요량 계산(자재 기준 단위, 정수 단위 올림) | `RequirementCalculator.calc` | UNIT-E001 |
| 8 | 자재별 가용 재고 합과 (소요량 − 불출량) 비교 | `InventoryQuery.available` | WO-E010(차단) / 409 경고 |
| 9 | 버전 ID 저장, 허용률 고정, 상태 RELEASED, `released_at/by` | `work_order` | – |
| 10 | 상태 이력 | `wo_status_history` | – |
| 11 | (설정) 자재 요청 자동 생성 | FLOW-WO-03 | 롤백 |
| 12 | 이벤트 기록 | `OutboxService.append` | 롤백 |
| (참고) | 부족 자재가 직접 만드는 반제품이면 경고·미리보기에서 [작업지시 만들기]로 신규 등록 화면(품목·수량 채움)으로 이동. 서버가 지시를 만들지 않으며 상위 지시와 연결하지 않는다(WO-F03, BR-WO-19) | W-WO-01 → FLOW-WO-01 | – |

### 트랜잭션·잠금
- 지시 행을 첫 단계에서 잠가 동시 확정·수정을 막는다(두 번째 요청은 상태 검사에서 WO-E001).
- 재고 조회는 **잠그지 않는다**(경고용 참고 값). 확정이 재고를 예약하지 않는다.
- 경고 응답(409)일 때는 트랜잭션을 롤백하고 `client_request_log`에도 저장하지 않는다. 재요청은 새 `client_request_id` + `confirmWarnings = true`.
- 일괄 확정은 지시 id 오름차순으로 한 건씩 처리해 잠금 순서를 고정한다.

### 생성·변경 데이터
| 테이블 | 내용 |
|---|---|
| `work_order` | status RELEASED, `bom_header_id`, `routing_id`, `released_at/by`, (경고 확인 시) `ext.shortage` |
| `wo_operation` | 라우팅 공정 수만큼 INSERT (WAITING) |
| `wo_op_equipment` | 라우팅 허용 설비 수만큼 INSERT (없으면 0행) |
| `wo_material` | BOM 라인 수만큼 INSERT (`required_qty`) |
| `wo_status_history` | PLANNED → RELEASED |
| `outbox_event` | `WorkOrderReleased`, `WorkOrderStatusChanged`, (설정) `MaterialRequested` |

### 이벤트
| 이벤트 | 구독 |
|---|---|
| `WorkOrderReleased` | PRD(`prd.wip_lot_create_on = RELEASE`면 공정 LOT 생성), IF(런카드·작업지시서 자동 출력) |
| `WorkOrderStatusChanged` | IF(ERP 상태 송신) |

### 시퀀스

```mermaid
sequenceDiagram
    participant U as 생산관리 W-WO-02
    participant W as WoService
    participant M as MD 조회
    participant R as RequirementCalculator
    participant I as InventoryQuery
    participant D as DB
    U->>W: POST release (confirmWarnings=false)
    W->>D: work_order FOR UPDATE
    W->>M: 승인 BOM·라우팅 조회 (기준일)
    W->>D: wo_operation INSERT
    loop BOM 라인마다
        W->>R: calc(planQty, bomLine, ctx)
        R-->>W: 소요량 (자재 기준 단위)
        W->>D: wo_material INSERT
        W->>I: available(item, site)
    end
    alt 부족 있음, 확인 안 됨
        W-->>U: 409 warnings WO-E010 (롤백)
        U->>W: POST release (confirmWarnings=true, 새 요청 ID)
        Note over W,D: 같은 처리를 다시 수행
    end
    W->>D: status RELEASED, 이력, outbox
    W-->>U: 200 지시·공정·자재
```

---

## 4. FLOW-WO-03 자재 요청과 불출 반영

### 목적
작업에 필요한 자재를 창고에 요청하고, 창고의 불출(INV-F03) 결과를 이벤트로 받아 요청 이행 수량과 지시 자재 불출 수량을 갱신한다.

### 트리거
- W-WO-04 [요청 생성], 확정 시 자동(`wo.auto_material_request_on_release`)
- INV의 `StockMoved` 이벤트(`refDocType = MAT_REQUEST`)

### 참여자
| 구분 | 대상 |
|---|---|
| 화면 | W-WO-04 (요청), INV 불출 단말(이행 — INV 문서) |
| 서비스 | `MaterialRequestService.create/cancel`, `MaterialRequestEventHandler.onStockMoved`, `NumberingService.next('MAT_REQUEST')`, `IdempotencyService.run`, `OutboxService.append` |
| 테이블 | 쓰기: `material_request`, `material_request_line`, `wo_material` / 조회: `work_order`, `location` |

### 흐름도 (요청 생성)

```mermaid
flowchart TD
    A["요청 입력 - 지시·도착 위치·자재 행"] --> B{"지시 상태 확정·진행?"}
    B -->|보류| E1["WO-E012"]
    B -->|그 밖| E2["WO-E001"]
    B -->|예| C{"도착 위치 같은 사이트?"}
    C -->|아니오| E3["WO-E020"]
    C -->|예| D["행 수량 기준 단위 환산 - 비면 남은 소요량"]
    D --> F{"요청 누적 > 소요량?"}
    F -->|예| F1{"경고 확인됨?"}
    F1 -->|아니오| W["409 경고 WO-E013"]
    F1 -->|예| G["채번 MAT_REQUEST"]
    F -->|아니오| G
    G --> H["material_request · line INSERT"]
    H --> I["wo_material.requested_qty 증가"]
    I --> J["outbox MaterialRequested"]
    J --> K["INV 불출 작업 목록에 표시"]
```

### 흐름도 (불출 반영)

```mermaid
flowchart TD
    A["StockMoved 수신"] --> B{"이미 처리한 eventId?"}
    B -->|예| B1["무시"]
    B -->|아니오| C{"참조 문서 MAT_REQUEST?"}
    C -->|아니오| C1["무시"]
    C -->|예| D["material_request 행 잠금"]
    D --> E["행 fulfilled_qty 증감 - 역분개는 차감"]
    E --> F["wo_material.issued_qty 증감"]
    F --> G{"모든 행 충족?"}
    G -->|예| H["상태 FULFILLED"]
    G -->|아니오| I{"이행 수량 > 0?"}
    I -->|예| J["상태 PARTIAL"]
    I -->|아니오| K["상태 REQUESTED"]
    H --> L["처리 완료 기록"]
    J --> L
    K --> L
```

### 처리 단계

| No | 처리 | 담당 서비스·테이블 | 실패 시 |
|---|---|---|---|
| 1 | 지시 상태 확인(RELEASED·IN_PROGRESS) | `work_order` 조회 | WO-E012, WO-E001 |
| 2 | 도착 위치 확인(기본: 라인 현장 로케이션) | `location` 조회 | WO-E020 |
| 3 | 행 수량 환산, 기본값 = `required_qty − requested_qty` | `UnitService.toBase` | WO-E013, UNIT-E001 |
| 4 | 요청 누적 초과 경고 | – | 409 WO-E013 |
| 5 | 채번, 헤더·행 INSERT, `requested_qty` 증가 | `material_request`, `material_request_line`, `wo_material` | 롤백 |
| 6 | `MaterialRequested` 기록 | `OutboxService` | 롤백 |
| 7 | (구독) 중복 제거 → 참조 문서 확인 | `IdempotencyService.run` | 무시 |
| 8 | (구독) 행 이행 수량·`issued_qty` 증감, 상태 재계산 | `material_request_line`, `wo_material`, `material_request` | 재시도 |
| 9 | (취소) REQUESTED·PARTIAL만, `cancelled_qty` 계산, `requested_qty` 차감, CANCELLED, `MaterialRequestCancelled` | 같은 테이블 | WO-E014 |

### 트랜잭션·잠금
- 생성: 지시 행은 잠그지 않는다(`wo_material` 행만 `FOR UPDATE`로 잠가 동시 요청 누적을 정확히 계산).
- 구독: 이벤트 1건 = 트랜잭션 1개. `material_request` 헤더 → 행(id 오름차순) → `wo_material` 순으로 잠근다.
- 구독 처리 실패는 발행기가 재시도한다. `eventId` 기준 멱등성으로 두 번 반영되지 않는다.
- 지시가 이미 CANCELLED·CLOSED여도 불출 사실은 기록한다(재고 사실과 맞추기 위함). 상태는 바꾸지 않는다.

### 생성·변경 데이터
| 테이블 | 내용 |
|---|---|
| `material_request` | 신규(REQUESTED) / 상태 PARTIAL·FULFILLED·CANCELLED |
| `material_request_line` | 신규 / `fulfilled_qty`, `cancelled_qty` |
| `wo_material` | `requested_qty`, `issued_qty` |
| `client_request_log` | 요청·이벤트 처리 기록 |

### 이벤트
| 이벤트 | 방향 | 내용 |
|---|---|---|
| `MaterialRequested` | 발행 → INV | 불출 작업 목록 등록 |
| `MaterialRequestCancelled` | 발행 → INV | 불출 작업 목록에서 제거(기준 문서 추가 요청) |
| `StockMoved` | 구독 ← INV | 이행 수량 반영 |

### 시퀀스

```mermaid
sequenceDiagram
    participant P as 생산관리 W-WO-04
    participant W as WO 서비스
    participant O as Outbox
    participant V as INV 불출 INV-F03
    P->>W: POST material-requests
    W->>W: 검증·채번·INSERT
    W->>O: MaterialRequested
    O-->>V: 이벤트 전달 (불출 작업 목록)
    V->>V: LOT 스캔, InventoryService.post(MOV)
    V->>O: StockMoved (refDocType=MAT_REQUEST)
    O-->>W: 이벤트 전달
    W->>W: 중복 확인, fulfilled_qty·issued_qty 갱신
    W->>W: 상태 PARTIAL 또는 FULFILLED
```

---

## 5. FLOW-WO-04 보류·완료·마감

### 목적
진행 중 지시를 멈추고(보류) 다시 시작하며(재개), 생산이 끝나면 완료하고, 정정이 끝나면 마감해 이후 변경을 막는다.

### 트리거
- [보류]·[재개]: 생산관리·반장 (W-WO-02, T-WO-02)
- 자동 완료: PRD 실적 보고 안의 `WoService.applyProgress`
- [완료]·[완료 취소]·[마감]: 생산관리 (W-WO-02, 일괄 마감)

### 참여자
| 구분 | 대상 |
|---|---|
| 화면 | W-WO-02, T-WO-02 |
| 서비스 | `WoService.hold/resume/complete/reopen/close`, `WoService.applyProgress`(PRD 호출), `WorkOrderStateMachine`, `AuditService.record`, `OutboxService.append` |
| 테이블 | 쓰기: `work_order`, `wo_operation`, `wo_status_history`, `material_request(_line)`, `wo_material` / 조회: `lot`(공정 LOT 잔존 확인) |

### 흐름도

```mermaid
flowchart TD
    A["상태 변경 요청"] --> B["work_order 행 잠금"]
    B --> C{"요청 종류"}
    C -->|보류| D{"확정 또는 진행?"}
    D -->|아니오| E1["WO-E001"]
    D -->|예| D1["보류 전 상태 저장 · ON_HOLD"]
    C -->|재개| R{"보류 중?"}
    R -->|아니오| E1
    R -->|예| R1["보류 전 상태로 복귀"]
    C -->|완료| F{"진행 중 · 작업 중 LOT 없음?"}
    F -->|아니오| E2["WO-E001 · WO-E015"]
    F -->|예| F1{"수량 미달·대기 LOT?"}
    F1 -->|예, 미확인| W1["409 경고 WO-E016"]
    F1 -->|아니오 또는 확인| F2["COMPLETED · 공정 완료"]
    C -->|마감| G{"완료 · 공정 LOT 없음?"}
    G -->|아니오| E3["WO-E001 · WO-E015"]
    G -->|예| G1{"현장 잔량 확인 설정"}
    G1 -->|BLOCK 이고 잔량| E4["WO-E017"]
    G1 -->|WARN 이고 미확인| W2["409 경고 WO-E017"]
    G1 -->|통과| G2["남은 자재 요청 취소 · CLOSED"]
    D1 --> H["상태 이력 · 감사로그"]
    R1 --> H
    F2 --> H
    G2 --> H
    H --> I["outbox WorkOrderStatusChanged"]
```

### 흐름도 (자동 완료 — PRD 실적 안)

```mermaid
flowchart TD
    A["PRD applyProgress 호출"] --> B["wo_operation 누적 양품·불량"]
    B --> C{"입고점 공정?"}
    C -->|예| C1["work_order.good_qty 누적"]
    C -->|아니오| D["work_order.defect_qty 누적"]
    C1 --> D
    D --> E{"공정 양품 ≥ 지시 수량?"}
    E -->|예| E1["공정 COMPLETED"]
    E -->|아니오| F{"자동 완료 조건?"}
    E1 --> F
    F -->|예| G["지시 COMPLETED · 이력 AUTO_COMPLETE"]
    F -->|아니오| H["반환"]
    G --> I["outbox WorkOrderStatusChanged"]
    I --> H
```

자동 완료 조건: `wo.auto_complete = true` AND `good_qty ≥ plan_qty` AND 이 지시의 `lot.stage = PROCESS AND lot.status = AVAILABLE` 0건.

### 처리 단계

| No | 처리 | 담당 서비스·테이블 | 실패 시 |
|---|---|---|---|
| 1 | 지시 행 잠금, 전이 가능 여부 | `work_order FOR UPDATE`, `WorkOrderStateMachine` | WO-E001 |
| 2 | 보류: 사유 필수, `hold_from_status` 저장 | `work_order` | PLT-E011 |
| 3 | 재개: `hold_from_status`로 복귀 | `work_order` | WO-E001 |
| 4 | 완료: 작업 중 LOT 확인(`lot.op_state = RUNNING`), 미달·대기 LOT 경고 | `lot` 조회 | WO-E015, 409 WO-E016 |
| 5 | 완료 취소: COMPLETED → IN_PROGRESS, 공정 상태 재계산 | `work_order`, `wo_operation` | WO-E001 |
| 6 | 마감: 공정 LOT 잔존 확인, 현장 잔량(`issued_qty − consumed_qty`) 확인 | `lot`, `wo_material` | WO-E015, WO-E017 |
| 7 | 마감: 남은 자재 요청 자동 취소 | `material_request(_line)`, `wo_material` | 롤백 |
| 8 | 상태 이력, 감사로그(보류·재개·완료 취소·마감) | `wo_status_history`, `AuditService.record` | 롤백 |
| 9 | 이벤트 기록 | `OutboxService.append(WorkOrderStatusChanged)`, (요청 취소) `MaterialRequestCancelled` | 롤백 |

### 트랜잭션·잠금
- 지시 행을 먼저 잠근다. PRD 실적 트랜잭션도 `WoService.lockForProduction`으로 같은 행을 먼저 잠그므로, 보류와 실적이 동시에 와도 하나씩 처리된다(보류가 먼저면 실적은 PRD-E012).
- `lot` 조회는 잠그지 않는다. 지시 행 잠금으로 PRD의 새 작업 시작이 막혀 있으므로 판단이 바뀌지 않는다.
- 일괄 마감은 id 오름차순, 건별 독립 트랜잭션.

### 생성·변경 데이터
| 테이블 | 내용 |
|---|---|
| `work_order` | status, `hold_from_status`, `completed_at/by`, `closed_at/by` |
| `wo_operation` | 완료 시 진행 공정 COMPLETED, 완료 취소 시 재계산 |
| `wo_status_history` | 전이마다 1행 |
| `material_request(_line)`, `wo_material` | 마감 시 남은 요청 취소 |
| `audit_log` | 보류·재개·완료 취소·마감 |

### 이벤트
| 이벤트 | 구독 |
|---|---|
| `WorkOrderStatusChanged` | IF(ERP 상태·마감 송신). 2차 대시보드 |
| `MaterialRequestCancelled` | INV(불출 작업 목록 제거) |

---

## 변경 이력

| 버전 | 날짜 | 내용 |
|---|---|---|
| v1.0 | 2026-12-03 | 통합본 최초 작성 |
| v1.1 | 2026-12-07 | 라우팅 공정 수행 범위를 AREA 필수·라인·설비 선택으로 변경(D-MD-07) 반영(검증·스냅샷·작업 시작 흐름) |
| v1.2 | 2026-12-07 | 용어 변경: 단위 약어 uom을 unit으로 통일(테이블 unit·item_unit·unit_dimension·lot_unit_measure, 컬럼 *_unit_id·unit_code, UnitService, 파트 코드 UNIT, URL /api/v1/unit) |
| v1.3 | 2026-12-07 | FLOW-WO-02에 부족 반제품 [작업지시 만들기] 이동 안내 추가(서버는 지시를 만들지 않음). |
