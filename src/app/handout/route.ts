import { buildDistrictHandout, renderDistrictHandout } from "@/views/handout";
import { arentoria } from "@/world";

/** The players' district handout: a standalone page to print or pass round. */
export function GET() {
  const html = renderDistrictHandout(buildDistrictHandout(arentoria), { standalone: true, printButton: true });
  return new Response(html, { headers: { "content-type": "text/html; charset=utf-8" } });
}
