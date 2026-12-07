# SPEC-WO 작업지시 운영명세서

| 항목 | 내용 |
|---|---|
| 문서 ID | SPEC-WO |
| 버전 | v1.4 |
| 작성일 | 2026-12-03 |
| 상위 문서 | [03 전체 운영명세서](../03_전체명세/03_전체_운영명세서.md) |
| 관련 FLOW | [FLOW-WO 작업지시 처리흐름](../04_처리흐름/FLOW-WO_작업지시.md) |
| 관련 파트 | [SPEC-MD](./SPEC-MD_기준정보.md) · [SPEC-UNIT](./SPEC-UNIT_단위.md) · [SPEC-LOT](./SPEC-LOT_LOT추적.md) · [SPEC-INV](./SPEC-INV_재고출하.md) · [SPEC-PRD](./SPEC-PRD_생산실적.md) · [SPEC-QC](./SPEC-QC_품질검사.md) · [SPEC-IF](./SPEC-IF_연동출력.md) |
| 대상 독자 | 생산관리 담당, 기획, DB 설계, 백엔드·프런트엔드 개발 |

> 이 문서는 전체 운영명세서(SPEC-ALL)를 따른다. 충돌하면 SPEC-ALL이 우선한다.
> 수량은 모두 **품목 기준 단위**로 저장한다(SPEC-UNIT). 시각은 UTC, 업무 일자는 사이트 현지 날짜.

---

## 1. 목적과 범위

### 1.1 목적
- 무엇을, 얼마나, 언제, 어느 라인에서 만들지 정하는 **작업지시**의 생성부터 마감까지를 정의한다.
- 작업지시 확정 시 BOM·라우팅을 **스냅샷**으로 복사해, 이후 기준정보가 바뀌어도 진행 중인 작업이 흔들리지 않게 한다.
- 자재 소요량을 계산하고, 창고에 **자재 요청(불출 요청)**을 보내며, 불출 결과를 이벤트로 받아 반영한다.
- 생산실적(PRD)이 작업지시 진척과 상태를 갱신할 수 있도록 **진척 서비스**를 제공한다.

### 1.2 포함 기능

| 기능 ID | 기능 | 단계 | 비고 |
|---|---|---|---|
| WO-F01 | 작업지시 생성 (수동·엑셀·ERP·재작업) | C | 엑셀은 IF-F01, ERP는 IF-F03이 호출 |
| WO-F02 | 작업지시 수정·취소 | C | 상태별 수정 가능 항목 제한 |
| WO-F03 | 작업지시 확정 (스냅샷·소요량·재고 부족 경고) · 확정 해제 | C | 부족 반제품은 "작업지시 만들기"로 바로 이동(편의, §8 WO-F03 끝). 결품 사전 표시 화면은 S |
| WO-F04 | 배정 (라인·설비·작업자) | C | 끌어서 순서 조정은 S |
| WO-F05 | 자재 요청 생성·취소, 불출 반영 | C | 불출 반영은 `StockMoved` 구독 |
| WO-F06 | 보류·재개 | C | |
| WO-F07 | 완료·완료 취소·마감 | C | 자동 완료 포함 |
| WO-F08 | 작업지시서·런카드 출력 데이터 | C | 출력 자체는 IF-F05 |
| WO-F09 | 현장 작업 목록 | C | 현장 단말 T-WO-01 |
| (확장) | 생산계획 → 작업지시 전환 | S | 계획 모듈이 WO-F01 호출 |
| (확장) | 작업 순서 끌어서 조정, 결품 사전 경고 화면 | S | `priority`, 소요량 조회 API 재사용 |
| (확장) | 부족 반제품 작업지시 자동 생성·상하위 지시 연결(다단계 전개) | 범위 밖 | MRP 영역(OI-WO-08) |
| (확장) | 대체 자재 | S | `wo_material.ext`, PRD 검증 체인 |
| (확장) | 자동 스케줄링(APS) | A | `plan_start_date`·`equipment_id` 갱신 API 재사용 |

### 1.3 제외 항목

| 제외 | 담당 |
|---|---|
| 실제 불출(재고 이동) | INV-F03 |
| 공정 LOT 생성, 작업 시작, 투입, 실적 | PRD |
| 라벨·문서 렌더링과 프린터 전송 | IF-F05 |
| ERP 파일·API 해석 | IF-F03 (해석 후 WO-F01 호출) |
| BOM·라우팅 마스터 관리 | MD-F03·F05 |
| 원가, 생산계획(MPS·MRP) | 범위 밖 / 확장 |

---

## 2. 용어

| 용어 | 정의 |
|---|---|
| 작업지시 (WO) | 한 품목을 정해진 수량만큼 만들라는 지시. 번호 `WO-YYMMDD-nnn` |
| 확정 (Release) | 작업지시를 현장에 내보내는 처리. 이 시점에 스냅샷과 소요량이 정해진다 |
| 확정 해제 | 아직 작업이 시작되지 않은 확정 지시를 계획 상태로 되돌리는 것 |
| 스냅샷 | 확정 시점의 BOM 라인·라우팅 공정을 작업지시 전용 테이블(`wo_material`, `wo_operation`)로 복사한 것 |
| 소요량 | 지시 수량 × BOM 소요량 × (1 + 로스율)을 자재 기준 단위로 바꾼 값. 정수 단위는 올림 |
| 자재 요청 | 작업에 필요한 자재를 창고에 불출해 달라는 요청. 번호 `MRYYMMDD-nnn` |
| 불출 | 창고에서 현장 로케이션으로 자재를 옮기는 것(INV-F03, 재고 이동 MOV) |
| 입고점 공정 | 완료되면 생산입고(PRD-F05)가 일어나는 공정. 마지막 공정은 항상 입고점 |
| 진척 | 공정별·지시별 양품·불량 누적 수량 |
| 초과 생산 허용률 | 지시 수량보다 더 만들 수 있는 비율. 확정 시 지시에 고정(스냅샷) |
| 재작업 지시 | 품질 불합격 처리(REWORK) 결과로 만들어지는 작업지시. `source = REWORK` |
| 현장 작업 목록 | 라인 단말에 보이는 확정·진행 작업지시 목록 |
| 런카드 | 작업지시·공정 순서·LOT 번호를 담아 제품과 함께 이동하는 작업표 |

---

## 3. 설계 원칙

| ID | 원칙 | 이유 |
|---|---|---|
| P-WO-01 | 작업지시는 **확정 시점**에 BOM·라우팅을 스냅샷으로 복사하고, 이후 실적·투입은 스냅샷만 본다 | 기준정보 변경이 진행 중 작업에 영향을 주지 않게 함 |
| P-WO-02 | 생성 경로(수동·엑셀·ERP·재작업)는 모두 **같은 서비스(WO-F01)**를 거친다 | 검증 규칙 한 곳 |
| P-WO-03 | 상태 전이는 `WorkOrderStateMachine` 한 곳에서만 검증하고, 모든 전이는 `wo_status_history`에 남긴다 | SPEC-ALL §4.7 |
| P-WO-04 | WO는 PRD를 **호출하지 않는다**. WO → PRD 방향의 반응(확정 시 공정 LOT 생성 등)은 이벤트로 연결한다 | SPEC-ALL §2.2 단방향 호출 |
| P-WO-05 | 진척 수량은 **PRD만** `WoService.applyProgress`·`revertProgress`로 바꾼다. 화면에서 직접 수정하지 않는다 | 실적과 진척 불일치 방지 |
| P-WO-06 | 자재 요청의 이행 수량은 **INV의 `StockMoved` 이벤트**로만 갱신한다 | 재고 변경은 INV 한 곳 |
| P-WO-07 | 소요량 계산은 UNIT의 `RequirementCalculator`를 쓴다. WO가 자체 공식으로 계산하지 않는다 | 단위·반올림 규칙 일원화 |
| P-WO-08 | 마감(CLOSED)된 지시는 실적·투입·취소 모두 바꿀 수 없다 | 원가·ERP 마감과 일치 |

---

## 4. 데이터 모델

### 4.1 관계도

```mermaid
erDiagram
    ITEM ||--o{ WORK_ORDER : "생산 품목"
    WORK_CENTER ||--o{ WORK_ORDER : "라인"
    BOM_HEADER ||--o{ WORK_ORDER : "사용 BOM 버전"
    ROUTING ||--o{ WORK_ORDER : "사용 라우팅 버전"
    WORK_ORDER ||--o{ WORK_ORDER : "재작업 원지시"
    WORK_ORDER ||--o{ WO_OPERATION : "공정 스냅샷"
    WO_OPERATION ||--o{ WO_OP_EQUIPMENT : "허용 설비 스냅샷"
    EQUIPMENT ||--o{ WO_OP_EQUIPMENT : "설비"
    WORK_CENTER ||--o{ WO_OPERATION : "AREA·라인"
    WORK_ORDER ||--o{ WO_MATERIAL : "자재 스냅샷"
    WORK_ORDER ||--o{ WO_STATUS_HISTORY : "상태 이력"
    WORK_ORDER ||--o{ MATERIAL_REQUEST : "자재 요청"
    MATERIAL_REQUEST ||--o{ MATERIAL_REQUEST_LINE : "요청 행"
    WO_MATERIAL ||--o{ MATERIAL_REQUEST_LINE : "요청 대상 자재"
    ROUTING_OPERATION ||--o{ WO_OPERATION : "복사 원본"
    BOM_LINE ||--o{ WO_MATERIAL : "복사 원본"
    LOT ||--o{ WORK_ORDER : "재작업 대상 LOT"
    LOCATION ||--o{ MATERIAL_REQUEST : "도착 위치"
```

### 4.2 테이블 설명

| 테이블 | 이름 | 설명 | 주요 컬럼 |
|---|---|---|---|
| `work_order` | 작업지시 | 지시 헤더. 품목·수량·일정·라인(선택)·사용 버전·상태·진척 합계 | `wo_no`, `item_id`, `plan_qty`, `base_unit_id`, `status`, `source`, `bom_header_id`, `routing_id`, `over_production_rate`, `good_qty`, `defect_qty` |
| `wo_operation` | 작업지시 공정 | 확정 시 `routing_operation`을 복사한 공정 목록. LOT 정책·입고점·검사 여부 포함 | `op_seq`, `operation_id`, `area_id`(필수), `work_center_id`(라인, 선택), `equipment_id`(배정, 선택), `lot_policy`, `is_receipt_point`, `qc_required`, `op_unit_id`, `status`, `in_qty`, `good_qty`, `defect_qty` |
| `wo_op_equipment` | 작업지시 공정 허용 설비 | 확정 시 `routing_op_equipment`를 복사한 스냅샷. 없으면 공정 범위 안 모든 활성 설비 허용 | `wo_op_id`, `equipment_id`, `is_default` |
| `wo_material` | 작업지시 자재 | 확정 시 `bom_line`을 복사하고 소요량을 계산한 자재 목록 | `item_id`, `qty_per`, `unit_id`, `loss_rate`, `op_seq`, `consumption_method`, `required_qty`, `requested_qty`, `issued_qty`, `consumed_qty` |
| `wo_status_history` | 상태 이력 | 모든 상태 전이(불변) | `from_status`, `to_status`, `reason_code`, `memo` |
| `material_request` | 자재 요청 | 불출 요청 헤더 | `mr_no`, `wo_id`, `to_location_id`, `status` |
| `material_request_line` | 자재 요청 행 | 자재별 요청·이행 수량 | `wo_material_id`, `item_id`, `requested_qty`, `fulfilled_qty`, `cancelled_qty` |

### 4.3 수량 컬럼의 의미

| 컬럼 | 의미 | 바꾸는 주체 |
|---|---|---|
| `work_order.plan_qty` | 지시 수량(생산 품목 기준 단위) | WO-F01·F02 |
| `work_order.good_qty` | **입고점 공정**의 양품 누적 = 생산 완료 수량 | PRD → `applyProgress` |
| `work_order.defect_qty` | 모든 공정 불량 합계 | PRD → `applyProgress` |
| `wo_operation.in_qty` | 이 공정에서 작업을 시작한 수량 합계(LOT 투입 가능 수량 합) | PRD → `markInProgress` |
| `wo_operation.good_qty` / `defect_qty` | 공정별 양품·불량 누적 | PRD → `applyProgress` |
| `wo_material.required_qty` | 소요량(자재 기준 단위) | WO-F03, 확정 후 수량 변경 시 재계산 |
| `wo_material.requested_qty` | 자재 요청 누적(취소분 제외) | WO-F05 |
| `wo_material.issued_qty` | 불출 완료 누적 | `StockMoved` 구독 |
| `wo_material.consumed_qty` | 실제 투입 누적(스캔+백플러시, 취소분 차감) | PRD → `applyConsumption` |

