# SPEC-QC 품질검사 운영명세서

| 항목 | 내용 |
|---|---|
| 문서 ID | SPEC-QC |
| 버전 | v1.2 |
| 작성일 | 2026-12-03 |
| 상위 문서 | [03 전체 운영명세서](../03_전체명세/03_전체_운영명세서.md) |
| 관련 FLOW | [FLOW-QC 품질검사 처리흐름](../04_처리흐름/FLOW-QC_품질검사.md) |
| 관련 명세 | [SPEC-LOT](./SPEC-LOT_LOT추적.md) (판정 반영·분할), [SPEC-INV](./SPEC-INV_재고출하.md) (반품·폐기), [SPEC-MD](./SPEC-MD_기준정보.md) (검사기준) |

> QC는 검사 의뢰·결과·판정·불합격 처리를 소유한다. LOT 상태는 직접 바꾸지 않고 `LotService.applyQcResult`를 호출한다.
> 반품·폐기는 INV 서비스(`InventoryService.returnToSupplier`, `scrap`)를 직접 호출하고, 재작업은 이벤트 `QcDispositionDecided`로 WO에 알린다(기준 문서 §2.2, §8).

---

## 1. 목적과 범위

### 1.1 목적
- 수입·공정·최종·출하 검사를 **자동 의뢰 → 결과 입력 → 판정 → 불합격 처리** 순서로 운영한다.
- 판정 결과를 LOT 상태에 즉시 반영해 불량 자재·제품이 투입·출하되지 않게 막는다.
- 측정값을 숫자로 남겨 2차 SPC(관리도·공정능력)에 쓸 수 있게 한다.

### 1.2 포함 기능

| 기능 ID | 기능 | 단계 | 비고 |
|---|---|---|---|
| QC-F01 | 검사 의뢰 생성 | C | 이벤트 구독 자동 생성 + 수동·재검사 |
| QC-F02 | 검사 결과 입력 | C | 샘플별 측정값·합부, 자동 판정 제안 |
| QC-F03 | 판정 확정 | C | 검사자 확정, LOT 반영 |
| QC-F04 | 불합격 처리 | C | 반품·폐기·재작업·특채 요청, 부분 수량(분할) |
| QC-F05 | 특채 승인 | C | 품질 관리자 승인, LOT 가용 전환 |
| QC-F06 | 불량 집계 조회 | C | PRD 불량 + 검사 결과, 유형·공정·기간·공급사별 |
| (확장) | 초·중·종물 검사 | S | 검사 유형 코드 추가(FIRST/MID/LAST_PIECE) |
| (확장) | 검사성적서 출력, SPC 관리도·Cp/Cpk, 이상 알람 | S | 측정값·`InspectionJudged` 구독 |
| (확장) | 샘플링 표(AQL), 측정기 자동 연동, 클레임·8D, 설비 인터록 | S·A | 확장 지점만 |

### 1.3 제외

| 항목 | 소유 |
|---|---|
| 검사기준(품목 × 검사 유형별 항목·규격) 등록·승인 | MD (`inspection_spec`, `inspection_spec_item`) |
| 공정 불량 기록(작업자 실적 입력) | PRD (`defect_record`) |
| LOT 상태·분할 | LOT |
| 반품·폐기 재고 처리, 조정 문서 | INV (`inventory_adjustment`) |
| 재작업 작업지시 생성 | WO |
| 성적서 양식 출력 | IF (2차) |

---

## 2. 용어

| 용어 | 정의 |
|---|---|
| 검사 의뢰 | 한 LOT을 한 검사 유형으로 검사하라는 요청. 번호 `IR{YYMMDD}-{SEQ:4}` |
| 검사 유형 | RECEIVING 수입, IN_PROCESS 공정, FINAL 최종(생산입고), SHIPPING 출하 |
| 검사기준 | MD에 등록한 품목 × 검사 유형별 검사 항목과 규격(하한 LSL, 상한 USL) |
| 기준 스냅샷 | 의뢰 생성 시점의 검사기준 버전과 항목을 의뢰에 복사한 것. 이후 기준이 바뀌어도 의뢰는 그대로 |
| 샘플 | 검사한 개체(또는 시료) 한 개. 샘플 번호 1..n. 의뢰 전체를 한 번에 판정하면 샘플 번호 0 |
| 판정 제안 | 측정값과 규격으로 시스템이 계산한 합부. 검사자가 확정한다(D-QC-02) |
| 판정 | PASS 합격, FAIL 불합격, CONDITIONAL 조건부(특채 대기) |
| 불합격 처리 | 불합격 수량의 처리 방법. RETURN 반품, SCRAP 폐기, REWORK 재작업, CONCESSION 특채 |
| 특채 | 불합격품을 조건을 붙여 사용하도록 승인하는 것. 품질 관리자(QC_MGR) 승인 필수 |
| 재검사 | 판정 후 같은 LOT을 다시 검사하는 새 의뢰(선별 후 합격분 확인 등) |

---

## 3. 설계 원칙

| ID | 원칙 | 이유 |
|---|---|---|
| P-01 | 검사 의뢰는 **업무 이벤트 구독으로 자동 생성**한다(입고, 공정 실적, 생산입고). 사람이 잊어도 검사가 빠지지 않는다 | 누락 방지 |
| P-02 | 의뢰는 **LOT 단위**다. 한 LOT·한 유형·한 공정에 진행 중 의뢰는 하나 | 중복 방지, LOT 상태와 1:1 연결 |
| P-03 | 검사기준은 **의뢰 시점 스냅샷**으로 판정한다 | 기준 변경과 무관하게 재현 가능 |
| P-04 | 시스템은 **판정을 제안**하고 검사자가 **확정**한다. 제안과 다른 판정은 사유를 남긴다 | D-QC-02 기본안, 책임 명확 |
| P-05 | LOT 상태는 `LotService.applyQcResult` **한 곳**으로 바꾼다. 재고 상태(STS)는 LOT이 INV 포트로 같은 트랜잭션에서 맞춘다 | 상태 기계 단일화 |
| P-06 | 부분 수량 처리는 **먼저 LOT을 분할**한 뒤 처리한다 | LOT 단위 이력 유지, 추적 가능 |
| P-07 | 반품·폐기는 INV를 **직접 호출**(같은 트랜잭션), 재작업은 **이벤트**로 WO에 넘긴다 | 호출 방향 QC → LOT, INV 준수 |
| P-08 | 측정값은 합부만이 아니라 **숫자 그대로** 저장한다 | 2차 SPC 대비(D-QC-01) |
| P-09 | 판정 후에는 결과를 고치지 않는다. 틀렸으면 **재검사 의뢰**로 바로잡는다 | 이력 보존 |

---

## 4. 데이터 모델

```mermaid
erDiagram
    LOT ||--o{ INSPECTION_REQUEST : "검사 대상"
    ITEM ||--o{ INSPECTION_REQUEST : "품목"
    INSPECTION_SPEC ||--o{ INSPECTION_REQUEST : "기준 스냅샷"
    INSPECTION_REQUEST ||--o{ INSPECTION_RESULT : "샘플별 결과"
    INSPECTION_RESULT ||--o{ INSPECTION_RESULT_ITEM : "항목별 측정값"
    INSPECTION_SPEC_ITEM ||--o{ INSPECTION_RESULT_ITEM : "검사 항목"
    DEFECT_CODE ||--o{ INSPECTION_RESULT_ITEM : "불량 유형"
    INSPECTION_REQUEST ||--o{ QC_DISPOSITION : "불합격 처리"
    LOT ||--o{ QC_DISPOSITION : "처리 대상 LOT"
    INVENTORY_ADJUSTMENT ||--o| QC_DISPOSITION : "반품 폐기 문서"
    WORK_ORDER ||--o| QC_DISPOSITION : "재작업 지시"
    INSPECTION_REQUEST ||--o| INSPECTION_REQUEST : "재검사 원 의뢰"
```

| 테이블 | 설명 | 성격 | 주요 키·제약 |
|---|---|---|---|
| `inspection_request` | 검사 의뢰 헤더. 유형, LOT, 출처 문서, 기준 스냅샷, 샘플 수, 상태, 판정 | 상태 변경 (version) | `(tenant_id, site_id, insp_no)` 유일, 진행 중 의뢰 LOT·유형·공정당 1건 |
| `inspection_result` | 샘플별(또는 의뢰 전체 sample_no 0) 결과와 샘플 합부 | 판정 전 수정 가능 | `(insp_request_id, sample_no)` 유일 |
| `inspection_result_item` | 검사 항목별 측정값(숫자·OK/NG), 규격 스냅샷, 자동 합부, 항목 판정, 불량 코드·개수 | 판정 전 수정 가능 | `(insp_result_id, item_seq)` 유일 |
| `qc_disposition` | 불합격 처리 1건(유형, 수량, 대상 LOT, 상태, 승인자, INV 조정·재작업 지시 연결) | 상태 변경 (version) | `(insp_request_id, disp_seq)` 유일 |

