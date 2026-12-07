# SPEC-PRD 생산실적 운영명세서

| 항목 | 내용 |
|---|---|
| 문서 ID | SPEC-PRD |
| 버전 | v1.4 |
| 작성일 | 2026-12-03 |
| 상위 문서 | [03 전체 운영명세서](../03_전체명세/03_전체_운영명세서.md) |
| 관련 FLOW | [FLOW-PRD 생산실적 처리흐름](../04_처리흐름/FLOW-PRD_생산실적.md) |
| 관련 파트 | [SPEC-WO](./SPEC-WO_작업지시.md) · [SPEC-LOT](./SPEC-LOT_LOT추적.md) · [SPEC-INV](./SPEC-INV_재고출하.md) · [SPEC-UNIT](./SPEC-UNIT_단위.md) · [SPEC-MD](./SPEC-MD_기준정보.md) · [SPEC-QC](./SPEC-QC_품질검사.md) |
| 이전 문서 | `docs/_archive/specs_v0.1/SPEC-LOT-001` §5.4–5.5, §7 LOT-F08~F13, §11.3, §18 (이 문서로 옮김) |
| 대상 독자 | 생산 현장 리더, 기획, DB 설계, 백엔드·단말 개발 |

> 이 문서는 전체 운영명세서(SPEC-ALL)를 따른다. 충돌하면 SPEC-ALL이 우선한다.
> 수량은 모두 **품목 기준 단위**로 저장하고 입력 원본을 함께 남긴다(SPEC-UNIT).
> 이 파트는 **코어의 심장**이다. 실적 처리는 가장 먼저 만들고 가장 엄격하게 테스트한다.

---

## 1. 목적과 범위

### 1.1 목적
- 현장에서 **공정 LOT을 만들고, 작업을 시작하고, 자재를 투입하고, 양품·불량을 보고하고, 생산입고**하는 처리를 정의한다.
- 모든 실적 처리는 **하나의 트랜잭션**으로 재고(INV), LOT 상태·계보(LOT), 작업지시 진척(WO)을 함께 맞춘다.
- 잘못된 실적은 지우지 않고 **반대 기록(역분개)**으로 취소한다.

### 1.2 포함 기능

| 기능 ID | 기능 | 단계 | 비고 |
|---|---|---|---|
| PRD-F01 | 공정 LOT 생성 | C | 생성 시점 설정(확정·작업 시작·첫 실적), 수동 생성 |
| PRD-F02 | 작업 시작 | C | 런카드 스캔, 설비·작업자·시각 기록 |
| PRD-F03 | 자재 투입 (스캔) | C | 검증 체인, 경고 확인 |
| PRD-F04 | 공정 실적 보고 | C | 공정 단위 입력, 백플러시, 불량, 부분 실적, 다음 공정 이동 |
| PRD-F05 | 생산입고 | C | 입고점 공정 완료 시 자동 |
| PRD-F06 | 실적 취소 | C | 역순 역분개 |
| PRD-F07 | 작업 일시정지·재개 | C(시각 기록) / S(사유·비가동 분석) | 기준 문서 §11 "1차에서 작업 중단 시각 기록" |
| (확장) | 설비 카운터 자동 수집 | A | `WipOperationReported`와 같은 API를 설비 어댑터가 호출 |
| (확장) | 작업자별 수량 분배 | S | `worker_ids` → 분배 테이블 추가 |
| (확장) | 작업일보 | S | `wip_op_record` 집계 |
| (확장) | 부분 실적 단위 취소 | S | 1차는 공정 실적 단위 취소 |

### 1.3 제외 항목

| 제외 | 담당 |
|---|---|
| 작업지시 생성·확정·보류·마감 | WO |
| LOT 채번·상태 기계·분할·계보 저장 | LOT (PRD는 서비스 호출) |
| 재고 잔량 변경 | INV `InventoryService.post` |
| 공정검사·최종검사 의뢰와 판정 | QC (`WipOperationReported`, `ProductionReceived` 구독) |
| 불량 LOT의 처리(폐기·재작업·특채) | QC-F04 |
| 라벨·런카드 출력 | IF-F05 (`LotCreated` 구독) |

---

## 2. 용어

| 용어 | 정의 |
|---|---|
| 공정 LOT (WIP LOT) | 라우팅 공정을 진행 중인 생산 LOT. 별도 테이블이 아니라 `lot.stage = PROCESS`인 LOT |
| 현재 공정 | 공정 LOT이 지금 있는 작업지시 공정(`lot.current_wo_op_id`) |
| 공정 실적 (op record) | 한 LOT이 한 공정에서 시작부터 완료까지 한 작업의 기록(`wip_op_record`). 부분 실적은 같은 행에 누적 |
| 투입 가능 수량 | 공정 LOT의 `lot.qty`. 첫 공정 전에는 계획 수량, 이후에는 직전 공정 양품 수량 |
| 부분 실적 | 공정을 끝내지 않고 양품·불량을 나눠 보고하는 것(`complete = false`) |
| 백플러시 | 스캔 없이 실적 수량 × 소요량만큼 현장 재고에서 자동 차감하는 투입 |
| 불량 처리 방식 | `SPLIT_HOLD`(불량 수량을 자식 LOT으로 떼어 보류) / `RECORD_ONLY`(기록만, 수량 감소) |
| 입고점 | 완료되면 생산입고하는 공정(`wo_operation.is_receipt_point`) |
| 생산입고 | 공정 LOT을 재고 LOT으로 바꾸고 재고 트랜잭션 PRD를 만드는 처리 |
| 새 LOT 정책 | 공정 완료 시 LOT 번호를 새로 만드는 공정(`lot_policy = NEW_LOT`, 예: 열처리 배치, 배합) |
| 역분개 | 원 트랜잭션을 지우지 않고 반대 부호 트랜잭션으로 취소(`reversal_of_txn_id`) |
| 경고 확인 | WARN 규칙에 걸리면 처리하지 않고 409로 경고를 돌려주고, 작업자가 확인 후 `confirmWarnings = true`로 다시 보내는 방식 |

---

## 3. 설계 원칙

| ID | 원칙 | 이유 |
|---|---|---|
| P-PRD-01 | 공정 통과는 LOT을 유지한 채 **공정 실적만 추가**한다. 새 LOT은 정체성이 바뀔 때만(생산 시작, NEW_LOT 공정, 불량 분할) | 현장은 라벨 하나만 스캔 |
| P-PRD-02 | 공정 LOT은 **재고 트랜잭션을 만들지 않는다**. 재고 트랜잭션은 투입(CON)과 생산입고(PRD)에서만 생긴다 | 공정 이동마다 재고가 쌓이지 않게 함 |
| P-PRD-03 | 실적 1건 = 트랜잭션 1개. 환산 → 검증 → 백플러시 → 불량 → 누적 → 완료 처리 → 진척 → outbox 순서를 지킨다 | 재고·계보·진척 불일치 방지 |
| P-PRD-04 | 재고는 `InventoryService.post`, LOT 상태·수량·공정 이동은 `LotService`, 진척은 `WoService`로만 바꾼다 | SPEC-ALL §2.2 |
| P-PRD-05 | 잠금 순서 고정: 작업지시 → 공정 LOT → 자재 LOT(id 오름차순) → 재고 잔량 → 채번 | 교착 방지 |
| P-PRD-06 | 투입 검증은 **교체 가능한 체인**(`ConsumptionValidator`)으로 구현한다 | 고객사 규칙 추가 |
| P-PRD-07 | 취소는 **처리 순서의 역순**으로 반대 기록을 만든다 | 중간에 음수 잔량이 생기지 않게 함 |
| P-PRD-08 | 현장 단말 요청은 모두 `client_request_id`로 멱등 처리한다 | 무선 재전송, 이중 스캔 |
| P-PRD-09 | 실적에 설비·작업자·시작·종료·중단 시각을 1차부터 남긴다 | 2차 OEE·비가동 분석 |

---

## 4. 데이터 모델

### 4.1 관계도

```mermaid
erDiagram
    WORK_ORDER ||--o{ WIP_OP_RECORD : "지시별 실적"
    WO_OPERATION ||--o{ WIP_OP_RECORD : "공정별 실적"
    LOT ||--o{ WIP_OP_RECORD : "공정 LOT 이력"
    WIP_OP_RECORD ||--o{ MATERIAL_CONSUMPTION : "자재 투입"
    WIP_OP_RECORD ||--o{ DEFECT_RECORD : "불량"
    WO_MATERIAL ||--o{ MATERIAL_CONSUMPTION : "투입 대상 자재"
    LOT ||--o{ MATERIAL_CONSUMPTION : "투입된 자재 LOT"
    INVENTORY_TXN ||--o{ MATERIAL_CONSUMPTION : "CON 트랜잭션"
    LOT_GENEALOGY ||--o{ MATERIAL_CONSUMPTION : "CONSUME 계보"
    DEFECT_CODE ||--o{ DEFECT_RECORD : "불량 유형"
    LOT ||--o{ DEFECT_RECORD : "분할된 불량 LOT"
    EQUIPMENT ||--o{ WIP_OP_RECORD : "작업 설비"
```

### 4.2 테이블 설명

| 테이블 | 이름 | 설명 | 주요 컬럼 |
|---|---|---|---|
| `wip_op_record` | 공정 실적 | 한 공정 LOT의 한 공정 작업. 시작 시 RUNNING으로 생성, 부분 실적 누적, 완료 시 DONE, 취소 시 CANCELLED | `lot_id`, `wo_id`, `wo_op_id`, `op_seq`, `status`, `in_qty`, `good_qty`, `defect_qty`, `op_unit_id`, `op_good_qty`, `equipment_id`, `worker_ids`, `started_at`, `ended_at`, `pause_log` |
| `material_consumption` | 자재 투입 | 자재 LOT 투입 1건(스캔·백플러시). 재고 트랜잭션·계보와 1:1 | `op_record_id`, `wo_material_id`, `target_lot_id`, `material_lot_id`, `qty`, `method`, `inventory_txn_id`, `genealogy_id`, `reversed` |
| `defect_record` | 불량 기록 | 실적 보고 1회의 불량 유형별 수량. SPLIT_HOLD면 분할된 자식 LOT 연결 | `op_record_id`, `defect_code_id`, `qty`, `handling`, `child_lot_id`, `report_seq`, `reversed` |

### 4.3 작업자 기록 방식 결정 (`worker_ids` JSON 배열)

| 안 | 장점 | 단점 |
|---|---|---|
| **A. `wip_op_record.worker_ids` JSON 배열 (채택)** | 기준 문서 §5 테이블 소유 목록을 바꾸지 않음. 1차 요구(D-PRD-06 기본안: 전원 기록, 수량 분배는 2차)를 충족. "작업자별 실적" 조회는 `JSON_CONTAINS`(전체 검사, 인덱스 없음 — 건수가 커지면 연결 테이블로 전환, 2차) | JSON 배열 원소에 FK 불가 → 애플리케이션에서 `worker` 활성·사이트 검증 |
| B. `wip_op_worker` 별도 테이블 | FK 무결성, 작업자별 투입 시간·수량 분배에 유리 | §5에 없는 테이블 추가, 1차에는 과함 |

- 1차는 **A안**. 2차에서 작업자별 수량·시간 분배가 필요해지면 `wip_op_worker(op_record_id, worker_id, qty, minutes)`를 PRD 소유로 추가하고 `worker_ids`는 조회 호환용으로 유지한다(OI-PRD-02).
- `worker_ids`는 MD `worker.id`(사원증)이며 로그인 사용자(`app_user`)와 다르다. 단말 로그인 사용자는 `created_by`에 남는다.

