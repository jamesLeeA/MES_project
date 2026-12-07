# 06 MariaDB 다국어 환경설정

| 항목 | 내용 |
|---|---|
| 문서 ID | DOC-ENV-MARIADB |
| 버전 | v1.2 |
| 작성일 | 2026-12-03 |
| 검증 환경 | MariaDB **10.11.14** (Ubuntu 24.04). 이 문서의 측정 결과는 모두 이 환경에서 실제로 실행해 확인한 값이다 |
| PPT | [06_MariaDB_다국어_환경설정_v1.2.pptx](./06_MariaDB_다국어_환경설정_v1.2.pptx) |
| 함께 쓰는 파일 | [mariadb-i18n.cnf](./mariadb-i18n.cnf) (권장 서버 설정) · [mariadb-i18n-verify.sql](./mariadb-i18n-verify.sql) (환경 점검 스크립트) |
| 관련 문서 | [03 전체 운영명세서](../03_전체명세/03_전체_운영명세서.md) §4.6 다국어 · [01 개발범위 정의서](../01_개발범위/01_개발범위_정의서.md) 결정 D-TEC-03 |

> **한 줄 결론**: 문자 집합은 `utf8mb4`, 이름·번역문은 `VARCHAR`/`TEXT` + `utf8mb4_unicode_ci`, 코드·번호는 `utf8mb4_nopad_bin`으로 한다. 서버, 데이터베이스, 테이블, 컬럼, **접속**, 파일 입출력까지 **전 구간이 같은 문자 집합**이어야 한다. 한 구간이라도 어긋나면 글자가 깨지거나(저장은 되는데 값이 망가짐) 저장이 거부된다.

---

## 1. 목적과 범위

### 1.1 목적
- MES가 한국어·영어·베트남어·중국어 등 여러 언어의 데이터(품목명, 불량 유형명, 메모, 라벨 문구)를 **깨짐 없이 저장·검색·정렬**하도록 MariaDB 환경을 정한다.
- 03 전체 운영명세서 §4.6의 다국어 설계(화면 문구, 마스터 이름 번역, 코드는 영문, 표시 언어 우선순위)를 MariaDB에서 구현하는 기준을 정한다.

### 1.2 범위

| 포함 | 제외 |
|---|---|
| 서버·DB·테이블·컬럼의 문자 집합과 정렬 규칙 | 업무 테이블 전체의 MariaDB용 DDL 변환 (별도 작업, §11) |
| 컬럼 타입 선택 기준 | 복제·클러스터(Galera) 구성 |
| 접속 설정, CSV·덤프 입출력 | MariaDB 설치·백업·튜닝 일반 |
| 환경 점검 방법과 자주 나는 오류 | 한국어 초성 검색 같은 언어별 검색 기능 |

---

## 2. 핵심 설정 요약

| 구간 | 설정 | 값 |
|---|---|---|
| 서버 | `character-set-server` | `utf8mb4` |
| 서버 | `collation-server` | `utf8mb4_unicode_ci` |
| 서버 | `sql_mode` | `STRICT_ALL_TABLES` 포함 (엄격 모드) |
| 서버 | `default_time_zone` | `+00:00` (시각은 UTC로 저장) |
| 데이터베이스 | `CHARACTER SET` / `COLLATE` | `utf8mb4` / `utf8mb4_unicode_ci` |
| 테이블 | `DEFAULT CHARSET` / `COLLATE` | `utf8mb4` / `utf8mb4_unicode_ci` |
| 이름·번역문·메모 컬럼 | 타입 | `VARCHAR(n)` / `TEXT`, 정렬 규칙은 테이블 기본값 |
| **코드·번호 컬럼** | 정렬 규칙 | **`utf8mb4_nopad_bin`** (대소문자·끝 공백 구분) |
| 언어 코드·상태 코드 | 문자 집합 | `ascii` + `ascii_bin` |
| 접속 | 클라이언트 문자 집합 | `utf8mb4` |
| 파일(CSV 등) | 인코딩 | UTF-8 (BOM 없이) |

---

## 3. 서버 설정

