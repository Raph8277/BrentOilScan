import { NextResponse } from "next/server";
import { queryHistory } from "@/lib/history-store";
import type { ChartPeriod } from "@/lib/types";

export const dynamic = "force-dynamic";

const PERIOD_MS: Record<ChartPeriod, number> = {
  "5m": 5 * 60 * 1000,
  "15m": 15 * 60 * 1000,
  "1h": 60 * 60 * 1000,
  "1d": 24 * 60 * 60 * 1000
};

function parsePeriod(raw: string | null): ChartPeriod {
  if (raw === "5m" || raw === "15m" || raw === "1h" || raw === "1d") {
    return raw;
  }

  return "1h";
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const period = parsePeriod(searchParams.get("period"));
  const points = queryHistory(PERIOD_MS[period]);

  return NextResponse.json(points, {
    headers: { "Cache-Control": "no-store, max-age=0" }
  });
}
