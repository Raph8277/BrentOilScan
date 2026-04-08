import type { BrentPrice, BrentSourceMode, BrentSourceSnapshot } from "@/lib/types";

const OIL_PRICE_ENDPOINT = "https://api.oilpriceapi.com/v1/prices/latest?by_code=BRENT_CRUDE_USD";
const API_NINJAS_ENDPOINT = "https://api.api-ninjas.com/v1/commodityprice?name=brent_crude_oil";
const FALLBACK_PRICE_USD = 69.25;

function findNumericValue(input: unknown, candidates: string[]): number | null {
  if (Array.isArray(input)) {
    for (const item of input) {
      const value = findNumericValue(item, candidates);

      if (value !== null) {
        return value;
      }
    }

    return null;
  }

  if (!input || typeof input !== "object") {
    return null;
  }

  const record = input as Record<string, unknown>;

  for (const candidate of candidates) {
    const directValue = record[candidate];

    if (typeof directValue === "number" && Number.isFinite(directValue)) {
      return directValue;
    }

    if (typeof directValue === "string") {
      const parsed = Number(directValue);

      if (Number.isFinite(parsed)) {
        return parsed;
      }
    }
  }

  for (const value of Object.values(record)) {
    const nestedValue = findNumericValue(value, candidates);

    if (nestedValue !== null) {
      return nestedValue;
    }
  }

  return null;
}

function findTimestampValue(input: unknown): string | null {
  if (Array.isArray(input)) {
    for (const item of input) {
      const value = findTimestampValue(item);

      if (value) {
        return value;
      }
    }

    return null;
  }

  if (!input || typeof input !== "object") {
    return null;
  }

  const record = input as Record<string, unknown>;
  const timestampKeys = ["updated_at", "updatedAt", "timestamp", "time", "created_at", "date"];

  for (const key of timestampKeys) {
    const rawValue = record[key];

    if (typeof rawValue === "string" && !Number.isNaN(Date.parse(rawValue))) {
      return new Date(rawValue).toISOString();
    }
  }

  for (const value of Object.values(record)) {
    const nestedValue = findTimestampValue(value);

    if (nestedValue) {
      return nestedValue;
    }
  }

  return null;
}

async function requestSource(
  sourceName: string,
  endpoint: string,
  init: RequestInit,
  tokenPresent: boolean
): Promise<{ quote: BrentPrice | null; snapshot: BrentSourceSnapshot }> {
  if (!tokenPresent) {
    return {
      quote: null,
      snapshot: {
        name: sourceName,
        status: "unconfigured",
        priceUsd: null,
        timestamp: null,
        message: "Cle API absente dans l'environnement."
      }
    };
  }

  try {
    const response = await fetch(endpoint, {
      ...init,
      next: { revalidate: 0 },
      cache: "no-store"
    });

    if (!response.ok) {
      return {
        quote: null,
        snapshot: {
          name: sourceName,
          status: "error",
          priceUsd: null,
          timestamp: null,
          message: `HTTP ${response.status}`
        }
      };
    }

    const payload = (await response.json()) as unknown;
    const priceUsd = findNumericValue(payload, ["price", "amount", "value", "latest_price", "last_price"]);

    if (priceUsd === null) {
      return {
        quote: null,
        snapshot: {
          name: sourceName,
          status: "error",
          priceUsd: null,
          timestamp: null,
          message: "Reponse recue mais structure de prix non reconnue."
        }
      };
    }

    const timestamp = findTimestampValue(payload) ?? new Date().toISOString();

    return {
      quote: {
        priceUsd,
        timestamp
      },
      snapshot: {
        name: sourceName,
        status: "live",
        priceUsd,
        timestamp,
        message: "Flux actif."
      }
    };
  } catch (error) {
    return {
      quote: null,
      snapshot: {
        name: sourceName,
        status: "error",
        priceUsd: null,
        timestamp: null,
        message: error instanceof Error ? error.message : "Erreur reseau"
      }
    };
  }
}

