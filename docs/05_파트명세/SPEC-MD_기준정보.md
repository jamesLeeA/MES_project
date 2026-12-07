# SPEC-MD 기준정보 운영명세서

| 항목 | 내용 |
|---|---|
| 문서 ID | SPEC-MD |
| 버전 | v1.3.2 |
| 작성일 | 2026-12-03 |
| 상위 문서 | [03 전체 운영명세서](../03_전체명세/03_전체_운영명세서.md) |
| 관련 흐름 | [FLOW-MD 기준정보 처리흐름](../04_처리흐름/FLOW-MD_기준정보.md) |
| 관련 명세 | [SPEC-PLT](./SPEC-PLT_플랫폼공통.md) · [SPEC-UNIT](./SPEC-UNIT_단위.md) · [SPEC-LOT](./SPEC-LOT_LOT추적.md) · [SPEC-WO](./SPEC-WO_작업지시.md) · [SPEC-IF](./SPEC-IF_연동출력.md) |

> 기준정보(MD)는 다른 모든 파트가 **읽는** 데이터다. MD는 데이터를 만들고 고치고 승인하며, 다른 파트는 조회만 한다(03 §2.2).
> 다른 파트는 MD 테이블을 ALTER 하지 않는다. 그래서 다른 파트가 필요로 하는 컬럼(LOT 정책, 검사 대상, 투입 방식 등)을 이 문서의 DDL에 모두 둔다.

---

## 1. 목적과 범위

### 1.1 목적
- 생산·재고·품질 업무에 필요한 기준 데이터(품목, BOM, 공정·라우팅, 공장 구조, 창고, 작업자, 근무조, 불량코드, 거래처, 검사기준)를 한 곳에서 관리한다.
- BOM·라우팅·검사기준은 **버전과 승인**으로 관리한다. 승인된 버전만 작업지시·검사에 쓰인다.
- 품목·사이트별 운영 정책(LOT 생성 단위, 검사 대상, 선입선출, 투입 방식, 불량 처리, 초과 생산 허용률)을 정한다.

### 1.2 포함 기능

| 기능 ID | 기능 | 단계 | 비고 |
|---|---|---|---|
| MD-F01 | 품목 | C | 유형, 기준 단위, 이중 단위, LOT 관리 여부, 유통기한 |
| MD-F02 | 품목-사이트 설정 | C | LOT·검사·투입·불량·선입선출 정책, 기본 창고, 기본 BOM·라우팅 |
| MD-F03 | BOM(버전·승인) | C | 다단계, 버전, 유효일, 로스율, 투입 공정, 순환 검사 |
| MD-F04 | 공정 | C | 공정 마스터 |
| MD-F05 | 라우팅(버전) | C | 공정 순서, 수행 범위(AREA 필수·라인·허용 설비 선택), 공정 단위, LOT 정책, 공정검사 |
| MD-F06 | 작업장·라인 | C | AREA → LINE 2단계 계층(LINE은 AREA 소속 필수) |
| MD-F07 | 설비 | C | 라인 소속, 설비 라벨 |
| MD-F08 | 창고·로케이션 | C | 창고 유형, 라인 사이드 로케이션 |
| MD-F09 | 작업자·근무조 | C | 사원증, 작업자 언어, 근무조·업무 일자 |
| MD-F10 | 불량코드 | C | 분류, 공정별 적용 |
| MD-F11 | 거래처 | C | 공급사·고객, ERP 코드 |
| MD-F12 | 검사기준 | C | 품목 × 검사유형(× 공정), 항목·규격, 버전·승인 |
| MD-F13 | 엑셀 일괄 등록 | C | IF-F01이 파일 처리, MD가 행 검증·저장 |
| (확장) | 근무 캘린더, 비가동 사유 코드 | S | 비가동 사유는 PLT 공통코드 |
| (확장) | 대체 자재, 작업표준서·도면 첨부 | S | BOM 라인 대체 품목 테이블 추가 |
| (확장) | 안전재고 알림 | S | `item_site.safety_stock` 컬럼만 1차에 둠 |
| (확장) | AQL 샘플링, 공급사별 검사기준 | S | `inspection_spec.sample_method` 값 추가 |
| (확장) | 금형·치공구 | A | 별도 테이블 |

### 1.3 제외 항목
- 단위·환산(`unit`, `item_unit`) → UNIT 파트.
- 채번 규칙, 공통코드, 다국어 텍스트, 사이트(공장) → PLT 파트.
- 엑셀 파일 해석·작업 이력(`interface_job`) → IF 파트. ERP 품목 수신은 IF-F03이 MD 서비스를 호출한다.
- 작업지시에 복사된 BOM·라우팅 스냅샷(`wo_material`, `wo_operation`) → WO 파트.

---

## 2. 용어

| 용어 | 설명 |
|---|---|
| 품목 유형 (`item_type`) | 업무 분류. RM 원자재, SF 반제품, FG 완제품 + 고객사가 추가한 유형(CONSUMABLE 소모품, PACKAGING 포장재 등) |
| 품목 분류 (`item_class`) | LOT·재고 처리용 고정 분류 RM/SF/FG. LOT의 `lot_class`가 여기서 복사된다. 추가 유형은 셋 중 하나에 연결한다 |
| 품목-사이트 (`item_site`) | 공장별 품목 운영 정책. 품목을 그 공장에서 쓰려면 반드시 있어야 한다 |
| 상속 (정책 NULL) | `item_site` 정책 컬럼이 비어 있으면 사이트·테넌트 기본 설정(`md.default_*`)을 따른다 |
| BOM | 상위 품목 `base_qty`를 만드는 데 필요한 하위 품목과 소요량 |
| 상위 품목 · 하위 품목 | 상위 품목은 BOM으로 만들려는 제품(`bom_header.item_id`), 하위 품목은 그것을 만들 때 투입하는 구성품(`bom_line.child_item_id`, 원자재·반제품·부자재). 설비나 생산 라인과 무관하다 |
| BOM 라인 (`bom_line`) | BOM에 들어가는 하위 품목 **한 줄(행)**. 생산 라인(`work_center`)이 아니다. 어느 공정에서 넣는지는 `op_seq`까지만 알고, 그 공정을 수행하는 라인·설비는 라우팅과 작업 시작 때 정해진다 |
| 리비전 (`rev_no`) | BOM·라우팅·검사기준의 버전 번호. 품목별 1부터 증가. 낙관적 잠금 컬럼 `version`과 다름 |
| 승인 (APPROVED) | 내용이 확정되어 작업지시·검사에 쓸 수 있는 상태. 승인 후에는 수정할 수 없다 |
| 폐기 (OBSOLETE) | 더 이상 새 작업지시에 쓰지 않는 버전. 이미 확정된 작업지시는 영향 없음 |
| 유효 버전 | 기준일에 `valid_from ≤ 기준일 ≤ valid_to(또는 무기한)`인 APPROVED 버전 |
| 스냅샷 | 작업지시 확정(WO-F03) 때 BOM·라우팅을 작업지시 테이블로 복사한 것. MD 변경은 스냅샷에 반영되지 않는다 |
| 공정 (`operation`) | 프레스, 용접, 도장 같은 작업 종류. 테넌트 공통 |
| 라우팅 | 품목을 만드는 공정 순서. 공장(사이트)별로 다르다. 공정마다 수행 범위(AREA 필수, 라인·설비 선택)를 둔다 |
| 생산입고 지점 (`is_receipt_point`) | 완료 시 생산입고(PRD-F05)가 일어나는 공정. 1차는 마지막 공정만 |
| 작업장 (AREA) / 라인 (LINE) | 공장 구조 2단계 계층(AREA → LINE). 라인 아래 설비가 있다. AREA는 최상위이고 LINE은 반드시 AREA에 속한다 |
| 라인 사이드 로케이션 | 라인 옆 현장 자재 보관 위치. 불출 목적지, 백플러시 차감 위치 |
| 업무 일자 | 근무조 시작 시각이 속한 사이트 현지 날짜. 자정을 넘는 야간조도 시작일 |
| SPI | 코어가 정의하고 다른 모듈이 구현해 등록하는 인터페이스 |
| `MasterDataValidator` | MD 저장·승인·비활성 때 호출되는 검증 SPI. UNIT·INV·WO가 구현한다(§3.3) |

---

## 3. 설계 원칙

### 3.1 기본 원칙

| No | 원칙 | 설명 |
|---|---|---|
| P-01 | 삭제 대신 비활성 | 마스터는 `is_active = false`로 끈다. 예외: 한 번도 승인되지 않은 DRAFT 버전, 저장 직후 잘못 만든 하위 행(DRAFT 문서의 라인) |
| P-02 | 코드는 바꾸지 않는다 | `*_code`, `badge_no`를 뺀 코드는 생성 후 변경 불가. 바코드·ERP·이력이 코드를 기억하기 때문 |
| P-03 | 승인본은 고치지 않는다 | APPROVED BOM·라우팅·검사기준은 수정 불가. 바꾸려면 **새 리비전을 복사해 만들고 승인**한다 |
| P-04 | 스냅샷 원칙 | 작업지시는 확정할 때 BOM·라우팅을 복사한다. MD는 복사본을 절대 고치지 않는다. 진행 중 작업지시는 MD 변경의 영향을 받지 않는다 |
| P-05 | 테넌트 공통 vs 사이트 소속 | 품목·BOM·공정·불량코드·거래처·검사기준은 테넌트 공통, 작업장·설비·창고·로케이션·근무조·작업자·라우팅·품목-사이트는 사이트 소속(03 §4.1) |
| P-06 | 정책은 한 곳에 | 품목별 운영 정책은 `item_site` 컬럼이 원본이다. 같은 정책을 `config_value`의 ITEM_SITE 범위에 중복 저장하지 않는다. 컬럼이 NULL이면 `md.default_*` 설정을 상속한다 |
| P-07 | 다국어 이름 | 이름 컬럼(`*_name`)에는 테넌트 기본 언어 값, 번역은 PLT `i18n_text`(03 §4.6) |
| P-08 | 저장 시 검증 | 잘못된 기준정보는 현장에서 오류로 터진다. 저장·승인 시점에 최대한 막는다(순환 BOM, 단위 환산 불가, 라인 소속이 다른 설비 등) |
| P-09 | 단방향 의존 | MD는 PLT만 호출한다. MD보다 뒤에 있는 파트(UNIT·INV·WO)의 검증이 필요하면 SPI로 뒤집는다(§3.3) |

### 3.2 데이터 소유와 다른 파트의 사용

| MD 데이터 | 주로 읽는 파트 | 용도 |
|---|---|---|
| `item`, `item_site` | 전 파트 | 품목 분류, 기준 단위, LOT·검사·투입 정책 |
| `bom_header`, `bom_line` | WO, UNIT | 확정 시 스냅샷, 소요량 계산(`RequirementCalculator`) |
| `routing`, `routing_operation`, `routing_op_equipment` | WO, PRD | 확정 시 스냅샷, 공정 LOT 정책·허용 설비 |
| `work_center`, `equipment` | WO, PRD | 배정, 작업 시작 검증 |
| `warehouse`, `location` | INV, PRD, QC | 재고 위치, 라인 사이드 차감, 불량·격리 창고 |
| `worker`, `shift` | PRD, LOT | 사원증 스캔, 작업자 언어, 근무조·업무 일자(LOT `PER_SHIFT`) |
| `defect_code` | PRD, QC | 불량 입력 |
| `partner` | INV, LOT, QC | 입고 공급사, 출하 고객, 반품처 |
| `inspection_spec`, `inspection_spec_item` | QC | 검사 의뢰 시 기준 복사 |

### 3.3 단위 검증의 의존성 역전 (`MasterDataValidator` SPI)

호출 방향은 `UNIT ──▶ MD`다(03 §2.2). 그런데 품목·BOM·라우팅 저장 때 단위 검증(기준 단위가 PACKAGE 차원이 아닌지, 공정 단위가 환산되는지)이 필요하다. MD가 UNIT을 직접 부르면 방향이 거꾸로 된다. 그래서 **MD가 인터페이스를 정의하고, 뒤쪽 파트가 구현해 기동 시 등록**한다.

```
interface MasterDataValidator                       // MD 모듈에 정의
  supports(entityType: MdEntityType): bool          // ITEM, ITEM_SITE, BOM, ROUTING, INSP_SPEC, WAREHOUSE, LOCATION, ...
  validateSave(ctx: MdValidationContext): List<Violation>        // 저장(DRAFT 포함)
  validateApprove(ctx: MdValidationContext): List<Violation>     // BOM·라우팅·검사기준 승인
  validateDeactivate(ctx: MdValidationContext): List<Violation>  // 비활성, 정책 변경(LOT 관리 여부 등)

MdValidationContext
  tenantId, siteId?, entityType, entityId, before?, after, changedFields[]

Violation
  code: string            // 구현 파트의 오류 코드 그대로 (예: UNIT-E005, UNIT-E007, INV-E0xx)
  level: ERROR | WARN     // ERROR = 저장 중단, WARN = 409 경고 (confirmWarnings 재요청 시 통과)
  messageKey, details
```

| 구현(등록 파트) | 대상 | 검사 내용 |
|---|---|---|
| `UnitMasterDataValidator` (UNIT) | ITEM | 기준 단위 존재·활성·PACKAGE 아님(BR-UNIT-03), 이중 단위 차원이 기준 단위와 다름, 기준 단위 변경 시 UNIT 자체 제약 |
| 〃 | BOM | `bom_header.base_unit_id`가 상위 품목 기준 단위와 같음, 라인 `unit_id`가 하위 품목 기준 단위로 환산 가능(UNIT-E001/E002) |
| 〃 | ROUTING | `op_unit_id`가 품목 기준 단위로 환산 가능(BR-UNIT-11, UNIT-E005) |
| 〃 | INSP_SPEC | 측정 항목 `unit_id` 존재·활성 |
| `InventoryMasterDataValidator` (INV) | ITEM | 재고·미결 입고·출하가 있으면 기준 단위·`lot_controlled`·`item_class` 변경 차단(UNIT-E007 / INV 코드) |
| 〃 | ITEM, ITEM_SITE, WAREHOUSE, LOCATION | 비활성 시 재고 잔량이 있으면 WARN(설정 `md.deactivate_check`가 BLOCK이면 ERROR) |
| `WorkOrderMasterDataValidator` (WO) | ITEM, ROUTING, BOM, WORK_CENTER, EQUIPMENT | 비활성·폐기 시 진행 중(RELEASED·IN_PROGRESS·ON_HOLD) 작업지시가 참조하면 WARN. 스냅샷이므로 차단하지 않음 |

- 등록: 각 모듈이 기동 시 `MasterDataValidatorRegistry.register(validator)`를 호출한다. MD는 등록된 구현을 모두 호출해 결과를 모은다.
- 구현이 하나도 없으면(단위 모듈 미기동 등) MD는 **저장을 거부**한다(`MD-E040`). 단위 검증 없이 저장되는 일을 막는다.
- 검증 구현은 **조회만** 한다. 데이터 변경·외부 호출을 하지 않는다. MD 트랜잭션 안에서 호출된다.
- 같은 방식의 다른 예: UNIT의 캐시 무효화는 MD 이벤트 `MasterDataChanged`를 구독해서 한다(§12).

---

## 4. 데이터 모델

### 4.1 관계도

```mermaid
erDiagram
    item ||--o{ item_site : "공장별 정책"
    item ||--o{ bom_header : "상위 품목"
    bom_header ||--|{ bom_line : "구성"
    item ||--o{ bom_line : "하위 품목"
    item ||--o{ routing : "생산 공정"
    routing ||--|{ routing_operation : "공정 순서"
    operation ||--o{ routing_operation : "공정 종류"
    work_center ||--o{ routing_operation : "수행 라인"
    routing_operation ||--o{ routing_op_equipment : "허용 설비"
    equipment ||--o{ routing_op_equipment : "설비"
    work_center ||--o{ work_center : "상위 작업장"
    work_center ||--o{ equipment : "라인 소속"
    warehouse ||--|{ location : "로케이션"
    work_center ||--o{ location : "라인 사이드"
    warehouse ||--o{ routing_operation : "생산입고 창고"
    warehouse ||--o{ item_site : "기본 창고"
    routing ||--o{ item_site : "기본 라우팅"
    bom_header ||--o{ item_site : "기본 BOM"
    shift ||--o{ worker : "기본 근무조"
    work_center ||--o{ worker : "기본 라인"
    operation ||--o{ defect_code : "적용 공정"
    item ||--o{ inspection_spec : "검사 대상"
    operation ||--o{ inspection_spec : "공정검사 공정"
    inspection_spec ||--|{ inspection_spec_item : "검사 항목"
```

### 4.2 테이블 설명

