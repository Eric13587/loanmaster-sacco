// Build with Node 22+. The demo is self-contained. A live build contains no sample account.
import { readFile, writeFile, mkdir, rm, copyFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

const input = process.argv[2] ? resolve(process.argv[2]) : null;
process.chdir(fileURLToPath(new URL(".", import.meta.url)));
const config = input ? JSON.parse(await readFile(input, "utf8")) : { demo:true };
if (input && (Object.keys(config).sort().join() !== "apiKey,projectId" ||
    !/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(config.projectId) ||
    !/^AIza[\w-]{35}$/.test(config.apiKey))) {
  throw new Error("Provide only the public Firebase Web app apiKey and projectId in live.json.");
}
const files = ["index.html","app.css","app.js","client.js","model.js","view.js","manifest.webmanifest","mark.svg","icon-192.png","icon-512.png"];
if (config.demo) files.push("demo.json","second.json");
await rm("dist", {recursive:true,force:true});
await mkdir("dist");
for (const file of files) await copyFile("web/"+file,"dist/"+file);
await writeFile("dist/config.json", JSON.stringify(config));
files.push("config.json");
const hash = createHash("sha256");
for (const file of [...files,"sw.js"]) hash.update(await readFile(file==="sw.js" ? "web/sw.js" : "dist/"+file));
const worker = (await readFile("web/sw.js","utf8"))
  .replace("__VERSION__",hash.digest("hex").slice(0,16))
  .replace("__ASSETS__",JSON.stringify(files.map(f=>"/"+f)));
await writeFile("dist/sw.js",worker);
console.log(config.demo ? "Fictional data only." : "Firebase project "+config.projectId);