권장 설정 파일: [mariadb-i18n.cnf](./mariadb-i18n.cnf). 서버 설정 폴더(예: `/etc/mysql/mariadb.conf.d/60-mes-i18n.cnf`)에 두고 **서버를 재시작**한다.

```ini
[client]
default-character-set = utf8mb4
[mysql]
default-character-set = utf8mb4
[mysqldump]
default-character-set = utf8mb4

[mysqld]
character-set-server = utf8mb4
collation-server     = utf8mb4_unicode_ci
sql_mode = STRICT_ALL_TABLES,ERROR_FOR_DIVISION_BY_ZERO,NO_ZERO_DATE,NO_ZERO_IN_DATE,NO_ENGINE_SUBSTITUTION
default_time_zone = +00:00
innodb_default_row_format = dynamic
```

| 설정 | 왜 필요한가 |
|---|---|
| `character-set-server`, `collation-server` | 새로 만드는 DB·테이블의 기본값. 빠뜨리면 예전 기본값(`latin1` 등)으로 만들어져 한글이 깨진다 |
| `[client]`·`[mysql]`·`[mysqldump]` | 명령줄 도구가 UTF-8로 주고받게 한다 |
| `STRICT_ALL_TABLES` | **엄격 모드**. 길이를 넘는 문자열을 조용히 자르지 않고 오류(1406)로 막는다 |
| `default_time_zone = +00:00` | 시각을 UTC로 저장한다(03 §4.5). 화면에서 공장 시간대로 변환 |
| `innodb_default_row_format = dynamic` | 긴 문자열 인덱스를 지원하는 행 형식. 10.2 이후 기본값이지만 명시한다 |

**확인 방법**
```sql
SHOW VARIABLES WHERE Variable_name IN
 ('character_set_server','collation_server','character_set_client',
  'character_set_connection','character_set_results','time_zone','sql_mode');
```
검증 환경 출력: 문자 집합 전부 `utf8mb4`, `collation_server = utf8mb4_unicode_ci`, `time_zone = +00:00`, `sql_mode`에 `STRICT_ALL_TABLES` 포함.

---

## 4. 데이터베이스·테이블·컬럼 만들기

```sql
CREATE DATABASE mes CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE item (
  id         UUID          NOT NULL PRIMARY KEY,
  tenant_id  UUID          NOT NULL,
  item_code  VARCHAR(30)   CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin NOT NULL,   -- 코드: 정확히 구분
  item_name  VARCHAR(200)  NOT NULL,                                                   -- 이름: 테이블 기본값(unicode_ci)
  ext        JSON          NOT NULL DEFAULT '{}',
  UNIQUE KEY uq_item_code (tenant_id, item_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
```

### 4.1 규칙
1. DB와 테이블에 `utf8mb4` + `utf8mb4_unicode_ci`를 **항상 명시**한다(서버 기본값에 기대지 않는다).
2. 코드·번호 컬럼만 컬럼 단위로 `COLLATE utf8mb4_nopad_bin`을 지정한다.
3. 문자 집합을 `utf8`로 쓰지 않는다. MariaDB의 `utf8`은 `utf8mb3`(한 글자 최대 3바이트)의 별칭이다.
4. `NVARCHAR`·`NCHAR`는 쓰지 않는다. MariaDB에서는 `utf8mb3`로 잡혀 `utf8mb4`의 이점이 없다.
5. 같은 의미의 컬럼은 모든 테이블에서 같은 정렬 규칙을 쓴다(§6.3 정렬 규칙 섞임 오류).

---

## 5. 컬럼 타입 기준표