| 테이블 | 이름 | 범위 | 설명 | 주요 사용 파트 |
|---|---|---|---|---|
| `item` | 품목 | 테넌트 | 코드, 이름, 유형·분류, 기준·보조 단위(UNIT 참조), 이중 단위 기대 비율·허용 편차, LOT 관리 여부, 유통기한, 고객 품번, 도면 번호 | 전체 |
| `item_site` | 품목-사이트 | 사이트 | LOT 생성 단위, 검사 대상(수입·최종·출하), 유효기간 필수, 선입선출 규칙·강제 수준, 투입 방식, 불량 처리, 초과 생산 허용률, 기본 창고·로케이션·BOM·라우팅, 안전재고(2차) | LOT, INV, WO, PRD, QC |
| `bom_header` | BOM 헤더 | 테넌트 | 상위 품목, 리비전, 상태, 유효 기간, 기준 수량·단위, 승인자 | WO, UNIT |
| `bom_line` | BOM 라인 | 테넌트 | 하위 품목, 소요량·단위, 로스율, 투입 공정, 투입 방식 덮어쓰기 | WO, UNIT |
| `operation` | 공정 | 테넌트 | 공정 코드·이름·분류, 기본 LOT 정책·공정검사 여부 | MD, WO, PRD |
| `routing` | 라우팅 | 사이트 | 품목, 리비전, 상태, 유효 기간 | WO |
| `routing_operation` | 라우팅 공정 | 사이트(헤더 따름) | 순번, 공정, **AREA(필수)**, 라인(선택), LOT 정책, 분할·병합 허용, 생산입고 지점, 공정검사, 공정 단위, 표준 주기, 생산입고 창고·로케이션 | WO, PRD |
| `routing_op_equipment` | 공정 허용 설비 | 사이트(헤더 따름) | **v1.0 추가 테이블.** 공정별 사용할 수 있는 설비와 기본(추천) 설비. 없으면 라인(라인도 없으면 AREA)의 모든 활성 설비 허용 | WO, PRD |
| `work_center` | 작업장·라인 | 사이트 | AREA(작업장) → LINE(라인) 2단계 계층 | WO, PRD |
| `equipment` | 설비 | 사이트 | 소속 라인, 설비 코드(라벨), 유형, 제조사 | WO, PRD |
| `warehouse` | 창고 | 사이트 | 유형 RAW·WIP·FG·DEFECT·QUARANTINE·SUPPLIER_RETURN | INV, QC |
| `location` | 로케이션 | 사이트 | 창고 안 위치(라벨), 라인 사이드 여부·라인, 창고 기본 로케이션 | INV, PRD |
| `shift` | 근무조 | 사이트 | 시작·종료 시각, 자정 넘김, 휴식(2차) | PRD, LOT |
| `worker` | 작업자 | 사이트 | 사원증 번호, 로그인 계정(선택), 작업자 언어, 기본 라인·근무조 | PRD, PLT(로그인) |
| `defect_code` | 불량 코드 | 테넌트 | 분류, 심각도, 적용 공정 | PRD, QC |
| `partner` | 거래처 | 테넌트 | 유형 SUPPLIER·CUSTOMER·BOTH, ERP 코드 | INV, QC |
| `inspection_spec` | 검사기준 | 테넌트 | 품목 × 검사유형(× 공정), 리비전, 상태, 시료 방식 | QC |
| `inspection_spec_item` | 검사 항목 | 테넌트 | 항목 이름, 방식(측정·합부·개수), 목표·하한·상한, 단위, 중요 항목 | QC |

### 4.3 품목 유형과 분류

| item_type | item_class | 설명 | 기본 LOT 접두 |
|---|---|---|---|
| RM | RM | 원자재 (시스템 기본) | R |
| SF | SF | 반제품 (시스템 기본) | S |
| FG | FG | 완제품 (시스템 기본) | P |
| CONSUMABLE (예) | RM | 소모품. 고객사가 공통코드 `ITEM_TYPE`에 추가 | R |
| PACKAGING (예) | RM | 포장재 | R |
| MERCHANDISE (예) | FG | 상품(구매 후 판매) | P |

- `item_type`은 PLT 공통코드 그룹 `ITEM_TYPE`의 값이어야 한다. 표준 값 RM·SF·FG는 시스템 코드다.
- 추가 유형은 공통코드 값의 속성(`code_value.attrs.item_class`)으로 기본 분류를 정하고, 품목 저장 시 `item_class`에 복사한다. 표준 유형은 `item_type = item_class`(DB CHECK).
- `item_class`는 재고·미결 문서가 있으면 바꿀 수 없다(`InventoryMasterDataValidator`).

### 4.4 품목-사이트 정책과 상속

| 컬럼 | 값 | 상속 설정 키 (NULL일 때) | 시스템 기본 | 사용 파트 |
|---|---|---|---|---|
| `lot_gen_rule` | PER_RECEIPT_LINE / PER_SUPPLIER_LOT / PER_PACKAGE / PER_WO / PER_QTY / PER_SHIFT / PER_DAY / MANUAL | `md.default_lot_gen_rule_rm` (RM), `md.default_lot_gen_rule_prod` (SF·FG) | PER_RECEIPT_LINE / PER_WO | LOT, INV, PRD |
| `lot_size` | 기준 단위 수량 | (상속 없음) | – | PRD |
| `qc_on_receipt` | bool | `md.default_qc_on_receipt` | false | QC, INV |
| `qc_on_final` | bool | `md.default_qc_on_final` | false | QC, PRD |
| `qc_on_shipping` | bool (2차) | `md.default_qc_on_shipping` | false | QC, INV |
| `expiry_required` | bool | `md.default_expiry_required` | false | INV, LOT |
| `issue_rule` | FIFO / FEFO / NONE | `md.default_issue_rule` | FIFO | INV, PRD |
| `issue_rule_enforce` | OFF / WARN / BLOCK | `md.default_issue_rule_enforce` | WARN | INV, PRD |
| `consumption_method` | SCAN / BACKFLUSH | `md.default_consumption_method` | SCAN | PRD |
| `defect_handling` | SPLIT_HOLD / RECORD_ONLY | `md.default_defect_handling` | RECORD_ONLY | PRD |
| `over_production_rate` | 0.0500 = 5% | `md.default_over_production_rate` | 0 | PRD, WO |

- 다른 파트는 컬럼을 직접 읽지 말고 **`ItemPolicyQuery.resolve(itemId, siteId)`**로 상속까지 풀린 값을 받는다(§6 MD-F02).
- BOM 라인의 `consumption_method`가 있으면 그 값이 `item_site`보다 우선한다(라인 > 하위 품목 item_site > 설정).
- `item.lot_controlled = false`면 `lot_gen_rule`은 무시하고 기본 LOT을 쓴다(03 §4.8).

### 4.5 유효 버전 선택 규칙 (BOM·라우팅·검사기준 공통)

1. 기준일 `asOf`(작업지시 계획 시작일, 검사 의뢰일 등, 사이트 현지 날짜)를 정한다.
2. `item_site.default_bom_id`(라우팅은 `default_routing_id`)가 있고 APPROVED이며 `asOf`에 유효하면 그것을 쓴다.
3. 아니면 상태 APPROVED, `valid_from ≤ asOf`, `valid_to IS NULL OR valid_to ≥ asOf`인 버전 중 `valid_from`이 가장 늦은 것(같으면 `rev_no`가 큰 것).
4. 없으면 `MD-E030`(BOM) / `MD-E031`(라우팅) / `MD-E032`(검사기준 — QC가 "기준 없음 검사"로 처리할지 판단).

조회 서비스: `MdQuery.effectiveBom(itemId, asOf)`, `MdQuery.effectiveRouting(itemId, siteId, asOf)`, `MdQuery.effectiveInspectionSpec(itemId, inspType, operationId?, asOf)`.

---

## 5. 상태 모델

### 5.1 BOM·라우팅·검사기준 상태 (`bom_header.status`, `routing.status`, `inspection_spec.status`)

```mermaid
stateDiagram-v2
    [*] --> DRAFT : 신규 작성 또는 새 리비전 복사
    DRAFT --> APPROVED : 승인 (검증 통과)
    DRAFT --> [*] : 삭제 (DRAFT만 물리 삭제)
    APPROVED --> OBSOLETE : 폐기 또는 유효기간 만료 정리
    OBSOLETE --> [*]
```

| 전이 | 조건 | 권한 | 처리 |
|---|---|---|---|
| (신규) → DRAFT | 품목 활성. `rev_no` = 품목(라우팅은 품목·사이트)의 최대 + 1 | `MD_BOM_EDIT` / `MD_ROUTING_EDIT` / `MD_INSP_SPEC_EDIT` | 헤더·라인 저장 |
| DRAFT → DRAFT (수정) | 상태 DRAFT, `version` 일치 | 같음 | 헤더·라인 저장, 저장 검증 |
| DRAFT → APPROVED | 승인 검증 통과(§6 각 기능), 자기 승인 허용 설정 확인 | `MD_BOM_APPROVE` / `MD_ROUTING_APPROVE` / `MD_INSP_SPEC_APPROVE` | 기존 승인본 유효기간 정리(BR-MD-08), 감사로그, `MasterDataChanged(APPROVED)` |
| DRAFT → 삭제 | 상태 DRAFT | EDIT 권한 | 라인·헤더 물리 삭제, 감사로그 |
| APPROVED → OBSOLETE | 사유 필수 | APPROVE 권한 | `valid_to`가 비었거나 오늘 이후면 오늘로 설정, 감사로그, `MasterDataChanged(OBSOLETED)` |
| APPROVED → DRAFT | **불가** (`MD-E005`) | – | 새 리비전 복사로 대신 |
| OBSOLETE → 기타 | **불가** (`MD-E005`) | – | 필요하면 복사해서 새 리비전 |

- 상태 전이 검증은 `MdVersionStateMachine` 한 곳에서 한다(03 §4.7). 별도 상태 이력 테이블은 두지 않고 `audit_log`에 남긴다.
- 이 상태 코드는 검사기준에도 같은 값으로 쓴다. 03 §7 표에는 `bom_header`, `routing`만 있으므로 `inspection_spec` 추가를 요청한다(OI-MD-01).

### 5.2 마스터 활성 상태 (`is_active`)

| 전이 | 조건 | 결과 |
|---|---|---|
| 활성 → 비활성 | 비활성 검증(SPI) 통과. WARN이면 확인 후 진행 | 새 문서(작업지시, 입고, BOM 라인, 라우팅 공정 등)에서 선택 불가. 진행 중 문서는 계속 처리 |
| 비활성 → 활성 | 상위 데이터가 활성(예: 로케이션이면 창고 활성) | 다시 선택 가능 |

---

## 6. 기능 명세

> 모든 쓰기 기능은 공통 파이프라인을 따른다: 인증 → 테넌트 설정 → 멱등성(`IdempotencyService.run`) → 검증 → 잠금 → 처리 → `AuditService.record` → `OutboxService.append` → 커밋.
> 수정은 `version`(낙관적 잠금) 일치가 필수다. 불일치 시 `PLT-E015`.
> 이름 번역은 요청의 `translations: { "en": "...", "vi": "..." }`를 받아 PLT `I18nTextService.put(entityType, entityId, field, translations)`로 같은 트랜잭션에서 저장한다.

### MD-F01 품목

| 항목 | 내용 |
|---|---|
| 단계 | C |
| 호출 | W-MD-01 · `POST/PATCH /api/v1/md/items`, `POST /items/{id}/deactivate`, `POST /items/{id}/activate` · IF-F01(엑셀) · IF-F03(ERP 수신) |
| 권한 | `MD_ITEM_EDIT` (조회 `MD_VIEW`) |
| 입력 | `itemCode, itemName, itemType, itemClass(추가 유형만), spec, baseUnit, secondaryUnit, catchWeight, cwExpectedFactor, cwTolerancePct, lotControlled, shelfLifeDays, customerPartNo, drawingNo, ext, translations, siteIds[](품목-사이트 자동 생성 대상)` |

**검증 (순서대로)**

| No | 검증 | 실패 |
|---|---|---|
| 1 | 필수값(`itemCode`, `itemName`, `itemType`, `baseUnit`) | PLT-E011 |
| 2 | 코드 형식: 설정 `md.code_pattern` 정규식, 30자 이하 | MD-E002 |
| 3 | 코드 중복 (테넌트) | MD-E001 |
| 4 | 수정 시 코드 변경 시도 | MD-E003 |
| 5 | `itemType`이 공통코드 `ITEM_TYPE`의 활성 값. 표준 유형은 `itemClass = itemType`, 추가 유형은 코드 속성 또는 입력값으로 `itemClass` 결정 | MD-E010 |
| 6 | 이중 단위: `catchWeight = true`면 보조 단위·기대 비율·허용 편차 필수 | MD-E011 |
| 7 | 유통기한 > 0 | PLT-E010 |
| 8 | `MasterDataValidator.validateSave(ITEM)` — 단위(UNIT), 기준 단위·LOT 관리·분류 변경 가능 여부(INV) | 구현 파트 코드 (UNIT-E002, UNIT-E007 등) |

**처리 (한 트랜잭션)**
1. `item` INSERT 또는 UPDATE(`version + 1`).
2. 신규이고 설정 `md.auto_create_item_site = true`면 `siteIds`(없으면 테넌트의 활성 사이트 전체)에 대해 `item_site`를 정책 NULL(상속)로 생성.
3. 번역 저장(`I18nTextService.put`).
4. `AuditService.record('ITEM', id, before, after, reason)`.
5. `OutboxService.append(MasterDataChanged{entityType: ITEM, changeType: CREATED|UPDATED})`.

**비활성 (`deactivate`)**
1. `MasterDataValidator.validateDeactivate(ITEM)` — INV(재고 잔량) WARN, WO(진행 중 작업지시) WARN.
2. 이 품목을 하위 품목으로 쓰는 APPROVED BOM이 있으면 WARN `MD-E021`(목록 포함).
3. `md.deactivate_check = BLOCK`이면 WARN을 ERROR로 바꾼다(`MD-E020`).
4. `is_active = false`, 해당 품목의 `item_site`도 모두 비활성. 감사로그, `MasterDataChanged(DEACTIVATED)`.
5. BOM·라우팅·검사기준은 상태를 바꾸지 않는다(새 작업지시는 품목 비활성 검사로 막힘).

**출력**: 품목 상세(`id, itemCode, version, ...`, 생성된 `itemSites[]`).
**이벤트**: `MasterDataChanged`.

### MD-F02 품목-사이트 설정

| 항목 | 내용 |
|---|---|
| 단계 | C |
| 호출 | W-MD-02 · `GET/PUT /api/v1/md/items/{itemId}/sites/{siteId}`, `GET /api/v1/md/items/{itemId}/sites/{siteId}/policy` |
| 권한 | `MD_ITEM_SITE_EDIT` |
| 입력 | §4.4 정책 컬럼(NULL = 상속), `defaultWarehouseId, defaultLocationId, defaultRoutingId, defaultBomId, lotSize, safetyStock` |

**검증 (순서대로)**

| No | 검증 | 실패 |
|---|---|---|
| 1 | 품목·사이트 활성, 사용자 사이트 권한 | MD-E004 / PLT-E003 |
| 2 | 코드값 목록(§4.4) | PLT-E010 |
| 3 | `lot_gen_rule = PER_QTY`이면 `lot_size` 필수·양수 | MD-E012 |
| 4 | `lot_gen_rule`과 분류 적합성: PER_WO·PER_QTY·PER_SHIFT·PER_DAY는 SF·FG, PER_RECEIPT_LINE·PER_SUPPLIER_LOT·PER_PACKAGE는 주로 RM(외부 입고) — 부적합은 WARN | MD-E013 (WARN) |
| 5 | `issue_rule = FEFO`인데 유효 `expiry_required = false` 또는 `item.shelf_life_days` 없음 | MD-E014 (WARN) |
| 6 | 기본 창고·로케이션: 같은 사이트, 활성, 로케이션이 그 창고 소속 | MD-E015 |
| 7 | 기본 BOM: 같은 품목, APPROVED. 기본 라우팅: 같은 품목·사이트, APPROVED | MD-E016 |
| 8 | `over_production_rate` 0 ~ 1 | PLT-E010 |
| 9 | `MasterDataValidator.validateSave(ITEM_SITE)` | 구현 파트 코드 |

**처리**: `item_site` UPSERT, 감사로그, `MasterDataChanged(ITEM_SITE)`.

**정책 조회 서비스** `ItemPolicyQuery.resolve(itemId, siteId) → ItemPolicy`
1. `item_site` 행 조회. 없거나 비활성이면 `MD-E017`.
2. NULL 컬럼은 `ConfigService.get('md.default_*', {tenantId, siteId})`로 채운다(SITE > TENANT > SYSTEM).
3. 결과에 `item.lot_controlled`, `item.item_class`, `item.base_unit_id`, `item.shelf_life_days`를 함께 담는다.
4. 결과는 요청 범위 캐시(같은 트랜잭션 안 재사용). 테넌트 캐시는 `MasterDataChanged`로 무효화.

### MD-F03 BOM (버전·승인)

| 항목 | 내용 |
|---|---|
| 단계 | C |
| 호출 | W-MD-03 · `POST /api/v1/md/boms`, `PATCH /boms/{id}`, `DELETE /boms/{id}`(DRAFT), `POST /boms/{id}/copy`, `/approve`, `/obsolete`, `GET /boms/{id}/explode`, `GET /items/{id}/where-used` |
| 권한 | 작성·수정·복사·삭제 `MD_BOM_EDIT`, 승인·폐기 `MD_BOM_APPROVE` |
| 입력 | 헤더 `itemId, validFrom, validTo, baseQty{value,unit}, description, changeReason` / 라인 `lineNo, childItemId, qtyPer{value,unit}, lossRate, opSeq, consumptionMethod, memo` |

**저장 검증 (DRAFT 저장 시)**

