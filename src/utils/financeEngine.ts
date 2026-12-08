import {
  CURRENCY_CONFIG,
  PILLARS,
  type CapitalTrancheDoc,
  type CurrencyCode,
  type PillarAllocationMap,
  type RoiYearRow,
  type SavedScenarioDoc,
} from "../types/sylvacore";

export interface ForecastInput {
  nzuPrice: number;
  nzuEscalationPct: number;
  biodiversityMultiplier: number;
  resourceEscalationPct: number;
  hectares: number;
  discountRatePct: number;
  enableBiodiversityUplift: boolean;
  enableAquiferCredits: boolean;
  enablePhytomining: boolean;
  carbonMultiplier: number;
  aquiferMultiplier: number;
  phytominingMultiplier: number;
  pillarAllocation: PillarAllocationMap;
  compareScenario?: SavedScenarioDoc | null;
}

export interface SensitivityCell {
  nzuSpot: number;
  discountPct: number;
  npvNzd: number;
  irrPct: number;
}

export interface ForecastOutput {
  rows: RoiYearRow[];
  gross50Yr: number;
  netNpv: number;
  irrPct: number;
  capexEstimate: number;
  paybackYear: number | null;
  annualizedPerHa: number;
  totalTonnes: number;
  year50NzuSpot: number;
  blendedCarbonRate: number;
  blendedAquiferRate: number;
  blendedPhytoRate: number;
  blendedCapexPerHa: number;
  breakdown: {
    carbon: number;
    biodiversity: number;
    aquifer: number;
    phytomining: number;
  };
  sensitivityMatrix: SensitivityCell[][];
}

export function formatMoney(
  amountNzd: number,
  currency: CurrencyCode = "NZD",
  compact = false
): string {
  const cfg = CURRENCY_CONFIG[currency];
  const converted = amountNzd * cfg.rateFromNzd;
  if (compact) {
    if (Math.abs(converted) >= 1_000_000_000) {
      return `${cfg.symbol}${(converted / 1_000_000_000).toFixed(2)}B`;
    }
    if (Math.abs(converted) >= 1_000_000) {
      return `${cfg.symbol}${(converted / 1_000_000).toFixed(2)}M`;
    }
    if (Math.abs(converted) >= 1_000) {
      return `${cfg.symbol}${(converted / 1_000).toFixed(1)}K`;
    }
  }
  return new Intl.NumberFormat("en-NZ", {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  }).format(converted);
}

export function computeIrrPct(cashflows: number[]): number {
  if (cashflows.length < 2 || cashflows[0] >= 0) return 0;
  let rate = 0.12;
  for (let iter = 0; iter < 40; iter++) {
    let npv = 0;
    let dNpv = 0;
    for (let t = 0; t < cashflows.length; t++) {
      const denom = Math.pow(1 + rate, t);
      npv += cashflows[t] / denom;
      if (t > 0) {
        dNpv -= (t * cashflows[t]) / Math.pow(1 + rate, t + 1);
      }
    }
    if (Math.abs(npv) < 1) break;
    if (Math.abs(dNpv) < 1e-9) break;
    const nextRate = rate - npv / dNpv;
    if (!Number.isFinite(nextRate) || nextRate <= -0.95 || nextRate > 2.0) break;
    rate = nextRate;
  }
  return Math.max(0, Math.min(150, Number((rate * 100).toFixed(2))));
}

function getBlendedRates(allocation: PillarAllocationMap) {
  let totalWeight = 0;
  let carbon = 0;
  let aquifer = 0;
  let phyto = 0;
  let capex = 0;

  for (const pillar of PILLARS) {
    const w = Math.max(0, allocation[pillar.id] ?? 0);
    totalWeight += w;
    carbon += pillar.carbonRate * w;
    aquifer += pillar.aquiferMLPerHa * w;
    phyto += pillar.phytominingPerHa * w;
    capex += pillar.capexPerHa * w;
  }

  if (totalWeight <= 0) {
    return { carbonRate: 18.8, aquiferRate: 3.4, phytoRate: 14500, capexPerHa: 28500 };
  }

  return {
    carbonRate: carbon / totalWeight,
    aquiferRate: aquifer / totalWeight,
    phytoRate: phyto / totalWeight,
    capexPerHa: capex / totalWeight,
  };
}

