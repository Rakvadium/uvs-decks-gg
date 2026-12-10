import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { generateKeyPairSync } from "node:crypto";
import { existsSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright-core";

const skillDir = path.resolve(import.meta.dirname, "..");
const repo = path.resolve(skillDir, "..", "..", "..");
const envFile = path.join(repo, ".env.local");
const isWindows = process.platform === "win32";
const generatedByConvex = ["convex/tsconfig.json"];

type State = {
  port: number;
  baseUrl: string;
  convexUrl: string;
  convexPid: number;
  nextPid: number;
  head: string;
  startedAt: string;
  generated: string[];
};

type Flags = Record<string, string | true>;

function parseArgs(argv: string[]): { positional: string[]; flags: Flags } {
  const positional: string[] = [];
  const flags: Flags = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith("--")) {
      positional.push(arg);
      continue;
    }
    const [key, inline] = arg.slice(2).split("=", 2);
    if (inline !== undefined) flags[key] = inline;
    else if (argv[i + 1] !== undefined && !argv[i + 1].startsWith("--")) flags[key] = argv[++i];
    else flags[key] = true;
  }
  return { positional, flags };
}

function fail(message: string, code = 1): never {
  console.error(`result: not-ok\nreason: ${message}`);
  process.exit(code);
}

function portOf(flags: Flags): number {
  const raw = flags.port ?? process.env.UVS_VERIFY_PORT ?? "8190";
  const port = Number(raw);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) fail(`invalid port ${raw}`, 2);
  return port;
}

const stateDir = (port: number) => path.join(tmpdir(), "uvs-verify", String(port));
const statePath = (port: number) => path.join(stateDir(port), "state.json");

function readState(port: number): State | null {
  return existsSync(statePath(port)) ? (JSON.parse(readFileSync(statePath(port), "utf8")) as State) : null;
}

function envValue(name: string): string | null {
  if (!existsSync(envFile)) return null;
  const line = readFileSync(envFile, "utf8")
    .split(/\r?\n/)
    .find((l) => l.startsWith(`${name}=`));
  return line ? line.slice(name.length + 1).replace(/\s+#.*$/, "").replace(/^["']|["']$/g, "").trim() : null;
}

function git(args: string[]): string {
  return spawnSync("git", args, { cwd: repo, encoding: "utf8" }).stdout.trim();
}

function guardDeployment(): void {
  const deployment = envValue("CONVEX_DEPLOYMENT");
  if (process.env.CONVEX_DEPLOYMENT && process.env.CONVEX_DEPLOYMENT !== deployment) {
    fail("CONVEX_DEPLOYMENT is set in this shell; unset it so nothing can reach a cloud deployment");
  }
  if (deployment && !deployment.startsWith("anonymous:")) {
    fail(`.env.local targets ${deployment.split(":")[0]}:, not an anonymous local backend; move it aside before verifying`);
  }
}

function childEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env, CONVEX_AGENT_MODE: "anonymous", NEXT_TELEMETRY_DISABLED: "1", BROWSER: "none" };
  delete env.CONVEX_DEPLOYMENT;
  return env;
}

function convexCli(args: string[], input?: string) {
  const result = spawnSync(process.execPath, ["x", "convex", ...args], {
    cwd: repo,
    input,
    encoding: "utf8",
    env: childEnv(),
  });
  if (result.status !== 0) fail(`convex ${args.slice(0, 2).join(" ")} failed: ${result.stderr || result.stdout}`);
  return result.stdout;
}

function detached(args: string[], log: string, env: NodeJS.ProcessEnv): ChildProcess {
  const fd = openSync(log, "a");
  const child = spawn(process.execPath, args, {
    cwd: repo,
    detached: true,
    windowsHide: true,
    stdio: ["ignore", fd, fd],
    env,
  });
  child.unref();
  return child;
}

function killTree(pid: number): void {
  if (!pid) return;
  if (isWindows) {
    spawnSync("taskkill", ["/pid", String(pid), "/T", "/F"], { stdio: "ignore" });
    return;
  }
  try {
    process.kill(-pid, "SIGTERM");
  } catch {
    return;
  }
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) {
    try {
      process.kill(-pid, 0);
    } catch {
      return;
    }
    spawnSync("sleep", ["0.2"]);
  }
  try {
    process.kill(-pid, "SIGKILL");
  } catch {
    return;
  }
}

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

async function httpStatus(url: string): Promise<number> {
  try {
    const res = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(60000) });
    return res.status;
  } catch {
    return 0;
  }
}

async function waitFor(what: string, timeoutMs: number, check: () => Promise<boolean> | boolean, log?: string): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await check()) return;
    await new Promise((r) => setTimeout(r, 1000));
  }
  const tail = log && existsSync(log) ? readFileSync(log, "utf8").split(/\r?\n/).slice(-30).join("\n") : "";
  throw new Error(`timed out after ${timeoutMs} ms waiting for ${what}${tail ? `\n--- ${log}\n${tail}` : ""}`);
}