| No | 검증 | 실패 |
|---|---|---|
| 1 | 상태 DRAFT (신규 제외) | MD-E005 |
| 2 | 상위 품목 활성, 분류 SF·FG (RM BOM은 설정 `md.allow_rm_bom`이 true일 때만) | MD-E004 / MD-E022 |
| 3 | 라인 1건 이상 (승인 시 필수, 저장 시는 경고 없음) | – |
| 4 | 라인 하위 품목 활성, 상위 품목과 다름 | MD-E004 / MD-E023 |
| 5 | 같은 하위 품목·같은 `opSeq` 중복 라인 | MD-E024 (WARN) |
| 6 | `qtyPer > 0`, `0 ≤ lossRate < 1`, `lineNo` 유일 | PLT-E010 / MD-E025 |
| 7 | 순환 검사(§6.1 쿼리): 상위 품목이 하위 품목 아래에서 다시 나오면 | MD-E026 (경로 포함) |
| 8 | 전개 깊이 > `md.bom_max_depth` | MD-E027 |
| 9 | `MasterDataValidator.validateSave(BOM)` — 단위(UNIT) | UNIT-E001/E002 등 |

**승인 검증 (`approve`)**: 저장 검증 1~9를 다시 수행 + 아래.

| No | 검증 | 실패 |
|---|---|---|
| 10 | 라인 1건 이상 | MD-E028 |
| 11 | 자기 승인: `md.approval_self_allowed = false`이고 승인자 = 마지막 수정자 | MD-E029 |
| 12 | 유효기간 겹침: 같은 품목의 APPROVED 버전 중 `valid_from ≥ 새 valid_from`이면서 겹치는 것 | MD-E009 |
| 13 | 라인 `opSeq`가 이 품목의 유효 라우팅(전 사이트)에 없는 값 | MD-E033 (WARN) |
| 14 | 하위 품목 중 BOM도 없고 입고(RM)도 아닌 SF (하위 BOM 미승인) | MD-E034 (WARN) |
| 15 | `MasterDataValidator.validateApprove(BOM)` | 구현 파트 코드 |

**승인 처리 (한 트랜잭션)**
1. 상위 품목 `item` 행 `SELECT ... FOR UPDATE` (같은 품목 BOM 동시 승인 직렬화).
2. 검증 10~15.
3. 겹치는 기존 APPROVED 버전 중 `valid_from < 새 valid_from`인 것은 `valid_to = 새 valid_from − 1일`로 자르기(`md.bom_overlap_policy = AUTO_TRUNCATE`, 기본). `BLOCK`이면 MD-E009.
4. `status = APPROVED`, `approved_by/at` 기록.
5. 감사로그(잘린 이전 버전 포함), `MasterDataChanged(BOM, APPROVED)`.

**복사(새 리비전)**: 원본(상태 무관) 헤더·라인을 복사, `rev_no = max + 1`, `status = DRAFT`, `copied_from_id` 기록, `valid_from` = 입력값(기본 오늘).

**폐기**: 사유 필수. `status = OBSOLETE`, `valid_to`가 비었거나 오늘 이후면 오늘. WO 검증기 WARN(이 BOM으로 확정되었고 진행 중인 작업지시 — 스냅샷이므로 영향 없음 안내).

**전개 조회 (`explode`)**: `?asOf=&qty=&levels=` 다단계 정전개. 각 레벨은 하위 품목의 유효 BOM을 사용. 소요량 계산은 UNIT `RequirementCalculator`가 아니라 **표시용 근사**(설정 `md.explode_use_requirement_calc = true`면 WO 확정과 같은 계산을 쓰기 위해 결과에 라인 정보만 주고 화면에서 UNIT API를 호출한다). WO 확정 시 실제 계산은 WO → UNIT이 한다.

#### 6.1 BOM 순환 검사 쿼리
새 라인(상위 `:parent` → 하위 `:child`)을 추가할 때, 하위 품목에서 아래로 전개하다 상위 품목이 나오면 순환이다. OBSOLETE를 뺀 **모든 리비전**(DRAFT 포함)을 대상으로 보수적으로 검사한다.

```sql
-- MariaDB 10.11. :child, :parent는 애플리케이션 바인딩 값. 저장소 기반 클래스가 tenant_id 조건을 덧붙인다.
-- path는 쉼표로 이어 붙인 품목 id 문자열이다 (깊이 20 × 37자 = 740자 이내라 CHAR(800)이면 충분).
WITH RECURSIVE down(item_id, depth, path) AS (
    SELECT :child, 0, CAST(:child AS CHAR(800))
  UNION ALL
    SELECT bl.child_item_id, d.depth + 1, CONCAT(d.path, ',', bl.child_item_id)
    FROM down d
    JOIN bom_header bh ON bh.item_id = d.item_id AND bh.status <> 'OBSOLETE'
    JOIN bom_line   bl ON bl.bom_id = bh.id
    WHERE FIND_IN_SET(bl.child_item_id, d.path) = 0
      AND d.depth < 20                         -- md.bom_max_depth
)
SELECT path FROM down WHERE item_id = :parent LIMIT 1;   -- 행이 있으면 MD-E026
```

### MD-F04 공정

| 항목 | 내용 |
|---|---|
| 단계 | C |
| 호출 | W-MD-04 · `POST/PATCH /api/v1/md/operations`, `/deactivate`, `/activate` |
| 권한 | `MD_ROUTING_EDIT` |
| 입력 | `opCode, opName, opCategory, defaultLotPolicy, defaultQcRequired, description, translations` |

**검증**: 필수값(PLT-E011) → 코드 형식(MD-E002) → 중복(MD-E001) → 코드 변경(MD-E003) → `opCategory`가 공통코드 `OP_CATEGORY` 값(MD-E010).
**처리**: 저장, 감사로그, `MasterDataChanged(OPERATION)`.
**비활성**: APPROVED 라우팅이 사용 중이면 WARN(MD-E021). 기본값(`default_lot_policy`, `default_qc_required`)은 라우팅 공정 신규 입력 시 초기값으로만 쓰고 기존 라우팅에 전파하지 않는다.

### MD-F05 라우팅 (버전)

| 항목 | 내용 |
|---|---|
| 단계 | C |
| 호출 | W-MD-05 · `POST /api/v1/md/routings`, `PATCH /routings/{id}`, `DELETE /routings/{id}`(DRAFT), `/copy`, `/approve`, `/obsolete` |
| 권한 | 작성 `MD_ROUTING_EDIT`, 승인·폐기 `MD_ROUTING_APPROVE` |
| 입력 | 헤더 `siteId(X-Site-Id), itemId, validFrom, validTo, description, changeReason` / 공정 `opSeq, operationId, areaId(필수), workCenterId(선택, 라인), lotPolicy, allowSplit, allowMerge, qcRequired, opUnit, stdCycleSec, receiptWarehouseId, receiptLocationId, equipments[{equipmentId, isDefault}]` |

**저장 검증 (순서대로)**

| No | 검증 | 실패 |
|---|---|---|
| 1 | 상태 DRAFT (신규 제외) | MD-E005 |
| 2 | 품목 활성, 분류 SF·FG, 이 사이트의 `item_site` 존재 | MD-E004 / MD-E022 / MD-E017 |
| 3 | `opSeq` 양수·유일 | MD-E035 |
| 4 | 공정 활성 | MD-E004 |
| 5 | `areaId`가 같은 사이트의 활성 **AREA**. `workCenterId`가 있으면 같은 사이트의 활성 **LINE**이고 그 부모가 `areaId` | MD-E036 |
| 6 | 허용 설비(선택)가 모두 활성이고 공정 범위 안(라인이 있으면 그 라인 소속, 없으면 `areaId` 아래 라인 소속), 기본 설비는 최대 1개 | MD-E037 |
| 7 | 생산입고 창고·로케이션: 같은 사이트, 활성, 로케이션이 그 창고 소속 | MD-E015 |
| 8 | `MasterDataValidator.validateSave(ROUTING)` — `op_unit` 환산(UNIT-E005) | UNIT-E005 등 |

**처리 규칙**
- 저장 시 `opSeq`가 가장 큰 공정의 `is_receipt_point = true`, 나머지는 false로 **자동 설정**한다(BR-MD-11). 사용자가 입력하지 않는다.
- 마지막 공정에 생산입고 창고가 없으면 `item_site.default_warehouse_id`를 쓴다. 둘 다 없으면 승인 검증에서 `MD-E038`.
- 공정 신규 행의 `lot_policy`, `qc_required` 초기값은 `operation.default_*`.
- **수행 범위 3단계(D-MD-07)**: AREA는 필수이고, 라인과 허용 설비는 선택이다. 라우팅이 정하는 것은 "이 공정을 어느 범위에서 할 수 있는가"이며 실제 라인·설비는 작업지시 배정(WO-F04)이나 현장 작업 시작(PRD-F02)에서 확정된다. 허용 설비는 작업량 배분이 아니라 **설비 자격 제한**이 필요할 때만 등록한다.

**승인 검증**: 저장 검증 1~8 + 아래.

| No | 검증 | 실패 |
|---|---|---|
| 9 | 공정 1개 이상 | MD-E039 |
| 10 | 마지막 공정 생산입고 위치 결정 가능 | MD-E038 |
| 11 | `qc_required = true` 공정에 APPROVED IN_PROCESS 검사기준(품목·공정) 없음 | MD-E041 (WARN) |
| 12 | 이 품목 유효 BOM 라인의 `op_seq`가 라우팅에 없음 | MD-E033 (WARN) |
| 13 | 자기 승인 제한 | MD-E029 |
| 14 | 유효기간 겹침(같은 품목·사이트) — BOM과 같은 처리(`md.bom_overlap_policy`) | MD-E009 |
| 15 | `MasterDataValidator.validateApprove(ROUTING)` | 구현 파트 코드 |

**승인 처리**: `item_site` 행 `FOR UPDATE` → 검증 → 이전 버전 유효기간 정리 → APPROVED → 감사로그 → `MasterDataChanged(ROUTING, APPROVED)`.
**복사·폐기**: BOM과 같다. 복사 시 `routing_op_equipment`도 복사한다.

> 단일 공정 품목(D-MD-01)은 1단계 라우팅으로 등록한다. 설정 `md.require_routing_for_production = false`면 라우팅 없는 생산 품목을 허용하고, WO 확정 시 WO가 "1공정 가상 라우팅"을 만든다(WO 문서 범위).

### MD-F06 작업장·라인

| 항목 | 내용 |
|---|---|
| 단계 | C |
| 호출 | W-MD-06 · `POST/PATCH /api/v1/md/work-centers`, `/deactivate`, `/activate`, `GET /work-centers/tree` |
| 권한 | `MD_FACTORY_EDIT` |
| 입력 | `workCenterCode, workCenterName, workCenterType(AREA/LINE), parentId, sortOrder, translations` |

**검증**: 필수값 → 코드 형식·중복(사이트 내) → 계층 규칙: AREA는 부모가 없다(최상위), LINE의 부모는 같은 사이트의 활성 AREA이며 필수(`MD-E042`) → 부모 같은 사이트·활성 → 부모 변경 시 순환 없음(`MD-E043`) → 유형 변경은 하위 행(설비, 라인 사이드 로케이션, 라우팅 공정)이 없을 때만(`MD-E044`).
**비활성**: 활성 하위 라인·설비가 있으면 ERROR(`MD-E045`, 먼저 하위를 비활성). APPROVED 라우팅 공정이 이 AREA·라인을 쓰면 WARN(`MD-E021`). WO 검증기 WARN.

### MD-F07 설비

| 항목 | 내용 |
|---|---|
| 단계 | C |
| 호출 | W-MD-06 · `POST/PATCH /api/v1/md/equipment`, `/deactivate`, `/activate`, `POST /equipment/{id}/print-label`(IF-F05 호출) |
| 권한 | `MD_FACTORY_EDIT` |
| 입력 | `equipmentCode, equipmentName, equipmentType, workCenterId, maker, modelNo, serialNo, installDate, translations` |

**검증**: 필수값 → 코드 형식·중복(사이트 내) → `workCenterId`가 같은 사이트 활성 LINE(`MD-E036`) → `equipmentType`이 공통코드 `EQUIPMENT_TYPE` 값(`MD-E010`) → 라인 변경 시 이 설비를 허용 설비로 쓰는 APPROVED 라우팅 공정의 수행 범위(라인·AREA)를 벗어나면 ERROR(`MD-E037`, 라우팅 새 리비전 필요).
**처리**: 저장, 감사로그, `MasterDataChanged(EQUIPMENT)`. 설비 라벨은 IF-F05 `LabelService.print('EQUIPMENT', id)`로 출력(커밋 후).
**비활성**: 진행 중 작업지시 배정 WARN(WO 검증기). 실시간 가동·비가동 상태는 2차 별도 테이블(OI-MD-05).

### MD-F08 창고·로케이션

| 항목 | 내용 |
|---|---|
| 단계 | C |
| 호출 | W-MD-07 · `POST/PATCH /api/v1/md/warehouses`, `/locations`, 각 `/deactivate`, `/activate`, `POST /locations/{id}/print-label` |
| 권한 | `MD_WAREHOUSE_EDIT` |
| 입력 | 창고 `warehouseCode, warehouseName, warehouseType` / 로케이션 `warehouseId, locationCode, locationName, isLineSide, workCenterId` |

**검증**

| No | 검증 | 실패 |
|---|---|---|
| 1 | 필수값, 코드 형식, 중복(사이트 내. 로케이션 코드는 창고가 달라도 사이트 내 유일 — 스캔 한 번으로 위치 확정) | PLT-E011 / MD-E002 / MD-E001 |
| 2 | 창고 유형 값 | PLT-E010 |
| 3 | 창고 유형 변경: 재고 잔량이 있으면 불가(INV 검증기) | INV 코드 |
| 4 | 로케이션 창고가 같은 사이트·활성 | MD-E004 |
| 5 | 라인 사이드면 `workCenterId` 필수, 같은 사이트 활성 LINE, 그 라인에 활성 라인 사이드 로케이션이 이미 있으면 | MD-E046 |
| 6 | 라인 사이드 로케이션은 창고 유형 WIP 권장(아니면 WARN) | MD-E047 (WARN) |

**처리**
- 창고 생성 시 설정 `md.auto_create_default_location = true`(기본)면 기본 로케이션(`{WAREHOUSE_CODE}-DEFAULT`, `is_default = true`)을 함께 만든다. 재고 키의 로케이션이 항상 존재하도록 하기 위함이다.
- 기본 로케이션은 비활성할 수 없다(창고 비활성으로만, `MD-E048`).
- 감사로그, `MasterDataChanged(WAREHOUSE|LOCATION)`.

**비활성**: 재고 잔량 WARN/ERROR(INV 검증기), `item_site.default_*`·라우팅 생산입고 위치로 쓰이면 WARN(`MD-E021`). 창고 비활성 시 하위 로케이션도 비활성.

### MD-F09 작업자·근무조

| 항목 | 내용 |
|---|---|
| 단계 | C |
| 호출 | W-MD-08 · `POST/PATCH /api/v1/md/workers`, `/shifts`, 각 `/deactivate`, `/activate`, `POST /workers/{id}/print-badge`, `GET /api/v1/md/shifts/resolve?at=` |
| 권한 | `MD_WORKER_EDIT` |
| 입력 | 작업자 `workerCode, workerName, badgeNo, userId, defaultLang, defaultWorkCenterId, defaultShiftId` / 근무조 `shiftCode, shiftName, startTime, endTime, breakMinutes, sortOrder` |

**작업자 검증**: 필수값 → 코드 형식·중복(MD-E001) → 사원증 번호 중복(테넌트, `MD-E049`) → `userId`가 같은 테넌트 활성 사용자이고 다른 작업자에 연결되지 않음(`MD-E050`) → `defaultLang`이 테넌트 지원 언어(`PLT` 설정 `plt.supported_langs`, `MD-E051`) → 기본 라인·근무조가 같은 사이트·활성(`MD-E004`).
- 사원증 번호는 분실 재발급 때 바꿀 수 있다(코드 불변 원칙의 예외). 변경은 감사로그에 남긴다.

**근무조 검증**: `startTime ≠ endTime`(`MD-E052`) → `crosses_midnight`는 서버가 `endTime ≤ startTime`으로 계산(입력 무시) → 같은 사이트의 활성 근무조와 시간대 겹침은 WARN(`MD-E053`).

**업무 일자·근무조 결정 서비스** `ShiftQuery.resolve(siteId, at: datetime(UTC)) → {shiftId, shiftCode, businessDate}`
1. `at`을 사이트 시간대(PLT `site`)의 현지 시각 `t`, 현지 날짜 `d`로 바꾼다.
2. 활성 근무조를 `sort_order`순으로 보며 `t`가 속하는 근무조를 찾는다.
   - 자정을 넘지 않는 근무조: `start ≤ t < end` → 업무 일자 `d`.
   - 자정을 넘는 근무조: `t ≥ start` → `d`, `t < end` → `d − 1일`(시작일).
3. 없으면(근무조 공백 시간) `shiftId = NULL`, 업무 일자 `d`.
- LOT `PER_SHIFT`·`PER_DAY`, LOT 날짜 토큰, 작업일보가 이 서비스를 쓴다(03 §4.5).

### MD-F10 불량코드

