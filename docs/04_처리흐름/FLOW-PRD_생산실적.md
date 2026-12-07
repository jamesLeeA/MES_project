# FLOW-PRD 생산실적 처리흐름

| 항목 | 내용 |
|---|---|
| 문서 ID | FLOW-PRD |
| 버전 | v1.3 |
| 작성일 | 2026-12-03 |
| 상위 문서 | [03 전체 운영명세서](../03_전체명세/03_전체_운영명세서.md) |
| 관련 SPEC | [SPEC-PRD 생산실적 운영명세서](../05_파트명세/SPEC-PRD_생산실적.md) |
| 이전 흐름도 | 처리흐름도 v0.2 (LOT-F08·F09, F10, F11 1/2·2/2, F13 장표) — FLOW-PRD-01~04와 같은 내용 |

> 모든 흐름은 한 요청 = 한 트랜잭션이다. 잠금 순서: 작업지시(`WoService.lockForProduction`) → 공정 LOT → 자재 LOT(id 오름차순) → 재고 잔량(INV 내부) → 채번.
> 오류는 전체 롤백 후 오류 코드 응답. 경고(WARN)는 저장 없이 409 `warnings[]`, `confirmWarnings = true`로 재요청.

---

## 1. 처리흐름 목록

| ID | 이름 | 관련 기능 ID | 트리거 |
|---|---|---|---|
| FLOW-PRD-01 | 공정 LOT 생성·작업 시작 | PRD-F01, PRD-F02 | 런카드 스캔·[시작], `WorkOrderReleased`(RELEASE 설정), 수동 생성 |
| FLOW-PRD-02 | 자재 투입 (검증 체인) | PRD-F03 | 자재 LOT 스캔 |
| FLOW-PRD-03 | 공정 실적 보고·생산입고 | PRD-F04, PRD-F05 | [부분 실적]·[완료] |
| FLOW-PRD-04 | 실적 취소 (역분개) | PRD-F06 | 반장 [취소] |
| FLOW-PRD-05 | 작업 일시정지·재개 | PRD-F07 | [일시정지]·[재개] |

---

## 2. FLOW-PRD-01 공정 LOT 생성·작업 시작

### 목적
작업지시의 생산을 공정 LOT 단위로 시작한다. 설정에 따라 LOT을 미리 만들거나(확정 시), 시작하면서 만든다(기본).

### 트리거
- T-PRD-01 런카드 스캔 후 [시작], 또는 T-WO-01에서 지시 선택 후 [시작](LOT 없음 → START 모드 생성)
- `WorkOrderReleased` 이벤트(`prd.wip_lot_create_on = RELEASE`)
- T-PRD-05 수동 생성

### 참여자
| 구분 | 대상 |
|---|---|
| 화면 | T-WO-01, T-PRD-01, T-PRD-05 |
| 서비스 | `WipLotService.create`, `WipOperationService.start`, `WoService.lockForProduction/markInProgress`, `LotService.create/setOpState/moveToOperation`, `OutboxService` |
| 테이블 | 쓰기: `wip_op_record` (+ LOT 서비스로 `lot`, `lot_status_history`) / WO 서비스로 `work_order`, `wo_operation`, `wo_status_history` |

### 흐름도

