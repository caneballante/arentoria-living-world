"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/campaign", label: "Campaign" },
  { href: "/", label: "Sandbox" },
  { href: "/compare", label: "Compare strategies" },
  { href: "/world", label: "Canon & assumptions" },
];

export function Nav() {
  const path = usePathname();
  return (
    <nav className="nav" aria-label="Main">
      {LINKS.map((l) => (
        <Link key={l.href} href={l.href} aria-current={path === l.href || (l.href !== "/" && path.startsWith(`${l.href}/`)) ? "page" : undefined}>
          {l.label}
        </Link>
      ))}
      {/* A standalone page (not part of the app's layout), so a plain link. */}
      <a href="/handout" target="_blank" rel="noopener">
        Player handout
      </a>
    </nav>
  );
}