function getModeLabel(mode: BrentSourceMode) {
  if (mode === "p1") {
    return "P1 · OilPriceAPI";
  }

  if (mode === "p2") {
    return "P2 · API Ninjas";
  }

  return "P1 + P2 agrege";
}

export async function aggregateBrentSources(mode: BrentSourceMode = "aggregate"): Promise<{
  aggregated: BrentPrice;
  liveSourceCount: number;
  spreadUsd: number | null;
  selectedMode: BrentSourceMode;
  selectedLabel: string;
  sources: BrentSourceSnapshot[];
}> {
  const oilPriceToken = process.env.OIL_PRICE_API_TOKEN;
  const apiNinjasKey = process.env.API_NINJAS_KEY;

  const [oilPrice, apiNinjas] = await Promise.all([
    requestSource(
      "OilPriceAPI",
      OIL_PRICE_ENDPOINT,
      {
        headers: {
          Authorization: `Token ${oilPriceToken ?? ""}`,
          "X-Api-Key": oilPriceToken ?? ""
        }
      },
      Boolean(oilPriceToken)
    ),
    requestSource(
      "API Ninjas",
      API_NINJAS_ENDPOINT,
      {
        headers: {
          "X-Api-Key": apiNinjasKey ?? ""
        }
      },
      Boolean(apiNinjasKey)
    )
  ]);

  const liveQuotes = [oilPrice.quote, apiNinjas.quote].filter((quote): quote is BrentPrice => quote !== null);
  const snapshots = [oilPrice.snapshot, apiNinjas.snapshot];

  const selectedQuote =
    mode === "p1" ? oilPrice.quote : mode === "p2" ? apiNinjas.quote : null;

  if (selectedQuote !== null) {
    return {
      aggregated: selectedQuote,
      liveSourceCount: 1,
      spreadUsd: null,
      selectedMode: mode,
      selectedLabel: getModeLabel(mode),
      sources: snapshots
    };
  }

  if (mode !== "aggregate") {
    return {
      aggregated: {
        priceUsd: FALLBACK_PRICE_USD,
        timestamp: new Date().toISOString()
      },
      liveSourceCount: 0,
      spreadUsd: null,
      selectedMode: mode,
      selectedLabel: `${getModeLabel(mode)} fallback`,
      sources: [
        ...snapshots,
        {
          name: `Fallback ${mode.toUpperCase()}`,
          status: "fallback",
          priceUsd: FALLBACK_PRICE_USD,
          timestamp: new Date().toISOString(),
          message: "Source demandee indisponible, valeur de secours appliquee."
        }
      ]
    };
  }

  if (liveQuotes.length === 0) {
    return {
      aggregated: {
        priceUsd: FALLBACK_PRICE_USD,
        timestamp: new Date().toISOString()
      },
      liveSourceCount: 0,
      spreadUsd: null,
      selectedMode: mode,
      selectedLabel: getModeLabel(mode),
      sources: [
        ...snapshots,
        {
          name: "Fallback model",
          status: "fallback",
          priceUsd: FALLBACK_PRICE_USD,
          timestamp: new Date().toISOString(),
          message: "Valeur de secours utilisee tant que les cles API ne sont pas configurees."
        }
      ]
    };
  }

  const averagePrice = liveQuotes.reduce((sum, quote) => sum + quote.priceUsd, 0) / liveQuotes.length;
  const spreadUsd =
    liveQuotes.length > 1
      ? Math.max(...liveQuotes.map((quote) => quote.priceUsd)) - Math.min(...liveQuotes.map((quote) => quote.priceUsd))
      : null;

  return {
    aggregated: {
      priceUsd: Number(averagePrice.toFixed(2)),
      timestamp: liveQuotes
        .map((quote) => quote.timestamp)
        .sort((left, right) => new Date(right).getTime() - new Date(left).getTime())[0]
    },
    liveSourceCount: liveQuotes.length,
    spreadUsd: spreadUsd === null ? null : Number(spreadUsd.toFixed(2)),
    selectedMode: mode,
    selectedLabel: getModeLabel(mode),
    sources: snapshots
  };
}