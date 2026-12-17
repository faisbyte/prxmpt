import Link from "next/link";

/** The mark: a slice of the year, you left of the spine and agents right. */
export function Mark({ className = "size-5" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 20 20"
      className={className}
      shapeRendering="crispEdges"
      aria-hidden
    >
      <path
        d="M3 1h6v3H3zM0 6h9v3H0zM5 11h4v3H5zM2 16h7v3H2z"
        className="fill-you"
      />
      <path
        d="M11 1h9v3h-9zM11 6h4v3h-4zM11 11h7v3h-7zM11 16h3v3h-3z"
        className="fill-agents"
      />
    </svg>
  );
}

export const navLink =
  "inline-flex h-11 items-center px-3 text-[0.9375rem] font-medium decoration-1 underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent";

/** Top bar shared by every page. `children` are the nav links on the right. */
export function SiteHeader({ children }: { children?: React.ReactNode }) {
  return (
    <header className="column flex h-16 items-center justify-between gap-4">
      <Link
        href="/"
        className="inline-flex h-11 items-center gap-2.5 text-xl font-semibold tracking-tight focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        <Mark />
        prxmpt
      </Link>
      <nav aria-label="Main" className="-mr-3 flex items-center">
        {children}
      </nav>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="column mt-24 pb-10 lg:mt-40">
      <div className="sides text-[0.9375rem]">
        <p className="max-w-sm text-ink-2">
          Activity on prxmpt is self-reported by each person&apos;s own tools.
        </p>
        <nav
          aria-label="Footer"
          className="mt-4 -ml-3 flex lg:mt-0 lg:-translate-y-3"
        >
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
    <main id="main" className="column pt-10 lg:pt-16">
      <div className={narrow ? "max-w-xl" : undefined}>{children}</div>
    </main>
  );
}

const control =
  "inline-flex h-12 shrink-0 cursor-pointer items-center justify-center gap-2 px-6 text-base font-semibold tracking-[-0.01em] whitespace-nowrap transition-colors duration-150 ease-out focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-accent disabled:opacity-50";

export const buttonPrimary = `${control} bg-ink text-page hover:bg-ink-2`;

export const buttonSecondary = `${control} bg-raised text-ink hover:bg-line`;

export const buttonQuiet =
  "inline-flex h-9 shrink-0 cursor-pointer items-center px-3 text-sm font-medium decoration-1 underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-50";

export const input =
  "h-12 w-full border border-line-strong bg-page px-3 text-base text-ink placeholder:text-ink-3 focus-visible:border-accent focus-visible:outline-2 focus-visible:outline-accent";

/** A page title with an optional line under it. */
export function PageTitle({
  children,
  lead,
}: {
  children: React.ReactNode;
  lead?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-5xl display text-balance lg:text-7xl">{children}</h1>
      {lead && <p className="max-w-2xl text-lg text-ink-2">{lead}</p>}
    </div>
  );
}