### 4.4 다른 파트 데이터 사용

| 데이터 | 소유 | PRD 사용 |
|---|---|---|
| `lot` (stage, status, op_state, qty, current_wo_op_id) | LOT | 조회 + `LotService` 호출로 변경 |
| `lot_genealogy` | LOT | `LotService.link` / `reverseLinks` 호출 |
| `inventory_txn`, `inventory_balance` | INV | `InventoryService.post`, `InventoryQuery.available` |
| `work_order`, `wo_operation`, `wo_material` | WO | `WoQuery` 조회, `WoService` 진척 호출 |
| `item_site` (consumption_method, issue_rule, issue_rule_enforce, defect_handling, over_production_rate, qc_on_production, lot_gen_rule, lot_size, 기본 입고 로케이션) | MD | 조회 |
| `defect_code`, `equipment`, `worker`, `shift`, `location` | MD | 조회·검증 |

> 투입 방식(`consumption_method`)은 확정 시 `wo_material`에 스냅샷된 값을 쓴다. 선입선출(`issue_rule`, `issue_rule_enforce`)·불량 처리 방식(`defect_handling`)·검사 여부(`qc_on_production`)는 처리 시점의 `item_site` 값을 읽는다.

---

## 5. 상태 모델

### 5.1 공정 실적 상태 (`wip_op_record.status`)

```mermaid
stateDiagram-v2
    [*] --> RUNNING: 작업 시작 PRD-F02
    RUNNING --> RUNNING: 부분 실적 · 일시정지 · 재개
    RUNNING --> DONE: 완료 실적 PRD-F04
    RUNNING --> CANCELLED: 시작 취소 PRD-F06
    DONE --> CANCELLED: 실적 취소 PRD-F06
    DONE --> [*]
    CANCELLED --> [*]
```

| 전이 | 조건 | 실패 코드 |
|---|---|---|
| (시작) → RUNNING | LOT 공정 단계·가용·대기, 현재 공정 일치, 지시 RELEASED·IN_PROGRESS | PRD-E002, E008, E012, E016, LOT-E009 |
| RUNNING → RUNNING | 부분 실적(`complete = false`), 일시정지·재개 | PRD-E006, E012 |
| RUNNING → DONE | 완료 실적(`complete = true`) | PRD-E006, E012 |
| RUNNING·DONE → CANCELLED | 뒤 공정 실적 없음, 산출물 미사용, 지시 미마감, 권한 | PRD-E017, E018 |

### 5.2 공정 LOT의 공정 상태 (`lot.op_state`, LOT 소유 — PRD가 서비스로 변경)

```mermaid
stateDiagram-v2
    state PROCESS {
        [*] --> QUEUED: 공정 LOT 생성
        QUEUED --> RUNNING: 작업 시작
        RUNNING --> RUNNING: 부분 실적
        RUNNING --> QUEUED: 완료 → 다음 공정 대기
        RUNNING --> QUEUED: 시작 취소
    }
    PROCESS --> STOCK: 입고점 완료 · 생산입고
    STOCK --> PROCESS: 생산입고 취소 (역분개)
```

- `PROCESS` 단계 LOT의 `status`는 `AVAILABLE` 또는 `ON_HOLD`만 가진다. `ON_HOLD`면 작업 시작·투입·실적을 막는다(LOT-E009).
- 한 LOT은 동시에 한 공정에서만 RUNNING이다(`uq_wip_op_running`).

---

## 6. 기능 명세

모든 쓰기 기능은 공통 파이프라인(인증 → 테넌트 설정 → 멱등성 → 단위 환산 → 검증 → 잠금 → 처리 → outbox → 커밋)을 따른다. 처리 단계는 한 트랜잭션이다.

공통 지시 상태 검사(아래 표에서 "지시 상태 검사"라고 쓴 곳):

| 지시 상태 | 생성·시작·투입·실적 | 취소 |
|---|---|---|
| PLANNED, CANCELLED | PRD-E012 | PRD-E012 |
| RELEASED | 생성·시작 허용, 투입·실적은 RUNNING 기록이 있어야 하므로 사실상 IN_PROGRESS | – |
| IN_PROGRESS | 허용 | 허용 |
| ON_HOLD | PRD-E012 | 허용 |
| COMPLETED | PRD-E012 (완료 취소 후 가능) | 허용 |
| CLOSED | PRD-E018 | PRD-E018 |

### PRD-F01 공정 LOT 생성

| 구분 | 내용 |
|---|---|
| 단계 | C |
| 호출 | ① `WorkOrderReleased` 구독(`prd.wip_lot_create_on = RELEASE`) ② PRD-F02 안(START, 기본) ③ PRD-F04 간이 모드 안(FIRST_REPORT) ④ 수동: T-PRD-05, `POST /api/v1/prd/wip-lots` |
| 서비스 | `WipLotService.create(woId, qtyList)` |
| 권한 | 수동 `PRD_LOT_CREATE` (이벤트·내부 호출은 원 요청 사용자 또는 시스템 사용자) |
| 입력 | `wo_id`, `qty_list[]`(선택, 비우면 생성 단위 규칙으로 계산), `client_request_id` |

**생성 수량 규칙** (생산 품목 `item_site.lot_gen_rule`, `lot_size`)

| 규칙 | 생성 LOT |
|---|---|
| `PER_WO` | 1개, 수량 = 남은 생성 가능 수량 |
| `PER_QTY` | `lot_size` 단위로 나눔. 마지막 LOT은 나머지 |
| `PER_SHIFT` / `PER_DAY` | START 시점에만 의미. 설비 × 근무조(또는 일자)마다 1개, 수량 = 남은 생성 가능 수량 |
| `MANUAL` 또는 수동 입력 | `qty_list` 그대로 |
| 그 밖(입고 규칙 등) | `PER_WO`로 처리 |

- 남은 생성 가능 수량 = `plan_qty × (1 + over_production_rate)` − 이 지시로 만든 공정 LOT의 `initial_qty` 합(취소·정리된 LOT 제외).

**검증**

| No | 검증 | 실패 |
|---|---|---|
| 1 | 지시 상태 검사(RELEASED·IN_PROGRESS만) | PRD-E012, PRD-E018 |
| 2 | 각 수량 > 0, 합계 ≤ 남은 생성 가능 수량 | PRD-E006 |
| 3 | 첫 공정(`op_seq` 최소) 존재 | PRD-E008 |

**처리**
1. `WoService.lockForProduction(woId)` — 지시 행 잠금.
2. LOT마다 `LotService.create({lot_class: 생산 품목 유형(SF/FG), origin: PRODUCTION, stage: PROCESS, status: AVAILABLE, op_state: QUEUED, item_id, qty, wo_id, current_wo_op_id: 첫 공정, mfg_date: 사이트 현지 오늘})` — 채번(LOT_SF·LOT_FG)과 `LotCreated` 발행은 LOT이 한다.
3. **재고 트랜잭션 없음**(P-PRD-02).

| 출력 | 생성 LOT 목록(`lotId`, `lotNo`, `qty`) |
|---|---|
| 이벤트 | `LotCreated`(LOT 발행, IF가 런카드 라벨 출력) |

> 지시가 확정 해제·취소되면(`WorkOrderStatusChanged` to PLANNED·CANCELLED) PRD는 그 지시의 공정 LOT 중 **공정 실적이 하나도 없는 QUEUED LOT**을 `LotService.voidUnused(lotId, reason)`로 정리한다(OI-PRD-04).

### PRD-F02 작업 시작

| 구분 | 내용 |
|---|---|
| 단계 | C |
| 호출 | T-PRD-01 작업 시작, `POST /api/v1/prd/op-records` |
| 권한 | `PRD_START` |
| 입력 | `lot_no`(런카드 스캔) 또는 `wo_id` + `wo_op_id`(새 LOT 생성, START 모드), `wo_op_id`(선택, 스캔한 공정), `equipment_id`, `worker_ids[]`, `started_at`(선택, 기본 서버 시각), `confirmWarnings`, `client_request_id` |

**검증 (순서대로)**

| No | 검증 | 실패 |
|---|---|---|
| 1 | LOT 존재(번호 스캔) | LOT-E001 |
| 2 | LOT 단계 PROCESS, 지시 소속 | PRD-E002 |
| 3 | 지시 상태 검사 | PRD-E012, PRD-E018 |
| 4 | LOT 상태 AVAILABLE (ON_HOLD는 E009, 그 밖은 E002) | LOT-E009, LOT-E002 |
| 5 | LOT `op_state = QUEUED` (이미 RUNNING) | PRD-E016 |
| 6 | 스캔한 공정 = 현재 공정. 앞 공정이면 오류. 뒤 공정이면 `prd.enforce_op_sequence = true`면 오류, false면 "공정 건너뜀" 경고(409) | PRD-E008, PRD-E007(경고) |
| 7 | 설비: 지정 시 활성·같은 사이트이고 **공정 수행 범위 안**(`WoQuery.scopeMatch(woOpId, equipmentId)`: 배정 설비 → 허용 설비 스냅샷 → 라인 → AREA 순, SPEC-WO WO-F09). `prd.require_equipment = true`(기본)면 필수 | PRD-E009 |
| 8 | 작업자: `prd.require_worker = true`면 1명 이상, 모두 활성·같은 사이트 | PRD-E020 |

**처리**
1. `WoService.lockForProduction(woId)` → `LotService` 대상 LOT 행 잠금(`SELECT … FOR UPDATE` — LOT 조회 서비스).
2. (START 모드, LOT 미지정) PRD-F01 호출로 LOT 생성.
3. (공정 건너뜀 확인 시) `LotService.moveToOperation(lotId, scannedWoOpId, lot.qty)` — 건너뛴 공정은 실적 없이 남고 `ext.skipped_op_seq`에 기록.
4. **수행 위치 확정**: 설비가 있으면 `equipment.work_center_id`가 라인, 그 라인의 부모가 AREA다(`MdQuery.equipmentByCode`). 설비가 없으면(`prd.require_equipment = false`) `wo_operation.area_id`·`work_center_id`를 그대로 쓴다. 이렇게 공정·AREA·라인·설비가 시작 시점에 확정된다.
5. `wip_op_record` INSERT: status RUNNING, `in_qty = lot.qty`, `op_seq`, `area_id`, `work_center_id`(라인), `equipment_id`, `worker_ids`, `shift_id`(시각으로 MD 근무조 결정), `work_date`(근무조 시작일 기준 업무 일자), `op_unit_id`(= `wo_operation.op_unit_id`).
6. `LotService.setOpState(lotId, 'RUNNING')`.
7. `WoService.markInProgress(woId, woOpId, in_qty)` — 지시 RELEASED → IN_PROGRESS, 공정 WAITING → IN_PROGRESS.
8. `OutboxService.append(WipOperationStarted)`.

| 출력 | `opRecordId`, LOT, 공정(`opSeq`, 공정명), `inQty`(표시 단위 = 공정 단위), 투입 대상 자재 목록(이 공정 `op_seq`의 SCAN 자재와 남은 소요량) |
|---|---|
| 이벤트 | `WipOperationStarted` |

### PRD-F03 자재 투입 (스캔)

| 구분 | 내용 |
|---|---|
| 단계 | C |
| 호출 | T-PRD-02 자재 투입, `POST /api/v1/prd/op-records/{id}/consumptions` |
| 권한 | `PRD_CONSUME` |
| 입력 | `op_record_id`(또는 런카드 스캔으로 찾은 RUNNING 기록), `material_lot_no`(스캔), `qty {value, unit}`(선택), `wo_material_id`(선택, 같은 품목이 여러 줄일 때), `from_location_id`(선택, 비우면 LOT 잔량 위치 자동), `confirmWarnings`, `client_request_id` |