### 4.1 `inspection_request` 주요 컬럼

| 컬럼 | 설명 |
|---|---|
| `insp_no`, `insp_type` | 의뢰 번호(채번 INSP_REQUEST), 검사 유형 |
| `lot_id`, `item_id`, `lot_qty` | 대상 LOT(FK, LOT이 QC보다 앞 순서), 품목, 의뢰 시점 LOT 수량 |
| `source_type`, `source_event_id` | 의뢰 출처(RECEIPT/WIP_OP/PRODUCTION/SHIPMENT/MANUAL/REINSPECT), 출처 이벤트 id(중복 생성 방지) |
| `receipt_line_id`, `wo_id`, `wo_op_id`, `wip_op_record_id`, `ship_order_id` | 출처 문서 (INV·WO·PRD가 QC보다 앞 순서라 FK) |
| `supplier_id` | 수입검사 공급사 (공급사별 불합격률 집계) |
| `spec_id`, `spec_version`, `spec_snapshot` | 검사기준과 버전, 항목·규격 복사본(JSON) |
| `sample_size`, `accept_count` | 샘플 수, 허용 불합격 샘플 수(기본 0) |
| `status`, `proposed_judgement`, `judgement` | 상태, 자동 판정 제안, 확정 판정 |
| `judgement_reason_code`, `judgement_memo`, `judged_by`, `judged_at` | 판정 사유(제안과 다를 때 필수), 판정자·시각 |
| `disposition_state` | 불합격 처리 진행: NOT_REQUIRED / PENDING / PARTIAL / DONE |
| `prev_request_id` | 재검사의 원 의뢰 |

---

## 5. 상태 모델

### 5.1 검사 의뢰 (`inspection_request.status`)

```mermaid
stateDiagram-v2
    [*] --> REQUESTED: 의뢰 생성 - 자동 또는 수동
    REQUESTED --> IN_PROGRESS: 검사 시작 또는 첫 결과 저장
    IN_PROGRESS --> IN_PROGRESS: 결과 저장 반복
    IN_PROGRESS --> JUDGED: 판정 확정
    REQUESTED --> CANCELLED: 취소
    IN_PROGRESS --> CANCELLED: 취소
    JUDGED --> [*]
    CANCELLED --> [*]
```

| 전이 | 조건 | 기능 | 오류 |
|---|---|---|---|
| → REQUESTED | 대상 LOT이 종료 상태 아님, 같은 LOT·유형·공정에 진행 중 의뢰 없음 | QC-F01 | QC-E004, QC-E005 |
| REQUESTED → IN_PROGRESS | `start` 호출 또는 첫 결과 저장. 샘플·항목 행 생성 | QC-F02 | QC-E002 |
| IN_PROGRESS → JUDGED | 필수 항목 모두 입력, 판정 값 허용 범위 | QC-F03 | QC-E007, QC-E009 |
| REQUESTED/IN_PROGRESS → CANCELLED | 사유 필수. 대상 LOT이 PENDING_QC면 대체 의뢰가 있거나 LOT이 종료 상태일 때만 | QC-F01 | QC-E015 |
| JUDGED → (변경 없음) | 판정은 고치지 않는다. 재검사 의뢰(source REINSPECT)로 새 판정 | – | QC-E002 |

### 5.2 판정 (`inspection_request.judgement`)

| 판정 | 의미 | LOT 반영 (`applyQcResult`) | 후속 |
|---|---|---|---|
| PASS | 합격 | PENDING_QC → AVAILABLE (QC 보류면 해제) | 없음 |
| FAIL | 불합격 | ON_HOLD (보류 출처 QC) | QC-F04 불합격 처리 |
| CONDITIONAL | 조건부 합격(특채 대기) | ON_HOLD (보류 출처 QC) | 특채 처리 건 자동 생성 → QC-F05 |

### 5.3 불합격 처리 (`qc_disposition.status`)

```mermaid
stateDiagram-v2
    [*] --> REQUESTED: 처리 등록
    REQUESTED --> COMPLETED: 확정 - 반품 폐기 실행
    REQUESTED --> COMPLETED: 특채 승인 - LOT 가용
    REQUESTED --> APPROVED: 확정 - 재작업
    APPROVED --> COMPLETED: 재작업 지시 생성됨
    REQUESTED --> REJECTED: 특채 반려 또는 확정 반려
    REQUESTED --> CANCELLED: 등록 취소
    COMPLETED --> [*]
    REJECTED --> [*]
    CANCELLED --> [*]
```

| 유형 (`disposition`) | 확정·승인 시 처리 | 완료 조건 | 대상 |
|---|---|---|---|
| RETURN 반품 | `InventoryService.returnToSupplier` → 조정 문서 id 저장, LOT RETURNED(INV가 `closeIfEmpty`) | 즉시 COMPLETED | 입고 LOT(origin RECEIPT), 공급사 있음 |
| SCRAP 폐기 | `InventoryService.scrap` → 조정 문서 id, LOT SCRAPPED | 즉시 COMPLETED | 모든 LOT |
| REWORK 재작업 | `QcDispositionDecided` 발행 → WO가 재작업 지시 생성 | WO의 `WorkOrderCreated` 수신 시 COMPLETED | 생산 LOT(SF/FG) |
| CONCESSION 특채 | QC_MGR 승인 → `applyQcResult(CONCESSION)` → LOT AVAILABLE | 승인 시 COMPLETED | 모든 LOT |

> `qc_disposition.status` 값은 기준 문서 §7에 없는 **추가 상태 코드**다(REQUESTED·APPROVED·COMPLETED·REJECTED·CANCELLED).

---

## 6. 기능 명세

> 공통 파이프라인: 인증 → 테넌트·사이트 → 멱등성 → 단위 환산 → 검증 → 잠금 → 처리 → outbox → 커밋.
> 잠금 순서: 검사 의뢰 → (처리 건) → LOT(id 오름차순, LOT 서비스 안) → 재고 잔량(INV) → 채번 시퀀스.

### QC-F01 검사 의뢰 생성

| 구분 | 내용 |
|---|---|
| 단계 | C |
| 호출 | 이벤트 구독(자동): `MaterialReceived`, `WipOperationReported`, `ProductionReceived`. 수동: W-QC-01, T-QC-02, `POST /api/v1/qc/inspection-requests`. 내부: `QcService.createRequest(type, lotId, ref)` |
| 권한 | 자동은 시스템 사용자. 수동 `QC_REQUEST_CREATE`, 취소 `QC_REQUEST_CANCEL` |
| 입력 | `inspType`, `lotId`(또는 `lotNo` 스캔), `ref{sourceType, eventId?, receiptLineId?, woId?, woOpId?, wipOpRecordId?, shipOrderId?}`, `sampleSize?`, `inspectorId?`, `dueAt?`, `prevRequestId?`(재검사), `holdLot?`(수동 의뢰 시 LOT 보류), `client_request_id`(수동) |
| 출력 | 의뢰 `{id, inspNo, status, specVersion, sampleSize}` |
| 이벤트 | `InspectionRequested` |

**자동 생성 조건 (구독 처리)**

| 구독 이벤트 | 조건 | 검사 유형 | 출처 문서 |
|---|---|---|---|
| `MaterialReceived` (INV) | 입고 행의 품목 `item_site.qc_on_receipt = true` | RECEIVING | receipt_line_id, supplier_id. 행의 LOT마다 1건 |
| `WipOperationReported` (PRD) | 완료 실적(`completed = true`)이고 공정 스냅샷 `wo_operation.qc_required = true` | IN_PROCESS | wo_id, wo_op_id, wip_op_record_id |
| `ProductionReceived` (PRD) | 품목 `item_site.qc_on_final = true` | FINAL | wo_id, 생산입고 LOT |
| (수동) | 출하 전 검사 | SHIPPING | ship_order_id (1차는 수동, 2차 자동 옵션) |

**검증 (순서대로)**

1. 같은 `source_event_id` + LOT으로 만든 의뢰가 있으면 건너뜀(구독 중복 전달, 오류 아님).
2. LOT 존재·같은 사이트 → LOT-E001
3. LOT이 종료 상태가 아님, 기본 LOT 아님 → QC-E004
4. 같은 LOT·유형·공정에 REQUESTED/IN_PROGRESS 의뢰 없음 → QC-E005 (자동이면 건너뜀)
5. 검사기준 조회: 품목 × 유형의 APPROVED·활성 기준 중 최신 버전. 없으면 `qc.no_spec_policy` = MANUAL이면 기준 없이 생성(항목 없음, 수동 판정), BLOCK이면 QC-E003
6. 수동 RECEIVING·FINAL 의뢰는 LOT이 PENDING_QC 또는 ON_HOLD여야 함. AVAILABLE LOT 재검사는 `holdLot = true` 권장(경고) → QC-E004 / 409 warnings
7. 재검사: `prevRequestId`가 JUDGED 상태 → QC-E002

**처리**

