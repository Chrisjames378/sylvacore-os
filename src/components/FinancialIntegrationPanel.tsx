import React, { useState } from "react";
import {
  ArrowRightLeft,
  CheckCircle2,
  Download,
  FolderPlus,
  Landmark,
  LogIn,
  LogOut,
  Plus,
  Printer,
  Trash2,
} from "lucide-react";
import type { User } from "firebase/auth";
import {
  CURRENCY_CONFIG,
  type CapitalTrancheDoc,
  type CurrencyCode,
  type LedgerStream,
  type SettlementTxDoc,
  type SavedScenarioDoc,
  type TrancheInstrument,
} from "../types/sylvacore";
import { computeCapitalMetrics, formatMoney, type ForecastOutput } from "../utils/financeEngine";

interface FinancialIntegrationPanelProps {
  user: User | null;
  authReady: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
  currency: CurrencyCode;
  onChangeCurrency: (c: CurrencyCode) => void;
  roiModel: ForecastOutput;
  nzuPrice: number;
  hectares: number;
  savedScenarios: SavedScenarioDoc[];
  compareScenarioId: string | null;
  onSaveScenario: (name: string) => Promise<void>;
  onLoadScenario: (scenario: SavedScenarioDoc) => void;
  onToggleCompareScenario: (scenarioId: string) => void;
  onDeleteScenario: (scenarioId: string) => Promise<void>;
  tranches: CapitalTrancheDoc[];
  onAddTranche: (input: {
    title: string;
    instrument: TrancheInstrument;
    principalNzd: number;
    couponRatePct: number;
    tenorYears: number;
  }) => Promise<void>;
  onAdvanceTrancheStatus: (tranche: CapitalTrancheDoc) => Promise<void>;
  onDeleteTranche: (tranche: CapitalTrancheDoc) => Promise<void>;
  ledger: SettlementTxDoc[];
  onAddLedgerTx: (input: {
    referenceCode: string;
    stream: LedgerStream;
    direction: "credit" | "debit";
    units: number;
    unitLabel: string;
    amountNzd: number;
    counterparty: string;
  }) => Promise<void>;
  onSettleLedgerTx: (tx: SettlementTxDoc) => Promise<void>;
  onDeleteLedgerTx: (tx: SettlementTxDoc) => Promise<void>;
}

const INSTRUMENT_LABELS: Record<TrancheInstrument, string> = {
  green_bond: "Green Bond",
  equity: "Equity Co-Invest",
  carbon_forward: "NZU Carbon Forward",
  kaitiaki_grant: "Kaitiaki Grant",
};

const STREAM_LABELS: Record<LedgerStream, string> = {
  nzu_carbon: "NZU Carbon",
  biodiversity_uplift: "Biodiversity Uplift",
  waikato_aquifer: "Waikato Aquifer",
  phytomining: "Phytomining",
  tranche_drawdown: "Tranche Drawdown",
};

