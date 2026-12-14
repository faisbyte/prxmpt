"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const PAGES = [
  { href: "/settings", label: "Setup" },
  { href: "/settings/tokens", label: "Tokens" },
  { href: "/settings/sources", label: "Sources" },
];

export function SettingsNavLinks({ pathname }: { pathname: string }) {
  return (
    <nav
      aria-label="Settings"
      className="-mx-4 overflow-x-auto px-4 md:mx-0 md:px-0"
    >
      <ul className="flex gap-1 border-b border-line pb-2 md:flex-col md:border-0 md:pb-0">
        {PAGES.map(({ href, label }) => {
          const current = pathname === href;
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={current ? "page" : undefined}
                className={`flex h-9 items-center rounded-lg px-3 text-sm whitespace-nowrap transition-colors duration-150 ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                  current
                    ? "bg-card font-medium text-ink shadow-[inset_0_0_0_1px_var(--color-line)]"
                    : "text-ink-2 hover:bg-raised hover:text-ink"
                }`}
              >
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export function SettingsNav() {
  return <SettingsNavLinks pathname={usePathname()} />;
}
