-- MES 다국어 환경 점검 스크립트 (MariaDB 10.11 이상)
-- 실행:  mariadb --default-character-set=utf8mb4 -u root -p < mariadb-i18n-verify.sql
-- 결과:  ok 컬럼이 모두 PASS 이면 정상. FAIL 이 있으면 해당 항목의 설정을 확인한다.
-- 임시 DB(mes_i18n_check)를 만들었다가 마지막에 지운다.

DROP DATABASE IF EXISTS mes_i18n_check;
CREATE DATABASE mes_i18n_check CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE mes_i18n_check;

CREATE TABLE result (
  no INT AUTO_INCREMENT PRIMARY KEY,
  item VARCHAR(120) NOT NULL,
  expected VARCHAR(80),
  actual VARCHAR(80),
  ok CHAR(4) NOT NULL
);

DELIMITER //
CREATE PROCEDURE run_checks()
BEGIN
  DECLARE n INT DEFAULT 0;
  DECLARE rejected INT DEFAULT 0;

  -- 1~5. 서버·접속 설정
  INSERT INTO result(item,expected,actual,ok) VALUES
   ('서버 문자 집합','utf8mb4',@@character_set_server, IF(@@character_set_server='utf8mb4','PASS','FAIL')),
   ('서버 기본 정렬 규칙','utf8mb4_unicode_ci',@@collation_server, IF(@@collation_server='utf8mb4_unicode_ci','PASS','FAIL')),
   ('접속 문자 집합(client)','utf8mb4',@@character_set_client, IF(@@character_set_client='utf8mb4','PASS','FAIL')),
   ('접속 문자 집합(connection)','utf8mb4',@@character_set_connection, IF(@@character_set_connection='utf8mb4','PASS','FAIL')),
   ('접속 문자 집합(results)','utf8mb4',@@character_set_results, IF(@@character_set_results='utf8mb4','PASS','FAIL')),
   ('엄격 모드(STRICT)','포함', IF(@@sql_mode LIKE '%STRICT_%','포함','없음'), IF(@@sql_mode LIKE '%STRICT_%','PASS','FAIL')),
   ('서버 시간대','+00:00',@@global.time_zone, IF(@@global.time_zone='+00:00','PASS','FAIL')),
   ('기본 행 형식','dynamic',@@innodb_default_row_format, IF(@@innodb_default_row_format='dynamic','PASS','FAIL'));

  -- 9. 여러 언어 저장·글자 수
  CREATE TABLE t_lang (id UUID PRIMARY KEY, lang VARCHAR(10) CHARACTER SET ascii NOT NULL, v VARCHAR(100) NOT NULL);
  INSERT INTO t_lang VALUES (UUID(),'ko','알루미늄 판재'),(UUID(),'vi','Tấm nhôm'),(UUID(),'zh','铝板'),(UUID(),'ja','アルミ板'),(UUID(),'th','แผ่นอะลูมิเนียม'),(UUID(),'emoji','품질 ✅ 🔧');
  SELECT CHAR_LENGTH(v) INTO n FROM t_lang WHERE lang='ko';
  INSERT INTO result(item,expected,actual,ok) VALUES ('한국어 글자 수(알루미늄 판재=7)','7',n, IF(n=7,'PASS','FAIL'));
  SELECT CHAR_LENGTH(v) INTO n FROM t_lang WHERE lang='emoji';
  INSERT INTO result(item,expected,actual,ok) VALUES ('이모지 포함 저장(품질 ✅ 🔧=6)','6',n, IF(n=6,'PASS','FAIL'));
  SELECT LENGTH(v) INTO n FROM t_lang WHERE lang='vi';
  INSERT INTO result(item,expected,actual,ok) VALUES ('베트남어 바이트 수(Tấm nhôm=11)','11',n, IF(n=11,'PASS','FAIL'));

  -- 10. utf8mb3 컬럼은 4바이트 문자를 거부한다 (utf8mb4를 써야 하는 이유)
  BEGIN
    DECLARE CONTINUE HANDLER FOR 1366 SET rejected = 1;
    CREATE TABLE t_mb3 (v VARCHAR(20) CHARACTER SET utf8mb3);
    INSERT INTO t_mb3 VALUES ('🔧');
  END;
  INSERT INTO result(item,expected,actual,ok) VALUES ('utf8mb3 컬럼은 이모지 거부','거부',IF(rejected=1,'거부','저장됨'), IF(rejected=1,'PASS','FAIL'));

  -- 11. 길이 초과는 엄격 모드에서 오류
  SET rejected = 0;
  BEGIN
    DECLARE CONTINUE HANDLER FOR 1406 SET rejected = 1;
    CREATE TABLE t_len (v VARCHAR(5));
    INSERT INTO t_len VALUES ('가나다라마바');
  END;
  INSERT INTO result(item,expected,actual,ok) VALUES ('길이 초과 입력은 오류(엄격 모드)','오류',IF(rejected=1,'오류','잘려서 저장'), IF(rejected=1,'PASS','FAIL'));

  -- 12. 코드 컬럼: 대소문자·끝 공백 구분 (nopad_bin)
  CREATE TABLE t_code_bin (code VARCHAR(30) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin NOT NULL, UNIQUE KEY uq (code));
  INSERT INTO t_code_bin VALUES ('LOT-1'),('lot-1'),('LOT-1 ');
  SELECT COUNT(*) INTO n FROM t_code_bin;
  INSERT INTO result(item,expected,actual,ok) VALUES ('코드: LOT-1 / lot-1 / "LOT-1 " 모두 구분','3',n, IF(n=3,'PASS','FAIL'));

  -- 13. 이름 컬럼: 대소문자·악센트 무시 검색 (unicode_ci)
  CREATE TABLE t_name (name VARCHAR(100));
  INSERT INTO t_name VALUES ('Nguyễn Văn Dũng'),('NGUYEN VAN DUNG'),('김철수');
  SELECT COUNT(*) INTO n FROM t_name WHERE name LIKE '%dung%';
  INSERT INTO result(item,expected,actual,ok) VALUES ('이름 검색 dung → Dũng·DUNG 둘 다','2',n, IF(n=2,'PASS','FAIL'));

  -- 14. 정렬 규칙이 다른 두 컬럼 비교 시 오류(예: unicode_ci vs general_ci) — 명시적 COLLATE 로 해결
  SET rejected = 0;
  BEGIN
    DECLARE CONTINUE HANDLER FOR 1267 SET rejected = 1;
    CREATE TABLE t_a (c VARCHAR(10) COLLATE utf8mb4_unicode_ci);
    CREATE TABLE t_b (c VARCHAR(10) COLLATE utf8mb4_general_ci);
    INSERT INTO t_a VALUES ('X'); INSERT INTO t_b VALUES ('X');
    SELECT COUNT(*) INTO n FROM t_a JOIN t_b ON t_a.c = t_b.c;
  END;
  INSERT INTO result(item,expected,actual,ok) VALUES ('정렬 규칙 다른 컬럼 조인은 오류(1267)','오류',IF(rejected=1,'오류','통과'), IF(rejected=1,'PASS','FAIL'));
  SELECT COUNT(*) INTO n FROM t_a JOIN t_b ON t_a.c = t_b.c COLLATE utf8mb4_unicode_ci;
  INSERT INTO result(item,expected,actual,ok) VALUES ('명시적 COLLATE 로 해결','1',n, IF(n=1,'PASS','FAIL'));

  -- 15. JSON(확장 속성): 한글 키·값, 잘못된 JSON 거부
  CREATE TABLE t_json (id INT PRIMARY KEY, ext JSON NOT NULL DEFAULT '{}');
  INSERT INTO t_json VALUES (1, '{"고객사_메모":"품질 우선"}');
  INSERT INTO result(item,expected,actual,ok)
   SELECT 'JSON 한글 값 조회','품질 우선',JSON_VALUE(ext,'$.고객사_메모'), IF(JSON_VALUE(ext,'$.고객사_메모')='품질 우선','PASS','FAIL') FROM t_json;
  SET rejected = 0;
  BEGIN
    DECLARE CONTINUE HANDLER FOR 4025 SET rejected = 1;
    INSERT INTO t_json VALUES (2, '{깨진');
  END;
  INSERT INTO result(item,expected,actual,ok) VALUES ('잘못된 JSON 거부','거부',IF(rejected=1,'거부','저장됨'), IF(rejected=1,'PASS','FAIL'));

  -- 16. 시각: DATETIME(6)은 2038년 이후도 저장
  CREATE TABLE t_time (b DATETIME(6) NOT NULL);
  INSERT INTO t_time VALUES ('2040-01-01 00:00:00.123456');
  SELECT YEAR(b) INTO n FROM t_time;
  INSERT INTO result(item,expected,actual,ok) VALUES ('DATETIME(6) 2040년 저장','2040',n, IF(n=2040,'PASS','FAIL'));
END//
DELIMITER ;

CALL run_checks();

SELECT no, item, expected, actual, ok FROM result ORDER BY no;
SELECT IF(SUM(ok='FAIL')=0, '전체 통과', CONCAT(SUM(ok='FAIL'),'건 실패')) AS summary, COUNT(*) AS checks FROM result;

DROP DATABASE mes_i18n_check;
