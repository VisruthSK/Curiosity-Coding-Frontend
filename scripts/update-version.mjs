import { readFileSync, writeFileSync } from "node:fs";

const version = process.argv[2];
if (process.argv.length !== 3 || !/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version ?? "")) {
  throw new Error("Usage: pnpm update-version <major.minor.patch>");
}

for (const path of ["package.json", "src-tauri/tauri.conf.json"]) {
  const content = readFileSync(path, "utf8");
  writeFileSync(path, content.replace(/^(\s*"version": ")[^"]+("\s*,)/m, `$1${version}$2`));
}

for (const [path, pattern] of [
  ["src-tauri/Cargo.toml", /^(version = ")[^"]+("\s*)$/m],
  ["src-tauri/Cargo.lock", /(^name = "curiosity-coding"\r?\nversion = ")[^"]+("\s*)/m],
]) {
  const content = readFileSync(path, "utf8");
  writeFileSync(path, content.replace(pattern, `$1${version}$2`));
}

console.log(`Updated version to ${version}`);