**검증 체인 (`ConsumptionValidator`, 순서대로)**

| No | 검증기 | 규칙 | 실패 | 수준 |
|---|---|---|---|---|
| 1 | `OpRecordRunningValidator` | 공정 실적 RUNNING | PRD-E015 | 강제 |
| 2 | `WorkOrderStatusValidator` | 지시 상태 검사 | PRD-E012, PRD-E018 | 강제 |
| 3 | `TargetLotValidator` | 공정 LOT AVAILABLE | LOT-E009 | 강제 |
| 4 | `MaterialLotStatusValidator` | 자재 LOT 존재·AVAILABLE·STOCK (ON_HOLD는 E009, PENDING_QC·종료 상태는 E002) | LOT-E001, LOT-E009, LOT-E002 | 강제 |
| 5 | `BomItemValidator` | 자재 품목이 `wo_material`(BOM 스냅샷)에 있음 | PRD-E003 | 강제(대체 자재는 2차 확장) |
| 6 | `OperationAssignValidator` | `wo_material.op_seq` = 현재 공정 `op_seq` | PRD-E005 | 강제 |
| 7 | `ExpiryValidator` | `expiry_date ≥ 업무 일자`. LOT 설정 `lot.expired_lot_policy` BLOCK=오류, WARN=경고 | LOT-E005 | 설정(기본 강제) |
| 8 | `LocationValidator` | `prd.require_issue_before_consume = true`면 자재 잔량이 **라인 현장 로케이션**에 있어야 함 | PRD-E019 | 설정 |
| 9 | `IssueRuleValidator` | 같은 범위(`prd.fifo_scope`: LINE/SITE)에 더 먼저 써야 할 가용 LOT이 있음(`item_site.issue_rule` FIFO/FEFO). `issue_rule_enforce` OFF=무시, WARN=경고, BLOCK=오류 | PRD-E004 | 설정(기본 WARN) |
| 10 | `QtyValidator` | 수량 > 0, 정수 단위 확인, 투입 위치 잔량 ≥ 수량 | PRD-E006, UNIT-E003 | 강제 |
| 11 | `OverConsumptionValidator` | `consumed_qty + 수량 > required_qty × (1 + prd.over_consumption_rate)` → `prd.over_consumption_policy` OFF/WARN/BLOCK | PRD-E006 | 설정(기본 WARN) |
| 12 | (고객사 확장) | 체인 끝에 추가 | 고객사 코드 | – |

- 경고(WARN)가 하나라도 있고 `confirmWarnings = false`면 **아무것도 저장하지 않고** 409 `{warnings[]}`를 반환한다. 확인 재요청 시 확인한 경고 코드 목록을 `material_consumption.confirmed_warnings`에 남긴다.
- 수량 기본값: `min(남은 소요량, 투입 위치 LOT 잔량)`. 남은 소요량 = `wo_material.required_qty − consumed_qty`(0 이하면 LOT 잔량 기준이 아니라 오류 대신 경고 11번 적용).
- 수량 입력 단위: BOM 라인 단위 또는 자재 기준 단위 → `UnitService.toBase(qty, {itemId, lotId})`. 이중 단위 품목은 `UnitService.checkCatchWeight`(UNIT-E006 경고·차단은 UNIT 설정).

**처리**
1. 잠금: `WoService.lockForProduction` → 공정 LOT → 자재 LOT(id 오름차순). 재고 잔량 잠금은 `InventoryService.post` 안에서.
2. `InventoryService.post([{txn_type: CON, item_id, lot_id: 자재 LOT, location_id, stock_status: AVAILABLE, qty_delta: −qty, input_unit_id, input_qty, ref_doc_type: 'WIP_OP_RECORD', ref_doc_id: op_record_id, ref_line_id: consumption_id, client_request_id}])` → `inventory_txn_id`.
3. `LotService.closeIfEmpty(materialLotId, 'CONSUMED')` — 잔량 0이면 소진(INV.post가 이미 처리했으면 무시).
4. `LotService.link(materialLotId, targetLotId, 'CONSUME', qty, ref{WIP_OP_RECORD, op_record_id})` → `genealogy_id`.
5. `material_consumption` INSERT(method SCAN, `report_seq = NULL`).
6. `WoService.applyConsumption(woMaterialId, qty)`.
7. `OutboxService.append(MaterialConsumed)`.

| 출력 | `consumptionId`, 자재 LOT 번호, 투입 수량(기준·입력 단위), 자재 LOT 남은 잔량, 자재별 남은 소요량, 확인한 경고 |
|---|---|
| 이벤트 | `MaterialConsumed` (IF: ERP 소비 송신) |

### PRD-F04 공정 실적 보고

| 구분 | 내용 |
|---|---|
| 단계 | C |
| 호출 | T-PRD-03 실적 입력, `POST /api/v1/prd/op-records/{id}/report`. 간이 모드(작업 시작 없이 첫 실적): `POST /api/v1/prd/op-records` with `mode = START_AND_REPORT` |
| 권한 | `PRD_REPORT` |
| 입력 | `op_record_id`, `good_qty {value, unit}`(공정 단위 권장), `defects[{defect_code_id, qty {value, unit}}]`, `complete`(true/false), `ended_at`(선택), `equipment_id`·`worker_ids`(변경 시. 설비를 바꾸면 PRD-F02 검증 7을 다시 하고 `area_id`·`work_center_id`를 다시 정한다), `unitFactor {unit, factorToBase}`(선택: 공정 단위가 기준 단위와 다른 차원일 때 환산 계수 수정, 예: 1 KG = 38 EA), `good_qty2`(이중 단위 실측, 입고점), `confirmWarnings`, `client_request_id` |

**검증 (순서대로)**

| No | 검증 | 실패 |
|---|---|---|
| 1 | 공정 실적 존재, RUNNING (DONE·CANCELLED는 E015) | PRD-E001, PRD-E015 |
| 2 | 지시 상태 검사 | PRD-E012, PRD-E018 |
| 3 | 공정 LOT AVAILABLE | LOT-E009 |
| 4 | 공정 단위 → 기준 단위 환산(LOT → 품목 → 공통 → 파생 순, SPEC-UNIT). `unitFactor`가 있으면 `prd.allow_unit_factor_edit = true`이고 `factorToBase > 0`이어야 하며, 먼저 LOT 실측으로 저장(UNIT-F03)한 뒤 환산한다 | UNIT-E001, UNIT-E003, PRD-E022 |
| 5 | 양품 ≥ 0, 불량 각 > 0, 합계 > 0. `complete = true`면 합계 0 허용(잔량 없음 완료) | PLT-E010 |
| 6 | 불량 코드 활성, 이 공정(또는 공통) 적용 | PRD-E011 |
| 7 | 공정 누적: (`good_qty + defect_qty` + 이번 합계) ≤ `in_qty × (1 + over_production_rate)` | PRD-E006 |
| 8 | 지시 누적(입고점 공정만): 지시 `good_qty` + 이번 양품 ≤ `plan_qty × (1 + over_production_rate)` | PRD-E006 |
| 9 | 불량 처리 SPLIT_HOLD인데 공정 `allow_split = false` | LOT-E010 (LotService가 반환) |
| 10 | 입고점이고 완료면 입고 위치 결정 가능(`wo_operation.receipt_location_id` → `item_site` 기본 입고 로케이션) | PRD-E014 |

`over_production_rate`는 지시에 고정된 값(`work_order.over_production_rate`)을 쓴다.

**처리 (한 트랜잭션, 순서 고정)**

```
function report(cmd):                                   # PRD-F04
    wo     = WoService.lockForProduction(opRec.woId)     # ① 잠금: 작업지시
    opRec  = lock wip_op_record(cmd.opRecordId)          #    RUNNING 확인 (PRD-E015)
    lot    = lock lot(opRec.lotId)                       # ② 잠금: 공정 LOT
    assert wo.status == IN_PROGRESS                      # PRD-E012 / E018
    assert lot.status == AVAILABLE                       # LOT-E009
    if cmd.unitFactor:                                   #    계수 수정(선택): 그 LOT의 실측으로 저장, 이후 환산에 쓰임
        UnitService.registerLotMeasure(lot.id, cmd.unitFactor, MANUAL, ref=PROD_REPORT)
    good    = UnitService.toBase(cmd.good, {item: lot.itemId, lot: lot.id})
    defects = cmd.defects.map(d -> UnitService.toBase(d.qty, ...))
    total   = good + sum(defects)
    assert opRec.good + opRec.defect + total <= opRec.inQty * (1 + wo.overRate)   # PRD-E006
    reportSeq = opRec.reportCount + 1

    backflush(opRec, total, reportSeq)                   # ③ 백플러시 (해당 자재만, 부족 시 PRD-E013)

    for d in defects:                                    # ④ 불량
        if itemSite.defectHandling == SPLIT_HOLD:
            child = LotService.split(lot.id, [{qty: d.qty, status: ON_HOLD}], reason=d.code)
            insert defect_record(handling=SPLIT_HOLD, child_lot_id=child.id, report_seq)
        else:
            insert defect_record(handling=RECORD_ONLY, report_seq)

    opRec.good += good; opRec.defect += sum(defects)    # ⑤ 누적
    opRec.opGoodQty += cmd.good.value (op_unit 원본); opRec.reportCount = reportSeq

    if cmd.complete:                                     # ⑥ 완료 처리
        opRec.status = DONE; opRec.endedAt = cmd.endedAt ?: now()
        op = WoQuery.operation(opRec.woOpId)
        if opRec.good == 0:
            LotService.closeIfEmpty(lot.id, SCRAPPED)    #   전량 불량(기록만) → LOT 종료
        else:
            out = lot
            if op.lotPolicy == NEW_LOT:                  #   a. 새 LOT
                out = LotService.create(같은 품목, PROCESS, qty=opRec.good, wo, current_wo_op_id=op.id)
                LotService.link(lot.id, out.id, TRANSFORM, opRec.good, ref)
                LotService.closeIfEmpty(lot.id, CONSUMED)  # 원 LOT 수량 0으로 소진
                opRec.outputLotId = out.id
            if op.isReceiptPoint:                        #   b. 생산입고 (PRD-F05)
                receiveProduction(out, opRec.good, cmd.goodQty2, opRec)
            else:                                        #   c. 다음 공정
                LotService.moveToOperation(out.id, nextOp(op).id, qty=opRec.good)   # op_state=QUEUED
    WoService.applyProgress(opRec.woOpId, good, sum(defects))   # ⑦ 진척 (자동 완료 판단은 WO)
    outbox(WipOperationReported{..., qcRequired: op.qcRequired && cmd.complete})   # ⑧
```