| 컬럼 종류 | 예 | 타입 | 문자 집합 · 정렬 규칙 | 비고 |
|---|---|---|---|---|
| 업무 번호·코드 | `item_code`, `lot_no`, `wo_no`, `partner_code` | `VARCHAR(30~50)` | utf8mb4 · **utf8mb4_nopad_bin** | 고객사 코드에 한글이 있을 수 있어 `ascii`로 제한하지 않는다 |
| 상태·유형 값 | `status`, `lot_class`, `rel_type` | `VARCHAR(20)` | `ascii` · `ascii_bin` | 영문 대문자 코드만 저장(03 §4.2) |
| 언어 코드 | `lang` (`ko`, `en`, `vi`, `zh-CN`) | `VARCHAR(10)` | `ascii` · `ascii_bin` | |
| 이름 | `item_name`, `partner_name` | `VARCHAR(200)` | utf8mb4 · unicode_ci | 원본(기본 언어) 값 |
| 번역문 | `i18n_text.value` | `VARCHAR(1000)` | utf8mb4 · unicode_ci | 더 길면 `TEXT` |
| 메모·사유·설명 | `memo`, `reason`, `message` | `TEXT` | utf8mb4 · unicode_ci | 인덱스 불가 |
| 라벨 템플릿 본문 | `label_template.body` | `MEDIUMTEXT` | utf8mb4 · `utf8mb4_bin` | ZPL 명령은 대소문자 구분 |
| 고객사 확장 속성 | `ext` | `JSON` | (자동) | 아래 §5.1 |
| 일시 | `created_at`, `started_at` | `DATETIME(6)` | – | UTC 저장. `TIMESTAMP` 금지(§7.3) |
| 업무 일자 | `plan_date`, `receipt_date` | `DATE` | – | 공장 현지 날짜 |
| 수량 | `qty` | `DECIMAL(18,6)` | – | 03 §4.4와 같다 |
| 식별자 | `id`, `tenant_id` | `UUID` | – | 10.7 이상. 이전 버전은 `BINARY(16)` |

### 5.1 `JSON` 컬럼
MariaDB의 `JSON`은 별도 저장 형식이 아니라 `LONGTEXT`이다. `JSON`으로 선언하면 `utf8mb4_bin`으로 만들어지고 `CHECK (JSON_VALID(...))`가 **자동으로** 붙는다(검증 환경 확인).
- 한글 키·값 저장·조회 가능: `JSON_VALUE(ext,'$.고객사_메모')` → `품질 우선`
- 잘못된 JSON은 오류 4025로 거부된다.

### 5.2 코드는 대소문자를 구분한다 (결정 필요)
`utf8mb4_nopad_bin`에서는 `LOT-1`, `lot-1`, `LOT-1 `(끝 공백)이 **모두 다른 값**이다(§6.1). 바코드 스캔값을 정확히 비교하려는 선택이다. 사람이 입력할 때 실수가 생기지 않도록 **입력 시 대문자·공백 제거로 정규화**하는 규칙을 응용 프로그램에 두는 것을 권장한다.

---

## 6. 정렬 규칙(Collation) 동작

### 6.1 같다고 보는 범위 (검증 환경 실행 결과)

| 비교 | `utf8mb4_unicode_ci` | `utf8mb4_bin` | `utf8mb4_nopad_bin` |
|---|---|---|---|
| `'A' = 'a'` | 같음 | 다름 | 다름 |
| `'dung' = 'dũng'` (악센트) | **같음** | 다름 | 다름 |
| `'a' = 'a '` (끝 공백) | **같음** | **같음** | 다름 |

| 컬럼 | 선택 | 이유 |
|---|---|---|
| 이름·번역문 | `utf8mb4_unicode_ci` | 대소문자·악센트 구분 없이 검색된다. `LIKE '%dung%'`가 `Nguyễn Văn Dũng`, `NGUYEN VAN DUNG` 모두 찾는다 |
| 코드·번호 | `utf8mb4_nopad_bin` | 끝 공백까지 구분한다. `utf8mb4_bin`은 `PAD SPACE`라서 `'a'`와 `'a '`를 같게 본다 |

`UNIQUE` 키에서도 다르다. 같은 값 3개를 넣었을 때:
- `nopad_bin` 코드 컬럼: `LOT-1`, `lot-1`, `LOT-1 ` **3건 모두 저장**
- `unicode_ci` 컬럼: `lot-1`은 `LOT-1`과 중복 → 오류 1062

