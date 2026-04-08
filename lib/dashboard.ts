import { fuelPrices } from "@/lib/data/fuel-prices";
import { aggregateBrentSources } from "@/lib/services/brent";
import type { BrentSourceMode, DashboardSnapshot, TaxModel } from "@/lib/types";

const BARREL_TO_LITERS = 158.987;

function clampRate(value: number) {
  if (!Number.isFinite(value)) {
    return 0;
  }

  return Math.min(0.95, Math.max(0, value));
}

export async function buildDashboardSnapshot(sourceMode: BrentSourceMode = "aggregate"): Promise<DashboardSnapshot> {
  const usdToEur = Number(process.env.USD_TO_EUR ?? 0.92);
  const refiningCostPerLiterEur = Number(process.env.REFINING_COST_EUR_PER_LITER ?? 0.21);
  const distributionCostPerLiterEur = Number(process.env.DISTRIBUTION_COST_EUR_PER_LITER ?? 0.16);
  const brent = await aggregateBrentSources(sourceMode);

  const crudeCostPerLiterEur = (brent.aggregated.priceUsd / BARREL_TO_LITERS) * usdToEur;
  const estimatedOilCostPerLiterEur = Number(
    (crudeCostPerLiterEur + refiningCostPerLiterEur + distributionCostPerLiterEur).toFixed(3)
  );

  const taxModels: TaxModel[] = fuelPrices
    .map((fuel) => {
      const petrol95TaxRate = clampRate((fuel.petrol95 - estimatedOilCostPerLiterEur) / fuel.petrol95);
      const dieselTaxRate = clampRate((fuel.diesel - estimatedOilCostPerLiterEur) / fuel.diesel);

      return {
        country: fuel.country,
        estimatedTaxRate: Number(((petrol95TaxRate + dieselTaxRate) / 2).toFixed(4)),
        petrol95TaxRate: Number(petrol95TaxRate.toFixed(4)),
        dieselTaxRate: Number(dieselTaxRate.toFixed(4))
      };
    })
    .sort((left, right) => right.estimatedTaxRate - left.estimatedTaxRate);

  return {
    updatedAt: new Date().toISOString(),
    brent,
    fuelPrices,
    taxModels,
    estimatedOilCostPerLiterEur,
    calculation: {
      formulaLabel: "Taxes ~= Prix pompe - cout petrole raffine - distribution",
      summary:
        "Taxes = prix carburant final - (prix petrole brut converti en EUR/litre + raffinage estime + distribution). Le taxRate correspond a (fuelPrice - estimatedOilCost) / fuelPrice.",
      refiningCostPerLiterEur,
      distributionCostPerLiterEur,
      usdToEur,
      barrelToLiters: BARREL_TO_LITERS
    }
  };
}