---

## 5. 상태 모델

### 5.1 작업지시 상태 (`work_order.status`)

```mermaid
stateDiagram-v2
    [*] --> PLANNED: 생성
    PLANNED --> RELEASED: 확정
    RELEASED --> PLANNED: 확정 해제
    RELEASED --> IN_PROGRESS: 첫 작업 시작 (PRD)
    IN_PROGRESS --> COMPLETED: 목표 도달 자동 또는 수동 완료
    COMPLETED --> IN_PROGRESS: 완료 취소 또는 실적 취소로 미달
    COMPLETED --> CLOSED: 마감
    RELEASED --> ON_HOLD: 보류
    IN_PROGRESS --> ON_HOLD: 보류
    ON_HOLD --> RELEASED: 재개 (보류 전 상태)
    ON_HOLD --> IN_PROGRESS: 재개 (보류 전 상태)
    PLANNED --> CANCELLED: 취소
    RELEASED --> CANCELLED: 취소 (작업 기록 없음)
    ON_HOLD --> CANCELLED: 취소 (작업 기록 없음)
    CLOSED --> [*]
    CANCELLED --> [*]
```

| 전이 | 기능 | 조건 | 실패 코드 |
|---|---|---|---|
| (생성) → PLANNED | WO-F01 | 품목·수량·일정·라인 검증 통과 | WO-E002~E006, E009 |
| PLANNED → RELEASED | WO-F03 | 승인 BOM·라우팅 존재, 스냅샷 생성 성공, 재고 부족 시 설정에 따라 경고 확인 또는 차단 | WO-E003, E004, E010, E019 |
| RELEASED → PLANNED | WO-F03 확정 해제 | 모든 `wo_operation.status = WAITING`, 불출·투입 수량 0, 설정 `wo.allow_unrelease = true` | WO-E007 |
| RELEASED → IN_PROGRESS | PRD → `markInProgress` | 첫 작업 시작 | (PRD 쪽 PRD-E012) |
| IN_PROGRESS → COMPLETED (자동) | PRD → `applyProgress` | `wo.auto_complete = true`, `good_qty ≥ plan_qty`, 이 지시의 공정 단계 가용 LOT 0건 | – |
| IN_PROGRESS → COMPLETED (수동) | WO-F07 | 작업 중(RUNNING) LOT 0건. 남은 대기 LOT·미달 수량은 경고 확인 | WO-E015 |
| COMPLETED → IN_PROGRESS | WO-F07 완료 취소, PRD → `revertProgress` | 마감 전 | WO-E001 |
| COMPLETED → CLOSED | WO-F07 마감 | 공정 단계 가용 LOT 0건, 미이행 자재 요청은 자동 취소, 현장 잔량은 설정에 따라 경고·차단 | WO-E015, E017 |
| RELEASED·IN_PROGRESS → ON_HOLD | WO-F06 | 사유 필수 | WO-E001, PLT-E011 |
| ON_HOLD → 이전 상태 | WO-F06 재개 | `hold_from_status`로 복귀 | WO-E001 |
| PLANNED·RELEASED·ON_HOLD → CANCELLED | WO-F02 | 작업 기록 없음(위 확정 해제 조건과 같음), 사유 필수 | WO-E007 |

- 작업 기록 유무는 WO가 소유한 데이터로 판단한다: `wo_operation`이 모두 `WAITING`이고 진척 수량 0, `wo_material.issued_qty = 0`·`consumed_qty = 0`. (PRD는 작업 시작 시 반드시 `markInProgress`를 호출하므로 이 조건으로 충분하다.)
- "공정 단계 가용 LOT"은 LOT 테이블 조회로 판단한다: `lot.wo_id = :wo AND lot.stage = 'PROCESS' AND lot.status = 'AVAILABLE'` (LOT은 WO보다 앞 파트이므로 조회 가능). 불량으로 분할되어 `ON_HOLD`인 공정 LOT은 품질 처리 대상이므로 완료를 막지 않는다.
- `ON_HOLD`에서는 PRD의 작업 시작·투입·실적이 모두 막힌다(PRD-E012). 실적 **취소**는 허용한다(정정은 보류 중에도 필요).
- `CLOSED`, `CANCELLED`는 종료 상태다. 마감 해제는 2차(관리자 승인 + 감사로그)로 미룬다(OI-WO-03).

### 5.2 작업지시 공정 상태 (`wo_operation.status`)

```mermaid
stateDiagram-v2
    [*] --> WAITING: 확정 시 스냅샷
    WAITING --> IN_PROGRESS: 이 공정 첫 작업 시작
    IN_PROGRESS --> COMPLETED: 공정 양품 누적 ≥ 지시 수량 또는 지시 완료
    COMPLETED --> IN_PROGRESS: 실적 취소로 미달 또는 지시 완료 취소
    IN_PROGRESS --> WAITING: 시작 취소로 시작 수량 0
```

| 전이 | 조건 |
|---|---|
| WAITING → IN_PROGRESS | `markInProgress(woId, woOpId, inQty)` 호출 |
| IN_PROGRESS → COMPLETED | `good_qty ≥ work_order.plan_qty`, 또는 지시가 COMPLETED가 될 때 일괄 |
| COMPLETED → IN_PROGRESS | `revertProgress` 후 `good_qty < plan_qty`, 또는 지시 완료 취소 |
| IN_PROGRESS → WAITING | `revertProgress` 후 `in_qty = 0` (작업 시작만 하고 취소) |

### 5.3 자재 요청 상태 (`material_request.status`)

| 값 | 이름 | 의미 | 다음 상태 |
|---|---|---|---|
| REQUESTED | 요청 | 불출 전 | PARTIAL, FULFILLED, CANCELLED |
| PARTIAL | 일부 불출 | 한 행이라도 이행 수량 > 0, 전체 미충족 | FULFILLED, CANCELLED |
| FULFILLED | 불출 완료 | 모든 행 이행 수량 ≥ (요청 − 취소) | (종료) |
| CANCELLED | 취소 | 남은 수량 취소. 이미 불출된 수량은 그대로 기록 | (종료) |

---

## 6. 기능 명세

모든 쓰기 기능은 SPEC-ALL §13 공통 파이프라인(인증 → 테넌트 설정 → 멱등성 → 단위 환산 → 검증 → 잠금 → 처리 → outbox → 커밋)을 따른다. 아래 "처리"는 한 트랜잭션 안의 순서다.

### WO-F01 작업지시 생성

| 구분 | 내용 |
|---|---|
| 단계 | C |
| 호출 | W-WO-01 작업지시 관리(수동), `POST /api/v1/wo/work-orders` · IF-F01 엑셀 업로드(행마다 호출) · IF-F03 ERP 수신 · `QcDispositionDecided` 구독(재작업) · 2차 생산계획 전환 |
| 서비스 | `WoService.create(cmd)` |
| 권한 | `WO_CREATE` (ERP·엑셀은 IF가 호출자 권한으로 실행, 재작업은 시스템 사용자) |
| 입력 | `site_id`(헤더), `item_id`, `plan_qty {value, unit}`, `plan_start_date`, `plan_end_date`, `due_date`(선택), `priority`(1~9, 기본 설정값), `work_center_id`(라인, 선택), `equipment_id`(선택), `bom_header_id`·`routing_id`(선택, 비우면 확정 시 자동 선택), `source`(MANUAL/EXCEL/ERP/REWORK), `erp_order_no`(ERP 필수), `parent_wo_id`·`rework_lot_id`·`rework_disposition_id`(재작업), `memo`, `ext`, `client_request_id` |

**검증 (순서대로)**

| No | 검증 | 실패 |
|---|---|---|
| 1 | 필수값: 품목, 수량, 시작·종료 계획일 (라인·설비는 선택) | PLT-E011 |
| 2 | 품목이 활성이고 생산 품목(유형 SF/FG)이며 이 사이트의 `item_site`가 있음 | WO-E002 |
| 3 | 수량 > 0, 단위 환산 가능(`UnitService.toBase`), 정수 단위면 정수 | WO-E005, UNIT-E001, UNIT-E003 |
| 4 | `plan_start_date ≤ plan_end_date`, `due_date`가 있으면 시작일 이후 | WO-E006 |
| 5 | 라인이 있으면 `work_center`가 활성, 같은 사이트, 유형 LINE. 설비가 있으면 활성이고 그 라인 소속(라인이 없으면 같은 사이트의 활성 설비) | WO-E009 |
| 6 | BOM·라우팅을 지정했다면 같은 품목의 버전(상태 무관, 확정 시 승인 여부 재검사) | WO-E003, WO-E004 |
| 7 | `source = ERP`: `erp_order_no` 필수. 같은 사이트·같은 ERP 오더가 이미 있으면 **갱신으로 전환**(상태 PLANNED일 때만), RELEASED 이후면 오류 | WO-E011 |
| 8 | `source = REWORK`: `rework_lot_id` 필수, LOT 품목 = 지시 품목 | WO-E018 |

**처리**

1. `UnitService.toBase(plan_qty, {itemId})` → 기준 단위 수량. 입력 원본은 `input_unit_id`, `input_qty`로 보관.
2. `NumberingService.next('WORK_ORDER', {siteId, date: 사이트 현지 오늘})` → `wo_no`.
3. `over_production_rate` 초기값: `item_site.over_production_rate`, 없으면 `ConfigService.get('prd.over_production_rate', {site,item})` (기본 0). PLANNED 동안 수정 가능, 확정 시 고정.
4. `work_order` INSERT (status = PLANNED, `base_unit_id` = 품목 기준 단위 스냅샷).
5. `wo_status_history` INSERT (from NULL → PLANNED, reason_code = `CREATE_{source}`).
6. `OutboxService.append(WorkOrderCreated)`.

| 출력 | `id`, `wo_no`, `status`, (ERP 갱신이면) `updated: true` |
|---|---|
| 이벤트 | `WorkOrderCreated` |

> **재작업 생성 규칙** (`QcDispositionDecided` 구독, disposition = REWORK)
> - 품목 = 대상 LOT 품목, 수량 = 처리 수량, 라인 = 원지시(`lot.wo_id`)의 라인(없으면 품목 기본 라인 — MD `item_site`), 계획일 = 오늘.
> - `bom_header_id = NULL`: 확정 시 BOM 대신 **재작업 대상 품목 1줄**(`qty_per = 1`, SCAN)을 `wo_material`에 만든다.
> - 라우팅은 이벤트에 재작업 라우팅이 있으면 그것, 없으면 품목의 승인 라우팅. 생산관리가 PLANNED 상태에서 바꿀 수 있다.
> - 설정 `wo.rework_auto_release = true`이면 같은 트랜잭션에서 WO-F03을 이어서 실행한다(경고는 무시하고 이력에 기록).
> - 중복 방지: `rework_disposition_id`에 UNIQUE 제약. 같은 처리 결정으로 두 번 오면 두 번째는 무시.

### WO-F02 작업지시 수정·취소

| 구분 | 내용 |
|---|---|
| 단계 | C |
| 호출 | W-WO-02 상세, `PATCH /api/v1/wo/work-orders/{id}`, `POST /api/v1/wo/work-orders/{id}/cancel` |
| 권한 | 수정 `WO_UPDATE`, 취소 `WO_CANCEL` |
| 입력 | 수정: 바꿀 항목 + `version`(낙관적 잠금). 취소: `reason_code`, `memo` |

**상태별 수정 가능 항목**