function simulateFastNpvAndIrr(
  nzuPrice: number,
  nzuEscalationPct: number,
  biodiversityMultiplier: number,
  resourceEscalationPct: number,
  hectares: number,
  discountRatePct: number,
  enableBio: boolean,
  enableAquifer: boolean,
  enablePhyto: boolean,
  carbonMult: number,
  aquiferMult: number,
  phytoMult: number,
  blended: { carbonRate: number; aquiferRate: number; phytoRate: number; capexPerHa: number }
) {
  const capex = hectares * blended.capexPerHa;
  const cashflows: number[] = [-capex];
  let pvSum = 0;

  for (let year = 1; year <= 50; year++) {
    const maturity =
      year <= 8
        ? 0.42 + 0.58 * (1 - Math.exp(-year / 2.6))
        : 1.0 + 0.08 * Math.sin((year - 8) * 0.08);
    const spot = nzuPrice * Math.pow(1 + nzuEscalationPct / 100, year - 1);
    const seq = hectares * blended.carbonRate * maturity * carbonMult;
    const baseC = seq * spot;
    const bioRatio = Math.min(1, 0.35 + (year / 6) * 0.65);
    const bioBonus = enableBio ? baseC * (Math.max(0, biodiversityMultiplier - 1) * bioRatio) : 0;

    const resEsc = Math.pow(1 + resourceEscalationPct / 100, year - 1);
    const aqRev = enableAquifer
      ? hectares * blended.aquiferRate * Math.min(1, 0.55 + year * 0.09) * 420 * resEsc * aquiferMult
      : 0;
    const phRev = enablePhyto
      ? hectares * blended.phytoRate * Math.min(1, 0.65 + year * 0.07) * resEsc * phytoMult
      : 0;

    const total = baseC + bioBonus + aqRev + phRev;
    cashflows.push(total);
    pvSum += total / Math.pow(1 + discountRatePct / 100, year);
  }

  return {
    npvNzd: pvSum - capex,
    irrPct: computeIrrPct(cashflows),
  };
}

