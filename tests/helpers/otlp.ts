// Builders for OTLP/JSON payloads shaped like Claude Code's exporter output.

type Attr = { key: string; value: Record<string, unknown> };

function attr(key: string, v: string | number | boolean): Attr {
  if (typeof v === "string") return { key, value: { stringValue: v } };
  if (typeof v === "boolean") return { key, value: { boolValue: v } };
  // OTLP/JSON encodes int64 as a string.
  return Number.isInteger(v)
    ? { key, value: { intValue: String(v) } }
    : { key, value: { doubleValue: v } };
}

const attrs = (o: Record<string, string | number | boolean>) =>
  Object.entries(o).map(([k, v]) => attr(k, v));

export const RESOURCE = {
  "service.name": "claude-code",
  "service.version": "2.1.332",
  "os.type": "darwin",
  "host.arch": "arm64",
};

export type LogEvent = {
  name: string;
  timestamp: string;
  sequence: number;
  sessionId?: string;
  attributes?: Record<string, string | number | boolean>;
};

export function logsPayload(
  events: LogEvent[],
  resource: Record<string, string> = RESOURCE,
) {
  return {
    resourceLogs: [
      {
        resource: { attributes: attrs(resource) },
        scopeLogs: [
          {
            scope: {
              name: "com.anthropic.claude_code.events",
              version: "2.1.332",
            },
            logRecords: events.map((e) => ({
              timeUnixNano: String(
                BigInt(Date.parse(e.timestamp)) * 1_000_000n,
              ),
              observedTimeUnixNano: String(
                BigInt(Date.parse(e.timestamp)) * 1_000_000n,
              ),
              body: { stringValue: `claude_code.${e.name}` },
              attributes: attrs({
                "event.name": e.name,
                "event.timestamp": e.timestamp,
                "event.sequence": e.sequence,
                "session.id":
                  e.sessionId ?? "11111111-1111-4111-8111-111111111111",
                "user.id": "anon-abc",
                "terminal.type": "vscode",
                ...e.attributes,
              }),
            })),
          },
        ],
      },
    ],
  };
}

export type CodexEvent = {
  name: string;
  timestamp: string;
  conversationId?: string | null;
  attributes?: Record<string, string | number | boolean>;
};

/** Shaped like Codex 0.178.0: no record time, most numbers sent as strings. */
export function codexLogsPayload(
  events: CodexEvent[],
  {
    service = "codex-app-server",
    scope = "codex_otel.log_only",
  }: { service?: string; scope?: string } = {},
) {
  return {
    resourceLogs: [
      {
        resource: {
          attributes: attrs({
            "service.name": service,
            "service.version": "0.178.0",
            "host.name": "dev-machine.local",
          }),
        },
        scopeLogs: [
          {
            scope: { name: scope, version: "" },
            logRecords: events.map((e) => ({
              timeUnixNano: "0",
              observedTimeUnixNano: String(
                BigInt(Date.parse(e.timestamp)) * 1_000_000n,
              ),
              body: null,
              eventName: "event otel/src/events/session_telemetry.rs:1",
              attributes: attrs({
                "event.name": `codex.${e.name}`,
                "event.timestamp": e.timestamp,
                ...(e.conversationId === null
                  ? {}
                  : {
                      "conversation.id":
                        e.conversationId ??
                        "00000000-0000-7000-8000-000000000002",
                    }),
                originator: "codex_vscode",
                model: "gpt-5-codex",
                ...e.attributes,
              }),
            })),
          },
        ],
      },
    ],
  };
}

export type MetricPoint = {
  name: string;
  value: number;
  start: string;
  end: string;
  attributes?: Record<string, string | number | boolean>;
  temporality?: number | string;
};

export function metricsPayload(
  points: MetricPoint[],
  resource: Record<string, string> = RESOURCE,
) {
  const nanos = (iso: string) => String(BigInt(Date.parse(iso)) * 1_000_000n);
  return {
    resourceMetrics: [
      {
        resource: { attributes: attrs(resource) },
        scopeMetrics: [
          {
            scope: { name: "com.anthropic.claude_code", version: "2.1.332" },
            metrics: points.map((p) => ({
              name: p.name,
              unit: p.name.endsWith("active_time.total") ? "s" : "",
              sum: {
                aggregationTemporality: p.temporality ?? 1,
                isMonotonic: true,
                dataPoints: [
                  {
                    startTimeUnixNano: nanos(p.start),
                    timeUnixNano: nanos(p.end),
                    attributes: attrs({
                      "session.id": "11111111-1111-4111-8111-111111111111",
                      ...p.attributes,
                    }),
                    ...(Number.isInteger(p.value)
                      ? { asInt: String(p.value) }
                      : { asDouble: p.value }),
                  },
                ],
              },
            })),
          },
        ],
      },
    ],
  };
}