| 항목 | 내용 |
|---|---|
| 단계 | C |
| 호출 | W-MD-09 · `POST/PATCH /api/v1/md/defect-codes`, `/deactivate`, `/activate`, `GET /defect-codes?operationId=` |
| 권한 | `MD_DEFECT_EDIT` |
| 입력 | `defectCode, defectName, defectCategory, severity, operationId, sortOrder, translations` |

**검증**: 필수값 → 코드 형식·중복 → 분류가 공통코드 `DEFECT_CATEGORY` 값(`MD-E010`) → 공정 활성(`MD-E004`).
**조회 규칙**: 현장 화면은 `operationId`로 조회하면 `operation_id = 해당 공정 OR operation_id IS NULL`인 활성 코드를 `sort_order`순으로 받는다.

### MD-F11 거래처

| 항목 | 내용 |
|---|---|
| 단계 | C |
| 호출 | W-MD-10 · `POST/PATCH /api/v1/md/partners`, `/deactivate`, `/activate` · IF-F03(ERP 수신) |
| 권한 | `MD_PARTNER_EDIT` |
| 입력 | `partnerCode, partnerName, partnerType, erpCode, bizRegNo, countryCode, contactName, phone, email, translations` |

**검증**: 필수값 → 코드 형식·중복 → `erpCode` 중복(`MD-E054`) → 유형 변경: SUPPLIER → CUSTOMER처럼 기존 역할을 빼는 변경은 미결 입고·출하 지시가 있으면 WARN(INV 검증기).
**처리**: 저장, 감사로그, `MasterDataChanged(PARTNER)`.

### MD-F12 검사기준

| 항목 | 내용 |
|---|---|
| 단계 | C |
| 호출 | W-MD-11 · `POST /api/v1/md/inspection-specs`, `PATCH /{id}`, `DELETE /{id}`(DRAFT), `/copy`, `/approve`, `/obsolete` |
| 권한 | 작성 `MD_INSP_SPEC_EDIT`, 승인·폐기 `MD_INSP_SPEC_APPROVE` |
| 입력 | 헤더 `itemId, inspType, operationId, validFrom, validTo, sampleMethod, sampleSize, samplePct, description` / 항목 `seq, checkName, method, targetValue, lsl, usl, unit, decimals, isCritical, instrument, sampleSize, memo, translations` |

**저장 검증**

| No | 검증 | 실패 |
|---|---|---|
| 1 | 상태 DRAFT (신규 제외) | MD-E005 |
| 2 | 품목 활성 | MD-E004 |
| 3 | `inspType`이 공통코드 `INSP_TYPE` 값(표준 RECEIVING·IN_PROCESS·FINAL·SHIPPING, 고객사 추가 가능 — 03 §11) | MD-E010 |
| 4 | IN_PROCESS면 `operationId` 필수·활성 | MD-E055 |
| 5 | 시료 방식별 필수값(FIXED → `sampleSize`, PERCENT → `samplePct`) | MD-E056 |
| 6 | 항목: `seq` 유일, MEASURE는 `lsl`·`usl` 중 하나 이상, `lsl ≤ target ≤ usl`(있는 값끼리) | MD-E057 |
| 7 | `MasterDataValidator.validateSave(INSP_SPEC)` — 측정 단위 | UNIT 코드 |

**승인 검증**: 저장 검증 + 항목 1개 이상(`MD-E058`) + 자기 승인 제한(`MD-E029`) + 유효기간 겹침(같은 품목·유형·공정, `MD-E009`).
**승인 처리**: BOM과 같다(이전 버전 유효기간 정리, 감사로그, `MasterDataChanged(INSP_SPEC, APPROVED)`).
**사용**: QC-F01이 의뢰 생성 시 `MdQuery.effectiveInspectionSpec(...)`으로 찾은 기준을 검사 의뢰에 복사(스냅샷)한다. 이후 기준 변경은 진행 중 의뢰에 영향 없다.

### MD-F13 엑셀 일괄 등록

| 항목 | 내용 |
|---|---|
| 단계 | C |
| 호출 | W-MD-12(IF 업로드 공통 화면을 MD 템플릿으로 연다) · `GET /api/v1/md/import-templates`, `GET /api/v1/md/import-templates/{entity}`(양식 다운로드, IF-F02) · 업로드는 `POST /api/v1/if/excel-imports`(IF-F01) |
| 권한 | `MD_BULK_IMPORT` + 대상 엔티티의 EDIT 권한 |
| 입력 | 엔티티 종류, 파일, 모드(`INSERT_ONLY` / `UPSERT`), 검증만(`dryRun`) |

**역할 분담**

| 단계 | 담당 | 내용 |
|---|---|---|
| 파일 수신·시트 해석·행 분리 | IF-F01 | `interface_job` 기록, 행을 `Map<column, string>`으로 변환 |
| 행 검증·저장 | MD `MdImportService.importRows(entity, rows, mode, dryRun)` | 각 행을 해당 기능(MD-F01 ~ F12)의 **같은 서비스 메서드**로 처리. 화면 등록과 검증 규칙이 같다 |
| 오류 기록·결과 파일 | IF-F01 | `interface_job_error`에 행 번호·컬럼·오류 코드 저장, 오류 행 표시 엑셀 제공 |

**처리 규칙**
1. 엔티티 순서: 한 파일(여러 시트)이면 §FLOW-MD-01 등록 순서대로 시트를 처리한다(작업장 → 설비 → 창고 → 로케이션 → 거래처 → 품목 → 품목-사이트 → 공정 → 라우팅 → BOM → 검사기준 → 근무조 → 작업자 → 불량코드). 단위·품목 단위는 UNIT 템플릿(IF가 UNIT 서비스 호출)으로 품목 다음에 처리한다.
2. 참조는 **코드**로 받는다(`baseUnitCode`, `parentItemCode`, `workCenterCode`). MD가 id로 바꾼다. 같은 파일 앞 시트에서 만든 코드도 찾는다.
3. 트랜잭션 단위: 설정 `md.import_commit_unit` = `ROW`(기본, 행마다 커밋, 실패 행만 건너뜀) / `ALL`(전체 성공 시만 커밋). BOM·라우팅은 **문서 단위**(같은 상위 품목·리비전의 행 묶음)로 커밋한다.
4. BOM·라우팅·검사기준은 DRAFT로 만든다. 업로드 옵션 `approve = true`이고 사용자에게 APPROVE 권한이 있으면 저장 직후 승인까지 수행한다(승인 검증 실패 시 DRAFT로 남기고 오류 기록).
5. WARN 규칙은 업로드 옵션 `confirmWarnings`가 true일 때 통과, 아니면 오류로 기록.
6. 최대 행 수 `md.import_max_rows`(기본 5,000). 초과 시 `MD-E059`.
7. 결과: `{ total, success, failed, warnings }` → IF가 `interface_job.status`(SUCCESS / PARTIAL / FAILED) 결정.
8. 이벤트: 행마다 `MasterDataChanged`를 쌓지 않고 업로드 1건당 `MasterDataChanged{changeType: BULK, entityType, count}` 1건.

**템플릿 컬럼 예 (품목)**: `item_code*`, `item_name*`, `item_type*`, `item_class`, `spec`, `base_unit_code*`, `secondary_unit_code`, `catch_weight`, `cw_expected_factor`, `cw_tolerance_pct`, `lot_controlled`, `shelf_life_days`, `customer_part_no`, `drawing_no`, `name_en`, `name_vi`, `ext.*`(확장 속성 열은 `ext.` 접두).

### MD 공통 조회 서비스 (다른 파트가 호출)

| 서비스.메서드 | 반환 | 호출 파트 |
|---|---|---|
| `MdQuery.item(itemId)` / `itemByCode(code)` | 품목(활성 여부 포함) | 전체 |
| `ItemPolicyQuery.resolve(itemId, siteId)` | 상속이 풀린 품목 정책(§4.4) | LOT, INV, WO, PRD, QC |
| `MdQuery.effectiveBom(itemId, asOf)` | 유효 BOM 헤더 + 라인 | WO, UNIT |
| `MdQuery.effectiveRouting(itemId, siteId, asOf)` | 유효 라우팅 + 공정 + 허용 설비 | WO |
| `MdQuery.effectiveInspectionSpec(itemId, inspType, operationId, asOf)` | 유효 검사기준 + 항목 | QC |
| `MdQuery.lineSideLocation(workCenterId)` | 라인 사이드 로케이션 | INV, PRD |
| `MdQuery.workerByBadge(badgeNo)` | 작업자(언어, 기본 라인) | PRD, PLT |
| `MdQuery.locationByCode(siteId, code)` / `equipmentByCode(siteId, code)` | 스캔 해석. 설비는 `{equipmentId, lineId, areaId}`(소속 라인·AREA)를 함께 돌려준다 | INV, PRD |
| `ShiftQuery.resolve(siteId, at)` | 근무조·업무 일자 | LOT, PRD |
| `MdQuery.defectCodes(operationId)` | 공정별 불량 코드 | PRD, QC |

- 조회 서비스는 비활성 데이터도 반환하되 `isActive`를 함께 준다. "새 문서에 사용 가능" 판단은 호출 파트가 한다(오류 코드 `MD-E004`를 재사용 가능).
- 스캔 조회(코드 → id)는 1초 응답 목표(03 §12)를 위해 UNIQUE 인덱스로만 찾는다.

---

## 7. 비즈니스 규칙

| ID | 규칙 | 강제 수준 |
|---|---|---|
| BR-MD-01 | 마스터는 삭제하지 않고 비활성으로 한다. DRAFT 버전만 물리 삭제할 수 있다 | 코어 강제 |
| BR-MD-02 | 코드(`*_code`)는 생성 후 바꿀 수 없다. 사원증 번호는 예외(감사로그) | 코어 강제 |
| BR-MD-03 | 코드는 테넌트(사이트 소속 마스터는 사이트) 안에서 유일하다 | DB 제약 |
| BR-MD-04 | 품목 정책은 `item_site` 컬럼이 원본이며 NULL이면 `md.default_*` 설정을 상속한다. ITEM_SITE 범위 설정에 중복 저장하지 않는다 | 설계 규칙 |
| BR-MD-05 | 품목을 어떤 사이트에서 쓰려면 그 사이트의 활성 `item_site`가 있어야 한다 | 코어 강제 |
| BR-MD-06 | APPROVED·OBSOLETE BOM·라우팅·검사기준은 수정할 수 없다. 새 리비전을 복사해 승인한다 | 코어 강제 |
| BR-MD-07 | 작업지시·검사 의뢰는 확정 시 기준정보를 복사(스냅샷)한다. MD 변경은 진행 중 문서에 영향을 주지 않는다 | 설계 규칙 |
| BR-MD-08 | 같은 대상(BOM: 품목, 라우팅: 품목·사이트, 검사기준: 품목·유형·공정)의 APPROVED 버전 유효기간은 겹치지 않는다. 새 승인 시 이전 버전 종료일을 자동으로 자른다 | 코어 강제 + 설정 |
| BR-MD-09 | BOM은 순환할 수 없고 상위 품목을 자기 하위로 둘 수 없다. 전개 깊이는 `md.bom_max_depth` 이하 | 코어 강제 |
| BR-MD-10 | BOM 단위·공정 단위·기준 단위 검증은 `MasterDataValidator`(UNIT 구현)가 통과해야 저장된다 | 코어 강제 |
| BR-MD-11 | 라우팅의 마지막 공정만 `is_receipt_point = true`다(1차). 서버가 자동 설정한다 | 코어 강제 |
| BR-MD-12 | 라우팅 공정의 수행 범위는 AREA(필수) → 라인(선택) → 허용 설비(선택) 순으로 좁아진다. 라인은 그 AREA 소속, 허용 설비는 그 라인(라인이 없으면 그 AREA 아래 라인) 소속이어야 한다. 허용 설비가 없으면 범위 안의 모든 활성 설비 허용 | 코어 강제 |
| BR-MD-13 | 근무조가 자정을 넘으면 업무 일자는 근무조 시작일이다 | 코어 강제 |
| BR-MD-14 | 사원증 번호는 테넌트 안에서 유일하다 | DB 제약 |
| BR-MD-15 | 라인 하나에 활성 라인 사이드 로케이션은 최대 1개다 | DB 제약 |
| BR-MD-16 | 창고마다 기본 로케이션이 하나 있으며 단독으로 비활성할 수 없다 | 코어 강제 |
| BR-MD-17 | `PER_QTY` LOT 생성 규칙은 `lot_size`가 필수다 | DB 제약 |
| BR-MD-18 | 기준 단위, `lot_controlled`, `item_class`는 재고·미결 문서가 있으면 바꿀 수 없다 | SPI(INV) 강제 |
| BR-MD-19 | 비활성 시 재고·진행 중 작업지시가 있으면 경고한다(`md.deactivate_check = BLOCK`이면 차단) | 설정 |
| BR-MD-20 | 승인자는 작성자와 달라야 한다(`md.approval_self_allowed = false`일 때) | 설정 |
| BR-MD-21 | 엑셀 일괄 등록은 화면 등록과 같은 서비스·검증을 사용한다 | 설계 규칙 |
| BR-MD-22 | IN_PROCESS 검사기준은 공정이 필수다. `qc_required` 공정에 기준이 없으면 라우팅 승인 시 경고한다 | 코어 강제 / 경고 |

---

## 8. 설정 항목

| 키 | 범위 | 기본값 | 설명 |
|---|---|---|---|
| `md.code_pattern` | TENANT | `^[A-Z0-9][A-Z0-9_.\-]{0,29}$` | 코드 형식 정규식. 고객사 기존 코드(D-MD-03)에 맞게 조정 |
| `md.auto_create_item_site` | TENANT | true | 품목 생성 시 활성 사이트별 `item_site` 자동 생성 |
| `md.allow_rm_bom` | TENANT | false | 원자재 분류 품목에 BOM 허용(재포장 등) |
| `md.bom_max_depth` | TENANT | 20 | BOM 전개·순환 검사 최대 깊이 |
| `md.bom_overlap_policy` | TENANT | AUTO_TRUNCATE | 승인 시 유효기간 겹침 처리 AUTO_TRUNCATE / BLOCK (BOM·라우팅·검사기준 공통) |
| `md.approval_self_allowed` | TENANT | true | 작성자 본인 승인 허용 |
| `md.require_routing_for_production` | TENANT | true | SF·FG 생산에 승인 라우팅 필수 |
| `md.deactivate_check` | TENANT | WARN | 사용 중 마스터 비활성 시 WARN / BLOCK |
| `md.auto_create_default_location` | TENANT | true | 창고 생성 시 기본 로케이션 생성 |
| `md.import_commit_unit` | TENANT | ROW | 엑셀 일괄 등록 커밋 단위 ROW / ALL |
| `md.import_max_rows` | TENANT | 5000 | 엑셀 1회 최대 행 수 |
| `md.explode_use_requirement_calc` | TENANT | false | BOM 전개 화면에서 UNIT 소요량 계산 사용 |
| `md.default_lot_gen_rule_rm` | SITE | PER_RECEIPT_LINE | `item_site.lot_gen_rule` 상속값(RM) |
| `md.default_lot_gen_rule_prod` | SITE | PER_WO | 상속값(SF·FG) |
| `md.default_qc_on_receipt` | SITE | false | 상속값 |
| `md.default_qc_on_final` | SITE | false | 상속값 |
| `md.default_qc_on_shipping` | SITE | false | 상속값 (2차) |
| `md.default_expiry_required` | SITE | false | 상속값 |
| `md.default_issue_rule` | SITE | FIFO | 상속값 |
| `md.default_issue_rule_enforce` | SITE | WARN | 상속값 (D-INV-02) |
| `md.default_consumption_method` | SITE | SCAN | 상속값 (D-PRD-01) |
| `md.default_defect_handling` | SITE | RECORD_ONLY | 상속값 (D-PRD-03) |
| `md.default_over_production_rate` | SITE | 0 | 상속값 (D-PRD-04) |

> 03 §4.2의 예 `prd.over_production_rate`처럼 다른 파트가 같은 정책을 자기 설정 키로 두지 않도록 한다. 품목 정책은 `ItemPolicyQuery.resolve`로만 읽는다(OI-MD-07).

---

## 9. 권한

| 권한 코드 | 설명 | 기본 부여 역할 |
|---|---|---|
| `MD_VIEW` | 기준정보 조회 | 전 역할 |
| `MD_ITEM_EDIT` | 품목 등록·수정·비활성 | TENANT_ADMIN, MASTER_MGR |
| `MD_ITEM_SITE_EDIT` | 품목-사이트 정책 수정 | TENANT_ADMIN, MASTER_MGR |
| `MD_BOM_EDIT` | BOM 작성·수정·복사·DRAFT 삭제 | TENANT_ADMIN, MASTER_MGR |
| `MD_BOM_APPROVE` | BOM 승인·폐기 | TENANT_ADMIN, MASTER_MGR |
| `MD_ROUTING_EDIT` | 공정·라우팅 작성·수정 | TENANT_ADMIN, MASTER_MGR |
| `MD_ROUTING_APPROVE` | 라우팅 승인·폐기 | TENANT_ADMIN, MASTER_MGR |
| `MD_FACTORY_EDIT` | 작업장·라인·설비 | TENANT_ADMIN, MASTER_MGR |
| `MD_WAREHOUSE_EDIT` | 창고·로케이션 | TENANT_ADMIN, MASTER_MGR, WAREHOUSE(로케이션만, 테넌트 조정) |
| `MD_WORKER_EDIT` | 작업자·근무조 | TENANT_ADMIN, MASTER_MGR, LEADER |
| `MD_DEFECT_EDIT` | 불량코드 | TENANT_ADMIN, MASTER_MGR, QC_MGR |
| `MD_PARTNER_EDIT` | 거래처 | TENANT_ADMIN, MASTER_MGR |
| `MD_INSP_SPEC_EDIT` | 검사기준 작성·수정 | TENANT_ADMIN, MASTER_MGR, QC, QC_MGR |
| `MD_INSP_SPEC_APPROVE` | 검사기준 승인·폐기 | TENANT_ADMIN, QC_MGR |
| `MD_BULK_IMPORT` | 엑셀 일괄 등록 | TENANT_ADMIN, MASTER_MGR |