export function computeRoiForecast(input: ForecastInput): ForecastOutput {
  const blended = getBlendedRates(input.pillarAllocation);
  const capexEstimate = input.hectares * blended.capexPerHa;
  const rows: RoiYearRow[] = [];
  const cashflows: number[] = [-capexEstimate];

  // Optional Scenario B comparison array
  let compareRows: Array<{ annual: number; cumulative: number }> | null = null;
  if (input.compareScenario) {
    const cmp = input.compareScenario;
    const cmpBlended = getBlendedRates(cmp.pillarAllocation);
    compareRows = [];
    let cmpCum = 0;
    for (let y = 1; y <= 50; y++) {
      const m = y <= 8 ? 0.42 + 0.58 * (1 - Math.exp(-y / 2.6)) : 1.0 + 0.08 * Math.sin((y - 8) * 0.08);
      const s = cmp.nzuPrice * Math.pow(1 + cmp.nzuEscalationPct / 100, y - 1);
      const seq = cmp.hectares * cmpBlended.carbonRate * m;
      const baseC = seq * s;
      const bioRatio = Math.min(1, 0.35 + (y / 6) * 0.65);
      const bioB = cmp.enableBiodiversityUplift
        ? baseC * Math.max(0, cmp.biodiversityMultiplier - 1) * bioRatio
        : 0;
      const rEsc = Math.pow(1 + cmp.resourceEscalationPct / 100, y - 1);
      const aqR = cmp.enableAquiferCredits
        ? cmp.hectares * cmpBlended.aquiferRate * Math.min(1, 0.55 + y * 0.09) * 420 * rEsc
        : 0;
      const phR = cmp.enablePhytomining
        ? cmp.hectares * cmpBlended.phytoRate * Math.min(1, 0.65 + y * 0.07) * rEsc
        : 0;
      const ann = baseC + bioB + aqR + phR;
      cmpCum += ann;
      compareRows.push({ annual: ann, cumulative: cmpCum });
    }
  }

  let cumulative = 0;
  let totalNpv = 0;
  let totalCarbonRev = 0;
  let totalBioBonus = 0;
  let totalAquiferRev = 0;
  let totalPhytoRev = 0;
  let totalTonnes = 0;

  for (let year = 1; year <= 50; year++) {
    const calendarYear = 2025 + year;
    const maturityFactor =
      year <= 8
        ? 0.42 + 0.58 * (1 - Math.exp(-year / 2.6))
        : 1.0 + 0.08 * Math.sin((year - 8) * 0.08);

    const nzuSpotProjected =
      input.nzuPrice * Math.pow(1 + input.nzuEscalationPct / 100, year - 1);
    const discountFactor = Math.pow(1 + input.discountRatePct / 100, year);
    const nzuRealDiscounted =
      nzuSpotProjected / Math.pow(1 + input.discountRatePct / 100, year - 1);

    const sequestrationTonnes =
      input.hectares * blended.carbonRate * maturityFactor * input.carbonMultiplier;

    const baseCarbonRevenue = sequestrationTonnes * nzuSpotProjected;

    const bioMaturationRatio = Math.min(1, 0.35 + (year / 6) * 0.65);
    const targetExtra = Math.max(0, input.biodiversityMultiplier - 1);
    const effectiveMultiplier = input.enableBiodiversityUplift
      ? 1 + targetExtra * bioMaturationRatio
      : 1.0;

    const biodiversityBonus = input.enableBiodiversityUplift
      ? baseCarbonRevenue * (effectiveMultiplier - 1)
      : 0;

    const resourceEscalation = Math.pow(1 + input.resourceEscalationPct / 100, year - 1);
    const aquiferMaturity = Math.min(1, 0.55 + year * 0.09);
    const aquiferRevenue = input.enableAquiferCredits
      ? input.hectares *
        blended.aquiferRate *
        aquiferMaturity *
        420 *
        resourceEscalation *
        input.aquiferMultiplier
      : 0;

    const phytoMaturity = Math.min(1, 0.65 + year * 0.07);
    const phytominingRevenue = input.enablePhytomining
      ? input.hectares *
        blended.phytoRate *
        phytoMaturity *
        resourceEscalation *
        input.phytominingMultiplier
      : 0;

    const annualTotal =
      baseCarbonRevenue + biodiversityBonus + aquiferRevenue + phytominingRevenue;

    // P10 / P90 uncertainty widening over multi-decade horizon (policy + climate sigma)
    const sigma = 0.08 + 0.22 * Math.sqrt(year / 50);
    const annualP10 = annualTotal * Math.max(0.45, 1 - sigma);
    const annualP90 = annualTotal * (1 + sigma * 1.15);

    cumulative += annualTotal;
    const discountedTotal = annualTotal / discountFactor;

    cashflows.push(annualTotal);
    totalNpv += discountedTotal;
    totalCarbonRev += baseCarbonRevenue;
    totalBioBonus += biodiversityBonus;
    totalAquiferRev += aquiferRevenue;
    totalPhytoRev += phytominingRevenue;
    totalTonnes += sequestrationTonnes;

    rows.push({
      year,
      calendarYear,
      nzuSpotProjected,
      nzuRealDiscounted,
      effectiveMultiplier,
      sequestrationTonnes,
      carbonRevenue: baseCarbonRevenue,
      biodiversityBonus,
      aquiferRevenue,
      phytominingRevenue,
      annualTotal,
      annualP10,
      annualP90,
      annualRange: [annualP10, annualP90],
      annualYieldPerHa: annualTotal / input.hectares,
      carbonBioPerHa: (baseCarbonRevenue + biodiversityBonus) / input.hectares,
      waterPhytoPerHa: (aquiferRevenue + phytominingRevenue) / input.hectares,
      cumulativeTotal: cumulative,
      cumulativeNet: cumulative - capexEstimate,
      discountedTotal,
      compareAnnualTotal: compareRows?.[year - 1]?.annual,
      compareCumulativeTotal: compareRows?.[year - 1]?.cumulative,
    });
  }

  const netNpv = totalNpv - capexEstimate;
  const irrPct = computeIrrPct(cashflows);
  const paybackYear = rows.find((r) => r.cumulativeTotal >= capexEstimate)?.year ?? null;
  const year50NzuSpot = rows[rows.length - 1]?.nzuSpotProjected ?? input.nzuPrice;

  // Sensitivity Matrix: 5 NZU Spot anchors × 4 Discount Rates
  const nzuSpots = [40, 50.14, 71, 120, 201];
  const discounts = [4.0, 5.5, 7.0, 9.0];
  const sensitivityMatrix: SensitivityCell[][] = nzuSpots.map((spot) =>
    discounts.map((disc) => {
      const res = simulateFastNpvAndIrr(
        spot,
        input.nzuEscalationPct,
        input.biodiversityMultiplier,
        input.resourceEscalationPct,
        input.hectares,
        disc,
        input.enableBiodiversityUplift,
        input.enableAquiferCredits,
        input.enablePhytomining,
        input.carbonMultiplier,
        input.aquiferMultiplier,
        input.phytominingMultiplier,
        blended
      );
      return {
        nzuSpot: spot,
        discountPct: disc,
        npvNzd: res.npvNzd,
        irrPct: res.irrPct,
      };
    })
  );

  return {
    rows,
    gross50Yr: cumulative,
    netNpv,
    irrPct,
    capexEstimate,
    paybackYear,
    annualizedPerHa: cumulative / 50 / input.hectares,
    totalTonnes,
    year50NzuSpot,
    blendedCarbonRate: blended.carbonRate,
    blendedAquiferRate: blended.aquiferRate,
    blendedPhytoRate: blended.phytoRate,
    blendedCapexPerHa: blended.capexPerHa,
    breakdown: {
      carbon: totalCarbonRev,
      biodiversity: totalBioBonus,
      aquifer: totalAquiferRev,
      phytomining: totalPhytoRev,
    },
    sensitivityMatrix,
  };
}

