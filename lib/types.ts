export interface BrentPrice {
  priceUsd: number;
  timestamp: string;
}

export type BrentSourceMode = "aggregate" | "p1" | "p2";

export type ChartPeriod = "5m" | "15m" | "1h" | "1d";

export interface ServerHistoryPoint {
  timestamp: string;
  p1PriceUsd: number | null;
  p2PriceUsd: number | null;
  aggregatePriceUsd: number;
}

export interface FuelPrice {
  country: string;
  petrol95: number;
  diesel: number;
}

export interface TaxModel {
  country: string;
  estimatedTaxRate: number;
  petrol95TaxRate: number;
  dieselTaxRate: number;
}

export interface BrentSourceSnapshot {
  name: string;
  status: "live" | "unconfigured" | "error" | "fallback";
  priceUsd: number | null;
  timestamp: string | null;
  message: string;
}

export interface DashboardSnapshot {
  updatedAt: string;
  brent: {
    aggregated: BrentPrice;
    spreadUsd: number | null;
    liveSourceCount: number;
    selectedMode: BrentSourceMode;
    selectedLabel: string;
    sources: BrentSourceSnapshot[];
  };
  fuelPrices: FuelPrice[];
  taxModels: TaxModel[];
  estimatedOilCostPerLiterEur: number;
  calculation: {
    formulaLabel: string;
    summary: string;
    refiningCostPerLiterEur: number;
    distributionCostPerLiterEur: number;
    usdToEur: number;
    barrelToLiters: number;
  };
}