1. 번호: `NumberingService.next('INSP_REQUEST', {siteId, bizDate})`.
2. 샘플 수 = 입력값 ?? 기준 샘플 수 ?? `qc.default_sample_size`. LOT 수량(개수 단위 품목)보다 크면 LOT 수량으로 줄인다.
3. `inspection_request` INSERT: status REQUESTED, spec_snapshot(항목 seq, 이름, 측정 유형, LSL, USL, 목표값, 단위, 필수 여부, 불량 코드, 허용 불량 수), lot_qty, supplier_id(입고 LOT의 공급사), disposition_state NOT_REQUIRED.
4. 공정검사이고 `qc.hold_wip_on_request = true`, 또는 수동 `holdLot = true`면 `LotService.hold([lotId], reason=QC_WAIT)` — 이 보류는 MANUAL 출처라 판정 PASS 후 QC가 `release`한다.
5. `OutboxService.append(InspectionRequested)`.

> LOT 상태(PENDING_QC)는 LOT 생성(`LotService.create`)·생산입고(`toStock`) 때 LOT 파트가 같은 `item_site` 플래그로 이미 정한다. QC는 의뢰만 만든다.

**취소**: `POST /{id}/cancel` (사유 필수). 판정 완료 의뢰는 취소 불가(QC-E015). LOT이 PENDING_QC로 남는 취소는 새 의뢰를 같은 트랜잭션에서 만들 때(`replaceWith`)만 허용한다.

### QC-F02 검사 결과 입력

| 구분 | 내용 |
|---|---|
| 단계 | C |
| 호출 | W-QC-02(PC), T-QC-01(태블릿), `POST /{id}/start`, `PUT /api/v1/qc/inspection-requests/{id}/results` |
| 권한 | `QC_RESULT_INPUT` |
| 입력 | `samples[]: {sampleNo, inspectedQty?, memo?, items[]: {itemSeq, measuredValue?(문자열 숫자), textValue?(OK/NG), defectCodeId?, defectCount?, itemJudgement?(수동 덮어쓰기)}}`, `version`, `client_request_id` |
| 출력 | 샘플별 합부, 항목별 자동 합부, 의뢰 `proposedJudgement`, 미입력 필수 항목 수 |
| 이벤트 | 없음 (판정 확정 때 발행) |

**시작 (`start`)**: REQUESTED → IN_PROGRESS, `started_at`, 검사자 = 요청 사용자. 기준 스냅샷으로 샘플 1..n의 `inspection_result`와 항목 행을 만든다(측정값 NULL). 기준이 없으면 샘플 0 한 행만.

**검증**

1. 의뢰 상태 REQUESTED 또는 IN_PROGRESS → QC-E002 (REQUESTED면 자동 시작)
2. 스캔한 LOT이 의뢰 LOT과 같음(단말) → QC-E017
3. 샘플 번호 0..sample_size → QC-E016
4. 숫자 항목: 숫자 형식, 소수 6자리 이하 → QC-E006
5. OK/NG 항목: `OK`·`NG`만, 불량 개수 ≥ 0 → QC-E006
6. version 일치(동시 편집) → PLT-E015

**처리 (자동 판정 제안)**

| 대상 | 규칙 |
|---|---|
| 항목 자동 합부 `auto_result` | 숫자: (LSL 없음 또는 값 ≥ LSL) 그리고 (USL 없음 또는 값 ≤ USL) → PASS. OK/NG: `OK`이고 불량 개수 ≤ 허용 불량 수 → PASS. 값이 없으면 NULL |
| 항목 판정 `item_judgement` | 검사자가 덮어쓰면 그 값(`is_overridden = true`), 아니면 `auto_result` |
| 샘플 합부 `result_judgement` | 모든 필수 항목 판정이 있고 하나라도 FAIL이면 FAIL, 모두 PASS면 PASS, 미입력이 있으면 NULL |
| 의뢰 제안 `proposed_judgement` | 모든 샘플 합부가 있을 때: FAIL 샘플 수 > `accept_count`면 FAIL, 아니면 PASS. 미완료면 NULL |
| 불량 수량 `defect_qty` | 샘플의 항목 불량 개수 합(같은 불량 코드는 큰 값 하나) |

- 결과 저장은 여러 번 할 수 있다(판정 전). 저장할 때마다 제안을 다시 계산한다.
- `qc.auto_judgement_mode = AUTO_CONFIRM`이고 제안이 PASS면 저장 직후 QC-F03을 시스템이 실행한다(불합격은 항상 사람이 확정).
- 측정값은 2차 SPC가 그대로 쓴다(값, LSL/USL 스냅샷, 측정 시각, 샘플 번호).

### QC-F03 판정 확정

| 구분 | 내용 |
|---|---|
| 단계 | C |
| 호출 | W-QC-02, T-QC-01, `POST /api/v1/qc/inspection-requests/{id}/judge` |
| 권한 | `QC_JUDGE`. 제안이 FAIL인데 PASS로 확정하려면 `QC_JUDGE_OVERRIDE` |
| 입력 | `judgement`(PASS/FAIL/CONDITIONAL), `reasonCode?`, `memo?`, `version`, `client_request_id` |
| 출력 | 판정, LOT 상태, 자동 생성된 특채 처리 건 id(조건부일 때) |
| 이벤트 | `InspectionJudged`, (LOT) `LotStatusChanged` |

**검증**

1. 의뢰 IN_PROGRESS → QC-E002
2. 필수 항목 모두 입력(기준 없는 의뢰는 생략) → QC-E007
3. 판정 ≠ 제안이면 사유 필수(`qc.override_reason_required`) → QC-E008
4. CONDITIONAL은 제안 FAIL(또는 기준 없음)일 때만 → QC-E009
5. 제안 FAIL → PASS 확정은 `QC_JUDGE_OVERRIDE` 권한 → PLT-E002
6. 대상 LOT이 종료 상태가 아님 → QC-E004

**처리 (트랜잭션 안 순서)**

1. 의뢰 `FOR UPDATE`.
2. `inspection_request` UPDATE: status JUDGED, judgement, judged_by/at, 사유, disposition_state(PASS → NOT_REQUIRED, 그 밖 → PENDING).
3. `LotService.applyQcResult(lotId, judgement, ref{INSPECTION_REQUEST, id, inspNo})` — LOT 상태·재고 상태(STS)가 같은 트랜잭션에서 바뀐다.
4. 의뢰 때 QC가 건 대기 보류(QC_WAIT)가 있고 판정 PASS면 `LotService.release([lotId], reason=QC_PASSED)`.
5. CONDITIONAL이면 `qc_disposition` INSERT(CONCESSION, qty = LOT 현재 잔량, REQUESTED) → QC-F05 승인함에 표시.
6. 판정 ≠ 제안이면 `AuditService.record`(before: 제안, after: 판정, 사유).
7. `OutboxService.append(InspectionJudged)`.

### QC-F04 불합격 처리

| 구분 | 내용 |
|---|---|
| 단계 | C |
| 호출 | W-QC-03, `POST /api/v1/qc/dispositions`(등록), `POST /{id}/confirm`(확정), `POST /{id}/reject`, `POST /{id}/cancel` |
| 권한 | 등록 `QC_DISPOSITION_REQUEST`(QC), 확정·반려 `QC_DISPOSITION_CONFIRM`(QC_MGR) |
| 입력 (등록) | `inspRequestId`, `lines[]: {disposition, qty: Quantity, locationId?, supplierId?, reasonCode, memo?}`, `confirmNow?`, `client_request_id` |
| 출력 | 처리 건 `{id, dispNo, disposition, status, targetLotNo, invAdjustmentId?}` |
| 이벤트 | 확정 시 `QcDispositionDecided` (건마다) |

**검증 (등록)**

1. 의뢰 JUDGED이고 판정 FAIL 또는 CONDITIONAL → QC-E012
2. 대상 LOT이 종료 상태 아님, 상태 ON_HOLD → QC-E004
3. 수량 > 0, (진행 중·완료 처리 건 수량 + 새 수량) ≤ 의뢰 LOT의 현재 잔량 + 이미 분할된 처리 건 수량 → QC-E010
4. RETURN: LOT origin RECEIPT이고 공급사(입력 또는 LOT의 공급사) 있음 → QC-E011
5. REWORK: LOT 구분 SF/FG → QC-E011
6. 여러 로케이션에 있는 LOT의 부분 처리는 `locationId` 필수 → LOT-E033
7. `confirmNow = true`면 확정 권한 필요. `qc.disposition_confirm_required = false`면 등록 권한으로 확정 가능 → PLT-E002

**처리 (등록)**: `qc_disposition` INSERT(status REQUESTED, disp_seq, lot_id = 의뢰 LOT, source_lot_id = 의뢰 LOT), 의뢰 disposition_state 갱신. `confirmNow`면 이어서 확정.

**처리 (확정, 건마다 한 트랜잭션)**

