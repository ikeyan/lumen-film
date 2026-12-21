import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
const read = (path) => readFileSync("dist/" + path, "utf8");
const html = read("index.html")
  .replace(
    /<script type="module" crossorigin src="([^"]+)"><\/script>/,
    (_, path) => '<script type="module">' + read(path) + "</script>",
  )
  .replace(
    /<link rel="stylesheet" crossorigin href="([^"]+)">/,
    (_, path) => "<style>" + read(path) + "</style>",
  );
if (html.includes('="./assets/')) throw Error("Assets remain external");
mkdirSync("docs", { recursive: true });
writeFileSync("docs/index.html", html);