**백플러시 상세** (`backflush`)
1. 대상: `wo_material.consumption_method = BACKFLUSH` AND `op_seq = 현재 공정 op_seq`.
2. 기준 수량: `prd.backflush_basis` = GOOD_AND_DEFECT(기본, 양품+불량) / GOOD_ONLY.
3. 차감 수량: `RequirementCalculator.calc(Quantity(기준 수량, 생산 품목 기준 단위), wo_material 스냅샷 라인, ctx)` → 자재 기준 단위, 정수 단위 올림.
4. LOT 선택: `InventoryQuery.available(itemId, siteId, 라인 현장 로케이션, item_site.issue_rule)` 순서대로 잔량을 나눠 차감. 현장 로케이션이 없거나 `prd.require_issue_before_consume = false`면 사이트 전체 가용 재고(창고 포함)에서 FIFO/FEFO 순.
5. 부족 시: `prd.allow_negative_backflush = true` **그리고** INV 설정 `inv.allow_negative_stock = true`면 마지막 선택 LOT(없으면 품목 기본 LOT)에 음수로 차감. 아니면 **PRD-E013으로 전체 롤백**.
6. LOT마다: `InventoryService.post(CON)` → `LotService.closeIfEmpty` → `LotService.link(CONSUME)` → `material_consumption` INSERT(method BACKFLUSH, `report_seq`) → `WoService.applyConsumption`. 이벤트 `MaterialConsumed`.
7. 백플러시는 유효기간·상태 검증을 통과한 LOT만 고른다(`InventoryQuery.available`이 AVAILABLE·유효기간 내만 반환). 선입선출 경고는 적용하지 않는다(자동 선택이 이미 규칙 순서).

**불량 처리 상세**
- 처리 방식은 생산 품목의 `item_site.defect_handling`(기본 RECORD_ONLY).
- SPLIT_HOLD: `LotService.split`이 자식 LOT(번호 `{부모}-nn`, 같은 공정 위치, `op_state = QUEUED`, `status = ON_HOLD`)을 만들고 부모 `qty`를 줄인다. 자식 LOT은 QC 불합격 처리(QC-F04) 대상이 된다. 이벤트 `LotSplit`(LOT 발행).
- RECORD_ONLY: `defect_record`만 남긴다. 부모 `lot.qty`는 완료 시 `qty = 양품 누적`으로 맞춰지면서 줄어든다.
- 불량 수량은 공정 단위로 입력해도 기준 단위로 저장하고 원본(`input_qty`, `input_unit_id`)을 남긴다.

**완료 시 LOT 수량 규칙**
- 완료 후 다음 공정의 투입 가능 수량 = 이 공정 양품 누적(`lot.qty = opRec.good_qty`). `LotService.moveToOperation(lotId, nextWoOpId, qty)`가 수량을 함께 맞춘다.
- 부분 실적에서는 LOT 수량을 바꾸지 않는다(SPLIT_HOLD 분할로 줄어드는 것은 예외).

| 출력 | `opRecordId`, `status`, 누적 양품·불량(기준·공정 단위), `conversion{unit, factorToBase, source(LOT/ITEM), perUnit}`(공정 단위가 다른 차원일 때 적용된 계수와 출처, `perUnit`은 표시용 개당 값), 불량 자식 LOT 번호, 백플러시 내역, 다음 공정 또는 입고 정보, 지시 진척률 |
|---|---|
| 이벤트 | `WipOperationReported`(QC: `qcRequired`면 공정검사 의뢰, IF: ERP 실적, 2차 OEE), `MaterialConsumed`(백플러시), `ProductionReceived`(입고점), LOT 발행 `LotSplit`·`LotCreated` |

**간이 모드 (FIRST_REPORT)**
- `prd.wip_lot_create_on = FIRST_REPORT`이거나 단말이 `mode = START_AND_REPORT`로 보내면, 한 트랜잭션에서 PRD-F01(필요 시) → PRD-F02 → PRD-F04를 차례로 실행한다. `started_at`은 입력값(없으면 `ended_at`과 같음). 투입은 백플러시만 가능하다(스캔 투입 자재가 있으면 PRD-E015 — 시작 후 투입해야 함).

### PRD-F05 생산입고

| 구분 | 내용 |
|---|---|
| 단계 | C |
| 호출 | PRD-F04 완료 처리 안에서 자동(입고점 공정). 별도 API 없음 |
| 입력 | 산출 LOT, 양품 수량, 이중 단위 실측(`good_qty2`), 공정 실적 |

**처리**
1. 입고 위치 결정: `wo_operation.receipt_location_id` → 생산 품목 `item_site` 기본 입고 로케이션 → 없으면 PRD-E014.
2. 재고 상태: 생산 품목 `item_site.qc_on_production = true`면 `PENDING_QC`, 아니면 `AVAILABLE`.
3. `LotService.toStock(lotId, qty, locationId, status)` — `stage = STOCK`, `op_state = NULL`, `current_wo_op_id = NULL`, 상태 변경 이력(LOT). 생산 LOT 유효기간 계산(LOT 규칙: 투입 자재 최소 유효기간과 생산일 + 유통기한 중 이른 날)도 LOT이 한다.
4. `InventoryService.post([{txn_type: PRD, lot_id, location_id, stock_status, qty_delta: +qty, qty2_delta, ref_doc_type: 'WIP_OP_RECORD', ref_doc_id: op_record_id}])` → `wip_op_record.receipt_txn_id`, `receipt_location_id` 저장.
5. `OutboxService.append(ProductionReceived)`.

| 출력 | 입고 LOT 번호, 수량, 위치, 재고 상태 |
|---|---|
| 이벤트 | `ProductionReceived`(QC: 최종·출하검사 의뢰, IF: ERP 생산입고 송신), LOT 발행 `LotStatusChanged`(검사대기면) |

> 반제품(SF)은 생산입고 후 재고 LOT이 되어 상위 품목 작업지시에 자재로 투입된다. 라우팅 중간에 같은 품목을 재고로 두지 않는다(중간 보관이 필요하면 반제품 품목으로 나눔 — MD 설계 규칙).

### PRD-F06 실적 취소

| 구분 | 내용 |
|---|---|
| 단계 | C (공정 실적 단위 취소. 부분 실적 1건 단위 취소는 S) |
| 호출 | T-PRD-04 실적 취소(반장), W-PRD-01 실적 조회 [취소], `POST /api/v1/prd/op-records/{id}/cancel` |
| 권한 | `PRD_REPORT_CANCEL` (LEADER 이상, D-PRD-07 기본안) |
| 입력 | `op_record_id`, `reason_code`(공통코드 `PRD_CANCEL_REASON`), `memo`, `client_request_id` |

**검증 (취소 전 확인, 순서대로)**

| No | 검증 | 실패 |
|---|---|---|
| 1 | 공정 실적 존재, CANCELLED 아님 | PRD-E001, PRD-E017 |
| 2 | 지시가 CLOSED 아님 (PLANNED·CANCELLED 불가) | PRD-E018, PRD-E012 |
| 3 | 같은 LOT(또는 NEW_LOT 산출 LOT)의 **뒤 공정 실적**(취소 안 된 것) 없음 → 뒤에서부터 취소 | PRD-E017 (`details.blockingOpRecords`) |
| 4 | 생산입고했다면 입고 LOT이 **그대로**: STOCK, 입고 위치 잔량 = 입고 수량, 입고 후 상태 변경·이동·투입·출하·분할 없음 | PRD-E017 (`details.reason = RECEIPT_USED`) |
| 5 | NEW_LOT 산출 LOT이 그대로(다음 공정 대기, 수량 = 양품, 분할·투입 없음) | PRD-E017 |
| 6 | SPLIT_HOLD 자식 LOT이 그대로(ON_HOLD, 분할 수량 그대로, QC 처리 전) | PRD-E017 (`details.reason = DEFECT_LOT_DISPOSED`) |
| 7 | 취소 가능 기간: `prd.cancel_window_hours` > 0이면 `ended_at`(RUNNING이면 `started_at`) 후 그 시간 이내 | PRD-E017 |

**처리 (원 처리의 역순)**
1. 잠금: 지시 → 공정 LOT(원 LOT, 산출 LOT) → 자재 LOT(id 오름차순).
2. **생산입고 취소**(입고했으면): `InventoryService.post(PRD 역분개, qty_delta = −입고 수량, reversal_of_txn_id = receipt_txn_id)` → `LotService.moveToOperation(lotId, 입고점 woOpId, qty, {reversal: true})`로 STOCK → PROCESS 복귀(op_state QUEUED).
3. **새 LOT 취소**(NEW_LOT): 산출 LOT `LotService.voidUnused` + TRANSFORM 계보 `LotService.reverseLinks(refDocType, refDocId)`, 원 LOT 수량·상태 복귀(소진 → 가용, LOT 규칙).
4. **공정 복귀**: 원 LOT을 이 공정으로 되돌림 — `LotService.moveToOperation(lotId, 이 woOpId, qty = in_qty − (SPLIT_HOLD 분할 수량은 아래 5에서 복귀))`, `op_state = QUEUED`.
5. **불량 분할 취소**: SPLIT_HOLD 자식 LOT마다 `LotService.revertSplit(childLotId, ref)` — 자식 수량을 부모로 되돌리고 자식은 종료, SPLIT 계보 reversed. `defect_record.reversed = true`.
6. **투입 취소**(백플러시·스캔 모두, 최신 것부터): `InventoryService.post(CON 역분개, +qty, reversal_of_txn_id)` → LOT 종료 상태였던 자재 LOT은 직전 상태로 복귀(INV·LOT 규칙) → `LotService.reverseLinks(refDocType, refDocId)` → `material_consumption.reversed = true`, `reversal_txn_id` → `WoService.applyConsumption(woMaterialId, −qty)`.
7. `wip_op_record`: status CANCELLED, `cancelled_at/by`, `cancel_reason_code`, `cancel_memo`.
8. `WoService.revertProgress(woOpId, good_qty, defect_qty, in_qty)` — 지시 COMPLETED → IN_PROGRESS 복귀 가능.
9. `AuditService.record('WIP_OP_RECORD', id, before, after, reason)`.
10. `OutboxService.append(ProductionReportReversed)`.

> 최종 LOT 상태: 원 LOT은 이 공정에서 대기(QUEUED), 수량 = 시작 시 `in_qty`. 작업자는 다시 시작해 실적을 올바르게 보고한다.
> RUNNING 상태(완료 전)도 같은 절차로 취소한다(부분 실적·투입까지 되돌림). 이것이 "시작 취소"다.

| 출력 | 취소된 공정 실적, 역분개 트랜잭션 목록, 복귀된 LOT 상태 |
|---|---|
| 이벤트 | `ProductionReportReversed`(IF: ERP 취소 송신, QC: 열린 검사 의뢰 취소) |

### PRD-F07 작업 일시정지·재개

| 구분 | 내용 |
|---|---|
| 단계 | C(시각 기록만) / S(사유 코드 필수, 비가동 분석, OEE) |
| 호출 | T-PRD-03 [일시정지]·[재개], `POST /api/v1/prd/op-records/{id}/pause`, `/resume` |
| 권한 | `PRD_START` |
| 입력 | `op_record_id`, `at`(선택), `reason_code`(1차 선택, 2차 필수 — 공통코드 `DOWNTIME_REASON`), `client_request_id` |

| No | 검증·처리 | 실패 |
|---|---|---|
| 1 | 공정 실적 RUNNING | PRD-E015 |
| 2 | 일시정지: 열린 구간 없음 → `pause_log`에 `{from, reasonCode, by}` 추가, `paused_at = at` | PRD-E021 (이미 정지) |
| 3 | 재개: 열린 구간 있음 → 마지막 구간 `to` 기록, `paused_at = NULL`, `pause_minutes` 누적 | PRD-E021 (정지 아님) |
| 4 | 정지 중에는 투입·실적 보고를 막지 않는다(현장 혼선 방지). 완료 실적이 오면 열린 구간을 `ended_at`으로 자동 종료 | – |

- 지시 보류(ON_HOLD)와는 별개다. 일시정지는 **LOT·공정 단위의 작업 중단 시각 기록**이다.
- 이벤트는 1차에 발행하지 않는다. 2차에서 `WipOperationPaused`·`WipOperationResumed`를 추가해 비가동 모듈이 구독한다(확장 지점).