1. 처리 건 `FOR UPDATE`, status REQUESTED → QC-E014.
2. CONCESSION은 확정 대상이 아님(QC-F05로) → QC-E014.
3. **부분 수량 분할**: 처리 수량 < 대상 LOT 잔량이면 `LotService.split(lotId, [{qty, locationId}], reason=QC_DISPOSITION)` → 자식 LOT(ON_HOLD, 보류 출처 QC, 판정 상속)을 처리 대상으로 바꾼다(`lot_id = 자식`). 전량이면 원 LOT 그대로.
4. 유형별 실행:
   - RETURN: `InventoryService.returnToSupplier({lotId, qty, locationId, supplierId, reasonCode, ref{QC_DISPOSITION, id, dispNo}})` → `inv_adjustment_id` 저장 → status COMPLETED. (INV가 잔량 0이면 `LotService.closeIfEmpty(RETURNED)`)
   - SCRAP: `InventoryService.scrap({...})` → `inv_adjustment_id` → COMPLETED. (LOT SCRAPPED)
   - REWORK: status APPROVED. LOT은 ON_HOLD 유지.
5. approved_by/at 기록, `OutboxService.append(QcDispositionDecided)`.
6. 의뢰 disposition_state 재계산: 처리 완료 수량 = 판정 시 LOT 수량이면 DONE, 일부면 PARTIAL.

**재작업 연결**: WO가 `QcDispositionDecided`(REWORK)를 받아 재작업 지시를 만들고 `WorkOrderCreated`(data.sourceRef = {type: QC_DISPOSITION, id})를 발행한다. QC는 이를 구독해 `rework_wo_id`를 저장하고 COMPLETED로 바꾼다. 재작업 지시의 지정 LOT은 ON_HOLD 상태로 투입된다(PRD 규칙: 재작업 지시에 지정된 LOT은 보류여도 투입 허용). 재작업 후 생산 LOT은 다시 검사 의뢰된다(공정·최종 검사 설정).

**반려·취소**: 반려(QC_MGR)는 사유 필수, REJECTED. 취소(등록자·QC_MGR)는 CANCELLED. 둘 다 LOT은 ON_HOLD로 남고, 다른 처리를 다시 등록한다.

### QC-F05 특채 승인

| 구분 | 내용 |
|---|---|
| 단계 | C |
| 호출 | W-QC-04(승인함), `POST /api/v1/qc/dispositions/{id}/approve`, `/reject` |
| 권한 | `QC_CONCESSION_APPROVE` (기본 QC_MGR, D-QC-03 지정 승인자는 역할 매핑으로) |
| 입력 | `approve`(true/false), `concessionCondition`(사용 조건: 사용처·기간·고객 승인 번호 등, 승인 시 필수), `memo?`, `version`, `client_request_id` |
| 출력 | 처리 건 상태, LOT 상태 |
| 이벤트 | `QcDispositionDecided`, (LOT) `LotStatusChanged` |

**검증**

1. 처리 건 CONCESSION·REQUESTED → QC-E014
2. 승인자 ≠ 등록자(판정자), `qc.concession_self_approval = false`일 때 → QC-E013
3. 승인 시 사용 조건 필수 → PLT-E011
4. 대상 LOT ON_HOLD, 판정 FAIL 또는 CONDITIONAL → QC-E004

**처리 (승인)**

1. 처리 건 `FOR UPDATE`.
2. 부분 수량이면 QC-F04 처리 3과 같이 분할 후 자식 LOT을 대상으로.
3. `LotService.applyQcResult(targetLotId, CONCESSION, ref{QC_DISPOSITION, id})` → LOT AVAILABLE, `qc_judgement = CONCESSION`, LOT 쪽 감사로그.
4. 처리 건 UPDATE: status COMPLETED, approved_by/at, concession_condition. `AuditService.record`(qc_disposition, 승인).
5. `LotStatusChanged`(LOT), `QcDispositionDecided`.

**반려**: status REJECTED, 반려 사유. LOT ON_HOLD 유지.

### QC-F06 불량 집계 조회

| 구분 | 내용 |
|---|---|
| 단계 | C |
| 호출 | W-QC-05, `GET /api/v1/qc/defect-stats`, 엑셀 다운로드(IF-F02) |
| 권한 | `QC_DEFECT_STATS` |
| 입력 | `from`, `to`(업무 일자), `source`(PRD/QC/ALL), `groupBy`(DEFECT_CODE / OPERATION / LINE / ITEM / SUPPLIER / INSP_TYPE / DAY / WEEK / MONTH), 필터(itemId, workCenterId, supplierId, inspType) |
| 출력 | `rows[{key, keyName, defectQty, inspectedQty?, defectRate?, failCount?, inspCount?, failRate?}]`, 상위 5개 파레토 누적 비율 |
| 이벤트 | 없음 |

| 집계 | 출처 (읽기 전용) | 계산 |
|---|---|---|
| 공정 불량 수량 | PRD `defect_record` + `wip_op_record`(공정·라인·일자) | 불량 코드·공정·라인·일자별 합계, 불량률 = 불량 / (양품 + 불량) |
| 검사 불량 수량 | QC `inspection_result_item.defect_count` + `inspection_result` | 불량 코드·품목·유형별 합계 |
| 검사 불합격률 | QC `inspection_request` (JUDGED) | 불합격 건수 / 판정 건수, 공급사·품목·유형별 |
| 불합격 처리 현황 | QC `qc_disposition` | 유형별 수량(반품·폐기·재작업·특채) |

- 업무 일자는 사이트 현지 날짜로 묶는다. 불량 코드 이름은 MD `defect_code` + 다국어.
- 대용량은 일별 집계 테이블을 2차에 둔다(OI-QC-04). 1차는 조회 시 집계(최대 기간 366일).

---

## 7. 비즈니스 규칙

| ID | 규칙 | 강제 수준 |
|---|---|---|
| BR-QC-01 | 검사 대상 설정(`qc_on_receipt`, `qc_required`, `qc_on_final`)이 켜진 업무가 일어나면 의뢰를 자동 생성한다 | 코어 강제 (이벤트 구독) |
| BR-QC-02 | 한 LOT·한 검사 유형·한 공정에 진행 중 의뢰는 하나다 | DB 제약 |
| BR-QC-03 | 같은 이벤트로 의뢰를 두 번 만들지 않는다(`source_event_id`) | DB 제약 |
| BR-QC-04 | 판정은 의뢰 시점 기준 스냅샷으로 계산한다 | 코어 강제 |
| BR-QC-05 | 시스템은 판정을 제안만 하고 검사자가 확정한다. 불합격은 자동 확정하지 않는다 | 설정(`qc.auto_judgement_mode`) |
| BR-QC-06 | 제안과 다른 판정은 사유를 남기고, 불합격 제안을 합격으로 바꾸려면 상위 권한이 필요하다 | 코어 강제 |
| BR-QC-07 | 판정 확정과 LOT 상태 반영은 같은 트랜잭션이다 | 코어 강제 |
| BR-QC-08 | 판정 후 결과·판정은 바꾸지 않는다. 재검사 의뢰로 새 판정을 낸다 | 코어 강제 |
| BR-QC-09 | 불합격·조건부 LOT은 보류되며, QC 처리(반품·폐기·재작업·특채·재검사 합격)로만 풀린다 | 코어 강제 (LOT BR-LOT-06) |
| BR-QC-10 | 부분 수량 처리는 LOT을 먼저 분할한 뒤 처리한다 | 코어 강제 |
| BR-QC-11 | 반품은 입고 LOT(공급사 있음)만, 재작업은 생산 LOT(SF/FG)만 가능하다 | 코어 강제 |
| BR-QC-12 | 특채는 품질 관리자 승인과 사용 조건이 필요하고, 자기 승인은 금지한다 | 코어 강제 (설정으로 완화) |
| BR-QC-13 | 처리 수량 합계는 판정 LOT 수량을 넘을 수 없다 | 코어 강제 |
| BR-QC-14 | 측정값은 숫자 그대로 저장하고 규격(LSL·USL)도 함께 복사한다 | 코어 강제 (SPC 대비) |
| BR-QC-15 | LOT 미관리 품목(기본 LOT)은 검사 의뢰 대상이 아니다 | 코어 강제 (MD 설정 검증) |

---

## 8. 설정 항목

| 키 | 범위 | 기본값 | 설명 |
|---|---|---|---|
| `qc.auto_judgement_mode` | ITEM_SITE | PROPOSE | PROPOSE 제안만 / AUTO_CONFIRM 합격 제안은 자동 확정 / OFF 제안 없음 |
| `qc.no_spec_policy` | SITE | MANUAL | 검사기준 없을 때: MANUAL 기준 없이 의뢰(수동 판정) / BLOCK 의뢰 오류 |
| `qc.default_sample_size` | ITEM_SITE | 1 | 기준에 샘플 수가 없을 때 |
| `qc.override_reason_required` | TENANT | true | 제안과 다른 판정 시 사유 필수 |
| `qc.disposition_confirm_required` | SITE | true | 불합격 처리 확정에 QC_MGR 확정 단계 필요 |
| `qc.concession_self_approval` | TENANT | false | 특채 자기 승인 허용 |
| `qc.hold_wip_on_request` | SITE | false | 공정검사 의뢰 시 공정 LOT 보류(판정까지 다음 공정 차단) |
| `qc.defect_stats_max_days` | TENANT | 366 | 불량 집계 최대 조회 기간 |

