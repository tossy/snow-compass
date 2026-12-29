// Writes the static JSON API into public/data/api: one ranking file per date, origin and preset.
// Uses the same scoring code as the app, loaded through Vite so the TypeScript runs as is.
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const root = fileURLToPath(new URL("..", import.meta.url));
const dataDir = `${root}public/data`;
const apiDir = `${dataDir}/api`;
const readJson = (path) => JSON.parse(readFileSync(`${dataDir}/${path}`, "utf8"));

const vite = await createServer({
  root,
  configFile: false,
  appType: "custom",
  logLevel: "error",
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true },
});
try {
  const { buildIndex, buildRanking } = await vite.ssrLoadModule("/src/domain/api.ts");
  const { todayInJapan } = await vite.ssrLoadModule("/src/domain/season.ts");

  const resorts = readJson("master/resorts.json");
  const origins = readJson("master/origins.json");
  const latest = readJson("latest.json");
  const index = buildIndex(origins, latest, todayInJapan());

  rmSync(apiDir, { recursive: true, force: true });
  let files = 0;
  for (const date of index.dates) {
    for (const origin of index.origins) {
      mkdirSync(`${apiDir}/ranking/${date}/${origin.id}`, { recursive: true });
      for (const preset of index.presets) {
        const ranking = buildRanking(resorts, latest, date, origin.id, preset.id);
        writeFileSync(`${apiDir}/ranking/${date}/${origin.id}/${preset.id}.json`, JSON.stringify(ranking));
        files++;
      }
    }
  }
  writeFileSync(`${apiDir}/index.json`, JSON.stringify(index, null, 2));
  cpSync(`${root}../docs/scoring.md`, `${apiDir}/scoring.md`);
  console.log(`api: ${files} ranking files in ${apiDir}`);
} finally {
  await vite.close();
}
