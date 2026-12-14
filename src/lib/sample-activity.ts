import { addDays, type IsoDate } from "./dates";

/**
 * Deterministic example data for the landing page preview: busier on
 * weekdays, a quieter stretch earlier in the year. Clearly labelled as an
 * example where it is shown.
 */
export function sampleDays(today: IsoDate) {
  let seed = 11;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const days = [];
  for (let i = 364; i >= 0; i--) {
    const date = addDays(today, -i);
    const weekend = [0, 6].includes(new Date(`${date}T00:00:00Z`).getUTCDay());
    const chance = (weekend ? 0.2 : 0.75) * (i > 220 ? 0.45 : 1);
    const r = random();
    if (r > chance) continue;
    const level =
      1 + Math.min(3, Math.floor(random() * 4 * (i > 220 ? 0.7 : 1)));
    const prompts = 4 + Math.round(random() * 30 * level);
    days.push({
      date,
      level,
      points: prompts,
      sources: [
        {
          kind: "claude_code",
          label: "Claude Code",
          prompts,
          sessions: level,
          activeMinutes: 20 * level + Math.round(random() * 40),
          toolCalls: Math.round(prompts * 6 * random()),
        },
      ],
    });
  }
  return days;
}
