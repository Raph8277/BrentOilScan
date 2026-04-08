import { NextResponse } from "next/server";
import { buildDashboardSnapshot } from "@/lib/dashboard";
import { recordPoint } from "@/lib/history-store";
import type { BrentSourceMode } from "@/lib/types";

export const dynamic = "force-dynamic";

function parseSourceMode(rawMode: string | null): BrentSourceMode {
  if (rawMode === "p1" || rawMode === "p2") {
    return rawMode;
  }

  return "aggregate";
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const sourceMode = parseSourceMode(searchParams.get("sourceMode"));
  const snapshot = await buildDashboardSnapshot(sourceMode);

  const p1Source = snapshot.brent.sources.find((s) => s.name === "OilPriceAPI");
  const p2Source = snapshot.brent.sources.find((s) => s.name === "API Ninjas");

  recordPoint({
    timestamp: snapshot.updatedAt,
    p1PriceUsd: p1Source?.priceUsd ?? null,
    p2PriceUsd: p2Source?.priceUsd ?? null,
    aggregatePriceUsd: snapshot.brent.aggregated.priceUsd
  });

  return NextResponse.json(snapshot, {
    headers: {
      "Cache-Control": "no-store, max-age=0"
    }
  });
}