---

## 7. 비즈니스 규칙

| ID | 규칙 | 강제 수준 |
|---|---|---|
| BR-PRD-01 | 공정 LOT은 `current_wo_op_id`가 가리키는 공정에서만 작업을 시작할 수 있다 | 코어 강제 (건너뛰기는 설정) |
| BR-PRD-02 | 한 공정 LOT은 동시에 한 공정에서만 RUNNING일 수 있다 | DB 제약 |
| BR-PRD-03 | AVAILABLE LOT만 투입·작업 시작·실적 보고할 수 있다 | 코어 강제 |
| BR-PRD-04 | 투입 자재는 작업지시 자재 목록(BOM 스냅샷)에 있고, 지정된 공정에서만 투입한다 | 코어 강제 |
| BR-PRD-05 | 유효기간이 지난 LOT은 투입할 수 없다 | 기본 강제, LOT 설정으로 경고 |
| BR-PRD-06 | 선입선출·유효기간 우선 위반은 품목 설정에 따라 무시·경고·차단한다 | 설정 |
| BR-PRD-07 | 공정 실적 누적(양품+불량) ≤ 시작 수량 × (1 + 초과 생산 허용률). 입고점 양품 누적 ≤ 지시 수량 × (1 + 허용률) | 설정(허용률) |
| BR-PRD-08 | 실적 처리 순서: 환산 → 검증 → 백플러시 → 불량 → 누적 → 완료(새 LOT → 입고 또는 다음 공정) → 진척 → 이벤트 | 코어 강제 |
| BR-PRD-09 | 백플러시 재고가 모자라면 전체 롤백한다(음수 허용은 PRD·INV 설정 둘 다 true일 때만) | 설정 |
| BR-PRD-10 | 완료 후 다음 공정 투입 가능 수량 = 완료 공정의 양품 누적 | 코어 강제 |
| BR-PRD-11 | 공정 LOT 단계에서는 재고 트랜잭션을 만들지 않는다(투입 CON, 생산입고 PRD만) | 코어 강제 |
| BR-PRD-12 | 실적 취소는 뒤 공정부터, 산출물이 사용되지 않았을 때만, 처리의 역순으로 한다 | 코어 강제 |
| BR-PRD-13 | 실적·투입·불량 기록은 삭제하지 않는다. 취소는 `reversed`·`CANCELLED` 표시와 역분개로 한다 | 코어 강제 |
| BR-PRD-14 | 마감된 작업지시의 실적·투입·취소는 받지 않는다 | 코어 강제 |
| BR-PRD-15 | 경고 규칙에 걸린 요청은 저장하지 않고, 확인 재요청 시 확인한 경고를 기록한다 | 코어 강제 |
| BR-PRD-16 | 공정 실적에는 설비·작업자·시작·종료 시각을 남긴다(설정으로 필수화) | 설정 |
| BR-PRD-17 | 공정 LOT 생성 수량 합계 ≤ 지시 수량 × (1 + 허용률) | 코어 강제 |

---

## 8. 설정 항목

| 키 | 범위 | 기본값 | 설명 |
|---|---|---|---|
| `prd.allow_unit_factor_edit` | SITE | true | 실적 입력에서 공정 단위 환산 계수(예: 개당 중량) 수정 허용. 수정값은 그 LOT의 실측(`lot_unit_measure`)으로 저장, 감사로그 기록 |
| `prd.wip_lot_create_on` | SITE | START | 공정 LOT 생성 시점. RELEASE(지시 확정 시, `WorkOrderReleased` 구독) / START(첫 공정 작업 시작) / FIRST_REPORT(첫 실적) |
| `prd.enforce_op_sequence` | SITE | true | true: 현재 공정에서만 시작. false: 뒤 공정 스캔 시 "공정 건너뜀" 경고 후 이동 허용 |
| `prd.require_issue_before_consume` | SITE | false | true: 라인 현장 로케이션에 불출된 자재만 투입(PRD-E019). 백플러시도 현장 로케이션에서만 차감 |
| `prd.allow_negative_backflush` | SITE | false | 백플러시 부족 시 음수 차감 허용. **`inv.allow_negative_stock`도 true일 때만** 효과 |
| `prd.backflush_basis` | SITE | GOOD_AND_DEFECT | 백플러시 기준 수량. GOOD_AND_DEFECT / GOOD_ONLY |
| `prd.fifo_scope` | SITE | LINE | 선입선출 비교 범위. LINE(라인 현장 로케이션) / SITE(사이트 전체 가용 재고) |
| `prd.over_consumption_policy` | SITE | WARN | 소요량 초과 투입 처리. OFF / WARN / BLOCK |
| `prd.over_consumption_rate` | ITEM_SITE | 0 | 초과 투입 허용률(소요량 대비) |
| `prd.over_production_rate` | ITEM_SITE | 0 | 초과 생산 허용률 기본값. `item_site.over_production_rate`가 없을 때 WO가 생성 시 사용, 확정 시 지시에 고정 |
| `prd.require_equipment` | SITE | true | 작업 시작 시 설비 필수. 설비에서 시작해야 공정·AREA·라인·설비가 모두 확정된다. 끄면 설비 없이 시작할 수 있고 AREA·라인은 `wo_operation` 값을 쓴다 |
| `prd.require_worker` | SITE | true | 작업 시작 시 작업자 1명 이상 필수 |
| `prd.cancel_window_hours` | SITE | 0 | 실적 취소 가능 시간(0 = 제한 없음, 마감 전까지) |

**참조하는 품목·사이트 정책 (MD `item_site`, 처리 시점에 읽음)**

| 컬럼 | 기본값 | PRD 사용 |
|---|---|---|
| `consumption_method` | SCAN | 확정 시 `wo_material`에 스냅샷 → 백플러시 대상 판단 |
| `issue_rule` / `issue_rule_enforce` | FIFO / WARN | PRD-F03 9번 검증, 백플러시 LOT 선택 순서 |
| `defect_handling` | RECORD_ONLY | PRD-F04 불량 처리 |
| `over_production_rate` | (없음) | WO 생성 시 초기값 |
| `qc_on_production` | false | PRD-F05 재고 상태 |
| `lot_gen_rule`, `lot_size` | PER_WO | PRD-F01 생성 수량 |
| 기본 입고 로케이션 | (없음) | PRD-F05 입고 위치 |

**참조하는 다른 파트 설정**: `inv.allow_negative_stock`(INV), `lot.expired_lot_policy`(LOT, 유효기간 경과 투입 BLOCK/WARN).

---

## 9. 권한

| 권한 코드 | 설명 | 기본 부여 역할 |
|---|---|---|
| `PRD_VIEW` | 실적·투입·불량 조회 | 전 역할 |
| `PRD_LOT_CREATE` | 공정 LOT 수동 생성 | LEADER, PLANNER, TENANT_ADMIN |
| `PRD_START` | 작업 시작, 일시정지·재개 | OPERATOR, LEADER, TENANT_ADMIN |
| `PRD_CONSUME` | 자재 투입 | OPERATOR, LEADER, TENANT_ADMIN |
| `PRD_REPORT` | 공정 실적 보고 | OPERATOR, LEADER, TENANT_ADMIN |
| `PRD_REPORT_CANCEL` | 실적 취소(역분개) | LEADER, PLANNER, TENANT_ADMIN |

> 기준 문서 §4.2 예시 `PRD_REPORT_CANCEL`과 같다. 이전 문서의 `PROD_REPORT_CANCEL`은 폐기.

---

## 10. 화면

| 화면 ID | 이름 | 사용자 | 주요 항목·동작 |
|---|---|---|---|
| T-PRD-01 | 작업 시작 | 작업자 | 런카드(LOT) 스캔 또는 현장 작업 목록(T-WO-01)에서 지시 선택 → 현재 공정 자동 표시, 설비 스캔(스캔한 설비에서 할 수 있는 **예정작업 목록**이 WO-F09 매칭 규칙으로 표시되고, 그중 선택해 시작할 수도 있음), 사원증 스캔(여러 명), [시작]. 오류는 빨간 화면·경고음 |
| T-PRD-02 | 자재 투입 | 작업자 | 투입 대상 자재 목록(남은 소요량), 자재 LOT 스캔 → 수량 기본값 표시 → [투입]. 경고(선입선출 등)는 노란 화면 + [확인 후 투입] |
| T-PRD-03 | 실적 입력 | 작업자 | 공정 단위 숫자 키패드로 양품, 불량 유형 버튼 + 수량, [부분 실적]·[완료], [일시정지]·[재개], 누적 표시(공정 단위·기준 단위). 공정 단위가 중량 등 다른 차원이면 환산 계수(개당 중량)를 품목 환산 기본값으로 보여 주고 수정 가능(`prd.allow_unit_factor_edit`), 입력 중량의 환산 개수를 미리 표시 |
| T-PRD-04 | 실적 취소 | 반장 | LOT 스캔 → 공정 실적 목록 → 취소 가능 여부와 막는 이유 표시 → 사유 선택 → [취소] |
| T-PRD-05 | 공정 LOT 생성 | 반장 | 지시 선택, 생성 가능 수량, LOT 수량 목록 입력, 런카드 출력 |
| W-PRD-01 | 공정 실적 조회 | 생산관리, 품질 | 기간·라인·지시·LOT·설비·작업자 필터, 실적 상세(보고 회차, 투입, 불량), [취소] |
| W-PRD-02 | 자재 투입 이력 | 생산관리, 창고 | 지시별·자재별 소요량 대비 투입, 스캔·백플러시 구분, 취소 여부 |
| W-PRD-03 | 불량 현황 | 품질, 생산관리 | 불량 코드·공정·라인·기간별 집계, 분할 불량 LOT 상태 |

단말 공통: 한 화면 한 작업, 스캔 응답 1초 이내, 작업자 언어 표시, 모든 요청에 `client_request_id`(응답이 없으면 같은 ID로 재전송).

---

## 11. API

| 메서드 | 경로 | 기능 ID | 요청 주요 필드 | 응답 주요 필드 |
|---|---|---|---|---|
| GET | `/api/v1/prd/scan/{barcode}` | – | (LOT 번호) | `lot{id, lotNo, stage, status, opState, qty}`, `currentOp`, `runningOpRecordId`, `wo{id, woNo, status}` |
| POST | `/api/v1/prd/wip-lots` | PRD-F01 | `woId`, `qtyList[]{value,unit}`, `clientRequestId` | `lots[]{lotId, lotNo, qty}` |
| POST | `/api/v1/prd/op-records` | PRD-F02 (`mode=START`) · PRD-F04 간이 (`mode=START_AND_REPORT`) | `mode`, `lotNo` 또는 `woId`+`woOpId`, `woOpId`, `equipmentId`, `workerIds[]`, `startedAt`, `report{goodQty, defects[], complete, endedAt}`, `confirmWarnings`, `clientRequestId` | `opRecordId`, `lot`, `op`, `inQty`, `materials[]`, (간이) 실적 결과 |
| POST | `/api/v1/prd/op-records/{id}/consumptions` | PRD-F03 | `materialLotNo`, `qty{value,unit}`, `woMaterialId`, `fromLocationId`, `confirmWarnings`, `clientRequestId` | `consumptionId`, `qty`, `materialLotRemain`, `materials[]{remainQty}` / 409 `warnings[]` |
| POST | `/api/v1/prd/op-records/{id}/report` | PRD-F04·F05 | `goodQty{value,unit}`, `defects[]{defectCodeId, qty}`, `complete`, `endedAt`, `equipmentId`, `workerIds[]`, `goodQty2`, `confirmWarnings`, `clientRequestId` | `opRecordId`, `status`, `goodQty`, `defectQty`, `defectLots[]`, `backflush[]`, `next{woOpId, opSeq}` 또는 `receipt{lotNo, locationId, stockStatus}`, `woProgress` |
| POST | `/api/v1/prd/op-records/{id}/cancel` | PRD-F06 | `reasonCode`, `memo`, `clientRequestId` | `status`, `reversedTxnIds[]`, `lot{lotNo, currentOp, qty}` |
| POST | `/api/v1/prd/op-records/{id}/pause` · `/resume` | PRD-F07 | `at`, `reasonCode`, `clientRequestId` | `pausedAt`, `pauseMinutes` |
| GET | `/api/v1/prd/op-records` | – | `woId`, `lotId`, `workCenterId`, `equipmentId`, `workerId`, `from`, `to`, `status`, `page`, `size` | `items[]` |
| GET | `/api/v1/prd/op-records/{id}` | – | – | 실적, `consumptions[]`, `defects[]`, `pauseLog[]` |
| GET | `/api/v1/prd/op-records/{id}/cancel-check` | PRD-F06 | – | `cancellable`, `blockers[]{code, reason, refs}` |
| GET | `/api/v1/prd/consumptions` | – | `woId`, `itemId`, `materialLotId`, `method`, `from`, `to` | `items[]` |
| GET | `/api/v1/prd/defects` | – | `woId`, `defectCodeId`, `workCenterId`, `from`, `to`, `groupBy` | `items[]` 또는 집계 |

