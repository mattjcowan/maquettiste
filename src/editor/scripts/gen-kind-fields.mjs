#!/usr/bin/env node
// Writes src/bulk/kindFields.json: for each element kind, the top-level members of its schema (schemas/v1/<kind>.json) that hold
// one plain value (text, a number, yes or no, one of a fixed list, or a reference by id), in the schema's x-order, and whether the
// kind has tags, stereotypes and a category. The panel for many selected elements (bulk-editing-design.md) offers the fields
// every selected kind has. id, kind, name, package and $schema are never offered (name and package have their own actions; a
// custom element's type is its kind). The output is committed; `--check` exits 1 when it differs from what the schemas say.
import fs from "node:fs";
import path from "node:path";
import { editorRoot, repoRoot } from "./paths.mjs";

const folder = path.join(repoRoot, "schemas/v1");
const output = path.join(editorRoot, "src/bulk/kindFields.json");
const read = (name) => JSON.parse(fs.readFileSync(path.join(folder, name), "utf8"));
const common = read("common.json").$defs;
const SKIPPED = new Set(["$schema", "kind", "id", "name", "package"]);

/** The plain-value shape of a member, or null when it holds an object, a list, or a mix. */
function shapeOf(property) {
  let p = property;
  let ref = null;
  if (typeof p.$ref === "string") {
    const [file, pointer] = p.$ref.split("#");
    if (file && file !== "common.json") return null;
    ref = pointer.split("/").pop();
    p = { ...common[ref], ...Object.fromEntries(Object.entries(p).filter(([k]) => k !== "$ref")) };
  }
  if (ref === "id") return { type: "ref" };
  if (Array.isArray(p.enum) && p.enum.every((v) => typeof v === "string")) return { type: "choice", values: p.enum };
  if (Array.isArray(p.oneOf) && p.oneOf.some((o) => o.type === "string") && ref === "description") return { type: "text" };
  if (p.type === "string") return { type: "text" };
  if (p.type === "boolean") return { type: "boolean" };
  if (p.type === "number" || p.type === "integer") return { type: "number" };
  return null;
}

const kinds = {};
for (const file of fs.readdirSync(folder).sort()) {
  if (!file.endsWith(".json")) continue;
  const schema = read(file);
  const kind = schema.properties?.kind?.const;
  if (typeof kind !== "string") continue;
  const order = Array.isArray(schema["x-order"]) ? schema["x-order"] : Object.keys(schema.properties);
  const names = [
    ...order.filter((n) => n in schema.properties),
    ...Object.keys(schema.properties)
      .filter((n) => !order.includes(n))
      .sort(),
  ];
  const fields = [];
  for (const name of names) {
    if (SKIPPED.has(name) || (kind === "custom" && name === "type") || name === "tags" || name === "stereotypes") continue;
    const shape = shapeOf(schema.properties[name]);
    if (shape) fields.push({ name, ...shape });
  }
  kinds[kind] = { tags: "tags" in schema.properties, stereotypes: "stereotypes" in schema.properties, fields };
}
const sorted = Object.fromEntries(
  Object.keys(kinds)
    .sort()
    .map((k) => [k, kinds[k]]),
);
const text = JSON.stringify(sorted, null, 2) + "\n";
if (process.argv.includes("--check")) {
  const current = fs.existsSync(output) ? fs.readFileSync(output, "utf8") : "";
  if (current !== text) {
    console.error("src/bulk/kindFields.json is out of date with schemas/v1. Run `npm run gen` and commit the result.");
    process.exit(1);
  }
  console.log("src/bulk/kindFields.json is up to date.");
} else {
  fs.mkdirSync(path.dirname(output), { recursive: true });
  fs.writeFileSync(output, text);
  console.log(`Wrote ${output}`);
}
