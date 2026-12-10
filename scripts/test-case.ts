import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const PASSED = 0;
const FAILED = 10;
const NO_MATCH = 11;
const SETUP = 12;

type Status = "passed" | "failed" | "skipped";
type Case = { file: string; name: string; leaf: string; status: Status };

const root = path.resolve(import.meta.dirname, "..");
const [mode, file, name] = process.argv.slice(2);
if (!["only", "except"].includes(mode ?? "") || !file || !name) {
  console.error("usage: bun scripts/test-case.ts <only|except> <test file> <exact test name>");
  process.exit(SETUP);
}

const normalize = (p: string) => path.relative(root, path.resolve(root, p)).split(path.sep).join("/");
const target = normalize(file);
if (!existsSync(path.join(root, target))) {
  console.error(`setup error: ${target} does not exist`);
  process.exit(SETUP);
}

const decode = (s: string) =>
  s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#10;/g, "\n").replace(/&amp;/g, "&");

function parseJunit(xml: string): Case[] {
  const cases: Case[] = [];
  const suites: { name: string; file?: string }[] = [];
  let open: Case | undefined;
  for (const match of xml.matchAll(/<(\/?)(testsuites|testsuite|testcase|failure|error|skipped)\b([^>]*?)(\/?)>/g)) {
    const [, closing, tag, rawAttrs, selfClosing] = match;
    const attrs = Object.fromEntries([...rawAttrs.matchAll(/(\w+)="([^"]*)"/g)].map(([, k, v]) => [k, decode(v)]));
    if (tag === "testsuite") {
      if (closing) suites.pop();
      else if (!selfClosing) suites.push({ name: attrs.name ?? "", file: attrs.file });
    } else if (tag === "testcase") {
      if (closing) {
        open = undefined;
        continue;
      }
      const scope = suites.slice(1).map((s) => s.name);
      const entry: Case = {
        file: normalize(attrs.file ?? suites[0]?.file ?? ""),
        name: [...scope, attrs.name ?? ""].join(" > "),
        leaf: attrs.name ?? "",
        status: "passed",
      };
      cases.push(entry);
      open = selfClosing ? undefined : entry;
    } else if (open && !closing) {
      if (tag === "skipped") open.status = "skipped";
      else open.status = "failed";
    }
  }
  return cases;
}

const workDir = mkdtempSync(path.join(tmpdir(), "test-case-"));
const report = path.join(workDir, "junit.xml");
const args = ["test", "--reporter=junit", `--reporter-outfile=${report}`];
if (mode === "only") args.push(`./${target}`);
const result = spawnSync(process.execPath, args, { cwd: root, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
const output = `${result.stdout ?? ""}${result.stderr ?? ""}`;
let xml = "";
try {
  xml = existsSync(report) ? readFileSync(report, "utf8") : "";
} finally {
  rmSync(workDir, { recursive: true, force: true });
}

const errorCount = Number(/^\s*(\d+) errors?\s*$/m.exec(output)?.[1] ?? 0);
if (result.error || !xml || errorCount > 0 || /Unhandled error between tests/.test(output)) {
  process.stderr.write(output);
  const reason = result.error?.message ?? (xml || errorCount > 0 ? "unhandled error while loading or running tests" : "bun test wrote no report");
  console.error(`setup error: ${reason}`);
  process.exit(SETUP);
}

const cases = parseJunit(xml);
const inFile = cases.filter((c) => c.file === target);
const exact = inFile.filter((c) => c.name === name);
const matches = exact.length > 0 ? exact : inFile.filter((c) => c.leaf === name);
if (matches.length !== 1 || (mode === "only" && matches[0].status === "skipped")) {
  console.error(`expected exactly one runnable case named "${name}" in ${target}, found ${matches.length}`);
  process.exit(NO_MATCH);
}

const relevant = mode === "only" ? matches : cases.filter((c) => c !== matches[0]);
const failed = relevant.filter((c) => c.status === "failed");
for (const c of failed) console.error(`failed: ${c.file} > ${c.name}`);
console.log(`${mode} ${target} > ${matches[0].name}: ${relevant.length - failed.length} passed or skipped, ${failed.length} failed`);
process.exit(failed.length === 0 ? PASSED : FAILED);