> 검사 대상 여부(`qc_on_receipt`, `qc_on_final`)는 MD `item_site`, 공정검사 여부(`qc_required`)는 MD 라우팅 공정(WO 스냅샷 `wo_operation`) 속성이다.

---

## 9. 권한

| 권한 코드 | 설명 | 기본 부여 역할 |
|---|---|---|
| `QC_VIEW` | 검사 의뢰·결과 조회 | 전체 역할 |
| `QC_REQUEST_CREATE` | 수동 검사 의뢰 | QC, QC_MGR, WAREHOUSE |
| `QC_REQUEST_CANCEL` | 의뢰 취소 | QC_MGR |
| `QC_RESULT_INPUT` | 결과 입력 | QC, QC_MGR, LEADER(공정검사) |
| `QC_JUDGE` | 판정 확정 | QC, QC_MGR |
| `QC_JUDGE_OVERRIDE` | 불합격 제안을 합격으로 확정 | QC_MGR |
| `QC_DISPOSITION_REQUEST` | 불합격 처리 등록 | QC, QC_MGR |
| `QC_DISPOSITION_CONFIRM` | 불합격 처리 확정·반려 | QC_MGR |
| `QC_CONCESSION_APPROVE` | 특채 승인·반려 | QC_MGR |
| `QC_DEFECT_STATS` | 불량 집계 조회 | QC, QC_MGR, PLANNER, LEADER, VIEWER |

---

## 10. 화면

| 화면 ID | 이름 | 사용자 | 주요 항목·동작 |
|---|---|---|---|
| W-QC-01 | 검사 의뢰 목록 | 품질 | 조건(유형, 상태, 품목, LOT, 공급사, 기간, 지연). 의뢰 번호, LOT, 수량, 경과 시간. 수동 의뢰·취소·재검사 의뢰 |
| W-QC-02 | 검사 결과 입력·판정 | 품질 | 기준 스냅샷 항목 × 샘플 격자 입력, 규격 이탈 빨간색, 자동 합부·제안 표시, 판정 확정(사유) |
| W-QC-03 | 불합격 처리 | 품질 | 불합격·조건부 의뢰 목록(처리 대기 수량), 처리 행 추가(유형·수량·위치·사유), 확정·반려, INV 조정 문서·재작업 지시 링크 |
| W-QC-04 | 특채 승인함 | 품질 관리자 | 대기 특채 목록, 측정값 요약, 사용 조건 입력, 승인·반려 |
| W-QC-05 | 불량 집계 | 품질·생산 | 기간·기준 선택, 파레토 차트, 공급사 불합격률, 엑셀 |
| T-QC-01 | 검사 결과 입력(태블릿) | 검사원 | LOT 스캔 → 의뢰 자동 선택, 항목 하나씩 큰 입력칸, 규격 이탈 시 색·소리, 판정 확정 |
| T-QC-02 | LOT 스캔 검사 의뢰 | 검사원·창고 | LOT 스캔 → 유형 선택 → 수동 의뢰(보류 여부) |

---

## 11. API

| 메서드 | 경로 | 기능 ID | 요청 주요 필드 | 응답 주요 필드 |
|---|---|---|---|---|
| GET | `/api/v1/qc/inspection-requests` | F01 | inspType, status, itemId, lotNo, supplierId, from, to, page, size | items[{id, inspNo, inspType, lotNo, status, judgement}] |
| GET | `/api/v1/qc/inspection-requests/{id}` | F02 | – | 의뢰, specSnapshot, samples[items[]], dispositions[] |
| POST | `/api/v1/qc/inspection-requests` | F01 | client_request_id, inspType, lotId/lotNo, sampleSize, prevRequestId, holdLot | id, inspNo, status |
| POST | `/api/v1/qc/inspection-requests/{id}/cancel` | F01 | client_request_id, reasonCode, replaceWith? | status |
| POST | `/api/v1/qc/inspection-requests/{id}/start` | F02 | client_request_id | status, samples[] |
| PUT | `/api/v1/qc/inspection-requests/{id}/results` | F02 | client_request_id, version, samples[{sampleNo, items[{itemSeq, measuredValue, textValue, defectCodeId, defectCount, itemJudgement}]}] | samples[{sampleNo, resultJudgement}], proposedJudgement, missingRequired, version |
| POST | `/api/v1/qc/inspection-requests/{id}/judge` | F03 | client_request_id, version, judgement, reasonCode, memo | judgement, lotStatus, concessionDispositionId |
| POST | `/api/v1/qc/dispositions` | F04 | client_request_id, inspRequestId, lines[{disposition, qty{value,unit}, locationId, supplierId, reasonCode}], confirmNow | items[{id, dispNo, status}] |
| POST | `/api/v1/qc/dispositions/{id}/confirm` | F04 | client_request_id, version, memo | status, targetLotNo, invAdjustmentId |
| POST | `/api/v1/qc/dispositions/{id}/reject` | F04·F05 | client_request_id, reason | status |
| POST | `/api/v1/qc/dispositions/{id}/cancel` | F04 | client_request_id, reason | status |
| POST | `/api/v1/qc/dispositions/{id}/approve` | F05 | client_request_id, version, concessionCondition, memo | status, lotStatus |
| GET | `/api/v1/qc/dispositions` | F04·F05 | status, disposition, from, to | items[] (승인함은 status=REQUESTED&disposition=CONCESSION) |
| GET | `/api/v1/qc/defect-stats` | F06 | from, to, source, groupBy, 필터 | rows[], pareto[] |

내부 서비스:

| 서비스.메서드 | 호출자 | 설명 |
|---|---|---|
| `QcService.createRequest(type, lotId, ref)` | QC 이벤트 구독, 화면 | QC-F01 |
| `QcQuery.latestJudgement(lotId)` / `requestsOfLots(lotIds)` | LOT 추적 보강, INV 출하 확인 | 조회 (다른 파트는 테이블 직접 읽기도 가능) |

QC가 호출하는 다른 파트 서비스:

| 서비스.메서드 | 용도 |
|---|---|
| `NumberingService.next('INSP_REQUEST', ctx)` | 의뢰 번호 |
| `LotQuery.getByNo` / `LotService.applyQcResult(lotId, judgement, ref)` | LOT 조회, 판정·특채 반영 |
| `LotService.hold` / `release` | 공정검사 대기 보류·해제 |
| `LotService.split(lotId, parts, reason)` | 부분 수량 처리 |
| `InventoryService.returnToSupplier(cmd)` → adjustmentId | 반품 |
| `InventoryService.scrap(cmd)` → adjustmentId | 폐기 |
| `OutboxService.append`, `AuditService.record`, `IdempotencyService.run`, `ConfigService.get` | 공통 |

---

## 12. 이벤트

### 12.1 발행

| 이벤트 | 시점 | data 필드 |
|---|---|---|
| `InspectionRequested` | 의뢰 생성 | inspRequestId, inspNo, inspType, lotId, lotNo, itemId, sourceType, sampleSize, dueAt |
| `InspectionJudged` | 판정 확정 | inspRequestId, inspNo, inspType, lotId, lotNo, itemId, judgement, proposedJudgement, judgedAt, defectQty, failedItems[{itemSeq, name, value, lsl, usl}], supplierId |
| `QcDispositionDecided` | 처리 확정(RETURN·SCRAP·REWORK), 특채 승인 | dispositionId, dispNo, inspRequestId, disposition, lotId, lotNo, itemId, qty, unit, reasonCode, invAdjustmentId, concessionCondition |

### 12.2 구독

| 이벤트 | 발행 | 처리 |
|---|---|---|
| `MaterialReceived` | INV | 입고 행 LOT마다 `qc_on_receipt` 확인 → RECEIVING 의뢰 (QC-F01) |
| `WipOperationReported` | PRD | 완료 실적 + `wo_operation.qc_required` → IN_PROCESS 의뢰 |
| `ProductionReceived` | PRD | `qc_on_final` → FINAL 의뢰 |
| `WorkOrderCreated` | WO | `data.sourceRef.type = QC_DISPOSITION`이면 재작업 처리 건에 `rework_wo_id` 저장, COMPLETED |

- 구독 처리는 `eventId`로 중복 제거하고(`source_event_id`), 실패하면 발행기 재시도 규칙(PLT)을 따른다.
- `WorkOrderCreated` 구독은 기준 문서 §8에 없는 **추가 구독**이다. WO는 재작업 지시의 `sourceRef`를 이벤트 data에 넣어야 한다.

---

## 13. 오류 코드