### 6.2 한국어 정렬
`utf8mb4_unicode_ci`는 영문 다음에 한글 가나다 순으로 정렬한다.
`Apple < banana < 가 < 가나 < 각 < 나 < 다 < 마 < 하` (검증 환경 실행 결과)
초성 검색(`ㄱㅊㅅ` → `김철수`)은 DB가 제공하지 않는다. 필요하면 응용 프로그램이나 별도 컬럼에서 처리한다.

### 6.3 정렬 규칙 섞임 오류 (1267)
서로 다른 정렬 규칙의 컬럼을 `=`, `JOIN`으로 비교하면 오류가 난다.

| 비교 | 결과 (검증 환경) |
|---|---|
| `unicode_ci` ↔ `general_ci` 컬럼 | **오류 1267** `Illegal mix of collations` |
| `unicode_ci` ↔ `nopad_bin` 컬럼 | 오류 없음 |
| `utf8mb4` ↔ `latin1` 컬럼 | 오류 없음 (문자 집합이 자동 변환됨. 변환 때문에 느려질 수 있어 피한다) |

해결: 컬럼을 같은 규칙으로 통일하는 것이 최선이고, 급하면 `ON a.code = b.code COLLATE utf8mb4_unicode_ci`처럼 명시한다. `general_ci`를 일부 테이블에 쓰지 않는다.

### 6.4 새 정렬 규칙(UCA 14.0)
10.11.14에서 `utf8mb4_uca1400_ai_ci`를 쓸 수 있는 것을 확인했다. 최신 유니코드 정렬 규칙이라 새 시스템에는 후보가 되지만, 서버 기본값은 가장 널리 쓰이는 `utf8mb4_unicode_ci`를 권장한다(고객사 DB 환경의 버전 차이에 안전). 선택은 §12 미결 사항 OI-ENV-02.

---

## 7. 인덱스·행 크기·시각 한계

### 7.1 인덱스 키 길이 (3,072바이트)
`utf8mb4`는 한 글자가 최대 4바이트라서 **`VARCHAR(768)`까지**가 단독 인덱스 한도이다(768 × 4 = 3,072).

| 시험 (검증 환경) | 결과 |
|---|---|
| `VARCHAR(768)` 단독 `UNIQUE` | 정상 |
| `VARCHAR(769)` 일반 인덱스 | **경고 1071**(오류 아님). 앞 **768자까지만** 인덱스에 들어간다(`SUB_PART = 768`) |
| `VARCHAR(769)` `UNIQUE` | 경고 1071. 앞 768자가 같고 끝만 다른 두 값은 **둘 다 저장**되고, 완전히 같은 값은 오류 1062로 거부된다(전체 값으로 중복을 검사) |
| `ascii` `VARCHAR(3072)` `UNIQUE` | 정상 (글자당 1바이트) |

**규칙**: 인덱스 컬럼은 `VARCHAR(200)` 이하로 두고, 복합 키의 바이트 합계를 3,072 이하로 유지한다. 경고(Note 1071)는 오류가 아니라서 눈에 띄지 않으므로 DDL 실행 후 `SHOW WARNINGS`를 확인한다.

예: `i18n_text`의 고유 키 `(tenant_id, entity_type, entity_id, field, lang)` = UUID 16 + ascii 30 + UUID 16 + ascii 30 + ascii 10 = **102바이트**. 여유가 충분하다.

### 7.2 행 크기 (65,535바이트)
한 행의 `VARCHAR` 합계가 65,535바이트를 넘으면 오류 1118이 난다. `utf8mb4`에서는 `VARCHAR(n)`이 최대 `n × 4`바이트로 계산된다.
- `VARCHAR(4000)` 5개 → **오류 1118** (검증 환경)
- `VARCHAR(4000)` 1개 + `TEXT` 2개 → 정상 (`TEXT`는 행 크기에 포인터 몇 바이트만 계산)

긴 텍스트는 `TEXT`로 만든다.

### 7.3 시각
`TIMESTAMP`는 10.11에서 **2038년까지**만 저장한다(`2040-01-01` 삽입 시 오류 1292). **`DATETIME(6)`을 쓰고 값은 UTC로 저장**한다. 2040년 값이 정상 저장되는 것을 확인했다.

---

