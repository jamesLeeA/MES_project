# SPEC-LOT-001 자재 LOT · 공정 LOT 운영명세서

| 항목 | 내용 |
|---|---|
| 문서 ID | SPEC-LOT-001 |
| 버전 | v0.1 (초안) |
| 상태 | 작성 중, 계속 보완 |
| 작성일 | 2026-12-02 |
| 관련 문서 | [SPEC-UOM-001 단위 운영명세서](./SPEC-UOM-001_단위_운영명세서.md), [업무흐름도 v0.1](../01_MES_코어_업무흐름도_v0.1.pptx) |
| 대상 독자 | 기획, DB 설계, 백엔드·프런트엔드 개발, 구축 컨설턴트 |

> 표기 규칙
> - `BR-LOT-xx`: 비즈니스 규칙, `LOT-Fxx`: 기능, `LOT-Exxx`: 오류 코드, `CFG-LOT-xx`: 설정 항목, `OI-LOT-xx`: 미결 사항
> - 모든 수량은 품목 **기준 단위**로 저장합니다(단위 규칙은 SPEC-UOM-001을 따름).
> - 모든 시각은 UTC로 저장하고 화면에는 사이트 시간대로 표시합니다.
> - DDL은 PostgreSQL 16 기준입니다. 다른 DB를 쓰면 타입만 바꿉니다.

---