```mermaid
flowchart TD
    A["시작 요청 - 런카드 스캔 또는 지시 선택"] --> B{"LOT 지정됨?"}
    B -->|아니오, START 모드| C["작업지시 잠금"]
    C --> C1{"지시 확정·진행?"}
    C1 -->|아니오| E1["PRD-E012 · PRD-E018"]
    C1 -->|예| C2{"생성 합계 ≤ 지시 × 허용률?"}
    C2 -->|아니오| E2["PRD-E006"]
    C2 -->|예| C3["LotService.create - PROCESS·가용·대기·첫 공정"]
    C3 --> G
    B -->|예| D["작업지시 잠금 · LOT 잠금"]
    D --> D1{"공정 단계 · 지시 상태 맞음?"}
    D1 -->|아니오| E3["PRD-E002 · PRD-E012 · PRD-E018"]
    D1 -->|예| D2{"LOT 가용 · 대기?"}
    D2 -->|보류| E4["LOT-E009"]
    D2 -->|작업 중| E5["PRD-E016"]
    D2 -->|예| D3{"스캔 공정 = 현재 공정?"}
    D3 -->|앞 공정 또는 순서 강제| E6["PRD-E008"]
    D3 -->|뒤 공정, 강제 해제| W1["409 경고 PRD-E007 - 확인 시 공정 이동"]
    D3 -->|예| G{"설비가 공정 수행 범위 안 · 작업자 유효?"}
    W1 --> G
    G -->|아니오| E7["PRD-E009 · PRD-E020"]
    G -->|예| H["AREA·라인·설비 확정 후 wip_op_record INSERT - RUNNING, in_qty = lot.qty"]
    H --> I["LOT op_state RUNNING"]
    I --> J["WoService.markInProgress - 지시·공정 진행"]
    J --> K["outbox WipOperationStarted"]
    K --> L["응답 - 공정·투입 대상 자재"]
```

### 처리 단계

| No | 처리 | 담당 서비스·테이블 | 실패 시 |
|---|---|---|---|
| 1 | 멱등성 확인 | `IdempotencyService.run` | 저장 응답 반환 |
| 2 | 지시 잠금, 상태 확인 | `WoService.lockForProduction` | PRD-E012, PRD-E018 |
| 3 | (START 모드) 생성 수량 계산(`lot_gen_rule`), 합계 확인, LOT 생성 | `LotService.create` (채번 LOT_SF·LOT_FG) | PRD-E006 |
| 4 | LOT 잠금, 단계·상태·op_state 확인 | `lot` (LOT 조회 서비스) | PRD-E002, LOT-E009, PRD-E016 |
| 5 | 스캔 공정과 현재 공정 비교, 건너뛰기 경고 | `wo_operation` 조회 | PRD-E008, 409 PRD-E007 |
| 6 | 설비가 공정 수행 범위 안인지 검증(배정 설비 → 허용 설비 → 라인 → AREA), 작업자 검증, 근무조·업무 일자 결정 | `WoQuery.scopeMatch`, `equipment`, `worker`, `shift` 조회 | PRD-E009, PRD-E020 |
| 7 | 공정 실적 생성(공정·AREA·라인·설비 확정) | `wip_op_record` INSERT | 롤백 (`uq_wip_op_running` 위반 시 PRD-E016) |
| 8 | LOT 작업 중 표시 | `LotService.setOpState` | 롤백 |
| 9 | 지시·공정 진행 전환, 공정 `in_qty` 누적 | `WoService.markInProgress` | 롤백 |
| 10 | 이벤트 기록 | `OutboxService.append(WipOperationStarted)` | 롤백 |

### 트랜잭션·잠금
- 첫 단계에서 지시 행을 잠근다. 같은 지시의 시작·실적 요청은 지시 단위로 차례로 처리된다(스캔 1초 목표 안에서 짧게 유지).
- 같은 LOT 동시 시작은 LOT 행 잠금 + 부분 UNIQUE 인덱스(`uq_wip_op_running`)로 막는다.
- RELEASE 모드 생성은 이벤트 1건 = 트랜잭션 1개, `evt:eventId` 멱등.

### 생성·변경 데이터
| 테이블 | 내용 |
|---|---|
| `lot` (LOT) | (생성 시) 신규 PROCESS LOT, `op_state` QUEUED → RUNNING |
| `wip_op_record` | RUNNING 1행 |
| `work_order`, `wo_operation`, `wo_status_history` (WO) | RELEASED → IN_PROGRESS, WAITING → IN_PROGRESS, `in_qty` |
| `outbox_event` | `LotCreated`(LOT), `WipOperationStarted` |

### 이벤트
| 이벤트 | 구독 |
|---|---|
| `LotCreated` | IF(런카드 라벨 출력) |
| `WipOperationStarted` | 2차 설비·전광판 |

### 시퀀스