| 코드 | 메시지 키 | 의미 |
|---|---|---|
| QC-E001 | `qc.error.request_not_found` | 검사 의뢰 없음 |
| QC-E002 | `qc.error.invalid_request_status` | 의뢰 상태에서 허용되지 않는 작업 (판정 후 결과 수정 등) |
| QC-E003 | `qc.error.spec_not_found` | 검사기준 없음 (`qc.no_spec_policy = BLOCK`) |
| QC-E004 | `qc.error.lot_not_inspectable` | LOT 상태가 검사·처리 대상이 아님 (종료, 기본 LOT, 보류 아님 등) |
| QC-E005 | `qc.error.duplicate_open_request` | 같은 LOT·유형·공정에 진행 중 의뢰 있음 |
| QC-E006 | `qc.error.invalid_measurement` | 측정값 형식·자릿수 오류, OK/NG 값 오류 |
| QC-E007 | `qc.error.required_item_missing` | 필수 검사 항목 미입력 |
| QC-E008 | `qc.error.override_reason_required` | 제안과 다른 판정에 사유 없음 |
| QC-E009 | `qc.error.judgement_not_allowed` | 허용되지 않는 판정 (합격 제안에 조건부 등) |
| QC-E010 | `qc.error.disposition_qty_exceeded` | 처리 수량 합계가 LOT 수량 초과 |
| QC-E011 | `qc.error.disposition_type_not_allowed` | 처리 유형 불가 (생산 LOT 반품, 자재 LOT 재작업, 공급사 없음) |
| QC-E012 | `qc.error.not_failed` | 불합격·조건부 판정 의뢰가 아님 |
| QC-E013 | `qc.error.self_approval` | 등록자·판정자가 특채 승인 |
| QC-E014 | `qc.error.invalid_disposition_status` | 처리 건 상태에서 허용되지 않는 작업 |
| QC-E015 | `qc.error.cancel_not_allowed` | 판정 완료 또는 대체 의뢰 없는 취소 |
| QC-E016 | `qc.error.invalid_sample` | 샘플 번호 범위 오류 |
| QC-E017 | `qc.error.lot_mismatch` | 스캔한 LOT이 의뢰 LOT과 다름 |

---

## 14. DDL

