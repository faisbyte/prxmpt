import Link from "next/link";

/** Top bar shared by app pages. */
export function SiteHeader({ children }: { children?: React.ReactNode }) {
  return (
    <header className="border-b border-line bg-card">
      <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-6">
        <Link href="/" className="text-base font-medium">
          AI Usage
        </Link>
        <nav className="flex items-center gap-4 text-sm text-ink-2">
          {children}
        </nav>
      </div>
    </header>
  );
}

export const buttonPrimary =
  "inline-flex h-10 shrink-0 items-center whitespace-nowrap justify-center rounded-lg bg-ink px-4 text-sm font-medium text-white transition-colors duration-150 ease-out hover:bg-ink/85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-50";

export const buttonSecondary =
  "inline-flex h-10 shrink-0 items-center whitespace-nowrap justify-center rounded-lg border border-line bg-card px-4 text-sm font-medium text-ink transition-colors duration-150 ease-out hover:bg-raised focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-50";

export const input =
  "h-10 w-full rounded-lg border border-line-strong bg-card px-3 text-sm text-ink placeholder:text-ink-3 focus-visible:border-accent focus-visible:outline-2 focus-visible:outline-accent/30";