```mermaid
sequenceDiagram
    participant T as 단말 T-PRD-01
    participant P as PRD 서비스
    participant W as WoService
    participant L as LotService
    participant O as Outbox
    T->>P: POST op-records (lotNo, equipment, workers)
    P->>W: lockForProduction(woId)
    W-->>P: 지시 상태·허용률
    P->>L: LOT 잠금·조회
    P->>P: 검증 (공정·상태·설비·작업자)
    P->>P: wip_op_record INSERT RUNNING
    P->>L: setOpState(lot, RUNNING)
    P->>W: markInProgress(woId, woOpId, inQty)
    P->>O: WipOperationStarted
    P-->>T: 200 공정·투입 대상 자재
```

---

## 3. FLOW-PRD-02 자재 투입 (검증 체인)

### 목적
작업 중인 공정 LOT에 자재 LOT을 스캔해 투입한다. 잘못된 자재는 검증 체인에서 막거나 경고하고, 통과하면 재고 차감·계보 연결을 한 번에 처리한다.

### 트리거
T-PRD-02에서 자재 LOT 바코드 스캔(수량은 기본값 또는 입력).

### 참여자
| 구분 | 대상 |
|---|---|
| 화면 | T-PRD-02 |
| 서비스 | `ConsumptionService.consume`, `ConsumptionValidator` 체인, `UnitService`, `InventoryQuery.available`, `InventoryService.post`, `LotService.closeIfEmpty/link`, `WoService.applyConsumption` |
| 테이블 | 쓰기: `material_consumption` / INV: `inventory_txn`, `inventory_balance` / LOT: `lot`, `lot_genealogy` / WO: `wo_material` |

### 흐름도

```mermaid
flowchart TD
    A["자재 LOT 스캔 · 수량"] --> B{"공정 실적 RUNNING · 지시 진행?"}
    B -->|아니오| E1["PRD-E015 · PRD-E012 · PRD-E018"]
    B -->|예| C{"자재 LOT 가용?"}
    C -->|아니오| E2["LOT-E002 · LOT-E009"]
    C -->|예| D{"BOM 스냅샷 품목 · 지정 공정?"}
    D -->|아니오| E3["PRD-E003 · PRD-E005"]
    D -->|예| F{"유효기간 안?"}
    F -->|아니오| E4["LOT-E005"]
    F -->|예| G{"현장 위치 - 불출 강제 시"}
    G -->|불일치| E5["PRD-E019"]
    G -->|통과| H{"선입선출 위반?"}
    H -->|BLOCK| E6["PRD-E004"]
    H -->|WARN| H1["경고 목록에 추가"]
    H -->|없음| I
    H1 --> I{"잔량 ≥ 수량 · 소요량 초과?"}
    I -->|잔량 부족| E7["PRD-E006"]
    I -->|소요량 초과 WARN| I1["경고 목록에 추가"]
    I -->|통과| J
    I1 --> J{"경고 있고 미확인?"}
    J -->|예| W["409 warnings - 저장 안 함"]
    J -->|아니오| K["InventoryService.post CON"]
    K --> L["잔량 0이면 자재 LOT 소진"]
    L --> M["계보 CONSUME 연결"]
    M --> N["material_consumption INSERT"]
    N --> O["WoService.applyConsumption"]
    O --> P["outbox MaterialConsumed"]
```

### 처리 단계

| No | 처리 | 담당 서비스·테이블 | 실패 시 |
|---|---|---|---|
| 1 | 수량 환산(BOM 라인 단위 또는 기준 단위), 기본값 = min(남은 소요량, LOT 잔량) | `UnitService.toBase` | UNIT-E001, UNIT-E003 |
| 2 | 잠금: 지시 → 공정 LOT → 자재 LOT | `WoService.lockForProduction`, `lot FOR UPDATE` | PLT-E014 |
| 3 | 검증 체인 1~11(SPEC-PRD PRD-F03 표 순서) | `ConsumptionValidator`들 | 각 오류 코드 / 경고 수집 |
| 4 | 경고 있고 미확인이면 409 반환 | – | 롤백, 저장 없음 |
| 5 | 재고 차감 CON(−) | `InventoryService.post` → `inventory_txn`, `inventory_balance` | INV 오류 → PRD-E006 |
| 6 | 잔량 0이면 CONSUMED | `LotService.closeIfEmpty` | 롤백 |
| 7 | 계보 CONSUME(자재 LOT → 공정 LOT) | `LotService.link` → `lot_genealogy` | 롤백 |
| 8 | 투입 기록(확인한 경고 포함) | `material_consumption` INSERT | 롤백 |
| 9 | 지시 자재 투입 누적 | `WoService.applyConsumption` → `wo_material.consumed_qty` | 롤백 |
| 10 | 이벤트 | `OutboxService.append(MaterialConsumed)` | 롤백 |