---

## 10. 화면

| 화면 ID | 이름 | 사용자 | 주요 항목·동작 |
|---|---|---|---|
| W-MD-01 | 품목 관리 | 기준정보 담당 | 목록(코드·이름·유형·기준 단위·활성), 상세 탭(기본·단위[UNIT 화면 W-UNIT-02 연결]·사이트별 정책·번역), 비활성·활성, 엑셀 다운로드 |
| W-MD-02 | 품목-사이트 설정 | 기준정보 담당 | 사이트 선택 → 정책 편집. 각 값 옆에 "상속값" 표시와 "상속으로 되돌리기" 버튼. 기본 창고·BOM·라우팅 선택 |
| W-MD-03 | BOM 관리 | 기준정보 담당 | 품목 선택 → 리비전 목록(상태·유효기간), 라인 편집(DRAFT만), 새 리비전 복사, 승인·폐기, 정전개 트리, 역전개(사용처), 리비전 비교(추가·삭제·수량 변경 강조) |
| W-MD-04 | 공정 관리 | 기준정보 담당 | 공정 코드·이름·분류·기본 LOT 정책·공정검사 기본값 |
| W-MD-05 | 라우팅 관리 | 기준정보 담당 | 사이트·품목 → 리비전 목록, 공정 순서 표(순번·공정·AREA·라인·설비·단위·LOT 정책·검사), 마지막 공정 생산입고 위치, 승인·폐기·복사 |
| W-MD-06 | 공장 구조·설비 | 기준정보 담당 | 작업장 → 라인 → 설비 트리, 설비 상세, 설비 라벨 출력 |
| W-MD-07 | 창고·로케이션 | 기준정보·창고 | 창고 목록(유형), 로케이션 목록(라인 사이드·라인), 로케이션 라벨 출력 |
| W-MD-08 | 작업자·근무조 | 기준정보·반장 | 작업자(사원증·언어·기본 라인·근무조), 사원증 바코드 출력, 근무조 시간표(자정 넘김 표시) |
| W-MD-09 | 불량코드 | 품질 | 분류·심각도·공정별 적용, 정렬 순서, 번역 |
| W-MD-10 | 거래처 | 기준정보 담당 | 공급사·고객, ERP 코드 |
| W-MD-11 | 검사기준 | 품질 | 품목·검사유형(·공정) → 리비전, 항목 표(방식·목표·하한·상한·단위·중요), 시료 방식, 승인·폐기·복사 |
| W-MD-12 | 기준정보 엑셀 일괄 등록 | 기준정보 담당 | 템플릿 다운로드, 업로드(IF 공통 화면), 검증만 실행, 결과·오류 행 다운로드 |

- 현장 단말(T-) 화면은 MD에 없다. 현장은 조회 서비스로 기준정보를 사용한다.

---

## 11. API

| 메서드 | 경로 | 기능 ID | 요청 주요 필드 | 응답 주요 필드 |
|---|---|---|---|---|
| GET | `/api/v1/md/items` | MD-F01 | `q, itemType, isActive, page, size, sort` | `items[{id, itemCode, itemName, itemType, baseUnit, isActive}]` |
| POST | `/api/v1/md/items` | MD-F01 | `clientRequestId, itemCode, itemName, itemType, baseUnit, catchWeight, lotControlled, shelfLifeDays, translations, siteIds` | `id, version, itemSites[]` |
| PATCH | `/api/v1/md/items/{id}` | MD-F01 | `clientRequestId, version, 변경 필드` | `id, version` |
| POST | `/api/v1/md/items/{id}/deactivate` | MD-F01 | `clientRequestId, version, reason, confirmWarnings` | `id, isActive, warnings[]` |
| GET/PUT | `/api/v1/md/items/{itemId}/sites/{siteId}` | MD-F02 | 정책 컬럼(NULL = 상속), `version` | `itemSite, version` |
| GET | `/api/v1/md/items/{itemId}/sites/{siteId}/policy` | MD-F02 | – | 상속이 풀린 정책 + 값 출처(`ITEM_SITE`/`SITE`/`TENANT`/`SYSTEM`) |
| GET | `/api/v1/md/items/{id}/where-used` | MD-F03 | `asOf` | `boms[{bomId, parentItem, revNo, status}]` |
| POST | `/api/v1/md/boms` | MD-F03 | `clientRequestId, itemId, validFrom, validTo, baseQty{value,unit}, lines[]` | `id, revNo, status, version` |
| PATCH | `/api/v1/md/boms/{id}` | MD-F03 | `version, header, lines[](전체 교체)` | `id, version` |
| DELETE | `/api/v1/md/boms/{id}` | MD-F03 | `version` (DRAFT만) | 204 |
| POST | `/api/v1/md/boms/{id}/copy` | MD-F03 | `clientRequestId, validFrom` | `id, revNo` |
| POST | `/api/v1/md/boms/{id}/approve` | MD-F03 | `clientRequestId, version, confirmWarnings` | `id, status, truncatedRevisions[]` |
| POST | `/api/v1/md/boms/{id}/obsolete` | MD-F03 | `clientRequestId, version, reason` | `id, status, validTo` |
| GET | `/api/v1/md/boms/{id}/explode` | MD-F03 | `asOf, qty{value,unit}, levels` | `tree[{level, item, qtyPer, unit, lossRate, opSeq, childBomId}]` |
| GET | `/api/v1/md/boms/effective` | MD-F03 | `itemId, asOf` | 유효 BOM |
| POST/PATCH | `/api/v1/md/operations` | MD-F04 | `opCode, opName, opCategory, defaultLotPolicy, defaultQcRequired` | `id, version` |
| POST | `/api/v1/md/routings` | MD-F05 | `clientRequestId, itemId, validFrom, operations[{opSeq, operationId, workCenterId, lotPolicy, allowSplit, allowMerge, qcRequired, opUnit, stdCycleSec, receiptWarehouseId, receiptLocationId, equipments[]}]` (사이트는 `X-Site-Id`) | `id, revNo, status` |
| PATCH | `/api/v1/md/routings/{id}` | MD-F05 | `version, header, operations[](전체 교체)` | `id, version` |
| POST | `/api/v1/md/routings/{id}/copy` · `/approve` · `/obsolete` | MD-F05 | BOM과 같음 | BOM과 같음 |
| GET | `/api/v1/md/routings/effective` | MD-F05 | `itemId, asOf` (+`X-Site-Id`) | 유효 라우팅 |
| POST/PATCH | `/api/v1/md/work-centers` | MD-F06 | `workCenterCode, workCenterName, workCenterType, parentId` | `id, version` |
| GET | `/api/v1/md/work-centers/tree` | MD-F06 | – | `nodes[{id, code, type, children[], equipment[]}]` |
| POST/PATCH | `/api/v1/md/equipment` | MD-F07 | `equipmentCode, equipmentName, equipmentType, workCenterId` | `id, version` |
| POST | `/api/v1/md/equipment/{id}/print-label` | MD-F07 | `printerId, copies` | `printJobId` |
| POST/PATCH | `/api/v1/md/warehouses` | MD-F08 | `warehouseCode, warehouseName, warehouseType` | `id, defaultLocationId` |
| POST/PATCH | `/api/v1/md/locations` | MD-F08 | `warehouseId, locationCode, isLineSide, workCenterId` | `id, version` |
| GET | `/api/v1/md/locations/by-code/{code}` | MD-F08 | (+`X-Site-Id`) | 로케이션(스캔) |
| POST/PATCH | `/api/v1/md/workers` | MD-F09 | `workerCode, workerName, badgeNo, userId, defaultLang, defaultWorkCenterId, defaultShiftId` | `id, version` |
| GET | `/api/v1/md/workers/by-badge/{badgeNo}` | MD-F09 | – | 작업자(언어·기본 라인) |
| POST/PATCH | `/api/v1/md/shifts` | MD-F09 | `shiftCode, shiftName, startTime, endTime, breakMinutes` | `id, crossesMidnight` |
| GET | `/api/v1/md/shifts/resolve` | MD-F09 | `at` (+`X-Site-Id`) | `shiftId, shiftCode, businessDate` |
| POST/PATCH | `/api/v1/md/defect-codes` | MD-F10 | `defectCode, defectName, defectCategory, severity, operationId` | `id, version` |
| POST/PATCH | `/api/v1/md/partners` | MD-F11 | `partnerCode, partnerName, partnerType, erpCode` | `id, version` |
| POST | `/api/v1/md/inspection-specs` | MD-F12 | `clientRequestId, itemId, inspType, operationId, validFrom, sampleMethod, sampleSize, samplePct, items[]` | `id, revNo, status` |
| PATCH/DELETE | `/api/v1/md/inspection-specs/{id}` | MD-F12 | `version, header, items[]` | `id, version` |
| POST | `/api/v1/md/inspection-specs/{id}/copy` · `/approve` · `/obsolete` | MD-F12 | BOM과 같음 | BOM과 같음 |
| GET | `/api/v1/md/import-templates` · `/{entity}` | MD-F13 | – | 템플릿 목록 / 엑셀 파일 |
| (POST) | `/api/v1/if/excel-imports` | MD-F13(IF-F01) | `entity: MD_ITEM 등, file, mode, dryRun, approve, confirmWarnings` | `jobId` |
| 공통 | `/{resources}/{id}/deactivate` · `/activate` | 전체 | `clientRequestId, version, reason, confirmWarnings` | `id, isActive, warnings[]` |

- 모든 쓰기 요청은 `clientRequestId` 필수(03 §4.11). 목록 응답은 `{ items, page, size, total }`.
- 이름 필드는 요청 헤더 언어로 번역된 `displayName`을 함께 돌려준다.

---

## 12. 이벤트

### 12.1 발행

| 이벤트 | 시점 | data 필드 |
|---|---|---|
| `MasterDataChanged` (**v1.0 추가**, 03 §8에 등록 요청 — OI-MD-09) | 기준정보 생성·수정·비활성·활성·승인·폐기·일괄 등록 커밋 | `entityType`(ITEM, ITEM_SITE, BOM, OPERATION, ROUTING, WORK_CENTER, EQUIPMENT, WAREHOUSE, LOCATION, WORKER, SHIFT, DEFECT_CODE, PARTNER, INSP_SPEC), `entityId`, `code`, `changeType`(CREATED, UPDATED, DEACTIVATED, ACTIVATED, APPROVED, OBSOLETED, BULK), `revNo`(버전 문서), `siteId`(사이트 소속), `count`(BULK) |

- `aggregate = { type: entityType, id: entityId, no: code }`.
- 주요 구독(예정): UNIT(단위·환산 캐시 무효화), 각 파트 조회 캐시 무효화, IF(2차 ERP 기준정보 역송신·설비 라벨 자동 출력 선택).
- 버전 문서 승인을 따로 구독하고 싶으면 `changeType = APPROVED`로 거른다. 별도 `BomApproved` 같은 이벤트는 두지 않는다.

### 12.2 구독

| 이벤트 | 처리 |
|---|---|
| (없음) | MD는 1차에서 다른 파트 이벤트를 구독하지 않는다. ERP 기준정보 수신은 IF-F03이 MD 서비스를 직접 호출한다(`IF ──▶ MD`) |

---

## 13. 오류 코드

| 코드 | 메시지 키 | 의미 |
|---|---|---|
| MD-E001 | `md.error.code_duplicated` | 코드 중복 |
| MD-E002 | `md.error.code_format` | 코드 형식 오류(`md.code_pattern`) |
| MD-E003 | `md.error.code_immutable` | 코드는 바꿀 수 없음 |
| MD-E004 | `md.error.ref_inactive` | 참조한 기준정보가 없거나 비활성, 또는 다른 사이트 |
| MD-E005 | `md.error.not_editable_status` | 현재 상태에서 수정·전이 불가(APPROVED·OBSOLETE) |
| MD-E009 | `md.error.validity_overlap` | 승인 버전 유효기간 겹침(자동 정리 불가) |
| MD-E010 | `md.error.code_value_invalid` | 공통코드에 없는 유형·분류 값 |
| MD-E011 | `md.error.catch_weight_incomplete` | 이중 단위 설정 누락 |
| MD-E012 | `md.error.lot_size_required` | PER_QTY인데 LOT 크기 없음 |
| MD-E013 | `md.warn.lot_gen_rule_class` | LOT 생성 규칙이 품목 분류에 맞지 않음 (WARN) |
| MD-E014 | `md.warn.fefo_without_expiry` | FEFO인데 유효기간 관리 안 함 (WARN) |
| MD-E015 | `md.error.location_mismatch` | 창고·로케이션 사이트 또는 소속 불일치 |
| MD-E016 | `md.error.default_doc_invalid` | 기본 BOM·라우팅이 같은 품목의 승인본이 아님 |
| MD-E017 | `md.error.item_site_missing` | 이 사이트의 품목-사이트 설정 없음 또는 비활성 |
| MD-E020 | `md.error.in_use_block` | 사용 중이라 비활성 불가(BLOCK 설정) |
| MD-E021 | `md.warn.in_use` | 다른 기준정보·문서가 사용 중 (WARN) |
| MD-E022 | `md.error.item_class_not_allowed` | BOM·라우팅 불가 분류(RM) |
| MD-E023 | `md.error.bom_self_reference` | 상위 품목을 하위로 지정 |
| MD-E024 | `md.warn.bom_duplicate_child` | 같은 하위 품목·공정 중복 라인 (WARN) |
| MD-E025 | `md.error.bom_line_no_duplicated` | BOM 라인 번호 중복 |
| MD-E026 | `md.error.bom_cycle` | BOM 순환 (경로 포함) |
| MD-E027 | `md.error.bom_too_deep` | 전개 깊이 초과 |
| MD-E028 | `md.error.bom_no_lines` | 라인 없는 BOM 승인 |
| MD-E029 | `md.error.self_approval` | 작성자 본인 승인 불가 |
| MD-E030 | `md.error.no_effective_bom` | 기준일에 유효한 승인 BOM 없음 |
| MD-E031 | `md.error.no_effective_routing` | 기준일에 유효한 승인 라우팅 없음 |
| MD-E032 | `md.error.no_effective_insp_spec` | 기준일에 유효한 승인 검사기준 없음 |
| MD-E033 | `md.warn.op_seq_not_in_routing` | BOM 투입 공정이 라우팅에 없음 (WARN) |
| MD-E034 | `md.warn.child_bom_missing` | 하위 반제품에 승인 BOM 없음 (WARN) |
| MD-E035 | `md.error.op_seq_invalid` | 공정 순번 중복·0 이하 |
| MD-E036 | `md.error.work_center_not_line` | 공정 범위 작업장 위반(AREA·LINE 유형이 아니거나 다른 사이트, 라인이 지정 AREA 소속이 아님) |
| MD-E037 | `md.error.equipment_not_in_line` | 설비가 공정 수행 범위(라인·AREA) 소속이 아님 |
| MD-E038 | `md.error.receipt_location_missing` | 마지막 공정 생산입고 위치를 정할 수 없음 |
| MD-E039 | `md.error.routing_no_operations` | 공정 없는 라우팅 승인 |
| MD-E040 | `md.error.validator_unavailable` | 필수 검증 SPI(단위) 미등록 |
| MD-E041 | `md.warn.qc_spec_missing` | 공정검사 대상인데 검사기준 없음 (WARN) |
| MD-E042 | `md.error.work_center_hierarchy` | 작업장·라인 계층 규칙 위반(AREA 최상위, LINE은 AREA 소속 필수) |
| MD-E043 | `md.error.work_center_cycle` | 작업장 계층 순환 |
| MD-E044 | `md.error.work_center_type_locked` | 하위 데이터가 있어 유형 변경 불가 |
| MD-E045 | `md.error.active_children` | 활성 하위 데이터가 있어 비활성 불가 |
| MD-E046 | `md.error.line_side_location` | 라인 사이드 로케이션 규칙 위반(라인 없음·중복) |
| MD-E047 | `md.warn.line_side_wh_type` | 라인 사이드 로케이션 창고 유형이 WIP 아님 (WARN) |
| MD-E048 | `md.error.default_location_locked` | 기본 로케이션 단독 비활성 불가 |
| MD-E049 | `md.error.badge_duplicated` | 사원증 번호 중복 |
| MD-E050 | `md.error.user_link_invalid` | 로그인 계정 연결 오류(없음·중복 연결) |
| MD-E051 | `md.error.lang_not_supported` | 지원하지 않는 언어 |
| MD-E052 | `md.error.shift_time_invalid` | 근무조 시작·종료 시각 같음 |
| MD-E053 | `md.warn.shift_overlap` | 근무조 시간대 겹침 (WARN) |
| MD-E054 | `md.error.erp_code_duplicated` | 거래처 ERP 코드 중복 |
| MD-E055 | `md.error.insp_operation_required` | 공정검사 기준에 공정 없음 |
| MD-E056 | `md.error.sample_rule_invalid` | 시료 방식 필수값 누락 |
| MD-E057 | `md.error.spec_limit_invalid` | 검사 항목 규격 오류(하한 > 상한 등) |
| MD-E058 | `md.error.insp_spec_no_items` | 항목 없는 검사기준 승인 |
| MD-E059 | `md.error.import_too_many_rows` | 엑셀 행 수 초과 |
| MD-E060 | `md.error.import_ref_not_found` | 엑셀 참조 코드를 찾을 수 없음 |