### 11.1 PRD가 호출하는 다른 파트 서비스

| 파트 | 서비스.메서드 | 사용 기능 |
|---|---|---|
| WO | `WoService.lockForProduction(woId)` | F01~F06 첫 단계 (**브리프 목록 외 추가**) |
| WO | `WoService.markInProgress(woId, woOpId, inQty)` | F02 (브리프의 `markInProgress(woId)`를 공정·수량까지 확장) |
| WO | `WoService.applyProgress(woOpId, goodQty, defectQty)` | F04 |
| WO | `WoService.revertProgress(woOpId, goodQty, defectQty, inQty)` | F06 |
| WO | `WoService.applyConsumption(woMaterialId, qty)` | F03, F04, F06 (**추가**) |
| WO | `WoQuery.operations(woId)` / `materials(woId)` | F01~F04 |
| LOT | `LotService.create(cmd)` | F01, F04(NEW_LOT) |
| LOT | `LotService.split(lotId, parts, reason)` | F04 (SPLIT_HOLD) |
| LOT | `LotService.link(parent, child, relType, qty, ref)` | F03, F04 |
| LOT | `LotService.moveToOperation(lotId, woOpId, qty[, {reversal}])` | F02(건너뛰기), F04, F06 (수량·STOCK→PROCESS 복귀 옵션 **확장 요청**) |
| LOT | `LotService.toStock(lotId, qty, locationId, status)` | F05 |
| LOT | `LotService.closeIfEmpty(lotId, terminalStatus)` | F03, F04 |
| LOT | `LotService.setOpState(lotId, opState)` | F02 (**추가 요청**) |
| LOT | `LotService.reverseLinks(refDocType, refDocId)` / `revertSplit(childLotId, ref)` / `voidUnused(lotId, reason)` | F06, 확정 해제 정리 (**추가 요청**) |
| INV | `InventoryService.post(txns[])` | F03, F04, F05, F06 |
| INV | `InventoryQuery.available(itemId, siteId, locationId?, rule)` | F03(선입선출), F04(백플러시) |
| UNIT | `UnitService.toBase` / `checkCatchWeight`, `RequirementCalculator.calc` | F03, F04 |
| PLT | `OutboxService.append`, `IdempotencyService.run`, `AuditService.record`, `ConfigService.get` | 전체 |

---

## 12. 이벤트

### 12.1 발행

| 이벤트 | 시점 | data 필드 |
|---|---|---|
| `WipOperationStarted` | PRD-F02 | `opRecordId`, `lotId`, `lotNo`, `woId`, `woNo`, `woOpId`, `opSeq`, `operationId`, `areaId`, `workCenterId`, `equipmentId`, `workerIds[]`, `startedAt`, `inQty`, `unit` |
| `MaterialConsumed` | PRD-F03, F04 백플러시 | `consumptionId`, `opRecordId`, `woId`, `woNo`, `targetLotId`, `materialLotId`, `materialLotNo`, `itemId`, `qty`, `unit`, `method`, `inventoryTxnId` |
| `WipOperationReported` | PRD-F04 (보고마다) | `opRecordId`, `reportSeq`, `lotId`, `lotNo`, `woId`, `woNo`, `woOpId`, `opSeq`, `operationId`, `areaId`, `workCenterId`, `equipmentId`, `workerIds[]`, `goodQty`, `defectQty`, `unit`, `opUnit`, `opGoodQty`, `defects[]{code, qty, childLotNo}`, `completed`, `nextOpSeq`, `outputLotNo`, `qcRequired`, `startedAt`, `endedAt` |
| `ProductionReceived` | PRD-F05 | `opRecordId`, `lotId`, `lotNo`, `itemId`, `qty`, `qty2`, `unit`, `locationId`, `stockStatus`, `woId`, `woNo`, `qcOnProduction`, `inventoryTxnId` |
| `ProductionReportReversed` | PRD-F06 | `opRecordId`, `lotId`, `lotNo`, `woId`, `woNo`, `opSeq`, `goodQty`, `defectQty`, `wasReceived`, `reversedTxnIds[]`, `reversedConsumptionIds[]`, `reasonCode` |

수량은 문자열(기준 단위). `qcRequired = true`는 공정 `qc_required`이고 이번 보고가 완료일 때만이다(부분 실적마다 의뢰하지 않음).

### 12.2 구독

| 이벤트 | 발행 | 처리 |
|---|---|---|
| `WorkOrderReleased` | WO | `prd.wip_lot_create_on = RELEASE`면 PRD-F01 실행(시스템 사용자). 아니면 무시 |
| `WorkOrderStatusChanged` | WO | `toStatus`가 PLANNED(확정 해제)·CANCELLED이면 공정 실적 없는 QUEUED 공정 LOT 정리(`LotService.voidUnused`) |

구독 처리는 `IdempotencyService.run('evt:' + eventId, …)`로 한 번만 실행한다.

---

## 13. 오류 코드

| 코드 | 메시지 키 | 의미 |
|---|---|---|
| PRD-E001 | `prd.error.op_record_not_found` | 공정 실적 없음 |
| PRD-E002 | `prd.error.not_wip_lot` | 공정 단계 LOT이 아니거나 이 작업지시의 LOT이 아님 |
| PRD-E003 | `prd.error.item_not_in_bom` | 작업지시 자재 목록(BOM 스냅샷)에 없는 품목 |
| PRD-E004 | `prd.error.fifo_violation` | 선입선출·유효기간 우선 위반(경고 또는 차단) |
| PRD-E005 | `prd.error.wrong_material_operation` | 이 공정에서 투입하도록 지정되지 않은 자재 |
| PRD-E006 | `prd.error.qty_exceeded` | 수량 초과(LOT 잔량, 투입 가능 수량, 지시 수량 × 허용률, 소요량 초과 투입) |
| PRD-E007 | `prd.error.op_skipped` | 공정 건너뜀(경고, 순서 강제 해제 시) |
| PRD-E008 | `prd.error.wrong_operation` | LOT이 이 공정에 있지 않음 |
| PRD-E009 | `prd.error.equipment_not_allowed` | 공정 수행 범위(배정 설비·허용 설비·라인·AREA)에 속하지 않는 설비 |
| PRD-E011 | `prd.error.invalid_defect_code` | 사용할 수 없는 불량 코드 |
| PRD-E012 | `prd.error.wo_status` | 작업지시 상태가 허용되지 않음(계획·보류·완료·취소) |
| PRD-E013 | `prd.error.backflush_shortage` | 백플러시할 현장 재고 부족 |
| PRD-E014 | `prd.error.receipt_location_missing` | 생산입고 위치를 정할 수 없음 |
| PRD-E015 | `prd.error.not_running` | 작업이 시작되지 않음(공정 실적 RUNNING 아님) |
| PRD-E016 | `prd.error.already_running` | 이미 작업 중인 LOT |
| PRD-E017 | `prd.error.reversal_blocked` | 뒤 공정 실적·산출물 사용·기간 경과로 취소 불가 |
| PRD-E018 | `prd.error.wo_closed` | 마감된 작업지시 |
| PRD-E019 | `prd.error.location_mismatch` | 자재가 라인 현장 로케이션에 없음(불출 강제 시) |
| PRD-E020 | `prd.error.invalid_worker` | 작업자 누락 또는 사용할 수 없는 작업자 |
| PRD-E021 | `prd.error.pause_state` | 일시정지 상태가 맞지 않음(이미 정지·정지 아님) |
| PRD-E022 | `prd.error.unit_factor_edit_not_allowed` | 환산 계수 수정이 허용되지 않음(설정 꺼짐) 또는 계수가 0 이하 |

LOT 수준 오류는 LOT 파트 코드를 그대로 돌려준다: LOT-E001 없음, LOT-E002 가용 아님, LOT-E005 유효기간 경과, LOT-E009 보류, LOT-E010 분할 불가. 단위 오류는 UNIT-E001~E006, 재고 반영 실패는 INV 코드(백플러시 부족은 PRD-E013으로 감싸서 반환).

---

## 14. DDL