| 항목 | PLANNED | RELEASED | IN_PROGRESS | ON_HOLD | COMPLETED 이후 |
|---|---|---|---|---|---|
| 품목, BOM·라우팅 버전 | O | X (확정 해제 후) | X | X | X |
| 지시 수량 | O | O (설정) | O (설정, ≥ `good_qty`) | O (설정) | X |
| 계획일·납기·우선순위 | O | O | O | O | X |
| 라인·설비 | O | O (WO-F04) | O (WO-F04, 진행 공정 제외) | O | X |
| 초과 생산 허용률 | O | X | X | X | X |
| 메모·확장 속성 | O | O | O | O | O (CLOSED 제외) |

**검증**

| No | 검증 | 실패 |
|---|---|---|
| 1 | `version` 일치 | PLT-E015 |
| 2 | 위 표에서 허용된 항목만 변경 | WO-E008 |
| 3 | 수량 변경: 확정 후는 `wo.allow_qty_change_after_release = true`, 새 수량 ≥ `good_qty`, 새 수량 > 0 | WO-E008, WO-E005 |
| 4 | 취소: 상태 PLANNED·RELEASED·ON_HOLD, 작업 기록 없음(§5.1) | WO-E001, WO-E007 |

**처리 (수정)**
1. 값 변경, `version + 1`.
2. 확정 이후 수량을 바꾸면 `wo_material.required_qty`를 `RequirementCalculator`로 다시 계산한다(요청·불출·투입 수량은 그대로).
3. 확정 이후 변경은 `AuditService.record('WORK_ORDER', id, before, after, reason)`로 남긴다.
4. 확정 이후 변경이면 `WorkOrderStatusChanged`(같은 상태, `changeType = UPDATED`)를 발행해 ERP·현장 목록이 갱신되게 한다.

**처리 (취소)**
1. 진행 중 자재 요청(REQUESTED·PARTIAL)을 모두 취소(WO-F05 취소 로직).
2. status = CANCELLED, `wo_status_history`, `AuditService.record`.
3. `WorkOrderStatusChanged` 발행. (RELEASE 시점에 만든 미사용 공정 LOT은 PRD가 이 이벤트를 받아 정리한다 — SPEC-PRD.)

### WO-F03 작업지시 확정 (스냅샷·소요량) · 확정 해제

| 구분 | 내용 |
|---|---|
| 단계 | C (확정 시 재고 부족 경고 포함. 확정 전 결품 현황 화면은 S) |
| 호출 | W-WO-01·02, `POST /api/v1/wo/work-orders/{id}/release`, `POST /api/v1/wo/work-orders/{id}/unrelease`, 일괄 확정 `POST /api/v1/wo/work-orders/release-batch` |
| 권한 | `WO_RELEASE` |
| 입력 | `id`, `confirmWarnings`(재고 부족 경고 확인), `client_request_id` |

**검증 (확정)**

| No | 검증 | 실패 |
|---|---|---|
| 1 | 상태 PLANNED | WO-E001 |
| 2 | 품목·라인이 여전히 활성 | WO-E002, WO-E009 |
| 3 | BOM: 지정 버전 또는 자동 선택. 조건 = 같은 품목, `status = APPROVED`, 기준일이 유효기간 안. 기준일은 설정 `wo.snapshot_date_basis`(PLAN_START 기본: 계획 시작일 / RELEASE_DATE: 확정일) | WO-E003 |
| 4 | 라우팅: 같은 조건. 공정이 1개 이상 | WO-E004, WO-E019 |
| 5 | 라우팅 공정의 `op_unit_id`가 생산 품목 기준 단위로 환산 가능 | UNIT-E005 |
| 6 | 소요량 계산 성공(모든 BOM 라인의 단위가 자재 기준 단위로 환산됨) | UNIT-E001 |
| 7 | 재고 부족: 자재별 (소요량 − 불출량) > 사이트 가용 재고 합. `wo.block_release_on_shortage = true`면 오류, 아니면 경고(409)로 반환하고 `confirmWarnings = true` 재요청 시 진행 | WO-E010 |

**처리 (확정)**

1. `work_order` 행 잠금(`SELECT … FOR UPDATE`).
2. **공정 스냅샷**: 라우팅의 `routing_operation`을 `op_seq` 순으로 `wo_operation`에 복사.
   - 복사 컬럼: `op_seq`, `operation_id`, `area_id`, `work_center_id`(라우팅 라인, 없으면 NULL), `lot_policy`, `allow_split`, `allow_merge`, `is_receipt_point`, `qc_required`, `op_unit_id`, `receipt_location_id`.
   - 라우팅 공정의 허용 설비(`routing_op_equipment`)는 `wo_op_equipment`로 복사한다(`is_default` 포함). 허용 설비가 없으면 행을 만들지 않는다.
   - `equipment_id`(배정 설비)는 **자동으로 채우지 않는다.** 배정(WO-F04)에서만 정한다. 기본(추천) 설비는 배정 화면의 제안값으로만 쓴다.
   - 지시 헤더에 라인·설비가 있으면 그 공정의 수행 범위 안에 있는 공정에만 `work_center_id`·`equipment_id`를 채운다(라인이 공정 AREA 소속, 설비가 공정 범위 소속인 경우). 범위 밖 공정은 비워 둔다.
   - **마지막 공정은 항상 `is_receipt_point = true`**로 저장한다(BR-WO-05).
   - `receipt_location_id`가 비어 있고 입고점이면 `item_site` 기본 입고 로케이션을 넣는다. 그것도 없으면 NULL로 두고 PRD가 생산입고 때 오류(PRD-E014)를 낸다.
   - status = WAITING, 수량 0.
3. **자재 스냅샷**: 선택한 BOM의 `bom_line`마다 `wo_material` INSERT.
   - 복사 컬럼: `bom_line_id`, `item_id`, `qty_per`, `bom_base_qty`(BOM 헤더 기준 수량), `unit_id`, `loss_rate`, `op_seq`(라인에 공정 지정이 없으면 **첫 공정 `op_seq`**).
   - `consumption_method` = 자재 품목의 `item_site.consumption_method`(없으면 SCAN).
   - `required_qty` = `RequirementCalculator.calc(Quantity(plan_qty, 생산 품목 기준 단위), bomLine, ctx{tenantId, siteId, asOfDate})` → 자재 기준 단위, 정수 단위는 올림(SPEC-UNIT).
   - `base_unit_id` = 자재 기준 단위 스냅샷.
   - 재작업 지시(`bom_header_id IS NULL`, source REWORK): 재작업 품목 1줄(`qty_per = 1`, `required_qty = plan_qty`, SCAN).
4. **재고 부족 확인**: 자재마다 `InventoryQuery.available(itemId, siteId, null, issue_rule)` 합계와 비교. 부족 목록은 응답 `warnings[]`와 `work_order.ext.shortage`(확인 사용자·시각)에 남긴다.
5. `bom_header_id`, `routing_id`(자동 선택 시) 저장, `over_production_rate` 고정.
6. status = RELEASED, `released_at`, `released_by`, `wo_status_history`.
7. 설정 `wo.auto_material_request_on_release = true`면 WO-F05를 같은 트랜잭션에서 실행(남은 소요량 전량, 도착 위치 = 라인 기본 현장 로케이션).
8. `OutboxService.append(WorkOrderReleased)`, `OutboxService.append(WorkOrderStatusChanged)`.

| 출력 | 지시, 공정 목록, 자재 목록(소요량), `warnings[]` |
|---|---|
| 이벤트 | `WorkOrderReleased`(구독: PRD — `prd.wip_lot_create_on = RELEASE`일 때 공정 LOT 생성, IF — 런카드 자동 출력), `WorkOrderStatusChanged`, (자동 요청 시) `MaterialRequested` |

**확정 해제**

| No | 검증·처리 |
|---|---|
| 1 | 상태 RELEASED, 설정 `wo.allow_unrelease = true` (아니면 WO-E001) |
| 2 | 작업 기록 없음(§5.1) — 아니면 WO-E007 |
| 3 | 자재 요청 중 불출 이행이 있으면 WO-E007(먼저 반납 처리). 이행 없는 요청은 자동 취소 |
| 4 | `wo_operation`, `wo_op_equipment`, `wo_material` 스냅샷 삭제(확정 전 상태로 되돌림 — 실적·투입 참조가 없으므로 안전) |
| 5 | status = PLANNED, `released_at/by` NULL, 이력(reason 필수), `WorkOrderStatusChanged` 발행. RELEASE 시점에 만든 공정 LOT은 PRD가 이벤트로 정리 |

> 스냅샷 시점: 이전 업무흐름도(v0.1)는 "지시 생성 시점 BOM 복사"로 그렸으나, v1.0은 **확정 시점 복사**로 정한다. PLANNED 동안은 기준정보 최신 버전을 따라가고, 확정 순간 고정한다. 생성 시 버전을 지정하면 그 버전을 쓴다.

**부족 반제품에서 작업지시 만들기 (편의 기능)**

확정 경고나 소요량 미리보기에서 부족한 자재가 직접 만드는 반제품(SF)이면, 그 자재의 작업지시를 바로 만들러 갈 수 있게 한다. 서버가 지시를 대신 만들지 않는다. 품목과 수량을 채워 주는 화면 기능이다(D-PLN-06).

| No | 내용 |
|---|---|
| 1 | `requirement-preview`의 자재마다 `itemClass`, `canMake`, `suggestedPlanQty`를 돌려준다. |
| 2 | `canMake = true` 조건: 자재 품목 분류가 SF, 이 사이트에 `item_site`가 있고, 기준일에 `MdQuery.effectiveBom`·`MdQuery.effectiveRouting`이 모두 있다. 하나라도 없으면 false(구매 품목이거나 BOM·라우팅 미준비). |
| 3 | `suggestedPlanQty` = `shortage`(자재 기준 단위). `shortage <= 0`이면 없음. |
| 4 | 화면은 `canMake` 자재에 [작업지시 만들기]를 보여 주고, 누르면 W-WO-01 신규 등록을 품목 = 자재, 계획 수량 = `suggestedPlanQty`로 채워 연다. 일정·우선순위 등은 사용자가 정한다. |
| 5 | 저장은 일반 WO-F01(`POST /api/v1/wo/work-orders`)이다. 참고용으로 `ext.requestedForWoId`(부족을 발견한 지시 ID)를 넣을 수 있다. 외래키·자동 전파는 없다(BR-WO-19). |
| 6 | 상위 지시를 확정하는 것과 하위 지시를 만드는 것은 별개 작업이다. 상위 지시가 확정되었는지는 하위 지시에 영향을 주지 않는다. |

### WO-F04 배정 (라인·설비·작업자)

| 구분 | 내용 |
|---|---|
| 단계 | C (끌어서 순서 조정은 S) |
| 호출 | W-WO-05 배정 보드, `POST /api/v1/wo/work-orders/{id}/assign` |
| 권한 | `WO_ASSIGN` |
| 입력 | `work_center_id`(지시 라인), `equipment_id`, `priority`, 공정별 `[{wo_op_id, work_center_id, equipment_id, assigned_worker_ids[]}]`, `version` |

| No | 검증 | 실패 |
|---|---|---|
| 1 | 상태 PLANNED·RELEASED·IN_PROGRESS·ON_HOLD | WO-E001 |
| 2 | 라인·설비가 같은 사이트이고 공정 수행 범위 안: 라인은 공정 `area_id` 소속 LINE(라우팅에 라인이 있으면 그 라인), 설비는 배정 라인 소속(라인이 없으면 공정 AREA 아래 라인 소속)이며 허용 설비 스냅샷(`wo_op_equipment`)이 있으면 그 목록 안 | WO-E009 |
| 3 | 공정 배정 변경은 그 공정이 `WAITING`일 때만(진행 중 공정의 작업장 변경 금지). 설비·작업자는 진행 중에도 변경 가능 | WO-E008 |
| 4 | 작업자(`worker`)가 활성, 같은 사이트 | WO-E009 |

처리: 값 변경 → (확정 이후) 감사로그 → `WorkOrderStatusChanged`(changeType = ASSIGNED) 발행. 현장 작업 목록은 예정작업 매칭 규칙(WO-F09)에 따라 바로 바뀐다. 배정은 수행 범위를 **좁히는 방향**(AREA → 라인 → 설비)으로만 할 수 있다. 범위를 넓히거나 벗어나려면 라우팅 새 리비전이 필요하다.