- WARN 코드(`md.warn.*`)는 409 `warnings[]`로 돌려주고 `confirmWarnings: true` 재요청 시 통과한다(03 §4.13).
- `MasterDataValidator` 구현이 돌려준 오류는 구현 파트의 코드(UNIT-E005 등)를 그대로 쓴다.

---

## 14. DDL

> MariaDB 10.11. PLT §14.1의 공통 규칙(DECIMAL 정밀도, 코드 컬럼 정렬 규칙)과 `site`, `app_user`를 사용한다.
> 실행 순서상 UNIT은 MD 뒤이므로 `unit`을 가리키는 컬럼은 FK 없이 `uuid` + 주석 `-- ref: unit(id)`로 둔다. UNIT의 `item_unit.item_id`가 `item(id)`를 FK로 참조한다.
> 다른 파트(LOT, INV, WO, PRD, QC)는 이 테이블들을 ALTER 하지 않는다.

### 14.1 공정·공장 구조

```sql
-- ===== 공정 마스터 (테넌트 공통) =====
CREATE TABLE operation (
    id                  uuid        PRIMARY KEY,
    tenant_id           uuid NOT NULL,
    op_code             varchar(30) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin NOT NULL,
    op_name             varchar(200) NOT NULL,              -- 기본 언어. 번역은 i18n_text(entity_type='OPERATION')
    op_category         varchar(20) CHARACTER SET ascii COLLATE ascii_bin,                        -- 공통코드 OP_CATEGORY (PRESS, WELD, PAINT, ASSY, INJECTION ...)
    default_lot_policy  varchar(10) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'KEEP',
    default_qc_required boolean NOT NULL DEFAULT false,
    description         text,
    is_active           boolean NOT NULL DEFAULT true,
    ext                 json NOT NULL DEFAULT '{}',
    created_at datetime(6) NOT NULL DEFAULT current_timestamp(6), created_by uuid NOT NULL,
    updated_at datetime(6) NOT NULL DEFAULT current_timestamp(6), updated_by uuid NOT NULL,
    version    int NOT NULL DEFAULT 0,
    CONSTRAINT uq_operation_code UNIQUE (tenant_id, op_code),
    CONSTRAINT ck_operation_lot_policy CHECK (default_lot_policy IN ('KEEP','NEW_LOT'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ===== 작업장·라인 (사이트 소속, 계층) =====
CREATE TABLE work_center (
    id                  uuid        PRIMARY KEY,
    tenant_id           uuid NOT NULL,
    site_id             uuid NOT NULL,
    work_center_code    varchar(30) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin NOT NULL,
    work_center_name    varchar(200) NOT NULL,
    work_center_type    varchar(10) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,               -- AREA 작업장 / LINE 라인
    parent_id           uuid,
    sort_order          int NOT NULL DEFAULT 0,
    is_active           boolean NOT NULL DEFAULT true,
    ext                 json NOT NULL DEFAULT '{}',
    created_at datetime(6) NOT NULL DEFAULT current_timestamp(6), created_by uuid NOT NULL,
    updated_at datetime(6) NOT NULL DEFAULT current_timestamp(6), updated_by uuid NOT NULL,
    version    int NOT NULL DEFAULT 0,
    CONSTRAINT uq_work_center_code UNIQUE (tenant_id, site_id, work_center_code),
    CONSTRAINT ck_work_center_type CHECK (work_center_type IN ('AREA','LINE')),
    CONSTRAINT ck_work_center_parent CHECK (parent_id IS NULL OR parent_id <> id),
    CONSTRAINT ck_work_center_level CHECK ((work_center_type = 'AREA' AND parent_id IS NULL) OR (work_center_type = 'LINE' AND parent_id IS NOT NULL)),   -- AREA 최상위, LINE은 AREA 소속 필수 (부모가 AREA 유형인지는 MD-E042)
    CONSTRAINT fk_work_center_site_id FOREIGN KEY (site_id) REFERENCES site(id),
    CONSTRAINT fk_work_center_parent_id FOREIGN KEY (parent_id) REFERENCES work_center(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_work_center_parent ON work_center (tenant_id, site_id, parent_id);

-- ===== 설비 =====
CREATE TABLE equipment (
    id                  uuid        PRIMARY KEY,
    tenant_id           uuid NOT NULL,
    site_id             uuid NOT NULL,
    work_center_id      uuid NOT NULL,   -- 소속 라인 (type = LINE)
    equipment_code      varchar(30) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin NOT NULL,               -- 설비 라벨 바코드 값
    equipment_name      varchar(200) NOT NULL,
    equipment_type      varchar(20) CHARACTER SET ascii COLLATE ascii_bin,                        -- 공통코드 EQUIPMENT_TYPE
    maker               varchar(100),
    model_no            varchar(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin,
    serial_no           varchar(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin,
    install_date        date,
    is_active           boolean NOT NULL DEFAULT true,  -- ACTIVE / INACTIVE 는 is_active 로 표현
    ext                 json NOT NULL DEFAULT '{}',
    created_at datetime(6) NOT NULL DEFAULT current_timestamp(6), created_by uuid NOT NULL,
    updated_at datetime(6) NOT NULL DEFAULT current_timestamp(6), updated_by uuid NOT NULL,
    version    int NOT NULL DEFAULT 0,
    CONSTRAINT uq_equipment_code UNIQUE (tenant_id, site_id, equipment_code),
    CONSTRAINT fk_equipment_site_id FOREIGN KEY (site_id) REFERENCES site(id),
    CONSTRAINT fk_equipment_work_center_id FOREIGN KEY (work_center_id) REFERENCES work_center(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_equipment_wc ON equipment (tenant_id, work_center_id);
```

### 14.2 창고·로케이션

```sql
CREATE TABLE warehouse (
    id                  uuid        PRIMARY KEY,
    tenant_id           uuid NOT NULL,
    site_id             uuid NOT NULL,
    warehouse_code      varchar(30) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin NOT NULL,
    warehouse_name      varchar(200) NOT NULL,
    warehouse_type      varchar(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    is_active           boolean NOT NULL DEFAULT true,
    ext                 json NOT NULL DEFAULT '{}',
    created_at datetime(6) NOT NULL DEFAULT current_timestamp(6), created_by uuid NOT NULL,
    updated_at datetime(6) NOT NULL DEFAULT current_timestamp(6), updated_by uuid NOT NULL,
    version    int NOT NULL DEFAULT 0,
    CONSTRAINT uq_warehouse_code UNIQUE (tenant_id, site_id, warehouse_code),
    CONSTRAINT ck_warehouse_type CHECK (warehouse_type IN
        ('RAW','WIP','FG','DEFECT','QUARANTINE','SUPPLIER_RETURN')),
    CONSTRAINT fk_warehouse_site_id FOREIGN KEY (site_id) REFERENCES site(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE location (
    id                  uuid        PRIMARY KEY,
    tenant_id           uuid NOT NULL,
    site_id             uuid NOT NULL,        -- warehouse.site_id 복사 (스캔 조회용)
    warehouse_id        uuid NOT NULL,
    location_code       varchar(30) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin NOT NULL,               -- 로케이션 라벨 바코드 값 (사이트 내 유일)
    location_name       varchar(200),
    is_line_side        boolean NOT NULL DEFAULT false, -- 라인 사이드(현장) 로케이션
    work_center_id      uuid,          -- 라인 사이드면 해당 라인
    is_default          boolean NOT NULL DEFAULT false, -- 창고 기본 로케이션 (창고 생성 시 자동)
    is_active           boolean NOT NULL DEFAULT true,
    ext                 json NOT NULL DEFAULT '{}',
    created_at datetime(6) NOT NULL DEFAULT current_timestamp(6), created_by uuid NOT NULL,
    updated_at datetime(6) NOT NULL DEFAULT current_timestamp(6), updated_by uuid NOT NULL,
    version    int NOT NULL DEFAULT 0,
    CONSTRAINT uq_location_code UNIQUE (tenant_id, site_id, location_code),
    CONSTRAINT ck_location_line_side CHECK (NOT is_line_side OR work_center_id IS NOT NULL),
    CONSTRAINT fk_location_site_id FOREIGN KEY (site_id) REFERENCES site(id),
    CONSTRAINT fk_location_warehouse_id FOREIGN KEY (warehouse_id) REFERENCES warehouse(id),
    CONSTRAINT fk_location_work_center_id FOREIGN KEY (work_center_id) REFERENCES work_center(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_location_wh ON location (tenant_id, warehouse_id);
ALTER TABLE location
    ADD COLUMN uk_location_wh_default varchar(37) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin AS (IF(is_default, warehouse_id, NULL)) PERSISTENT INVISIBLE,
    ADD UNIQUE INDEX uq_location_wh_default (uk_location_wh_default);
ALTER TABLE location
    ADD COLUMN uk_location_line_side varchar(37) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin AS (IF(is_line_side AND is_active, work_center_id, NULL)) PERSISTENT INVISIBLE,
    ADD UNIQUE INDEX uq_location_line_side (uk_location_line_side);  -- BR-MD-15
```

### 14.3 근무조·작업자·거래처·불량 코드

```sql
CREATE TABLE shift (
    id                  uuid        PRIMARY KEY,
    tenant_id           uuid NOT NULL,
    site_id             uuid NOT NULL,
    shift_code          varchar(30) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin NOT NULL,
    shift_name          varchar(100) NOT NULL,
    start_time          time        NOT NULL,               -- 사이트 현지 시각
    end_time            time        NOT NULL,
    crosses_midnight    boolean NOT NULL,               -- end_time <= start_time 이면 true. 업무 일자 = 시작일
    break_minutes       int NOT NULL DEFAULT 0,     -- 2차 OEE 계획 시간용
    sort_order          int NOT NULL DEFAULT 0,
    is_active           boolean NOT NULL DEFAULT true,
    ext                 json NOT NULL DEFAULT '{}',
    created_at datetime(6) NOT NULL DEFAULT current_timestamp(6), created_by uuid NOT NULL,
    updated_at datetime(6) NOT NULL DEFAULT current_timestamp(6), updated_by uuid NOT NULL,
    version    int NOT NULL DEFAULT 0,
    CONSTRAINT uq_shift_code UNIQUE (tenant_id, site_id, shift_code),
    CONSTRAINT ck_shift_midnight CHECK (crosses_midnight = (end_time <= start_time)),
    CONSTRAINT ck_shift_break CHECK (break_minutes >= 0),
    CONSTRAINT fk_shift_site_id FOREIGN KEY (site_id) REFERENCES site(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE worker (
    id                     uuid        PRIMARY KEY,
    tenant_id              uuid NOT NULL,
    site_id                uuid NOT NULL,     -- 소속 공장
    worker_code            varchar(30) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin NOT NULL,
    worker_name            varchar(100) NOT NULL,
    badge_no               varchar(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin NOT NULL,            -- 사원증 바코드 값
    user_id                uuid,          -- 로그인 계정 (선택)
    default_lang           varchar(10) CHARACTER SET ascii COLLATE ascii_bin,                     -- ko, en, vi ... NULL = 사이트 기본 언어
    default_work_center_id uuid,
    default_shift_id       uuid,
    is_active              boolean NOT NULL DEFAULT true,
    ext                    json NOT NULL DEFAULT '{}',
    created_at datetime(6) NOT NULL DEFAULT current_timestamp(6), created_by uuid NOT NULL,
    updated_at datetime(6) NOT NULL DEFAULT current_timestamp(6), updated_by uuid NOT NULL,
    version    int NOT NULL DEFAULT 0,
    CONSTRAINT uq_worker_code  UNIQUE (tenant_id, worker_code),
    CONSTRAINT uq_worker_badge UNIQUE (tenant_id, badge_no),
    CONSTRAINT fk_worker_site_id FOREIGN KEY (site_id) REFERENCES site(id),
    CONSTRAINT fk_worker_user_id FOREIGN KEY (user_id) REFERENCES app_user(id),
    CONSTRAINT fk_worker_default_work_center_id FOREIGN KEY (default_work_center_id) REFERENCES work_center(id),
    CONSTRAINT fk_worker_default_shift_id FOREIGN KEY (default_shift_id) REFERENCES shift(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
ALTER TABLE worker
    ADD COLUMN uk_worker_user varchar(74) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin AS (IF(user_id IS NOT NULL, CONCAT_WS('|', tenant_id, user_id), NULL)) PERSISTENT INVISIBLE,
    ADD UNIQUE INDEX uq_worker_user (uk_worker_user);

CREATE TABLE partner (
    id                  uuid        PRIMARY KEY,
    tenant_id           uuid NOT NULL,
    partner_code        varchar(30) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin NOT NULL,
    partner_name        varchar(200) NOT NULL,
    partner_type        varchar(10) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,               -- SUPPLIER / CUSTOMER / BOTH
    erp_code            varchar(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin,
    biz_reg_no          varchar(30) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin,
    country_code        varchar(2) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin,
    contact_name        varchar(100),
    phone               varchar(50),
    email               varchar(200),
    source              varchar(10) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'MANUAL',
    is_active           boolean NOT NULL DEFAULT true,
    ext                 json NOT NULL DEFAULT '{}',
    created_at datetime(6) NOT NULL DEFAULT current_timestamp(6), created_by uuid NOT NULL,
    updated_at datetime(6) NOT NULL DEFAULT current_timestamp(6), updated_by uuid NOT NULL,
    version    int NOT NULL DEFAULT 0,
    CONSTRAINT uq_partner_code UNIQUE (tenant_id, partner_code),
    CONSTRAINT ck_partner_type CHECK (partner_type IN ('SUPPLIER','CUSTOMER','BOTH')),
    CONSTRAINT ck_partner_source CHECK (source IN ('MANUAL','EXCEL','ERP'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
ALTER TABLE partner
    ADD COLUMN uk_partner_erp varchar(74) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin AS (IF(erp_code IS NOT NULL, CONCAT_WS('|', tenant_id, erp_code), NULL)) PERSISTENT INVISIBLE,
    ADD UNIQUE INDEX uq_partner_erp (uk_partner_erp);

CREATE TABLE defect_code (
    id                  uuid        PRIMARY KEY,
    tenant_id           uuid NOT NULL,
    defect_code         varchar(30) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin NOT NULL,
    defect_name         varchar(200) NOT NULL,
    defect_category     varchar(20) CHARACTER SET ascii COLLATE ascii_bin,                        -- 공통코드 DEFECT_CATEGORY
    severity            varchar(10) CHARACTER SET ascii COLLATE ascii_bin,                        -- MINOR / MAJOR / CRITICAL
    operation_id        uuid,            -- NULL = 모든 공정
    sort_order          int NOT NULL DEFAULT 0,
    is_active           boolean NOT NULL DEFAULT true,
    ext                 json NOT NULL DEFAULT '{}',
    created_at datetime(6) NOT NULL DEFAULT current_timestamp(6), created_by uuid NOT NULL,
    updated_at datetime(6) NOT NULL DEFAULT current_timestamp(6), updated_by uuid NOT NULL,
    version    int NOT NULL DEFAULT 0,
    CONSTRAINT uq_defect_code UNIQUE (tenant_id, defect_code),
    CONSTRAINT ck_defect_severity CHECK (severity IS NULL OR severity IN ('MINOR','MAJOR','CRITICAL')),
    CONSTRAINT fk_defect_code_operation_id FOREIGN KEY (operation_id) REFERENCES operation(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_defect_code_op ON defect_code (tenant_id, operation_id);
```

### 14.4 품목