function ensureAuthEnv(baseUrl: string): void {
  const names = new Set(
    convexCli(["env", "list"])
      .split(/\r?\n/)
      .map((l) => l.split("=")[0]),
  );
  if (!names.has("JWT_PRIVATE_KEY") || !names.has("JWKS")) {
    const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const pem = privateKey.export({ type: "pkcs8", format: "pem" }).toString().trimEnd().replace(/\n/g, " ");
    const jwk = publicKey.export({ format: "jwk" });
    convexCli(["env", "set", "JWT_PRIVATE_KEY"], pem);
    convexCli(["env", "set", "JWKS"], JSON.stringify({ keys: [{ use: "sig", ...jwk }] }));
  }
  convexCli(["env", "set", "SITE_URL", baseUrl]);
}

async function launch(flags: Flags): Promise<void> {
  const port = portOf(flags);
  guardDeployment();
  const existing = readState(port);
  if (existing && (alive(existing.convexPid) || alive(existing.nextPid))) {
    fail(`an instance is already running on port ${port}; run doctor or cleanup`);
  }
  if ((await httpStatus(`http://127.0.0.1:${port}/`)) !== 0) fail(`port ${port} is already in use`);
  if (!existsSync(path.join(repo, "node_modules", "next", "package.json"))) fail("dependencies are missing; run bun install");

  const dir = stateDir(port);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const baseUrl = `http://localhost:${port}`;
  const env = childEnv();
  const convexLog = path.join(dir, "convex.log");
  const nextLog = path.join(dir, "next.log");
  const state: State = { port, baseUrl, convexUrl: "", convexPid: 0, nextPid: 0, head: git(["rev-parse", "HEAD"]), startedAt: new Date().toISOString(), generated: generatedByConvex.filter((f) => !existsSync(path.join(repo, f))) };

  try {
    state.convexPid = detached(["x", "convex", "dev", "--tail-logs", "disable"], convexLog, env).pid ?? 0;
    writeFileSync(statePath(port), JSON.stringify(state, null, 2));
    await waitFor("Convex functions ready", 300000, () => existsSync(convexLog) && /Convex functions ready/.test(readFileSync(convexLog, "utf8")), convexLog);
    state.convexUrl = envValue("NEXT_PUBLIC_CONVEX_URL") ?? "";
    if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(state.convexUrl)) throw new Error(`NEXT_PUBLIC_CONVEX_URL is not a loopback URL: ${state.convexUrl}`);
    console.log(`convex: ${envValue("CONVEX_DEPLOYMENT")} at ${state.convexUrl}`);
    ensureAuthEnv(baseUrl);
    console.log("auth env: JWT_PRIVATE_KEY, JWKS, SITE_URL set on the anonymous deployment");

    state.nextPid = detached(["x", "next", "dev", "-p", String(port)], nextLog, env).pid ?? 0;
    writeFileSync(statePath(port), JSON.stringify(state, null, 2));
    await waitFor(`${baseUrl}/sign-up`, 300000, async () => (await httpStatus(`${baseUrl}/sign-up`)) === 200, nextLog);
  } catch (error) {
    killTree(state.nextPid);
    killTree(state.convexPid);
    removeGenerated(state);
    rmSync(dir, { recursive: true, force: true });
    fail(error instanceof Error ? error.message : String(error));
  }
  console.log(`result: ok\nbase: ${baseUrl}\nstate: ${dir}`);
}

async function doctor(flags: Flags): Promise<void> {
  const port = portOf(flags);
  const state = readState(port);
  if (!state) fail(`no instance on port ${port}; run launch`);
  const problems: string[] = [];
  if (!alive(state.convexPid)) problems.push(`convex dev pid ${state.convexPid} is gone`);
  if (!alive(state.nextPid)) problems.push(`next dev pid ${state.nextPid} is gone`);
  if ((await httpStatus(`${state.convexUrl}/version`)) !== 200) problems.push(`${state.convexUrl}/version is not 200`);
  if ((await httpStatus(`${state.baseUrl}/sign-up`)) !== 200) problems.push(`${state.baseUrl}/sign-up is not 200`);
  const head = git(["rev-parse", "HEAD"]);
  if (head !== state.head) problems.push(`HEAD moved from ${state.head} to ${head} after launch`);
  if (problems.length) fail(`${problems.join("; ")}\nrecovery: cleanup, then launch`);
  console.log(`result: ok\nbase: ${state.baseUrl}\nconvex: ${state.convexUrl}\nhead: ${head}`);
}

