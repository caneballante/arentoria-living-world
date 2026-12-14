import { buildLogSheet, renderLogSheet } from "@/views/log-sheet";
import { arentoria } from "@/world";

/** The party's monthly log sheet, to print and fill in at the table. */
export function GET() {
  const html = renderLogSheet(buildLogSheet(arentoria), { standalone: true, appLinks: true });
  return new Response(html, { headers: { "content-type": "text/html; charset=utf-8" } });
}