```sql
CREATE TABLE item (
    id                  uuid        PRIMARY KEY,
    tenant_id           uuid NOT NULL,
    item_code           varchar(30) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin NOT NULL,
    item_name           varchar(200) NOT NULL,              -- 기본 언어. 번역은 i18n_text(entity_type='ITEM')
    item_type           varchar(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,               -- 공통코드 ITEM_TYPE: RM / SF / FG + 고객사 추가
    item_class          varchar(2) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,               -- LOT·재고 분류 RM / SF / FG (lot.lot_class 의 원천)
    spec                varchar(200),
    base_unit_id         uuid NOT NULL,               -- ref: unit(id)
    secondary_unit_id    uuid,                               -- ref: unit(id)
    catch_weight        boolean NOT NULL DEFAULT false,
    cw_expected_factor  decimal(38,18) CHECK (cw_expected_factor > 0),                           -- 1 기준 단위당 보조 단위 기대값
    cw_tolerance_pct    decimal(7,4),                             -- 3.0000 = ±3%
    lot_controlled      boolean NOT NULL DEFAULT true,  -- false 면 품목·사이트별 기본 LOT 사용
    shelf_life_days     int,
    customer_part_no    varchar(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin,
    drawing_no          varchar(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin,
    source              varchar(10) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'MANUAL',
    is_active           boolean NOT NULL DEFAULT true,
    ext                 json NOT NULL DEFAULT '{}',
    created_at datetime(6) NOT NULL DEFAULT current_timestamp(6), created_by uuid NOT NULL,
    updated_at datetime(6) NOT NULL DEFAULT current_timestamp(6), updated_by uuid NOT NULL,
    version    int NOT NULL DEFAULT 0,
    CONSTRAINT uq_item_code UNIQUE (tenant_id, item_code),
    CONSTRAINT ck_item_class CHECK (item_class IN ('RM','SF','FG')),
    CONSTRAINT ck_item_std_type CHECK (item_type NOT IN ('RM','SF','FG') OR item_type = item_class),
    CONSTRAINT ck_item_cw CHECK (NOT catch_weight OR
        (secondary_unit_id IS NOT NULL AND cw_expected_factor IS NOT NULL AND cw_tolerance_pct IS NOT NULL)),
    CONSTRAINT ck_item_cw_pct CHECK (cw_tolerance_pct IS NULL OR cw_tolerance_pct >= 0),
    CONSTRAINT ck_item_shelf_life CHECK (shelf_life_days IS NULL OR shelf_life_days > 0),
    CONSTRAINT ck_item_source CHECK (source IN ('MANUAL','EXCEL','ERP'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_item_type ON item (tenant_id, item_type);
CREATE INDEX ix_item_customer_part ON item (tenant_id, customer_part_no);
```

### 14.5 BOM

```sql
CREATE TABLE bom_header (
    id                  uuid        PRIMARY KEY,
    tenant_id           uuid NOT NULL,
    item_id             uuid NOT NULL,         -- 상위 품목
    rev_no              int NOT NULL,                             -- 품목별 1, 2, 3 ...
    status              varchar(10) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'DRAFT',
    valid_from          date        NOT NULL,
    valid_to            date,                                             -- NULL = 무기한
    base_qty            decimal(18,6) NOT NULL DEFAULT 1,
    base_unit_id         uuid NOT NULL,                             -- ref: unit(id). 상위 품목 기준 단위
    description         text,
    change_reason       text,
    source              varchar(10) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'MANUAL',
    copied_from_id      uuid,
    approved_by         uuid,
    approved_at         datetime(6),
    obsoleted_by        uuid,
    obsoleted_at        datetime(6),
    ext                 json NOT NULL DEFAULT '{}',
    created_at datetime(6) NOT NULL DEFAULT current_timestamp(6), created_by uuid NOT NULL,
    updated_at datetime(6) NOT NULL DEFAULT current_timestamp(6), updated_by uuid NOT NULL,
    version    int NOT NULL DEFAULT 0,
    CONSTRAINT uq_bom_rev UNIQUE (tenant_id, item_id, rev_no),
    CONSTRAINT ck_bom_status CHECK (status IN ('DRAFT','APPROVED','OBSOLETE')),
    CONSTRAINT ck_bom_valid CHECK (valid_to IS NULL OR valid_to >= valid_from),
    CONSTRAINT ck_bom_base_qty CHECK (base_qty > 0),
    CONSTRAINT ck_bom_approved CHECK (status = 'DRAFT' OR (approved_by IS NOT NULL AND approved_at IS NOT NULL)),
    CONSTRAINT ck_bom_source CHECK (source IN ('MANUAL','EXCEL','ERP')),
    CONSTRAINT fk_bom_header_item_id FOREIGN KEY (item_id) REFERENCES item(id),
    CONSTRAINT fk_bom_header_copied_from_id FOREIGN KEY (copied_from_id) REFERENCES bom_header(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_bom_item_status ON bom_header (tenant_id, item_id, status, valid_from);

CREATE TABLE bom_line (
    id                  uuid        PRIMARY KEY,
    tenant_id           uuid NOT NULL,
    bom_id              uuid NOT NULL,
    line_no             int NOT NULL,               -- 10, 20, 30 ...
    child_item_id       uuid NOT NULL,               -- 하위 품목: 이 BOM의 상위 품목을 만들 때 투입하는 구성품 (설비·생산 라인과 무관)
    qty_per             decimal(18,6) NOT NULL,               -- base_qty 당 소요량 (unit_id 단위)
    unit_id              uuid NOT NULL,               -- ref: unit(id). 라인 소요량 단위
    loss_rate           decimal(7,4) NOT NULL DEFAULT 0,     -- 0.0300 = 3%
    op_seq              int,                            -- 투입 공정 (라우팅 op_seq). NULL = 첫 공정
    consumption_method  varchar(10) CHARACTER SET ascii COLLATE ascii_bin,                        -- NULL = item_site 설정 따름. SCAN / BACKFLUSH
    memo                varchar(200),
    ext                 json NOT NULL DEFAULT '{}',
    created_at datetime(6) NOT NULL DEFAULT current_timestamp(6), created_by uuid NOT NULL,
    updated_at datetime(6) NOT NULL DEFAULT current_timestamp(6), updated_by uuid NOT NULL,
    version    int NOT NULL DEFAULT 0,
    CONSTRAINT uq_bom_line_no UNIQUE (bom_id, line_no),
    CONSTRAINT ck_bom_line_qty CHECK (qty_per > 0),
    CONSTRAINT ck_bom_line_loss CHECK (loss_rate >= 0 AND loss_rate < 1),
    CONSTRAINT ck_bom_line_op_seq CHECK (op_seq IS NULL OR op_seq > 0),
    CONSTRAINT ck_bom_line_method CHECK (consumption_method IS NULL OR consumption_method IN ('SCAN','BACKFLUSH')),
    CONSTRAINT fk_bom_line_bom_id FOREIGN KEY (bom_id) REFERENCES bom_header(id),
    CONSTRAINT fk_bom_line_child_item_id FOREIGN KEY (child_item_id) REFERENCES item(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_bom_line_child ON bom_line (tenant_id, child_item_id);   -- 역전개(where-used)·순환 검사
```

### 14.6 라우팅

```sql
CREATE TABLE routing (
    id                  uuid        PRIMARY KEY,
    tenant_id           uuid NOT NULL,
    site_id             uuid NOT NULL,
    item_id             uuid NOT NULL,
    rev_no              int NOT NULL,
    status              varchar(10) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'DRAFT',
    valid_from          date        NOT NULL,
    valid_to            date,
    description         text,
    change_reason       text,
    copied_from_id      uuid,
    approved_by         uuid,
    approved_at         datetime(6),
    obsoleted_by        uuid,
    obsoleted_at        datetime(6),
    ext                 json NOT NULL DEFAULT '{}',
    created_at datetime(6) NOT NULL DEFAULT current_timestamp(6), created_by uuid NOT NULL,
    updated_at datetime(6) NOT NULL DEFAULT current_timestamp(6), updated_by uuid NOT NULL,
    version    int NOT NULL DEFAULT 0,
    CONSTRAINT uq_routing_rev UNIQUE (tenant_id, site_id, item_id, rev_no),
    CONSTRAINT ck_routing_status CHECK (status IN ('DRAFT','APPROVED','OBSOLETE')),
    CONSTRAINT ck_routing_valid CHECK (valid_to IS NULL OR valid_to >= valid_from),
    CONSTRAINT ck_routing_approved CHECK (status = 'DRAFT' OR (approved_by IS NOT NULL AND approved_at IS NOT NULL)),
    CONSTRAINT fk_routing_site_id FOREIGN KEY (site_id) REFERENCES site(id),
    CONSTRAINT fk_routing_item_id FOREIGN KEY (item_id) REFERENCES item(id),
    CONSTRAINT fk_routing_copied_from_id FOREIGN KEY (copied_from_id) REFERENCES routing(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_routing_item_status ON routing (tenant_id, site_id, item_id, status, valid_from);

CREATE TABLE routing_operation (
    id                    uuid        PRIMARY KEY,
    tenant_id             uuid NOT NULL,
    routing_id            uuid NOT NULL,
    op_seq                int NOT NULL,             -- 10, 20, 30 ...
    operation_id          uuid NOT NULL,
    area_id               uuid NOT NULL,   -- type = AREA. 수행 범위 (필수)
    work_center_id        uuid,            -- type = LINE, 그 AREA 소속. 선택 (NULL = AREA 안 어느 라인이든)
    lot_policy            varchar(10) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'KEEP',
    allow_split           boolean NOT NULL DEFAULT true,
    allow_merge           boolean NOT NULL DEFAULT false,
    is_receipt_point      boolean NOT NULL DEFAULT false, -- 1차: 마지막 공정만 true (BR-MD-11, 서버 자동)
    qc_required           boolean NOT NULL DEFAULT false, -- 공정검사 의뢰 자동 생성
    op_unit_id             uuid,                             -- ref: unit(id). NULL = 품목 기준 단위
    std_cycle_sec         decimal(12,3),                    -- 2차 OEE: op_unit 1단위당 표준 시간(초)
    receipt_warehouse_id  uuid,
    receipt_location_id   uuid,
    description           text,
    ext                   json NOT NULL DEFAULT '{}',
    created_at datetime(6) NOT NULL DEFAULT current_timestamp(6), created_by uuid NOT NULL,
    updated_at datetime(6) NOT NULL DEFAULT current_timestamp(6), updated_by uuid NOT NULL,
    version    int NOT NULL DEFAULT 0,
    CONSTRAINT uq_routing_op_seq UNIQUE (routing_id, op_seq),
    CONSTRAINT ck_routing_op_seq CHECK (op_seq > 0),
    CONSTRAINT ck_routing_op_lot_policy CHECK (lot_policy IN ('KEEP','NEW_LOT')),
    CONSTRAINT ck_routing_op_cycle CHECK (std_cycle_sec IS NULL OR std_cycle_sec > 0),
    CONSTRAINT ck_routing_op_receipt CHECK (receipt_location_id IS NULL OR receipt_warehouse_id IS NOT NULL),
    CONSTRAINT fk_routing_operation_routing_id FOREIGN KEY (routing_id) REFERENCES routing(id),
    CONSTRAINT fk_routing_operation_operation_id FOREIGN KEY (operation_id) REFERENCES operation(id),
    CONSTRAINT fk_routing_operation_area_id FOREIGN KEY (area_id) REFERENCES work_center(id),
    CONSTRAINT fk_routing_operation_work_center_id FOREIGN KEY (work_center_id) REFERENCES work_center(id),
    CONSTRAINT fk_routing_operation_receipt_warehouse_id FOREIGN KEY (receipt_warehouse_id) REFERENCES warehouse(id),
    CONSTRAINT fk_routing_operation_receipt_location_id FOREIGN KEY (receipt_location_id) REFERENCES location(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_routing_op_operation ON routing_operation (tenant_id, operation_id);
CREATE INDEX ix_routing_op_area ON routing_operation (tenant_id, area_id);
CREATE INDEX ix_routing_op_wc ON routing_operation (tenant_id, work_center_id);

-- 라우팅 공정별 허용 설비 (v1.0 추가 테이블, MD 소유). 행이 없으면 범위(라인, 없으면 AREA) 안의 모든 활성 설비 허용
CREATE TABLE routing_op_equipment (
    id                  uuid        PRIMARY KEY,
    tenant_id           uuid NOT NULL,
    routing_op_id       uuid NOT NULL,
    equipment_id        uuid NOT NULL,
    is_default          boolean NOT NULL DEFAULT false,
    created_at datetime(6) NOT NULL DEFAULT current_timestamp(6), created_by uuid NOT NULL,
    updated_at datetime(6) NOT NULL DEFAULT current_timestamp(6), updated_by uuid NOT NULL,
    version    int NOT NULL DEFAULT 0,
    CONSTRAINT uq_routing_op_equipment UNIQUE (routing_op_id, equipment_id),
    CONSTRAINT fk_routing_op_equipment_routing_op_id FOREIGN KEY (routing_op_id) REFERENCES routing_operation(id) ON DELETE CASCADE,
    CONSTRAINT fk_routing_op_equipment_equipment_id FOREIGN KEY (equipment_id) REFERENCES equipment(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
ALTER TABLE routing_op_equipment
    ADD COLUMN uk_routing_op_equipment_default varchar(37) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin AS (IF(is_default, routing_op_id, NULL)) PERSISTENT INVISIBLE,
    ADD UNIQUE INDEX uq_routing_op_equipment_default (uk_routing_op_equipment_default);
CREATE INDEX ix_routing_op_equipment_eq ON routing_op_equipment (tenant_id, equipment_id);
```

### 14.7 품목-사이트 설정

```sql
-- 정책 컬럼이 NULL 이면 "상속": 설정 md.default_* (SITE > TENANT > SYSTEM) 값을 쓴다 (§4.4, BR-MD-04)
CREATE TABLE item_site (
    id                    uuid        PRIMARY KEY,
    tenant_id             uuid NOT NULL,
    site_id               uuid NOT NULL,
    item_id               uuid NOT NULL,
    default_warehouse_id  uuid,   -- 입고·생산입고 기본 창고
    default_location_id   uuid,
    lot_gen_rule          varchar(20) CHARACTER SET ascii COLLATE ascii_bin,                -- PER_RECEIPT_LINE / PER_SUPPLIER_LOT / PER_PACKAGE / PER_WO / PER_QTY / PER_SHIFT / PER_DAY / MANUAL
    lot_size              decimal(18,6),                      -- PER_QTY 일 때 필수 (기준 단위)
    qc_on_receipt         boolean,                    -- 수입검사 대상
    qc_on_final           boolean,                    -- 최종(생산입고) 검사 대상
    qc_on_shipping        boolean,                    -- 출하검사 대상 (2차 확장 지점)
    expiry_required       boolean,                    -- 입고 시 유효기간 필수
    issue_rule            varchar(10) CHARACTER SET ascii COLLATE ascii_bin,                -- FIFO / FEFO / NONE
    issue_rule_enforce    varchar(10) CHARACTER SET ascii COLLATE ascii_bin,                -- OFF / WARN / BLOCK
    consumption_method    varchar(10) CHARACTER SET ascii COLLATE ascii_bin,                -- SCAN / BACKFLUSH
    defect_handling       varchar(15) CHARACTER SET ascii COLLATE ascii_bin,                -- SPLIT_HOLD / RECORD_ONLY
    over_production_rate  decimal(7,4),                     -- 0.0500 = 5%
    safety_stock          decimal(18,6),                      -- 2차 (재고 알림)
    default_routing_id    uuid,
    default_bom_id        uuid,
    is_active             boolean NOT NULL DEFAULT true,
    ext                   json NOT NULL DEFAULT '{}',
    created_at datetime(6) NOT NULL DEFAULT current_timestamp(6), created_by uuid NOT NULL,
    updated_at datetime(6) NOT NULL DEFAULT current_timestamp(6), updated_by uuid NOT NULL,
    version    int NOT NULL DEFAULT 0,
    CONSTRAINT uq_item_site UNIQUE (tenant_id, site_id, item_id),
    CONSTRAINT ck_item_site_lot_gen CHECK (lot_gen_rule IS NULL OR lot_gen_rule IN
        ('PER_RECEIPT_LINE','PER_SUPPLIER_LOT','PER_PACKAGE','PER_WO','PER_QTY','PER_SHIFT','PER_DAY','MANUAL')),
    CONSTRAINT ck_item_site_lot_size CHECK (lot_size IS NULL OR lot_size > 0),
    CONSTRAINT ck_item_site_per_qty CHECK (NOT (lot_gen_rule <=> 'PER_QTY') OR lot_size IS NOT NULL),
    CONSTRAINT ck_item_site_issue CHECK (issue_rule IS NULL OR issue_rule IN ('FIFO','FEFO','NONE')),
    CONSTRAINT ck_item_site_enforce CHECK (issue_rule_enforce IS NULL OR issue_rule_enforce IN ('OFF','WARN','BLOCK')),
    CONSTRAINT ck_item_site_consume CHECK (consumption_method IS NULL OR consumption_method IN ('SCAN','BACKFLUSH')),
    CONSTRAINT ck_item_site_defect CHECK (defect_handling IS NULL OR defect_handling IN ('SPLIT_HOLD','RECORD_ONLY')),
    CONSTRAINT ck_item_site_over CHECK (over_production_rate IS NULL OR over_production_rate >= 0),
    CONSTRAINT ck_item_site_safety CHECK (safety_stock IS NULL OR safety_stock >= 0),
    CONSTRAINT ck_item_site_loc CHECK (default_location_id IS NULL OR default_warehouse_id IS NOT NULL),
    CONSTRAINT fk_item_site_site_id FOREIGN KEY (site_id) REFERENCES site(id),
    CONSTRAINT fk_item_site_item_id FOREIGN KEY (item_id) REFERENCES item(id),
    CONSTRAINT fk_item_site_default_warehouse_id FOREIGN KEY (default_warehouse_id) REFERENCES warehouse(id),
    CONSTRAINT fk_item_site_default_location_id FOREIGN KEY (default_location_id) REFERENCES location(id),
    CONSTRAINT fk_item_site_default_routing_id FOREIGN KEY (default_routing_id) REFERENCES routing(id),
    CONSTRAINT fk_item_site_default_bom_id FOREIGN KEY (default_bom_id) REFERENCES bom_header(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_item_site_item ON item_site (tenant_id, item_id);
```

