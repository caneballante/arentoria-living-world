/**
 * The board game's save file on the DM's own machine, next to the campaign files
 * (./campaigns/board-game.json, or ARENTORIA_CAMPAIGN_DIR). Server-side only.
 * Writes are atomic: write a temporary file, then rename.
 */
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { BoardGameFile } from "../boardgame/model";
import { campaignDir } from "./campaign-files";

const fileFor = () => join(campaignDir(), "board-game.json");

export async function loadBoardGame(): Promise<BoardGameFile | null> {
  try {
    const g = JSON.parse(await readFile(fileFor(), "utf8")) as BoardGameFile;
    if (g.format !== 1 || g.kind !== "board-game") throw new Error("campaigns/board-game.json is not a board game file this version understands.");
    return g;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw e;
  }
}

export async function saveBoardGame(g: BoardGameFile): Promise<void> {
  await mkdir(campaignDir(), { recursive: true });
  const target = fileFor();
  const tmp = `${target}.tmp-${process.pid}`;
  await writeFile(tmp, JSON.stringify(g), "utf8");
  // Windows can hold a just-written file for a moment (a virus scan, a read in flight):
  // try the rename a few times before giving up.
  for (let attempt = 1; ; attempt++) {
    try {
      return await rename(tmp, target);
    } catch (e) {
      const code = (e as NodeJS.ErrnoException).code;
      if (attempt >= 5 || !(code === "EPERM" || code === "EACCES" || code === "EBUSY")) throw e;
      await new Promise((r) => setTimeout(r, 50 * attempt));
    }
  }
}

export async function deleteBoardGame(): Promise<void> {
  await rm(fileFor(), { force: true });
}