> 배정은 **계획 정보**다. 실제 작업한 AREA·라인·설비·작업자는 PRD 실적(`wip_op_record.area_id`, `work_center_id`, `equipment_id`, `worker_ids`)에 남는다. 배정을 비워 두면 공정 수행 범위 안의 어느 설비에서든 시작할 수 있고, 배정이 있으면 그 범위 안에서만 시작할 수 있다(PRD-E009).

### WO-F05 자재 요청 생성·취소, 불출 반영

| 구분 | 내용 |
|---|---|
| 단계 | C |
| 호출 | W-WO-04 자재 요청, `POST /api/v1/wo/material-requests`, `POST /api/v1/wo/material-requests/{id}/cancel`, 확정 시 자동(설정), `StockMoved` 구독 |
| 권한 | `WO_MAT_REQUEST` |
| 입력 (생성) | `wo_id`, `to_location_id`(비우면 라인 기본 현장 로케이션), `need_by_at`(선택), `lines[{wo_material_id, qty {value,unit}}]`(비우면 남은 소요량 전량), `confirmWarnings`, `client_request_id` |

**검증 (생성)**

| No | 검증 | 실패 |
|---|---|---|
| 1 | 지시 상태 RELEASED 또는 IN_PROGRESS | WO-E012 (ON_HOLD), WO-E001 (그 밖) |
| 2 | 도착 로케이션이 같은 사이트, 활성 | WO-E020 |
| 3 | 각 행 `wo_material_id`가 이 지시 소속, 수량 > 0, 단위 환산 가능 | WO-E013, UNIT-E001 |
| 4 | 요청 누적(`requested_qty` + 이번) > `required_qty`: 경고(409, 확인 시 진행) | WO-E013 (경고) |
| 5 | 백플러시 자재 포함 여부: 설정 `wo.material_request_include_backflush`(기본 true). false면 기본 목록에서 빠지고 직접 고르면 허용 | – |

**처리 (생성)**
1. `NumberingService.next('MAT_REQUEST', {siteId, date})` → `mr_no`.
2. `material_request` INSERT(status = REQUESTED), 행마다 `material_request_line` INSERT(수량은 자재 기준 단위).
3. `wo_material.requested_qty += 행 수량`.
4. `OutboxService.append(MaterialRequested)` — INV 불출 작업 목록이 구독.

**처리 (취소)**
1. 상태 REQUESTED 또는 PARTIAL만 취소 가능(아니면 WO-E014).
2. 행마다 `cancelled_qty = requested_qty − fulfilled_qty`(음수면 0), `wo_material.requested_qty −= cancelled_qty`.
3. status = CANCELLED. 이미 불출된 수량(`fulfilled_qty`)은 그대로 남는다.
4. `OutboxService.append(MaterialRequestCancelled)` — INV가 불출 작업 목록에서 제거(**기준 문서 §8 추가 이벤트**, OI-WO-05).

**불출 반영 (`StockMoved` 구독)**

| No | 처리 |
|---|---|
| 1 | `IdempotencyService.run('evt:' + eventId, 'WO.onStockMoved', fn)` 으로 중복 제거 |
| 2 | `data.refDocType = 'MAT_REQUEST'`가 아니면 무시 |
| 3 | `material_request` 행 잠금 → 이벤트의 행(`refLineId`)마다 `fulfilled_qty += qty`(역분개 이동이면 `−qty`) |
| 4 | 대응 `wo_material.issued_qty`도 같은 수량만큼 증감 |
| 5 | 헤더 상태 재계산: 모든 행 `fulfilled_qty ≥ requested_qty − cancelled_qty` → FULFILLED, 하나라도 > 0 → PARTIAL, 모두 0 → REQUESTED. 이미 CANCELLED면 상태는 유지하고 수량만 기록 |
| 6 | 초과 불출(요청보다 많이)은 허용하고 그대로 기록한다(현장 반납은 INV-F02) |

### WO-F06 보류·재개

| 구분 | 내용 |
|---|---|
| 단계 | C |
| 호출 | W-WO-01·02, T-WO-02(반장), `POST /api/v1/wo/work-orders/{id}/hold`, `/resume` |
| 권한 | `WO_HOLD` (PLANNER, LEADER) |
| 입력 | `reason_code`(공통코드 `WO_HOLD_REASON`: 설비 고장, 자재 문제, 품질 문제, 계획 변경, 기타), `memo` |

| No | 검증·처리 |
|---|---|
| 1 | 보류: 상태 RELEASED 또는 IN_PROGRESS(아니면 WO-E001), 사유 필수(PLT-E011) |
| 2 | `hold_from_status` = 현재 상태, status = ON_HOLD, 이력, 감사로그 |
| 3 | 재개: 상태 ON_HOLD → `hold_from_status`로 복귀, `hold_from_status = NULL`, 이력(사유 필수), 감사로그 |
| 4 | `WorkOrderStatusChanged` 발행 |

> 보류 중 PRD는 작업 시작·투입·실적을 막는다(PRD-E012). 이미 작업 중(RUNNING)인 LOT은 그대로 두며, 재개 후 실적을 보고한다. 보류는 **지시 단위**이고, LOT 단위 보류는 LOT-F04를 쓴다.

### WO-F07 완료·완료 취소·마감

| 구분 | 내용 |
|---|---|
| 단계 | C |
| 호출 | 자동(PRD `applyProgress`), W-WO-02 `POST /{id}/complete`, `/reopen`, `/close`, 일괄 마감 `POST /api/v1/wo/work-orders/close-batch` |
| 권한 | 완료·완료 취소 `WO_COMPLETE`, 마감 `WO_CLOSE` |
| 입력 | `reason_code`(수동 완료·완료 취소), `memo`, `confirmWarnings` |

**자동 완료** (`applyProgress` 안)
- `wo.auto_complete = true` AND `good_qty ≥ plan_qty` AND 공정 단계 가용 LOT 0건 → COMPLETED, `completed_at/by`(by = 실적 보고자), 모든 `wo_operation` 중 진행 공정 COMPLETED.

**수동 완료**

| No | 검증 | 실패 |
|---|---|---|
| 1 | 상태 IN_PROGRESS (RELEASED에서 실적 없이 완료하려면 취소를 쓴다) | WO-E001 |
| 2 | 작업 중 LOT(`lot.op_state = 'RUNNING'`) 0건 | WO-E015 |
| 3 | 경고(확인 시 진행): 지시 수량 미달, 대기(QUEUED) 공정 LOT 남음 → 남은 LOT은 더 이상 작업 시작할 수 없음 | WO-E016 (경고) |

처리: status = COMPLETED, 이력(사유), 진행 공정 COMPLETED, `WorkOrderStatusChanged`.

**완료 취소 (reopen)**: COMPLETED → IN_PROGRESS. 사유 필수, 이력, 감사로그. 공정 상태는 `good_qty`로 다시 계산.

**마감**

| No | 검증 | 실패 |
|---|---|---|
| 1 | 상태 COMPLETED | WO-E001 |
| 2 | 공정 단계 가용 LOT 0건 | WO-E015 |
| 3 | 현장 잔량: 이 지시로 불출된 자재 중 `issued_qty − consumed_qty > 0`. 설정 `wo.close_lineside_stock_check`가 WARN이면 경고, BLOCK이면 오류, OFF면 무시 | WO-E017 |

처리: 남은 자재 요청 자동 취소 → status = CLOSED, `closed_at/by`, 이력, 감사로그 → `WorkOrderStatusChanged`(IF가 ERP 마감 송신).

> 마감 후에는 PRD의 실적 취소도 막힌다(PRD-E018). 정정이 필요하면 마감 전에 끝낸다.

### WO-F08 작업지시서·런카드 출력 데이터

| 구분 | 내용 |
|---|---|
| 단계 | C |
| 호출 | W-WO-02·T-WO-02 [출력] 버튼 → 화면이 IF 출력 API(`POST /api/v1/if/print-jobs`, IF-F05)를 `refType = WORK_ORDER`로 호출. IF가 `WoQuery.printData(woId, docType)`로 데이터를 가져와 렌더링 |
| 권한 | `WO_PRINT` |
| 데이터 | `docType = WORK_ORDER`: 지시 헤더, 품목, 수량·단위, 일정, 라인·설비, 공정 목록(순서·작업장·검사 여부), 자재 목록(소요량·투입 방식), 바코드(`wo_no`). `docType = RUN_CARD`: 지시 헤더 + 공정 목록 + 공정 LOT 번호(있으면, LOT 테이블 조회) |
| 규칙 | WO는 프린터를 직접 호출하지 않는다(SPEC-ALL §4.10 트랜잭션 안 외부 호출 금지). 확정 시 자동 출력은 IF가 `WorkOrderReleased`를 구독해서 처리한다. LOT 단위 런카드(라벨 겸용)는 IF가 `LotCreated`로 출력한다 |

### WO-F09 현장 작업 목록

| 구분 | 내용 |
|---|---|
| 단계 | C |
| 호출 | T-WO-01, `GET /api/v1/wo/field-work-orders?areaId=&workCenterId=&equipmentId=&date=` |
| 권한 | `WO_VIEW` |
| 대상 | 사이트의 status IN (RELEASED, IN_PROGRESS, ON_HOLD) 지시 중 아래 **예정작업 매칭 규칙**에 맞는 공정. 설비(`equipmentId`)를 주면 그 설비에서 할 수 있는 공정, 라인만 주면 그 라인, AREA만 주면 그 AREA의 공정. ON_HOLD는 회색·잠금 표시 |
| 정렬 | `priority` 오름차순 → `plan_start_date` → `wo_no` |
| 표시 | 지시번호, 품목 코드·이름(작업자 언어), 지시·양품·불량 수량(표시 단위: 첫 공정 `op_unit`), 진척률, 공정별 상태, 다음 작업 공정, 공정 LOT 수(대기·작업 중), 자재 요청 상태 |
| 동작 | 지시 선택 → T-PRD-01 작업 시작 화면으로 이동(지시·공정 전달). 지시 바코드 스캔으로 바로 선택 |
| 성능 | 1초 이내(SPEC-ALL §12 스캔 응답). 인덱스 `ix_wo_field` 사용 |

**예정작업 매칭 규칙** — 설비 E(소속 라인 L, 그 라인의 AREA A)에서 할 수 있는 공정(`wo_operation` o)은 아래 중 **처음으로 해당하는 단계**에서 판정한다.

| 순서 | 조건 | 일치 |
|---|---|---|
| 1 | `o.equipment_id`(배정 설비)가 있음 | E = `o.equipment_id` |
| 2 | `wo_op_equipment`(허용 설비 스냅샷)에 행이 있음 | E가 그 목록에 있음 |
| 3 | `o.work_center_id`(라인)가 있음 | L = `o.work_center_id` |
| 4 | 그 밖(AREA만 지정) | A = `o.area_id` |

- 공정 상태가 `WAITING`·`IN_PROGRESS`이고 지시 상태가 RELEASED·IN_PROGRESS·ON_HOLD인 공정만 대상이다. 앞 공정 진행 여부와 LOT 가용 여부는 PRD가 작업을 시작할 때 검사한다.
- 라인(`workCenterId`)이나 AREA(`areaId`)만 주어지면 그 라인·AREA에 속한 설비를 기준으로 같은 순서로 판정한다.
- 같은 판정을 PRD-F02가 작업 시작 검증으로 다시 쓴다(`WoQuery.scopeMatch(woOpId, equipmentId)`). 설비에서 [시작]을 누르면 공정·AREA·라인·설비가 모두 확정되어 `wip_op_record`에 남는다(PRD-F02).
- 인덱스: `ix_wo_operation_area`, `ix_wo_operation_wc`, `ix_wo_op_equipment_eq`.

---

## 7. 비즈니스 규칙

