import React, { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  ArrowUpRight,
  Check,
  Copy,
  Download,
  Layers,
  RotateCcw,
  Send,
  ShieldAlert,
  Sliders,
  Terminal,
  Zap,
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { onAuthStateChanged, signInWithPopup, signOut, type User } from "firebase/auth";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from "firebase/firestore";
import { auth, db, googleProvider, handleFirestoreError, OperationType, testFirestoreConnection } from "./firebase";
const AotearoaSiteMap = lazy(() =>
  import("./components/AotearoaSiteMap").then((module) => ({ default: module.AotearoaSiteMap }))
);
const FinancialIntegrationPanel = lazy(() =>
  import("./components/FinancialIntegrationPanel").then((module) => ({ default: module.FinancialIntegrationPanel }))
);
const PayPalSubscriptionPanel = lazy(() =>
  import("./components/PayPalSubscriptionPanel").then((module) => ({ default: module.PayPalSubscriptionPanel }))
);
const SupabaseIntegrationPanel = lazy(() =>
  import("./components/SupabaseIntegrationPanel").then((module) => ({ default: module.SupabaseIntegrationPanel }))
);
const IntegrationReadinessPanel = lazy(() =>
  import("./components/IntegrationReadinessPanel").then((module) => ({ default: module.IntegrationReadinessPanel }))
);
const PANEL_FALLBACK = (
  <div className="rounded-xl border border-[#DCE2DD] bg-white/80 p-6 text-sm text-[#526358]" role="status">
    Loading SylvaCore module…
  </div>
);
import {
  CRISIS_PROFILES,
  CURRENCY_CONFIG,
  DEFAULT_PILLAR_ALLOCATION,
  INITIAL_AGENTS,
  PILLARS,
  YIELD_PLUGINS,
  type AgentStateLabel,
  type AiStatusResponse,
  type AppMode,
  type CapitalTrancheDoc,
  type CopilotAction,
  type CopilotEntry,
  type CrisisType,
  type CurrencyCode,
  type LedgerStream,
  type MapBasemapId,
  type OpenAiModelId,
  type PillarAllocationMap,
  type PillarSpec,
  type RoleView,
  type SavedScenarioDoc,
  type SettlementTxDoc,
  type TrancheInstrument,
} from "./types/sylvacore";
import { computeRoiForecast, formatMoney } from "./utils/financeEngine";

interface RechartsTooltipPayloadItem {
  name?: string;
  value?: number;
  color?: string;
  dataKey?: string;
  payload?: {
    year: number;
    calendarYear: number;
    nzuSpotProjected: number;
    nzuRealDiscounted: number;
    effectiveMultiplier: number;
    sequestrationTonnes: number;
    carbonRevenue: number;
    biodiversityBonus: number;
    aquiferRevenue: number;
    phytominingRevenue: number;
    annualTotal: number;
    annualP10: number;
    annualP90: number;
    annualYieldPerHa: number;
    carbonBioPerHa: number;
    waterPhytoPerHa: number;
    cumulativeTotal: number;
    compareAnnualTotal?: number;
    compareCumulativeTotal?: number;
  };
}

interface CustomChartTooltipProps {
  active?: boolean;
  payload?: RechartsTooltipPayloadItem[];
  currency: CurrencyCode;
}

function CombinedAssetTooltip({ active, payload, currency }: CustomChartTooltipProps) {
  if (!active || !payload || payload.length === 0 || !payload[0].payload) return null;
  const row = payload[0].payload;
  return (
    <div className="bg-white border border-[#DCE2DD] rounded-lg shadow-sm p-3 text-xs font-mono tabular-nums space-y-1.5 min-w-[240px]">
      <div className="font-semibold text-[#101813] border-b border-[#E6EBE7] pb-1 flex items-center justify-between gap-3">
        <span>
          Year {row.year} ({row.calendarYear})
        </span>
        <span className="text-[#0D6E4E]">NZ${row.nzuSpotProjected.toFixed(2)}/t</span>
      </div>
      <div className="flex items-center justify-between gap-4 text-[#425248]">
        <span>NZU Carbon</span>
        <span className="font-medium text-[#101813]">
          {formatMoney(row.carbonRevenue, currency, true)}
        </span>
      </div>
      <div className="flex items-center justify-between gap-4 text-[#425248]">
        <span>Biodiversity ({row.effectiveMultiplier.toFixed(2)}×)</span>
        <span className="font-medium text-[#101813]">
          {formatMoney(row.biodiversityBonus, currency, true)}
        </span>
      </div>
      <div className="flex items-center justify-between gap-4 text-[#425248]">
        <span>Waikato Aquifer</span>
        <span className="font-medium text-[#101813]">
          {formatMoney(row.aquiferRevenue, currency, true)}
        </span>
      </div>
      <div className="flex items-center justify-between gap-4 text-[#425248]">
        <span>Phytomining</span>
        <span className="font-medium text-[#101813]">
          {formatMoney(row.phytominingRevenue, currency, true)}
        </span>
      </div>
      <div className="pt-1 border-t border-[#E6EBE7] flex items-center justify-between gap-4 font-semibold text-[#0D6E4E]">
        <span>Annual Total</span>
        <span>{formatMoney(row.annualTotal, currency, true)}</span>
      </div>
      <div className="flex items-center justify-between gap-4 text-[#5A6B60]">
        <span>P10–P90 Band</span>
        <span>
          {formatMoney(row.annualP10, currency, true)}–{formatMoney(row.annualP90, currency, true)}
        </span>
      </div>
      {typeof row.compareAnnualTotal === "number" && (
        <div className="flex items-center justify-between gap-4 text-[#0284C7] font-semibold">
          <span>Compare Baseline</span>
          <span>{formatMoney(row.compareAnnualTotal, currency, true)}</span>
        </div>
      )}
    </div>
  );
}

function NzuTrajectoryTooltip({ active, payload }: Omit<CustomChartTooltipProps, "currency">) {
  if (!active || !payload || payload.length === 0 || !payload[0].payload) return null;
  const row = payload[0].payload;
  return (
    <div className="bg-white border border-[#DCE2DD] rounded-lg shadow-sm p-3 text-xs font-mono tabular-nums space-y-1 min-w-[205px]">
      <div className="font-semibold text-[#101813] border-b border-[#E6EBE7] pb-1">
        {row.calendarYear} · Year {row.year}
      </div>
      <div className="flex items-center justify-between gap-4 text-[#425248]">
        <span>Nominal NZU Spot</span>
        <span className="font-semibold text-[#0D6E4E]">NZ${row.nzuSpotProjected.toFixed(2)}</span>
      </div>
      <div className="flex items-center justify-between gap-4 text-[#425248]">
        <span>Discounted Real PV</span>
        <span className="text-[#101813]">NZ${row.nzuRealDiscounted.toFixed(2)}</span>
      </div>
      <div className="flex items-center justify-between gap-4 text-[#526358]">
        <span>Annual Carbon</span>
        <span>{Math.round(row.sequestrationTonnes).toLocaleString()} tCO₂e</span>
      </div>
    </div>
  );
}

function BiodiversityYieldTooltip({ active, payload, currency }: CustomChartTooltipProps) {
  if (!active || !payload || payload.length === 0 || !payload[0].payload) return null;
  const row = payload[0].payload;
  return (
    <div className="bg-white border border-[#DCE2DD] rounded-lg shadow-sm p-3 text-xs font-mono tabular-nums space-y-1 min-w-[215px]">
      <div className="font-semibold text-[#101813] border-b border-[#E6EBE7] pb-1">
        {row.calendarYear} · Year {row.year}
      </div>
      <div className="flex items-center justify-between gap-4 text-[#425248]">
        <span>Effective Uplift</span>
        <span className="font-semibold text-[#0D6E4E]">{row.effectiveMultiplier.toFixed(2)}×</span>
      </div>
      <div className="flex items-center justify-between gap-4 text-[#425248]">
        <span>Carbon + Bio / ha</span>
        <span className="text-[#101813]">{formatMoney(row.carbonBioPerHa, currency)}</span>
      </div>
      <div className="flex items-center justify-between gap-4 text-[#425248]">
        <span>Aquifer + Phyto / ha</span>
        <span className="text-[#101813]">{formatMoney(row.waterPhytoPerHa, currency)}</span>
      </div>
      <div className="pt-1 border-t border-[#E6EBE7] flex items-center justify-between gap-4 font-semibold text-[#101813]">
        <span>Combined / ha</span>
        <span>{formatMoney(row.annualYieldPerHa, currency)}/yr</span>
      </div>
    </div>
  );
}

const DEFAULT_LOCAL_SCENARIOS: SavedScenarioDoc[] = [
  {
    id: "local-spot",
    ownerId: "draft",
    name: "Dec 2026 Spot Baseline (NZ$50.14)",
    nzuPrice: 50.14,
    nzuEscalationPct: 2.8,
    biodiversityMultiplier: 1.28,
    resourceEscalationPct: 1.5,
    hectares: 250,
    discountRatePct: 5.5,
    enableBiodiversityUplift: true,
    enableAquiferCredits: true,
    enablePhytomining: true,
    activePluginIds: ["P01", "P03", "P06"],
    pillarAllocation: { ...DEFAULT_PILLAR_ALLOCATION },
    projected50YrGrossNzd: 525000000,
    projectedNetNpvNzd: 128000000,
    projectedIrrPct: 79.4,
  },
  {
    id: "local-mfe",
    ownerId: "draft",
    name: "MfE Reserve Floor + Full Plugins (NZ$71.00)",
    nzuPrice: 71.0,
    nzuEscalationPct: 3.4,
    biodiversityMultiplier: 1.4,
    resourceEscalationPct: 2.0,
    hectares: 250,
    discountRatePct: 5.5,
    enableBiodiversityUplift: true,
    enableAquiferCredits: true,
    enablePhytomining: true,
    activePluginIds: ["P01", "P02", "P03", "P04", "P05", "P06"],
    pillarAllocation: { ...DEFAULT_PILLAR_ALLOCATION },
    projected50YrGrossNzd: 785000000,
    projectedNetNpvNzd: 189000000,
    projectedIrrPct: 92.1,
  },
];

const DEFAULT_LOCAL_TRANCHES: CapitalTrancheDoc[] = [
  {
    id: "tr-1",
    ownerId: "draft",
    title: "Green Bond Series A",
    instrument: "green_bond",
    principalNzd: 3600000,
    couponRatePct: 5.2,
    tenorYears: 15,
    status: "drawn",
  },
  {
    id: "tr-2",
    ownerId: "draft",
    title: "Kaitiaki Stewardship Co-Invest",
    instrument: "equity",
    principalNzd: 2400000,
    couponRatePct: 9.0,
    tenorYears: 30,
    status: "committed",
  },
  {
    id: "tr-3",
    ownerId: "draft",
    title: "NZ ETS Pre-Purchase Facility",
    instrument: "carbon_forward",
    principalNzd: 1400000,
    couponRatePct: 4.1,
    tenorYears: 10,
    status: "committed",
  },
];

const DEFAULT_LOCAL_LEDGER: SettlementTxDoc[] = [
  {
    id: "tx-1",
    ownerId: "draft",
    referenceCode: "SC-2601",
    stream: "nzu_carbon",
    direction: "credit",
    units: 2800,
    unitLabel: "tCO2e",
    amountNzd: 140392,
    status: "settled",
    counterparty: "Te Whanganui-a-Tara Kaitiaki Clearing",
  },
  {
    id: "tx-2",
    ownerId: "draft",
    referenceCode: "SC-2602",
    stream: "waikato_aquifer",
    direction: "credit",
    units: 420,
    unitLabel: "ML",
    amountNzd: 176400,
    status: "pending",
    counterparty: "Waikato Regional Catchment Trust",
  },
];

function getHashMode(): AppMode {
  if (typeof window === "undefined") return "showcase";
  return window.location.hash.startsWith("#/bio-os") ? "bio-os" : "showcase";
}

export default function SylvaCoreUnifiedApp() {
  const [mode, setMode] = useState<AppMode>(getHashMode);
  const [roleView, setRoleView] = useState<RoleView>("investor");
  const [currency, setCurrency] = useState<CurrencyCode>("NZD");

  // Firebase Auth & Firestore state
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [savedScenarios, setSavedScenarios] = useState<SavedScenarioDoc[]>(DEFAULT_LOCAL_SCENARIOS);
  const [tranches, setTranches] = useState<CapitalTrancheDoc[]>(DEFAULT_LOCAL_TRANCHES);
  const [ledger, setLedger] = useState<SettlementTxDoc[]>(DEFAULT_LOCAL_LEDGER);
  const [compareScenarioId, setCompareScenarioId] = useState<string | null>(null);

  // Pillars & Telemetry state
  const [selectedPillarId, setSelectedPillarId] = useState<string>(PILLARS[0].id);
  const [copiedPromptId, setCopiedPromptId] = useState<string | null>(null);
  const [showPromptDrawer, setShowPromptDrawer] = useState<boolean>(false);
  const [imageErrors, setImageErrors] = useState<Record<string, boolean>>({});
  const [tick, setTick] = useState<number>(0);

  // December 2026 NZ ETS & 50-Year ROI Engine state
  const [nzuPrice, setNzuPrice] = useState<number>(50.14);
  const [nzuEscalationPct, setNzuEscalationPct] = useState<number>(2.8);
  const [biodiversityMultiplier, setBiodiversityMultiplier] = useState<number>(1.28);
  const [resourceEscalationPct, setResourceEscalationPct] = useState<number>(1.5);
  const [hectares, setHectares] = useState<number>(250);
  const [discountRatePct, setDiscountRatePct] = useState<number>(5.5);
  const [enableBiodiversityUplift, setEnableBiodiversityUplift] = useState<boolean>(true);
  const [enableAquiferCredits, setEnableAquiferCredits] = useState<boolean>(true);
  const [enablePhytomining, setEnablePhytomining] = useState<boolean>(true);
  const [pillarAllocation, setPillarAllocation] =
    useState<PillarAllocationMap>(DEFAULT_PILLAR_ALLOCATION);
  const [chartViewMode, setChartViewMode] = useState<"annual" | "cumulative">("annual");
  const [showConfidenceBands, setShowConfidenceBands] = useState<boolean>(true);

  // 12-Agent Bio-OS & Compounding Crisis Command Bus state
  const [activeCrises, setActiveCrises] = useState<CrisisType[]>([]);
  const [activePluginIds, setActivePluginIds] = useState<string[]>(["P01", "P03", "P06"]);
  const [selectedAgentId, setSelectedAgentId] = useState<string>("A12");

  // Geospatial basemap & OpenAI Architect Copilot state
  const [mapBasemap, setMapBasemap] = useState<MapBasemapId>("carto-voyager");
  const [openaiModel, setOpenaiModel] = useState<OpenAiModelId>("gpt-4o");
  const [aiStatus, setAiStatus] = useState<AiStatusResponse | null>(null);
  const [copilotInput, setCopilotInput] = useState<string>("");
  const [copilotLoading, setCopilotLoading] = useState<boolean>(false);
  const [copilotHistory, setCopilotHistory] = useState<CopilotEntry[]>([
    {
      id: "init-1",
      role: "assistant",
      content:
        "OpenAI Bio-OS Architect Copilot online with strict function tools. Ask me to optimize plugins for the MfE NZ$71 floor, switch the map to LINZ Aerial/Topo50, or trigger compounding crisis tests.",
      timestamp: "Ready",
      model: "gpt-4o",
    },
  ]);

  const copilotSectionRef = useRef<HTMLDivElement | null>(null);

  const refreshAiStatus = () => {
    fetch("/api/ai/status")
      .then((r) => (r.ok ? r.json() : null))
      .then((data: AiStatusResponse | null) => {
        if (data) setAiStatus(data);
      })
      .catch(() => {
        // Ignore network status check failure
      });
  };

  useEffect(() => {
    refreshAiStatus();
  }, []);

  // Boot Firestore connection check & Auth subscription
  useEffect(() => {
    testFirestoreConnection();
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        const userRef = doc(db, "users", nextUser.uid);
        try {
          await setDoc(
            userRef,
            {
              uid: nextUser.uid,
              displayName: (nextUser.displayName || "SylvaCore Operator").slice(0, 80),
              preferredView: roleView,
              preferredCurrency: currency,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            },
            { merge: true }
          );
        } catch {
          // Profile merge may fail if createdAt already exists with update rule; ignore safely
        }
      }
    });
    return () => unsub();
  }, []);

  // Firestore real-time scoped queries gated on authReady + uid
  const uid = user?.uid;
  useEffect(() => {
    if (!authReady || !uid) {
      setSavedScenarios(DEFAULT_LOCAL_SCENARIOS);
      setTranches(DEFAULT_LOCAL_TRANCHES);
      setLedger(DEFAULT_LOCAL_LEDGER);
      return;
    }

    const scenariosPath = `users/${uid}/scenarios`;
    const qScenarios = query(
      collection(db, scenariosPath),
      orderBy("updatedAt", "desc"),
      limit(25)
    );
    const unsubScenarios = onSnapshot(
      qScenarios,
      (snap) => {
        const docs = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as SavedScenarioDoc);
        setSavedScenarios(docs.length > 0 ? docs : DEFAULT_LOCAL_SCENARIOS);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, scenariosPath)
    );

    const tranchesPath = `users/${uid}/tranches`;
    const qTranches = query(
      collection(db, tranchesPath),
      orderBy("createdAt", "desc"),
      limit(25)
    );
    const unsubTranches = onSnapshot(
      qTranches,
      (snap) => {
        const docs = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as CapitalTrancheDoc);
        setTranches(docs.length > 0 ? docs : DEFAULT_LOCAL_TRANCHES);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, tranchesPath)
    );

    const ledgerPath = `users/${uid}/ledger`;
    const qLedger = query(
      collection(db, ledgerPath),
      orderBy("createdAt", "desc"),
      limit(50)
    );
    const unsubLedger = onSnapshot(
      qLedger,
      (snap) => {
        const docs = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as SettlementTxDoc);
        setLedger(docs.length > 0 ? docs : DEFAULT_LOCAL_LEDGER);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, ledgerPath)
    );

    return () => {
      unsubScenarios();
      unsubTranches();
      unsubLedger();
    };
  }, [authReady, uid]);

  // Sync mode with URL hash
  useEffect(() => {
    const onHashChange = () => setMode(getHashMode());
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  const switchMode = (nextMode: AppMode, scrollTargetId?: string) => {
    setMode(nextMode);
    const targetHash = nextMode === "bio-os" ? "#/bio-os" : "#/showcase";
    if (window.location.hash !== targetHash) {
      window.history.replaceState(null, "", targetHash);
    }
    if (scrollTargetId) {
      setTimeout(() => {
        const el = document.getElementById(scrollTargetId);
        if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 60);
    } else {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  useEffect(() => {
    const interval = setInterval(() => setTick((prev) => prev + 1), 2400);
    return () => clearInterval(interval);
  }, []);

  const pluginTotals = useMemo(() => {
    const active = YIELD_PLUGINS.filter((p) => activePluginIds.includes(p.id));
    const carbonBoost = active.reduce((sum, p) => sum + p.carbonBoostPct, 0);
    const aquiferBoost = active.reduce((sum, p) => sum + p.aquiferBoostPct, 0);
    const phytominingBoost = active.reduce((sum, p) => sum + p.phytominingBoostPct, 0);
    const memoryKb = active.reduce((sum, p) => sum + p.memoryKb, 0);
    return {
      count: active.length,
      carbonMultiplier: 1 + carbonBoost / 100,
      aquiferMultiplier: 1 + aquiferBoost / 100,
      phytominingMultiplier: 1 + phytominingBoost / 100,
      carbonBoost,
      aquiferBoost,
      phytominingBoost,
      memoryKb,
    };
  }, [activePluginIds]);

  const compareScenario = useMemo(
    () => savedScenarios.find((s) => s.id === compareScenarioId) ?? null,
    [savedScenarios, compareScenarioId]
  );

  const roiModel = useMemo(
    () =>
      computeRoiForecast({
        nzuPrice,
        nzuEscalationPct,
        biodiversityMultiplier,
        resourceEscalationPct,
        hectares,
        discountRatePct,
        enableBiodiversityUplift,
        enableAquiferCredits,
        enablePhytomining,
        carbonMultiplier: pluginTotals.carbonMultiplier,
        aquiferMultiplier: pluginTotals.aquiferMultiplier,
        phytominingMultiplier: pluginTotals.phytominingMultiplier,
        pillarAllocation,
        compareScenario,
      }),
    [
      nzuPrice,
      nzuEscalationPct,
      biodiversityMultiplier,
      resourceEscalationPct,
      hectares,
      discountRatePct,
      enableBiodiversityUplift,
      enableAquiferCredits,
      enablePhytomining,
      pluginTotals,
      pillarAllocation,
      compareScenario,
    ]
  );

  // Calibrated 12 Agents state supporting compounding crises
  const liveAgents = useMemo(() => {
    return INITIAL_AGENTS.map((agent, idx) => {
      const matchedCrises = activeCrises.filter((c) => agent.affectedBy.includes(c));
      const isCrisisHit = matchedCrises.length > 0;
      const pluginBoosted = YIELD_PLUGINS.some(
        (p) => activePluginIds.includes(p.id) && p.targetAgents.includes(agent.id)
      );

      const wave = Math.sin(tick * 0.8 + idx * 0.9) * 3;
      const crisisBoost = matchedCrises.length * agent.crisisLoadDelta;
      const rawLoad =
        agent.baseLoadPct + crisisBoost + (pluginBoosted ? 6 : 0) + wave;
      const loadPct = Math.max(12, Math.min(98, Math.round(rawLoad)));

      const latencyJitter = Math.cos(tick * 1.1 + idx) * 0.15;
      const rawLatency =
        agent.baseLatencyMs +
        matchedCrises.length * 0.6 +
        (pluginBoosted ? 0.12 : 0) +
        latencyJitter;
      const latencyMs = Number(Math.max(1.1, Math.min(4.9, rawLatency)).toFixed(1));

      let status: AgentStateLabel = "Verified";
      if (isCrisisHit) {
        status = "Mitigating";
      } else if (pluginBoosted && loadPct > 65) {
        status = "Rebalancing";
      }

      const primaryCrisis = matchedCrises[0] ?? activeCrises[0] ?? "nominal";
      return {
        ...agent,
        loadPct,
        latencyMs,
        status,
        pluginBoosted,
        note: agent.crisisNote[primaryCrisis],
      };
    });
  }, [tick, activeCrises, activePluginIds]);

  const selectedPillar = useMemo(
    () => PILLARS.find((p) => p.id === selectedPillarId) ?? PILLARS[0],
    [selectedPillarId]
  );

  const selectedAgent = useMemo(
    () => liveAgents.find((a) => a.id === selectedAgentId) ?? liveAgents[0],
    [liveAgents, selectedAgentId]
  );

  const combinedCrisisStats = useMemo(() => {
    if (activeCrises.length === 0) {
      return {
        label: "Nominal Baseline",
        recoveryMinutes: 0,
        yieldDragPct: 0,
        steps: [
          {
            step: "01",
            agent: "A12 Sentinel",
            latencyMs: 1.4,
            action: "GeoNet & MetService telemetry sweep nominal (0 anomalies).",
          },
          {
            step: "02",
            agent: "A04 Verifier",
            latencyMs: 2.3,
            action: "Hourly NZU sequestration & aquifer proof batch signed.",
          },
          {
            step: "03",
            agent: "A03 Arbiter",
            latencyMs: 3.1,
            action: "Waikato recharge basins balanced across catchment.",
          },
          {
            step: "04",
            agent: "A10 Clearing",
            latencyMs: 3.8,
            action: `${biodiversityMultiplier.toFixed(2)}× biodiversity dividend ledger synchronized.`,
          },
        ],
      };
    }

    const steps = activeCrises.flatMap((c, ci) =>
      CRISIS_PROFILES[c].wasiSteps.slice(0, 2).map((s, si) => ({
        ...s,
        step: `0${ci * 2 + si + 1}`,
      }))
    );

    return {
      label: activeCrises.map((c) => CRISIS_PROFILES[c].label).join(" + "),
      recoveryMinutes: activeCrises.reduce(
        (sum, c) => sum + CRISIS_PROFILES[c].recoveryMinutes,
        0
      ),
      yieldDragPct: activeCrises.reduce(
        (sum, c) => sum + CRISIS_PROFILES[c].yieldDragPct,
        0
      ),
      steps,
    };
  }, [activeCrises, biodiversityMultiplier]);

  const togglePlugin = (pluginId: string) => {
    setActivePluginIds((prev) =>
      prev.includes(pluginId) ? prev.filter((id) => id !== pluginId) : [...prev, pluginId]
    );
  };

  const toggleCrisis = (crisis: CrisisType) => {
    setActiveCrises((prev) =>
      prev.includes(crisis) ? prev.filter((c) => c !== crisis) : [...prev, crisis]
    );
  };

  const updatePillarWeight = (pillarId: string, val: number) => {
    setPillarAllocation((prev) => ({
      ...prev,
      [pillarId]: Math.max(0, Math.min(100, val)),
    }));
  };

  const totalAllocationWeight = Object.values(pillarAllocation).reduce((a, b) => a + b, 0);

  const handleCopyPrompt = async (pillar: PillarSpec) => {
    try {
      await navigator.clipboard.writeText(pillar.prompt);
      setCopiedPromptId(pillar.id);
      setTimeout(() => setCopiedPromptId(null), 2000);
    } catch {
      // Ignore clipboard denials in sandboxed iframes
    }
  };

  const resetEconomicDefaults = () => {
    setNzuPrice(50.14);
    setNzuEscalationPct(2.8);
    setBiodiversityMultiplier(1.28);
    setResourceEscalationPct(1.5);
    setHectares(250);
    setDiscountRatePct(5.5);
    setEnableBiodiversityUplift(true);
    setEnableAquiferCredits(true);
    setEnablePhytomining(true);
    setPillarAllocation(DEFAULT_PILLAR_ALLOCATION);
  };

  const handleExportCsv = () => {
    const headers = [
      "Year",
      "Calendar_Year",
      "Hectares",
      "NZU_Spot_Projected_NZD",
      "Biodiversity_Multiplier",
      "Sequestration_tCO2e",
      "Base_Carbon_NZD",
      "Biodiversity_Uplift_NZD",
      "Waikato_Aquifer_Credits_NZD",
      "Phytomining_NZD",
      "Annual_Total_NZD",
      "Annual_P10_NZD",
      "Annual_P90_NZD",
      "Cumulative_Total_NZD",
      "Discounted_PV_NZD",
    ];

    const lines = [
      headers.join(","),
      ...roiModel.rows.map((r) =>
        [
          r.year,
          r.calendarYear,
          hectares,
          r.nzuSpotProjected.toFixed(2),
          r.effectiveMultiplier.toFixed(3),
          r.sequestrationTonnes.toFixed(2),
          r.carbonRevenue.toFixed(2),
          r.biodiversityBonus.toFixed(2),
          r.aquiferRevenue.toFixed(2),
          r.phytominingRevenue.toFixed(2),
          r.annualTotal.toFixed(2),
          r.annualP10.toFixed(2),
          r.annualP90.toFixed(2),
          r.cumulativeTotal.toFixed(2),
          r.discountedTotal.toFixed(2),
        ].join(",")
      ),
    ];

    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute(
      "download",
      `sylvacore-50yr-nz-ets-roi-${hectares}ha-nzu-${nzuPrice.toFixed(2)}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // Auth & Firestore CRUD Handlers
  const handleSignIn = async () => {
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      console.error("Sign-in error:", err);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
  };

  const recordSupabaseEvent = async (
    eventType: "scenario_saved" | "workspace_snapshot",
    payload: Record<string, unknown>
  ) => {
    if (!user) return;
    try {
      const token = await user.getIdToken();
      const response = await fetch("/api/supabase/events", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ eventType, payload }),
      });
      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error || `Supabase event mirror failed (HTTP ${response.status}).`);
      }
    } catch (error) {
      // Firestore remains the primary transactional store; telemetry mirroring is best-effort.
      console.warn("SylvaCore Supabase event mirror unavailable:", error);
    }
  };

  const handleSaveScenario = async (name: string) => {
    const payload: Omit<SavedScenarioDoc, "id"> = {
      ownerId: user?.uid ?? "draft",
      name: name.slice(0, 80),
      nzuPrice,
      nzuEscalationPct,
      biodiversityMultiplier,
      resourceEscalationPct,
      hectares,
      discountRatePct,
      enableBiodiversityUplift,
      enableAquiferCredits,
      enablePhytomining,
      activePluginIds: [...activePluginIds],
      pillarAllocation: { ...pillarAllocation },
      projected50YrGrossNzd: Math.round(roiModel.gross50Yr),
      projectedNetNpvNzd: Math.round(roiModel.netNpv),
      projectedIrrPct: roiModel.irrPct,
    };

    if (!user) {
      setSavedScenarios((prev) => [{ id: `local-${Date.now()}`, ...payload }, ...prev]);
      return;
    }

    const colPath = `users/${user.uid}/scenarios`;
    try {
      const savedScenario = await addDoc(collection(db, colPath), {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await recordSupabaseEvent("scenario_saved", {
        scenarioId: savedScenario.id,
        scenarioName: payload.name,
        hectares: payload.hectares,
        activePluginCount: payload.activePluginIds.length,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, colPath);
    }
  };

  const handleLoadScenario = (sc: SavedScenarioDoc) => {
    setNzuPrice(sc.nzuPrice);
    setNzuEscalationPct(sc.nzuEscalationPct);
    setBiodiversityMultiplier(sc.biodiversityMultiplier);
    setResourceEscalationPct(sc.resourceEscalationPct);
    setHectares(sc.hectares);
    setDiscountRatePct(sc.discountRatePct);
    setEnableBiodiversityUplift(sc.enableBiodiversityUplift);
    setEnableAquiferCredits(sc.enableAquiferCredits);
    setEnablePhytomining(sc.enablePhytomining);
    setActivePluginIds(sc.activePluginIds);
    setPillarAllocation(sc.pillarAllocation);
  };

  const handleDeleteScenario = async (scenarioId: string) => {
    if (compareScenarioId === scenarioId) setCompareScenarioId(null);
    if (!user || scenarioId.startsWith("local-")) {
      setSavedScenarios((prev) => prev.filter((s) => s.id !== scenarioId));
      return;
    }
    const docPath = `users/${user.uid}/scenarios/${scenarioId}`;
    try {
      await deleteDoc(doc(db, docPath));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, docPath);
    }
  };

  const handleAddTranche = async (input: {
    title: string;
    instrument: TrancheInstrument;
    principalNzd: number;
    couponRatePct: number;
    tenorYears: number;
  }) => {
    if (!user) {
      setTranches((prev) => [
        {
          id: `tr-${Date.now()}`,
          ownerId: "draft",
          ...input,
          status: "committed",
        },
        ...prev,
      ]);
      return;
    }
    const colPath = `users/${user.uid}/tranches`;
    try {
      const createdTranche = await addDoc(collection(db, colPath), {
        ownerId: user.uid,
        ...input,
        status: "committed",
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await recordSupabaseEvent("workspace_snapshot", {
        entity: "capital_tranche",
        operation: "created",
        recordId: createdTranche.id,
        instrument: input.instrument,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, colPath);
    }
  };

  const handleAdvanceTrancheStatus = async (tr: CapitalTrancheDoc) => {
    const nextStatus = tr.status === "committed" ? "drawn" : "settled";
    if (!user || tr.id.startsWith("tr-")) {
      setTranches((prev) =>
        prev.map((item) => (item.id === tr.id ? { ...item, status: nextStatus } : item))
      );
      return;
    }
    const docPath = `users/${user.uid}/tranches/${tr.id}`;
    try {
      await updateDoc(doc(db, docPath), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, docPath);
    }
  };

  const handleDeleteTranche = async (tr: CapitalTrancheDoc) => {
    if (!user || tr.id.startsWith("tr-")) {
      setTranches((prev) => prev.filter((item) => item.id !== tr.id));
      return;
    }
    const docPath = `users/${user.uid}/tranches/${tr.id}`;
    try {
      await deleteDoc(doc(db, docPath));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, docPath);
    }
  };

  const handleAddLedgerTx = async (input: {
    referenceCode: string;
    stream: LedgerStream;
    direction: "credit" | "debit";
    units: number;
    unitLabel: string;
    amountNzd: number;
    counterparty: string;
  }) => {
    if (!user) {
      setLedger((prev) => [
        {
          id: `tx-${Date.now()}`,
          ownerId: "draft",
          ...input,
          status: "pending",
        },
        ...prev,
      ]);
      return;
    }
    const colPath = `users/${user.uid}/ledger`;
    try {
      const createdLedgerEntry = await addDoc(collection(db, colPath), {
        ownerId: user.uid,
        ...input,
        status: "pending",
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await recordSupabaseEvent("workspace_snapshot", {
        entity: "ledger_entry",
        operation: "created",
        recordId: createdLedgerEntry.id,
        stream: input.stream,
        direction: input.direction,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, colPath);
    }
  };

  const handleSettleLedgerTx = async (tx: SettlementTxDoc) => {
    if (!user || tx.id.startsWith("tx-")) {
      setLedger((prev) =>
        prev.map((item) => (item.id === tx.id ? { ...item, status: "settled" } : item))
      );
      return;
    }
    const docPath = `users/${user.uid}/ledger/${tx.id}`;
    try {
      await updateDoc(doc(db, docPath), {
        status: "settled",
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, docPath);
    }
  };

  const handleDeleteLedgerTx = async (tx: SettlementTxDoc) => {
    if (!user || tx.id.startsWith("tx-")) {
      setLedger((prev) => prev.filter((item) => item.id !== tx.id));
      return;
    }
    const docPath = `users/${user.uid}/ledger/${tx.id}`;
    try {
      await deleteDoc(doc(db, docPath));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, docPath);
    }
  };

  // Apply Gemini Function Calling Actions directly to live UI state
  const applyCopilotActions = (actions: CopilotAction[]): string[] => {
    const labels: string[] = [];
    for (const act of actions) {
      if (act.type === "setNzuPreset") {
        const price = Number(act.args.nzuPrice);
        if (Number.isFinite(price) && price >= 10 && price <= 500) {
          setNzuPrice(price);
          labels.push(`NZU Spot -> NZ$${price.toFixed(2)}`);
        }
        if (typeof act.args.escalationPct === "number") {
          const esc = Math.max(0, Math.min(6, act.args.escalationPct));
          setNzuEscalationPct(esc);
          labels.push(`NZU Escalation -> +${esc.toFixed(1)}%/yr`);
        }
      } else if (act.type === "toggleYieldPlugin") {
        const pid = String(act.args.pluginId || "");
        const enabled = Boolean(act.args.enabled);
        if (YIELD_PLUGINS.some((p) => p.id === pid)) {
          setActivePluginIds((prev) =>
            enabled
              ? prev.includes(pid)
                ? prev
                : [...prev, pid]
              : prev.filter((id) => id !== pid)
          );
          labels.push(`${pid} -> ${enabled ? "Active" : "Disabled"}`);
        }
      } else if (act.type === "setCrisisScenario") {
        const list = Array.isArray(act.args.crises)
          ? (act.args.crises.filter((c) =>
              ["cyclone", "quake", "pathogen"].includes(String(c))
            ) as CrisisType[])
          : [];
        setActiveCrises(list);
        labels.push(list.length > 0 ? `Crisis -> ${list.join(" + ")}` : "Crisis -> Nominal");
      } else if (act.type === "focusPillar") {
        const pid = String(act.args.pillarId || "");
        if (PILLARS.some((p) => p.id === pid)) {
          setSelectedPillarId(pid);
          labels.push(`Focused -> ${pid}`);
        }
      } else if (act.type === "setMapBasemap") {
        const bid = String(act.args.basemapId || "") as MapBasemapId;
        const validBasemaps: MapBasemapId[] = [
          "osm",
          "carto-dark",
          "carto-voyager",
          "esri-satellite",
          "opentopomap",
          "linz-aerial",
          "linz-topo",
        ];
        if (validBasemaps.includes(bid)) {
          setMapBasemap(bid);
          labels.push(`Map -> ${bid}`);
        }
      }
    }
    return labels;
  };

  const sendCopilotQuery = async (overrideQuery?: string) => {
    const queryText = (overrideQuery ?? copilotInput).trim();
    if (!queryText || copilotLoading) return;

    const userEntry: CopilotEntry = {
      id: `u-${Date.now()}`,
      role: "user",
      content: queryText,
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    };

    const priorTurns = copilotHistory
      .filter((e) => e.id !== "init-1" && (e.role === "user" || e.role === "assistant"))
      .slice(-8)
      .map((e) => ({ role: e.role, content: e.content }));

    setCopilotHistory((prev) => [...prev, userEntry]);
    if (!overrideQuery) setCopilotInput("");
    setCopilotLoading(true);

    try {
      const response = await fetch("/api/copilot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: queryText,
          model: openaiModel,
          history: priorTurns,
          context: {
            mode,
            roleView,
            currency,
            mapBasemap,
            selectedPillarId,
            nzuPrice,
            nzuEscalationPct,
            biodiversityMultiplier,
            hectares,
            activeCrises,
            activePlugins: activePluginIds,
            agentSummary: liveAgents.map((a) => ({
              id: a.id,
              name: a.name,
              status: a.status,
              loadPct: a.loadPct,
              latencyMs: a.latencyMs,
            })),
          },
        }),
      });

      const data = (await response.json()) as {
        answer?: string;
        actions?: CopilotAction[];
        error?: string;
        model?: string;
        usage?: { promptTokens: number; completionTokens: number; totalTokens: number };
        latencyMs?: number;
      };

      if (!response.ok || !data.answer) {
        throw new Error(data.error || `Request failed (${response.status})`);
      }

      const appliedLabels = data.actions ? applyCopilotActions(data.actions) : [];
      refreshAiStatus();

      setCopilotHistory((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          content: data.answer!,
          timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
          model: data.model ?? openaiModel,
          appliedActions: appliedLabels,
          usage: data.usage,
          latencyMs: data.latencyMs,
        },
      ]);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to reach OpenAI Bio-OS Copilot.";
      setCopilotHistory((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: "error",
          content: msg,
          timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        },
      ]);
    } finally {
      setCopilotLoading(false);
    }
  };

  const maxBusLatency = useMemo(
    () => Math.max(...liveAgents.map((a) => a.latencyMs)).toFixed(1),
    [liveAgents]
  );

  return (
    <div className="sylvacore-shell min-h-screen text-[#101813] flex flex-col">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 bg-[#F6F8F6]/95 backdrop-blur-sm border-b border-[#DCE2DD]">
        <div className="max-w-[1360px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#/showcase"
            onClick={(e) => {
              e.preventDefault();
              switchMode("showcase");
            }}
            className="font-display text-xl font-bold tracking-tight text-[#101813] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#0D6E4E] rounded"
          >
            SylvaCore
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#47554D]">
            <button
              type="button"
              onClick={() => switchMode("showcase", "pillars")}
              className={`hover:text-[#101813] transition-colors whitespace-nowrap shrink-0 cursor-pointer py-1 border-b-2 ${
                mode === "showcase" ? "border-[#0D6E4E] text-[#101813]" : "border-transparent"
              }`}
            >
              Six Pillars
            </button>
            <button
              type="button"
              onClick={() => switchMode("showcase", "roi-engine")}
              className="hover:text-[#101813] transition-colors whitespace-nowrap shrink-0 cursor-pointer py-1 border-b-2 border-transparent"
            >
              NZ ETS ROI
            </button>
            <button
              type="button"
              onClick={() => switchMode("showcase", "financial-integration")}
              className="hover:text-[#101813] transition-colors whitespace-nowrap shrink-0 cursor-pointer py-1 border-b-2 border-transparent"
            >
              Financial Ledger
            </button>
            <button
              type="button"
              onClick={() => switchMode("showcase", "integration-readiness")}
              className="hover:text-[#101813] transition-colors whitespace-nowrap shrink-0 cursor-pointer py-1 border-b-2 border-transparent"
            >
              Integrations
            </button>
            <button
              type="button"
              onClick={() => switchMode("bio-os")}
              className={`hover:text-[#101813] transition-colors whitespace-nowrap shrink-0 cursor-pointer py-1 border-b-2 ${
                mode === "bio-os" ? "border-[#0D6E4E] text-[#101813]" : "border-transparent"
              }`}
            >
              12-Agent Bio-OS
            </button>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => switchMode("showcase", "integration-readiness")}
              className="md:hidden inline-flex items-center rounded-lg border border-[#bfd1c4] bg-white/80 px-2.5 py-2 text-xs font-semibold text-[#24543b] hover:bg-[#e8f1eb]"
            >
              Integrations
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0D6E4E] hover:bg-[#09573D] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0D6E4E]"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Export ROI CSV</span>
            </button>
          </div>
        </div>
      </header>

      {/* Workspace Mode Switcher, Role View & Calibration Strip */}
      <div className="border-b border-[#DCE2DD] bg-white no-print">
        <div className="max-w-[1360px] mx-auto px-6 py-3 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1 p-1 bg-[#EFF3F0] rounded-lg border border-[#DCE2DD]">
              <button
                type="button"
                onClick={() => switchMode("showcase")}
                className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  mode === "showcase"
                    ? "bg-white text-[#101813] shadow-xs"
                    : "text-[#4D5D53] hover:text-[#101813]"
                }`}
              >
                Showcase & Investor ROI
              </button>
              <button
                type="button"
                onClick={() => switchMode("bio-os")}
                className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  mode === "bio-os"
                    ? "bg-[#101813] text-white shadow-xs"
                    : "text-[#4D5D53] hover:text-[#101813]"
                }`}
              >
                Live 12-Agent Bio-OS
              </button>
            </div>

            {/* Stakeholder Perspective Switcher */}
            <div className="flex items-center gap-1 p-1 bg-[#F6F8F6] rounded-lg border border-[#DCE2DD]">
              {(
                [
                  { id: "investor", label: "Investor" },
                  { id: "kaitiaki", label: "Kaitiaki" },
                  { id: "engineer", label: "Engineer" },
                ] as const
              ).map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setRoleView(r.id)}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    roleView === r.id
                      ? "bg-[#0D6E4E] text-white"
                      : "text-[#526358] hover:text-[#101813]"
                  }`}
                >
                  {r.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs text-[#4D5D53] font-mono tabular-nums">
            <span>Dec 2026 NZU: NZ${nzuPrice.toFixed(2)}/t</span>
            <span aria-hidden="true">·</span>
            <span>IRR: {roiModel.irrPct.toFixed(1)}%</span>
            <span aria-hidden="true">·</span>
            <span>{CURRENCY_CONFIG[currency].label} ({currency})</span>
            <span aria-hidden="true">·</span>
            <span
              className={
                activeCrises.length === 0
                  ? "text-[#0D6E4E] font-medium"
                  : "text-[#B91C1C] font-semibold"
              }
            >
              Bus: {activeCrises.length === 0 ? "Nominal" : `${activeCrises.length} Alert`} (
              {maxBusLatency} ms)
            </span>
          </div>
        </div>
      </div>

      {/* MAIN CONTENT */}
      <main className="flex-1">
        {mode === "showcase" ? (
          <div className="max-w-[1360px] mx-auto px-6 py-10 space-y-16">
            {/* Hero Split (Balanced 2-column items-stretch) */}
            <section className="space-y-8">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
                <div className="lg:col-span-6 flex flex-col justify-between bg-white border border-[#DCE2DD] rounded-xl p-8 lg:p-10">
                  <div className="space-y-5">
                    <div className="text-xs font-medium text-[#0D6E4E] flex items-center gap-2">
                      <span>Aotearoa Living Infrastructure</span>
                      <span aria-hidden="true">·</span>
                      <span>December 2026 NZ ETS Calibration</span>
                    </div>
                    <h1
                      className="font-display font-bold tracking-tight text-[#101813] leading-[1.08]"
                      style={{
                        fontSize: "clamp(2.15rem, 3.6vw, 3.35rem)",
                        textWrap: "balance",
                      }}
                    >
                      Living civil systems engineered to compound ecological capital.
                    </h1>
                    <p className="text-base text-[#425248] leading-relaxed max-w-xl">
                      SylvaCore unifies six bio-engineered Aotearoa pillars—pairing autonomous
                      Pukekohe soil-farming rovers, mass-timber bioclinics, and Waikato
                      phytomining biofoundries with institutional project finance and a sub-5ms
                      Bio-OS.
                    </p>
                  </div>

                  <div className="pt-8 flex flex-wrap items-center gap-4 no-print">
                    <button
                      type="button"
                      onClick={() => switchMode("bio-os")}
                      className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-[#0D6E4E] hover:bg-[#09573D] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <span>Open 12-Agent Bio-OS</span>
                      <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => switchMode("showcase", "financial-integration")}
                      className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-[#101813] bg-[#EFF3F0] hover:bg-[#E2E8E3] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Sliders className="w-4 h-4" aria-hidden="true" />
                      <span>Financial Integration</span>
                    </button>
                  </div>
                </div>

                {/* Right Column: Featured Pillar Visual */}
                <div className="lg:col-span-6 relative rounded-xl overflow-hidden border border-[#DCE2DD] bg-[#16201A] min-h-[360px]">
                  {!imageErrors[selectedPillar.id] ? (
                    <img
                      src={selectedPillar.imageSrc}
                      alt={selectedPillar.title}
                      referrerPolicy="no-referrer"
                      onError={() =>
                        setImageErrors((prev) => ({ ...prev, [selectedPillar.id]: true }))
                      }
                      className="w-full h-full object-cover lg:absolute lg:inset-0"
                    />
                  ) : (
                    <div className="w-full h-full min-h-[360px] flex flex-col items-center justify-center p-8 text-center bg-gradient-to-br from-[#16241C] to-[#0D1611] text-[#D8E5DC]">
                      <Layers className="w-8 h-8 mb-3 text-[#4ADE80]" aria-hidden="true" />
                      <p className="font-display text-lg font-semibold">{selectedPillar.title}</p>
                      <p className="text-xs text-[#9BB0A2] mt-1">{selectedPillar.region}</p>
                    </div>
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-transparent pointer-events-none" />
                  <div className="absolute bottom-0 inset-x-0 p-6 text-white">
                    <div className="text-xs text-white/80 font-mono tabular-nums flex flex-wrap items-center gap-2 mb-1.5">
                      <span>Pillar {selectedPillar.index}</span>
                      <span aria-hidden="true">·</span>
                      <span>{selectedPillar.region}</span>
                      <span aria-hidden="true">·</span>
                      <span>{selectedPillar.carbonRate} tCO₂e/ha/yr</span>
                    </div>
                    <h2 className="font-display text-xl font-semibold tracking-tight">
                      {selectedPillar.title}
                    </h2>
                  </div>
                </div>
              </div>

              {/* Full-Width 4-Column KPI Strip */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border border-[#DCE2DD] rounded-xl bg-white divide-y sm:divide-y-0 sm:divide-x divide-[#DCE2DD]">
                <div className="p-5">
                  <p className="text-xs font-medium text-[#526358]">NZ ETS Benchmark Spot</p>
                  <p className="mt-1.5 text-2xl font-mono font-semibold tabular-nums text-[#101813]">
                    NZ${nzuPrice.toFixed(2)}
                    <span className="text-xs font-normal text-[#63756A] ml-1.5">/ tCO₂e</span>
                  </p>
                  <p className="mt-1 text-xs text-[#0D6E4E]">
                    2075 forecast NZ${roiModel.year50NzuSpot.toFixed(2)}/t
                  </p>
                </div>
                <div className="p-5">
                  <p className="text-xs font-medium text-[#526358]">
                    50-Year Stacked Revenue ({currency})
                  </p>
                  <p className="mt-1.5 text-2xl font-mono font-semibold tabular-nums text-[#101813]">
                    {formatMoney(roiModel.gross50Yr, currency, true)}
                    <span className="text-xs font-normal text-[#63756A] ml-1.5">
                      ({hectares} ha)
                    </span>
                  </p>
                  <p className="mt-1 text-xs text-[#526358] tabular-nums">
                    NPV {formatMoney(roiModel.netNpv, currency, true)} · IRR{" "}
                    {roiModel.irrPct.toFixed(1)}%
                  </p>
                </div>
                <div className="p-5">
                  <p className="text-xs font-medium text-[#526358]">Stacked Ecological Uplift</p>
                  <p className="mt-1.5 text-2xl font-mono font-semibold tabular-nums text-[#101813]">
                    {enableBiodiversityUplift ? `${biodiversityMultiplier.toFixed(2)}×` : "1.00×"}
                    <span className="text-xs font-normal text-[#63756A] ml-1.5">+ NZ$420/ML</span>
                  </p>
                  <p className="mt-1 text-xs text-[#526358] tabular-nums">
                    Blended {roiModel.blendedCarbonRate.toFixed(1)} tCO₂e/ha/yr
                  </p>
                </div>
                <div className="p-5">
                  <p className="text-xs font-medium text-[#526358]">Neuro-Symbolic Bus</p>
                  <p className="mt-1.5 text-2xl font-mono font-semibold tabular-nums text-[#101813]">
                    {maxBusLatency}
                    <span className="text-xs font-normal text-[#63756A] ml-1.5">ms max WASI</span>
                  </p>
                  <p className="mt-1 text-xs text-[#0D6E4E]">
                    12 agents · {pluginTotals.count}/6 plugins active
                  </p>
                </div>
              </div>
            </section>

            {/* Section 1: Interactive Six Civilization Pillars Gallery & Geospatial Map */}
            <section id="pillars" className="space-y-6 scroll-mt-24">
              <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#DCE2DD] pb-5">
                <div>
                  <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#101813]">
                    Six Civilization Pillars & Aotearoa Sites
                  </h2>
                  <p className="mt-1.5 text-sm text-[#4D5D53] max-w-2xl">
                    Select any pillar to inspect live telemetry, AI Studio generation prompts,
                    linked Bio-OS agents, and live GeoNet seismic conditions.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowPromptDrawer((v) => !v)}
                  className="px-4 py-2 text-xs font-semibold text-[#101813] bg-white border border-[#DCE2DD] hover:bg-[#EFF3F0] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer no-print"
                >
                  {showPromptDrawer ? "Hide Generation Prompts" : "View AI Studio Prompts"}
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                {PILLARS.map((pillar) => {
                  const isActive = pillar.id === selectedPillar.id;
                  return (
                    <button
                      key={pillar.id}
                      type="button"
                      onClick={() => setSelectedPillarId(pillar.id)}
                      className={`group text-left rounded-xl overflow-hidden border transition-all cursor-pointer bg-white focus-visible:outline-2 focus-visible:outline-[#0D6E4E] ${
                        isActive
                          ? "border-[#0D6E4E] ring-2 ring-[#0D6E4E]/20"
                          : "border-[#DCE2DD] hover:border-[#9EB0A4]"
                      }`}
                    >
                      <div className="relative aspect-video bg-[#16201A] overflow-hidden">
                        {!imageErrors[pillar.id] ? (
                          <img
                            src={pillar.imageSrc}
                            alt={pillar.title}
                            referrerPolicy="no-referrer"
                            onError={() =>
                              setImageErrors((prev) => ({ ...prev, [pillar.id]: true }))
                            }
                            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-xs text-white/70">
                            {pillar.title}
                          </div>
                        )}
                        <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent" />
                        <div className="absolute bottom-3 left-3.5 right-3.5 flex items-center justify-between text-[11px] font-mono tabular-nums text-white/95">
                          <span>
                            {pillar.index} · {pillar.region}
                          </span>
                          <span>+{pillar.carbonRate} tCO₂e/ha</span>
                        </div>
                      </div>
                      <div className="p-4">
                        <div className="text-xs text-[#5A6B60] mb-1">
                          {pillar.category} · Weight {pillarAllocation[pillar.id] ?? 0}%
                        </div>
                        <h3 className="font-display text-base font-semibold text-[#101813] leading-snug">
                          {pillar.title}
                        </h3>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Active Pillar Deep Inspection Panel */}
              <div className="bg-white border border-[#DCE2DD] rounded-xl p-6 lg:p-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
                <div className="lg:col-span-7 space-y-4">
                  <div className="text-xs text-[#526358] flex flex-wrap items-center gap-2">
                    <span>Pillar {selectedPillar.index}</span>
                    <span aria-hidden="true">·</span>
                    <span>{selectedPillar.region}</span>
                    <span aria-hidden="true">·</span>
                    <span>Agents {selectedPillar.linkedAgentIds.join(", ")}</span>
                  </div>
                  <h3 className="font-display text-2xl font-bold text-[#101813]">
                    {selectedPillar.title}
                  </h3>
                  <p className="text-sm text-[#425248] leading-relaxed">{selectedPillar.summary}</p>

                  {(showPromptDrawer || copiedPromptId === selectedPillar.id) && (
                    <div className="mt-4 pt-4 border-t border-[#E6EBE7] space-y-2">
                      <div className="flex items-center justify-between gap-4">
                        <span className="text-xs font-semibold text-[#101813]">
                          AI Studio Generation Prompt
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopyPrompt(selectedPillar)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#101813] bg-[#EFF3F0] hover:bg-[#E1E7E2] rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0"
                        >
                          {copiedPromptId === selectedPillar.id ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-[#0D6E4E]" aria-hidden="true" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Copy Prompt</span>
                            </>
                          )}
                        </button>
                      </div>
                      <p className="text-xs font-mono text-[#425248] bg-[#F6F8F6] p-3.5 rounded-lg border border-[#E2E8E3] leading-relaxed">
                        {selectedPillar.prompt}
                      </p>
                    </div>
                  )}
                </div>

                <div className="lg:col-span-5 grid grid-cols-2 gap-px bg-[#DCE2DD] border border-[#DCE2DD] rounded-lg overflow-hidden">
                  {selectedPillar.telemetry.map((metric, idx) => {
                    const offset = Math.sin(tick * 0.9 + idx * 1.4) * metric.variance;
                    const val = (metric.baseValue + offset).toFixed(metric.decimals);
                    return (
                      <div key={metric.label} className="bg-[#FAFBF9] p-4">
                        <div className="text-xs text-[#5A6B60]">{metric.label}</div>
                        <div className="mt-1.5 text-xl font-mono font-semibold tabular-nums text-[#101813]">
                          {val}
                        </div>
                        <div className="mt-0.5 text-[11px] font-mono text-[#6B7D72]">
                          {metric.unit}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Aotearoa Multi-Basemap Geospatial Map + LINZ Survey & Live GeoNet Feed */}
              <Suspense fallback={PANEL_FALLBACK}>
                <AotearoaSiteMap
                  selectedPillarId={selectedPillarId}
                  onSelectPillar={(pid) => setSelectedPillarId(pid)}
                  basemapId={mapBasemap}
                  onChangeBasemap={(bid) => setMapBasemap(bid)}
                />
              </Suspense>
            </section>

            {/* Section 2: December 2026 NZ ETS (NZU) & 50-Year ROI Engine */}
            <section id="roi-engine" className="space-y-6 scroll-mt-24">
              <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#DCE2DD] pb-5">
                <div>
                  <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#101813]">
                    December 2026 NZ ETS & 50-Year ROI Engine
                  </h2>
                  <p className="mt-1.5 text-sm text-[#4D5D53] max-w-2xl">
                    Adjust NZU escalation, biodiversity multipliers, pillar allocation weights, and
                    economic rates to inspect IRR, P10/P90 uncertainty bands, and sensitivity.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleExportCsv}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#101813] bg-white border border-[#DCE2DD] hover:bg-[#EFF3F0] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer no-print"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Export 50-Year ROI CSV</span>
                </button>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
                {/* Left Calibration & Pillar Allocation Controls */}
                <div className="lg:col-span-4 bg-white border border-[#DCE2DD] rounded-xl p-6 space-y-6">
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#101813]">
                        December 2026 NZU Pricing Presets
                      </span>
                      <button
                        type="button"
                        onClick={resetEconomicDefaults}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-[#526358] hover:text-[#101813] cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <RotateCcw className="w-3 h-3" aria-hidden="true" />
                        <span>Reset</span>
                      </button>
                    </div>
                    <div className="grid grid-cols-1 gap-2">
                      {[
                        { label: "Secondary Spot · NZ$50.14", value: 50.14 },
                        { label: "MfE Auction Reserve Floor · NZ$71.00", value: 71.0 },
                        { label: "CCR Tier 1 Trigger · NZ$201.00", value: 201.0 },
                      ].map((preset) => {
                        const isSelected = Math.abs(nzuPrice - preset.value) < 0.01;
                        return (
                          <button
                            key={preset.label}
                            type="button"
                            onClick={() => setNzuPrice(preset.value)}
                            className={`w-full text-left px-3.5 py-2.5 text-xs font-mono tabular-nums rounded-lg border transition-colors cursor-pointer ${
                              isSelected
                                ? "bg-[#0D6E4E] text-white border-[#0D6E4E] font-semibold"
                                : "bg-[#F6F8F6] text-[#101813] border-[#DCE2DD] hover:bg-[#EFF3F0]"
                            }`}
                          >
                            {preset.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Custom Economic Parameter Sliders */}
                  <div className="space-y-4 pt-3 border-t border-[#E6EBE7]">
                    <div className="text-xs font-semibold text-[#101813]">
                      Economic Forecast Parameters
                    </div>

                    <div>
                      <div className="flex items-center justify-between text-xs mb-1.5">
                        <label htmlFor="nzu-slider" className="font-medium text-[#425248]">
                          Base NZU Spot (2026)
                        </label>
                        <span className="font-mono font-semibold tabular-nums text-[#101813]">
                          NZ${nzuPrice.toFixed(2)}
                        </span>
                      </div>
                      <input
                        id="nzu-slider"
                        type="range"
                        min={35}
                        max={250}
                        step={0.5}
                        value={nzuPrice}
                        onChange={(e) => setNzuPrice(Number(e.target.value))}
                        className="w-full accent-[#0D6E4E] cursor-pointer"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between text-xs mb-1.5">
                        <label htmlFor="nzu-esc-slider" className="font-medium text-[#425248]">
                          NZU Price Escalation
                        </label>
                        <span className="font-mono font-semibold tabular-nums text-[#101813]">
                          +{nzuEscalationPct.toFixed(1)}%/yr
                        </span>
                      </div>
                      <input
                        id="nzu-esc-slider"
                        type="range"
                        min={0}
                        max={6}
                        step={0.2}
                        value={nzuEscalationPct}
                        onChange={(e) => setNzuEscalationPct(Number(e.target.value))}
                        className="w-full accent-[#0D6E4E] cursor-pointer"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between text-xs mb-1.5">
                        <label htmlFor="bio-mult-slider" className="font-medium text-[#425248]">
                          Biodiversity Uplift Target
                        </label>
                        <span className="font-mono font-semibold tabular-nums text-[#101813]">
                          {biodiversityMultiplier.toFixed(2)}×
                        </span>
                      </div>
                      <input
                        id="bio-mult-slider"
                        type="range"
                        min={1.0}
                        max={1.75}
                        step={0.01}
                        value={biodiversityMultiplier}
                        onChange={(e) => {
                          const next = Number(e.target.value);
                          setBiodiversityMultiplier(next);
                          if (next > 1.0 && !enableBiodiversityUplift) {
                            setEnableBiodiversityUplift(true);
                          }
                        }}
                        className="w-full accent-[#0D6E4E] cursor-pointer"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between text-xs mb-1.5">
                        <label htmlFor="res-esc-slider" className="font-medium text-[#425248]">
                          Aquifer & Bio-Yield Growth
                        </label>
                        <span className="font-mono font-semibold tabular-nums text-[#101813]">
                          +{resourceEscalationPct.toFixed(1)}%/yr
                        </span>
                      </div>
                      <input
                        id="res-esc-slider"
                        type="range"
                        min={0}
                        max={4.5}
                        step={0.1}
                        value={resourceEscalationPct}
                        onChange={(e) => setResourceEscalationPct(Number(e.target.value))}
                        className="w-full accent-[#0D6E4E] cursor-pointer"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between text-xs mb-1.5">
                        <label htmlFor="ha-slider" className="font-medium text-[#425248]">
                          Deployment Footprint
                        </label>
                        <span className="font-mono font-semibold tabular-nums text-[#101813]">
                          {hectares.toLocaleString()} ha
                        </span>
                      </div>
                      <input
                        id="ha-slider"
                        type="range"
                        min={50}
                        max={2500}
                        step={25}
                        value={hectares}
                        onChange={(e) => setHectares(Number(e.target.value))}
                        className="w-full accent-[#0D6E4E] cursor-pointer"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between text-xs mb-1.5">
                        <label htmlFor="disc-slider" className="font-medium text-[#425248]">
                          NPV Discount Rate
                        </label>
                        <span className="font-mono font-semibold tabular-nums text-[#101813]">
                          {discountRatePct.toFixed(1)}%
                        </span>
                      </div>
                      <input
                        id="disc-slider"
                        type="range"
                        min={3}
                        max={10}
                        step={0.5}
                        value={discountRatePct}
                        onChange={(e) => setDiscountRatePct(Number(e.target.value))}
                        className="w-full accent-[#0D6E4E] cursor-pointer"
                      />
                    </div>
                  </div>

                  {/* Pillar Capital Allocation Sliders */}
                  <div className="space-y-3 pt-4 border-t border-[#E6EBE7]">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-[#101813]">
                        Pillar Allocation Mix
                      </span>
                      <span className="font-mono text-[11px] text-[#526358]">
                        Blended CapEx {formatMoney(roiModel.blendedCapexPerHa, currency)}/ha
                      </span>
                    </div>
                    <div className="space-y-2">
                      {PILLARS.map((p) => {
                        const weight = pillarAllocation[p.id] ?? 0;
                        const sharePct =
                          totalAllocationWeight > 0
                            ? Math.round((weight / totalAllocationWeight) * 100)
                            : 0;
                        return (
                          <div key={p.id} className="space-y-0.5">
                            <div className="flex items-center justify-between text-[11px]">
                              <span className="text-[#425248] truncate max-w-[200px]">
                                {p.index} · {p.title}
                              </span>
                              <span className="font-mono tabular-nums text-[#101813]">
                                {sharePct}%
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0}
                              max={100}
                              step={2}
                              value={weight}
                              onChange={(e) => updatePillarWeight(p.id, Number(e.target.value))}
                              className="w-full h-1.5 accent-[#0D6E4E] cursor-pointer"
                            />
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Stacked Revenue Toggles */}
                  <div className="space-y-3 pt-4 border-t border-[#E6EBE7]">
                    <div className="text-xs font-semibold text-[#101813]">
                      Stacked Ecological Yield Streams
                    </div>

                    <label className="flex items-start gap-3 cursor-pointer text-xs">
                      <input
                        type="checkbox"
                        checked={enableBiodiversityUplift}
                        onChange={(e) => setEnableBiodiversityUplift(e.target.checked)}
                        className="mt-0.5 accent-[#0D6E4E] w-4 h-4 cursor-pointer"
                      />
                      <div>
                        <div className="font-semibold text-[#101813]">
                          {biodiversityMultiplier.toFixed(2)}× Biodiversity Uplift Multiplier
                        </div>
                        <div className="text-[#5A6B60]">
                          +{Math.round((biodiversityMultiplier - 1) * 100)}% indigenous canopy &
                          wetland premium
                        </div>
                      </div>
                    </label>

                    <label className="flex items-start gap-3 cursor-pointer text-xs">
                      <input
                        type="checkbox"
                        checked={enableAquiferCredits}
                        onChange={(e) => setEnableAquiferCredits(e.target.checked)}
                        className="mt-0.5 accent-[#0D6E4E] w-4 h-4 cursor-pointer"
                      />
                      <div>
                        <div className="font-semibold text-[#101813]">
                          Waikato Aquifer Credits (NZ$420 / ML)
                        </div>
                        <div className="text-[#5A6B60]">
                          {roiModel.blendedAquiferRate.toFixed(2)} ML/ha/yr blended recharge yield
                        </div>
                      </div>
                    </label>

                    <label className="flex items-start gap-3 cursor-pointer text-xs">
                      <input
                        type="checkbox"
                        checked={enablePhytomining}
                        onChange={(e) => setEnablePhytomining(e.target.checked)}
                        className="mt-0.5 accent-[#0D6E4E] w-4 h-4 cursor-pointer"
                      />
                      <div>
                        <div className="font-semibold text-[#101813]">
                          Phytomining & Bio-Harvest (
                          {formatMoney(roiModel.blendedPhytoRate, currency)}/ha/yr)
                        </div>
                        <div className="text-[#5A6B60]">
                          Trace mineral extraction & manuka bio-refining
                        </div>
                      </div>
                    </label>
                  </div>
                </div>

                {/* Right: Multi-Decade Interactive Recharts Analytics, Sensitivity & Milestone Table */}
                <div className="lg:col-span-8 space-y-6">
                  {/* Chart 1: Combined Asset Yields, P10/P90 & Comparison Overlay */}
                  <div className="bg-white border border-[#DCE2DD] rounded-xl p-6 space-y-5">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pb-5 border-b border-[#E6EBE7]">
                      <div>
                        <div className="text-xs text-[#5A6B60]">
                          50-Year Gross Cumulative ({currency})
                        </div>
                        <div className="mt-1 text-2xl font-mono font-bold tabular-nums text-[#101813]">
                          {formatMoney(roiModel.gross50Yr, currency, true)}
                        </div>
                        <div className="text-xs font-mono tabular-nums text-[#0D6E4E]">
                          {Math.round(roiModel.totalTonnes).toLocaleString()} tCO₂e sequestered
                        </div>
                      </div>
                      <div>
                        <div className="text-xs text-[#5A6B60]">
                          Net Present Value ({discountRatePct.toFixed(1)}%)
                        </div>
                        <div className="mt-1 text-2xl font-mono font-bold tabular-nums text-[#101813]">
                          {formatMoney(roiModel.netNpv, currency, true)}
                        </div>
                        <div className="text-xs font-mono tabular-nums text-[#5A6B60]">
                          Project IRR: {roiModel.irrPct.toFixed(1)}% · Payback:{" "}
                          {roiModel.paybackYear ? `Year ${roiModel.paybackYear}` : ">50 yrs"}
                        </div>
                      </div>
                      <div>
                        <div className="text-xs text-[#5A6B60]">Mean Annual Yield / ha</div>
                        <div className="mt-1 text-2xl font-mono font-bold tabular-nums text-[#101813]">
                          {formatMoney(roiModel.annualizedPerHa, currency)}
                        </div>
                        <div className="text-xs font-mono tabular-nums text-[#5A6B60]">
                          CapEx {formatMoney(roiModel.capexEstimate, currency, true)}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h3 className="text-sm font-semibold text-[#101813]">
                          Combined Asset Yields Forecast (2026–2075)
                        </h3>
                        <p className="text-xs text-[#5A6B60]">
                          {compareScenario
                            ? `Overlaying comparison baseline: ${compareScenario.name}`
                            : "Includes P10/P90 climate & policy uncertainty envelope."}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 no-print">
                        <label className="inline-flex items-center gap-1.5 text-xs text-[#425248] cursor-pointer px-2.5 py-1 bg-[#F6F8F6] border border-[#DCE2DD] rounded-md">
                          <input
                            type="checkbox"
                            checked={showConfidenceBands}
                            onChange={(e) => setShowConfidenceBands(e.target.checked)}
                            className="accent-[#0D6E4E] cursor-pointer"
                          />
                          <span>P10/P90 Bands</span>
                        </label>
                        <div className="flex items-center gap-1 p-1 bg-[#EFF3F0] rounded-lg border border-[#DCE2DD]">
                          <button
                            type="button"
                            onClick={() => setChartViewMode("annual")}
                            className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                              chartViewMode === "annual"
                                ? "bg-white text-[#101813] shadow-xs"
                                : "text-[#526358] hover:text-[#101813]"
                            }`}
                          >
                            Annual Stack
                          </button>
                          <button
                            type="button"
                            onClick={() => setChartViewMode("cumulative")}
                            className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                              chartViewMode === "cumulative"
                                ? "bg-white text-[#101813] shadow-xs"
                                : "text-[#526358] hover:text-[#101813]"
                            }`}
                          >
                            Cumulative vs. CapEx
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className="w-full h-[290px]">
                      <ResponsiveContainer width="100%" height="100%">
                        {chartViewMode === "annual" ? (
                          <ComposedChart
                            data={roiModel.rows}
                            margin={{ top: 10, right: 12, left: 4, bottom: 4 }}
                          >
                            <CartesianGrid strokeDasharray="3 3" stroke="#E5EAE6" vertical={false} />
                            <XAxis
                              dataKey="calendarYear"
                              tick={{ fontSize: 11, fill: "#5A6B60", fontFamily: "JetBrains Mono" }}
                              tickLine={false}
                              axisLine={{ stroke: "#DCE2DD" }}
                              interval={9}
                            />
                            <YAxis
                              yAxisId="left"
                              tickFormatter={(val: number) =>
                                formatMoney(val, currency, true)
                              }
                              tick={{ fontSize: 11, fill: "#5A6B60", fontFamily: "JetBrains Mono" }}
                              tickLine={false}
                              axisLine={false}
                              width={68}
                            />
                            <YAxis
                              yAxisId="right"
                              orientation="right"
                              tickFormatter={(val: number) =>
                                formatMoney(val, currency, true)
                              }
                              tick={{ fontSize: 11, fill: "#6B7D72", fontFamily: "JetBrains Mono" }}
                              tickLine={false}
                              axisLine={false}
                              width={68}
                            />
                            <Tooltip content={<CombinedAssetTooltip currency={currency} />} />
                            {showConfidenceBands && (
                              <Area
                                yAxisId="left"
                                type="monotone"
                                dataKey="annualRange"
                                fill="#0D6E4E"
                                fillOpacity={0.12}
                                stroke="none"
                                name="P10–P90 Band"
                              />
                            )}
                            <Bar
                              yAxisId="left"
                              dataKey="carbonRevenue"
                              stackId="yield"
                              fill="#0D6E4E"
                              name="NZU Carbon"
                            />
                            <Bar
                              yAxisId="left"
                              dataKey="biodiversityBonus"
                              stackId="yield"
                              fill="#2A9D73"
                              name="Biodiversity Uplift"
                            />
                            <Bar
                              yAxisId="left"
                              dataKey="aquiferRevenue"
                              stackId="yield"
                              fill="#0284C7"
                              name="Waikato Aquifer"
                            />
                            <Bar
                              yAxisId="left"
                              dataKey="phytominingRevenue"
                              stackId="yield"
                              fill="#D97706"
                              name="Phytomining"
                              radius={[2, 2, 0, 0]}
                            />
                            {compareScenario && (
                              <Line
                                yAxisId="left"
                                type="monotone"
                                dataKey="compareAnnualTotal"
                                stroke="#0284C7"
                                strokeWidth={2.2}
                                strokeDasharray="5 3"
                                dot={false}
                                name="Compare Annual"
                              />
                            )}
                            <Line
                              yAxisId="right"
                              type="monotone"
                              dataKey="cumulativeTotal"
                              stroke="#101813"
                              strokeWidth={2}
                              strokeDasharray="4 3"
                              dot={false}
                              name="Cumulative Revenue"
                            />
                          </ComposedChart>
                        ) : (
                          <AreaChart
                            data={roiModel.rows}
                            margin={{ top: 10, right: 12, left: 4, bottom: 4 }}
                          >
                            <defs>
                              <linearGradient id="cumFill" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="5%" stopColor="#0D6E4E" stopOpacity={0.28} />
                                <stop offset="95%" stopColor="#0D6E4E" stopOpacity={0.02} />
                              </linearGradient>
                            </defs>
                            <CartesianGrid strokeDasharray="3 3" stroke="#E5EAE6" vertical={false} />
                            <XAxis
                              dataKey="calendarYear"
                              tick={{ fontSize: 11, fill: "#5A6B60", fontFamily: "JetBrains Mono" }}
                              tickLine={false}
                              axisLine={{ stroke: "#DCE2DD" }}
                              interval={9}
                            />
                            <YAxis
                              tickFormatter={(val: number) =>
                                formatMoney(val, currency, true)
                              }
                              tick={{ fontSize: 11, fill: "#5A6B60", fontFamily: "JetBrains Mono" }}
                              tickLine={false}
                              axisLine={false}
                              width={72}
                            />
                            <Tooltip content={<CombinedAssetTooltip currency={currency} />} />
                            <ReferenceLine
                              y={roiModel.capexEstimate}
                              stroke="#B45309"
                              strokeDasharray="4 4"
                              label={{
                                value: `CapEx ${formatMoney(roiModel.capexEstimate, currency, true)}`,
                                position: "insideTopLeft",
                                fill: "#B45309",
                                fontSize: 11,
                                fontFamily: "JetBrains Mono",
                              }}
                            />
                            <Area
                              type="monotone"
                              dataKey="cumulativeTotal"
                              stroke="#0D6E4E"
                              strokeWidth={2.2}
                              fill="url(#cumFill)"
                              name="Cumulative Gross"
                            />
                            <Line
                              type="monotone"
                              dataKey="cumulativeNet"
                              stroke="#0284C7"
                              strokeWidth={1.8}
                              dot={false}
                              name="Cumulative Net"
                            />
                            {compareScenario && (
                              <Line
                                type="monotone"
                                dataKey="compareCumulativeTotal"
                                stroke="#101813"
                                strokeWidth={2}
                                strokeDasharray="4 4"
                                dot={false}
                                name="Compare Cumulative"
                              />
                            )}
                          </AreaChart>
                        )}
                      </ResponsiveContainer>
                    </div>

                    <div className="flex flex-wrap items-center gap-5 text-xs text-[#425248] pt-1">
                      <span className="inline-flex items-center gap-2">
                        <span className="w-3 h-3 rounded-xs bg-[#0D6E4E]" />
                        <span>NZU Carbon ({formatMoney(roiModel.breakdown.carbon, currency, true)})</span>
                      </span>
                      <span className="inline-flex items-center gap-2">
                        <span className="w-3 h-3 rounded-xs bg-[#2A9D73]" />
                        <span>
                          {biodiversityMultiplier.toFixed(2)}× Biodiversity (
                          {formatMoney(roiModel.breakdown.biodiversity, currency, true)})
                        </span>
                      </span>
                      <span className="inline-flex items-center gap-2">
                        <span className="w-3 h-3 rounded-xs bg-[#0284C7]" />
                        <span>
                          Waikato Aquifer ({formatMoney(roiModel.breakdown.aquifer, currency, true)})
                        </span>
                      </span>
                      <span className="inline-flex items-center gap-2">
                        <span className="w-3 h-3 rounded-xs bg-[#D97706]" />
                        <span>
                          Phytomining ({formatMoney(roiModel.breakdown.phytomining, currency, true)})
                        </span>
                      </span>
                    </div>
                  </div>

                  {/* Secondary 2-Column Forecasting Charts */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="bg-white border border-[#DCE2DD] rounded-xl p-5 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="text-sm font-semibold text-[#101813]">
                            NZ ETS Carbon Spot Forecast
                          </h3>
                          <p className="text-xs text-[#5A6B60]">
                            Nominal vs. real discounted NZU trajectory
                          </p>
                        </div>
                        <span className="text-xs font-mono tabular-nums font-semibold text-[#0D6E4E]">
                          +{nzuEscalationPct.toFixed(1)}%/yr
                        </span>
                      </div>

                      <div className="w-full h-[220px]">
                        <ResponsiveContainer width="100%" height="100%">
                          <AreaChart
                            data={roiModel.rows}
                            margin={{ top: 10, right: 8, left: 0, bottom: 2 }}
                          >
                            <defs>
                              <linearGradient id="nzuSpotGrad" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="5%" stopColor="#0D6E4E" stopOpacity={0.22} />
                                <stop offset="95%" stopColor="#0D6E4E" stopOpacity={0.01} />
                              </linearGradient>
                            </defs>
                            <CartesianGrid strokeDasharray="3 3" stroke="#E5EAE6" vertical={false} />
                            <XAxis
                              dataKey="calendarYear"
                              tick={{ fontSize: 10, fill: "#5A6B60", fontFamily: "JetBrains Mono" }}
                              tickLine={false}
                              axisLine={{ stroke: "#DCE2DD" }}
                              interval={11}
                            />
                            <YAxis
                              tickFormatter={(v: number) => `$${Math.round(v)}`}
                              tick={{ fontSize: 10, fill: "#5A6B60", fontFamily: "JetBrains Mono" }}
                              tickLine={false}
                              axisLine={false}
                              width={44}
                            />
                            <Tooltip content={<NzuTrajectoryTooltip />} />
                            <ReferenceLine
                              y={71}
                              stroke="#6B7D72"
                              strokeDasharray="3 3"
                              label={{
                                value: "MfE $71",
                                position: "insideTopLeft",
                                fill: "#526358",
                                fontSize: 10,
                                fontFamily: "JetBrains Mono",
                              }}
                            />
                            <ReferenceLine
                              y={201}
                              stroke="#B45309"
                              strokeDasharray="3 3"
                              label={{
                                value: "CCR $201",
                                position: "insideTopLeft",
                                fill: "#B45309",
                                fontSize: 10,
                                fontFamily: "JetBrains Mono",
                              }}
                            />
                            <Area
                              type="monotone"
                              dataKey="nzuSpotProjected"
                              stroke="#0D6E4E"
                              strokeWidth={2}
                              fill="url(#nzuSpotGrad)"
                              name="Nominal NZU"
                            />
                            <Line
                              type="monotone"
                              dataKey="nzuRealDiscounted"
                              stroke="#0284C7"
                              strokeWidth={1.6}
                              strokeDasharray="4 3"
                              dot={false}
                              name="Real Discounted"
                            />
                          </AreaChart>
                        </ResponsiveContainer>
                      </div>
                    </div>

                    <div className="bg-white border border-[#DCE2DD] rounded-xl p-5 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="text-sm font-semibold text-[#101813]">
                            Biodiversity Multiplier & Yield / ha
                          </h3>
                          <p className="text-xs text-[#5A6B60]">
                            Canopy uplift factor vs. annual {currency}/ha return
                          </p>
                        </div>
                        <span className="text-xs font-mono tabular-nums font-semibold text-[#0D6E4E]">
                          {enableBiodiversityUplift
                            ? `${biodiversityMultiplier.toFixed(2)}×`
                            : "1.00×"}
                        </span>
                      </div>

                      <div className="w-full h-[220px]">
                        <ResponsiveContainer width="100%" height="100%">
                          <ComposedChart
                            data={roiModel.rows}
                            margin={{ top: 10, right: 4, left: 0, bottom: 2 }}
                          >
                            <CartesianGrid strokeDasharray="3 3" stroke="#E5EAE6" vertical={false} />
                            <XAxis
                              dataKey="calendarYear"
                              tick={{ fontSize: 10, fill: "#5A6B60", fontFamily: "JetBrains Mono" }}
                              tickLine={false}
                              axisLine={{ stroke: "#DCE2DD" }}
                              interval={11}
                            />
                            <YAxis
                              yAxisId="yield"
                              tickFormatter={(v: number) =>
                                formatMoney(v, currency, true)
                              }
                              tick={{ fontSize: 10, fill: "#5A6B60", fontFamily: "JetBrains Mono" }}
                              tickLine={false}
                              axisLine={false}
                              width={52}
                            />
                            <YAxis
                              yAxisId="mult"
                              orientation="right"
                              domain={[1, 1.8]}
                              tickFormatter={(v: number) => `${v.toFixed(2)}×`}
                              tick={{ fontSize: 10, fill: "#0D6E4E", fontFamily: "JetBrains Mono" }}
                              tickLine={false}
                              axisLine={false}
                              width={44}
                            />
                            <Tooltip content={<BiodiversityYieldTooltip currency={currency} />} />
                            <Area
                              yAxisId="yield"
                              type="monotone"
                              dataKey="carbonBioPerHa"
                              stackId="ha"
                              fill="#0D6E4E"
                              fillOpacity={0.22}
                              stroke="#0D6E4E"
                              strokeWidth={1.6}
                              name="Carbon + Bio / ha"
                            />
                            <Area
                              yAxisId="yield"
                              type="monotone"
                              dataKey="waterPhytoPerHa"
                              stackId="ha"
                              fill="#D97706"
                              fillOpacity={0.2}
                              stroke="#D97706"
                              strokeWidth={1.6}
                              name="Aquifer + Phyto / ha"
                            />
                            <Line
                              yAxisId="mult"
                              type="monotone"
                              dataKey="effectiveMultiplier"
                              stroke="#101813"
                              strokeWidth={2}
                              dot={false}
                              name="Uplift Multiplier"
                            />
                          </ComposedChart>
                        </ResponsiveContainer>
                      </div>
                    </div>
                  </div>

                  {/* NZU Price × Discount Rate Sensitivity Matrix */}
                  <div className="bg-white border border-[#DCE2DD] rounded-xl overflow-hidden">
                    <div className="px-6 py-4 border-b border-[#DCE2DD] flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-semibold text-[#101813]">
                          NPV & IRR Sensitivity Matrix (NZU Spot × Discount Rate)
                        </h3>
                        <p className="text-xs text-[#5A6B60]">
                          Click any NZU benchmark row to apply that spot price immediately.
                        </p>
                      </div>
                      <span className="text-xs font-mono text-[#0D6E4E]">
                        Active IRR: {roiModel.irrPct.toFixed(1)}%
                      </span>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead className="bg-[#F6F8F6] text-[#526358] border-b border-[#DCE2DD]">
                          <tr>
                            <th className="text-left font-medium px-4 py-2.5">NZU Spot (2026)</th>
                            {[4.0, 5.5, 7.0, 9.0].map((d) => (
                              <th key={d} className="text-right font-medium px-4 py-2.5">
                                {d.toFixed(1)}% WACC
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E6EBE7] font-mono tabular-nums">
                          {roiModel.sensitivityMatrix.map((rowCells) => {
                            const spot = rowCells[0].nzuSpot;
                            const isActiveSpot = Math.abs(nzuPrice - spot) < 2;
                            return (
                              <tr
                                key={spot}
                                onClick={() => setNzuPrice(spot)}
                                className={`cursor-pointer transition-colors ${
                                  isActiveSpot ? "bg-[#0D6E4E]/8" : "hover:bg-[#FAFBF9]"
                                }`}
                              >
                                <td className="px-4 py-2.5 font-semibold text-[#101813]">
                                  NZ${spot.toFixed(2)}/t
                                </td>
                                {rowCells.map((cell) => {
                                  const isMatch =
                                    isActiveSpot && Math.abs(discountRatePct - cell.discountPct) < 0.6;
                                  return (
                                    <td
                                      key={cell.discountPct}
                                      className={`px-4 py-2.5 text-right ${
                                        isMatch ? "font-bold text-[#0D6E4E]" : "text-[#425248]"
                                      }`}
                                    >
                                      {formatMoney(cell.npvNzd, currency, true)}{" "}
                                      <span className="text-[10px] text-[#6B7D72]">
                                        ({cell.irrPct.toFixed(0)}%)
                                      </span>
                                    </td>
                                  );
                                })}
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Milestone Ledger Table */}
                  <div className="bg-white border border-[#DCE2DD] rounded-xl overflow-hidden">
                    <div className="px-6 py-4 border-b border-[#DCE2DD] flex items-center justify-between">
                      <h3 className="text-sm font-semibold text-[#101813]">
                        50-Year Milestone Ledger ({currency})
                      </h3>
                      <span className="text-xs font-mono text-[#5A6B60]">
                        Tabular precision · Years 1–50
                      </span>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead className="bg-[#F6F8F6] text-[#526358] border-b border-[#DCE2DD]">
                          <tr>
                            <th className="text-left font-medium px-4 py-2.5">Year</th>
                            <th className="text-right font-medium px-4 py-2.5">NZU Spot</th>
                            <th className="text-right font-medium px-4 py-2.5">Carbon + Bio</th>
                            <th className="text-right font-medium px-4 py-2.5">Aquifer</th>
                            <th className="text-right font-medium px-4 py-2.5">Phytomining</th>
                            <th className="text-right font-medium px-4 py-2.5">Cumulative Total</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E6EBE7] font-mono tabular-nums">
                          {roiModel.rows
                            .filter((r) => [1, 5, 10, 20, 30, 40, 50].includes(r.year))
                            .map((r) => (
                              <tr key={r.year} className="hover:bg-[#FAFBF9]">
                                <td className="px-4 py-2.5 font-semibold text-[#101813]">
                                  Year {r.year} ({r.calendarYear})
                                </td>
                                <td className="px-4 py-2.5 text-right text-[#425248]">
                                  NZ${r.nzuSpotProjected.toFixed(2)}
                                </td>
                                <td className="px-4 py-2.5 text-right text-[#101813]">
                                  {formatMoney(r.carbonRevenue + r.biodiversityBonus, currency)}
                                </td>
                                <td className="px-4 py-2.5 text-right text-[#425248]">
                                  {formatMoney(r.aquiferRevenue, currency)}
                                </td>
                                <td className="px-4 py-2.5 text-right text-[#425248]">
                                  {formatMoney(r.phytominingRevenue, currency)}
                                </td>
                                <td className="px-4 py-2.5 text-right font-semibold text-[#0D6E4E]">
                                  {formatMoney(r.cumulativeTotal, currency)}
                                </td>
                              </tr>
                            ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              </div>
            </section>

            <Suspense fallback={PANEL_FALLBACK}>
              <PayPalSubscriptionPanel user={user} authReady={authReady} onSignIn={handleSignIn} />
              <SupabaseIntegrationPanel user={user} authReady={authReady} onSignIn={handleSignIn} />
              <IntegrationReadinessPanel />
            </Suspense>

            {/* Section 3: Institutional Financial Integration, Capital Tranches & Ledger */}
            <Suspense fallback={PANEL_FALLBACK}>
              <FinancialIntegrationPanel
              user={user}
              authReady={authReady}
              onSignIn={handleSignIn}
              onSignOut={handleSignOut}
              currency={currency}
              onChangeCurrency={setCurrency}
              roiModel={roiModel}
              nzuPrice={nzuPrice}
              hectares={hectares}
              savedScenarios={savedScenarios}
              compareScenarioId={compareScenarioId}
              onSaveScenario={handleSaveScenario}
              onLoadScenario={handleLoadScenario}
              onToggleCompareScenario={(id) =>
                setCompareScenarioId((prev) => (prev === id ? null : id))
              }
              onDeleteScenario={handleDeleteScenario}
              tranches={tranches}
              onAddTranche={handleAddTranche}
              onAdvanceTrancheStatus={handleAdvanceTrancheStatus}
              onDeleteTranche={handleDeleteTranche}
              ledger={ledger}
              onAddLedgerTx={handleAddLedgerTx}
              onSettleLedgerTx={handleSettleLedgerTx}
              onDeleteLedgerTx={handleDeleteLedgerTx}
              />
            </Suspense>
          </div>
        ) : (
          /* MODE 2: LIVE 12-AGENT NEURO-SYMBOLIC BIO-OS & COMPOUNDING CRISIS COMMAND BUS */
          <div className="max-w-[1360px] mx-auto px-6 py-8 space-y-8">
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
              <div className="lg:col-span-5 bg-white border border-[#DCE2DD] rounded-xl p-6 flex flex-col justify-between space-y-5">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#0D6E4E]">
                      Compounding WASI Crisis Command Bus
                    </span>
                    <span className="text-xs font-mono tabular-nums text-[#526358]">
                      Max latency: {maxBusLatency} ms
                    </span>
                  </div>
                  <h1 className="mt-2 font-display text-2xl font-bold text-[#101813]">
                    12-Agent Neuro-Symbolic Bio-OS
                  </h1>
                  <p className="mt-1.5 text-xs text-[#4D5D53] leading-relaxed">
                    Toggle single or compounding hazards to simulate multi-site WASI safety
                    cascades, recovery horizons, and yield resilience.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setActiveCrises([])}
                    className={`text-left p-3 rounded-lg border transition-colors cursor-pointer ${
                      activeCrises.length === 0
                        ? "bg-[#0D6E4E] text-white border-[#0D6E4E]"
                        : "bg-[#F6F8F6] text-[#101813] border-[#DCE2DD] hover:bg-[#EFF3F0]"
                    }`}
                  >
                    <div className="text-xs font-semibold">Nominal Baseline</div>
                    <p
                      className={`mt-1 text-[11px] leading-snug ${
                        activeCrises.length === 0 ? "text-white/85" : "text-[#5A6B60]"
                      }`}
                    >
                      Clear all active hazard triggers
                    </p>
                  </button>

                  {(Object.keys(CRISIS_PROFILES) as CrisisType[]).map((crisisKey) => {
                    const profile = CRISIS_PROFILES[crisisKey];
                    const isSelected = activeCrises.includes(crisisKey);
                    return (
                      <button
                        key={crisisKey}
                        type="button"
                        onClick={() => toggleCrisis(crisisKey)}
                        className={`text-left p-3 rounded-lg border transition-colors cursor-pointer ${
                          isSelected
                            ? "bg-[#B91C1C] text-white border-[#B91C1C]"
                            : "bg-[#F6F8F6] text-[#101813] border-[#DCE2DD] hover:bg-[#EFF3F0]"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                          <span>{profile.label}</span>
                          <ShieldAlert className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        </div>
                        <p
                          className={`mt-1 text-[11px] leading-snug ${
                            isSelected ? "text-white/85" : "text-[#5A6B60]"
                          }`}
                        >
                          {profile.shortDesc}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Obsidian WASI Bus Execution Trace Viewport */}
              <div className="lg:col-span-7 bg-[#0E1411] text-[#E6EFE9] border border-[#1E2B24] rounded-xl p-6 flex flex-col justify-between">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#223029]">
                  <div className="flex items-center gap-2 text-xs font-mono">
                    <Terminal className="w-4 h-4 text-[#34D399]" aria-hidden="true" />
                    <span className="font-semibold">WASI Cascade Execution Trace</span>
                  </div>
                  <div className="text-xs font-mono tabular-nums text-[#94A89C]">
                    Recovery: {combinedCrisisStats.recoveryMinutes} min · Yield drag:{" "}
                    -{combinedCrisisStats.yieldDragPct.toFixed(1)}%
                  </div>
                </div>

                <div className="py-4 space-y-2.5 font-mono text-xs tabular-nums">
                  {combinedCrisisStats.steps.map((trace, i) => (
                    <div
                      key={`${trace.step}-${i}`}
                      className="grid grid-cols-12 gap-3 items-baseline py-1.5 border-b border-[#1A2620] last:border-b-0"
                    >
                      <span className="col-span-2 sm:col-span-1 text-[#6EE7B7]">{trace.step}</span>
                      <span className="col-span-4 sm:col-span-3 text-white font-medium truncate">
                        {trace.agent}
                      </span>
                      <span className="col-span-4 sm:col-span-6 text-[#B7C8BE]">{trace.action}</span>
                      <span className="col-span-2 text-right text-[#34D399]">
                        {trace.latencyMs.toFixed(1)} ms
                      </span>
                    </div>
                  ))}
                </div>

                <div className="pt-3 border-t border-[#223029] flex flex-wrap items-center justify-between gap-3 text-xs font-mono tabular-nums text-[#94A89C]">
                  <span>
                    Selected: {selectedAgent.id} {selectedAgent.name}
                  </span>
                  <span className="text-[#E6EFE9]">{selectedAgent.note}</span>
                </div>
              </div>
            </section>

            {/* Pillar-to-Agent Telemetry Filter & 12 Calibrated Agents Matrix */}
            <section className="space-y-4">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <h2 className="font-display text-xl font-bold text-[#101813]">
                    Calibrated 12-Agent Grid ({roleView} view)
                  </h2>
                  <p className="text-xs text-[#526358]">
                    Agents linked to Pillar {selectedPillar.index} ({selectedPillar.title}) are
                    marked below.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {PILLARS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setSelectedPillarId(p.id)}
                      className={`px-2.5 py-1 text-[11px] font-mono rounded border cursor-pointer transition-colors ${
                        p.id === selectedPillarId
                          ? "bg-[#0D6E4E] text-white border-[#0D6E4E]"
                          : "bg-white text-[#425248] border-[#DCE2DD] hover:bg-[#EFF3F0]"
                      }`}
                    >
                      Pillar {p.index}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                {liveAgents.map((agent) => {
                  const isSelected = agent.id === selectedAgentId;
                  const isPillarLinked = selectedPillar.linkedAgentIds.includes(agent.id);
                  const statusTone =
                    agent.status === "Mitigating"
                      ? "text-[#B91C1C]"
                      : agent.status === "Rebalancing"
                      ? "text-[#B45309]"
                      : "text-[#0D6E4E]";
                  const statusGlyph =
                    agent.status === "Mitigating"
                      ? "◆"
                      : agent.status === "Rebalancing"
                      ? "▲"
                      : "●";

                  const perspectiveLine =
                    roleView === "kaitiaki"
                      ? agent.kaitiakiMetric
                      : roleView === "investor"
                      ? agent.investorImpact
                      : agent.invariant;

                  return (
                    <button
                      key={agent.id}
                      type="button"
                      onClick={() => setSelectedAgentId(agent.id)}
                      className={`text-left p-4 rounded-xl border bg-white transition-all cursor-pointer ${
                        isSelected
                          ? "border-[#0D6E4E] ring-2 ring-[#0D6E4E]/20"
                          : isPillarLinked
                          ? "border-[#0284C7]"
                          : "border-[#DCE2DD] hover:border-[#9EB0A4]"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs font-mono tabular-nums">
                        <span className="font-semibold text-[#101813]">
                          {agent.id}
                          {isPillarLinked ? " · Linked" : ""}
                        </span>
                        <span className={`font-semibold ${statusTone}`}>
                          {statusGlyph} {agent.status}
                        </span>
                      </div>
                      <div className="mt-1.5 font-display text-sm font-semibold text-[#101813] leading-snug">
                        {agent.name}
                      </div>
                      <div className="text-[11px] text-[#5A6B60] mt-0.5">{agent.domain}</div>

                      <div className="mt-3 space-y-1.5">
                        <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-[#425248]">
                          <span>Load {agent.loadPct}%</span>
                          <span>{agent.latencyMs.toFixed(1)} ms</span>
                        </div>
                        <div className="w-full h-1.5 bg-[#E7ECE8] rounded-full overflow-hidden">
                          <div
                            className={`h-full transition-all duration-300 ${
                              agent.status === "Mitigating"
                                ? "bg-[#B91C1C]"
                                : agent.status === "Rebalancing"
                                ? "bg-[#D97706]"
                                : "bg-[#0D6E4E]"
                            }`}
                            style={{ width: `${agent.loadPct}%` }}
                          />
                        </div>
                      </div>

                      <div className="mt-2.5 pt-2 border-t border-[#EFF3F0] text-[11px] text-[#425248] truncate">
                        {perspectiveLine}
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Bottom Split: 6 Hot-Swappable Plugins + Executable @google/genai Architect Copilot */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-6 bg-white border border-[#DCE2DD] rounded-xl p-6 space-y-4">
                <div className="flex items-center justify-between gap-4 border-b border-[#E6EBE7] pb-4">
                  <div>
                    <h2 className="font-display text-lg font-bold text-[#101813]">
                      Hot-Swappable Yield Plugins
                    </h2>
                    <p className="text-xs text-[#526358]">
                      Toggle WASI modules to compound NZ ETS, aquifer, and phytomining returns.
                    </p>
                  </div>
                  <div className="text-right font-mono tabular-nums text-xs">
                    <div className="font-semibold text-[#0D6E4E]">
                      +{pluginTotals.carbonBoost}% Carbon
                    </div>
                    <div className="text-[#5A6B60]">{pluginTotals.memoryKb} KB WASI RAM</div>
                  </div>
                </div>

                <div className="divide-y divide-[#E6EBE7]">
                  {YIELD_PLUGINS.map((plugin) => {
                    const enabled = activePluginIds.includes(plugin.id);
                    return (
                      <div
                        key={plugin.id}
                        className="py-3.5 first:pt-1 last:pb-1 flex items-start justify-between gap-4"
                      >
                        <div className="space-y-1">
                          <div className="flex items-center gap-2 text-xs">
                            <span className="font-mono font-semibold text-[#526358]">
                              {plugin.id}
                            </span>
                            <span className="font-semibold text-[#101813]">{plugin.name}</span>
                            <span className="text-[#6B7D72]">· {plugin.category}</span>
                          </div>
                          <p className="text-xs text-[#4D5D53]">{plugin.description}</p>
                          <div className="text-[11px] font-mono tabular-nums text-[#0D6E4E]">
                            +{plugin.carbonBoostPct}% NZU · +{plugin.aquiferBoostPct}% Aquifer · +
                            {plugin.phytominingBoostPct}% Phytomining · {plugin.memoryKb} KB
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => togglePlugin(plugin.id)}
                          className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                            enabled
                              ? "bg-[#0D6E4E] text-white hover:bg-[#09573D]"
                              : "bg-[#EFF3F0] text-[#425248] hover:bg-[#E1E7E2]"
                          }`}
                        >
                          {enabled ? "Active" : "Enable"}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Executable OpenAI Bio-OS Architect Copilot */}
              <div
                id="copilot"
                ref={copilotSectionRef}
                className="lg:col-span-6 bg-white border border-[#DCE2DD] rounded-xl p-6 flex flex-col space-y-4 scroll-mt-24"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E6EBE7] pb-4">
                  <div className="flex items-center gap-2.5">
                    <Zap className="w-4 h-4 text-[#0D6E4E]" aria-hidden="true" />
                    <div>
                      <h2 className="font-display text-lg font-bold text-[#101813]">
                        OpenAI Bio-OS Architect Copilot
                      </h2>
                      <p className="text-xs text-[#526358]">
                        Server-vaulted OpenAI SDK with multi-turn memory, failover &amp; strict tool
                        calling.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <select
                      aria-label="OpenAI Model Tier"
                      value={openaiModel}
                      onChange={(e) => setOpenaiModel(e.target.value as OpenAiModelId)}
                      className="px-2.5 py-1 text-xs font-mono bg-[#F6F8F6] border border-[#DCE2DD] rounded-md text-[#101813] cursor-pointer"
                    >
                      <option value="gpt-4o">gpt-4o (Flagship)</option>
                      <option value="gpt-4o-mini">gpt-4o-mini (Fast)</option>
                      <option value="o3-mini">o3-mini (Reasoning)</option>
                    </select>
                  </div>
                </div>

                {/* OpenAI Server Key Vault & Token Telemetry Strip */}
                <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#FAFBF9] border border-[#E6EBE7] text-[11px] font-mono tabular-nums">
                  <div className="flex items-center gap-2">
                    <span
                      className={
                        aiStatus?.configured
                          ? "text-[#0D6E4E] font-semibold"
                          : "text-[#B45309] font-semibold"
                      }
                    >
                      {aiStatus?.configured
                        ? `OPENAI_API_KEY Active (${aiStatus.keyFingerprint ?? "vault"})`
                        : "OPENAI_API_KEY Missing in Secrets"}
                    </span>
                    {aiStatus?.fallbackConfigured && (
                      <span className="text-[#526358]">· Failover Ready</span>
                    )}
                  </div>
                  <div className="text-[#526358]">
                    {aiStatus
                      ? `Rate ${aiStatus.rateLimit.remaining}/${aiStatus.rateLimit.limitPerMinute} rpm · Session ${aiStatus.sessionUsage.totalTokens.toLocaleString()} tok`
                      : "Checking server vault..."}
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  {[
                    "Set NZU to MfE NZ$71 floor and enable P02 & P04 plugins",
                    "Switch map to LINZ Aerial and focus agro-biofoundry",
                    "Simulate compounding cyclone and Hikurangi quake crisis",
                  ].map((promptText) => (
                    <button
                      key={promptText}
                      type="button"
                      disabled={copilotLoading}
                      onClick={() => sendCopilotQuery(promptText)}
                      className="px-3 py-1.5 text-xs font-medium text-[#101813] bg-[#F6F8F6] hover:bg-[#EFF3F0] border border-[#DCE2DD] rounded-md transition-colors cursor-pointer disabled:opacity-50"
                    >
                      {promptText}
                    </button>
                  ))}
                </div>

                <div className="flex-1 min-h-[260px] max-h-[360px] overflow-y-auto space-y-3 bg-[#FAFBF9] border border-[#E6EBE7] rounded-lg p-4">
                  {copilotHistory.map((entry) => (
                    <div
                      key={entry.id}
                      className={`p-3.5 rounded-lg text-xs leading-relaxed ${
                        entry.role === "user"
                          ? "bg-[#EFF3F0] text-[#101813] ml-8"
                          : entry.role === "error"
                          ? "bg-[#FEF2F2] text-[#991B1B] border border-[#FECACA]"
                          : "bg-white text-[#1D2B22] border border-[#DCE2DD] mr-4"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-[#6B7D72] mb-1">
                        <span>
                          {entry.role === "user"
                            ? "Operator"
                            : entry.role === "error"
                            ? "OpenAI Vault Notice"
                            : `Architect Copilot${entry.model ? ` · ${entry.model}` : ""}`}
                        </span>
                        <span className="tabular-nums">
                          {entry.usage ? `${entry.usage.totalTokens} tok` : ""}
                          {entry.latencyMs ? ` · ${entry.latencyMs} ms` : ""}
                          {entry.usage || entry.latencyMs ? " · " : ""}
                          {entry.timestamp}
                        </span>
                      </div>
                      <div className="whitespace-pre-wrap">{entry.content}</div>
                      {entry.appliedActions && entry.appliedActions.length > 0 && (
                        <div className="mt-2 pt-2 border-t border-[#E6EBE7] font-mono text-[11px] text-[#0D6E4E]">
                          Applied Actions: {entry.appliedActions.join(" · ")}
                        </div>
                      )}
                    </div>
                  ))}
                  {copilotLoading && (
                    <div className="p-3.5 rounded-lg bg-white border border-[#DCE2DD] text-xs text-[#526358] flex items-center gap-2">
                      <Activity className="w-3.5 h-3.5 text-[#0D6E4E]" aria-hidden="true" />
                      <span>Calling OpenAI {openaiModel} and executing Bio-OS tool actions...</span>
                    </div>
                  )}
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    sendCopilotQuery();
                  }}
                  className="flex items-center gap-2.5"
                >
                  <input
                    type="text"
                    value={copilotInput}
                    onChange={(e) => setCopilotInput(e.target.value)}
                    placeholder="Ask Copilot to optimize plugins, set NZU price, or test crises..."
                    className="flex-1 px-3.5 py-2.5 text-sm bg-[#F6F8F6] border border-[#DCE2DD] rounded-lg text-[#101813] placeholder:text-[#6B7D72] focus:outline-none focus:border-[#0D6E4E]"
                  />
                  <button
                    type="submit"
                    disabled={copilotLoading || !copilotInput.trim()}
                    className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#0D6E4E] hover:bg-[#09573D] disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Send Query</span>
                  </button>
                </form>
              </div>
            </section>
          </div>
        )}
      </main>

      <footer className="border-t border-[#DCE2DD] bg-white mt-12">
        <div className="max-w-[1360px] mx-auto px-6 py-6 flex flex-wrap items-center justify-between gap-4 text-xs text-[#5A6B60]">
          <span>SylvaCore · Aotearoa Regenerative Infrastructure, Finance & Bio-OS</span>
          <div className="flex items-center gap-6">
            <button
              type="button"
              onClick={() => switchMode("showcase")}
              className="hover:text-[#101813] cursor-pointer"
            >
              Showcase & ROI
            </button>
            <button
              type="button"
              onClick={() => switchMode("showcase", "financial-integration")}
              className="hover:text-[#101813] cursor-pointer"
            >
              Financial Ledger
            </button>
            <button
              type="button"
              onClick={() => switchMode("bio-os")}
              className="hover:text-[#101813] cursor-pointer"
            >
              12-Agent Bio-OS
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
