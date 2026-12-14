/**
 * Shared look for the printed player pages (district handout, monthly log sheet): white
 * paper, warm black ink, pie-crust amber, Grenze Gotisch over Alegreya Sans. Pure strings,
 * so the same page can be served by the app or saved as a file.
 */

export const esc = (s: string | number) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const FONTS =
  '<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="https://fonts.googleapis.com/css2?family=Alegreya+Sans:ital,wght@0,400;0,500;0,700;0,800;1,400&family=Grenze+Gotisch:wght@600&display=swap" rel="stylesheet">';

const BASE_CSS = `:root{color-scheme:light dark;--bg:light-dark(#ffffff,#16130f);--ink:light-dark(#1f1a15,#f1ebe2);--muted:light-dark(#62584e,#b3a89a);--rule:light-dark(#ddd4c8,#3d352d);--soft:light-dark(#f7f1e8,#211c17);--crust:light-dark(#b8661c,#e39a4f)}
:root[data-theme=light]{color-scheme:light}
:root[data-theme=dark]{color-scheme:dark}
*{box-sizing:border-box;min-width:0}
html{-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.45 "Alegreya Sans",system-ui,sans-serif;overflow-x:clip}
.sheet{max-width:1120px;margin:0 auto;padding-block:clamp(24px,4vw,48px);padding-left:max(5vw,16px,env(safe-area-inset-left,0px));padding-right:max(5vw,16px,env(safe-area-inset-right,0px))}
.sheet+.sheet{border-top:1px solid var(--rule)}
h1,h3{font-family:"Grenze Gotisch",Georgia,serif;font-weight:600;letter-spacing:-.01em;line-height:1.05;margin:0}
h1{font-size:clamp(40px,6vw,56px)}
h2{font-size:22px;line-height:1.15;margin:0 0 8px;font-weight:800}
p{margin:0}
.scroll{overflow-x:auto}
.actions{display:flex;flex-wrap:wrap;gap:12px 20px;align-items:center;margin-top:16px}
.actions a{color:var(--ink);font-weight:700}
.print{font:inherit;font-weight:700;padding:8px 16px;border:1.5px solid var(--ink);border-radius:4px;background:var(--bg);color:var(--ink);cursor:pointer}
@page{margin:10mm}
@media print{
:root{color-scheme:light;--bg:#fff;--ink:#1f1a15;--muted:#5a5047;--rule:#cfc5b8;--soft:#f4efe7;--crust:#b8661c}
body{font-size:9pt;line-height:1.3}
.sheet{max-width:none;padding:0}
.sheet+.sheet{border-top:0;break-before:page}
.no-print{display:none}
h1{font-size:28pt}
h2{font-size:12pt;margin-bottom:4pt}
}`;

export interface PrintPageOptions {
  /** A whole HTML document (for the app); otherwise the page's content only. */
  standalone?: boolean;
  /** Show the Print button and links to the other pages (the app only: sandboxed pages can't print). */
  appLinks?: boolean;
}

/** The app's links between the printed pages, plus a Print button. */
export function actions(opts: PrintPageOptions, links: { href: string; label: string }[]): string {
  if (!opts.appLinks) return "";
  return `<p class="actions no-print"><button class="print" type="button" onclick="window.print()">Print</button>${links.map((l) => `<a href="${esc(l.href)}">${esc(l.label)}</a>`).join("")}</p>`;
}

export function printPage(page: { title: string; search: string; plan: string; css: string; body: string }, opts: PrintPageOptions): string {
  const head = `<title>${esc(page.title)}</title>
<meta name="claude:search" content="${esc(page.search)}">
<meta name="claude:viewport-fit-sides" content="cover">
${FONTS}
<style>${page.plan}
${BASE_CSS}
${page.css}</style>`;
  const body = `<main>\n${page.body}\n</main>`;
  if (!opts.standalone) return `${head}\n${body}\n`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
${head}
</head>
<body>
${body}
</body>
</html>
`;
}