function removeGenerated(state: State): void {
  for (const file of state.generated ?? []) {
    if (git(["ls-files", "--", file]) === "") rmSync(path.join(repo, file), { force: true });
  }
}

function cleanup(flags: Flags): void {
  const port = portOf(flags);
  const state = readState(port);
  if (!state) {
    console.log("result: no-instance");
    return;
  }
  killTree(state.nextPid);
  killTree(state.convexPid);
  removeGenerated(state);
  rmSync(stateDir(port), { recursive: true, force: true });
  console.log(`result: ok\nstopped: next ${state.nextPid}, convex ${state.convexPid}`);
}

function chromePath(): string | undefined {
  const candidates = [
    process.env.UVS_VERIFY_CHROME,
    process.env.CHROME,
    process.env.CHROME_PATH,
    ...(isWindows
      ? [process.env.PROGRAMFILES, process.env["PROGRAMFILES(X86)"], process.env.LOCALAPPDATA]
          .filter(Boolean)
          .map((root) => path.join(root!, "Google", "Chrome", "Application", "chrome.exe"))
      : process.platform === "darwin"
        ? ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"]
        : ["/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium", "/usr/bin/chromium-browser"]),
  ];
  return candidates.find((c): c is string => !!c && existsSync(c));
}

export type DriveContext = {
  page: Page;
  context: BrowserContext;
  baseUrl: string;
  evidence: string;
  log: (line: string) => void;
  shot: (name: string) => Promise<void>;
};

async function drive(positional: string[], flags: Flags): Promise<void> {
  const port = portOf(flags);
  const state = readState(port);
  if (!state) fail(`no instance on port ${port}; run launch`);
  const target = positional[0];
  if (!target) fail("usage: drive <journey name or script path>", 2);
  const builtIn = path.join(skillDir, "journeys", `${target}.ts`);
  const script = existsSync(builtIn) ? builtIn : path.resolve(process.cwd(), target);
  if (!existsSync(script)) fail(`no journey ${target} and no file ${script}`, 2);
  const name = path.basename(script).replace(/\.[^.]+$/, "");
  const evidence = path.resolve(String(flags.evidence ?? process.env.UVS_VERIFY_EVIDENCE ?? path.join(skillDir, "artifacts")), name);
  mkdirSync(evidence, { recursive: true });
  const transcript: string[] = [];
  const log = (line: string) => {
    transcript.push(line);
    console.log(line);
  };

  const executablePath = chromePath();
  if (!executablePath) fail("Chrome not found; set UVS_VERIFY_CHROME");
  const browser: Browser = await chromium.launch({ executablePath, headless: flags.headed !== true });
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  const consoleErrors: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") consoleErrors.push(m.text());
  });
  page.on("pageerror", (e) => consoleErrors.push(`pageerror: ${e.message}`));
  let shots = 0;
  const shot = async (label: string) => {
    const file = path.join(evidence, `${String(++shots).padStart(2, "0")}-${label}.png`);
    await page.screenshot({ path: file, fullPage: false });
    writeFileSync(`${file}.aria.txt`, `url: ${page.url()}\ntitle: ${await page.title()}\nhead: ${state.head}\n\n${await page.locator("body").ariaSnapshot()}\n`);
    log(`screenshot: ${path.relative(repo, file)}`);
  };

  log(`journey: ${name}\nbase: ${state.baseUrl}\nhead: ${state.head}`);
  let failure: unknown;
  try {
    const mod = (await import(pathToFileURL(script).href)) as { default: (ctx: DriveContext) => Promise<void> };
    await mod.default({ page, context, baseUrl: state.baseUrl, evidence, log, shot });
  } catch (error) {
    failure = error;
    await shot("failure").catch(() => undefined);
  } finally {
    await browser.close();
  }
  for (const e of consoleErrors) log(`console error: ${e.split("\n")[0]}`);
  const lines = failure instanceof Error ? failure.message.replace(/\u001b\[[0-9;]*m/g, "").split("\n").map((l) => l.trim()) : [String(failure)];
  const reason = [lines[0], lines.find((l) => l.includes("waiting for"))].filter(Boolean).join(" | ");
  const verdict = failure ? `result: fail\nreason: ${reason}` : "result: pass";
  log(verdict);
  writeFileSync(path.join(evidence, "transcript.txt"), `${transcript.join("\n")}\n`);
  process.exit(failure ? 1 : 0);
}

const { positional, flags } = parseArgs(process.argv.slice(2));
const command = positional.shift();
if (command === "launch") await launch(flags);
else if (command === "doctor") await doctor(flags);
else if (command === "cleanup") cleanup(flags);
else if (command === "drive") await drive(positional, flags);
else fail("usage: bun .agents/skills/verify-uvs-decks-gg/scripts/verify.ts <launch|doctor|drive|cleanup> [--port N]", 2);