| ID | 규칙 | 강제 수준 |
|---|---|---|
| BR-WO-01 | 작업지시 번호는 사이트 안에서 유일하다(`WO-YYMMDD-nnn`, 사이트 현지 날짜) | DB 제약 |
| BR-WO-02 | 지시 수량은 생산 품목 기준 단위로 저장하고 입력 원본을 함께 보관한다 | 코어 강제 |
| BR-WO-03 | 확정 시 BOM·라우팅은 **승인(APPROVED)되고 기준일에 유효한 버전**만 쓴다 | 코어 강제 |
| BR-WO-04 | 확정 이후 BOM·라우팅 변경은 진행 중 지시에 영향을 주지 않는다(스냅샷) | 코어 강제 |
| BR-WO-05 | 스냅샷의 마지막 공정은 항상 입고점(`is_receipt_point = true`)이다 | 코어 강제 |
| BR-WO-06 | 소요량 = 지시 수량 ÷ BOM 기준 수량 × 소요량 × (1 + 로스율), 자재 기준 단위로 환산, 정수 단위는 올림 | 코어 강제 (UNIT) |
| BR-WO-07 | 작업 기록이 있는 지시는 취소·확정 해제할 수 없다 | 코어 강제 |
| BR-WO-08 | 보류 중에는 작업 시작·투입·실적을 등록할 수 없다(취소는 허용) | 코어 강제 (PRD가 검사) |
| BR-WO-09 | 입고점 양품 누적이 지시 수량 × (1 + 초과 허용률)을 넘을 수 없다 | 설정(허용률), PRD가 검사 |
| BR-WO-10 | 진척 수량은 PRD 서비스 호출로만 바뀐다 | 코어 강제 |
| BR-WO-11 | 자재 요청 이행 수량은 INV `StockMoved` 이벤트로만 바뀐다 | 코어 강제 |
| BR-WO-12 | 마감된 지시는 어떤 실적·투입·취소도 받지 않는다 | 코어 강제 |
| BR-WO-13 | 모든 상태 전이는 사용자·시각·사유와 함께 `wo_status_history`에 남는다. 보류·재개·취소·완료 취소·마감은 사유 필수 | 코어 강제 |
| BR-WO-14 | 같은 사이트에서 같은 ERP 오더 번호는 하나의 유효한(취소 아닌) 지시만 가진다 | DB 제약 |
| BR-WO-15 | 재작업 지시는 원지시(`parent_wo_id`)와 재작업 LOT을 기록한다. 같은 QC 처리 결정으로 두 번 만들지 않는다 | DB 제약 |
| BR-WO-16 | 재고 부족은 기본 경고, 설정으로 확정 차단 | 설정 |
| BR-WO-17 | 자재 요청 누적이 소요량을 넘으면 경고한다 | 경고 |
| BR-WO-18 | 공정 수행 범위는 AREA(필수) → 라인 → 설비 순으로 좁아진다. 배정은 범위를 좁히는 방향으로만 하고, 현장 작업 시작은 이 범위 안에서만 할 수 있다 | 코어 강제 (PRD가 검사) |
| BR-WO-19 | 부족 자재에서 만드는 작업지시는 일반 작업지시(WO-F01)이며 상위 지시와 연결하는 컬럼·자동 전파(취소·수량 변경)가 없다. 참고용으로 `ext.requestedForWoId`만 남길 수 있다 | 화면·WO-F01 |

---

## 8. 설정 항목

| 키 | 범위 | 기본값 | 설명 |
|---|---|---|---|
| `wo.block_release_on_shortage` | SITE | false | true면 재고 부족 시 확정 차단(WO-E010), false면 경고 후 진행 |
| `wo.snapshot_date_basis` | TENANT | PLAN_START | BOM·라우팅 유효 버전 기준일. PLAN_START(계획 시작일) / RELEASE_DATE(확정일) |
| `wo.allow_unrelease` | SITE | true | 확정 해제 허용 |
| `wo.allow_qty_change_after_release` | SITE | true | 확정 이후 지시 수량 변경 허용(양품 누적 이상) |
| `wo.auto_complete` | SITE | true | 입고점 양품 누적이 지시 수량에 도달하고 공정 LOT이 없으면 자동 완료 |
| `wo.auto_material_request_on_release` | SITE | false | 확정 시 남은 소요량 전량으로 자재 요청 자동 생성 |
| `wo.material_request_include_backflush` | SITE | true | 자재 요청 기본 목록에 백플러시 자재 포함 |
| `wo.close_lineside_stock_check` | SITE | WARN | 마감 시 현장 잔량(불출 − 투입) 확인. OFF / WARN / BLOCK |
| `wo.rework_auto_release` | SITE | false | 재작업 지시 생성 즉시 확정 |
| `wo.default_priority` | TENANT | 5 | 우선순위 기본값(1 높음 ~ 9 낮음) |

> 참조하는 다른 파트 설정: `prd.over_production_rate`(품목·사이트 기본 허용률, `item_site.over_production_rate`가 없을 때), `prd.wip_lot_create_on`(확정 시 공정 LOT 생성 여부 — PRD가 판단).

---

## 9. 권한

| 권한 코드 | 설명 | 기본 부여 역할 |
|---|---|---|
| `WO_VIEW` | 작업지시·현장 작업 목록 조회 | 전 역할 |
| `WO_CREATE` | 작업지시 생성(수동·엑셀) | PLANNER, TENANT_ADMIN |
| `WO_UPDATE` | 작업지시 수정 | PLANNER, TENANT_ADMIN |
| `WO_CANCEL` | 작업지시 취소 | PLANNER, TENANT_ADMIN |
| `WO_RELEASE` | 확정·확정 해제 | PLANNER, TENANT_ADMIN |
| `WO_ASSIGN` | 라인·설비·작업자 배정 | PLANNER, LEADER, TENANT_ADMIN |
| `WO_HOLD` | 보류·재개 | PLANNER, LEADER, TENANT_ADMIN |
| `WO_COMPLETE` | 수동 완료·완료 취소 | PLANNER, LEADER, TENANT_ADMIN |
| `WO_CLOSE` | 마감 | PLANNER, TENANT_ADMIN |
| `WO_MAT_REQUEST` | 자재 요청 생성·취소 | PLANNER, LEADER, WAREHOUSE, TENANT_ADMIN |
| `WO_PRINT` | 작업지시서·런카드 출력 | PLANNER, LEADER, OPERATOR, TENANT_ADMIN |

---

## 10. 화면

| 화면 ID | 이름 | 사용자 | 주요 항목·동작 |
|---|---|---|---|
| W-WO-01 | 작업지시 관리 | 생산관리 | 목록(상태·라인·기간·품목·출처 필터), 신규 등록, 일괄 확정·마감, 엑셀 업로드·다운로드(IF-F01·F02), 상태 색 표시 |
| W-WO-02 | 작업지시 상세 | 생산관리, 반장 | 헤더 편집(상태별 잠금), 공정 스냅샷·진척, 자재 소요량·요청·불출·투입, 상태 이력, 동작 버튼(확정·해제·보류·재개·완료·완료 취소·마감·취소·출력), 소요량 미리보기(PLANNED), 부족 반제품 [작업지시 만들기](품목·수량 채워 W-WO-01 신규 등록으로 이동) |
| W-WO-03 | 작업지시 엑셀 업로드 | 생산관리 | IF-F01 공통 업로드 화면의 WORK_ORDER 템플릿. 행별 검증 결과, 성공 행만 생성 |
| W-WO-04 | 자재 요청 | 생산관리, 반장, 창고 | 지시 선택 → 남은 소요량 기본 채움 → 요청 생성, 요청 목록·이행률·취소 |
| W-WO-05 | 작업 배정 보드 | 생산관리 | 라인별·날짜별 지시 목록, 라인·설비·작업자 배정, 우선순위 변경(끌어서 정렬은 S) |
| T-WO-01 | 현장 작업 목록 | 작업자, 반장 | 라인 단말 기본 화면. 확정·진행 지시를 우선순위 순으로 큰 카드 표시, 지시 바코드 스캔, 선택 시 작업 시작(T-PRD-01)으로 이동 |
| T-WO-02 | 현장 작업지시 상세 | 작업자, 반장 | 공정 순서, 자재 목록과 투입 진척, 공정 LOT 목록, 반장용 보류·재개·출력 버튼 |

---

## 11. API

| 메서드 | 경로 | 기능 ID | 요청 주요 필드 | 응답 주요 필드 |
|---|---|---|---|---|
| GET | `/api/v1/wo/work-orders` | – | `status`, `workCenterId`, `itemId`, `from`, `to`, `source`, `page`, `size`, `sort` | `items[]{id, woNo, item, planQty, goodQty, status, planStartDate, priority}`, `total` |
| POST | `/api/v1/wo/work-orders` | WO-F01 | `itemId`, `planQty{value,unit}`, `planStartDate`, `planEndDate`, `dueDate`, `priority`, `workCenterId`, `equipmentId`, `bomHeaderId`, `routingId`, `source`, `erpOrderNo`, `memo`, `ext`, `clientRequestId` | `id`, `woNo`, `status`, `updated` |
| GET | `/api/v1/wo/work-orders/{id}` | – | – | 헤더, `operations[]`, `materials[]`, `version` |
| PATCH | `/api/v1/wo/work-orders/{id}` | WO-F02 | 변경 필드, `version`, `reason` | 갱신된 지시 |
| POST | `/api/v1/wo/work-orders/{id}/cancel` | WO-F02 | `reasonCode`, `memo`, `clientRequestId` | `status` |
| GET | `/api/v1/wo/work-orders/{id}/requirement-preview` | WO-F03 | `asOfDate`(선택) | `bom`, `routing`, `materials[]{item, itemClass, requiredQty, available, shortage, canMake, suggestedPlanQty}` |
| POST | `/api/v1/wo/work-orders/{id}/release` | WO-F03 | `confirmWarnings`, `clientRequestId` | 지시, `operations[]`, `materials[]`, `warnings[]` |
| POST | `/api/v1/wo/work-orders/release-batch` | WO-F03 | `ids[]`, `confirmWarnings`, `clientRequestId` | `results[]{id, status, code, warnings}` (건별 독립 트랜잭션) |
| POST | `/api/v1/wo/work-orders/{id}/unrelease` | WO-F03 | `reasonCode`, `memo`, `clientRequestId` | `status` |
| POST | `/api/v1/wo/work-orders/{id}/assign` | WO-F04 | `workCenterId`, `equipmentId`, `priority`, `operations[]{woOpId, workCenterId, equipmentId, assignedWorkerIds[]}`, `version`, `clientRequestId` | 지시 |
| POST | `/api/v1/wo/work-orders/{id}/hold` · `/resume` | WO-F06 | `reasonCode`, `memo`, `clientRequestId` | `status` |
| POST | `/api/v1/wo/work-orders/{id}/complete` · `/reopen` · `/close` | WO-F07 | `reasonCode`, `memo`, `confirmWarnings`, `clientRequestId` | `status`, `warnings[]` |
| POST | `/api/v1/wo/work-orders/close-batch` | WO-F07 | `ids[]`, `clientRequestId` | `results[]` |
| GET | `/api/v1/wo/work-orders/{id}/history` | – | – | `items[]{fromStatus, toStatus, reasonCode, memo, changedAt, changedBy}` |
| GET | `/api/v1/wo/work-orders/{id}/print-data` | WO-F08 | `docType`(WORK_ORDER / RUN_CARD) | 출력 데이터 JSON |
| GET | `/api/v1/wo/field-work-orders` | WO-F09 | `workCenterId`, `equipmentId`, `date` | `items[]{woId, woNo, item, planQty, goodQty, progressRate, status, nextOp, lotCounts, mrStatus}` |
| GET | `/api/v1/wo/material-requests` | WO-F05 | `woId`, `status`, `toLocationId` | `items[]` |
| POST | `/api/v1/wo/material-requests` | WO-F05 | `woId`, `toLocationId`, `needByAt`, `lines[]{woMaterialId, qty{value,unit}}`, `confirmWarnings`, `clientRequestId` | `id`, `mrNo`, `status`, `lines[]` |
| POST | `/api/v1/wo/material-requests/{id}/cancel` | WO-F05 | `reasonCode`, `clientRequestId` | `status`, `lines[]{cancelledQty}` |

### 11.1 내부 서비스 (다른 파트에 공개)

