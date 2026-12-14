"use client";

import { useState } from "react";

import { CopyButton } from "./copy-button";

/** A copyable code block, optionally with tabs for alternative versions. */
export function CodeBlock({
  variants,
  testId,
}: {
  variants: { label: string; code: string }[];
  testId?: string;
}) {
  const [index, setIndex] = useState(0);
  const current = variants[index]!;
  return (
    <div className="overflow-hidden rounded-xl border border-line bg-raised">
      <div className="flex items-center justify-between gap-2 border-b border-line px-2 py-2">
        {variants.length > 1 ? (
          <div role="tablist" className="flex min-w-0 gap-1 overflow-x-auto">
            {variants.map((v, i) => (
              <button
                key={v.label}
                type="button"
                role="tab"
                aria-selected={i === index}
                onClick={() => setIndex(i)}
                className={`h-8 rounded-md px-3 font-mono text-xs whitespace-nowrap transition-colors duration-150 ease-out ${
                  i === index
                    ? "bg-card text-ink shadow-[0_1px_2px_rgba(0,0,0,0.05)]"
                    : "text-ink-2 hover:text-ink"
                }`}
              >
                {v.label}
              </button>
            ))}
          </div>
        ) : (
          <span className="px-2 font-mono text-xs text-ink-3">
            {current.label}
          </span>
        )}
        <CopyButton text={current.code} />
      </div>
      <pre
        data-testid={testId}
        className="overflow-x-auto p-4 font-mono text-xs leading-5 text-ink"
      >
        {current.code}
      </pre>
    </div>
  );
}
