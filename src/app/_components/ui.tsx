import Link from "next/link";

/** The mark: a slice of Track, you above the line and agents below. */
export function Mark({ className = "size-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" className={className} aria-hidden>
      <path
        d="M3 4h2v5H3zM7 1h2v8H7zM11 5h2v4h-2zM15 3h2v6h-2z"
        className="fill-you"
      />
      <path
        d="M3 11h2v3H3zM7 11h2v6H7zM11 11h2v8h-2zM15 11h2v2h-2z"
        className="fill-agents"
      />
    </svg>
  );
}

export const navLink =
  "inline-flex h-9 items-center rounded-lg px-3 text-sm text-ink-2 transition-colors duration-150 ease-out hover:bg-raised hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

/** Top bar shared by every page. `children` are the nav links on the right. */
export function SiteHeader({ children }: { children?: React.ReactNode }) {
  return (
    <header className="border-b border-line">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link
          href="/"
          className="-mx-1 inline-flex items-center gap-2 rounded-md px-1 text-lg font-semibold wide focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          <Mark />
          prxmpt
        </Link>
        <nav aria-label="Main" className="-mr-3 flex items-center gap-1">
          {children}
        </nav>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="mt-24 border-t border-line">
      <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-8 text-sm text-ink-3 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <p>
          Activity on prxmpt is self-reported by each person&apos;s own tools.
        </p>
        <nav aria-label="Footer" className="-ml-3 flex gap-1 sm:-mr-3 sm:ml-0">
          <Link href="/privacy" className={navLink}>
            Privacy
          </Link>
          <Link href="/#scoring" className={navLink}>
            How scoring works
          </Link>
        </nav>
      </div>
    </footer>
  );
}

/** Page body: one column, left-aligned, with the shared side padding. */
export function Page({
  children,
  narrow = false,
}: {
  children: React.ReactNode;
  narrow?: boolean;
}) {
  return (
    <main
      id="main"
      className={`mx-auto px-4 pt-10 sm:px-6 sm:pt-14 ${narrow ? "max-w-xl" : "max-w-6xl"}`}
    >
      {children}
    </main>
  );
}

const control =
  "inline-flex h-10 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg px-4 text-sm font-medium transition-colors duration-150 ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-50";

export const buttonPrimary = `${control} bg-ink text-card hover:bg-ink/85`;

export const buttonSecondary = `${control} border border-line-strong bg-card text-ink hover:bg-raised`;

export const buttonQuiet =
  "inline-flex h-8 shrink-0 items-center rounded-md px-3 text-xs font-medium text-ink-2 transition-colors duration-150 ease-out hover:bg-raised hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-50";

export const input =
  "h-10 w-full rounded-lg border border-line-strong bg-card px-3 text-sm text-ink placeholder:text-ink-3 focus-visible:border-accent focus-visible:outline-2 focus-visible:outline-accent/30";

/** A page title with an optional line under it. */
export function PageTitle({
  children,
  lead,
}: {
  children: React.ReactNode;
  lead?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3">
      <h1 className="text-3xl font-semibold tracking-tight wide sm:text-4xl">
        {children}
      </h1>
      {lead && <p className="max-w-2xl text-ink-2">{lead}</p>}
    </div>
  );
}