export function FinancialIntegrationPanel({
  user,
  authReady,
  onSignIn,
  onSignOut,
  currency,
  onChangeCurrency,
  roiModel,
  nzuPrice,
  hectares,
  savedScenarios,
  compareScenarioId,
  onSaveScenario,
  onLoadScenario,
  onToggleCompareScenario,
  onDeleteScenario,
  tranches,
  onAddTranche,
  onAdvanceTrancheStatus,
  onDeleteTranche,
  ledger,
  onAddLedgerTx,
  onSettleLedgerTx,
  onDeleteLedgerTx,
}: FinancialIntegrationPanelProps) {
  const [scenarioName, setScenarioName] = useState("");
  const [savingScenario, setSavingScenario] = useState(false);

  const [trancheTitle, setTrancheTitle] = useState("Green Bond Series B");
  const [trancheInstrument, setTrancheInstrument] = useState<TrancheInstrument>("green_bond");
  const [tranchePrincipal, setTranchePrincipal] = useState(2500000);
  const [trancheCoupon, setTrancheCoupon] = useState(5.4);
  const [trancheTenor, setTrancheTenor] = useState(15);
  const [addingTranche, setAddingTranche] = useState(false);

  const [txStream, setTxStream] = useState<LedgerStream>("nzu_carbon");
  const [txUnits, setTxUnits] = useState(1500);
  const [txCounterparty, setTxCounterparty] = useState("Aotearoa Sovereign Carbon Desk");
  const [addingTx, setAddingTx] = useState(false);

  const [actionError, setActionError] = useState<string | null>(null);

  const projectCashflows = [
    -roiModel.capexEstimate,
    ...roiModel.rows.map((r) => r.annualTotal),
  ];
  const year5Cashflow = roiModel.rows[4]?.annualTotal ?? roiModel.rows[0]?.annualTotal ?? 0;

  const capitalMetrics = computeCapitalMetrics(
    tranches,
    year5Cashflow,
    projectCashflows,
    roiModel.capexEstimate
  );

  const ledgerTotals = ledger.reduce(
    (acc, tx) => {
      if (tx.direction === "credit") {
        acc.credits += tx.amountNzd;
        if (tx.status === "settled") acc.settledNet += tx.amountNzd;
      } else {
        acc.debits += tx.amountNzd;
        if (tx.status === "settled") acc.settledNet -= tx.amountNzd;
      }
      return acc;
    },
    { credits: 0, debits: 0, settledNet: 0 }
  );

  const handleSaveScenarioSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = scenarioName.trim();
    if (!trimmed) return;
    setActionError(null);
    setSavingScenario(true);
    try {
      await onSaveScenario(trimmed.slice(0, 80));
      setScenarioName("");
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to save scenario.");
    } finally {
      setSavingScenario(false);
    }
  };

  const handleAddTrancheSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!trancheTitle.trim() || tranchePrincipal <= 0) return;
    setActionError(null);
    setAddingTranche(true);
    try {
      await onAddTranche({
        title: trancheTitle.trim().slice(0, 80),
        instrument: trancheInstrument,
        principalNzd: Number(tranchePrincipal),
        couponRatePct: Number(trancheCoupon),
        tenorYears: Number(trancheTenor),
      });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to add capital tranche.");
    } finally {
      setAddingTranche(false);
    }
  };

  const computeQuickAmount = (stream: LedgerStream, units: number): { amount: number; unitLabel: string } => {
    if (stream === "nzu_carbon") {
      return { amount: Math.max(100, Math.round(units * nzuPrice)), unitLabel: "tCO2e" };
    }
    if (stream === "biodiversity_uplift") {
      return { amount: Math.max(100, Math.round(units * nzuPrice * 0.28)), unitLabel: "Uplift NZU" };
    }
    if (stream === "waikato_aquifer") {
      return { amount: Math.max(100, Math.round(units * 420)), unitLabel: "ML" };
    }
    if (stream === "phytomining") {
      return { amount: Math.max(100, Math.round(units * 14500)), unitLabel: "ha-yr" };
    }
    return { amount: Math.max(100, Math.round(units * 1000)), unitLabel: "tranche unit" };
  };

  const handleAddLedgerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (txUnits <= 0 || !txCounterparty.trim()) return;
    const { amount, unitLabel } = computeQuickAmount(txStream, txUnits);
    setActionError(null);
    setAddingTx(true);
    try {
      await onAddLedgerTx({
        referenceCode: `SC-${Date.now().toString().slice(-6)}`,
        stream: txStream,
        direction: "credit",
        units: Number(txUnits),
        unitLabel,
        amountNzd: amount,
        counterparty: txCounterparty.trim().slice(0, 80),
      });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to record ledger entry.");
    } finally {
      setAddingTx(false);
    }
  };

  const handleExportLedgerCsv = () => {
    const headers = [
      "Reference",
      "Stream",
      "Direction",
      "Units",
      "Unit_Label",
      "Amount_NZD",
      "Converted_Currency",
      "Converted_Amount",
      "Status",
      "Counterparty",
    ];
    const rate = CURRENCY_CONFIG[currency].rateFromNzd;
    const lines = [
      headers.join(","),
      ...ledger.map((tx) =>
        [
          tx.referenceCode,
          tx.stream,
          tx.direction,
          tx.units,
          tx.unitLabel,
          tx.amountNzd.toFixed(2),
          currency,
          (tx.amountNzd * rate).toFixed(2),
          tx.status,
          `"${tx.counterparty.replace(/"/g, '""')}"`,
        ].join(",")
      ),
    ];
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", `sylvacore-financial-ledger-${currency.toLowerCase()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <section id="financial-integration" className="space-y-6 scroll-mt-24">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#DCE2DD] pb-5">
        <div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#101813]">
            Institutional Financial Integration & Ledger
          </h2>
          <p className="mt-1.5 text-sm text-[#4D5D53] max-w-2xl">
            Underwrite multi-currency capital tranches, model WACC and Debt Service Coverage Ratio,
            save scenarios for side-by-side comparison, and settle verified NZU & aquifer credits.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 no-print">
          {/* Currency Switcher */}
          <div className="flex items-center gap-1 p-1 bg-white border border-[#DCE2DD] rounded-lg">
            {(Object.keys(CURRENCY_CONFIG) as CurrencyCode[]).map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => onChangeCurrency(c)}
                className={`px-2.5 py-1 text-xs font-mono font-semibold rounded transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  currency === c
                    ? "bg-[#101813] text-white"
                    : "text-[#526358] hover:text-[#101813]"
                }`}
              >
                {c}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#101813] bg-white border border-[#DCE2DD] hover:bg-[#EFF3F0] rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Printer className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Print Brief</span>
          </button>

          {authReady && (
            user ? (
              <button
                type="button"
                onClick={onSignOut}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#101813] bg-[#EFF3F0] hover:bg-[#E1E7E2] rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Sign Out ({user.displayName?.split(" ")[0] || "Account"})</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onSignIn}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0D6E4E] hover:bg-[#09573D] rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Sign In to Persist Ledger</span>
              </button>
            )
          )}
        </div>
      </div>

      {actionError && (
        <div className="bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] px-4 py-3 rounded-lg text-xs">
          {actionError}
        </div>
      )}

      {!user && (
        <div className="bg-white border border-[#DCE2DD] rounded-xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs text-[#425248] no-print">
          <span>
            Operating in local underwriting draft mode. Sign in with Google to save scenarios,
            capital tranches, and settlement ledger records to your persistent portfolio.
          </span>
          <button
            type="button"
            onClick={onSignIn}
            className="text-xs font-semibold text-[#0D6E4E] hover:underline cursor-pointer whitespace-nowrap shrink-0"
          >
            Connect Portfolio Account
          </button>
        </div>
      )}

      {/* Capital Structure Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 border border-[#DCE2DD] rounded-xl bg-white divide-y sm:divide-y-0 sm:divide-x divide-[#DCE2DD]">
        <div className="p-4">
          <div className="text-xs text-[#526358]">Committed Capital Stack</div>
          <div className="mt-1 text-xl font-mono font-bold tabular-nums text-[#101813]">
            {formatMoney(capitalMetrics.totalCommitted, currency, true)}
          </div>
          <div className="text-[11px] font-mono tabular-nums text-[#0D6E4E]">
            {capitalMetrics.fundingCoveragePct}% of CapEx covered
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs text-[#526358]">Blended WACC</div>
          <div className="mt-1 text-xl font-mono font-bold tabular-nums text-[#101813]">
            {capitalMetrics.blendedWaccPct.toFixed(2)}%
          </div>
          <div className="text-[11px] font-mono tabular-nums text-[#5A6B60]">
            Debt {formatMoney(capitalMetrics.totalDebt, currency, true)} · Equity{" "}
            {formatMoney(capitalMetrics.totalEquity, currency, true)}
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs text-[#526358]">Min DSCR (Year 5)</div>
          <div className="mt-1 text-xl font-mono font-bold tabular-nums text-[#101813]">
            {capitalMetrics.minDscr > 0 ? `${capitalMetrics.minDscr.toFixed(2)}×` : "Unlevered"}
          </div>
          <div className="text-[11px] font-mono tabular-nums text-[#5A6B60]">
            Debt svc {formatMoney(capitalMetrics.annualDebtService, currency, true)}/yr
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs text-[#526358]">Levered Equity IRR</div>
          <div className="mt-1 text-xl font-mono font-bold tabular-nums text-[#0D6E4E]">
            {capitalMetrics.leveredIrrPct.toFixed(1)}%
          </div>
          <div className="text-[11px] font-mono tabular-nums text-[#5A6B60]">
            Project unlevered {roiModel.irrPct.toFixed(1)}%
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs text-[#526358]">Settled Ledger Balance</div>
          <div className="mt-1 text-xl font-mono font-bold tabular-nums text-[#101813]">
            {formatMoney(ledgerTotals.settledNet, currency, true)}
          </div>
          <div className="text-[11px] font-mono tabular-nums text-[#5A6B60]">
            {ledger.length} entries · {formatMoney(ledgerTotals.credits, currency, true)} total
          </div>
        </div>
      </div>

      {/* Saved Scenarios & Side-by-Side Comparison Manager */}
      <div className="bg-white border border-[#DCE2DD] rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E6EBE7] pb-4">
          <div>
            <h3 className="text-sm font-semibold text-[#101813]">
              Saved Scenarios & Side-by-Side Comparison
            </h3>
            <p className="text-xs text-[#5A6B60]">
              Save calibrated assumptions ({hectares} ha · NZ${nzuPrice.toFixed(2)}/t) or pin a
              baseline to overlay onto the 50-year forecast chart.
            </p>
          </div>
          <form onSubmit={handleSaveScenarioSubmit} className="flex items-center gap-2 no-print">
            <input
              type="text"
              value={scenarioName}
              onChange={(e) => setScenarioName(e.target.value)}
              placeholder="Scenario name (e.g. MfE $71 Full Plugins)"
              maxLength={80}
              className="px-3 py-1.5 text-xs bg-[#F6F8F6] border border-[#DCE2DD] rounded-lg text-[#101813] w-56 focus:outline-none focus:border-[#0D6E4E]"
            />
            <button
              type="submit"
              disabled={savingScenario || !scenarioName.trim()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#0D6E4E] hover:bg-[#09573D] disabled:opacity-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <FolderPlus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{savingScenario ? "Saving..." : "Save Snapshot"}</span>
            </button>
          </form>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {savedScenarios.map((sc) => {
            const isComparing = compareScenarioId === sc.id;
            return (
              <div
                key={sc.id}
                className={`p-4 rounded-lg border transition-colors ${
                  isComparing
                    ? "border-[#0284C7] bg-[#F0F9FF]/40"
                    : "border-[#E2E8E3] bg-[#FAFBF9]"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-[#101813]">{sc.name}</div>
                    <div className="text-[11px] font-mono tabular-nums text-[#5A6B60] mt-0.5">
                      {sc.hectares} ha · NZ${sc.nzuPrice.toFixed(2)} · {sc.biodiversityMultiplier.toFixed(2)}×
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onDeleteScenario(sc.id)}
                    aria-label={`Delete ${sc.name}`}
                    className="text-[#6B7D72] hover:text-[#B91C1C] cursor-pointer p-1 no-print"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>

                <div className="mt-3 grid grid-cols-3 gap-2 text-[11px] font-mono tabular-nums">
                  <div>
                    <div className="text-[#6B7D72]">50-Yr Gross</div>
                    <div className="font-semibold text-[#101813]">
                      {formatMoney(sc.projected50YrGrossNzd, currency, true)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[#6B7D72]">Net NPV</div>
                    <div className="font-semibold text-[#101813]">
                      {formatMoney(sc.projectedNetNpvNzd, currency, true)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[#6B7D72]">IRR</div>
                    <div className="font-semibold text-[#0D6E4E]">
                      {sc.projectedIrrPct.toFixed(1)}%
                    </div>
                  </div>
                </div>

                <div className="mt-3 pt-3 border-t border-[#E6EBE7] flex items-center gap-2 no-print">
                  <button
                    type="button"
                    onClick={() => onLoadScenario(sc)}
                    className="flex-1 px-2.5 py-1.5 text-xs font-medium text-[#101813] bg-white border border-[#DCE2DD] hover:bg-[#EFF3F0] rounded-md cursor-pointer"
                  >
                    Load
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleCompareScenario(sc.id)}
                    className={`flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                      isComparing
                        ? "bg-[#0284C7] text-white"
                        : "bg-[#EFF3F0] text-[#101813] hover:bg-[#E1E7E2]"
                    }`}
                  >
                    <ArrowRightLeft className="w-3 h-3" aria-hidden="true" />
                    <span>{isComparing ? "Overlaying" : "Compare"}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 2-Column Capital Tranches & Settlement Clearing Ledger */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Capital Structure & Tranches */}
        <div className="lg:col-span-6 bg-white border border-[#DCE2DD] rounded-xl p-6 space-y-5">
          <div className="flex items-center justify-between gap-2 border-b border-[#E6EBE7] pb-4">
            <div className="flex items-center gap-2">
              <Landmark className="w-4 h-4 text-[#0D6E4E]" aria-hidden="true" />
              <div>
                <h3 className="text-sm font-semibold text-[#101813]">
                  Capital Structure & Committed Tranches
                </h3>
                <p className="text-xs text-[#5A6B60]">
                  Manage project debt, green bonds, carbon forwards, and equity commitments.
                </p>
              </div>
            </div>
          </div>

          <form
            onSubmit={handleAddTrancheSubmit}
            className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 bg-[#FAFBF9] border border-[#E6EBE7] p-3.5 rounded-lg no-print"
          >
            <input
              type="text"
              value={trancheTitle}
              onChange={(e) => setTrancheTitle(e.target.value)}
              placeholder="Facility title"
              maxLength={80}
              className="sm:col-span-5 px-3 py-1.5 text-xs bg-white border border-[#DCE2DD] rounded-md text-[#101813]"
            />
            <select
              value={trancheInstrument}
              onChange={(e) => setTrancheInstrument(e.target.value as TrancheInstrument)}
              className="sm:col-span-4 px-2.5 py-1.5 text-xs bg-white border border-[#DCE2DD] rounded-md text-[#101813]"
            >
              <option value="green_bond">Green Bond</option>
              <option value="equity">Equity Co-Invest</option>
              <option value="carbon_forward">NZU Carbon Forward</option>
              <option value="kaitiaki_grant">Kaitiaki Grant</option>
            </select>
            <input
              type="number"
              min={10000}
              step={50000}
              value={tranchePrincipal}
              onChange={(e) => setTranchePrincipal(Number(e.target.value))}
              aria-label="Principal in NZD"
              className="sm:col-span-3 px-2.5 py-1.5 text-xs font-mono bg-white border border-[#DCE2DD] rounded-md text-[#101813]"
            />
            <div className="sm:col-span-4 flex items-center gap-1.5 text-[11px] text-[#526358]">
              <span>Coupon %:</span>
              <input
                type="number"
                min={0}
                max={25}
                step={0.1}
                value={trancheCoupon}
                onChange={(e) => setTrancheCoupon(Number(e.target.value))}
                className="w-16 px-2 py-1 text-xs font-mono bg-white border border-[#DCE2DD] rounded-md text-[#101813]"
              />
            </div>
            <div className="sm:col-span-4 flex items-center gap-1.5 text-[11px] text-[#526358]">
              <span>Tenor yrs:</span>
              <input
                type="number"
                min={1}
                max={50}
                value={trancheTenor}
                onChange={(e) => setTrancheTenor(Number(e.target.value))}
                className="w-16 px-2 py-1 text-xs font-mono bg-white border border-[#DCE2DD] rounded-md text-[#101813]"
              />
            </div>
            <button
              type="submit"
              disabled={addingTranche}
              className="sm:col-span-4 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0D6E4E] hover:bg-[#09573D] rounded-md cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Add Facility</span>
            </button>
          </form>

          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-[#F6F8F6] text-[#526358] border-b border-[#DCE2DD]">
                <tr>
                  <th className="text-left font-medium px-3 py-2">Facility</th>
                  <th className="text-right font-medium px-3 py-2">Principal</th>
                  <th className="text-right font-medium px-3 py-2">Rate</th>
                  <th className="text-left font-medium px-3 py-2">Status</th>
                  <th className="text-right font-medium px-3 py-2 no-print">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6EBE7] font-mono tabular-nums">
                {tranches.map((tr) => (
                  <tr key={tr.id} className="hover:bg-[#FAFBF9]">
                    <td className="px-3 py-2.5 font-sans">
                      <div className="font-semibold text-[#101813]">{tr.title}</div>
                      <div className="text-[11px] text-[#5A6B60]">
                        {INSTRUMENT_LABELS[tr.instrument]} · {tr.tenorYears} yr
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-right font-semibold text-[#101813]">
                      {formatMoney(tr.principalNzd, currency, true)}
                    </td>
                    <td className="px-3 py-2.5 text-right text-[#425248]">
                      {tr.couponRatePct.toFixed(1)}%
                    </td>
                    <td className="px-3 py-2.5">
                      <span
                        className={
                          tr.status === "settled"
                            ? "text-[#0D6E4E] font-semibold"
                            : tr.status === "drawn"
                            ? "text-[#0284C7] font-semibold"
                            : "text-[#B45309] font-semibold"
                        }
                      >
                        {tr.status === "settled"
                          ? "● Settled"
                          : tr.status === "drawn"
                          ? "▲ Drawn"
                          : "○ Committed"}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-right no-print">
                      <div className="inline-flex items-center gap-2">
                        {tr.status !== "settled" && (
                          <button
                            type="button"
                            onClick={() => onAdvanceTrancheStatus(tr)}
                            className="px-2 py-1 text-[11px] font-sans font-medium bg-[#EFF3F0] hover:bg-[#E1E7E2] text-[#101813] rounded cursor-pointer"
                          >
                            {tr.status === "committed" ? "Draw" : "Settle"}
                          </button>
                        )}
                        {tr.status !== "settled" && (
                          <button
                            type="button"
                            onClick={() => onDeleteTranche(tr)}
                            aria-label={`Remove ${tr.title}`}
                            className="text-[#6B7D72] hover:text-[#B91C1C] cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Right: NZU & Ecological Settlement Ledger */}
        <div className="lg:col-span-6 bg-white border border-[#DCE2DD] rounded-xl p-6 space-y-5">
          <div className="flex items-center justify-between gap-2 border-b border-[#E6EBE7] pb-4">
            <div>
              <h3 className="text-sm font-semibold text-[#101813]">
                NZU & Ecological Settlement Ledger
              </h3>
              <p className="text-xs text-[#5A6B60]">
                Record and settle carbon mints, Waikato aquifer credits, and phytomining invoices.
              </p>
            </div>
            <button
              type="button"
              onClick={handleExportLedgerCsv}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#101813] bg-[#F6F8F6] border border-[#DCE2DD] hover:bg-[#EFF3F0] rounded-md cursor-pointer whitespace-nowrap shrink-0 no-print"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Export Ledger</span>
            </button>
          </div>

          <form
            onSubmit={handleAddLedgerSubmit}
            className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 bg-[#FAFBF9] border border-[#E6EBE7] p-3.5 rounded-lg no-print"
          >
            <select
              value={txStream}
              onChange={(e) => setTxStream(e.target.value as LedgerStream)}
              className="sm:col-span-4 px-2.5 py-1.5 text-xs bg-white border border-[#DCE2DD] rounded-md text-[#101813]"
            >
              <option value="nzu_carbon">NZU Carbon (NZ${nzuPrice.toFixed(2)}/t)</option>
              <option value="biodiversity_uplift">Biodiversity Uplift</option>
              <option value="waikato_aquifer">Waikato Aquifer (NZ$420/ML)</option>
              <option value="phytomining">Phytomining (NZ$14.5k/ha)</option>
            </select>
            <input
              type="number"
              min={1}
              value={txUnits}
              onChange={(e) => setTxUnits(Number(e.target.value))}
              aria-label="Units"
              className="sm:col-span-3 px-2.5 py-1.5 text-xs font-mono bg-white border border-[#DCE2DD] rounded-md text-[#101813]"
            />
            <input
              type="text"
              value={txCounterparty}
              onChange={(e) => setTxCounterparty(e.target.value)}
              placeholder="Counterparty"
              maxLength={80}
              className="sm:col-span-5 px-2.5 py-1.5 text-xs bg-white border border-[#DCE2DD] rounded-md text-[#101813]"
            />
            <div className="sm:col-span-8 text-[11px] font-mono tabular-nums text-[#526358] flex items-center">
              Clearing Value:{" "}
              <span className="font-semibold text-[#101813] ml-1.5">
                {formatMoney(computeQuickAmount(txStream, txUnits).amount, currency)}
              </span>
            </div>
            <button
              type="submit"
              disabled={addingTx}
              className="sm:col-span-4 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0D6E4E] hover:bg-[#09573D] rounded-md cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Record Entry</span>
            </button>
          </form>

          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-[#F6F8F6] text-[#526358] border-b border-[#DCE2DD]">
                <tr>
                  <th className="text-left font-medium px-3 py-2">Ref / Counterparty</th>
                  <th className="text-right font-medium px-3 py-2">Units</th>
                  <th className="text-right font-medium px-3 py-2">Amount</th>
                  <th className="text-left font-medium px-3 py-2">Status</th>
                  <th className="text-right font-medium px-3 py-2 no-print">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6EBE7] font-mono tabular-nums">
                {ledger.map((tx) => (
                  <tr key={tx.id} className="hover:bg-[#FAFBF9]">
                    <td className="px-3 py-2.5 font-sans">
                      <div className="font-semibold text-[#101813]">
                        {tx.referenceCode} · {STREAM_LABELS[tx.stream]}
                      </div>
                      <div className="text-[11px] text-[#5A6B60] truncate max-w-[200px]">
                        {tx.counterparty}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-right text-[#425248]">
                      {tx.units.toLocaleString()} {tx.unitLabel}
                    </td>
                    <td className="px-3 py-2.5 text-right font-semibold text-[#101813]">
                      {formatMoney(tx.amountNzd, currency)}
                    </td>
                    <td className="px-3 py-2.5">
                      <span
                        className={
                          tx.status === "settled"
                            ? "text-[#0D6E4E] font-semibold"
                            : "text-[#B45309] font-semibold"
                        }
                      >
                        {tx.status === "settled" ? "● Settled" : "▲ Pending"}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-right no-print">
                      {tx.status === "pending" ? (
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onSettleLedgerTx(tx)}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-sans font-medium bg-[#0D6E4E] text-white hover:bg-[#09573D] rounded cursor-pointer"
                          >
                            <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                            <span>Settle</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteLedgerTx(tx)}
                            aria-label={`Delete ${tx.referenceCode}`}
                            className="text-[#6B7D72] hover:text-[#B91C1C] cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      ) : (
                        <span className="text-[11px] text-[#6B7D72]">Locked</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </section>
  );
}
