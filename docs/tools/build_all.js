// usage: SKILL_DIR=... NODE_PATH=... node build_all.js <deckName> <out.pptx>
// deck bodies: decks/<deckName>.js ; shared: lib/head.js + lib/extra.js
const fs = require("fs"), path = require("path"), vm = require("vm");
const [, , deck, out] = process.argv;
const meta = { scope: "01 개발범위 정의서 v1.0", flow: "02 전체 업무흐름도 v1.0", spec: "03 전체 운영명세서 v1.0", pflow: "04 파트별 처리흐름도 v1.0", pspec: "05 파트별 운영명세서 v1.0" };
const src = [
  `const FOOTER = ${JSON.stringify("MES Core · " + (meta[deck] || deck))};`,
  fs.readFileSync(path.join(__dirname, "lib/head.js"), "utf8").replace('process.argv[2] || "deck.pptx"', JSON.stringify(out)),
  fs.readFileSync(path.join(__dirname, "lib/extra.js"), "utf8"),
  fs.readFileSync(path.join(__dirname, "decks", deck + ".js"), "utf8"),
  `(async () => { await pres.writeFile({ fileName: OUT }); await applyTheme(OUT, THEME); console.log("wrote", OUT); })();`,
].join("\n");
const tmp = path.join(process.env.BUILD_TMP || "/tmp", `_deck_${deck}.js`);
fs.writeFileSync(tmp, src);
require(tmp);
