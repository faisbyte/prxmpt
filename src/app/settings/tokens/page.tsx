import type { Metadata } from "next";

import { Section } from "../section";
import { CreateToken, TokenList } from "../tokens-section";

export const metadata: Metadata = { title: "Tokens" };

export default function TokensPage() {
  return (
    <Section
      title="Tokens"
      description="Each machine that sends data uses a token. Only a hash is stored, so a token is shown once, when you create it."
    >
      <div className="flex flex-col gap-8">
        <CreateToken />
        <TokenList />
      </div>
    </Section>
  );
}