| 서비스.메서드 | 호출 파트 | 설명 |
|---|---|---|
| `WoService.create(cmd)` | IF(엑셀·ERP), 2차 계획 | WO-F01 |
| `WoService.lockForProduction(woId): WoSnapshot` | PRD | 지시 행 잠금(`FOR UPDATE`)과 상태·초과 허용률·품목 반환. PRD는 트랜잭션 첫 단계에서 호출(잠금 순서: 작업지시 → 공정 LOT → 자재 LOT) |
| `WoService.markInProgress(woId, woOpId, inQty)` | PRD-F02 | 지시 RELEASED → IN_PROGRESS, 공정 WAITING → IN_PROGRESS, `wo_operation.in_qty += inQty` |
| `WoService.applyProgress(woOpId, goodQty, defectQty)` | PRD-F04 | 공정·지시 진척 누적, 공정 완료·지시 자동 완료 판단 |
| `WoService.revertProgress(woOpId, goodQty, defectQty, inQty)` | PRD-F06 | 진척 차감, COMPLETED → IN_PROGRESS 복귀, 공정 상태 재계산. 결과가 음수면 WO-E016 |
| `WoService.applyConsumption(woMaterialId, qty)` | PRD-F03·F04·F06 | `wo_material.consumed_qty += qty`(취소는 음수). **브리프 목록 외 추가** |
| `WoQuery.operations(woId)` / `materials(woId)` | PRD, IF | 스냅샷 조회 |
| `WoQuery.printData(woId, docType)` | IF-F05 | 출력 데이터 |
| `WoQuery.scopeMatch(woOpId, equipmentId)` | PRD-F02·F04 | 설비가 공정 수행 범위 안인지 판정(WO-F09 매칭 규칙) → `{matched, level(EQUIPMENT/ALLOWED/LINE/AREA)}` |

**`applyProgress` 처리 순서**
1. `wo_operation` 행 잠금(지시 행은 PRD가 이미 잠금).
2. `wo_operation.good_qty += goodQty`, `defect_qty += defectQty`.
3. 이 공정이 입고점이면 `work_order.good_qty += goodQty`. `work_order.defect_qty += defectQty`(모든 공정).
4. 공정 `good_qty ≥ plan_qty` → 공정 COMPLETED.
5. 자동 완료 조건(§6 WO-F07) 만족 → 지시 COMPLETED, 이력(reason `AUTO_COMPLETE`), `WorkOrderStatusChanged`.

---

## 12. 이벤트

### 12.1 발행

| 이벤트 | 시점 | data 필드 |
|---|---|---|
| `WorkOrderCreated` | WO-F01 생성 | `woId`, `woNo`, `itemId`, `itemCode`, `planQty`, `unit`, `source`, `erpOrderNo`, `parentWoId`, `planStartDate`, `planEndDate`, `workCenterId` |
| `WorkOrderReleased` | WO-F03 확정 | `woId`, `woNo`, `itemId`, `planQty`, `unit`, `workCenterId`, `bomHeaderId`, `routingId`, `firstWoOpId`, `operations[]{woOpId, opSeq, operationId, isReceiptPoint}`, `shortageConfirmed` |
| `WorkOrderStatusChanged` | 모든 상태 전이, 확정 후 주요 수정·배정 | `woId`, `woNo`, `fromStatus`, `toStatus`, `changeType`(STATUS / UPDATED / ASSIGNED), `reasonCode`, `goodQty`, `defectQty`, `planQty`, `erpOrderNo` |
| `MaterialRequested` | WO-F05 생성 | `mrId`, `mrNo`, `woId`, `woNo`, `toLocationId`, `needByAt`, `lines[]{mrLineId, itemId, qty, unit}` |
| `MaterialRequestCancelled` | WO-F05 취소, 지시 취소·마감 시 자동 취소 | `mrId`, `mrNo`, `woId`, `lines[]{mrLineId, cancelledQty}` — **기준 문서 §8 추가 요청** |

수량은 문자열, `unit`은 기준 단위 코드(SPEC-ALL §4.12).

### 12.2 구독

| 이벤트 | 발행 | 처리 |
|---|---|---|
| `StockMoved` | INV | `refDocType = MAT_REQUEST`일 때 요청 행 이행 수량·`wo_material.issued_qty` 갱신, 요청 상태 재계산(WO-F05) |
| `QcDispositionDecided` | QC | `disposition = REWORK`일 때 재작업 지시 생성(WO-F01, source REWORK). 설정 시 자동 확정 |

구독 처리는 `IdempotencyService.run('evt:' + eventId, …)`로 한 번만 실행한다. 실패하면 발행기가 재시도한다(SPEC-PLT).

---

## 13. 오류 코드

| 코드 | 메시지 키 | 의미 |
|---|---|---|
| WO-E001 | `wo.error.invalid_status` | 현재 상태에서 허용되지 않는 동작 |
| WO-E002 | `wo.error.item_not_producible` | 생산할 수 없는 품목(비활성, 유형, 사이트 설정 없음) |
| WO-E003 | `wo.error.bom_not_found` | 기준일에 유효한 승인 BOM 없음 |
| WO-E004 | `wo.error.routing_not_found` | 기준일에 유효한 승인 라우팅 없음 |
| WO-E005 | `wo.error.invalid_qty` | 수량 오류(0 이하, 양품 누적보다 작음) |
| WO-E006 | `wo.error.invalid_schedule` | 일정 오류(시작 > 종료 등) |
| WO-E007 | `wo.error.has_records` | 작업 기록·불출이 있어 취소·확정 해제 불가 |
| WO-E008 | `wo.error.field_locked` | 현재 상태에서 바꿀 수 없는 항목 |
| WO-E009 | `wo.error.invalid_assignment` | 라인·설비·작업자가 사이트·공정 수행 범위(AREA·라인)와 맞지 않음 |
| WO-E010 | `wo.error.material_shortage` | 자재 재고 부족(차단 설정 시 오류, 아니면 경고) |
| WO-E011 | `wo.error.erp_order_locked` | 같은 ERP 오더가 이미 확정되어 갱신 불가 |
| WO-E012 | `wo.error.on_hold` | 보류 중인 지시 |
| WO-E013 | `wo.error.request_qty` | 자재 요청 행 오류 또는 요청 누적이 소요량 초과(경고) |
| WO-E014 | `wo.error.request_not_cancellable` | 취소할 수 없는 자재 요청 상태 |
| WO-E015 | `wo.error.lots_in_process` | 작업 중이거나 공정에 남은 LOT이 있어 완료·마감 불가 |
| WO-E016 | `wo.error.progress_mismatch` | 지시 수량 미달·대기 LOT 남음(경고), 진척 차감 결과 음수(오류) |
| WO-E017 | `wo.error.lineside_stock_remaining` | 현장 잔량(불출 − 투입)이 남음 |
| WO-E018 | `wo.error.rework_source_invalid` | 재작업 대상 LOT 누락·품목 불일치 |
| WO-E019 | `wo.error.routing_invalid` | 라우팅 공정 없음 또는 스냅샷 생성 불가 |
| WO-E020 | `wo.error.invalid_location` | 자재 요청 도착 위치가 사이트·활성 조건 불일치 |

경고 코드(E010, E013, E016, E017의 경고 모드)는 HTTP 409 `{ "warnings": [{code, messageKey, details}] }`로 반환하고 `confirmWarnings: true` 재요청 시 진행한다(SPEC-ALL §4.13).

---

## 14. DDL

