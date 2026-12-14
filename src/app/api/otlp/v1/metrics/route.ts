import { handleOtlp } from "~/server/ingest/http";

export function POST(req: Request) {
  return handleOtlp(req, "metrics");
}