### 14.8 검사기준

```sql
CREATE TABLE inspection_spec (
    id                  uuid        PRIMARY KEY,
    tenant_id           uuid NOT NULL,
    item_id             uuid NOT NULL,
    insp_type           varchar(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,               -- 공통코드 INSP_TYPE: RECEIVING / IN_PROCESS / FINAL / SHIPPING + 고객사 추가
    operation_id        uuid,            -- IN_PROCESS 일 때 필수
    rev_no              int NOT NULL,
    status              varchar(10) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'DRAFT',
    valid_from          date        NOT NULL,
    valid_to            date,
    sample_method       varchar(10) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'FIXED', -- FULL 전수 / FIXED 고정 n개 / PERCENT 비율 (AQL 은 2차)
    sample_size         int,                            -- FIXED 일 때 시료 수
    sample_pct          decimal(7,4),                             -- PERCENT 일 때 0.1000 = 10%
    description         text,
    change_reason       text,
    copied_from_id      uuid,
    approved_by         uuid,
    approved_at         datetime(6),
    obsoleted_by        uuid,
    obsoleted_at        datetime(6),
    ext                 json NOT NULL DEFAULT '{}',
    created_at datetime(6) NOT NULL DEFAULT current_timestamp(6), created_by uuid NOT NULL,
    updated_at datetime(6) NOT NULL DEFAULT current_timestamp(6), updated_by uuid NOT NULL,
    version    int NOT NULL DEFAULT 0,
    uk_insp_spec_rev varchar(157) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin AS (CONCAT_WS('|', tenant_id, item_id, insp_type, IFNULL(CAST(operation_id AS CHAR),'~'), rev_no)) PERSISTENT INVISIBLE,
    CONSTRAINT uq_insp_spec_rev UNIQUE (uk_insp_spec_rev),
    CONSTRAINT ck_insp_spec_status CHECK (status IN ('DRAFT','APPROVED','OBSOLETE')),
    CONSTRAINT ck_insp_spec_valid CHECK (valid_to IS NULL OR valid_to >= valid_from),
    CONSTRAINT ck_insp_spec_op CHECK (insp_type <> 'IN_PROCESS' OR operation_id IS NOT NULL),
    CONSTRAINT ck_insp_spec_sample CHECK (
        (sample_method = 'FULL') OR
        (sample_method = 'FIXED'   AND sample_size IS NOT NULL AND sample_size > 0) OR
        (sample_method = 'PERCENT' AND sample_pct IS NOT NULL AND sample_pct > 0 AND sample_pct <= 1)),
    CONSTRAINT ck_insp_spec_approved CHECK (status = 'DRAFT' OR (approved_by IS NOT NULL AND approved_at IS NOT NULL)),
    CONSTRAINT fk_inspection_spec_item_id FOREIGN KEY (item_id) REFERENCES item(id),
    CONSTRAINT fk_inspection_spec_operation_id FOREIGN KEY (operation_id) REFERENCES operation(id),
    CONSTRAINT fk_inspection_spec_copied_from_id FOREIGN KEY (copied_from_id) REFERENCES inspection_spec(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_insp_spec_lookup ON inspection_spec (tenant_id, item_id, insp_type, status);

CREATE TABLE inspection_spec_item (
    id                  uuid        PRIMARY KEY,
    tenant_id           uuid NOT NULL,
    spec_id             uuid NOT NULL,
    seq                 int NOT NULL,
    check_name          varchar(200) NOT NULL,              -- 검사 항목 이름. 번역은 i18n_text(entity_type='INSP_SPEC_ITEM')
    method              varchar(10) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,               -- MEASURE 측정 / PASS_FAIL 합부 / COUNT 개수
    target_value        decimal(18,6),
    lsl                 decimal(18,6),                      -- 하한 규격
    usl                 decimal(18,6),                      -- 상한 규격
    unit_id              uuid,                               -- ref: unit(id). 측정 단위 (BR-UNIT-12)
    decimals            smallint,
    is_critical         boolean NOT NULL DEFAULT false, -- 불합격 시 전체 불합격 제안
    instrument          varchar(100),                       -- 측정기
    sample_size         int,                            -- 항목별 시료 수 (NULL = 헤더 따름)
    memo                varchar(200),
    ext                 json NOT NULL DEFAULT '{}',
    created_at datetime(6) NOT NULL DEFAULT current_timestamp(6), created_by uuid NOT NULL,
    updated_at datetime(6) NOT NULL DEFAULT current_timestamp(6), updated_by uuid NOT NULL,
    version    int NOT NULL DEFAULT 0,
    CONSTRAINT uq_insp_spec_item_seq UNIQUE (spec_id, seq),
    CONSTRAINT ck_insp_spec_item_method CHECK (method IN ('MEASURE','PASS_FAIL','COUNT')),
    CONSTRAINT ck_insp_spec_item_limits CHECK (lsl IS NULL OR usl IS NULL OR lsl <= usl),
    CONSTRAINT ck_insp_spec_item_measure CHECK (method <> 'MEASURE' OR lsl IS NOT NULL OR usl IS NOT NULL),
    CONSTRAINT ck_insp_spec_item_decimals CHECK (decimals IS NULL OR decimals BETWEEN 0 AND 6),
    CONSTRAINT ck_insp_spec_item_sample CHECK (sample_size IS NULL OR sample_size > 0),
    CONSTRAINT fk_inspection_spec_item_spec_id FOREIGN KEY (spec_id) REFERENCES inspection_spec(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
```

### 14.9 DDL 메모
- 시드 데이터 없음. 공통코드(`ITEM_TYPE`, `INSP_TYPE`, `OP_CATEGORY`, `EQUIPMENT_TYPE`, `DEFECT_CATEGORY`)의 표준 값은 PLT 공통코드 시드에 포함하도록 요청한다(OI-MD-02).
- 승인 버전 유효기간 겹침 금지(BR-MD-08)는 DB 제약이 없으므로(MariaDB에는 기간 배타 제약이 없다) 애플리케이션(대상 행 `FOR UPDATE` 후 검사)으로 강제한다.
- 다른 파트가 참조할 FK 대상: `item(id)`, `item_site(id)`, `bom_header(id)`, `bom_line(id)`, `routing(id)`, `routing_operation(id)`, `operation(id)`, `work_center(id)`, `equipment(id)`, `warehouse(id)`, `location(id)`, `worker(id)`, `shift(id)`, `defect_code(id)`, `partner(id)`, `inspection_spec(id)`, `inspection_spec_item(id)`.

---

## 15. 테스트 시나리오

| ID | 시나리오 | 기대 결과 |
|---|---|---|
| TS-MD-01 | 품목 `BRK-100`(FG, 기준 EA) 등록, 사이트 2개 | `item` 1건, `item_site` 2건(정책 NULL), `MasterDataChanged(CREATED)` |
| TS-MD-02 | 같은 코드로 다시 등록 | MD-E001 |
| TS-MD-03 | 기준 단위를 BOX(PACKAGE 차원)로 품목 등록 | UNIT 검증기 오류 UNIT-E002 계열(BR-UNIT-03), 저장 안 됨 |
| TS-MD-04 | UNIT 검증기가 등록되지 않은 상태로 품목 저장 | MD-E040 |
| TS-MD-05 | 재고가 있는 품목의 기준 단위 변경 | INV 검증기 오류(UNIT-E007), 저장 안 됨 |
| TS-MD-06 | 추가 유형 CONSUMABLE(분류 RM) 품목 등록 | `item_type = CONSUMABLE`, `item_class = RM`. LOT 생성 시 `lot_class = RM` |
| TS-MD-07 | `item_site.lot_gen_rule = PER_QTY`, `lot_size` 없음 | MD-E012 (DB CHECK도 거부) |
| TS-MD-08 | `item_site.issue_rule` NULL, 사이트 설정 `md.default_issue_rule = FEFO` | `ItemPolicyQuery.resolve` 결과 FEFO, 출처 SITE |
| TS-MD-09 | BOM A(FG) → B(SF) → C(RM) 승인 후 C의 BOM(분류 RM, `md.allow_rm_bom = true`)에 A 추가 | MD-E026, 경로 `C → A → B → C` 표시 |
| TS-MD-10 | BOM 라인 하위 품목 = 상위 품목 | MD-E023 |
| TS-MD-11 | BOM 라인 단위 KG, 하위 품목 기준 EA, 품목 환산 없음 | UNIT-E001(검증기), 저장 안 됨 |
| TS-MD-12 | BOM Rev1(2026-01-01~무기한) 승인 상태에서 Rev2(2026-07-01~) 승인 | Rev1 `valid_to = 2026-06-30`, Rev2 APPROVED, 감사로그 2건 |
| TS-MD-13 | Rev2(2026-07-01~) 승인 상태에서 Rev3(2026-06-01~) 승인 | MD-E009 (자동 정리 불가) |
| TS-MD-14 | APPROVED BOM 라인 수정 요청 | MD-E005 |
| TS-MD-15 | BOM Rev1으로 확정된 작업지시가 진행 중일 때 Rev1 폐기 | WARN(WO 검증기) → 확인 후 OBSOLETE. 작업지시 스냅샷(`wo_material`) 변화 없음 |
| TS-MD-16 | `md.approval_self_allowed = false`에서 작성자가 승인 | MD-E029 |
| TS-MD-17 | 라우팅 10 프레스(L1) → 20 용접(L1) → 30 도장(L2) 저장 | 30번 공정만 `is_receipt_point = true` 자동 설정 |
| TS-MD-18 | 라우팅 공정 라인 L1에 L2 소속 설비 지정 | MD-E037 |
| TS-MD-19 | 공정 단위 SHOT, 품목 기준 EA, 품목 환산 1 SHOT = 4 EA 있음 / 없음 | 있음: 저장 성공. 없음: UNIT-E005 |
| TS-MD-20 | `qc_required` 공정에 IN_PROCESS 검사기준 없이 라우팅 승인 | 409 경고 MD-E041 → `confirmWarnings: true` 재요청 시 승인 |
| TS-MD-21 | 유효 라우팅 조회: Rev1(1/1~6/30), Rev2(7/1~), `asOf = 2026-07-15` | Rev2 반환. `item_site.default_routing_id = Rev1`이면 Rev1이 7/15에 유효하지 않으므로 Rev2 |
| TS-MD-22 | 근무조 야간 22:00~06:00, `at` = 사이트 현지 2026-12-04 02:00 | `crosses_midnight = true`, 업무 일자 2026-12-03 |
| TS-MD-23 | 같은 사원증 번호로 작업자 2명 등록 | MD-E049 |
| TS-MD-24 | 라인 L1에 활성 라인 사이드 로케이션 2개 | MD-E046 (DB 부분 UNIQUE도 거부) |
| TS-MD-25 | 창고 RM01 생성 | 기본 로케이션 `RM01-DEFAULT` 자동 생성. 기본 로케이션 단독 비활성 시 MD-E048 |
| TS-MD-26 | 재고 잔량이 있는 품목 비활성 (`md.deactivate_check = WARN`) | 409 경고 → 확인 후 비활성. 기존 LOT 투입·출하는 계속 가능, 새 작업지시 생성은 MD-E004 |
| TS-MD-27 | 같은 조건, `md.deactivate_check = BLOCK` | MD-E020 |
| TS-MD-28 | IN_PROCESS 검사기준을 공정 없이 저장 | MD-E055 |
| TS-MD-29 | 검사 항목 MEASURE, lsl 10.2 > usl 10.0 | MD-E057 |
| TS-MD-30 | 엑셀 품목 100행 중 3행 코드 중복(`ROW` 커밋) | 97행 저장, 3행 `interface_job_error`(MD-E001), job PARTIAL, `MasterDataChanged(BULK, count=97)` 1건 |
| TS-MD-31 | 엑셀 BOM 시트에 없는 하위 품목 코드 | 해당 BOM 문서 전체 실패 MD-E060, 다른 BOM 문서는 저장 |
| TS-MD-32 | 같은 `clientRequestId`로 품목 생성 재요청 | 첫 응답 그대로 반환, 중복 생성 없음 |
| TS-MD-33 | 다른 사용자가 먼저 수정한 품목을 이전 `version`으로 수정 | PLT-E015 |
| TS-MD-34 | 라우팅 공정을 AREA만 지정(라인·설비 없음)해 저장 | 저장 성공(`work_center_id` NULL, 허용 설비 0건) |
| TS-MD-35 | 라우팅 공정에 `areaId` 없이 저장 | 필수값 오류(PLT-E011) |
| TS-MD-36 | 공정 AREA A1에 AREA A2 소속 라인 L2를 지정 | MD-E036 |
| TS-MD-37 | 부모 없는 LINE 등록 | MD-E042 |

---

## 16. 미결 사항

| ID | 내용 | 기본안 |
|---|---|---|
| OI-MD-01 | 03 §7에 `inspection_spec.status`(DRAFT/APPROVED/OBSOLETE) 추가 필요 | BOM·라우팅과 같은 값 사용 |
| OI-MD-02 | 공통코드 `ITEM_TYPE`·`INSP_TYPE`·`OP_CATEGORY`·`EQUIPMENT_TYPE`·`DEFECT_CATEGORY` 시드 소유 | PLT 시드에 포함, `ITEM_TYPE` 값에 `attrs.item_class` |
| OI-MD-03 | ERP가 기준정보 원본일 때(D-MD-04) MES 화면 수정 허용 범위 | `source = ERP` 행은 ERP 필드 잠금, MES 보완 필드(정책·번역·ext)만 수정 |
| OI-MD-04 | 사이트별 BOM 필요 여부 (03 §4.1은 BOM을 테넌트 공통으로 정함) | 1차 테넌트 공통. 필요 시 2차 `bom_header.site_id` NULL 허용 추가 |
| OI-MD-05 | 설비 실시간 상태(가동·정지·고장) | 2차 별도 테이블(`equipment_state_log`). 1차는 `is_active`만 |
| OI-MD-06 | 라우팅 중간 생산입고 지점 | 1차 마지막 공정만. 중간 보관은 반제품 품목으로 분리(BR-LOT-14 기존 규칙) |
| OI-MD-07 | 품목 정책 설정 키 이름 공간 | 상속 키는 `md.default_*`. 다른 파트는 같은 의미의 키를 만들지 않고 `ItemPolicyQuery`를 사용 |
| OI-MD-08 | 대체 자재·고정 소요량(셋업 로스) | 2차 `bom_line_substitute` 테이블, `bom_line.is_fixed_qty`(UNIT 소요량 계산 변경 동반) |
| OI-MD-09 | 03 §8에 `MasterDataChanged` 이벤트 등록 필요 | 본 문서 §12 정의 |
| OI-MD-10 | 불량 코드를 여러 공정에 적용 | 1차 단일 `operation_id`(NULL = 전체). 필요 시 2차 매핑 테이블 |
| OI-MD-11 | 작업자 소속이 여러 공장인 경우 | 1차 공장별 작업자 행(같은 사원증 불가 → 사원증 번호에 공장 접두 권장). 2차 `worker_site` 매핑 |

---

## 17. 변경 이력

| 버전 | 날짜 | 내용 |
|---|---|---|
| v1.0 | 2026-12-03 | 통합본 작성. SPEC-LOT-001·SPEC-UOM-001의 `item_site`·`routing_operation`·`item`·`bom` 확장 컬럼(ALTER)을 MD 소유 CREATE TABLE로 통합. `routing_op_equipment` 추가, `MasterDataValidator` SPI·`MasterDataChanged` 이벤트 정의 |
| v1.1 | 2026-12-03 | DDL(§14)를 MariaDB 10.11 기준으로 변환해 실제 실행 검증 (FK 별도 선언, 조건부·NULL 유일 키는 생성 열, 불변 트리거 분리). PostgreSQL 전용 구문 제거 |
| v1.2 | 2026-12-07 | 라우팅 공정 수행 범위를 AREA 필수·라인·설비 선택으로 변경(D-MD-07). routing_operation.area_id 추가·work_center_id NULL 허용, LINE은 AREA 소속 필수(ck_work_center_level), 검증·BR-MD-12·오류 문구 갱신 |
| v1.3 | 2026-12-07 | 용어 변경: 단위 약어 uom을 unit으로 통일(테이블 unit·item_unit·unit_dimension·lot_unit_measure, 컬럼 *_unit_id·unit_code, UnitService, 파트 코드 UNIT, URL /api/v1/unit) |
| v1.3.1 | 2026-12-07 | §6.1 BOM 순환 검사 쿼리에 남아 있던 PostgreSQL 문법(::uuid, ARRAY, ||, <> ALL)을 MariaDB 문법(CAST, CONCAT, FIND_IN_SET)으로 정정. MariaDB 10.11에서 순환·비순환 사례로 실행 검증 |
| v1.3.2 | 2026-12-07 | 용어 설명 보강: 상위 품목·하위 품목·BOM 라인(행)의 뜻을 용어표에 추가하고, bom_line은 생산 라인이 아니라 자재 한 줄이며 설비·라인과 무관함을 명시. 스키마 변경 없음(주석만). |