```sql
-- =====================================================================
-- WO 작업지시 (실행 순서: PLT → MD → UNIT → LOT → INV → WO)
-- 참조: item, item_site, bom_header, bom_line, routing, routing_operation,
--       operation, work_center, equipment, location (MD), unit (UNIT), lot (LOT)
-- PRD·QC 테이블은 FK 없이 uuid + 주석
-- =====================================================================

-- ===== 작업지시 =====
CREATE TABLE work_order (
    id                     uuid        PRIMARY KEY,
    tenant_id              uuid NOT NULL,
    site_id                uuid NOT NULL,
    wo_no                  varchar(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin NOT NULL,
    item_id                uuid NOT NULL,
    base_unit_id            uuid NOT NULL,     -- 생성 시점 품목 기준 단위 스냅샷
    plan_qty               decimal(18,6) NOT NULL,                        -- 기준 단위
    input_unit_id           uuid,              -- 입력 원본 단위
    input_qty              decimal(18,6),                                       -- 입력 원본 수량
    plan_start_date        date        NOT NULL,                        -- 사이트 현지 날짜
    plan_end_date          date        NOT NULL,
    due_date               date,
    priority               smallint    NOT NULL DEFAULT 5,
    work_center_id         uuid,           -- 라인 (선택)
    equipment_id           uuid,           -- 설비 (선택)
    source                 varchar(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'MANUAL',
    erp_order_no           varchar(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin,
    parent_wo_id           uuid,       -- 재작업 원지시
    rework_lot_id          uuid,              -- 재작업 대상 LOT
    rework_disposition_id  uuid,                                        -- ref: qc_disposition(id)
    bom_header_id          uuid,       -- 사용 BOM 버전
    routing_id             uuid,          -- 사용 라우팅 버전
    status                 varchar(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'PLANNED',
    hold_from_status       varchar(20) CHARACTER SET ascii COLLATE ascii_bin,                                 -- 보류 전 상태
    over_production_rate   decimal(7,4) NOT NULL DEFAULT 0,              -- 확정 시 고정 (0.0500 = 5%)
    good_qty               decimal(18,6) NOT NULL DEFAULT 0,              -- 입고점 양품 누적
    defect_qty             decimal(18,6) NOT NULL DEFAULT 0,              -- 전 공정 불량 누적
    released_at            datetime(6),
    released_by            uuid,
    completed_at           datetime(6),
    completed_by           uuid,
    closed_at              datetime(6),
    closed_by              uuid,
    cancelled_at           datetime(6),
    cancelled_by           uuid,
    memo                   text,
    ext                    json NOT NULL DEFAULT '{}',
    created_at             datetime(6) NOT NULL DEFAULT current_timestamp(6),
    created_by             uuid NOT NULL,
    updated_at             datetime(6) NOT NULL DEFAULT current_timestamp(6),
    updated_by             uuid NOT NULL,
    version                int NOT NULL DEFAULT 0,
    CONSTRAINT uq_work_order_no UNIQUE (tenant_id, site_id, wo_no),
    CONSTRAINT uq_work_order_rework_disp UNIQUE (tenant_id, rework_disposition_id),
    CONSTRAINT ck_work_order_status CHECK (status IN
        ('PLANNED','RELEASED','IN_PROGRESS','COMPLETED','CLOSED','ON_HOLD','CANCELLED')),
    CONSTRAINT ck_work_order_hold CHECK (
        (status = 'ON_HOLD' AND hold_from_status IN ('RELEASED','IN_PROGRESS')) OR
        (status <> 'ON_HOLD' AND hold_from_status IS NULL)),
    CONSTRAINT ck_work_order_source CHECK (source IN ('MANUAL','EXCEL','ERP','REWORK','PLAN')),
    CONSTRAINT ck_work_order_erp CHECK (source <> 'ERP' OR erp_order_no IS NOT NULL),
    CONSTRAINT ck_work_order_rework CHECK (source <> 'REWORK' OR rework_lot_id IS NOT NULL),
    CONSTRAINT ck_work_order_qty CHECK (plan_qty > 0 AND good_qty >= 0 AND defect_qty >= 0),
    CONSTRAINT ck_work_order_rate CHECK (over_production_rate >= 0),
    CONSTRAINT ck_work_order_dates CHECK (plan_start_date <= plan_end_date),
    CONSTRAINT ck_work_order_priority CHECK (priority BETWEEN 1 AND 9),
    CONSTRAINT ck_work_order_released CHECK (
        status IN ('PLANNED','CANCELLED') OR released_at IS NOT NULL),
    CONSTRAINT fk_work_order_item_id FOREIGN KEY (item_id) REFERENCES item(id),
    CONSTRAINT fk_work_order_base_unit_id FOREIGN KEY (base_unit_id) REFERENCES unit(id),
    CONSTRAINT fk_work_order_input_unit_id FOREIGN KEY (input_unit_id) REFERENCES unit(id),
    CONSTRAINT fk_work_order_work_center_id FOREIGN KEY (work_center_id) REFERENCES work_center(id),
    CONSTRAINT fk_work_order_equipment_id FOREIGN KEY (equipment_id) REFERENCES equipment(id),
    CONSTRAINT fk_work_order_parent_wo_id FOREIGN KEY (parent_wo_id) REFERENCES work_order(id),
    CONSTRAINT fk_work_order_rework_lot_id FOREIGN KEY (rework_lot_id) REFERENCES lot(id),
    CONSTRAINT fk_work_order_bom_header_id FOREIGN KEY (bom_header_id) REFERENCES bom_header(id),
    CONSTRAINT fk_work_order_routing_id FOREIGN KEY (routing_id) REFERENCES routing(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
ALTER TABLE work_order
    ADD COLUMN uk_work_order_erp varchar(111) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin AS (IF(erp_order_no IS NOT NULL AND status <> 'CANCELLED', CONCAT_WS('|', tenant_id, site_id, erp_order_no), NULL)) PERSISTENT INVISIBLE,
    ADD UNIQUE INDEX uq_work_order_erp (uk_work_order_erp);
CREATE INDEX ix_wo_status_date ON work_order (tenant_id, site_id, status, plan_start_date);
CREATE INDEX ix_wo_field ON work_order (tenant_id, site_id, work_center_id, priority, plan_start_date);
CREATE INDEX ix_wo_item ON work_order (tenant_id, item_id, plan_start_date);
CREATE INDEX ix_wo_parent ON work_order (parent_wo_id);

-- ===== 작업지시 공정 (라우팅 스냅샷) =====
CREATE TABLE wo_operation (
    id                    uuid        PRIMARY KEY,
    tenant_id             uuid NOT NULL,
    site_id               uuid NOT NULL,
    wo_id                 uuid NOT NULL,
    routing_operation_id  uuid,  -- 복사 원본
    op_seq                int NOT NULL,
    operation_id          uuid NOT NULL,
    area_id               uuid NOT NULL,                  -- 수행 범위 AREA (라우팅 복사)
    work_center_id        uuid,                           -- 라인 (라우팅 복사 또는 배정). NULL = AREA 안 어느 라인이든
    equipment_id          uuid,          -- 배정 설비 (계획). NULL = 허용 설비 스냅샷 또는 범위 안 어느 설비든
    assigned_worker_ids   json NOT NULL DEFAULT '[]',             -- 배정 작업자 (계획, worker.id)
    lot_policy            varchar(10) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'KEEP',
    allow_split           boolean NOT NULL DEFAULT true,
    allow_merge           boolean NOT NULL DEFAULT false,
    is_receipt_point      boolean NOT NULL DEFAULT false,
    qc_required           boolean NOT NULL DEFAULT false,
    op_unit_id             uuid,                -- NULL = 품목 기준 단위
    receipt_location_id   uuid,           -- 입고점 공정의 생산입고 위치
    status                varchar(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'WAITING',
    in_qty                decimal(18,6) NOT NULL DEFAULT 0,
    good_qty              decimal(18,6) NOT NULL DEFAULT 0,
    defect_qty            decimal(18,6) NOT NULL DEFAULT 0,
    started_at            datetime(6),
    completed_at          datetime(6),
    ext                   json NOT NULL DEFAULT '{}',
    created_at            datetime(6) NOT NULL DEFAULT current_timestamp(6),
    created_by            uuid NOT NULL,
    updated_at            datetime(6) NOT NULL DEFAULT current_timestamp(6),
    updated_by            uuid NOT NULL,
    version               int NOT NULL DEFAULT 0,
    CONSTRAINT uq_wo_operation_seq UNIQUE (wo_id, op_seq),
    CONSTRAINT ck_wo_operation_status CHECK (status IN ('WAITING','IN_PROGRESS','COMPLETED')),
    CONSTRAINT ck_wo_operation_policy CHECK (lot_policy IN ('KEEP','NEW_LOT')),
    CONSTRAINT ck_wo_operation_qty CHECK (in_qty >= 0 AND good_qty >= 0 AND defect_qty >= 0),
    CONSTRAINT fk_wo_operation_wo_id FOREIGN KEY (wo_id) REFERENCES work_order(id),
    CONSTRAINT fk_wo_operation_routing_operation_id FOREIGN KEY (routing_operation_id) REFERENCES routing_operation(id),
    CONSTRAINT fk_wo_operation_operation_id FOREIGN KEY (operation_id) REFERENCES operation(id),
    CONSTRAINT fk_wo_operation_area_id FOREIGN KEY (area_id) REFERENCES work_center(id),
    CONSTRAINT fk_wo_operation_work_center_id FOREIGN KEY (work_center_id) REFERENCES work_center(id),
    CONSTRAINT fk_wo_operation_equipment_id FOREIGN KEY (equipment_id) REFERENCES equipment(id),
    CONSTRAINT fk_wo_operation_op_unit_id FOREIGN KEY (op_unit_id) REFERENCES unit(id),
    CONSTRAINT fk_wo_operation_receipt_location_id FOREIGN KEY (receipt_location_id) REFERENCES location(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_wo_operation_area ON wo_operation (tenant_id, site_id, area_id, status);
CREATE INDEX ix_wo_operation_wc ON wo_operation (tenant_id, site_id, work_center_id, status);

-- ===== 작업지시 공정 허용 설비 (라우팅 허용 설비 스냅샷) =====
-- 행이 없으면 공정 범위(라인, 없으면 AREA) 안의 모든 활성 설비 허용. 확정 시 routing_op_equipment 복사
CREATE TABLE wo_op_equipment (
    id                  uuid        PRIMARY KEY,
    tenant_id           uuid NOT NULL,
    site_id             uuid NOT NULL,
    wo_op_id            uuid NOT NULL,
    equipment_id        uuid NOT NULL,
    is_default          boolean NOT NULL DEFAULT false,   -- 추천(기본) 설비. 배정 화면의 제안값
    created_at datetime(6) NOT NULL DEFAULT current_timestamp(6), created_by uuid NOT NULL,
    updated_at datetime(6) NOT NULL DEFAULT current_timestamp(6), updated_by uuid NOT NULL,
    version    int NOT NULL DEFAULT 0,
    CONSTRAINT uq_wo_op_equipment UNIQUE (wo_op_id, equipment_id),
    CONSTRAINT fk_wo_op_equipment_wo_op_id FOREIGN KEY (wo_op_id) REFERENCES wo_operation(id) ON DELETE CASCADE,
    CONSTRAINT fk_wo_op_equipment_equipment_id FOREIGN KEY (equipment_id) REFERENCES equipment(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_wo_op_equipment_eq ON wo_op_equipment (tenant_id, site_id, equipment_id);

-- ===== 작업지시 자재 (BOM 스냅샷 + 소요량) =====
CREATE TABLE wo_material (
    id                  uuid        PRIMARY KEY,
    tenant_id           uuid NOT NULL,
    site_id             uuid NOT NULL,
    wo_id               uuid NOT NULL,
    line_no             int NOT NULL,
    bom_line_id         uuid,            -- 복사 원본 (재작업 줄은 NULL)
    item_id             uuid NOT NULL,
    bom_base_qty        decimal(18,6) NOT NULL DEFAULT 1,                 -- BOM 헤더 기준 수량
    qty_per             decimal(18,6) NOT NULL,                           -- 기준 수량당 소요량 (unit_id 단위)
    unit_id              uuid NOT NULL,        -- BOM 라인 단위
    loss_rate           decimal(7,4) NOT NULL DEFAULT 0,
    op_seq              int NOT NULL,                           -- 투입 공정 (BOM 지정 없으면 첫 공정)
    consumption_method  varchar(10) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'SCAN',
    base_unit_id         uuid NOT NULL,        -- 자재 기준 단위 스냅샷
    required_qty        decimal(18,6) NOT NULL,                           -- 소요량 (자재 기준 단위)
    requested_qty       decimal(18,6) NOT NULL DEFAULT 0,
    issued_qty          decimal(18,6) NOT NULL DEFAULT 0,
    consumed_qty        decimal(18,6) NOT NULL DEFAULT 0,
    ext                 json NOT NULL DEFAULT '{}',       -- 2차 대체 자재 등
    created_at          datetime(6) NOT NULL DEFAULT current_timestamp(6),
    created_by          uuid NOT NULL,
    updated_at          datetime(6) NOT NULL DEFAULT current_timestamp(6),
    updated_by          uuid NOT NULL,
    version             int NOT NULL DEFAULT 0,
    CONSTRAINT uq_wo_material_line UNIQUE (wo_id, line_no),
    CONSTRAINT ck_wo_material_method CHECK (consumption_method IN ('SCAN','BACKFLUSH')),
    CONSTRAINT ck_wo_material_qty CHECK (qty_per > 0 AND bom_base_qty > 0 AND required_qty >= 0
        AND requested_qty >= 0 AND loss_rate >= 0),
    CONSTRAINT fk_wo_material_wo_id FOREIGN KEY (wo_id) REFERENCES work_order(id),
    CONSTRAINT fk_wo_material_bom_line_id FOREIGN KEY (bom_line_id) REFERENCES bom_line(id),
    CONSTRAINT fk_wo_material_item_id FOREIGN KEY (item_id) REFERENCES item(id),
    CONSTRAINT fk_wo_material_unit_id FOREIGN KEY (unit_id) REFERENCES unit(id),
    CONSTRAINT fk_wo_material_base_unit_id FOREIGN KEY (base_unit_id) REFERENCES unit(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_wo_material_item ON wo_material (tenant_id, site_id, item_id);
CREATE INDEX ix_wo_material_wo_op ON wo_material (wo_id, op_seq);

-- ===== 작업지시 상태 이력 (불변) =====
CREATE TABLE wo_status_history (
    id            uuid        PRIMARY KEY,
    tenant_id     uuid NOT NULL,
    site_id       uuid NOT NULL,
    wo_id         uuid NOT NULL,
    from_status   varchar(20) CHARACTER SET ascii COLLATE ascii_bin,
    to_status     varchar(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    reason_code   varchar(30) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin,
    memo          text,
    ref_doc_type  varchar(30) CHARACTER SET ascii COLLATE ascii_bin,            -- WIP_OP_RECORD / QC_DISPOSITION / ERP_JOB ...
    ref_doc_id    uuid,
    changed_at    datetime(6) NOT NULL DEFAULT current_timestamp(6),
    changed_by    uuid NOT NULL,
    CONSTRAINT ck_wo_status_history_to CHECK (to_status IN
        ('PLANNED','RELEASED','IN_PROGRESS','COMPLETED','CLOSED','ON_HOLD','CANCELLED')),
    CONSTRAINT fk_wo_status_history_wo_id FOREIGN KEY (wo_id) REFERENCES work_order(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_wo_status_history_wo ON wo_status_history (wo_id, changed_at);

-- ===== 자재 요청 =====
CREATE TABLE material_request (
    id              uuid        PRIMARY KEY,
    tenant_id       uuid NOT NULL,
    site_id         uuid NOT NULL,
    mr_no           varchar(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin NOT NULL,
    wo_id           uuid NOT NULL,
    to_location_id  uuid NOT NULL,
    need_by_at      datetime(6),
    status          varchar(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'REQUESTED',
    requested_at    datetime(6) NOT NULL DEFAULT current_timestamp(6),
    requested_by    uuid NOT NULL,
    cancelled_at    datetime(6),
    cancelled_by    uuid,
    cancel_reason   varchar(30),
    memo            text,
    ext             json NOT NULL DEFAULT '{}',
    created_at      datetime(6) NOT NULL DEFAULT current_timestamp(6),
    created_by      uuid NOT NULL,
    updated_at      datetime(6) NOT NULL DEFAULT current_timestamp(6),
    updated_by      uuid NOT NULL,
    version         int NOT NULL DEFAULT 0,
    CONSTRAINT uq_material_request_no UNIQUE (tenant_id, site_id, mr_no),
    CONSTRAINT ck_material_request_status CHECK (status IN ('REQUESTED','PARTIAL','FULFILLED','CANCELLED')),
    CONSTRAINT fk_material_request_wo_id FOREIGN KEY (wo_id) REFERENCES work_order(id),
    CONSTRAINT fk_material_request_to_location_id FOREIGN KEY (to_location_id) REFERENCES location(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_material_request_wo ON material_request (wo_id);
CREATE INDEX ix_material_request_open ON material_request (tenant_id, site_id, to_location_id, need_by_at);

-- ===== 자재 요청 행 =====
CREATE TABLE material_request_line (
    id               uuid        PRIMARY KEY,
    tenant_id        uuid NOT NULL,
    site_id          uuid NOT NULL,
    mr_id            uuid NOT NULL,
    line_no          int NOT NULL,
    wo_material_id   uuid NOT NULL,
    item_id          uuid NOT NULL,
    base_unit_id      uuid NOT NULL,
    requested_qty    decimal(18,6) NOT NULL,          -- 자재 기준 단위
    fulfilled_qty    decimal(18,6) NOT NULL DEFAULT 0, -- StockMoved 누적 (초과 불출 허용)
    cancelled_qty    decimal(18,6) NOT NULL DEFAULT 0,
    input_unit_id     uuid,
    input_qty        decimal(18,6),
    created_at       datetime(6) NOT NULL DEFAULT current_timestamp(6),
    created_by       uuid NOT NULL,
    updated_at       datetime(6) NOT NULL DEFAULT current_timestamp(6),
    updated_by       uuid NOT NULL,
    version          int NOT NULL DEFAULT 0,
    CONSTRAINT uq_material_request_line UNIQUE (mr_id, line_no),
    CONSTRAINT ck_material_request_line_qty CHECK (requested_qty > 0 AND fulfilled_qty >= 0
        AND cancelled_qty >= 0 AND cancelled_qty <= requested_qty),
    CONSTRAINT fk_material_request_line_mr_id FOREIGN KEY (mr_id) REFERENCES material_request(id),
    CONSTRAINT fk_material_request_line_wo_material_id FOREIGN KEY (wo_material_id) REFERENCES wo_material(id),
    CONSTRAINT fk_material_request_line_item_id FOREIGN KEY (item_id) REFERENCES item(id),
    CONSTRAINT fk_material_request_line_base_unit_id FOREIGN KEY (base_unit_id) REFERENCES unit(id),
    CONSTRAINT fk_material_request_line_input_unit_id FOREIGN KEY (input_unit_id) REFERENCES unit(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_material_request_line_wm ON material_request_line (wo_material_id);
```

