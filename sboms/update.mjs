/**
 * Updates index.json, cdxgen-org.cdx.json and README.md in this directory.
 * With --check it writes nothing and fails when a file is out of date.
 */
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { checkIndex, emptyIndex, updateIndex } from "./lib/index.mjs";
import { renderBom, renderReadme } from "./lib/render.mjs";
import { createSource } from "./lib/sources.mjs";

const json = (value) => `${JSON.stringify(value, null, 2)}\n`;

/** Returns the names of the files that changed, or would with check. */
export async function update({ directory, config, source, check, ...context }) {
  const read = (name) => {
    const path = join(directory, name);
    return existsSync(path) ? readFileSync(path, "utf8") : undefined;
  };
  const previous = JSON.parse(read("index.json") ?? json(emptyIndex()));
  checkIndex(previous);
  const index = await updateIndex(config, previous, source, context);
  const oldBom = read("cdxgen-org.cdx.json");
  const bom = renderBom(config, index, oldBom && JSON.parse(oldBom), context);
  const files = {
    "index.json": json(index),
    "cdxgen-org.cdx.json": json(bom),
    "README.md": renderReadme(config, index),
  };
  const changed = Object.keys(files).filter((name) => read(name) !== files[name]);
  if (!check) {
    for (const name of changed) {
      writeFileSync(join(directory, `${name}.tmp`), files[name]);
    }
    for (const name of changed) {
      renameSync(join(directory, `${name}.tmp`), join(directory, name));
    }
  }
  return changed;
}

function warn(message) {
  // The annotation format ends at a line break, so no message may hold one.
  const line = message.replace(/[\r\n%]/g, " ");
  console.log(process.env.GITHUB_ACTIONS ? `::warning::${line}` : `Warning: ${line}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const check = process.argv.includes("--check");
  const directory = import.meta.dirname;
  const changed = await update({
    directory,
    config: JSON.parse(readFileSync(join(directory, "config.json"), "utf8")),
    source: createSource(),
    check,
    now: `${new Date().toISOString().slice(0, 19)}Z`,
    uuid: randomUUID,
    warn,
  });
  console.log(changed.length ? `Changed: ${changed.join(", ")}` : "Up to date.");
  process.exitCode = check && changed.length ? 1 : 0;
}
