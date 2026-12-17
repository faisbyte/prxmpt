/** A titled block on a settings page. */
export function Section({
  id,
  title,
  description,
  children,
}: {
  id?: string;
  title: string;
  description?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section
      id={id}
      aria-labelledby={id ? `${id}-title` : undefined}
      className="scroll-mt-8 border-b border-line pb-10 not-first:pt-10 last:border-0"
    >
      <h2
        id={id ? `${id}-title` : undefined}
        className="text-xl font-semibold tracking-tight"
      >
        {title}
      </h2>
      {description && (
        <p className="mt-2 max-w-2xl text-sm text-ink-2">{description}</p>
      )}
      <div className="mt-6">{children}</div>
    </section>
  );
}