```sql
-- =====================================================================
-- PRD 생산실적 (실행 순서: PLT → MD → UNIT → LOT → INV → WO → PRD)
-- 앞 파트 테이블 FK 허용: lot, lot_genealogy, inventory_txn, work_order, wo_operation,
--   wo_material, equipment, location, unit, item, defect_code, shift
-- =====================================================================

-- ===== 공정 실적 (공정 LOT의 공정별 작업 기록) =====
CREATE TABLE wip_op_record (
    id                   uuid        PRIMARY KEY,
    tenant_id            uuid NOT NULL,
    site_id              uuid NOT NULL,
    lot_id               uuid NOT NULL,
    wo_id                uuid NOT NULL,
    wo_op_id             uuid NOT NULL,
    op_seq               int NOT NULL,
    area_id              uuid NOT NULL,                       -- 시작 시 확정된 AREA
    work_center_id       uuid,                                -- 시작 시 확정된 라인 (설비의 소속 라인)
    equipment_id         uuid,                                -- 시작 시 확정된 설비
    worker_ids           json NOT NULL DEFAULT '[]',          -- worker.id (사원증), §4.3 결정
    shift_id             uuid,
    work_date            date        NOT NULL,                       -- 업무 일자 (근무조 시작일)
    status               varchar(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'RUNNING',
    started_at           datetime(6) NOT NULL,
    ended_at             datetime(6),
    in_qty               decimal(18,6) NOT NULL,                       -- 시작 시 투입 가능 수량 (기준 단위)
    good_qty             decimal(18,6) NOT NULL DEFAULT 0,
    defect_qty           decimal(18,6) NOT NULL DEFAULT 0,
    op_unit_id            uuid,             -- 공정 입력 단위
    op_good_qty          decimal(18,6),                                      -- 공정 단위 양품 입력 원본 누적
    good_qty2            decimal(18,6),                                      -- 이중 단위 실측 (입고점)
    report_count         int NOT NULL DEFAULT 0,             -- 보고 회차 (부분 실적)
    output_lot_id        uuid,             -- NEW_LOT 정책으로 생성된 LOT
    receipt_txn_id       uuid,   -- 생산입고 PRD 트랜잭션
    receipt_location_id  uuid,
    paused_at            datetime(6),                                -- 현재 일시정지 시작 (정지 중일 때만)
    pause_minutes        decimal(10,2) NOT NULL DEFAULT 0,
    pause_log            json NOT NULL DEFAULT '[]',   -- [{from, to, reasonCode, by}]
    cancelled_at         datetime(6),
    cancelled_by         uuid,
    cancel_reason_code   varchar(30) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin,
    cancel_memo          text,
    client_request_id    varchar(64) CHARACTER SET ascii COLLATE ascii_bin,
    ext                  json NOT NULL DEFAULT '{}',
    created_at           datetime(6) NOT NULL DEFAULT current_timestamp(6),
    created_by           uuid NOT NULL,
    updated_at           datetime(6) NOT NULL DEFAULT current_timestamp(6),
    updated_by           uuid NOT NULL,
    version              int NOT NULL DEFAULT 0,
    CONSTRAINT ck_wip_op_record_status CHECK (status IN ('RUNNING','DONE','CANCELLED')),
    CONSTRAINT ck_wip_op_record_qty CHECK (in_qty >= 0 AND good_qty >= 0 AND defect_qty >= 0),
    CONSTRAINT ck_wip_op_record_done CHECK (status <> 'DONE' OR ended_at IS NOT NULL),
    CONSTRAINT ck_wip_op_record_cancel CHECK (status <> 'CANCELLED' OR cancelled_at IS NOT NULL),
    CONSTRAINT ck_wip_op_record_time CHECK (ended_at IS NULL OR ended_at >= started_at),
    CONSTRAINT ck_wip_op_record_pause CHECK (paused_at IS NULL OR status = 'RUNNING'),
    CONSTRAINT fk_wip_op_record_lot_id FOREIGN KEY (lot_id) REFERENCES lot(id),
    CONSTRAINT fk_wip_op_record_wo_id FOREIGN KEY (wo_id) REFERENCES work_order(id),
    CONSTRAINT fk_wip_op_record_wo_op_id FOREIGN KEY (wo_op_id) REFERENCES wo_operation(id),
    CONSTRAINT fk_wip_op_record_area_id FOREIGN KEY (area_id) REFERENCES work_center(id),
    CONSTRAINT fk_wip_op_record_work_center_id FOREIGN KEY (work_center_id) REFERENCES work_center(id),
    CONSTRAINT fk_wip_op_record_equipment_id FOREIGN KEY (equipment_id) REFERENCES equipment(id),
    CONSTRAINT fk_wip_op_record_shift_id FOREIGN KEY (shift_id) REFERENCES shift(id),
    CONSTRAINT fk_wip_op_record_op_unit_id FOREIGN KEY (op_unit_id) REFERENCES unit(id),
    CONSTRAINT fk_wip_op_record_output_lot_id FOREIGN KEY (output_lot_id) REFERENCES lot(id),
    CONSTRAINT fk_wip_op_record_receipt_txn_id FOREIGN KEY (receipt_txn_id) REFERENCES inventory_txn(id),
    CONSTRAINT fk_wip_op_record_receipt_location_id FOREIGN KEY (receipt_location_id) REFERENCES location(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
ALTER TABLE wip_op_record
    ADD COLUMN uk_wip_op_running varchar(37) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin AS (IF(status = 'RUNNING', lot_id, NULL)) PERSISTENT INVISIBLE,
    ADD UNIQUE INDEX uq_wip_op_running (uk_wip_op_running);   -- BR-PRD-02
CREATE INDEX ix_wip_op_record_lot ON wip_op_record (lot_id, op_seq);
CREATE INDEX ix_wip_op_record_wo ON wip_op_record (tenant_id, wo_id, wo_op_id);
CREATE INDEX ix_wip_op_record_date ON wip_op_record (tenant_id, site_id, work_date, equipment_id);
CREATE INDEX ix_wip_op_record_area ON wip_op_record (tenant_id, site_id, work_date, area_id, work_center_id);
CREATE INDEX ix_wip_op_record_output ON wip_op_record (output_lot_id);
-- (제외) ix_wip_op_record_workers: MariaDB에는 JSON 배열용 GIN 인덱스가 없다. 배열 안의 값으로 찾는 조회는 JSON_CONTAINS (전체 검사)

-- ===== 자재 투입 (스캔·백플러시) =====
CREATE TABLE material_consumption (
    id                  uuid        PRIMARY KEY,
    tenant_id           uuid NOT NULL,
    site_id             uuid NOT NULL,
    op_record_id        uuid NOT NULL,
    wo_id               uuid NOT NULL,
    wo_material_id      uuid NOT NULL,
    target_lot_id       uuid NOT NULL,        -- 생산 중인 공정 LOT
    material_lot_id     uuid NOT NULL,        -- 투입된 자재 LOT
    item_id             uuid NOT NULL,
    qty                 decimal(18,6) NOT NULL,                           -- 자재 기준 단위
    base_unit_id         uuid NOT NULL,
    input_unit_id        uuid,
    input_qty           decimal(18,6),
    from_location_id    uuid,
    method              varchar(10) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    report_seq          int,                                        -- 백플러시: 실적 보고 회차
    inventory_txn_id    uuid NOT NULL,
    genealogy_id        uuid,
    confirmed_warnings  json NOT NULL DEFAULT '[]',       -- 확인한 경고 코드 목록
    reversed            boolean NOT NULL DEFAULT false,
    reversal_txn_id     uuid,
    reversed_at         datetime(6),
    reversed_by         uuid,
    client_request_id   varchar(64) CHARACTER SET ascii COLLATE ascii_bin,
    created_at          datetime(6) NOT NULL DEFAULT current_timestamp(6),
    created_by          uuid NOT NULL,
    CONSTRAINT ck_material_consumption_method CHECK (method IN ('SCAN','BACKFLUSH')),
    CONSTRAINT ck_material_consumption_qty CHECK (qty > 0),
    CONSTRAINT ck_material_consumption_self CHECK (target_lot_id <> material_lot_id),
    CONSTRAINT ck_material_consumption_rev CHECK (
        (reversed AND reversal_txn_id IS NOT NULL AND reversed_at IS NOT NULL) OR
        (NOT reversed AND reversal_txn_id IS NULL)),
    CONSTRAINT fk_material_consumption_op_record_id FOREIGN KEY (op_record_id) REFERENCES wip_op_record(id),
    CONSTRAINT fk_material_consumption_wo_id FOREIGN KEY (wo_id) REFERENCES work_order(id),
    CONSTRAINT fk_material_consumption_wo_material_id FOREIGN KEY (wo_material_id) REFERENCES wo_material(id),
    CONSTRAINT fk_material_consumption_target_lot_id FOREIGN KEY (target_lot_id) REFERENCES lot(id),
    CONSTRAINT fk_material_consumption_material_lot_id FOREIGN KEY (material_lot_id) REFERENCES lot(id),
    CONSTRAINT fk_material_consumption_item_id FOREIGN KEY (item_id) REFERENCES item(id),
    CONSTRAINT fk_material_consumption_base_unit_id FOREIGN KEY (base_unit_id) REFERENCES unit(id),
    CONSTRAINT fk_material_consumption_input_unit_id FOREIGN KEY (input_unit_id) REFERENCES unit(id),
    CONSTRAINT fk_material_consumption_from_location_id FOREIGN KEY (from_location_id) REFERENCES location(id),
    CONSTRAINT fk_material_consumption_inventory_txn_id FOREIGN KEY (inventory_txn_id) REFERENCES inventory_txn(id),
    CONSTRAINT fk_material_consumption_genealogy_id FOREIGN KEY (genealogy_id) REFERENCES lot_genealogy(id),
    CONSTRAINT fk_material_consumption_reversal_txn_id FOREIGN KEY (reversal_txn_id) REFERENCES inventory_txn(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_material_consumption_op ON material_consumption (op_record_id);
CREATE INDEX ix_material_consumption_mat ON material_consumption (material_lot_id);
CREATE INDEX ix_material_consumption_wm ON material_consumption (wo_material_id);
CREATE INDEX ix_material_consumption_wo ON material_consumption (tenant_id, wo_id, created_at);

-- ===== 불량 기록 =====
CREATE TABLE defect_record (
    id                uuid        PRIMARY KEY,
    tenant_id         uuid NOT NULL,
    site_id           uuid NOT NULL,
    op_record_id      uuid NOT NULL,
    wo_id             uuid NOT NULL,
    wo_op_id          uuid NOT NULL,
    lot_id            uuid NOT NULL,        -- 불량이 난 공정 LOT
    defect_code_id    uuid NOT NULL,
    qty               decimal(18,6) NOT NULL,                           -- 기준 단위
    input_unit_id      uuid,
    input_qty         decimal(18,6),
    handling          varchar(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    child_lot_id      uuid,                 -- SPLIT_HOLD 시 분할된 불량 LOT
    report_seq        int NOT NULL,
    reversed          boolean NOT NULL DEFAULT false,
    reversed_at       datetime(6),
    reversed_by       uuid,
    created_at        datetime(6) NOT NULL DEFAULT current_timestamp(6),
    created_by        uuid NOT NULL,
    CONSTRAINT ck_defect_record_handling CHECK (handling IN ('SPLIT_HOLD','RECORD_ONLY')),
    CONSTRAINT ck_defect_record_child CHECK (
        (handling = 'SPLIT_HOLD' AND child_lot_id IS NOT NULL) OR
        (handling = 'RECORD_ONLY' AND child_lot_id IS NULL)),
    CONSTRAINT ck_defect_record_qty CHECK (qty > 0),
    CONSTRAINT fk_defect_record_op_record_id FOREIGN KEY (op_record_id) REFERENCES wip_op_record(id),
    CONSTRAINT fk_defect_record_wo_id FOREIGN KEY (wo_id) REFERENCES work_order(id),
    CONSTRAINT fk_defect_record_wo_op_id FOREIGN KEY (wo_op_id) REFERENCES wo_operation(id),
    CONSTRAINT fk_defect_record_lot_id FOREIGN KEY (lot_id) REFERENCES lot(id),
    CONSTRAINT fk_defect_record_defect_code_id FOREIGN KEY (defect_code_id) REFERENCES defect_code(id),
    CONSTRAINT fk_defect_record_input_unit_id FOREIGN KEY (input_unit_id) REFERENCES unit(id),
    CONSTRAINT fk_defect_record_child_lot_id FOREIGN KEY (child_lot_id) REFERENCES lot(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_defect_record_op ON defect_record (op_record_id);
CREATE INDEX ix_defect_record_code ON defect_record (tenant_id, site_id, defect_code_id, created_at);
CREATE INDEX ix_defect_record_wo ON defect_record (tenant_id, wo_id);
CREATE INDEX ix_defect_record_child ON defect_record (child_lot_id);
```

> `material_consumption`, `defect_record`는 불변 이력 테이블이다(updated_*·version 없음). 예외로 취소 표시(`reversed`, `reversal_txn_id`, `reversed_at/by`)만 한 번 UPDATE한다. `wip_op_record`는 부분 실적 누적이 있어 공통 컬럼(updated_*·version)을 가진다.

---

## 15. 테스트 시나리오