## 8. MES 다국어 구조 적용 (03 §4.6)

### 8.1 번역 테이블
```sql
CREATE TABLE i18n_text (
  id          UUID          NOT NULL PRIMARY KEY,
  tenant_id   UUID          NOT NULL,
  entity_type VARCHAR(30)   CHARACTER SET ascii COLLATE ascii_bin NOT NULL,   -- 'ITEM', 'DEFECT_CODE' ...
  entity_id   UUID          NOT NULL,
  field       VARCHAR(30)   CHARACTER SET ascii COLLATE ascii_bin NOT NULL,   -- 'name'
  lang        VARCHAR(10)   CHARACTER SET ascii COLLATE ascii_bin NOT NULL,   -- 'ko','en','vi','zh-CN'
  value       VARCHAR(1000) NOT NULL,
  UNIQUE KEY uq_i18n (tenant_id, entity_type, entity_id, field, lang)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
```
한국어·영어·베트남어·중국어·일본어·태국어·이모지 저장을 확인했다.

| 언어 | 예 | 글자 수 | 바이트 수 |
|---|---|---|---|
| 한국어 | 알루미늄 판재 1.0T | 12 | 24 |
| 영어 | Aluminum Sheet 1.0T | 19 | 19 |
| 베트남어 | Tấm nhôm 1.0T | 13 | 16 |
| 중국어 | 铝板 1.0T | 7 | 11 |
| 일본어 | アルミ板 1.0T | 9 | 17 |
| 태국어 | แผ่นอะลูมิเนียม 1.0T | 20 | 50 |
| 이모지·희귀 한자 | 품질 ✅ 🔧 𠮷 | 8 | 20 |

→ **`VARCHAR(n)`의 n은 글자 수**이고, 바이트 수는 언어마다 다르다. 한글은 글자당 3바이트, 이모지는 4바이트이다.

### 8.2 표시 언어 우선순위
기본 언어 값은 원본 테이블의 `*_name`에 두고, 다른 언어만 `i18n_text`에 둔다. 사용자 언어 → 공장 기본 언어 → 고객사 기본 언어(원본 컬럼) → 코드값 순서로 찾는 조회 (검증 환경 실행):
```sql
SELECT i.item_code,
       COALESCE(u.value, s.value, i.item_name, i.item_code) AS shown_name
FROM item i
LEFT JOIN i18n_text u ON u.tenant_id = i.tenant_id AND u.entity_type='ITEM'
     AND u.entity_id = i.id AND u.field='name' AND u.lang = :user_lang
LEFT JOIN i18n_text s ON s.tenant_id = i.tenant_id AND s.entity_type='ITEM'
     AND s.entity_id = i.id AND s.field='name' AND s.lang = :site_lang;
```
결과 예(사용자 vi, 공장 en, 고객사 기본 ko): `RM-0001 → Tấm nhôm`(베트남어 번역), `RM-0002 → Bolt M8`(영어로 대체), `RM-0003 → 도료`(원본).

### 8.3 컬럼별 정리
03 §4.2의 이름 규칙과 연결하면:

| 03의 규칙 | MariaDB 컬럼 |
|---|---|
| `{대상}_no`, `{대상}_code` | `VARCHAR` + `utf8mb4_nopad_bin` |
| 상태·유형 값(영문 대문자) | `VARCHAR(20)` + `ascii_bin` |
| `{대상}_name` | `VARCHAR(200)` + `utf8mb4_unicode_ci` |
| 번역 `i18n_text.value` | `VARCHAR(1000)` + `utf8mb4_unicode_ci` |
| `ext json` | `JSON` |
| `{의미}_at datetime(6)` | `DATETIME(6)` (UTC) |

---

## 9. 접속과 파일 입출력

### 9.1 접속
접속 구간의 문자 집합이 하나라도 `utf8mb4`가 아니면 **조용히 깨진다**. 시험(검증 환경): 클라이언트를 `latin1`로 접속해 `한글 테스트`를 저장하자 저장된 바이트가 `C3ADE280A2…`(UTF-8 글자가 한 번 더 인코딩됨)이 되었고, 같은 `latin1`로 읽으면 멀쩡해 보이지만 `utf8mb4`로 읽으면 `í•œê¸€ í…ŒìŠ¤íŠ¸`로 보인다. **저장 시점에 이미 망가진 값이라 나중에 되돌리기 어렵다.**

