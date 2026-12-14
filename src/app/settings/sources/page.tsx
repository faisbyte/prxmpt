import type { Metadata } from "next";

import { Section } from "../section";
import { SourcesSection } from "../sources-section";

export const metadata: Metadata = { title: "Sources" };

export default function SourcesPage() {
  return (
    <Section
      title="Sources"
      description="Each tool that has sent data. Deleting one removes its history from your track."
    >
      <SourcesSection />
    </Section>
  );
}