### 트랜잭션·잠금
- 두 단말이 같은 자재 LOT을 동시에 투입하면 자재 LOT 행 잠금으로 차례로 처리하고, 두 번째는 최신 잔량으로 다시 검증한다(부족하면 PRD-E006).
- 재고 잔량 행 잠금은 `InventoryService.post` 안에서 `id` 오름차순으로 한다.
- 409 경고 응답은 롤백이며 `client_request_log`에 저장하지 않는다.

### 생성·변경 데이터
| 테이블 | 내용 |
|---|---|
| `material_consumption` | 1행 (SCAN) |
| `inventory_txn`, `inventory_balance` (INV) | CON(−) 1건, 잔량 감소 |
| `lot`, `lot_status_history` (LOT) | 잔량 0이면 CONSUMED |
| `lot_genealogy` (LOT) | CONSUME 1행 |
| `wo_material` (WO) | `consumed_qty` 증가 |

### 이벤트
| 이벤트 | 구독 |
|---|---|
| `MaterialConsumed` | IF(ERP 자재 소비 송신) |

---

## 4. FLOW-PRD-03 공정 실적 보고·생산입고

### 목적
작업 중인 공정의 양품·불량을 보고한다. 부분 실적은 누적만 하고, 완료 실적은 LOT을 다음 공정으로 보내거나 생산입고한다. 백플러시·불량 분할·진척 갱신까지 한 트랜잭션으로 처리한다.

### 트리거
T-PRD-03 [부분 실적] 또는 [완료]. 간이 모드(`START_AND_REPORT`)는 FLOW-PRD-01 처리 뒤 이어서 실행.

### 참여자
| 구분 | 대상 |
|---|---|
| 화면 | T-PRD-03 |
| 서비스 | `WipOperationService.report`, `BackflushService`, `ReceiptService`(PRD-F05), `UnitService`, `RequirementCalculator`, `InventoryQuery`, `InventoryService.post`, `LotService.split/create/link/moveToOperation/toStock/closeIfEmpty`, `WoService.applyProgress/applyConsumption` |
| 테이블 | 쓰기: `wip_op_record`, `defect_record`, `material_consumption` / INV·LOT·WO 서비스 경유 |

### 흐름도 (1/2) 수량 검증부터 누적까지

```mermaid
flowchart TD
    A["실적 요청 - 양품·불량 공정 단위·완료 여부"] --> B["잠금 - 지시 · 공정 실적 · 공정 LOT"]
    B --> C{"RUNNING · 지시 진행 · LOT 가용?"}
    C -->|아니오| E1["PRD-E015 · PRD-E012 · LOT-E009"]
    C -->|예| D["공정 단위 → 기준 단위 환산"]
    D --> F{"누적 ≤ 시작 수량 × 허용률?"}
    F -->|아니오| E2["PRD-E006"]
    F -->|예| G{"불량 코드 유효?"}
    G -->|아니오| E3["PRD-E011"]
    G -->|예| H["백플러시 - 이 공정 BACKFLUSH 자재"]
    H --> H1{"현장 재고 충분?"}
    H1 -->|아니오, 음수 불허| E4["PRD-E013 전체 롤백"]
    H1 -->|예| I{"불량 처리 방식"}
    I -->|SPLIT_HOLD| I1["LotService.split - 자식 LOT 보류"]
    I -->|RECORD_ONLY| I2["defect_record 기록만"]
    I1 --> I3["defect_record - child_lot_id"]
    I2 --> J["wip_op_record 양품·불량 누적"]
    I3 --> J
    J --> K{"완료?"}
    K -->|아니오| L["진척 갱신 applyProgress · 응답"]
    K -->|예| M["완료 처리 - 2/2"]
```