```sql
-- =====================================================================
-- QC 파트 DDL (MariaDB 10.11)
-- 선행: PLT(site, 공통 규칙 §14.1), MD(item, partner, location, defect_code,
--       inspection_spec, inspection_spec_item), UNIT(unit), LOT(lot),
--       INV(receipt_line, ship_order, inventory_adjustment), WO(work_order, wo_operation), PRD(wip_op_record)
-- =====================================================================

CREATE TABLE inspection_request (
    id                     uuid         PRIMARY KEY,
    tenant_id              uuid NOT NULL,
    site_id                uuid NOT NULL,
    insp_no                varchar(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin NOT NULL,
    insp_type              varchar(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    lot_id                 uuid NOT NULL,
    item_id                uuid NOT NULL,
    lot_qty                decimal(18,6) NOT NULL,
    source_type            varchar(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    source_event_id        uuid,
    receipt_line_id        uuid,
    wo_id                  uuid,
    wo_op_id               uuid,
    wip_op_record_id       uuid,
    ship_order_id          uuid,
    supplier_id            uuid,
    prev_request_id        uuid,
    spec_id                uuid,
    spec_version           varchar(20) CHARACTER SET ascii COLLATE ascii_bin,
    spec_snapshot          json NOT NULL DEFAULT '[]',
    sample_size            int NOT NULL DEFAULT 1,
    accept_count           int NOT NULL DEFAULT 0,
    status                 varchar(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'REQUESTED',
    proposed_judgement     varchar(20) CHARACTER SET ascii COLLATE ascii_bin,
    judgement              varchar(20) CHARACTER SET ascii COLLATE ascii_bin,
    judgement_reason_code  varchar(30) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin,
    judgement_memo         text,
    disposition_state      varchar(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'NOT_REQUIRED',
    inspector_id           uuid,
    requested_at           datetime(6) NOT NULL DEFAULT current_timestamp(6),
    due_at                 datetime(6),
    started_at             datetime(6),
    judged_at              datetime(6),
    judged_by              uuid,
    cancelled_at           datetime(6),
    cancelled_by           uuid,
    cancel_reason          varchar(200),
    ext                    json NOT NULL DEFAULT '{}',
    created_at             datetime(6) NOT NULL DEFAULT current_timestamp(6),
    created_by             uuid NOT NULL,
    updated_at             datetime(6) NOT NULL DEFAULT current_timestamp(6),
    updated_by             uuid NOT NULL,
    version                int NOT NULL DEFAULT 0,
    CONSTRAINT uq_insp_no UNIQUE (tenant_id, site_id, insp_no),
    -- FIRST/MID/LAST_PIECE는 2차 초·중·종물 검사용 예약 값
    CONSTRAINT ck_insp_type CHECK (insp_type IN ('RECEIVING','IN_PROCESS','FINAL','SHIPPING','FIRST_PIECE','MID_PIECE','LAST_PIECE')),
    CONSTRAINT ck_insp_source CHECK (source_type IN ('RECEIPT','WIP_OP','PRODUCTION','SHIPMENT','MANUAL','REINSPECT')),
    CONSTRAINT ck_insp_status CHECK (status IN ('REQUESTED','IN_PROGRESS','JUDGED','CANCELLED')),
    CONSTRAINT ck_insp_judgement CHECK (judgement IS NULL OR judgement IN ('PASS','FAIL','CONDITIONAL')),
    CONSTRAINT ck_insp_proposed CHECK (proposed_judgement IS NULL OR proposed_judgement IN ('PASS','FAIL')),
    CONSTRAINT ck_insp_judged CHECK (
        (status = 'JUDGED' AND judgement IS NOT NULL AND judged_at IS NOT NULL AND judged_by IS NOT NULL)
     OR (status <> 'JUDGED' AND judgement IS NULL)
    ),
    CONSTRAINT ck_insp_cancelled CHECK ((status = 'CANCELLED') = (cancelled_at IS NOT NULL)),
    CONSTRAINT ck_insp_started CHECK (status = 'REQUESTED' OR status = 'CANCELLED' OR started_at IS NOT NULL),
    CONSTRAINT ck_insp_disp_state CHECK (disposition_state IN ('NOT_REQUIRED','PENDING','PARTIAL','DONE')),
    CONSTRAINT ck_insp_sample CHECK (sample_size >= 0 AND accept_count >= 0),
    CONSTRAINT ck_insp_qty CHECK (lot_qty >= 0),
    CONSTRAINT ck_insp_reinspect CHECK (source_type <> 'REINSPECT' OR prev_request_id IS NOT NULL),
    CONSTRAINT fk_inspection_request_site_id FOREIGN KEY (site_id) REFERENCES site(id),
    CONSTRAINT fk_inspection_request_lot_id FOREIGN KEY (lot_id) REFERENCES lot(id),
    CONSTRAINT fk_inspection_request_item_id FOREIGN KEY (item_id) REFERENCES item(id),
    CONSTRAINT fk_inspection_request_receipt_line_id FOREIGN KEY (receipt_line_id) REFERENCES receipt_line(id),
    CONSTRAINT fk_inspection_request_wo_id FOREIGN KEY (wo_id) REFERENCES work_order(id),
    CONSTRAINT fk_inspection_request_wo_op_id FOREIGN KEY (wo_op_id) REFERENCES wo_operation(id),
    CONSTRAINT fk_inspection_request_wip_op_record_id FOREIGN KEY (wip_op_record_id) REFERENCES wip_op_record(id),
    CONSTRAINT fk_inspection_request_ship_order_id FOREIGN KEY (ship_order_id) REFERENCES ship_order(id),
    CONSTRAINT fk_inspection_request_supplier_id FOREIGN KEY (supplier_id) REFERENCES partner(id),
    CONSTRAINT fk_inspection_request_prev_request_id FOREIGN KEY (prev_request_id) REFERENCES inspection_request(id),
    CONSTRAINT fk_inspection_request_spec_id FOREIGN KEY (spec_id) REFERENCES inspection_spec(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
ALTER TABLE inspection_request
    ADD COLUMN uk_insp_open varchar(148) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin AS (IF(status IN ('REQUESTED','IN_PROGRESS'), CONCAT_WS('|', tenant_id, lot_id, insp_type, COALESCE(wo_op_id, '00000000-0000-0000-0000-000000000000')), NULL)) PERSISTENT INVISIBLE,
    ADD UNIQUE INDEX uq_insp_open (uk_insp_open);
ALTER TABLE inspection_request
    ADD COLUMN uk_insp_source_event varchar(111) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin AS (IF(source_event_id IS NOT NULL, CONCAT_WS('|', tenant_id, source_event_id, lot_id), NULL)) PERSISTENT INVISIBLE,
    ADD UNIQUE INDEX uq_insp_source_event (uk_insp_source_event);
CREATE INDEX ix_insp_status ON inspection_request (tenant_id, site_id, status, insp_type, requested_at);
CREATE INDEX ix_insp_lot ON inspection_request (lot_id, requested_at);
CREATE INDEX ix_insp_item ON inspection_request (tenant_id, item_id, judged_at);
CREATE INDEX ix_insp_supplier ON inspection_request (tenant_id, supplier_id, judged_at);
CREATE INDEX ix_insp_disp ON inspection_request (tenant_id, site_id, disposition_state);

CREATE TABLE inspection_result (
    id                 uuid         PRIMARY KEY,
    tenant_id          uuid NOT NULL,
    site_id            uuid NOT NULL,
    insp_request_id    uuid NOT NULL,
    sample_no          int NOT NULL,           -- 0 = 의뢰 전체 한 번에 판정
    inspected_qty      decimal(18,6),
    defect_qty         decimal(18,6) NOT NULL DEFAULT 0,
    result_judgement   varchar(20) CHARACTER SET ascii COLLATE ascii_bin,
    inspector_id       uuid,
    inspected_at       datetime(6),
    memo               text,
    created_at         datetime(6) NOT NULL DEFAULT current_timestamp(6),
    created_by         uuid NOT NULL,
    updated_at         datetime(6) NOT NULL DEFAULT current_timestamp(6),
    updated_by         uuid NOT NULL,
    version            int NOT NULL DEFAULT 0,
    CONSTRAINT uq_insp_result_sample UNIQUE (insp_request_id, sample_no),
    CONSTRAINT ck_insp_result_sample CHECK (sample_no >= 0),
    CONSTRAINT ck_insp_result_judgement CHECK (result_judgement IS NULL OR result_judgement IN ('PASS','FAIL')),
    CONSTRAINT ck_insp_result_qty CHECK (defect_qty >= 0 AND (inspected_qty IS NULL OR inspected_qty >= 0)),
    CONSTRAINT fk_inspection_result_insp_request_id FOREIGN KEY (insp_request_id) REFERENCES inspection_request(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_insp_result_req ON inspection_result (insp_request_id);

CREATE TABLE inspection_result_item (
    id                 uuid           PRIMARY KEY,
    tenant_id          uuid NOT NULL,
    site_id            uuid NOT NULL,
    insp_result_id     uuid NOT NULL,
    insp_request_id    uuid NOT NULL,
    spec_item_id       uuid,
    item_seq           int NOT NULL,
    char_name          varchar(100)   NOT NULL,          -- 스냅샷: 검사 항목 이름
    measure_type       varchar(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,          -- NUMERIC 계량 / ATTRIBUTE 계수(OK/NG)
    is_required        boolean NOT NULL DEFAULT true,
    lsl                decimal(18,6),                    -- 스냅샷: 하한
    usl                decimal(18,6),                    -- 스냅샷: 상한
    target_value       decimal(18,6),
    unit_id             uuid,
    max_defect_count   int NOT NULL DEFAULT 0,
    measured_value     decimal(18,6),
    text_value         varchar(20) CHARACTER SET ascii COLLATE ascii_bin,
    defect_code_id     uuid,
    defect_count       int NOT NULL DEFAULT 0,
    auto_result        varchar(20) CHARACTER SET ascii COLLATE ascii_bin,
    item_judgement     varchar(20) CHARACTER SET ascii COLLATE ascii_bin,
    is_overridden      boolean NOT NULL DEFAULT false,
    measured_at        datetime(6),
    created_at         datetime(6) NOT NULL DEFAULT current_timestamp(6),
    created_by         uuid NOT NULL,
    updated_at         datetime(6) NOT NULL DEFAULT current_timestamp(6),
    updated_by         uuid NOT NULL,
    version            int NOT NULL DEFAULT 0,
    CONSTRAINT uq_insp_item_seq UNIQUE (insp_result_id, item_seq),
    CONSTRAINT ck_iri_measure_type CHECK (measure_type IN ('NUMERIC','ATTRIBUTE')),
    CONSTRAINT ck_iri_value_kind CHECK (
        (measure_type = 'NUMERIC' AND text_value IS NULL)
     OR (measure_type = 'ATTRIBUTE' AND measured_value IS NULL AND (text_value IS NULL OR text_value IN ('OK','NG')))
    ),
    CONSTRAINT ck_iri_limits CHECK (lsl IS NULL OR usl IS NULL OR lsl <= usl),
    CONSTRAINT ck_iri_result CHECK (auto_result IS NULL OR auto_result IN ('PASS','FAIL')),
    CONSTRAINT ck_iri_judgement CHECK (item_judgement IS NULL OR item_judgement IN ('PASS','FAIL')),
    CONSTRAINT ck_iri_defect CHECK (defect_count >= 0 AND max_defect_count >= 0),
    CONSTRAINT ck_iri_override CHECK (NOT is_overridden OR item_judgement IS NOT NULL),
    CONSTRAINT fk_inspection_result_item_insp_result_id FOREIGN KEY (insp_result_id) REFERENCES inspection_result(id),
    CONSTRAINT fk_inspection_result_item_insp_request_id FOREIGN KEY (insp_request_id) REFERENCES inspection_request(id),
    CONSTRAINT fk_inspection_result_item_spec_item_id FOREIGN KEY (spec_item_id) REFERENCES inspection_spec_item(id),
    CONSTRAINT fk_inspection_result_item_unit_id FOREIGN KEY (unit_id) REFERENCES unit(id),
    CONSTRAINT fk_inspection_result_item_defect_code_id FOREIGN KEY (defect_code_id) REFERENCES defect_code(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_iri_request ON inspection_result_item (insp_request_id);
CREATE INDEX ix_iri_spec_item ON inspection_result_item (tenant_id, spec_item_id, measured_at);  -- 2차 SPC
CREATE INDEX ix_iri_defect ON inspection_result_item (tenant_id, defect_code_id);

CREATE TABLE qc_disposition (
    id                    uuid         PRIMARY KEY,
    tenant_id             uuid NOT NULL,
    site_id               uuid NOT NULL,
    insp_request_id       uuid NOT NULL,
    disp_seq              int NOT NULL,
    disp_no               varchar(60) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin NOT NULL,             -- {insp_no}-D{seq}
    disposition           varchar(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    status                varchar(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'REQUESTED',
    source_lot_id         uuid NOT NULL,   -- 판정받은 LOT
    lot_id                uuid NOT NULL,   -- 처리 대상 LOT (부분 처리면 분할 자식)
    location_id           uuid,
    qty                   decimal(18,6) NOT NULL,
    supplier_id           uuid,
    reason_code           varchar(30) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin NOT NULL,
    memo                  text,
    concession_condition  text,
    requested_at          datetime(6) NOT NULL DEFAULT current_timestamp(6),
    requested_by          uuid NOT NULL,
    approved_at           datetime(6),
    approved_by           uuid,
    rejected_reason       varchar(200),
    completed_at          datetime(6),
    inv_adjustment_id     uuid,
    rework_wo_id          uuid,
    ext                   json NOT NULL DEFAULT '{}',
    created_at            datetime(6) NOT NULL DEFAULT current_timestamp(6),
    created_by            uuid NOT NULL,
    updated_at            datetime(6) NOT NULL DEFAULT current_timestamp(6),
    updated_by            uuid NOT NULL,
    version               int NOT NULL DEFAULT 0,
    CONSTRAINT uq_qc_disp_seq UNIQUE (insp_request_id, disp_seq),
    CONSTRAINT uq_qc_disp_no UNIQUE (tenant_id, site_id, disp_no),
    CONSTRAINT ck_qc_disp_type CHECK (disposition IN ('RETURN','CONCESSION','SCRAP','REWORK')),
    CONSTRAINT ck_qc_disp_status CHECK (status IN ('REQUESTED','APPROVED','COMPLETED','REJECTED','CANCELLED')),
    CONSTRAINT ck_qc_disp_qty CHECK (qty > 0),
    CONSTRAINT ck_qc_disp_return CHECK (disposition <> 'RETURN' OR supplier_id IS NOT NULL),
    CONSTRAINT ck_qc_disp_approved CHECK (status NOT IN ('APPROVED','COMPLETED') OR (approved_at IS NOT NULL AND approved_by IS NOT NULL)),
    CONSTRAINT ck_qc_disp_completed CHECK ((status = 'COMPLETED') = (completed_at IS NOT NULL)),
    CONSTRAINT ck_qc_disp_inv CHECK (status <> 'COMPLETED' OR disposition NOT IN ('RETURN','SCRAP') OR inv_adjustment_id IS NOT NULL),
    CONSTRAINT ck_qc_disp_rework CHECK (status <> 'COMPLETED' OR disposition <> 'REWORK' OR rework_wo_id IS NOT NULL),
    CONSTRAINT ck_qc_disp_concession CHECK (status <> 'COMPLETED' OR disposition <> 'CONCESSION' OR concession_condition IS NOT NULL),
    CONSTRAINT ck_qc_disp_approved_only_rework CHECK (status <> 'APPROVED' OR disposition = 'REWORK'),
    CONSTRAINT ck_qc_disp_rejected CHECK (status <> 'REJECTED' OR rejected_reason IS NOT NULL),
    CONSTRAINT fk_qc_disposition_site_id FOREIGN KEY (site_id) REFERENCES site(id),
    CONSTRAINT fk_qc_disposition_insp_request_id FOREIGN KEY (insp_request_id) REFERENCES inspection_request(id),
    CONSTRAINT fk_qc_disposition_source_lot_id FOREIGN KEY (source_lot_id) REFERENCES lot(id),
    CONSTRAINT fk_qc_disposition_lot_id FOREIGN KEY (lot_id) REFERENCES lot(id),
    CONSTRAINT fk_qc_disposition_location_id FOREIGN KEY (location_id) REFERENCES location(id),
    CONSTRAINT fk_qc_disposition_supplier_id FOREIGN KEY (supplier_id) REFERENCES partner(id),
    CONSTRAINT fk_qc_disposition_inv_adjustment_id FOREIGN KEY (inv_adjustment_id) REFERENCES inventory_adjustment(id),
    CONSTRAINT fk_qc_disposition_rework_wo_id FOREIGN KEY (rework_wo_id) REFERENCES work_order(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_qc_disp_req ON qc_disposition (insp_request_id);
CREATE INDEX ix_qc_disp_status ON qc_disposition (tenant_id, site_id, status, disposition);
CREATE INDEX ix_qc_disp_lot ON qc_disposition (lot_id);
CREATE INDEX ix_qc_disp_rework ON qc_disposition (rework_wo_id);
```