export function computeCapitalMetrics(
  tranches: CapitalTrancheDoc[],
  year5AnnualCashflowNzd: number,
  projectCashflows50Yr: number[],
  capexEstimateNzd: number
) {
  const totalCommitted = tranches.reduce((s, t) => s + t.principalNzd, 0);
  const debtTranches = tranches.filter(
    (t) => t.instrument === "green_bond" || t.instrument === "carbon_forward"
  );
  const equityTranches = tranches.filter(
    (t) => t.instrument === "equity" || t.instrument === "kaitiaki_grant"
  );

  const totalDebt = debtTranches.reduce((s, t) => s + t.principalNzd, 0);
  const totalEquity = equityTranches.reduce((s, t) => s + t.principalNzd, 0);

  const weightedCostSum = tranches.reduce(
    (s, t) => s + t.principalNzd * (t.couponRatePct / 100),
    0
  );
  const blendedWaccPct =
    totalCommitted > 0 ? Number(((weightedCostSum / totalCommitted) * 100).toFixed(2)) : 5.5;

  // Approximate annual debt service (interest + level principal over tenor)
  const annualDebtService = debtTranches.reduce((s, t) => {
    const r = t.couponRatePct / 100;
    if (r === 0) return s + t.principalNzd / Math.max(1, t.tenorYears);
    const pmt =
      (t.principalNzd * r) / (1 - Math.pow(1 + r, -Math.max(1, t.tenorYears)));
    return s + pmt;
  }, 0);

  const minDscr =
    annualDebtService > 0 ? Number((year5AnnualCashflowNzd / annualDebtService).toFixed(2)) : 0;

  // Levered equity IRR estimate
  const equityBase = totalEquity > 0 ? totalEquity : Math.max(1, capexEstimateNzd - totalDebt);
  const leveredCashflows = [-equityBase];
  for (let y = 1; y <= 50; y++) {
    const cf = projectCashflows50Yr[y] ?? 0;
    const debtPmt = debtTranches.reduce((s, t) => {
      if (y > t.tenorYears) return s;
      const r = t.couponRatePct / 100;
      if (r === 0) return s + t.principalNzd / Math.max(1, t.tenorYears);
      return s + (t.principalNzd * r) / (1 - Math.pow(1 + r, -Math.max(1, t.tenorYears)));
    }, 0);
    leveredCashflows.push(cf - debtPmt);
  }
  const leveredIrrPct = computeIrrPct(leveredCashflows);

  return {
    totalCommitted,
    totalDebt,
    totalEquity,
    blendedWaccPct,
    annualDebtService,
    minDscr,
    leveredIrrPct,
    fundingCoveragePct:
      capexEstimateNzd > 0 ? Math.min(200, Math.round((totalCommitted / capexEstimateNzd) * 100)) : 0,
  };
}
