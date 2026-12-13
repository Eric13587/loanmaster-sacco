// A self-contained, network-disabled copy for in-person demos (browser or Android).
// Never accepts a data path. A live build cannot be packaged by this script.
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { mkdir, readFile, writeFile } from "node:fs/promises";
process.chdir(fileURLToPath(new URL(".", import.meta.url)));
const read = name=>readFile("dist/"+name,"utf8");
if ((await read("config.json"))!=='{"demo":true}') throw new Error("Demo builds only");
const data = JSON.stringify(JSON.parse(await read("demo.json"))).replaceAll("<","\\u003c");
const logo = "data:image/svg+xml;base64,"+Buffer.from(await read("mark.svg")).toString("base64");
const css = await read("app.css");
const client = (await read("client.js")).split("async function request")[0];
const view = (await read("view.js")).replace("./mark.svg",logo);
const main = (await read("app.js")).split("async function start()")[0]
  .replace(/^import .+$/gm,"").replace('await (await fetch("./demo.json")).json()',()=>data);
const script = '"use strict";\n(()=>{\n'+(client+view+main).replace(/^export /gm,"")+
  "\nstate.demo=true; render();\n})();";
if (script.includes("fetch(") || script.includes("</script")) throw new Error("Unexpected external code in demo");
const hash = createHash("sha256").update(script).digest("base64");
const html = (await read("index.html")).replace(/  <link .+\n/g,"")
  .replace(/content="default-src .+"/,`content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'sha256-${hash}'; base-uri 'none'; form-action 'none'"`)
  .replace("</head>",()=>"<style>"+css+"</style></head>")
  .replace(/<script .+<\/script>/,()=>"<script>"+script+"</script>");
await mkdir("build",{recursive:true});
await writeFile("build/LoanMaster-Demo.html",html);
