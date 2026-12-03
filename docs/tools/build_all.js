// 사용: node build_all.js <scope|flow|spec|pflow|pspec|mariadb|menu> [출력경로]
// 버전·문서명·날짜·출력 파일명은 tools/versions.json 에서만 읽는다(하드코딩 금지).
// 환경: SKILL_DIR(pptx 스킬 경로), NODE_PATH(pptxgenjs), BUILD_TMP(임시 폴더), PARTS_JSON(pflow·pspec용)
const fs = require("fs"), path = require("path");
const deck = process.argv[2], outArg = process.argv[3];
const V = JSON.parse(fs.readFileSync(path.join(__dirname, "versions.json"), "utf8")).docs;
const no = Object.keys(V).find((k) => V[k].deck === deck);
if (!no) { console.error("알 수 없는 덱:", deck); process.exit(1); }
const d = V[no];
const out = outArg || path.join(__dirname, "..", d.pptx.replace("{v}", d.version));
const src = [
  `const DOCNO = ${JSON.stringify(no)}, DOCNAME = ${JSON.stringify(d.name)}, VERSION = ${JSON.stringify(d.version)}, DOCDATE = ${JSON.stringify(d.date)};`,
  `const FOOTER = \`MES Core · \${DOCNO} \${DOCNAME} v\${VERSION}\`;`,
  fs.readFileSync(path.join(__dirname, "lib/head.js"), "utf8").replace('process.argv[2] || "deck.pptx"', JSON.stringify(out)),
  fs.readFileSync(path.join(__dirname, "lib/extra.js"), "utf8"),
  fs.readFileSync(path.join(__dirname, "decks", deck + ".js"), "utf8"),
  `(async () => { await pres.writeFile({ fileName: OUT }); await applyTheme(OUT, THEME); console.log("wrote", OUT); })();`,
].join("\n");
const tmp = path.join(process.env.BUILD_TMP || "/tmp", `_deck_${deck}.js`);
fs.writeFileSync(tmp, src);
require(tmp);
