// Copies ../data into public/data so the site can fetch it as static files.
import { cpSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";

const source = fileURLToPath(new URL("../../data", import.meta.url));
const target = fileURLToPath(new URL("../public/data", import.meta.url));
rmSync(target, { recursive: true, force: true });
cpSync(source, target, { recursive: true });
console.log(`data synced to ${target}`);
