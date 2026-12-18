import "server-only";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);

/**
 * First page of a PDF as a PNG, rendered by poppler's `pdftoppm` (package poppler-utils
 * on the VDS). Phones do not show a PDF inside a page — Android downloads it, iOS shows
 * a blank or first-page stub — so the signing page displays this image of the exact
 * document being signed. Returns null when the renderer is not installed.
 */
export async function renderPdfFirstPage(pdf: Buffer, dpi = 120): Promise<Buffer | null> {
  const dir = await mkdtemp(path.join(tmpdir(), "rma-pdf-"));
  try {
    await writeFile(path.join(dir, "in.pdf"), pdf, { mode: 0o600 });
    await run("pdftoppm", ["-png", "-r", String(dpi), "-f", "1", "-l", "1", "-singlefile", path.join(dir, "in.pdf"), path.join(dir, "page")], { timeout: 20_000 });
    return await readFile(path.join(dir, "page.png"));
  } catch {
    return null;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