불량 집계 쿼리 예 (참고, PRD 컬럼 이름은 SPEC-PRD DDL을 따른다):

```text
-- 공정 불량 파레토 (PRD defect_record, 읽기 전용)
SELECT d.defect_code_id, SUM(d.qty) AS defect_qty
FROM defect_record d JOIN wip_op_record r ON r.id = d.op_record_id
WHERE r.tenant_id = :tenant AND r.site_id = :site AND r.started_at >= :fromUtc AND r.started_at < :toUtc
GROUP BY d.defect_code_id ORDER BY defect_qty DESC;
-- 공급사 불합격률 (QC)
SELECT supplier_id, COUNT(*) AS insp_cnt, COUNT(*) FILTER (WHERE judgement <> 'PASS') AS fail_cnt
FROM inspection_request WHERE insp_type = 'RECEIVING' AND status = 'JUDGED'
  AND judged_at >= :fromUtc AND judged_at < :toUtc GROUP BY supplier_id;
```

---

## 15. 테스트 시나리오

| ID | 시나리오 | 기대 결과 |
|---|---|---|
| TS-QC-01 | `qc_on_receipt` 품목 입고(LOT 2건) → `MaterialReceived` 수신 | RECEIVING 의뢰 2건 IR{오늘}-0001·0002, 기준 스냅샷 복사, `InspectionRequested` 2건 |
| TS-QC-02 | 같은 `MaterialReceived` 이벤트 재전달 | 의뢰 추가 생성 없음 |
| TS-QC-03 | `qc_on_receipt = false` 품목 입고 | 의뢰 없음 |
| TS-QC-04 | 검사기준 없는 품목, `no_spec_policy` MANUAL / BLOCK | 항목 없는 의뢰 생성 / QC-E003 |
| TS-QC-05 | 같은 LOT에 RECEIVING 수동 의뢰 중복 | QC-E005 |
| TS-QC-06 | 공정 실적 완료, 공정 `qc_required` | IN_PROCESS 의뢰, LOT 상태 그대로(AVAILABLE) |
| TS-QC-07 | 측정값 규격 안 5샘플 입력 | 항목 auto_result PASS, 제안 PASS |
| TS-QC-08 | 샘플 1개 USL 초과 (accept_count 0) | 샘플 FAIL, 제안 FAIL |
| TS-QC-09 | 측정값에 "1.2a" 입력 | QC-E006 |
| TS-QC-10 | 필수 항목 미입력 상태로 판정 | QC-E007 |
| TS-QC-11 | 제안 PASS 확정 | 의뢰 JUDGED, LOT PENDING_QC → AVAILABLE, STS 전기, `InspectionJudged` |
| TS-QC-12 | 제안 FAIL을 QC 권한으로 PASS 확정 | PLT-E002. QC_MGR + 사유면 성공, 감사로그 |
| TS-QC-13 | 제안 PASS에 CONDITIONAL 확정 | QC-E009 |
| TS-QC-14 | FAIL 확정 | LOT ON_HOLD(보류 출처 QC), disposition_state PENDING |
| TS-QC-15 | FAIL LOT(100) 전량 반품 확정 | `returnToSupplier` 호출, 조정 문서 연결, LOT RETURNED, 처리 COMPLETED, 의뢰 DONE |
| TS-QC-16 | FAIL LOT(100) 중 30 폐기, 70 특채 | 30 분할 자식 LOT 폐기(SCRAPPED), 원 LOT 70 특채 대기 → 승인 시 AVAILABLE |
| TS-QC-17 | 처리 수량 합계 110 등록 | QC-E010 |
| TS-QC-18 | 생산 LOT에 RETURN 등록 / 자재 LOT에 REWORK 등록 | QC-E011 |
| TS-QC-19 | CONDITIONAL 확정 | 특채 처리 건 자동 생성(REQUESTED), LOT ON_HOLD |
| TS-QC-20 | 판정자가 본인 특채 승인 | QC-E013 |
| TS-QC-21 | QC_MGR 특채 승인(사용 조건 입력) | LOT AVAILABLE, qc_judgement CONCESSION, 감사로그, `QcDispositionDecided` |
| TS-QC-22 | 특채 반려 | REJECTED, LOT ON_HOLD 유지, 새 처리 등록 가능 |
| TS-QC-23 | REWORK 확정 → WO가 `WorkOrderCreated`(sourceRef) 발행 | 처리 건 APPROVED → COMPLETED, rework_wo_id 저장 |
| TS-QC-24 | 판정 후 결과 수정 시도 | QC-E002 |
| TS-QC-25 | FAIL LOT 재검사 의뢰 → PASS | LOT ON_HOLD → AVAILABLE, 원 의뢰는 그대로 |
| TS-QC-26 | LOT-F04로 QC 보류 LOT 해제 시도 | LOT-E032 |
| TS-QC-27 | 반품 처리 중 INV 오류(잔량 부족) | 분할·처리 건 변경 모두 롤백 |
| TS-QC-28 | 불량 집계: 기간 30일, 불량 코드별 | PRD 불량 + 검사 불량 합계, 파레토 누적 비율 |
| TS-QC-29 | 다른 테넌트 의뢰 조회 | 저장소 기반 클래스가 `tenant_id` 조건을 붙여 0건 |

---

## 16. 미결 사항

| ID | 내용 | 영향 | 상태 |
|---|---|---|---|
| OI-QC-01 | 특채 승인자: 품질팀장 고정 vs 지정 승인자 (D-QC-03) | 권한 매핑 | 현재안: 권한 `QC_CONCESSION_APPROVE` |
| OI-QC-02 | 재작업 처리: 원 작업지시에 공정 추가 vs 재작업 작업지시 (D-QC-04) | WO, PRD 투입 규칙 | 현재안: 재작업 작업지시 |
| OI-QC-03 | 샘플링 표(AQL·KS Q ISO 2859) 적용 | 샘플 수·허용 수 자동 계산 | 2차 |
| OI-QC-04 | 불량 집계 대용량 대응: 일별 집계 테이블 | 성능 | 2차 검토 |
| OI-QC-05 | 출하검사 자동 의뢰 시점(출하 지시 vs 피킹 완료) | INV 이벤트 추가 필요 | 1차는 수동 |
| OI-QC-06 | 검사 의뢰 상태 이력 테이블 필요 여부 (기준 문서 §4.7은 요구, §5 목록에는 없음) | 감사·이력 | 현재안: 의뢰의 시각 컬럼 + 감사로그 |
| OI-QC-07 | 초·중·종물 검사(FIRST/MID/LAST_PIECE) 의뢰 트리거와 작업 차단 여부 | PRD 작업 시작·종료 | 2차 |

---

## 17. 변경 이력

| 버전 | 날짜 | 내용 |
|---|---|---|
| v1.0 | 2026-12-03 | 통합본 작성. 검사 의뢰 자동 생성, 결과 입력·자동 판정 제안, 판정 확정·LOT 반영, 불합격 처리(반품·폐기·재작업·특채, 부분 수량 분할), 특채 승인, 불량 집계 정의 |
| v1.1 | 2026-12-03 | DDL(§14)를 MariaDB 10.11 기준으로 변환해 실제 실행 검증 (FK 별도 선언, 조건부·NULL 유일 키는 생성 열, 불변 트리거 분리). PostgreSQL 전용 구문 제거 |
| v1.2 | 2026-12-07 | 용어 변경: 단위 약어 uom을 unit으로 통일(테이블 unit·item_unit·unit_dimension·lot_unit_measure, 컬럼 *_unit_id·unit_code, UnitService, 파트 코드 UNIT, URL /api/v1/unit) |