### 흐름도 (2/2) 완료 처리와 생산입고

```mermaid
flowchart TD
    A["완료 처리 시작 - DONE · ended_at"] --> B{"양품 누적 = 0?"}
    B -->|예| B1["LOT 종료 SCRAPPED"]
    B -->|아니오| C{"새 LOT 정책?"}
    C -->|예| C1["새 LOT 생성 · TRANSFORM 계보 · 원 LOT 소진"]
    C -->|아니오| D
    C1 --> D{"입고점 공정?"}
    D -->|아니오| D1["moveToOperation - 다음 공정 대기, qty = 양품"]
    D -->|예| R1{"입고 위치 결정됨?"}
    R1 -->|아니오| E1["PRD-E014"]
    R1 -->|예| R2["LotService.toStock - 검사 대상이면 PENDING_QC"]
    R2 --> R3["InventoryService.post PRD +"]
    R3 --> R4["outbox ProductionReceived"]
    B1 --> P
    D1 --> P["WoService.applyProgress - 공정·지시 누적, 자동 완료"]
    R4 --> P
    P --> Q["outbox WipOperationReported - qcRequired"]
    Q --> S["응답 - 누적·다음 공정 또는 입고"]
```

### 처리 단계

| No | 처리 | 담당 서비스·테이블 | 실패 시 |
|---|---|---|---|
| 1 | 잠금: 지시 → 공정 실적 → 공정 LOT | `WoService.lockForProduction`, `wip_op_record FOR UPDATE`, `lot FOR UPDATE` | PLT-E014 |
| 2 | 상태 확인 | – | PRD-E015, PRD-E012, PRD-E018, LOT-E009 |
| 3 | 공정 단위 환산(원본 보관). 환산 계수 수정값(`unitFactor`)이 있으면 먼저 LOT 실측으로 저장(`UnitService.registerLotMeasure`), 없으면 LOT → 품목 순으로 기본값 사용(예: 1 KG = 40 EA) | `UnitService.toBase`, `lot_unit_measure` | UNIT-E001, PRD-E022 |
| 4 | 공정 누적·지시 누적 상한 확인 | `work_order.over_production_rate` | PRD-E006 |
| 5 | 불량 코드 확인 | `defect_code` 조회 | PRD-E011 |
| 6 | 백플러시: 대상 자재, 차감 수량 계산(정수 올림), FIFO/FEFO 순 LOT 선택, LOT마다 CON·소진·계보·투입 기록·`applyConsumption` | `RequirementCalculator`, `InventoryQuery.available`, `InventoryService.post`, `LotService`, `material_consumption`, `WoService` | PRD-E013 |
| 7 | 불량: SPLIT_HOLD 분할 또는 기록 | `LotService.split`, `defect_record` | LOT-E010 |
| 8 | 공정 실적 누적(`good_qty`, `defect_qty`, `op_good_qty`, `report_count`) | `wip_op_record` | – |
| 9 | (완료) DONE, 종료 시각, 열린 일시정지 구간 닫기 | `wip_op_record` | – |
| 10 | (완료) NEW_LOT: 새 LOT·TRANSFORM·원 LOT 소진, `output_lot_id` | `LotService.create/link/closeIfEmpty` | 롤백 |
| 11 | (완료) 입고점: 위치·상태 결정 → `toStock` → PRD(+) → `receipt_txn_id` (PRD-F05) | `LotService.toStock`, `InventoryService.post` | PRD-E014 |
| 12 | (완료) 다음 공정 이동, LOT qty = 양품 누적 | `LotService.moveToOperation` | 롤백 |
| 13 | 진척 갱신, 자동 완료 판단 | `WoService.applyProgress` | 롤백 |
| 14 | 이벤트 기록(순서: MaterialConsumed… → ProductionReceived → WipOperationReported) | `OutboxService.append` | 롤백 |

