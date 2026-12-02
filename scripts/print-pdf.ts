/**
 * Shared by the print scripts: write a page's HTML next to its PDF and print it with
 * Microsoft Edge (headless). Page size comes from the HTML's CSS `@page` rule.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const EDGE = ["C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Microsoft/Edge/Application/msedge.exe"].find((p) => existsSync(p));

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Writes `<dir>/<name>.html`, then prints `<dir>/<name>.pdf` from it, and says how it went. */
export async function writePrintable(dir: string, name: string, html: string): Promise<void> {
  mkdirSync(dir, { recursive: true });
  const src = join(dir, `${name}.html`);
  const pdf = join(dir, `${name}.pdf`);
  writeFileSync(src, html, "utf8");
  if (!EDGE) return console.log(`  ${name}.html (no Edge found: open it in a browser and print with no margins)`);
  try {
    rmSync(pdf, { force: true });
  } catch {
    return console.log(`  ${name}.pdf is open in another program: close it and run this again`);
  }
  // Edge hands printing to a background process and returns at once: wait for the file to settle.
  execFileSync(
    EDGE,
    ["--headless=new", "--disable-gpu", "--no-pdf-header-footer", "--no-first-run", `--user-data-dir=${join(tmpdir(), `arentoria-print-edge-${name}`)}`, `--print-to-pdf=${pdf}`, pathToFileURL(src).href],
    { stdio: "ignore", timeout: 60_000 },
  );
  let last = -1;
  for (let i = 0; i < 120; i++) {
    await sleep(250);
    const size = existsSync(pdf) ? statSync(pdf).size : -1;
    if (size > 0 && size === last) return console.log(`  ${name}.pdf`);
    last = size;
  }
  console.log(`  ${name}.pdf did not appear: open ${name}.html in a browser and print it with no margins`);
}