| 클라이언트 | 일반적인 설정 (드라이버 버전별로 문서 확인) |
|---|---|
| 모든 드라이버 공통 | 접속 직후 `SET NAMES utf8mb4` 실행 |
| Java (JDBC) | MariaDB Connector/J는 기본이 `utf8mb4`. 연결 문자열에 `characterEncoding=UTF-8`을 함께 두어도 무방 |
| Python | `charset='utf8mb4'` (**PyMySQL 2.2.8 + Python 3.13에서 한글·이모지 왕복 확인**) |
| .NET (MySqlConnector) | `CharSet=utf8mb4` |
| Node.js (mysql2) | `charset: 'utf8mb4'` |

> Python(PyMySQL)만 이 환경에서 실행해 확인했고, 나머지 드라이버 설정은 일반적인 값이다(미확인). 적용 후 §10의 점검 스크립트를 **애플리케이션의 접속 설정과 같은 조건으로** 실행해 확인한다.

### 9.2 CSV·엑셀 파일
- **UTF-8**로 저장한다. 엑셀의 "CSV UTF-8"은 파일 맨 앞에 **BOM**(`EF BB BF`)을 붙인다.
- BOM이 있는 파일을 그대로 적재하면 **첫 줄 첫 칸 값 앞에 BOM이 붙는다.** 시험: 머리글 `code`가 `EFBBBF636F…`(5글자)로 저장되어 `code = 'code'` 비교가 실패했다. 머리글을 건너뛰지 않는 적재나 첫 칸을 코드로 쓰는 업로드에서 문제가 된다.
- 대책: 업로드 처리(IF-F01)에서 **파일 앞의 BOM을 제거**한다. DB 적재 명령은 `CHARACTER SET utf8mb4`를 명시한다.

### 9.3 덤프·복원
- `mariadb-dump --default-character-set=utf8mb4`로 덤프한다. 다른 DB로 복원해 비교했을 때 **10건 모두 값이 동일**했다.
- 덤프를 `latin1`로 하면 한글이 `??`로 저장되어 **데이터가 사라진다.** 백업 스크립트에 문자 집합을 반드시 명시한다.

---

## 10. 환경 점검

서버를 만들거나 옮긴 뒤, 그리고 애플리케이션 접속 설정을 바꾼 뒤에 점검 스크립트를 실행한다.

```bash
mariadb --default-character-set=utf8mb4 -u root -p < docs/06_환경설정/mariadb-i18n-verify.sql
```

[mariadb-i18n-verify.sql](./mariadb-i18n-verify.sql)은 임시 DB를 만들어 20개 항목을 검사하고 지운다. `ok` 열이 모두 `PASS`이면 정상이다.

| 구분 | 항목 |
|---|---|
| 서버·접속(1~8) | 서버 문자 집합, 서버 기본 정렬 규칙, 접속 문자 집합 3가지, 엄격 모드, 시간대, 행 형식 |
| 저장(9~11) | 한국어 글자 수, 이모지 포함 저장, 베트남어 바이트 수 |
| 거부해야 하는 것(12~13) | `utf8mb3` 컬럼의 이모지, 길이 초과 입력 |
| 정렬 규칙(14~17) | 코드 대소문자·공백 구분, 이름 검색, 정렬 규칙 섞임 오류와 해결 |
| 기타(18~20) | JSON 한글 값, 잘못된 JSON 거부, `DATETIME(6)` 2040년 |

**스크립트 자체의 검증**: 권장 설정 파일로 기동한 서버에서 **20개 전체 통과**했다. 틀린 설정에서는 실패로 잡는다.
- 접속 문자 집합을 `latin1`로 지정 → **8건 FAIL** (접속 3, 글자 수·바이트 수 3, 이모지 거부, 검색)
- 엄격 모드를 끔 → **2건 FAIL** (엄격 모드, 길이 초과)