### 트랜잭션·잠금
- 실적 1건 = 트랜잭션 1개. 백플러시·불량 분할·입고·진척 중 하나라도 실패하면 모두 취소한다(반쪽 저장 없음).
- 백플러시 자재 LOT은 선택 후 id 오름차순으로 잠근다. 잔량 확인은 `InventoryService.post` 안의 조건부 UPDATE로 최종 확인한다.
- 지시 행을 첫 단계에 잠가 WO 보류·마감과 충돌하지 않게 한다.

### 생성·변경 데이터
| 테이블 | 내용 |
|---|---|
| `wip_op_record` | 누적, (완료) DONE·`ended_at`·`output_lot_id`·`receipt_txn_id`·`receipt_location_id` |
| `defect_record` | 불량 유형마다 1행 |
| `material_consumption` | 백플러시 LOT마다 1행(`report_seq`) |
| `inventory_txn`, `inventory_balance` (INV) | 백플러시 CON(−), 생산입고 PRD(+) |
| `lot`, `lot_status_history`, `lot_genealogy` (LOT) | 분할 자식 LOT, 새 LOT, 공정 이동·qty, STOCK 전환, 계보 SPLIT·TRANSFORM·CONSUME |
| `wo_operation`, `work_order`, `wo_material` (WO) | 진척, 자동 완료, 투입 누적 |

### 이벤트
| 이벤트 | 구독 |
|---|---|
| `WipOperationReported` | QC(`qcRequired`면 공정검사 의뢰), IF(ERP 실적), 2차 OEE |
| `ProductionReceived` | QC(최종·출하검사 의뢰), IF(ERP 생산입고) |
| `MaterialConsumed` | IF(ERP 소비) |
| `LotSplit`·`LotCreated` (LOT 발행) | IF(라벨) |

### 시퀀스

```mermaid
sequenceDiagram
    participant T as 단말 T-PRD-03
    participant P as PRD 서비스
    participant W as WoService
    participant I as InventoryService
    participant L as LotService
    participant O as Outbox
    T->>P: POST report (good 250 SHOT, defects, complete=true)
    P->>W: lockForProduction(woId)
    P->>P: 공정 실적·LOT 잠금, 환산 1000 EA, 상한 검증
    loop 백플러시 자재 LOT
        P->>I: post(CON -)
        P->>L: closeIfEmpty, link(CONSUME)
        P->>W: applyConsumption
    end
    P->>L: split(불량, ON_HOLD)
    P->>P: 누적, DONE
    alt 입고점
        P->>L: toStock(lot, qty, location, status)
        P->>I: post(PRD +)
        P->>O: ProductionReceived
    else 다음 공정
        P->>L: moveToOperation(lot, nextOp, qty)
    end
    P->>W: applyProgress(woOpId, good, defect)
    P->>O: WipOperationReported
    P-->>T: 200 누적·다음 공정 또는 입고
```

---

## 5. FLOW-PRD-04 실적 취소 (역분개)

### 목적
잘못 등록한 공정 실적을 지우지 않고 반대 기록으로 되돌린다. 처리했던 순서의 역순으로 되돌려 중간에 음수 잔량이 생기지 않게 한다.

### 트리거
T-PRD-04(반장) 또는 W-PRD-01 [취소]. 화면은 먼저 `GET /op-records/{id}/cancel-check`로 막는 이유를 보여 준다.

### 참여자
| 구분 | 대상 |
|---|---|
| 화면 | T-PRD-04, W-PRD-01 |
| 서비스 | `ReportCancelService.cancel`, `InventoryService.post`(역분개), `LotService.moveToOperation/revertSplit/reverseLinks/voidUnused`, `WoService.revertProgress/applyConsumption`, `AuditService.record` |
| 테이블 | 쓰기: `wip_op_record`, `material_consumption`, `defect_record` / INV·LOT·WO 서비스 경유 |

### 흐름도

