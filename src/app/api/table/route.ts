/**
 * The board game table (DM-only): load, change and save the game, one change at a time.
 */
import { NextResponse } from "next/server";
import { z } from "zod";
import { answer, backToInvest, BoardGameError, createGame, payday, setGang, setInvest, setShowdown, startWeek, undoPayday, type BoardGameFile } from "@/boardgame/model";
import { buildTableView, tableDistricts } from "@/boardgame/view";
import { deleteBoardGame, loadBoardGame, saveBoardGame } from "@/persistence/board-files";
import { dmOnly, nowIso, world } from "@/server/campaigns";
import { DEFAULT_START_DAY } from "@/world";
import { boardGame } from "@/world/boardgame";

export const dynamic = "force-dynamic";

const Levels = z.object({ protection: z.number().int().min(0).max(3), advertising: z.number().int().min(0).max(3), quality: z.number().int().min(0).max(3), production: z.number().int().min(0).max(3) });
const Order = z.object({ district: z.string().min(1), tracks: Levels, carts: z.union([z.literal(1), z.literal(2)]) });

const Action = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("start"),
    seed: z.string().trim().max(60).default(""),
    players: z.array(z.object({ name: z.string().trim().max(40), color: z.string().trim().max(20), district: z.string().min(1) })).min(1).max(4),
  }),
  z.object({ action: z.literal("invest"), playerId: z.string().min(1), order: Order }),
  z.object({ action: z.literal("showdown"), playerId: z.string().min(1), result: z.enum(["won", "lost"]) }),
  z.object({ action: z.literal("gang"), playerId: z.string().min(1), took: z.boolean() }),
  z.object({ action: z.literal("run") }),
  z.object({ action: z.literal("back") }),
  z.object({
    action: z.literal("answer"),
    playerId: z.string().min(1),
    decisionId: z.string().min(1),
    answer: z.discriminatedUnion("kind", [z.object({ kind: z.literal("trouble"), result: z.enum(["paid", "passed", "failed", "nat20"]) }), z.object({ kind: z.literal("offer"), optionId: z.string().min(1) })]),
  }),
  z.object({ action: z.literal("payday") }),
  z.object({ action: z.literal("undo") }),
  z.object({ action: z.literal("reset") }),
]);

let queue: Promise<unknown> = Promise.resolve();
function serialized<T>(task: () => Promise<T>): Promise<T> {
  const next = queue.then(task, task);
  queue = next.catch(() => undefined);
  return next;
}

function fail(e: unknown) {
  if (e instanceof BoardGameError) return NextResponse.json({ error: e.message }, { status: 400 });
  return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
}

const respond = (g: BoardGameFile | null) =>
  NextResponse.json(g ? { exists: true, view: buildTableView(world, boardGame, g) } : { exists: false, districts: tableDistricts(world, boardGame), startingBankGp: boardGame.startingBankGp });

export async function GET(request: Request) {
  const denied = dmOnly(request);
  if (denied) return denied;
  try {
    return respond(await loadBoardGame());
  } catch (e) {
    return fail(e);
  }
}

export async function POST(request: Request) {
  const denied = dmOnly(request);
  if (denied) return denied;
  const body = Action.safeParse(await request.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Invalid request", issues: body.error.issues }, { status: 400 });
  const a = body.data;
  return serialized(async () => {
    try {
      const now = nowIso();
      if (a.action === "reset") {
        await deleteBoardGame();
        return respond(null);
      }
      if (a.action === "start") {
        const seed = a.seed || `table-${now.slice(0, 10)}-${Math.random().toString(36).slice(2, 7)}`;
        const g = createGame(world, boardGame, { players: a.players, seed, startDay: DEFAULT_START_DAY, now });
        await saveBoardGame(g);
        return respond(g);
      }
      const g = await loadBoardGame();
      if (!g) return NextResponse.json({ error: "No game yet: start one first." }, { status: 404 });
      let next: BoardGameFile;
      switch (a.action) {
        case "invest":
          next = setInvest(boardGame, g, a.playerId, a.order, now);
          break;
        case "showdown":
          next = setShowdown(world, boardGame, g, a.playerId, a.result, now);
          break;
        case "gang":
          next = setGang(boardGame, g, a.playerId, a.took, now);
          break;
        case "run":
          next = startWeek(boardGame, g, now);
          break;
        case "back":
          next = backToInvest(g, now);
          break;
        case "answer":
          next = answer(world, boardGame, g, a.playerId, a.decisionId, a.answer, now);
          break;
        case "payday":
          next = payday(world, boardGame, g, now);
          break;
        case "undo":
          next = undoPayday(g, now);
          break;
      }
      await saveBoardGame(next);
      return respond(next);
    } catch (e) {
      return fail(e);
    }
  });
}