---

## 11. 자주 나는 오류

| 증상·오류 | 원인 | 해결 |
|---|---|---|
| 한글이 `???`, `í•œê¸€`로 보임 | 접속·덤프·파일 중 한 구간의 문자 집합이 `utf8mb4`가 아님 | §9 점검. **이미 저장된 값은 복구가 어려우므로** 접속 설정을 먼저 확인하고 저장 |
| `Incorrect string value: '\xF0\x9F…'` (1366) | 컬럼이 `utf8mb3`라 이모지·희귀 한자(4바이트) 거부 | 컬럼·테이블을 `utf8mb4`로 변경 |
| `Data too long for column` (1406) | 엄격 모드에서 길이 초과 | 컬럼 길이를 늘리거나 입력 검증. 엄격 모드를 끄지 않는다 |
| `Row size too large` (1118) | `VARCHAR` 합계가 65,535바이트 초과 | 긴 컬럼을 `TEXT`로 |
| `Illegal mix of collations` (1267) | 정렬 규칙이 다른 컬럼 비교 | 컬럼 규칙 통일 또는 `COLLATE` 명시 |
| `Specified key was too long` (경고 1071) | 인덱스 키가 3,072바이트 초과 | 컬럼 길이를 줄이고 복합 키 합계 확인 |
| `Incorrect datetime value` (1292) | `TIMESTAMP`에 2038년 이후 값 | `DATETIME(6)` 사용 |
| CSV 첫 칸 값이 일치하지 않음 | 파일 앞의 BOM | 업로드에서 BOM 제거 |
| `utf8`로 만든 기존 테이블 | `utf8`은 `utf8mb3` | `ALTER TABLE … CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci` (인덱스 길이 재확인) |

---

## 12. DDL 변환 결과 (MariaDB 기준으로 바꾼 항목)

03 전체 운영명세서, 05 파트별 운영명세서 §14의 DDL, `docs/dev/schema.sql`은 **MariaDB 10.11 기준**이다. MariaDB 10.11.14에서 9개 파트 전체를 실행해 확인했다(테이블 75, 외래 키 212, CHECK 294, 트리거 9, 프로시저 1, 시드 데이터 입력). 설계 단계의 일부 구문은 MariaDB에 없어 아래처럼 바꿨다.