```mermaid
flowchart TD
    A["취소 요청 - 공정 실적 · 사유"] --> B{"권한 PRD_REPORT_CANCEL?"}
    B -->|아니오| E0["PLT-E002"]
    B -->|예| C{"지시 마감 전?"}
    C -->|아니오| E1["PRD-E018"]
    C -->|예| D{"뒤 공정 실적 없음?"}
    D -->|아니오| E2["PRD-E017 - 뒤 공정부터 취소"]
    D -->|예| F{"입고 LOT · 새 LOT · 불량 LOT 그대로?"}
    F -->|아니오| E3["PRD-E017 - 산출물 사용됨"]
    F -->|예| G["잠금 - 지시 · 공정 LOT · 자재 LOT"]
    G --> H{"생산입고 했음?"}
    H -->|예| H1["PRD 역분개 - STOCK에서 공정으로 복귀"]
    H -->|아니오| I
    H1 --> I{"새 LOT 정책?"}
    I -->|예| I1["새 LOT 무효 · TRANSFORM 계보 reversed"]
    I -->|아니오| J
    I1 --> J["원 LOT 이 공정 대기로 복귀"]
    J --> K["불량 분할 되돌림 · defect_record reversed"]
    K --> L["투입 역분개 CON + · 계보 reversed · consumed 차감"]
    L --> M["wip_op_record CANCELLED"]
    M --> N["WoService.revertProgress"]
    N --> O["감사로그 · outbox ProductionReportReversed"]
```

### 처리 단계

| No | 처리 | 담당 서비스·테이블 | 실패 시 |
|---|---|---|---|
| 1 | 권한·사유 확인 | PLT 권한 | PLT-E002, PLT-E011 |
| 2 | 지시 상태(CLOSED 아님) | `WoService.lockForProduction` | PRD-E018 |
| 3 | 뒤 공정 실적 확인(원 LOT·산출 LOT, CANCELLED 제외) | `wip_op_record` 조회 | PRD-E017 |
| 4 | 산출물 그대로인지 확인: 입고 LOT 잔량·상태·이동 없음, 새 LOT 미사용, 불량 자식 LOT ON_HOLD·수량 그대로 | `lot`, `inventory_balance`, `inventory_txn`, `lot_genealogy` 조회 | PRD-E017 |
| 5 | 취소 가능 기간 | `prd.cancel_window_hours` | PRD-E017 |
| 6 | 생산입고 역분개(−, `reversal_of_txn_id`), STOCK → PROCESS | `InventoryService.post`, `LotService.moveToOperation({reversal})` | 롤백 |
| 7 | 새 LOT 무효, TRANSFORM 계보 reversed, 원 LOT 복귀 | `LotService.voidUnused/reverseLinks` | 롤백 |
| 8 | 원 LOT을 이 공정 대기로, qty = 시작 수량(분할분은 9에서 복귀) | `LotService.moveToOperation` | 롤백 |
| 9 | 불량 자식 LOT 되돌림, `defect_record.reversed` | `LotService.revertSplit`, `defect_record` | 롤백 |
| 10 | 투입 역분개(최신부터): CON(+), 자재 LOT 상태 복귀, 계보 reversed, `material_consumption.reversed`, `applyConsumption(−)` | `InventoryService.post`, `LotService.reverseLinks`, `WoService.applyConsumption` | 롤백 |
| 11 | 공정 실적 CANCELLED | `wip_op_record` | – |
| 12 | 진척 차감, 지시 COMPLETED → IN_PROGRESS 가능 | `WoService.revertProgress` | WO-E016 |
| 13 | 감사로그, 이벤트 | `AuditService.record`, `OutboxService.append(ProductionReportReversed)` | 롤백 |

### 트랜잭션·잠금
- 잠금 순서는 실적 처리와 같다(지시 → 공정 LOT → 자재 LOT id 오름차순). 되돌리는 순서만 역순이다.
- 역분개는 원 트랜잭션과 같은 위치·재고 상태로 만든다. 원 트랜잭션은 바꾸지 않는다.
- 4번 확인과 6~10번 처리 사이에 다른 요청이 산출 LOT을 쓰지 못하도록 산출 LOT을 4번 전에 잠근다.

