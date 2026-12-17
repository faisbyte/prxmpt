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
  const code = (
    <pre
      data-testid={testId}
      tabIndex={0}
      className="min-w-0 flex-1 overflow-x-auto p-4 font-mono text-sm leading-5 text-ink focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
    >
      {current.code}
    </pre>
  );
  if (variants.length === 1 && !current.code.includes("\n")) {
    return (
      <div className="flex items-center bg-raised">
        {code}
        <CopyButton text={current.code} />
      </div>
    );
  }
  return (
    <div className="bg-raised">
      <div className="flex items-center justify-between gap-2 border-b border-line pl-4">
        {variants.length > 1 ? (
          <div role="tablist" className="flex min-w-0 gap-5 overflow-x-auto">
            {variants.map((v, i) => (
              <button
                key={v.label}
                type="button"
                role="tab"
                aria-selected={i === index}
                onClick={() => setIndex(i)}
                className={`h-11 cursor-pointer text-sm whitespace-nowrap underline-offset-4 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent ${
                  i === index
                    ? "font-semibold text-ink underline"
                    : "text-ink-2 hover:text-ink"
                }`}
              >
                {v.label}
              </button>
            ))}
          </div>
        ) : (
          <span className="text-sm text-ink-2">{current.label}</span>
        )}
        <CopyButton text={current.code} />
      </div>
      {code}
    </div>
  );
}