| 설계 구문 | MariaDB에서 쓰는 방식 |
|---|---|
| 고객사별 행 격리(RLS) | **DB에 없음.** 저장소 기반 클래스가 모든 쿼리에 `tenant_id` 조건을 강제(SPEC-PLT §4.1, 코드 생성 가이드 §9.4). **가장 큰 설계 변경** |
| 시각·JSON·배열 | `DATETIME(6)`(UTC), `JSON`, 배열은 JSON 배열(GIN 인덱스 없음 → `JSON_CONTAINS` 전체 검사) |
| 컬럼 정의 안의 `REFERENCES` | MariaDB가 **조용히 무시**하므로 항상 `CONSTRAINT … FOREIGN KEY`로 쓴다 |
| 조건부 유일 인덱스 (`WHERE …`) | 보이지 않는 생성 열(`… AS (IF(조건, 키, NULL)) PERSISTENT INVISIBLE`)에 `UNIQUE` |
| NULL을 같은 값으로 보는 유일 키 | 생성 열이 `IFNULL(CAST(컬럼 AS CHAR),'~')`를 이어 붙인 키 문자열에 `UNIQUE` |
| 조건부 일반 인덱스 | 조건 없이 같은 컬럼으로 생성 |
| 공통 도메인 타입 (수량·계수·비율·코드) | 컬럼마다 직접 `DECIMAL(18,6)` 등 |
| 함수 인덱스 (`lower(login_id)`) | 컬럼 정렬 규칙 `utf8mb4_unicode_nopad_ci`로 대체 |
| 정규식 CHECK | `col REGEXP '…'` (문자열 안의 `\`는 두 번 쓴다) |
| 불변 테이블 트리거 | `BEFORE UPDATE`·`BEFORE DELETE` 트리거를 따로 만들고 `SIGNAL SQLSTATE '45000'` |
| 추적 함수 | `lot_trace` 프로시저(재귀 CTE, 경로 문자열 + `FIND_IN_SET`로 순환 방지) |
| 중복 무시·갱신 | `INSERT IGNORE`, `ON DUPLICATE KEY UPDATE … RETURNING`(10.5+) — 채번에서 확인 |
| 행 잠금 건너뛰기(이벤트 발행기) | `FOR UPDATE SKIP LOCKED` (10.6+) |
| 기간 겹침 배타 제약 | 없음 → 응용 프로그램이 검증(BR-MD-08, BR-UNIT-10) |

**실행 시 확인한 동작**: 시스템 행(`tenant_id` NULL) 중복 역할 코드는 유일 키 위반, 소문자 테넌트 코드와 지원하지 않는 기본 언어는 CHECK 위반, `audit_log` UPDATE·DELETE는 트리거 거부, 시스템 단위 코드와 같은 고객사 단위는 트리거 거부, 채번 `ON DUPLICATE KEY UPDATE … RETURNING`은 1·2로 증가, 중복 `INSERT IGNORE`는 영향 행 0, `lot_trace` 정·역방향·순환 방지·잘못된 방향 오류.

**아직 확인하지 않은 것**: 대용량 성능(생성 열 유일 키, `JSON_CONTAINS` 전체 검사), 10.11 외 버전(OI-ENV-01), 드라이버별 `DELIMITER` 처리(응용 마이그레이션 도구는 트리거·프로시저를 문장 단위로 따로 실행해야 한다).

## 13. 미결 사항

| ID | 내용 | 영향 | 상태 |
|---|---|---|---|
| OI-ENV-01 | **MariaDB 버전 확정.** 이 문서는 10.11.14에서 검증. `UUID` 타입은 10.7 이상, `SKIP LOCKED`는 10.6 이상 필요. 지원 종료일은 MariaDB 공식 페이지에서 확인 | 전체 DDL | 고객사·운영 환경 확인 |
| OI-ENV-02 | 기본 정렬 규칙: `utf8mb4_unicode_ci`(기본안) vs `utf8mb4_uca1400_ai_ci` | 정렬·검색 결과 | 검토 |
| OI-ENV-03 | 코드 대소문자 구분(기본안) vs 입력 시 대문자 통일 후 대소문자 무시 | 코드 컬럼 정렬 규칙 | 업무 확인 |
| OI-ENV-04 | 지원 언어 확정(태국어 등 추가 언어 필요 여부). 저장은 문제 없으나 화면 글꼴·라벨 프린터 글꼴 확인 필요 | 라벨 출력(IF) | D-MD-06과 함께 |
| OI-ENV-05 | 이 환경에서 확인하지 못한 것: Python 외 드라이버별 접속 설정, 복제·Galera, 10.6 이하·11.x 차이, Docker 이미지 기본 설정 | – | 적용 환경에서 §10 점검으로 확인 |

---

## 변경 이력

| 버전 | 날짜 | 내용 |
|---|---|---|
| v1.0 | 2026-12-03 | 최초 작성. MariaDB 10.11.14에서 문자 집합·정렬 규칙·인덱스 한계·접속·CSV·덤프를 실제 실행해 검증하고 서버 설정 파일, 점검 스크립트(20항목)와 함께 정리 |
| v1.0.1 | 2026-12-03 | Python(PyMySQL 2.2.8, Python 3.13) 접속 설정을 실행해 확인 |
| v1.1 | 2026-12-03 | §12를 'DDL 변환 결과'로 전면 개정: 9개 파트 DDL을 MariaDB 10.11.14에서 실행 검증(테이블 75, 외래 키 212, 트리거 9, 프로시저 1), 바꾼 구문과 미확인 사항 정리 |
| v1.2 | 2026-12-07 | 용어 변경: 단위 약어 uom을 unit으로 통일(테이블 unit·item_unit·unit_dimension·lot_unit_measure, 컬럼 *_unit_id·unit_code, UnitService, 파트 코드 UNIT, URL /api/v1/unit) |