### 생성·변경 데이터
| 테이블 | 내용 |
|---|---|
| `wip_op_record` | CANCELLED, `cancelled_at/by`, 사유 |
| `material_consumption` | `reversed = true`, `reversal_txn_id`, `reversed_at/by` |
| `defect_record` | `reversed = true` |
| `inventory_txn`, `inventory_balance` (INV) | PRD 역분개(−), CON 역분개(+) |
| `lot`, `lot_genealogy`, `lot_status_history` (LOT) | 공정·qty 복귀, 자식·새 LOT 종료, 계보 reversed, 자재 LOT 상태 복귀 |
| `wo_operation`, `work_order`, `wo_material`, `wo_status_history` (WO) | 진척·투입 차감, 상태 복귀 |
| `audit_log` (PLT) | before/after |

### 이벤트
| 이벤트 | 구독 |
|---|---|
| `ProductionReportReversed` | IF(ERP 취소 송신), QC(열린 검사 의뢰 취소) |

---

## 6. FLOW-PRD-05 작업 일시정지·재개

### 목적
설비 고장·자재 대기 등으로 작업이 멈춘 시각을 공정 실적에 남긴다. 1차는 시각만 기록하고, 2차에서 사유 코드 필수·비가동 분석(OEE)으로 확장한다.

### 트리거
T-PRD-03 [일시정지]·[재개] 버튼. 완료 실적 시 열린 구간 자동 종료.

### 참여자
| 구분 | 대상 |
|---|---|
| 화면 | T-PRD-03 |
| 서비스 | `WipOperationService.pause/resume` |
| 테이블 | 쓰기: `wip_op_record`(`paused_at`, `pause_minutes`, `pause_log`) |

### 흐름도

```mermaid
flowchart TD
    A["일시정지 또는 재개 요청"] --> B["공정 실적 잠금"]
    B --> C{"RUNNING?"}
    C -->|아니오| E1["PRD-E015"]
    C -->|예| D{"요청 종류"}
    D -->|일시정지| F{"열린 구간 없음?"}
    F -->|아니오| E2["PRD-E021 이미 정지"]
    F -->|예| G["pause_log 구간 추가 · paused_at 기록"]
    D -->|재개| H{"열린 구간 있음?"}
    H -->|아니오| E3["PRD-E021 정지 아님"]
    H -->|예| I["구간 종료 · pause_minutes 누적 · paused_at 비움"]
    G --> J["응답 - 정지 시각·누적 분"]
    I --> J
```

### 처리 단계

| No | 처리 | 담당 서비스·테이블 | 실패 시 |
|---|---|---|---|
| 1 | 공정 실적 잠금, RUNNING 확인 | `wip_op_record FOR UPDATE` | PRD-E015 |
| 2 | 일시정지: 열린 구간 확인 후 `{from, reasonCode, by}` 추가 | `wip_op_record.pause_log` | PRD-E021 |
| 3 | 재개: 마지막 구간 `to` 기록, 분 누적 | `wip_op_record.pause_minutes` | PRD-E021 |
| 4 | (완료 실적 시) 열린 구간을 `ended_at`으로 닫음 | FLOW-PRD-03 9단계 | – |

### 트랜잭션·잠금
- 공정 실적 행만 잠근다(지시·LOT 잠금 불필요 — 재고·진척 변경 없음).
- 1차는 이벤트를 발행하지 않는다. 2차 `WipOperationPaused`·`WipOperationResumed` 추가 지점.

### 생성·변경 데이터
| 테이블 | 내용 |
|---|---|
| `wip_op_record` | `paused_at`, `pause_minutes`, `pause_log` |

### 이벤트
1차 없음(확장 지점).

---

## 변경 이력

| 버전 | 날짜 | 내용 |
|---|---|---|
| v1.0 | 2026-12-03 | 통합본 최초 작성 |
| v1.1 | 2026-12-07 | 라우팅 공정 수행 범위를 AREA 필수·라인·설비 선택으로 변경(D-MD-07) 반영(검증·스냅샷·작업 시작 흐름) |
| v1.2 | 2026-12-07 | 용어 변경: 단위 약어 uom을 unit으로 통일(테이블 unit·item_unit·unit_dimension·lot_unit_measure, 컬럼 *_unit_id·unit_code, UnitService, 파트 코드 UNIT, URL /api/v1/unit) |
| v1.3 | 2026-12-07 | 실적 보고 단계 3에 환산 계수 수정·기본값 설명 추가. |