---

## 15. 테스트 시나리오

| ID | 시나리오 | 기대 결과 |
|---|---|---|
| TS-WO-01 | 수동 생성: 품목 FG-100, 2 BOX(1 BOX = 24 EA) | `plan_qty = 48`, `input_qty = 2`, `input_unit = BOX`, PLANNED, 번호 `WO-YYMMDD-001`, `WorkOrderCreated` |
| TS-WO-02 | 같은 `client_request_id`로 생성 2회 | 지시 1건, 두 번째는 같은 응답 |
| TS-WO-03 | 원자재(RM) 품목으로 생성 | WO-E002 |
| TS-WO-04 | 확정: 승인 BOM v2(유효 2026-11-01~), 계획 시작 2026-12-05 | BOM v2 선택, `wo_material` 행 = BOM 라인 수, `wo_operation` 행 = 라우팅 공정 수, 마지막 공정 입고점 |
| TS-WO-05 | 확정 기준일에 승인 BOM 없음(DRAFT만 존재) | WO-E003, 상태 PLANNED 유지 |
| TS-WO-06 | 소요량 올림: 볼트 0.31 EA/개, 로스 0, 120개 | `required_qty = 38`(37.2 올림) |
| TS-WO-07 | 단위 다른 소요량: 제품 100 EA, 코일 0.85 KG/EA, 로스 2% | `required_qty = 86.7 KG` |
| TS-WO-08 | 재고 부족 + `block_release_on_shortage = false` | 409 경고(WO-E010) → `confirmWarnings` 재요청 시 RELEASED, `ext.shortage` 기록 |
| TS-WO-09 | 재고 부족 + `block_release_on_shortage = true` | WO-E010 오류, 상태 PLANNED |
| TS-WO-10 | 확정 후 BOM v3 승인 | 기존 지시의 `wo_material` 변화 없음 |
| TS-WO-11 | 확정 해제(작업 기록 없음) | PLANNED, 스냅샷 삭제, 이력, `WorkOrderStatusChanged` |
| TS-WO-12 | 작업 시작 후 확정 해제·취소 시도 | WO-E007 |
| TS-WO-13 | 자재 요청 생성(남은 소요량 전량) | `MR…` 번호, 행 = 자재 수, `requested_qty` 증가, `MaterialRequested` |
| TS-WO-14 | `StockMoved` 일부 불출 → 나머지 불출 | PARTIAL → FULFILLED, `issued_qty` 누적 |
| TS-WO-15 | 같은 `StockMoved` 이벤트 2회 수신 | 이행 수량 1회만 반영 |
| TS-WO-16 | PARTIAL 요청 취소 | CANCELLED, `cancelled_qty = 요청 − 이행`, `MaterialRequestCancelled` |
| TS-WO-17 | 보류 중 PRD 작업 시작 | PRD-E012 (WO는 상태 유지) |
| TS-WO-18 | 보류 → 재개 | `hold_from_status`(IN_PROGRESS)로 복귀, 이력 2건 |
| TS-WO-19 | 입고점 양품 누적 = 지시 수량, 공정 LOT 없음 | 자동 COMPLETED, 공정 COMPLETED |
| TS-WO-20 | 작업 중 LOT이 있는 상태로 수동 완료 | WO-E015 |
| TS-WO-21 | 완료 후 PRD 실적 취소로 미달 | `revertProgress` → IN_PROGRESS, 이력 reason `REPORT_REVERSED` |
| TS-WO-22 | 마감: 현장 잔량 있음, 설정 WARN | 경고 → 확인 시 CLOSED, 남은 자재 요청 취소 |
| TS-WO-23 | 마감 후 PRD 실적 취소 | PRD-E018 |
| TS-WO-24 | ERP 수신: 같은 ERP 오더 재수신(PLANNED) | 기존 지시 갱신, 새 지시 없음 |
| TS-WO-25 | ERP 수신: 같은 ERP 오더 재수신(RELEASED) | WO-E011, IF 오류 행 기록 |
| TS-WO-26 | `QcDispositionDecided`(REWORK) 수신 | source REWORK, `parent_wo_id`·`rework_lot_id` 기록, PLANNED. 같은 이벤트 재수신 시 추가 생성 없음 |
| TS-WO-27 | 재작업 지시 확정 | `wo_material` 1줄(재작업 품목, SCAN, `required_qty = plan_qty`) |
| TS-WO-28 | 현장 작업 목록(라인 L1) | RELEASED·IN_PROGRESS·ON_HOLD만, 우선순위 순, 1초 이내 |
| TS-WO-29 | 다른 테넌트 지시 조회 | 저장소 기반 클래스가 `tenant_id` 조건을 붙여 0건 |
| TS-WO-30 | 확정 후 수량 48 → 60 변경 | `required_qty` 재계산, 감사로그, `WorkOrderStatusChanged(UPDATED)` |
| TS-WO-31 | 라우팅 공정이 AREA만 지정(허용 설비 없음)인 지시 확정 | `wo_operation`에 `area_id`만, `work_center_id`·`equipment_id` NULL, `wo_op_equipment` 0행. 그 AREA의 모든 설비의 예정작업에 표시 |
| TS-WO-32 | 허용 설비 E1·E2가 있는 공정 확정 | `wo_op_equipment` 2행, `equipment_id` NULL. E1·E2의 예정작업에만 표시 |
| TS-WO-33 | 허용 설비 E1·E2 공정에 E3 배정 | WO-E009 |
| TS-WO-34 | AREA 공정에 라인 L1 배정 | `work_center_id = L1`. L1 소속 설비의 예정작업에만 표시, 다른 라인 설비에는 표시 안 됨 |
| TS-WO-35 | 나사 지시 확정 미리보기, 용해액(SF) 부족, 이 사이트에 용해액 승인 BOM·라우팅 있음 | 용해액 `canMake = true`, `suggestedPlanQty = shortage`(자재 기준 단위) |
| TS-WO-36 | 부족 자재가 구매 품목(RM)이거나 SF인데 승인 라우팅 없음 | `canMake = false`, `suggestedPlanQty`는 부족 수량만 표시, 만들기 버튼 없음 |
| TS-WO-37 | 부족 반제품에서 만든 지시 저장(`ext.requestedForWoId` 포함) 후 상위 지시 취소 | 하위 지시는 영향 없음(자동 전파 없음, BR-WO-19) |

---

## 16. 미결 사항

| ID | 내용 | 영향 | 현재안 |
|---|---|---|---|
| OI-WO-01 | 재작업 대상 LOT(QC 불합격, ON_HOLD)을 재작업 지시에 투입할 수 있는 상태로 바꾸는 주체 | QC-F04, LOT-F04, PRD-F03 | QC 처리(REWORK) 시 QC가 LOT을 가용으로 해제하거나, 품질 담당이 재작업 시작 전에 LOT-F04로 해제. QC 문서와 맞춰 확정 |
| OI-WO-02 | 라인 기본 현장 로케이션을 어디서 정하는가 | MD `work_center` 또는 `location` | MD에 `work_center.default_location_id`(또는 location의 작업장 연결) 요청 |
| OI-WO-03 | 마감 취소(CLOSED → COMPLETED) | ERP 마감, 원가 | 2차: 관리자 권한 + 감사로그 |
| OI-WO-04 | 한 작업지시를 여러 라인으로 나눠 생산(분할 지시) | 배정, 진척 | 1차는 지시 복사로 대응, 2차 분할 기능 |
| OI-WO-05 | 자재 요청 취소 이벤트 `MaterialRequestCancelled`를 기준 문서 §8에 추가 | INV 불출 작업 목록 | 추가 요청 |
| OI-WO-06 | 대체 자재(2차) 적용 시 `wo_material` 행 추가 방식 | PRD 투입 검증 | 같은 `line_no`의 대체 행(`ext.substitute_of`) |
| OI-WO-07 | 확정 해제 시 스냅샷 삭제 대신 버전 보관 여부 | 감사 | 1차 삭제(실적 참조 없음), 감사로그에 before 보관 |
| OI-WO-08 | 부족 반제품 작업지시 자동 생성·상하위 지시 연결·취소/수량 변경 전파(다단계 전개) | 생산계획, MRP, MD BOM | 범위 밖(확장). 1차는 편의 기능(WO-F03)만 제공 |

---

## 17. 변경 이력

| 버전 | 날짜 | 내용 |
|---|---|---|
| v1.0 | 2026-12-03 | 통합본 작성. 업무흐름도 v0.1 작업지시 장표와 SPEC-LOT-001 공정 정책을 WO 파트로 재구성, 스냅샷 시점을 확정 시점으로 정함 |
| v1.1 | 2026-12-03 | DDL(§14)를 MariaDB 10.11 기준으로 변환해 실제 실행 검증 (FK 별도 선언, 조건부·NULL 유일 키는 생성 열, 불변 트리거 분리). PostgreSQL 전용 구문 제거 |
| v1.2 | 2026-12-07 | 라우팅 공정 수행 범위를 AREA 필수·라인·설비 선택으로 변경(D-MD-07) 반영. wo_operation.area_id 추가·라인 NULL 허용, wo_op_equipment(허용 설비 스냅샷) 추가, 예정작업 매칭 규칙(WO-F09), BR-WO-18, WoQuery.scopeMatch |
| v1.3 | 2026-12-07 | 용어 변경: 단위 약어 uom을 unit으로 통일(테이블 unit·item_unit·unit_dimension·lot_unit_measure, 컬럼 *_unit_id·unit_code, UnitService, 파트 코드 UNIT, URL /api/v1/unit) |
| v1.4 | 2026-12-07 | 확정 경고·소요량 미리보기에서 부족 반제품의 [작업지시 만들기] 편의 기능 추가(D-PLN-06). requirement-preview에 itemClass·canMake·suggestedPlanQty 추가, BR-WO-19(상위 지시와 연결·자동 전파 없음), OI-WO-08(자동 생성·MRP는 범위 밖), TS-WO-35~37. 스키마 변경 없음. |