## 목차
1. [목적과 범위](#1-목적과-범위)
2. [용어 정의](#2-용어-정의)
3. [설계 원칙](#3-설계-원칙)
4. [전체 구조](#4-전체-구조)
5. [LOT 분류와 생성 규칙](#5-lot-분류와-생성-규칙)
6. [상태 모델](#6-상태-모델)
7. [기능 명세](#7-기능-명세)
8. [비즈니스 규칙](#8-비즈니스-규칙)
9. [채번 규칙](#9-채번-규칙)
10. [DB 설계](#10-db-설계)
11. [트랜잭션 처리와 동시성](#11-트랜잭션-처리와-동시성)
12. [도메인 이벤트](#12-도메인-이벤트)
13. [LOT 추적 조회](#13-lot-추적-조회)
14. [프로그램 구조](#14-프로그램-구조)
15. [설정 항목](#15-설정-항목)
16. [화면 · API 목록 (초안)](#16-화면--api-목록-초안)
17. [오류 코드](#17-오류-코드)
18. [테스트 시나리오](#18-테스트-시나리오)
19. [미결 사항](#19-미결-사항)
20. [변경 이력](#20-변경-이력)

---

## 1. 목적과 범위

### 1.1 목적
- 자재 LOT(구매·입고 LOT)과 공정 LOT(생산 중 LOT)을 **하나의 LOT 모델**로 관리하는 운영 기준을 정의합니다.
- 여러 업종(자동차부품, 원단, 정유, 식품·화학 등)의 고객사에 **코어 코드 수정 없이 설정으로** 적용할 수 있는 구조를 정의합니다.
- DB 설계와 프로그램 개발의 기준 문서로 씁니다.

### 1.2 범위

| 포함 | 제외 (별도 명세 또는 확장 모듈) |
|---|---|
| LOT 생성·채번·라벨 | 시리얼(개체) 관리 → 확장 모듈 |
| LOT 상태·단계 관리, 보류·해제 | 탱크 재고(연속 공정) 상세 → 업종 확장 |
| 재고 트랜잭션과 LOT의 연결 | 원가 계산 |
| 공정 LOT 생성, 작업 시작, 실적, 공정 이동 | 설비 데이터 자동 수집 |
| 자재 투입(스캔·백플러시)과 계보 | 품질검사 상세 → SPEC-QC(예정) |
| LOT 분할·병합 | 작업지시 상세 → SPEC-WO(예정) |
| 정방향·역방향 추적 | |

---

## 2. 용어 정의

| 용어 | 정의 |
|---|---|
| LOT | 같은 조건(품목, 원료, 시간, 설비 등)에서 입고되거나 생산되어 **같은 품질 이력을 공유하는 수량 묶음** |
| 자재 LOT | 외부에서 입고된 LOT. 원자재, 구매 부품, 외주 가공품 |
| 생산 LOT | MES 안에서 생산된 LOT. 반제품, 완제품 |
| 공정 LOT (WIP LOT) | 생산 LOT 중 **아직 라우팅 공정을 진행 중인** 상태의 LOT. 별도 테이블이 아니라 `lot.stage = PROCESS`인 LOT |
| 단계 (stage) | LOT이 재고(`STOCK`)인지 공정 진행 중(`PROCESS`)인지 구분 |
| 상태 (status) | LOT의 사용 가능 여부. 검사대기, 가용, 보류, 종료 상태 등 |
| 공정 상태 (op_state) | 공정 LOT의 현재 공정에서의 진행 상태. 대기(`QUEUED`), 작업 중(`RUNNING`) |
| 계보 (genealogy) | LOT 사이의 부모-자식 관계. 투입, 변환, 분할, 병합 |
| 입고점 (receipt point) | 공정 LOT이 재고 LOT으로 바뀌는 공정. 기본은 라우팅의 마지막 공정 |
| 런카드 | 공정 LOT에 붙여 공정을 따라 이동하는 라벨 또는 작업표 |
| 백플러시 | 스캔 없이 실적 수량 × BOM 소요량만큼 자재를 자동 차감하는 방식 |
| 역분개 | 잘못된 트랜잭션을 삭제하지 않고 반대 부호 트랜잭션을 만들어 취소하는 방식 |

---

## 3. 설계 원칙

| ID | 원칙 | 이유 |
|---|---|---|
| P-01 | **LOT은 하나의 테이블**에 저장하고 분류 컬럼으로 구분합니다 | 추적 쿼리를 하나로 통일하고, 자재·반제품·완제품을 같은 방식으로 다룸 |
| P-02 | **정체성이 바뀔 때만 새 LOT**을 만듭니다(품목 변경, 혼합, 분할, 외부 입고) | 공정마다 LOT이 늘어나는 것을 막고, 현장은 라벨 하나만 스캔 |
| P-03 | 공정 통과는 LOT을 유지한 채 **공정 이력만 추가**합니다 | 이력은 남기고 데이터 양은 줄임 |
| P-04 | **재고는 트랜잭션의 합**입니다. 잔량을 직접 수정하지 않습니다 | 이력 보존, 감사 대응 |
| P-05 | 공정 LOT은 **재고 트랜잭션을 만들지 않습니다**. 재고 트랜잭션은 투입(CON)과 생산입고(PRD) 시점에만 생깁니다 | 공정 이동마다 재고 데이터가 쌓이지 않게 함 |
| P-06 | LOT 상태는 사용자가 직접 바꾸지 않고 **업무 처리(검사, 투입, 출하 등)가 바꿉니다**. 예외는 보류·해제(사유 필수) | 데이터 신뢰성 |
| P-07 | 정정은 **역분개**로 합니다 | 이력 보존 |
| P-08 | 업종별 차이는 **설정 → 확장 속성 → 플러그인(SPI)** 순서로 흡수합니다 | 코어 포크 방지 |
| P-09 | 현장 단말의 요청은 **멱등성 키(client_request_id)**로 중복 처리를 막습니다 | 무선망 재전송, 이중 클릭 대응 |
| P-10 | 모든 테이블에 `tenant_id`, 트랜잭션 테이블에 `site_id`를 둡니다 | 멀티테넌트 격리 |

---

## 4. 전체 구조

### 4.1 개념 모델

```mermaid
erDiagram
    ITEM ||--o{ LOT : "품목별 LOT"
    LOT ||--o{ INVENTORY_BALANCE : "위치별 잔량 (STOCK 단계)"
    LOT ||--o{ INVENTORY_TXN : "재고 트랜잭션"
    LOT ||--o{ LOT_STATUS_HISTORY : "상태 이력"
    LOT ||--o{ WIP_OP_RECORD : "공정 이력 (PROCESS 단계)"
    WIP_OP_RECORD ||--o{ MATERIAL_CONSUMPTION : "자재 투입"
    WIP_OP_RECORD ||--o{ DEFECT_RECORD : "불량"
    LOT ||--o{ LOT_GENEALOGY : "부모"
    LOT ||--o{ LOT_GENEALOGY : "자식"
    WORK_ORDER ||--o{ LOT : "생산 LOT"
    WORK_ORDER ||--o{ WO_OPERATION : "공정 (라우팅 스냅샷)"
    WO_OPERATION ||--o{ WIP_OP_RECORD : "공정 실적"
    LOT ||--o{ LOT_LABEL_PRINT : "라벨 발행"
```

### 4.2 LOT의 생애주기 한눈에 보기

```
[공급사] ──입고──▶ 자재 LOT (RM, STOCK)
                     │ 검사 판정 → 가용
                     │ 불출(MOV) → 현장 로케이션
                     ▼ 투입(CON) + 계보(CONSUME)
작업지시 ──생성──▶ 공정 LOT (SF/FG, PROCESS) ── 공정10 ── 공정20 ── 공정30(입고점)
                     │  같은 LOT ID 유지, WIP_OP_RECORD만 추가
                     │  불량 → 분할(SPLIT) → 자식 LOT 보류
                     ▼ 생산입고(PRD)
                  생산 LOT (SF/FG, STOCK) ── 반제품이면 다음 작업지시에 투입
                     │ 출하검사 → 가용
                     ▼ 출하(SHP)
                  [고객]
```

### 4.3 데이터가 쌓이는 위치

| 사건 | lot | inventory_txn | inventory_balance | wip_op_record | lot_genealogy |
|---|---|---|---|---|---|
| 자재 입고 | 생성 | RCV | 증가 | | |
| 검사 판정 | status 변경 | STS | 상태 이동 | | |
| 불출·이동 | | MOV(±) | 위치 이동 | | |
| 공정 LOT 생성 | 생성(PROCESS) | | | | |
| 작업 시작 | op_state=RUNNING | | | 생성(RUNNING) | |
| 자재 투입 | 투입 LOT qty 감소 | CON | 감소 | consumption 생성 | CONSUME |
| 공정 실적 | qty, 현재 공정 갱신 | | | DONE | |
| 생산입고 | stage=STOCK | PRD | 증가 | | |
| 분할 | 자식 LOT 생성 | (STOCK이면) MOV | 이동 | | SPLIT |
| 병합 | 대상 LOT 생성, 원본 종료 | (STOCK이면) CON/PRD | 이동 | | MERGE |
| 출하 | status=SHIPPED | SHP | 감소 | | |

---

## 5. LOT 분류와 생성 규칙

### 5.1 분류 컬럼

| 컬럼 | 값 | 설명 |
|---|---|---|
| `lot_class` | `RM` 자재, `SF` 반제품, `FG` 완제품 | 생성 시 품목 유형에서 복사. 이후 바꾸지 않음 |
| `origin` | `RECEIPT`, `PRODUCTION`, `SPLIT`, `MERGE`, `ADJUST`, `RETURN_IN` | LOT이 어떻게 생겼는지 |
| `stage` | `STOCK`, `PROCESS` | 재고인지 공정 진행 중인지. `RM`은 항상 `STOCK` |
| `status` | 6.1 참조 | 사용 가능 여부 |
| `op_state` | `QUEUED`, `RUNNING`, `NULL` | `stage = PROCESS`일 때만 값이 있음 |

> "공정상 제품"은 별도 품목 유형이 아니라 **생산 품목(SF/FG)의 LOT이 `PROCESS` 단계에 있는 것**입니다. 단위 처리도 이 정의를 따릅니다(SPEC-UOM-001 §7).

### 5.2 새 LOT을 만드는 경우 (P-02)

| 사건 | 새 LOT | 계보 관계 | 비고 |
|---|---|---|---|
| 외부 입고 | O | 없음 | 공급사 LOT은 속성으로 기록 |
| 작업지시로 생산 시작 | O | 투입 자재 → 이 LOT (CONSUME) | 공정 LOT |
| 공정 통과 | **X** | 없음 | 공정 이력만 추가 |
| 공정의 `lot_policy = NEW_LOT` | O | 이전 LOT → 새 LOT (TRANSFORM) | 열처리 배치, 배합처럼 LOT 단위가 바뀌는 공정 |
| 분할 | O (자식) | 원 LOT → 자식 (SPLIT) | 불량 분리, 일부 이동, 일부 출하 |
| 병합 | O | 원 LOT들 → 새 LOT (MERGE) | 소량 LOT 통합, 배치 혼합 |
| 재고 조정 입고(이력 없는 재고) | O | 없음 | 사유 필수, 승인 권장 |

### 5.3 LOT 생성 단위 (품목·사이트 설정)

`item_site.lot_gen_rule` 으로 고객사·품목마다 정합니다.

| 값 | 의미 | 대표 업종 |
|---|---|---|
| `PER_RECEIPT_LINE` | 입고 행마다 1 LOT | 일반 자재 |
| `PER_SUPPLIER_LOT` | 공급사 LOT마다 1 LOT | 화학, 식품 원료 |
| `PER_PACKAGE` | 포장 단위(ROLL, DRUM, BOX)마다 1 LOT | 원단, 코일, 드럼 |
| `PER_WO` | 작업지시당 1 LOT | 소량 다품종 조립 |
| `PER_QTY` | 작업지시를 `lot_size` 수량마다 나눔 | 기계 가공, PCB |
| `PER_SHIFT` / `PER_DAY` | 설비 × 교대(또는 일자)마다 자동 생성 | 사출, 프레스, 연속 공정 |
| `MANUAL` | 사용자가 직접 생성 | 예외 처리 |

### 5.4 공정 LOT 생성 시점

`CFG-LOT-03 wip_lot_create_on`

| 값 | 동작 | 장점 | 단점 |
|---|---|---|---|
| `RELEASE` | 작업지시 확정 시 미리 생성, 런카드 출력 | 현장에 라벨이 먼저 감 | 계획 변경 시 LOT 정리 필요 |
| `START` (기본) | 첫 공정 작업 시작 시 생성 | 실제 작업한 LOT만 생김 | 시작 시 라벨 출력 필요 |
| `FIRST_REPORT` | 첫 실적 등록 시 생성 | 현장 입력 최소 | 작업 중 추적 불가 |

### 5.5 공정별 LOT 정책 (라우팅 공정 속성)

| 속성 | 값 | 설명 |
|---|---|---|
| `lot_policy` | `KEEP`(기본) / `NEW_LOT` | 공정 완료 시 LOT 유지 또는 새 LOT 생성 |
| `allow_split` | bool (기본 true) | 이 공정에서 분할 허용 |
| `allow_merge` | bool (기본 false) | 이 공정에서 병합 허용 |
| `is_receipt_point` | bool | 완료 시 생산입고(PRD). 마지막 공정은 항상 true |
| `qc_required` | bool | 공정검사 의뢰 자동 생성 |
| `op_uom` | 단위 코드 | 이 공정의 입력·표시 단위(SPEC-UOM-001 §7.3) |

> 라우팅 중간에 재고로 보관해야 한다면 그 지점을 **반제품 품목의 마지막 공정**으로 정의합니다. 같은 품목을 라우팅 중간에서 재고로 두지 않습니다(BR-LOT-14).

---

## 6. 상태 모델

### 6.1 LOT 상태 (status)

| 코드 | 이름 | 투입 | 출하 | 이동 | 종료 상태 |
|---|---|---|---|---|---|
| `PENDING_QC` | 검사대기 | X | X | O | |
| `AVAILABLE` | 가용 | O | O | O | |
| `ON_HOLD` | 보류 | X | X | O | |
| `CONSUMED` | 소진 | | | | O |
| `SHIPPED` | 출하 | | | | O |
| `SCRAPPED` | 폐기 | | | | O |
| `RETURNED` | 반품 | | | | O |

```mermaid
stateDiagram-v2
    [*] --> PENDING_QC: 생성 (검사 대상)
    [*] --> AVAILABLE: 생성 (무검사)
    PENDING_QC --> AVAILABLE: 합격
    PENDING_QC --> ON_HOLD: 불합격
    AVAILABLE --> ON_HOLD: 보류 지정
    ON_HOLD --> AVAILABLE: 해제 / 특채
    AVAILABLE --> CONSUMED: 잔량 0 (투입·병합)
    AVAILABLE --> SHIPPED: 잔량 0 (출하)
    ON_HOLD --> SCRAPPED: 폐기
    ON_HOLD --> RETURNED: 반품
    AVAILABLE --> SCRAPPED: 폐기
    CONSUMED --> [*]
    SHIPPED --> [*]
    SCRAPPED --> [*]
    RETURNED --> [*]
```

- 종료 상태는 **잔량이 0이 될 때 자동 전환**됩니다. 잔량이 남으면 상태는 그대로입니다.
- 실적 취소(역분개)로 잔량이 되살아나면 종료 상태에서 직전 상태로 복귀합니다(BR-LOT-12).

### 6.2 단계와 공정 상태 (stage, op_state)

```mermaid
stateDiagram-v2
    state PROCESS {
        [*] --> QUEUED: 공정 LOT 생성
        QUEUED --> RUNNING: 작업 시작
        RUNNING --> QUEUED: 실적 완료 → 다음 공정 대기
        RUNNING --> RUNNING: 부분 실적
    }
    PROCESS --> STOCK: 입고점 공정 실적 (PRD)
    STOCK --> [*]
```

- `PROCESS` 단계의 LOT도 `status`를 가집니다. 공정 중 품질 문제가 생기면 `ON_HOLD`가 되고, 이때 작업 시작과 실적을 막습니다.
- `PROCESS` 단계의 `status`는 `AVAILABLE` 또는 `ON_HOLD`만 허용합니다.

---

## 7. 기능 명세

각 기능은 **입력 → 검증 → 처리 → 출력 → 이벤트** 순서로 기술합니다. 처리 단계는 모두 하나의 DB 트랜잭션입니다(§11).

### LOT-F01 자재 입고 LOT 생성

| 구분 | 내용 |
|---|---|
| 호출 | 입고 등록 화면, ERP 입고 연동, 현장 단말 |
| 입력 | site_id, 입고번호/행, item_id, 입력 단위·수량, (이중 단위 품목이면) 보조 수량, 공급사, 공급사 LOT, 제조일, 유효기간, 입고 창고·로케이션, 포장 수(PER_PACKAGE일 때), client_request_id |
| 검증 | ① 품목이 `lot_controlled` ② 단위 환산 가능(SPEC-UOM-001) ③ 유효기간 필수 품목이면 값 존재 ④ 창고·로케이션이 같은 사이트 ⑤ 같은 client_request_id 처리 이력 없음 |
| 처리 | 1. `lot_gen_rule`에 따라 생성할 LOT 수 결정 2. LOT마다 채번(§9) 3. `lot` INSERT: class=RM, origin=RECEIPT, stage=STOCK, status = 검사 대상이면 PENDING_QC 아니면 AVAILABLE 4. `inventory_txn` RCV 5. `inventory_balance` 증가 6. `lot_status_history` 기록 7. 검사 대상이면 수입검사 의뢰 생성 이벤트 8. outbox 이벤트 기록 |
| 출력 | 생성된 LOT 목록, 라벨 발행 대상 |
| 이벤트 | `LotCreated`, `MaterialReceived` |
| 오류 | LOT-E013, UOM-E001, LOT-E020 |

### LOT-F02 LOT 라벨 발행·재발행

| 구분 | 내용 |
|---|---|
| 입력 | lot_id 목록, 라벨 템플릿, 출력 언어, 재발행 사유(재발행 시) |
| 처리 | 템플릿 렌더링(SPI `LabelRenderer`), `lot_label_print` 기록, 재발행 횟수 증가 |
| 규칙 | 재발행은 사유 필수(BR-LOT-16). 라벨 바코드 내용은 `lot_no`만 담는 것을 기본으로 합니다 |

### LOT-F03 검사 판정 반영

| 구분 | 내용 |
|---|---|
| 호출 | 품질 모듈이 판정 확정 시 내부 호출 |
| 입력 | lot_id, 판정(PASS/FAIL/CONDITIONAL), 검사 결과 ID |
| 처리 | PASS 또는 CONDITIONAL(특채 승인 후) → AVAILABLE, FAIL → ON_HOLD. `inventory_txn` STS(수량 0, 상태 이동), balance의 `stock_status` 이동, 상태 이력 |
| 이벤트 | `LotStatusChanged` |

### LOT-F04 보류 지정·해제

| 구분 | 내용 |
|---|---|
| 입력 | lot_id 목록(추적 결과로 일괄 지정 가능), 사유 코드, 메모 |
| 검증 | 종료 상태 LOT 불가. 해제는 권한 `LOT_HOLD_RELEASE` 필요 |
| 처리 | 상태 변경, STS 트랜잭션(STOCK 단계만), 상태 이력, `PROCESS` 단계면 작업 시작·실적 차단 |
| 이벤트 | `LotStatusChanged` |

### LOT-F05 LOT 이동·불출

| 구분 | 내용 |
|---|---|
| 입력 | lot_id, 출발 위치, 도착 위치, 수량(부분 이동 가능), 참조 문서(불출이면 작업지시) |
| 검증 | 출발 위치 잔량 ≥ 이동 수량, 같은 사이트 |
| 처리 | `inventory_txn` MOV 2건(출발 −, 도착 +, 같은 `txn_group_id`), balance 갱신. **LOT ID는 유지**(위치만 바뀜) |
| 이벤트 | `LotMoved` |

### LOT-F06 LOT 분할

| 구분 | 내용 |
|---|---|
| 입력 | 원 lot_id, 분할 수량 목록, 자식 LOT의 상태(보류 등), 사유 |
| 검증 | 분할 합계 < 원 LOT 잔량(전량 분할은 이동으로 처리), 공정 단계면 현재 공정의 `allow_split` |
| 처리 | 1. 자식 LOT 채번·생성(origin=SPLIT, 원 LOT 속성 복사: 공급사 LOT, 유효기간, 작업지시) 2. 계보 SPLIT 3. STOCK 단계면 MOV 트랜잭션으로 잔량 이동, PROCESS 단계면 `lot.qty`만 이동 4. 원 LOT 잔량 감소 |
| 이벤트 | `LotSplit` |

### LOT-F07 LOT 병합

| 구분 | 내용 |
|---|---|
| 입력 | 원 lot_id 목록, 사유 |
| 검증 | 같은 품목, 같은 사이트, 모두 AVAILABLE, 같은 stage. 공정 단계면 같은 공정·같은 작업지시이고 `allow_merge`. 추가 호환 조건은 SPI `LotMergeRule`(예: 원단은 같은 염색 LOT만) |
| 처리 | 새 LOT 생성(origin=MERGE), 원 LOT 잔량 0 → CONSUMED, 계보 MERGE. 유효기간은 **가장 이른 날짜**를 상속(BR-LOT-09) |
| 이벤트 | `LotMerged` |

### LOT-F08 공정 LOT 생성

| 구분 | 내용 |
|---|---|
| 호출 | `wip_lot_create_on` 시점(확정, 작업 시작, 첫 실적) 또는 수동 |
| 입력 | wo_id, 수량(기본: `lot_size` 또는 작업지시 잔량) |
| 검증 | 작업지시 상태 RELEASED 또는 IN_PROGRESS, 생성 LOT 수량 합계 ≤ 지시 수량 × (1 + 초과 허용률) |
| 처리 | `lot` INSERT: class = 작업지시 품목 유형(SF/FG), origin=PRODUCTION, stage=PROCESS, status=AVAILABLE, op_state=QUEUED, current_wo_op_id = 첫 공정, qty = 계획 수량. **재고 트랜잭션 없음**(P-05) |
| 이벤트 | `LotCreated` |

> 공정 LOT의 `qty`는 **현재 공정에 투입 가능한 수량**입니다. 첫 공정 전에는 계획 수량, 이후에는 직전 공정의 양품 수량입니다.

### LOT-F09 공정 작업 시작

| 구분 | 내용 |
|---|---|
| 입력 | lot_no(스캔) 또는 wo_id + 공정, 설비, 작업자, client_request_id |
| 검증 | ① LOT이 PROCESS ② status=AVAILABLE ③ op_state=QUEUED ④ 스캔한 공정 = `current_wo_op_id`(LOT-E008) ⑤ 이전 공정 완료(순서 강제 설정 시) ⑥ 설비가 해당 공정에 허용된 설비 |
| 처리 | `wip_op_record` INSERT(RUNNING, started_at, in_qty = lot.qty), lot.op_state=RUNNING, 작업지시 상태가 RELEASED이면 IN_PROGRESS로 전환 |
| 이벤트 | `WipOperationStarted` |

### LOT-F10 자재 투입

| 구분 | 내용 |
|---|---|
| 입력 | 실행 중인 op_record_id, 자재 lot_no(스캔), 투입 수량(기본: 소요량 잔량) |
| 검증 (SPI `ConsumptionValidator` 체인) | ① 자재 LOT status=AVAILABLE(강제) ② 품목이 작업지시 자재 목록(BOM 스냅샷)에 있음(강제, 대체자재는 확장) ③ 해당 공정 투입 자재(공정 지정이 있으면) ④ 유효기간 경과 아님(기본 강제) ⑤ 선입선출·FEFO 위반 여부(설정: OFF/WARN/BLOCK) ⑥ 잔량 ≥ 투입 수량 ⑦ 자재가 현장 로케이션에 있음(불출 강제 설정 시) |
| 처리 | `material_consumption` INSERT, `inventory_txn` CON(−), balance 감소, 자재 LOT 잔량 0이면 CONSUMED, 계보 CONSUME(자재 LOT → 공정 LOT) |
| 이벤트 | `MaterialConsumed` |
| 백플러시 | 실적(F11) 처리 안에서 자동 실행. 선택 순서는 `issue_rule`(FIFO/FEFO)이며 현장 로케이션의 가용 LOT부터 차감합니다. 잔량이 모자라면 `CFG-LOT-07`에 따라 오류 또는 음수 허용(권장하지 않음) |

### LOT-F11 공정 실적 보고

| 구분 | 내용 |
|---|---|
| 입력 | op_record_id, 양품 수량, 불량 목록(불량 코드, 수량, 처리 방식), 공정 단위 입력값(op_uom), 완료 여부(부분 실적이면 false), client_request_id |
| 검증 | ① op_record RUNNING ② 양품 + 불량 ≤ in_qty × (1 + 초과 허용률) ③ LOT status=AVAILABLE ④ 불량 코드 유효 ⑤ 단위 환산 가능 |
| 처리 | 아래 순서로 하나의 트랜잭션 처리 |

```
1. 공정 입력 단위 → 기준 단위 환산 (SPEC-UOM-001)
2. 백플러시 자재 처리 (해당 품목만, LOT-F10 로직 재사용)
3. 불량 처리
   - defect_handling = SPLIT_HOLD  → 불량 수량을 자식 LOT으로 분할(LOT-F06), 자식 status=ON_HOLD
   - defect_handling = RECORD_ONLY → defect_record만 저장, 수량 감소
4. wip_op_record 갱신: good_qty, defect_qty 누적, 완료면 status=DONE, ended_at
5. 완료 시:
   a. lot.qty = good_qty (다음 공정 투입 가능 수량)
   b. 현재 공정 lot_policy = NEW_LOT → 새 LOT 생성 + 계보 TRANSFORM, 원 LOT CONSUMED
   c. 현재 공정 is_receipt_point = true → LOT-F12 생산입고
      아니면 current_wo_op_id = 다음 공정, op_state = QUEUED
   d. 공정 qc_required → 공정검사 의뢰 이벤트
6. wo_operation, work_order 진척 수량 갱신, 상태 자동 전환
7. outbox 이벤트 기록
```

| 이벤트 | `WipOperationReported`, (불량 분할 시) `LotSplit`, (입고점) `ProductionReceived` |

### LOT-F12 생산입고

| 구분 | 내용 |
|---|---|
| 호출 | LOT-F11 안에서 자동 |
| 처리 | lot.stage=STOCK, op_state=NULL, 입고 창고·로케이션 결정(공정 또는 품목 기본값), `inventory_txn` PRD(+), balance 증가, 출하검사(또는 최종검사) 대상이면 status=PENDING_QC |
| 이벤트 | `ProductionReceived`, (상태 변경 시) `LotStatusChanged` |

### LOT-F13 실적 취소 (역분개)

| 구분 | 내용 |
|---|---|
| 입력 | op_record_id, 사유 |
| 검증 | ① 작업지시가 CLOSED 아님 ② 이후 공정 실적이 없음(있으면 뒤 공정부터 취소) ③ 생산입고된 LOT이 이미 투입·출하되지 않음 ④ 권한 `PROD_REPORT_CANCEL` |
| 처리 | 원 처리의 **반대 트랜잭션**을 같은 순서의 역순으로 생성: PRD 취소(−), CON 취소(+), 분할 취소(자식 LOT 잔량 복귀 후 종료), 계보 `reversed = true` 표시, op_record `CANCELLED`, LOT의 현재 공정·qty 복귀, 종료 상태였던 자재 LOT 복귀 |
| 이벤트 | `ProductionReportReversed` |

### LOT-F14 재고 조정·폐기·반품

| 구분 | 내용 |
|---|---|
| 처리 | ADJ(±, 사유 필수), SCR(−), RTN(−). 잔량 0이면 각각 CONSUMED/SCRAPPED/RETURNED |
| 규칙 | 조정 입고로 새 LOT을 만들 때는 origin=ADJUST, 승인 권장 |

### LOT-F15 LOT 추적 조회 (정방향·역방향)

§13 참조. 결과에는 LOT 정보, 공정 이력, 검사 결과, 출하처를 함께 표시합니다.

### LOT-F16 LOT 이력 조회

한 LOT의 생성부터 현재까지의 상태 이력, 재고 트랜잭션, 공정 이력, 라벨 발행 이력을 시간순으로 보여줍니다.

---

## 8. 비즈니스 규칙

| ID | 규칙 | 강제 수준 |
|---|---|---|
| BR-LOT-01 | `lot_no`는 테넌트 안에서 유일합니다 | DB 제약 |
| BR-LOT-02 | LOT의 품목(`item_id`)과 `lot_class`는 생성 후 바꿀 수 없습니다 | 코어 강제 |
| BR-LOT-03 | `AVAILABLE` LOT만 투입·출하할 수 있습니다 | 코어 강제 |
| BR-LOT-04 | `ON_HOLD` 해제는 사유와 권한이 필요합니다 | 코어 강제 |
| BR-LOT-05 | 유효기간이 지난 LOT은 투입·출하할 수 없습니다 | 기본 강제, 설정으로 경고 전환 가능 |
| BR-LOT-06 | 선입선출(FIFO)·유효기간 우선(FEFO) 위반은 설정에 따라 무시·경고·차단합니다 | 설정 |
| BR-LOT-07 | 공정 LOT은 `current_wo_op_id`가 가리키는 공정에서만 작업을 시작할 수 있습니다 | 코어 강제 |
| BR-LOT-08 | 한 공정 LOT은 동시에 한 공정에서만 RUNNING일 수 있습니다 | 코어 강제 |
| BR-LOT-09 | 병합 LOT의 유효기간은 원 LOT 중 가장 이른 날짜, 제조일은 가장 이른 날짜를 따릅니다 | 코어 강제 |
| BR-LOT-10 | 분할 LOT은 원 LOT의 공급사 LOT, 제조일, 유효기간, 작업지시, 확장 속성을 상속합니다 | 코어 강제 |
| BR-LOT-11 | 생산 LOT의 유효기간은 **투입 자재 중 가장 이른 유효기간**과 **생산일 + 품목 유통기한** 중 이른 쪽입니다 | 설정(기본 적용) |
| BR-LOT-12 | 역분개로 잔량이 되살아나면 종료 상태에서 직전 상태로 복귀합니다 | 코어 강제 |
| BR-LOT-13 | 공정 LOT의 실적 수량 합계는 지시 수량 × (1 + 초과 허용률)을 넘을 수 없습니다 | 설정(허용률) |
| BR-LOT-14 | 라우팅 중간에서 같은 품목을 재고로 두지 않습니다. 재고가 필요하면 반제품 품목으로 나눕니다 | 설계 규칙 |
| BR-LOT-15 | 계보는 삭제하지 않습니다. 취소는 `reversed` 표시로 합니다 | 코어 강제 |
| BR-LOT-16 | 라벨 재발행은 사유를 기록합니다 | 코어 강제 |
| BR-LOT-17 | 작업지시가 CLOSED이면 해당 지시의 LOT 실적·투입을 바꿀 수 없습니다 | 코어 강제 |
| BR-LOT-18 | 한 LOT의 잔량은 여러 로케이션에 나뉘어 있을 수 있습니다. `lot.qty`는 balance 합계와 항상 같아야 합니다 | 코어 강제 + 검증 배치 |

---

## 9. 채번 규칙

### 9.1 패턴 토큰

| 토큰 | 의미 | 예 |
|---|---|---|
| `{PFX}` | 고정 접두어 | RM, P, W |
| `{SITE}` | 사이트 코드 | HS |
| `{ITEM}` | 품목 코드 | FG100 |
| `{LINE}` / `{EQP}` | 라인·설비 코드 | L1, M02 |
| `{SHIFT}` | 교대 | A |
| `{YYYY}` `{YY}` `{MM}` `{DD}` `{JJJ}` | 날짜(사이트 시간대 기준), JJJ는 연중 일수 | 261202 |
| `{SEQ:n}` | n자리 일련번호 | 0001 |
| `{CHK}` | 검증 숫자(선택) | 7 |

예: `{PFX}{YY}{MM}{DD}-{SEQ:4}` → `R261202-0001`, `{SITE}{EQP}{YY}{JJJ}{SHIFT}{SEQ:3}` → `HSM0226336A001`

**기본 번호 체계 (v0.2 처리흐름도 기준)**

| 구분 | 접두어 | 예 | 생성 시점 | 날짜 기준 |
|---|---|---|---|---|
| 자재 LOT | `R` | R261201-0001 | 입고 등록 | 입고일 |
| 반제품 LOT | `S` | S261202-0001 | 생산 작업 시작 | 작업 시작일 |
| 완제품 LOT | `P` | P261203-0001 | 생산 작업 시작 | 작업 시작일 |
| 분할 LOT | 부모 번호 + `-nn` | S261202-0001-01 | 분할 | – |
| 병합·배치 LOT | 해당 구분 접두어 | S261204-0002 | 병합·배치 공정 | 처리일 |
| (참고) 출하번호 | `SH` | SH261205-001 | 출하 확정 | 출하일 |

### 9.2 운영 규칙
- 규칙은 `numbering_rule`에 대상별(`LOT_RM`, `LOT_SF`, `LOT_FG`, `LOT_SPLIT` 등)로 등록합니다. 사이트별 규칙이 있으면 우선합니다.
- 일련번호 초기화 주기: `NONE`, `DAILY`, `MONTHLY`, `YEARLY`. 초기화 기준 키(scope_key)는 날짜 토큰과 앞 토큰들의 조합입니다.
- 분할 LOT 기본 규칙: `{PARENT}-{SEQ:2}` (예: `P261202-0003-01`). 고객사가 원하면 독립 채번으로 바꿉니다.
- 채번은 `numbering_sequence` 행을 `SELECT ... FOR UPDATE`로 잠그고 증가시킵니다. 같은 트랜잭션 안에서 처리해 롤백 시 번호도 되돌립니다(번호 건너뜀 방지). 처리량이 매우 많은 고객사는 DB 시퀀스 방식으로 바꿀 수 있게 SPI(`LotNumberGenerator`)로 둡니다.

---

## 10. DB 설계

### 10.1 공통 규칙

| 항목 | 규칙 |
|---|---|
| PK | `uuid` (UUID v7 권장: 시간순 정렬, 인덱스 효율) |
| 공통 컬럼 | `tenant_id`, (트랜잭션 테이블) `site_id`, `created_at`, `created_by`, `updated_at`, `updated_by`, `version`(낙관적 잠금) |
| 수량 | `qty_t` 도메인 = `numeric(18,6)`, 항상 기준 단위 (SPEC-UOM-001) |
| 코드값 | 영문 코드 문자열(`varchar(20)`), 표시명은 다국어 리소스 |
| 확장 속성 | `ext jsonb` (고객사 추가 필드) |
| 시각 | `timestamptz` (UTC) |
| 격리 | Row-Level Security로 `tenant_id` 강제 |
| 불변 테이블 | `inventory_txn`, `lot_status_history`, `lot_genealogy`는 UPDATE 금지(예외: genealogy의 `reversed` 표시) |

### 10.2 참조 테이블 (다른 명세에서 정의)
`tenant`, `site`, `app_user`, `item`, `item_site`, `warehouse`, `location`, `work_order`, `wo_operation`, `wo_material`, `equipment`, `defect_code`, `uom`(SPEC-UOM-001)

### 10.3 DDL

```sql
-- ===== 공통 도메인 =====
CREATE DOMAIN qty_t AS numeric(18,6);

-- ===== 품목·사이트별 LOT 정책 (item_site 확장 컬럼) =====
ALTER TABLE item_site ADD COLUMN lot_controlled      boolean     NOT NULL DEFAULT true;
ALTER TABLE item_site ADD COLUMN lot_gen_rule        varchar(20) NOT NULL DEFAULT 'PER_RECEIPT_LINE';
ALTER TABLE item_site ADD COLUMN lot_size            qty_t;
ALTER TABLE item_site ADD COLUMN qc_on_receipt       boolean     NOT NULL DEFAULT false;
ALTER TABLE item_site ADD COLUMN qc_on_production    boolean     NOT NULL DEFAULT false;
ALTER TABLE item_site ADD COLUMN shelf_life_days     integer;
ALTER TABLE item_site ADD COLUMN expiry_required     boolean     NOT NULL DEFAULT false;
ALTER TABLE item_site ADD COLUMN issue_rule          varchar(10) NOT NULL DEFAULT 'FIFO';   -- FIFO / FEFO / NONE
ALTER TABLE item_site ADD COLUMN issue_rule_enforce  varchar(10) NOT NULL DEFAULT 'WARN';   -- OFF / WARN / BLOCK
ALTER TABLE item_site ADD COLUMN consumption_method  varchar(10) NOT NULL DEFAULT 'SCAN';   -- SCAN / BACKFLUSH
ALTER TABLE item_site ADD COLUMN defect_handling     varchar(15) NOT NULL DEFAULT 'RECORD_ONLY'; -- SPLIT_HOLD / RECORD_ONLY

-- ===== 라우팅 공정 LOT 속성 (wo_operation 은 스냅샷이므로 동일 컬럼 보유) =====
ALTER TABLE routing_operation ADD COLUMN lot_policy       varchar(10) NOT NULL DEFAULT 'KEEP'; -- KEEP / NEW_LOT
ALTER TABLE routing_operation ADD COLUMN allow_split      boolean NOT NULL DEFAULT true;
ALTER TABLE routing_operation ADD COLUMN allow_merge      boolean NOT NULL DEFAULT false;
ALTER TABLE routing_operation ADD COLUMN is_receipt_point boolean NOT NULL DEFAULT false;
ALTER TABLE routing_operation ADD COLUMN qc_required      boolean NOT NULL DEFAULT false;

-- ===== LOT =====
CREATE TABLE lot (
    id                uuid PRIMARY KEY,
    tenant_id         uuid        NOT NULL,
    site_id           uuid        NOT NULL,
    lot_no            varchar(50) NOT NULL,
    item_id           uuid        NOT NULL,
    lot_class         varchar(5)  NOT NULL,           -- RM / SF / FG
    origin            varchar(15) NOT NULL,           -- RECEIPT / PRODUCTION / SPLIT / MERGE / ADJUST / RETURN_IN
    stage             varchar(10) NOT NULL,           -- STOCK / PROCESS
    status            varchar(15) NOT NULL,           -- PENDING_QC / AVAILABLE / ON_HOLD / CONSUMED / SHIPPED / SCRAPPED / RETURNED
    op_state          varchar(10),                    -- QUEUED / RUNNING (PROCESS 단계만)
    qty               qty_t       NOT NULL,           -- 현재 잔량(기준 단위). STOCK: balance 합계, PROCESS: 현재 공정 투입 가능 수량
    qty2              qty_t,                          -- 보조 단위 실측 잔량 (이중 단위 품목)
    initial_qty       qty_t       NOT NULL,
    base_uom_id       uuid        NOT NULL,           -- 생성 시점 품목 기준 단위 스냅샷
    wo_id             uuid,                           -- 생산 LOT의 작업지시
    current_wo_op_id  uuid,                           -- PROCESS 단계의 현재 공정
    supplier_id       uuid,
    supplier_lot_no   varchar(80),
    mfg_date          date,
    expiry_date       date,
    received_at       timestamptz,
    closed_at         timestamptz,                    -- 종료 상태 진입 시각
    ext               jsonb       NOT NULL DEFAULT '{}'::jsonb, -- 폭, 평량, 밀도, 염색 LOT 등 업종 속성
    created_at        timestamptz NOT NULL DEFAULT now(),
    created_by        uuid        NOT NULL,
    updated_at        timestamptz NOT NULL DEFAULT now(),
    updated_by        uuid        NOT NULL,
    version           integer     NOT NULL DEFAULT 0,
    CONSTRAINT uq_lot_no UNIQUE (tenant_id, lot_no),
    CONSTRAINT ck_lot_stage CHECK (
        (stage = 'STOCK'   AND op_state IS NULL AND current_wo_op_id IS NULL) OR
        (stage = 'PROCESS' AND lot_class IN ('SF','FG') AND op_state IS NOT NULL
                           AND status IN ('AVAILABLE','ON_HOLD'))
    ),
    CONSTRAINT ck_lot_qty CHECK (qty >= 0)
);
CREATE INDEX ix_lot_item_status   ON lot (tenant_id, site_id, item_id, status);
CREATE INDEX ix_lot_wo            ON lot (tenant_id, wo_id) WHERE wo_id IS NOT NULL;
CREATE INDEX ix_lot_process       ON lot (tenant_id, site_id, current_wo_op_id) WHERE stage = 'PROCESS';
CREATE INDEX ix_lot_supplier_lot  ON lot (tenant_id, supplier_lot_no) WHERE supplier_lot_no IS NOT NULL;
CREATE INDEX ix_lot_expiry        ON lot (tenant_id, site_id, item_id, expiry_date) WHERE status = 'AVAILABLE';

-- ===== LOT 상태 이력 =====
CREATE TABLE lot_status_history (
    id            uuid PRIMARY KEY,
    tenant_id     uuid        NOT NULL,
    lot_id        uuid        NOT NULL REFERENCES lot(id),
    from_status   varchar(15),
    to_status     varchar(15) NOT NULL,
    reason_code   varchar(20),
    memo          text,
    ref_doc_type  varchar(20),                       -- QC_RESULT / HOLD_REQUEST / PROD_REPORT ...
    ref_doc_id    uuid,
    changed_at    timestamptz NOT NULL DEFAULT now(),
    changed_by    uuid        NOT NULL
);
CREATE INDEX ix_lsh_lot ON lot_status_history (lot_id, changed_at);

-- ===== 재고 잔량 (STOCK 단계 LOT) =====
CREATE TABLE inventory_balance (
    id            uuid PRIMARY KEY,
    tenant_id     uuid        NOT NULL,
    site_id       uuid        NOT NULL,
    warehouse_id  uuid        NOT NULL,
    location_id   uuid        NOT NULL,
    item_id       uuid        NOT NULL,
    lot_id        uuid        NOT NULL REFERENCES lot(id),
    stock_status  varchar(15) NOT NULL,              -- PENDING_QC / AVAILABLE / ON_HOLD
    qty           qty_t       NOT NULL,
    qty2          qty_t,
    version       integer     NOT NULL DEFAULT 0,
    updated_at    timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT uq_balance UNIQUE (tenant_id, site_id, location_id, lot_id, stock_status),
    CONSTRAINT ck_balance_qty CHECK (qty >= 0)       -- 음수 재고 금지(CFG-LOT-07로 완화 시 제약 제거)
);
CREATE INDEX ix_bal_item ON inventory_balance (tenant_id, site_id, item_id, stock_status);

-- ===== 재고 트랜잭션 (불변) =====
CREATE TABLE inventory_txn (
    id                  uuid PRIMARY KEY,
    tenant_id           uuid        NOT NULL,
    site_id             uuid        NOT NULL,
    txn_type            varchar(5)  NOT NULL,        -- RCV/ISS/CON/PRD/MOV/SHP/ADJ/SCR/RTN/STS
    txn_group_id        uuid        NOT NULL,        -- 한 업무 처리에서 생긴 트랜잭션 묶음
    txn_at              timestamptz NOT NULL DEFAULT now(),
    item_id             uuid        NOT NULL,
    lot_id              uuid        NOT NULL REFERENCES lot(id),
    warehouse_id        uuid,
    location_id         uuid,
    stock_status        varchar(15),
    qty_delta           qty_t       NOT NULL,        -- 기준 단위, 부호 있음
    qty2_delta          qty_t,
    input_uom_id        uuid,                        -- 사용자가 입력한 단위 (SPEC-UOM-001)
    input_qty           qty_t,
    ref_doc_type        varchar(20),                 -- RECEIPT / WORK_ORDER / PROD_REPORT / SHIPMENT / ADJUST ...
    ref_doc_id          uuid,
    ref_line_id         uuid,
    reason_code         varchar(20),
    reversal_of_txn_id  uuid REFERENCES inventory_txn(id),
    client_request_id   varchar(64),
    created_by          uuid        NOT NULL
);
CREATE INDEX ix_txn_lot      ON inventory_txn (lot_id, txn_at);
CREATE INDEX ix_txn_ref      ON inventory_txn (tenant_id, ref_doc_type, ref_doc_id);
CREATE INDEX ix_txn_item_at  ON inventory_txn (tenant_id, site_id, item_id, txn_at);

-- ===== 공정 실적 (공정 LOT 이력) =====
CREATE TABLE wip_op_record (
    id                 uuid PRIMARY KEY,
    tenant_id          uuid        NOT NULL,
    site_id            uuid        NOT NULL,
    lot_id             uuid        NOT NULL REFERENCES lot(id),
    wo_id              uuid        NOT NULL,
    wo_op_id           uuid        NOT NULL,
    op_seq             integer     NOT NULL,
    equipment_id       uuid,
    status             varchar(10) NOT NULL,         -- RUNNING / DONE / CANCELLED
    started_at         timestamptz NOT NULL,
    ended_at           timestamptz,
    in_qty             qty_t       NOT NULL,         -- 시작 시점 투입 가능 수량
    good_qty           qty_t       NOT NULL DEFAULT 0,
    defect_qty         qty_t       NOT NULL DEFAULT 0,
    op_uom_id          uuid,                         -- 공정 입력 단위
    op_good_qty        qty_t,                        -- 공정 단위로 입력한 양품 수량 (원본 보존)
    workers            uuid[]      NOT NULL DEFAULT '{}',
    client_request_id  varchar(64),
    ext                jsonb       NOT NULL DEFAULT '{}'::jsonb,
    created_by         uuid        NOT NULL,
    created_at         timestamptz NOT NULL DEFAULT now(),
    version            integer     NOT NULL DEFAULT 0
);
CREATE INDEX ix_wop_lot ON wip_op_record (lot_id, op_seq);
CREATE INDEX ix_wop_wo  ON wip_op_record (tenant_id, wo_id, wo_op_id);
CREATE UNIQUE INDEX uq_wop_running ON wip_op_record (lot_id) WHERE status = 'RUNNING';  -- BR-LOT-08

-- ===== 자재 투입 =====
CREATE TABLE material_consumption (
    id              uuid PRIMARY KEY,
    tenant_id       uuid        NOT NULL,
    site_id         uuid        NOT NULL,
    op_record_id    uuid        NOT NULL REFERENCES wip_op_record(id),
    target_lot_id   uuid        NOT NULL REFERENCES lot(id),   -- 생산 중인 공정 LOT
    material_lot_id uuid        NOT NULL REFERENCES lot(id),   -- 투입된 자재 LOT
    item_id         uuid        NOT NULL,
    qty             qty_t       NOT NULL,
    method          varchar(10) NOT NULL,                      -- SCAN / BACKFLUSH
    inventory_txn_id uuid       NOT NULL REFERENCES inventory_txn(id),
    reversed        boolean     NOT NULL DEFAULT false,
    created_at      timestamptz NOT NULL DEFAULT now(),
    created_by      uuid        NOT NULL
);
CREATE INDEX ix_mc_op  ON material_consumption (op_record_id);
CREATE INDEX ix_mc_mat ON material_consumption (material_lot_id);

-- ===== 불량 기록 =====
CREATE TABLE defect_record (
    id              uuid PRIMARY KEY,
    tenant_id       uuid        NOT NULL,
    op_record_id    uuid        NOT NULL REFERENCES wip_op_record(id),
    lot_id          uuid        NOT NULL REFERENCES lot(id),
    defect_code     varchar(20) NOT NULL,
    qty             qty_t       NOT NULL,
    disposition     varchar(15) NOT NULL,   -- PENDING / SCRAP / REWORK / USE_AS_IS
    child_lot_id    uuid REFERENCES lot(id), -- SPLIT_HOLD 시 분할된 불량 LOT
    created_at      timestamptz NOT NULL DEFAULT now(),
    created_by      uuid        NOT NULL
);

-- ===== 계보 =====
CREATE TABLE lot_genealogy (
    id              uuid PRIMARY KEY,
    tenant_id       uuid        NOT NULL,
    parent_lot_id   uuid        NOT NULL REFERENCES lot(id),
    child_lot_id    uuid        NOT NULL REFERENCES lot(id),
    rel_type        varchar(10) NOT NULL,     -- CONSUME / TRANSFORM / SPLIT / MERGE
    qty             qty_t       NOT NULL,     -- 부모 LOT 기준 단위의 사용 수량
    ref_doc_type    varchar(20),
    ref_doc_id      uuid,
    reversed        boolean     NOT NULL DEFAULT false,
    created_at      timestamptz NOT NULL DEFAULT now(),
    created_by      uuid        NOT NULL,
    CONSTRAINT ck_gen_self CHECK (parent_lot_id <> child_lot_id)
);
CREATE INDEX ix_gen_parent ON lot_genealogy (parent_lot_id) WHERE NOT reversed;
CREATE INDEX ix_gen_child  ON lot_genealogy (child_lot_id)  WHERE NOT reversed;

-- ===== 라벨 발행 이력 =====
CREATE TABLE lot_label_print (
    id            uuid PRIMARY KEY,
    tenant_id     uuid        NOT NULL,
    lot_id        uuid        NOT NULL REFERENCES lot(id),
    template_code varchar(30) NOT NULL,
    lang          varchar(10) NOT NULL,
    copies        integer     NOT NULL DEFAULT 1,
    is_reprint    boolean     NOT NULL DEFAULT false,
    reason        text,
    printed_at    timestamptz NOT NULL DEFAULT now(),
    printed_by    uuid        NOT NULL
);

-- ===== 채번 =====
CREATE TABLE numbering_rule (
    id            uuid PRIMARY KEY,
    tenant_id     uuid        NOT NULL,
    site_id       uuid,                     -- NULL = 테넌트 공통
    target        varchar(20) NOT NULL,     -- LOT_RM / LOT_SF / LOT_FG / LOT_SPLIT / WO ...
    pattern       varchar(100) NOT NULL,
    reset_policy  varchar(10) NOT NULL DEFAULT 'DAILY',
    active        boolean     NOT NULL DEFAULT true,
    CONSTRAINT uq_numbering_rule UNIQUE NULLS NOT DISTINCT (tenant_id, site_id, target)
);
CREATE TABLE numbering_sequence (
    rule_id     uuid        NOT NULL REFERENCES numbering_rule(id),
    scope_key   varchar(60) NOT NULL,      -- 예: 'HS|261202'
    last_value  bigint      NOT NULL,
    PRIMARY KEY (rule_id, scope_key)
);

-- ===== 멱등성 =====
CREATE TABLE client_request_log (
    tenant_id          uuid        NOT NULL,
    client_request_id  varchar(64) NOT NULL,
    operation          varchar(40) NOT NULL,
    response           jsonb       NOT NULL,       -- 재요청 시 그대로 반환
    created_at         timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (tenant_id, client_request_id)
);

-- ===== 이벤트 Outbox =====
CREATE TABLE outbox_event (
    id              uuid PRIMARY KEY,
    tenant_id       uuid        NOT NULL,
    site_id         uuid,
    event_type      varchar(60) NOT NULL,
    event_version   integer     NOT NULL DEFAULT 1,
    aggregate_type  varchar(30) NOT NULL,
    aggregate_id    uuid        NOT NULL,
    payload         jsonb       NOT NULL,
    occurred_at     timestamptz NOT NULL DEFAULT now(),
    published_at    timestamptz,
    attempts        integer     NOT NULL DEFAULT 0
);
CREATE INDEX ix_outbox_unpublished ON outbox_event (occurred_at) WHERE published_at IS NULL;

-- ===== Row-Level Security 예시 (모든 테넌트 테이블에 동일 적용) =====
ALTER TABLE lot ENABLE ROW LEVEL SECURITY;
CREATE POLICY p_lot_tenant ON lot
    USING (tenant_id = current_setting('app.tenant_id')::uuid)
    WITH CHECK (tenant_id = current_setting('app.tenant_id')::uuid);
```

### 10.4 정합성 검증 쿼리 (운영 배치)

```sql
-- BR-LOT-18: lot.qty 와 balance 합계 불일치 (STOCK 단계)
SELECT l.id, l.lot_no, l.qty, COALESCE(SUM(b.qty),0) AS balance_qty
FROM lot l
LEFT JOIN inventory_balance b ON b.lot_id = l.id
WHERE l.stage = 'STOCK'
GROUP BY l.id
HAVING l.qty <> COALESCE(SUM(b.qty),0);

-- P-04: balance 와 트랜잭션 누적 불일치
SELECT b.lot_id, b.location_id, b.stock_status, b.qty, t.sum_qty
FROM inventory_balance b
JOIN (SELECT lot_id, location_id, stock_status, SUM(qty_delta) AS sum_qty
      FROM inventory_txn GROUP BY 1,2,3) t
  USING (lot_id, location_id, stock_status)
WHERE b.qty <> t.sum_qty;
```

---

## 11. 트랜잭션 처리와 동시성

### 11.1 처리 원칙
1. 하나의 업무 요청 = 하나의 DB 트랜잭션. 이벤트는 같은 트랜잭션에서 `outbox_event`에 기록하고 커밋 후 별도 프로세스가 발행합니다.
2. 격리 수준은 `READ COMMITTED` + 행 잠금을 기본으로 합니다.
3. **잠금 순서를 고정**합니다: ① 작업지시 → ② 공정 LOT → ③ 자재 LOT(`lot_id` 오름차순) → ④ balance(`id` 오름차순). 순서를 지키면 교착 상태가 생기지 않습니다.
4. 재고 차감은 `SELECT ... FOR UPDATE` 후 잔량 확인, 또는 `UPDATE ... SET qty = qty - :q WHERE id = :id AND qty >= :q` 의 영향 행 수로 확인합니다.
5. 화면 편집(마스터, LOT 속성)은 `version` 컬럼으로 낙관적 잠금을 합니다.

### 11.2 멱등성 처리

```
handle(request):
    if exists client_request_log(tenant, request.client_request_id):
        return saved response                 # 재전송이면 같은 결과 반환
    begin transaction
        result = process(request)
        insert client_request_log(..., response = result)
    commit
    return result
```

현장 단말은 요청마다 UUID를 만들어 `client_request_id`로 보내고, 응답을 받지 못하면 같은 ID로 재전송합니다.

### 11.3 공정 실적 처리 의사코드

```
function reportOperation(cmd):                       # LOT-F11
    opRec  = lockOpRecord(cmd.opRecordId)            # RUNNING 확인
    wo     = lockWorkOrder(opRec.woId)
    lot    = lockLot(opRec.lotId)
    assert lot.status == AVAILABLE                   # LOT-E009
    goodQty = uom.toBase(cmd.goodQty, cmd.opUom, item=lot.itemId, lot=lot.id)
    defects = cmd.defects.map(d -> uom.toBase(...))
    assert goodQty + sum(defects) <= opRec.inQty * (1 + wo.overRate)  # LOT-E006

    backflush(opRec, goodQty + sum(defects))         # 백플러시 품목만

    for d in defects:
        if itemSite.defectHandling == SPLIT_HOLD:
            child = splitLot(lot, d.qty, status=ON_HOLD, reason=d.code)
            insertDefect(opRec, d, childLotId=child.id)
        else:
            insertDefect(opRec, d)

    opRec.goodQty += goodQty; opRec.defectQty += sum(defects)
    if cmd.complete:
        opRec.status = DONE; opRec.endedAt = now()
        lot.qty = opRec.goodQty
        op = woOperation(opRec.woOpId)
        if op.lotPolicy == NEW_LOT:
            lot = transformLot(lot)                  # 새 LOT + TRANSFORM 계보, 원 LOT CONSUMED
        if op.isReceiptPoint:
            receiveProduction(lot)                   # LOT-F12
        else:
            lot.currentWoOpId = nextOp(op); lot.opState = QUEUED
        if op.qcRequired: outbox(InspectionRequested)
    updateProgress(wo, op, goodQty, defects)
    outbox(WipOperationReported, ...)
```

---

## 12. 도메인 이벤트

### 12.1 목록

| 이벤트 | 발생 기능 | 주 구독자(예) |
|---|---|---|
| `LotCreated` | F01, F06, F07, F08 | 라벨 출력, ERP |
| `MaterialReceived` | F01 | 수입검사 의뢰, ERP 입고 |
| `LotStatusChanged` | F03, F04, F12, 종료 전환 | 알림, 품질 대시보드 |
| `LotMoved` | F05 | WMS 연동 |
| `LotSplit` / `LotMerged` | F06 / F07 | 라벨 출력 |
| `WipOperationStarted` | F09 | 설비 데이터 수집, 전광판 |
| `MaterialConsumed` | F10 | ERP 자재 소비 |
| `WipOperationReported` | F11 | ERP 실적, OEE, 공정검사 |
| `ProductionReceived` | F12 | ERP 생산입고, 출하검사 의뢰 |
| `ProductionReportReversed` | F13 | ERP 취소 |

### 12.2 공통 페이로드 형식

```json
{
  "eventId": "0193a8f2-6c1e-7b40-9f0a-6d1c2e3f4a5b",
  "eventType": "WipOperationReported",
  "eventVersion": 1,
  "occurredAt": "2026-12-02T05:31:12Z",
  "tenantId": "…",
  "siteId": "…",
  "userId": "…",
  "aggregate": { "type": "LOT", "id": "…", "no": "P261202-0003" },
  "data": {
    "woNo": "WO-261202-012",
    "opSeq": 20,
    "goodQty": "118.000000",
    "defectQty": "2.000000",
    "uom": "EA",
    "defects": [{ "code": "SCRATCH", "qty": "2.000000", "childLotNo": "P261202-0003-01" }],
    "completed": true,
    "nextOpSeq": 30
  }
}
```

- 수량은 정밀도 손실을 막기 위해 **문자열**로 보냅니다.
- 이벤트 형식을 바꿀 때는 `eventVersion`을 올리고 이전 버전도 일정 기간 함께 발행합니다.

---

## 13. LOT 추적 조회

### 13.1 역방향 추적 (제품 → 원자재)

```sql
WITH RECURSIVE back AS (
    SELECT g.parent_lot_id, g.child_lot_id, g.rel_type, g.qty, 1 AS depth,
           ARRAY[g.child_lot_id, g.parent_lot_id] AS path
    FROM lot_genealogy g
    WHERE g.child_lot_id = :start_lot_id AND NOT g.reversed
  UNION ALL
    SELECT g.parent_lot_id, g.child_lot_id, g.rel_type, g.qty, b.depth + 1,
           b.path || g.parent_lot_id
    FROM lot_genealogy g
    JOIN back b ON g.child_lot_id = b.parent_lot_id
    WHERE NOT g.reversed
      AND NOT g.parent_lot_id = ANY(b.path)      -- 순환 방지
      AND b.depth < 30                            -- 깊이 제한 (CFG-LOT-10)
)
SELECT b.depth, b.rel_type, b.qty, p.lot_no, p.lot_class, p.item_id,
       p.supplier_id, p.supplier_lot_no, p.status
FROM back b JOIN lot p ON p.id = b.parent_lot_id
ORDER BY b.depth;
```

### 13.2 정방향 추적 (원자재 → 제품 → 출하처)
13.1에서 `parent`와 `child`를 바꿔 탐색하고, 결과 LOT 중 `SHP` 트랜잭션이 있는 LOT을 출하 문서와 조인해 고객 목록을 만듭니다.

### 13.3 추적 결과 화면에 함께 보여줄 정보
- LOT별: 품목, 상태, 공급사·공급사 LOT, 제조일·유효기간
- 생산 LOT: 공정별 실적(설비, 작업자, 시각, 양품·불량)
- 검사 결과 요약(판정, 불합격 항목)
- 출하 LOT: 출하번호, 고객, 출하일, 수량
- 일괄 작업: 결과 LOT 전체 보류(LOT-F04)

### 13.4 성능 기준(목표)
- 깊이 10단계, 결과 LOT 1,000건 이하에서 3초 이내 응답
- 인덱스: `ix_gen_parent`, `ix_gen_child` 필수. 추적 요청이 매우 많은 고객사는 계보 폐포(closure) 테이블을 확장 옵션으로 검토(OI-LOT-06)

---

## 14. 프로그램 구조

> 기술 스택이 확정되기 전이므로 언어 중립으로 기술합니다.

### 14.1 모듈 구성 (모듈러 모놀리스)

```
mes-core/
├─ platform/          테넌트 컨텍스트, 권한, 감사로그, 다국어, 채번, outbox, 멱등성, 단위(UOM)
├─ masterdata/        품목, item_site, BOM, 라우팅, 창고·로케이션, 불량 코드
├─ inventory/         inventory_txn, inventory_balance, 이동·조정
├─ lot/               LOT 생성·상태·분할·병합, 라벨, 계보, 추적
├─ production/        작업지시, 공정 LOT 실행(시작·투입·실적·입고·취소)
├─ quality/           검사 의뢰·결과·판정 → lot.applyQcResult 호출
└─ extension-spi/     고객사 확장 인터페이스
```

모듈 사이 호출 방향: `production → lot → inventory → platform`. 반대 방향 호출은 금지하고 이벤트로 연결합니다.

### 14.2 핵심 서비스 인터페이스

```
LotService
  createReceiptLots(cmd: ReceiptLotCommand): Lot[]           # F01
  applyQcResult(lotId, judgement, qcResultId): void          # F03
  hold(lotIds[], reason): void / release(lotIds[], reason)   # F04
  move(cmd: MoveCommand): void                               # F05
  split(lotId, parts[], reason): Lot[]                       # F06
  merge(lotIds[], reason): Lot                               # F07

WipService
  createWipLots(woId, qtyList[]): Lot[]                      # F08
  start(cmd: StartCommand): WipOpRecord                      # F09
  consume(cmd: ConsumeCommand): MaterialConsumption          # F10
  report(cmd: ReportCommand): ReportResult                   # F11 (F12 포함)
  cancelReport(opRecordId, reason): void                     # F13

TraceService
  backward(lotId, maxDepth): TraceTree                        # F15
  forward(lotId, maxDepth): TraceTree
  history(lotId): LotTimeline                                # F16

InventoryService (내부용)
  post(txns: InventoryTxn[]): void      # balance 갱신을 포함한 유일한 재고 변경 진입점
```

> 재고를 바꾸는 코드는 `InventoryService.post` 한 곳뿐이어야 합니다. 다른 모듈이 `inventory_balance`를 직접 UPDATE하지 않습니다.

### 14.3 확장 인터페이스 (SPI)

| 인터페이스 | 용도 | 기본 구현 |
|---|---|---|
| `LotNumberGenerator` | LOT 번호 생성 | 패턴 + 시퀀스 테이블 |
| `ConsumptionValidator` | 투입 검증 규칙 추가(체인) | 상태, BOM, 유효기간, FIFO |
| `LotMergeRule` | 병합 호환성 판단 | 품목·상태·단계 동일 |
| `LotAttributeInheritance` | 생산 LOT에 자재 속성 상속(예: 원산지) | 유효기간만 상속(BR-LOT-11) |
| `LabelRenderer` | 라벨 출력 | 템플릿 엔진 + ZPL/PDF |
| `DefectDispositionHandler` | 불량 처리 후속 작업 | 없음 |

### 14.4 구현 체크리스트
- [ ] 모든 쓰기 API에 `client_request_id` 필수
- [ ] 모든 수량 입력은 `Quantity(value, uom)` 값 객체로 받고 서비스 경계에서 기준 단위로 환산
- [ ] `InventoryService.post` 외의 재고 변경 금지 (코드 리뷰 규칙 또는 아키텍처 테스트)
- [ ] 상태 전이는 상태 기계 클래스 한 곳에서만 검증
- [ ] outbox 발행기는 실패 시 재시도, 순서 보장은 `aggregate_id` 단위
- [ ] 정합성 검증 배치(§10.4) 매일 실행

---

## 15. 설정 항목

| ID | 키 | 범위 | 기본값 | 설명 |
|---|---|---|---|---|
| CFG-LOT-01 | `lot_gen_rule` | 품목·사이트 | PER_RECEIPT_LINE | LOT 생성 단위 (§5.3) |
| CFG-LOT-02 | `lot_size` | 품목·사이트 | 없음 | PER_QTY일 때 LOT 크기 |
| CFG-LOT-03 | `wip_lot_create_on` | 사이트 | START | 공정 LOT 생성 시점 (§5.4) |
| CFG-LOT-04 | `issue_rule` / `issue_rule_enforce` | 품목·사이트 | FIFO / WARN | 선입선출 규칙 |
| CFG-LOT-05 | `consumption_method` | 품목·사이트 | SCAN | 투입 방식 |
| CFG-LOT-06 | `defect_handling` | 품목·사이트 | RECORD_ONLY | 불량 처리 방식 |
| CFG-LOT-07 | `allow_negative_stock` | 사이트 | false | 백플러시 부족 시 음수 허용 |
| CFG-LOT-08 | `require_issue_before_consume` | 사이트 | false | 불출된 자재만 투입 허용 |
| CFG-LOT-09 | `over_production_rate` | 품목·사이트 | 0 | 초과 생산 허용률 |
| CFG-LOT-10 | `trace_max_depth` | 테넌트 | 30 | 추적 최대 깊이 |
| CFG-LOT-11 | `enforce_op_sequence` | 사이트 | true | 이전 공정 완료 전 시작 금지 |
| CFG-LOT-12 | `expired_lot_policy` | 사이트 | BLOCK | 유효기간 경과 LOT 투입·출하 (WARN/BLOCK) |
| CFG-LOT-13 | `split_numbering` | 테넌트 | PARENT_SUFFIX | 분할 LOT 채번 방식 |

---

## 16. 화면 · API 목록 (초안)

| 구분 | 화면/API | 사용자 | 관련 기능 |
|---|---|---|---|
| 웹 | LOT 조회·상세(이력 타임라인) | 관리자, 품질 | F16 |
| 웹 | LOT 추적(정·역방향 트리, 일괄 보류) | 품질 | F15, F04 |
| 웹 | 보류·해제 관리 | 품질 | F04 |
| 웹 | 분할·병합 | 창고, 품질 | F06, F07 |
| 웹 | 채번 규칙 설정 | 관리자 | §9 |
| 단말 | 입고 등록 + 라벨 출력 | 창고 | F01, F02 |
| 단말 | 이동·불출(스캔) | 창고 | F05 |
| 단말 | 작업 시작·자재 투입·실적(스캔) | 작업자 | F09~F11 |
| API | `POST /api/v1/lots/receipts` | ERP, 단말 | F01 |
| API | `POST /api/v1/lots/{id}/split` · `/merge` · `/hold` · `/release` · `/move` | | F04~F07 |
| API | `POST /api/v1/wip/lots` · `/wip/start` · `/wip/consume` · `/wip/report` · `/wip/report/{id}/cancel` | 단말 | F08~F13 |
| API | `GET /api/v1/lots/{id}/trace?direction=backward&depth=10` | | F15 |
| API | `GET /api/v1/lots/{id}/history` | | F16 |

---

## 17. 오류 코드

| 코드 | 메시지 키 | 의미 |
|---|---|---|
| LOT-E001 | `lot.error.not_found` | LOT 없음 |
| LOT-E002 | `lot.error.not_available` | 가용 상태가 아님 |
| LOT-E003 | `lot.error.item_not_in_bom` | 작업지시 자재 목록에 없는 품목 |
| LOT-E004 | `lot.error.fifo_violation` | 선입선출 위반(차단 설정 시) |
| LOT-E005 | `lot.error.expired` | 유효기간 경과 |
| LOT-E006 | `lot.error.qty_exceeded` | 수량 초과(잔량, 투입 가능 수량, 지시 수량) |
| LOT-E007 | `lot.error.duplicate_request` | 처리 중인 동일 요청 |
| LOT-E008 | `lot.error.wrong_operation` | LOT이 이 공정에 있지 않음 |
| LOT-E009 | `lot.error.on_hold` | 보류 중인 LOT |
| LOT-E010 | `lot.error.split_not_allowed` | 분할 불가 공정 |
| LOT-E011 | `lot.error.merge_incompatible` | 병합 조건 불일치 |
| LOT-E012 | `lot.error.wo_status` | 작업지시 상태가 허용되지 않음 |
| LOT-E013 | `lot.error.numbering_rule_missing` | 채번 규칙 없음 |
| LOT-E014 | `lot.error.concurrent_update` | 동시 수정 충돌, 다시 시도 |
| LOT-E015 | `lot.error.not_running` | 작업 시작되지 않음 |
| LOT-E016 | `lot.error.already_running` | 이미 작업 중 |
| LOT-E017 | `lot.error.reversal_blocked` | 후속 처리가 있어 취소 불가 |
| LOT-E018 | `lot.error.wo_closed` | 마감된 작업지시 |
| LOT-E019 | `lot.error.location_mismatch` | 위치 불일치(불출 강제 시) |
| LOT-E020 | `lot.error.expiry_required` | 유효기간 필수 품목 |

> 메시지 키는 다국어 리소스로 번역합니다. API 응답은 `{ code, messageKey, message, details }` 형식입니다.

---

## 18. 테스트 시나리오

| ID | 시나리오 | 기대 결과 |
|---|---|---|
| TS-LOT-01 | PER_SUPPLIER_LOT 품목을 공급사 LOT 2개로 입고 | LOT 2건, RCV 2건, PENDING_QC(검사 대상) |
| TS-LOT-02 | 수입검사 불합격 → 반품 | ON_HOLD → RETURNED, RTN 트랜잭션, balance 0 |
| TS-LOT-03 | 같은 client_request_id로 입고 2회 요청 | LOT 1건만 생성, 두 번째는 같은 응답 |
| TS-LOT-04 | 3공정 라우팅: 시작 → 실적 → 다음 공정 반복 | 같은 LOT ID 유지, wip_op_record 3건, 마지막에 PRD |
| TS-LOT-05 | 공정 20에서 불량 2개, SPLIT_HOLD | 자식 LOT(ON_HOLD) 생성, 계보 SPLIT, 원 LOT qty 감소 |
| TS-LOT-06 | 공정 20이 NEW_LOT 정책 | 새 LOT 생성, TRANSFORM 계보, 원 LOT CONSUMED |
| TS-LOT-07 | 보류 LOT 스캔 투입 | LOT-E009 |
| TS-LOT-08 | 다른 공정에서 공정 LOT 작업 시작 | LOT-E008 |
| TS-LOT-09 | FIFO 위반 투입 (WARN / BLOCK) | 경고 후 진행 / LOT-E004 |
| TS-LOT-10 | 두 단말이 같은 자재 LOT 잔량을 동시에 전량 투입 | 하나만 성공, 다른 하나 LOT-E006 또는 E014 |
| TS-LOT-11 | 백플러시 실적 시 현장 재고 부족 | CFG-LOT-07=false면 오류, 전체 롤백 |
| TS-LOT-12 | 실적 취소 후 재등록 | 역트랜잭션 생성, 계보 reversed, 잔량·상태 원복 |
| TS-LOT-13 | 후속 공정 실적이 있는 공정 실적 취소 | LOT-E017 |
| TS-LOT-14 | 병합: 유효기간 다른 LOT 2개 | 새 LOT 유효기간 = 더 이른 날짜 |
| TS-LOT-15 | 2단계 BOM(원자재 → 반제품 → 제품) 역추적 | 원자재 LOT과 공급사 LOT까지 표시 |
| TS-LOT-16 | 원자재 LOT 정방향 추적 후 일괄 보류 | 관련 재고 LOT 모두 ON_HOLD, 출하 LOT은 고객 목록 표시 |
| TS-LOT-17 | 다른 테넌트 LOT 조회 시도 | RLS로 0건 |
| TS-LOT-18 | 정합성 배치 실행 | 불일치 0건 |

---

## 19. 미결 사항

| ID | 내용 | 영향 | 상태 |
|---|---|---|---|
| OI-LOT-01 | 같은 LOT이 여러 로케이션에 나뉘는 것을 허용할지, 위치가 바뀌면 분할할지 | balance 구조, 라벨 운영 | 현재안: 허용 |
| OI-LOT-02 | 공정 LOT을 공정 사이 버퍼 로케이션에 둘 때 위치 관리 여부 | lot에 `wip_location_id` 추가 여부 | 검토 |
| OI-LOT-03 | 시리얼 관리 확장 시 LOT과의 관계(LOT ⊃ 시리얼) | 확장 모듈 설계 | 보류 |
| OI-LOT-04 | 연속 공정(정유·화학)의 탱크를 LOT으로 볼지 별도 모델로 볼지 | 업종 확장 | 검토 |
| OI-LOT-05 | 재작업 처리: 원 LOT에 재작업 공정 추가 vs 재작업 작업지시 | 라우팅·작업지시 | 현재안: 재작업 작업지시 |
| OI-LOT-06 | 추적 성능: 재귀 쿼리 vs 폐포 테이블 | 대용량 고객 | 측정 후 결정 |
| OI-LOT-07 | 외주 가공 시 LOT 처리(출고 → 입고 시 LOT 유지 여부) | 외주 모듈 | 검토 |
| OI-LOT-08 | 작업자 여러 명 동시 작업 시 실적 분배 방식 | wip_op_record.workers | 검토 |
| OI-LOT-09 | LOT 미관리 품목의 재고 저장 방식: 품목·사이트별 내부 기본 LOT 자동 사용 vs lot_id 비워 두기 | inventory_balance 키, 백플러시 | 권장안: 기본 LOT |
| OI-LOT-10 | 박스·팔레트 번호(예: P261203-0001-B001)로 포장 단위까지 추적할지 | 포장 라벨, 출하 스캔 | 고객 요구 시 선택 기능 |

---

## 20. 변경 이력

| 버전 | 날짜 | 내용 |
|---|---|---|
| v0.1 | 2026-12-02 | 최초 작성: LOT 모델, 상태, 기능 F01~F16, DDL, 이벤트, 추적, 프로그램 구조 |
| v0.1.1 | 2026-12-02 | 기본 LOT 번호 체계(R/S/P) 표 추가, 미결 사항 OI-LOT-09·10 추가 |