| ID | 시나리오 | 기대 결과 |
|---|---|---|
| TS-PRD-01 | `wip_lot_create_on = START`, 지시(RELEASED)에서 첫 작업 시작 | 공정 LOT 생성(PROCESS·AVAILABLE·RUNNING), `wip_op_record` RUNNING, 지시 IN_PROGRESS, `LotCreated`·`WipOperationStarted`, 재고 트랜잭션 0건 |
| TS-PRD-02 | `wip_lot_create_on = RELEASE`, 지시 확정 | `WorkOrderReleased` 구독으로 공정 LOT 생성(QUEUED), 같은 이벤트 재수신 시 추가 생성 없음 |
| TS-PRD-03 | PER_QTY(lot_size 100), 지시 250 | 공정 LOT 3개(100, 100, 50) |
| TS-PRD-04 | 공정 LOT 합계가 지시 × (1 + 허용률) 초과 생성 | PRD-E006 |
| TS-PRD-05 | 3공정 라우팅: 시작 → 실적 → 다음 공정 반복 | 같은 LOT ID 유지, `wip_op_record` 3건, 마지막 공정에서 PRD 트랜잭션·STOCK |
| TS-PRD-06 | 다른 공정에서 공정 LOT 작업 시작 | PRD-E008 |
| TS-PRD-07 | `enforce_op_sequence = false`, 뒤 공정 스캔 | 409 PRD-E007 → 확인 시 이동·시작, `ext.skipped_op_seq` |
| TS-PRD-08 | 작업 중인 LOT 다시 시작 | PRD-E016 |
| TS-PRD-09 | 보류(ON_HOLD) 공정 LOT 작업 시작 | LOT-E009 |
| TS-PRD-10 | 지시 보류 중 투입·실적 | PRD-E012 |
| TS-PRD-11 | 보류 자재 LOT 스캔 투입 | LOT-E009 |
| TS-PRD-12 | BOM 외 품목 투입 | PRD-E003 |
| TS-PRD-13 | 공정 20 지정 자재를 공정 10에서 투입 | PRD-E005 |
| TS-PRD-14 | 유효기간 지난 LOT 투입(BLOCK) | LOT-E005 |
| TS-PRD-15 | FIFO 위반 투입 (WARN / BLOCK) | 409 경고 후 확인 시 진행·`confirmed_warnings` 기록 / PRD-E004 |
| TS-PRD-16 | `require_issue_before_consume = true`, 창고에 있는 LOT 투입 | PRD-E019 |
| TS-PRD-17 | 두 단말이 같은 자재 LOT 잔량을 동시에 전량 투입 | 하나만 성공, 다른 하나 PRD-E006 또는 PLT-E014 |
| TS-PRD-18 | 같은 `client_request_id`로 투입 2회 | 투입 1건, 두 번째는 같은 응답 |
| TS-PRD-19 | 정상 스캔 투입, 자재 LOT 잔량 0 | CON 트랜잭션, 자재 LOT CONSUMED, CONSUME 계보, `wo_material.consumed_qty` 증가, `MaterialConsumed` |
| TS-PRD-20 | 공정 단위 실적: 사출 1 SHOT = 4 EA, 250 SHOT | `good_qty = 1000 EA`, `op_good_qty = 250` |
| TS-PRD-21 | 공정 20에서 불량 2개, SPLIT_HOLD | 자식 LOT(ON_HOLD) 생성, SPLIT 계보, 원 LOT qty 감소, `defect_record.child_lot_id` |
| TS-PRD-22 | 불량 RECORD_ONLY, 시작 100, 양품 97 불량 3 완료 | `defect_record` 1건, 다음 공정 LOT qty 97 |
| TS-PRD-23 | 공정 20이 NEW_LOT 정책 | 새 LOT 생성, TRANSFORM 계보, 원 LOT CONSUMED, `output_lot_id` |
| TS-PRD-24 | 부분 실적 40 + 50 → 완료 10 | `report_count = 3`, 누적 100, 완료 시에만 다음 공정 이동·`qcRequired` 판단 |
| TS-PRD-25 | 누적이 시작 수량 × (1 + 허용률) 초과 | PRD-E006, 저장 없음 |
| TS-PRD-26 | 백플러시 실적 시 현장 재고 부족(음수 불허) | PRD-E013, 실적·투입·불량 전체 롤백 |
| TS-PRD-27 | 백플러시 정수 단위: 볼트 0.31 EA/개, 양품 118 불량 2 | 차감 38 EA(37.2 올림), FIFO 순 LOT 두 개에 나눠 차감 |
| TS-PRD-28 | 입고점 완료, `qc_on_production = true` | STOCK·PENDING_QC, PRD 트랜잭션(+), `ProductionReceived` |
| TS-PRD-29 | 입고 위치 미지정(공정·품목 모두 없음) | PRD-E014, 롤백 |
| TS-PRD-30 | 입고점 양품 누적으로 지시 수량 도달 | `applyProgress` → 지시 COMPLETED(자동) |
| TS-PRD-31 | 실적 취소 후 재등록 | 역트랜잭션 생성, 계보 reversed, 자재 LOT 잔량·상태 원복, LOT 이 공정 QUEUED·qty = in_qty, `ProductionReportReversed` |
| TS-PRD-32 | 뒤 공정 실적이 있는 공정 실적 취소 | PRD-E017 (`blockingOpRecords`) |
| TS-PRD-33 | 생산입고 후 출하·투입된 LOT의 실적 취소 | PRD-E017 (`RECEIPT_USED`) |
| TS-PRD-34 | SPLIT_HOLD 자식 LOT이 QC 폐기된 뒤 취소 | PRD-E017 (`DEFECT_LOT_DISPOSED`) |
| TS-PRD-35 | 마감 지시의 실적 취소 | PRD-E018 |
| TS-PRD-36 | 완료 지시의 실적 취소로 미달 | 지시 IN_PROGRESS 복귀 |
| TS-PRD-37 | OPERATOR가 실적 취소 | PLT-E002 |
| TS-PRD-38 | 일시정지 → 재개 → 완료 | `pause_log` 1구간, `pause_minutes` 누적, 정지 중 완료 시 구간 자동 종료 |
| TS-PRD-39 | FIRST_REPORT 간이 모드 | 한 요청으로 LOT 생성·시작·실적, 백플러시만 |
| TS-PRD-40 | 다른 테넌트 실적 조회 | 저장소 기반 클래스가 `tenant_id` 조건을 붙여 0건 |
| TS-PRD-41 | E2E: 입고 → 수입검사 → 불출 → 시작 → 투입 → 실적 → 생산입고 → 추적 | 역추적으로 제품 LOT → 자재 LOT·공급사 LOT까지 표시, 정합성 배치 불일치 0건 |
| TS-PRD-42 | AREA만 지정된 공정에서 그 AREA 소속 라인의 설비 스캔 후 시작 | 시작 성공. `wip_op_record`에 `area_id`·`work_center_id`(설비 라인)·`equipment_id` 확정, `WipOperationStarted`에 `areaId`·`workCenterId` |
| TS-PRD-43 | 허용 설비 E1·E2 공정에서 E3 스캔 | PRD-E009 |
| TS-PRD-44 | 라인 L1 지정 공정에서 L2 소속 설비 스캔 | PRD-E009 |
| TS-PRD-45 | 보고 시 설비를 같은 범위의 다른 설비로 변경 | 검증 통과, `equipment_id` 갱신 (`area_id`·`work_center_id`는 설비 소속에 맞춰 재설정) |
| TS-PRD-46 | 주조 공정 공정 단위 KG, 나사 `item_unit` KG = 40, 28.3 KG 보고(계수 수정 없음) | `good_qty = 1132 EA`, `op_good_qty = 28.3`, 응답 `conversion.source = ITEM`, `perUnit` 25 g |
| TS-PRD-47 | 같은 LOT 다음 보고에서 `unitFactor` 1 KG = 38 EA, 19 KG | `lot_unit_measure` 저장, `good_qty` 누적 +722 EA, 응답 `source = LOT`, 이전 보고 수량 불변, 감사로그 |
| TS-PRD-48 | `prd.allow_unit_factor_edit = false`에서 `unitFactor` 전달 | PRD-E022, 저장·환산 없음 |

---

## 16. 미결 사항

| ID | 내용 | 영향 | 현재안 |
|---|---|---|---|
| OI-PRD-01 | 부분 실적 1건 단위 취소 | 취소 단위, ERP 송신 | 1차 공정 실적 단위, 2차 보고 회차 단위 |
| OI-PRD-02 | 작업자 여러 명 동시 작업 시 수량·시간 분배 | `worker_ids` → `wip_op_worker` | 2차에 PRD 소유 테이블 추가 |
| OI-PRD-03 | LOT 서비스 추가 메서드(`setOpState`, `reverseLinks`, `revertSplit`, `voidUnused`, `moveToOperation`의 수량·역분개 옵션) | SPEC-LOT 인터페이스 | LOT 문서와 이름 확정 |
| OI-PRD-04 | 확정 해제·취소된 지시의 미사용 공정 LOT 종료 상태(현재 상태 코드에 "무효" 없음) | `lot.status` | `voidUnused`가 qty 0 + CONSUMED + 사유 `VOID`로 종료. LOT 문서에서 확정 |
| OI-PRD-05 | 라인 현장 로케이션 정의(라인 ↔ 로케이션 연결) | PRD-E019, 백플러시, 선입선출 범위 | MD에 작업장별 현장 로케이션 연결 요청(OI-WO-02와 같음) |
| OI-PRD-06 | 재작업 지시에서 ON_HOLD 재작업 LOT 투입 | PRD-F03 상태 검증 | 예외 두지 않음. QC·LOT에서 가용 해제 후 투입(OI-WO-01) |
| OI-PRD-07 | 설비 하나에 여러 LOT 동시 RUNNING 허용 여부 | 설비 연동, OEE | 1차 허용(제약 없음), 2차 설정 `prd.equipment_single_run` |
| OI-PRD-08 | 실적 취소 시 스캔 투입은 남기고 실적만 취소하는 옵션 | 현장 재투입 수고 | 1차 모두 취소 |

---

## 17. 변경 이력

| 버전 | 날짜 | 내용 |
|---|---|---|
| v1.0 | 2026-12-03 | 통합본 작성. SPEC-LOT-001 v0.1의 공정 LOT 실행(LOT-F08~F13), 처리 의사코드, DDL(wip_op_record, material_consumption, defect_record), 테스트를 PRD 파트(PRD-F01~F07)로 옮김. 오류 코드 LOT-E0xx → PRD-E0xx 재배정, 작업자 기록 `worker_ids` 결정, 일시정지 시각 기록 추가 |
| v1.1 | 2026-12-03 | DDL(§14)를 MariaDB 10.11 기준으로 변환해 실제 실행 검증 (FK 별도 선언, 조건부·NULL 유일 키는 생성 열, 불변 트리거 분리). PostgreSQL 전용 구문 제거 |
| v1.2 | 2026-12-07 | 라우팅 공정 수행 범위를 AREA 필수·라인·설비 선택으로 변경(D-MD-07) 반영. 설비 기준 작업 시작 시 공정·AREA·라인·설비 확정, wip_op_record.area_id·work_center_id 추가, prd.require_equipment 기본 true |
| v1.3 | 2026-12-07 | 용어 변경: 단위 약어 uom을 unit으로 통일(테이블 unit·item_unit·unit_dimension·lot_unit_measure, 컬럼 *_unit_id·unit_code, UnitService, 파트 코드 UNIT, URL /api/v1/unit) |
| v1.4 | 2026-12-07 | 실적 보고(PRD-F04)에 환산 계수 수정 입력(unitFactor)·응답(conversion)·설정 prd.allow_unit_factor_edit·PRD-E022 추가(D-PRD-08), T-PRD-03 화면 설명, TS-PRD-46~48. 스키마 변경 없음. |
