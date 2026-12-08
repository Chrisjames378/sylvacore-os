export type AppMode = "showcase" | "bio-os";
export type CrisisType = "cyclone" | "quake" | "pathogen";
export type AgentStateLabel = "Verified" | "Rebalancing" | "Mitigating";
export type RoleView = "investor" | "kaitiaki" | "engineer";
export type CurrencyCode = "NZD" | "USD" | "AUD" | "EUR";

export type TrancheInstrument = "equity" | "green_bond" | "carbon_forward" | "kaitiaki_grant";
export type TrancheStatus = "committed" | "drawn" | "settled";
export type LedgerStream =
  | "nzu_carbon"
  | "biodiversity_uplift"
  | "waikato_aquifer"
  | "phytomining"
  | "tranche_drawdown";

export interface PillarSpec {
  id: string;
  index: string;
  title: string;
  region: string;
  category: string;
  imageSrc: string;
  summary: string;
  carbonRate: number; // tCO2e/ha/yr
  aquiferMLPerHa: number;
  phytominingPerHa: number;
  capexPerHa: number;
  lat: number;
  lon: number;
  linkedAgentIds: string[];
  prompt: string;
  telemetry: Array<{
    label: string;
    baseValue: number;
    variance: number;
    decimals: number;
    unit: string;
  }>;
}

export interface BioAgent {
  id: string;
  name: string;
  domain: string;
  invariant: string;
  baseLoadPct: number;
  baseLatencyMs: number;
  baseOutput: string;
  kaitiakiMetric: string;
  investorImpact: string;
  affectedBy: CrisisType[];
  crisisLoadDelta: number;
  crisisNote: Record<"nominal" | CrisisType, string>;
}

export interface YieldPlugin {
  id: string;
  name: string;
  category: string;
  description: string;
  carbonBoostPct: number;
  aquiferBoostPct: number;
  phytominingBoostPct: number;
  memoryKb: number;
  targetAgents: string[];
}

export interface RoiYearRow {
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
  annualRange: [number, number];
  annualYieldPerHa: number;
  carbonBioPerHa: number;
  waterPhytoPerHa: number;
  cumulativeTotal: number;
  cumulativeNet: number;
  discountedTotal: number;
  compareAnnualTotal?: number;
  compareCumulativeTotal?: number;
}

export type PillarAllocationMap = Record<string, number>;

export interface SavedScenarioDoc {
  id: string;
  ownerId: string;
  name: string;
  nzuPrice: number;
  nzuEscalationPct: number;
  biodiversityMultiplier: number;
  resourceEscalationPct: number;
  hectares: number;
  discountRatePct: number;
  enableBiodiversityUplift: boolean;
  enableAquiferCredits: boolean;
  enablePhytomining: boolean;
  activePluginIds: string[];
  pillarAllocation: PillarAllocationMap;
  projected50YrGrossNzd: number;
  projectedNetNpvNzd: number;
  projectedIrrPct: number;
  createdAtLabel?: string;
}

export interface CapitalTrancheDoc {
  id: string;
  ownerId: string;
  title: string;
  instrument: TrancheInstrument;
  principalNzd: number;
  couponRatePct: number;
  tenorYears: number;
  status: TrancheStatus;
  createdAtLabel?: string;
}

export interface SettlementTxDoc {
  id: string;
  ownerId: string;
  referenceCode: string;
  stream: LedgerStream;
  direction: "credit" | "debit";
  units: number;
  unitLabel: string;
  amountNzd: number;
  status: "pending" | "settled";
  counterparty: string;
  createdAtLabel?: string;
}

export type MapBasemapId =
  | "osm"
  | "carto-dark"
  | "carto-voyager"
  | "esri-satellite"
  | "opentopomap"
  | "linz-aerial"
  | "linz-topo";

export type OpenAiModelId = "gpt-4o" | "gpt-4o-mini" | "o3-mini";

export interface GeoNetQuake {
  id: string;
  lon: number;
  lat: number;
  magnitude: number;
  depthKm: number;
  locality: string;
  time: string;
  mmi: number;
}

export interface LinzSiteDossier {
  lat: number;
  lon: number;
  nztm2000: {
    easting: number;
    northing: number;
    epsg: string;
    datum: string;
  };
  topo50Sheet: string;
  linzKeyConfigured: boolean;
  parcelSource: "linz-wfs-live" | "linz-geodetic-baseline";
  parcels: Array<{
    id: string;
    appellation: string;
    titles: string;
    areaHa: number | null;
    landDistrict: string;
  }>;
  gazetteerMatches: Array<{
    name: string;
    featureType: string;
    distanceKm: number;
  }>;
  elevationMeters: number | null;
}

export interface AiStatusResponse {
  provider: "openai" | "google-gemini";
  configured: boolean;
  fallbackConfigured: boolean;
  geminiConfigured: boolean;
  keyFingerprint: string | null;
  orgConfigured: boolean;
  projectConfigured: boolean;
  defaultModel: OpenAiModelId;
  allowedModels: OpenAiModelId[];
  rateLimit: {
    limitPerMinute: number;
    remaining: number;
  };
  sessionUsage: {
    requests: number;
    totalTokens: number;
  };
}

export interface CopilotAction {
  type:
    | "setNzuPreset"
    | "toggleYieldPlugin"
    | "setCrisisScenario"
    | "focusPillar"
    | "setMapBasemap";
  args: Record<string, unknown>;
}

export interface CopilotEntry {
  id: string;
  role: "user" | "assistant" | "error";
  content: string;
  timestamp: string;
  model?: string;
  appliedActions?: string[];
  usage?: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
  };
  latencyMs?: number;
}

export const CURRENCY_CONFIG: Record<CurrencyCode, { rateFromNzd: number; symbol: string; label: string }> = {
  NZD: { rateFromNzd: 1.0, symbol: "NZ$", label: "New Zealand Dollar" },
  USD: { rateFromNzd: 0.59, symbol: "US$", label: "US Dollar" },
  AUD: { rateFromNzd: 0.91, symbol: "A$", label: "Australian Dollar" },
  EUR: { rateFromNzd: 0.55, symbol: "€", label: "Euro" },
};

export const PILLARS: PillarSpec[] = [
  {
    id: "pukekohe-rovers",
    index: "01",
    title: "Pukekohe Road-Farming Bio-Vehicles",
    region: "Pukekohe Volcanic Loam",
    category: "Autonomous Agro-Mobility",
    imageSrc: "/src/assets/images/pukekohe_bio_vehicles_1796752799774.jpg",
    summary:
      "Mass-timber and mycelium-composite autonomous rovers maintain continuous root-zone telemetry, variable-rate biological inoculation, and zero-compaction soil carbon enrichment across Pukekohe horticultural corridors.",
    carbonRate: 22.4,
    aquiferMLPerHa: 2.8,
    phytominingPerHa: 11200,
    capexPerHa: 26500,
    lat: -37.203,
    lon: 174.904,
    linkedAgentIds: ["A01", "A08", "A12"],
    prompt:
      "Cinematic wide-angle architectural photograph of sleek mass-timber and biocomposite autonomous agricultural vehicles tending terraced dark volcanic loam fields in Pukekohe New Zealand, subtle moss-photovoltaic roof panels and soil micro-probe sensors, soft morning valley mist, golden hour natural illumination, editorial architectural photography, ultra-detailed.",
    telemetry: [
      { label: "Soil Organic Carbon", baseValue: 6.84, variance: 0.06, decimals: 2, unit: "% w/w" },
      { label: "Fleet Power Draw", baseValue: 14.2, variance: 0.7, decimals: 1, unit: "kW/ha" },
      { label: "Root Moisture Index", baseValue: 38.6, variance: 0.4, decimals: 1, unit: "% VWC" },
      { label: "Net Sequestration", baseValue: 22.4, variance: 0.2, decimals: 1, unit: "tCO₂e/ha/yr" },
    ],
  },
  {
    id: "living-bioclinic",
    index: "02",
    title: "Living Healthcare Bioclinic",
    region: "Waitakere Foothills",
    category: "Regenerative Clinical Architecture",
    imageSrc: "/src/assets/images/living_healthcare_bioclinic_1796752800079.jpg",
    summary:
      "Curved native mass-timber and rammed-earth clinical suites paired with living bryophyte and fern bio-filtration courtyard walls that scrub airborne particulates and maintain clinical pathogen suppression without synthetic HVAC loads.",
    carbonRate: 14.8,
    aquiferMLPerHa: 2.1,
    phytominingPerHa: 4800,
    capexPerHa: 34000,
    lat: -36.915,
    lon: 174.544,
    linkedAgentIds: ["A02", "A06", "A07"],
    prompt:
      "Cinematic wide-angle architectural photograph of a serene biophilic regenerative medical clinic constructed from curved Aotearoa native mass timber and rammed earth, living native fern bio-filtration courtyard walls, clean glass clinical suites bathed in diffused natural daylight, tranquil editorial photography.",
    telemetry: [
      { label: "Bio-Wall Scrubbing", baseValue: 99.42, variance: 0.08, decimals: 2, unit: "% PM2.5" },
      { label: "Indoor Humidity", baseValue: 48.5, variance: 0.6, decimals: 1, unit: "% RH" },
      { label: "Thermal Autonomy", baseValue: 94.2, variance: 0.5, decimals: 1, unit: "% passive" },
      { label: "Timber Carbon Lock", baseValue: 412.0, variance: 0.0, decimals: 1, unit: "tCO₂e" },
    ],
  },
  {
    id: "kaitiaki-currency",
    index: "03",
    title: "Kaitiaki Currency Hub",
    region: "Te Whanganui-a-Tara Harbour",
    category: "Ecological Treasury & Clearing",
    imageSrc: "/src/assets/images/kaitiaki_currency_hub_1796752798367.jpg",
    summary:
      "Civic natural-capital clearinghouse bridging verified NZ ETS carbon units, 1.28× indigenous biodiversity uplifts, and Waikato watershed recharge ledgers with cryptographic soil-to-ledger provenance.",
    carbonRate: 19.6,
    aquiferMLPerHa: 3.1,
    phytominingPerHa: 8500,
    capexPerHa: 27000,
    lat: -41.286,
    lon: 174.776,
    linkedAgentIds: ["A04", "A10", "A12"],
    prompt:
      "Cinematic wide-angle architectural photograph of a civic ecological reserve and carbon ledger pavilion in Aotearoa New Zealand, warm cross-laminated timber diagrid hall overlooking native bush and terraced wetland filtration basins, crisp morning sunlight, minimalist contemporary civic architecture.",
    telemetry: [
      { label: "Verified NZU Pool", baseValue: 184250, variance: 120, decimals: 0, unit: "tCO₂e" },
      { label: "Wetland Nitrate Drop", baseValue: 87.4, variance: 0.3, decimals: 1, unit: "% NO₃" },
      { label: "Audit Proof Time", baseValue: 3.1, variance: 0.2, decimals: 1, unit: "ms" },
      { label: "Biodiversity Factor", baseValue: 1.28, variance: 0.0, decimals: 2, unit: "× uplift" },
    ],
  },
  {
    id: "living-housing",
    index: "04",
    title: "Grow-With-You Living Housing",
    region: "Rotorua Canopy Belt",
    category: "Adaptive Myco-Timber Dwellings",
    imageSrc: "/src/assets/images/living_housing_canopy_1796752799516.jpg",
    summary:
      "Modular cross-laminated timber and mycelial-insulation residences woven into regenerating ponga and totara canopy, featuring rainwater-harvesting living roofs and zero-waste structural expansion bays.",
    carbonRate: 16.9,
    aquiferMLPerHa: 3.6,
    phytominingPerHa: 7900,
    capexPerHa: 31500,
    lat: -38.136,
    lon: 176.249,
    linkedAgentIds: ["A02", "A06", "A12"],
    prompt:
      "Cinematic wide-angle architectural photograph of modular expandable mass-timber and mycelium-composite residential homes nestled among regenerating native ponga ferns and totara trees in New Zealand, integrated rooftop rain gardens and warm timber louvres, late afternoon sunlight, editorial grade.",
    telemetry: [
      { label: "Envelope R-Value", baseValue: 6.4, variance: 0.05, decimals: 2, unit: "m²K/W" },
      { label: "Rainwater Retention", baseValue: 96.8, variance: 0.4, decimals: 1, unit: "% capture" },
      { label: "Net Energy Surplus", baseValue: 4.85, variance: 0.18, decimals: 2, unit: "MWh/yr" },
      { label: "Embodied Carbon", baseValue: -68.4, variance: 0.0, decimals: 1, unit: "tCO₂e/unit" },
    ],
  },
  {
    id: "subterranean-transit",
    index: "05",
    title: "Subterranean Living Transit Hub",
    region: "Tamaki Makaurau Basalt Shelf",
    category: "Geothermal & Acoustic Transit",
    imageSrc: "/src/assets/images/subterranean_transit_hub_1796752799032.jpg",
    summary:
      "Volcanic-basalt subterranean concourses spanned by laminated timber arches and deep daylight shafts clad in acoustic moss matrices that absorb rail resonance while regulating tunnel air quality.",
    carbonRate: 15.2,
    aquiferMLPerHa: 2.5,
    phytominingPerHa: 6400,
    capexPerHa: 33500,
    lat: -36.848,
    lon: 174.763,
    linkedAgentIds: ["A02", "A07", "A09", "A12"],
    prompt:
      "Cinematic wide-angle architectural photograph of a sunlit subterranean living transit concourse carved into volcanic basalt, monumental sweeping timber structural arches, deep vertical lightwell shafts lined with cascading native ferns and moss acoustic walls, natural daylight rays, refined transit architecture.",
    telemetry: [
      { label: "Acoustic Attenuation", baseValue: 18.4, variance: 0.3, decimals: 1, unit: "dB drop" },
      { label: "Basalt Thermal Delta", baseValue: 16.2, variance: 0.1, decimals: 1, unit: "°C stable" },
      { label: "Air Exchange Rate", baseValue: 12.6, variance: 0.2, decimals: 1, unit: "ACH" },
      { label: "Peak Capacity", baseValue: 14200, variance: 85, decimals: 0, unit: "pax/hr" },
    ],
  },
  {
    id: "agro-biofoundry",
    index: "06",
    title: "Agro-Forestry Biofoundry",
    region: "Waikato Basin",
    category: "Biomanufacturing & Phytomining",
    imageSrc: "/src/assets/images/agro_forestry_biofoundry_1796752801119.jpg",
    summary:
      "Integrated Waikato campus pairing terraced manuka and harakeke agro-forestry with precision fermentation bioreactors and hyperaccumulator phytomining beds that recover trace metals while recharging underlying aquifers.",
    carbonRate: 24.5,
    aquiferMLPerHa: 4.8,
    phytominingPerHa: 24500,
    capexPerHa: 25500,
    lat: -37.787,
    lon: 175.279,
    linkedAgentIds: ["A01", "A03", "A04", "A05", "A11"],
    prompt:
      "Cinematic wide-angle editorial photograph of an integrated Waikato New Zealand agro-forestry and precision biomanufacturing campus, sleek glass-and-timber bioreactor halls set among terraced native manuka groves, flax wetlands, and pastoral shelterbelts, soft golden morning light, atmospheric depth.",
    telemetry: [
      { label: "Aquifer Recharge", baseValue: 4.8, variance: 0.05, decimals: 2, unit: "ML/ha/yr" },
      { label: "Phytomining Yield", baseValue: 24500, variance: 140, decimals: 0, unit: "NZ$/ha/yr" },
      { label: "Bioreactor Uptime", baseValue: 99.1, variance: 0.1, decimals: 1, unit: "% batch" },
      { label: "Canopy Sequestration", baseValue: 24.5, variance: 0.2, decimals: 1, unit: "tCO₂e/ha/yr" },
    ],
  },
];

export const DEFAULT_PILLAR_ALLOCATION: PillarAllocationMap = {
  "pukekohe-rovers": 18,
  "living-bioclinic": 12,
  "kaitiaki-currency": 16,
  "living-housing": 18,
  "subterranean-transit": 12,
  "agro-biofoundry": 24,
};

export const INITIAL_AGENTS: BioAgent[] = [
  {
    id: "A01",
    name: "Rhizosphere Nutrient Broker",
    domain: "Soil & Nitrogen Symbiosis",
    invariant: "C:N Ratio ∈ [10.5, 13.0]",
    baseLoadPct: 46,
    baseLatencyMs: 2.1,
    baseOutput: "22.4 tCO₂e/ha/yr",
    kaitiakiMetric: "Microbial biomass +34% YoY · Zero synthetic N₂",
    investorImpact: "Stabilizes +NZ$1,120/ha/yr soil carbon stream",
    affectedBy: ["cyclone", "quake"],
    crisisLoadDelta: 24,
    crisisNote: {
      nominal: "Balanced mycorrhizal nutrient exchange across Pukekohe & Waikato zones.",
      cyclone: "Suspending foliar dosing; diverting runoff enzymes to retention swales.",
      quake: "Re-indexing subsurface moisture probes after lateral shear wave.",
      pathogen: "Maintaining baseline rhizosphere flux; no vector crossover detected.",
    },
  },
  {
    id: "A02",
    name: "Mycelial Structural Lattice",
    domain: "Living Timber & Composite",
    invariant: "Strain < 0.18% elastic limit",
    baseLoadPct: 38,
    baseLatencyMs: 1.8,
    baseOutput: "412 tCO₂e locked",
    kaitiakiMetric: "100% bio-based structural mass · Zero toxic resin",
    investorImpact: "Extends asset structural design life beyond 75 yrs",
    affectedBy: ["cyclone", "quake"],
    crisisLoadDelta: 38,
    crisisNote: {
      nominal: "Continuous self-healing micro-fissure monitoring across CLT joints.",
      cyclone: "Locking perimeter timber louvres against 145 km/h uplift gusts.",
      quake: "Activating base-isolation dampers across Rotorua & Tamaki structures.",
      pathogen: "Nominal structural stiffness; envelope seals tightened +12%.",
    },
  },
  {
    id: "A03",
    name: "Waikato Aquifer Arbiter",
    domain: "Hydrology & Recharge",
    invariant: "Turbidity < 0.8 NTU",
    baseLoadPct: 52,
    baseLatencyMs: 2.4,
    baseOutput: "3.42 ML/ha/yr",
    kaitiakiMetric: "87.4% wetland nitrate stripping · Tuna habitat flow preserved",
    investorImpact: "Generates NZ$420/ML verified freshwater credit cashflow",
    affectedBy: ["cyclone"],
    crisisLoadDelta: 41,
    crisisNote: {
      nominal: "Routing surplus winter rainfall into terraced harakeke recharge basins.",
      cyclone: "Opening flood bypass weirs; absorbing 240 mm surge without siltation.",
      quake: "Verifying deep bore casing pressure integrity; zero fissure leak.",
      pathogen: "Isolating potable intake membrane stage for secondary UV pass.",
    },
  },
  {
    id: "A04",
    name: "NZU Carbon Ledger Verifier",
    domain: "Neuro-Symbolic ETS Audit",
    invariant: "Proof Hash = 100% Match",
    baseLoadPct: 41,
    baseLatencyMs: 2.9,
    baseOutput: "184,250 NZU",
    kaitiakiMetric: "Transparent iwi-trust provenance on every hectare",
    investorImpact: "Eliminates registry audit lag for quarterly NZU settlement",
    affectedBy: ["cyclone", "quake"],
    crisisLoadDelta: 15,
    crisisNote: {
      nominal: "Signing hourly biomass & biochar sequestration attestations.",
      cyclone: "Flagging storm-felled windthrow for immediate biochar conversion audit.",
      quake: "Snapshotting pre-event registry state to redundant iwi-trust nodes.",
      pathogen: "Standard telemetry attestation cadence maintained.",
    },
  },
  {
    id: "A05",
    name: "Phytomining Bio-Extractor",
    domain: "Trace Mineral Recovery",
    invariant: "Soil Heavy Metal < Safe Cap",
    baseLoadPct: 49,
    baseLatencyMs: 3.1,
    baseOutput: "NZ$14,500/ha/yr",
    kaitiakiMetric: "Remediates trace metals while restoring native soil biota",
    investorImpact: "High-margin commodity revenue decoupling yield from NZU spot",
    affectedBy: ["cyclone"],
    crisisLoadDelta: 19,
    crisisNote: {
      nominal: "Harvesting hyperaccumulator biomass for nickel & zinc bio-refining.",
      cyclone: "Halting harvest conveyors; anchoring hyperaccumulator root mats.",
      quake: "Checking leachate liner continuity under Waikato extraction beds.",
      pathogen: "Nominal extraction kinetics.",
    },
  },
  {
    id: "A06",
    name: "Canopy Microclimate Regulator",
    domain: "Evapotranspiration & Albedo",
    invariant: "VPD ∈ [0.6, 1.3] kPa",
    baseLoadPct: 44,
    baseLatencyMs: 2.2,
    baseOutput: "-2.1°C urban delta",
    kaitiakiMetric: "Native podocarp & ponga understory moisture preserved",
    investorImpact: "Cuts peak cooling OpEx across bioclinic & housing assets",
    affectedBy: ["cyclone", "pathogen"],
    crisisLoadDelta: 33,
    crisisNote: {
      nominal: "Modulating misting and canopy transpiration across bioclinic & housing.",
      cyclone: "Feathering windbreak baffles and draining rooftop retention trays.",
      quake: "Nominal transpiration; roof cistern valves locked to prevent sloshing.",
      pathogen: "Increasing stomatal humidity curtain to trap airborne particulates.",
    },
  },
  {
    id: "A07",
    name: "Bio-Clinic Air & Pathogen Guard",
    domain: "Biosurveillance & Scrubbing",
    invariant: "CFU/m³ < 25 clinical",
    baseLoadPct: 35,
    baseLatencyMs: 1.6,
    baseOutput: "99.42% capture",
    kaitiakiMetric: "Living fern bio-wall air purification without chemical biocides",
    investorImpact: "Maintains 99.9% clinical operational continuity under surge",
    affectedBy: ["pathogen"],
    crisisLoadDelta: 56,
    crisisNote: {
      nominal: "Continuous PCR-optical aerosol scanning across fern bio-walls.",
      cyclone: "Switching clinical suites to closed-loop botanical filtration.",
      quake: "Battery islanding active; negative-pressure isolation maintained.",
      pathogen: "Engaging emergency botanical + UV-C purge across all clinical wards.",
    },
  },
  {
    id: "A08",
    name: "Autonomous Agro-Rover Fleet",
    domain: "Pukekohe Field Dispatch",
    invariant: "Ground Pressure < 35 kPa",
    baseLoadPct: 58,
    baseLatencyMs: 2.7,
    baseOutput: "14.2 kW/ha net",
    kaitiakiMetric: "Zero topsoil compaction across Pukekohe volcanic loam",
    investorImpact: "Reduces diesel & labor field OpEx by 68%",
    affectedBy: ["cyclone", "quake"],
    crisisLoadDelta: 29,
    crisisNote: {
      nominal: "18 rovers executing precision strip-mulching and soil probing.",
      cyclone: "Recalling rovers to elevated timber charging shelters.",
      quake: "Emergency stop engaged; surveying Pukekohe access embankments.",
      pathogen: "Rovers re-tasked to perimeter mist-sanitization sweeps.",
    },
  },
  {
    id: "A09",
    name: "Subterranean Thermal Exchanger",
    domain: "Basalt Mass & Transit Air",
    invariant: "Temp ∈ [15.5, 17.5] °C",
    baseLoadPct: 47,
    baseLatencyMs: 2.5,
    baseOutput: "12.6 ACH passive",
    kaitiakiMetric: "18.4 dB moss acoustic damping · Daylight lightwells",
    investorImpact: "Saves 42% subterranean ventilation & thermal energy spend",
    affectedBy: ["quake", "pathogen"],
    crisisLoadDelta: 36,
    crisisNote: {
      nominal: "Balancing geothermal basalt exchange across Tamaki concourses.",
      cyclone: "Sealing surface portal louvers against wind-driven rain ingress.",
      quake: "Inspecting basalt arch extensometers; clearing passenger platforms.",
      pathogen: "Switching concourse moss curtains to high-velocity HEPA-bio scrub.",
    },
  },
  {
    id: "A10",
    name: "Kaitiaki Treasury Clearing",
    domain: "Biodiversity Dividend Split",
    invariant: "Settlement Latency < 5 ms",
    baseLoadPct: 31,
    baseLatencyMs: 1.9,
    baseOutput: "1.28× uplift",
    kaitiakiMetric: "Direct stewardship dividend routing to local hapū trusts",
    investorImpact: "Automates green-bond coupon coverage & carbon settlement",
    affectedBy: ["cyclone", "quake", "pathogen"],
    crisisLoadDelta: 12,
    crisisNote: {
      nominal: "Distributing verified carbon and aquifer yields to stakeholder ledgers.",
      cyclone: "Releasing parametric storm-resilience reserve tranche automatically.",
      quake: "Activating emergency infrastructure continuity escrow.",
      pathogen: "Allocating surge clinical operations credit pool.",
    },
  },
  {
    id: "A11",
    name: "Biofoundry Fermentation Scheduler",
    domain: "Manuka & Biopolymer Batch",
    invariant: "DO₂ > 32% saturation",
    baseLoadPct: 62,
    baseLatencyMs: 3.3,
    baseOutput: "99.1% uptime",
    kaitiakiMetric: "Valorizes native manuka & harakeke sidestreams cleanly",
    investorImpact: "Drives recurring precision-fermentation feedstock margins",
    affectedBy: ["quake", "pathogen"],
    crisisLoadDelta: 21,
    crisisNote: {
      nominal: "Running 12 parallel precision-fermentation biopolymer trains.",
      cyclone: "Transferring campus microgrid to stored hydro-biogas reserves.",
      quake: "Locking bioreactor gimbals and isolating pressure relief manifolds.",
      pathogen: "Reprioritizing Train B4 to antimicrobial botanical extract synthesis.",
    },
  },
  {
    id: "A12",
    name: "Hikurangi Seismic & Storm Sentinel",
    domain: "WASI Sub-5ms Safety Bus",
    invariant: "Dispatch Cycle ≤ 4.8 ms",
    baseLoadPct: 28,
    baseLatencyMs: 1.4,
    baseOutput: "Zero-fault bus",
    kaitiakiMetric: "Protects life safety & ecological infrastructure before shockwaves hit",
    investorImpact: "Lowers parametric catastrophe insurance premiums by ~24%",
    affectedBy: ["cyclone", "quake", "pathogen"],
    crisisLoadDelta: 52,
    crisisNote: {
      nominal: "Polling GeoNet P-wave, MetService barometer, and bio-aerosol nodes.",
      cyclone: "Broadcasting Category-3 wind & flood preemption across 11 peer agents.",
      quake: "Issuing 4.2 ms P-wave pre-shear shutdown ahead of S-wave arrival.",
      pathogen: "Coordinating multi-site airlock & bio-wall isolation protocol.",
    },
  },
];

export const YIELD_PLUGINS: YieldPlugin[] = [
  {
    id: "P01",
    name: "Mycorrhizal Nitrogen Bridge",
    category: "Soil Carbon",
    description: "Fungal-bacterial consortia accelerating root-zone carbon stabilization in volcanic loam.",
    carbonBoostPct: 14,
    aquiferBoostPct: 4,
    phytominingBoostPct: 6,
    memoryKb: 412,
    targetAgents: ["A01", "A08"],
  },
  {
    id: "P02",
    name: "Biochar Pyrolysis Loop",
    category: "Permanent Lock-In",
    description: "Converts agro-forestry prunings into recalcitrant biochar verified under NZU pools.",
    carbonBoostPct: 22,
    aquiferBoostPct: 3,
    phytominingBoostPct: 0,
    memoryKb: 528,
    targetAgents: ["A04", "A11"],
  },
  {
    id: "P03",
    name: "Riparian Harakeke Bio-Filter",
    category: "Waikato Hydrology",
    description: "Phytoremediation wetland terraces increasing clean aquifer recharge volume and nitrate capture.",
    carbonBoostPct: 5,
    aquiferBoostPct: 18,
    phytominingBoostPct: 4,
    memoryKb: 384,
    targetAgents: ["A03", "A06"],
  },
  {
    id: "P04",
    name: "Hyperaccumulator Nickel/Zinc Array",
    category: "Phytomining",
    description: "Selective native & brassica hyperaccumulators boosting trace-mineral harvest density.",
    carbonBoostPct: 3,
    aquiferBoostPct: 0,
    phytominingBoostPct: 25,
    memoryKb: 496,
    targetAgents: ["A05", "A11"],
  },
  {
    id: "P05",
    name: "Acoustic Moss Subterranean Matrix",
    category: "Transit & Energy",
    description: "Living bryophyte wall panels cutting transit ventilation energy and raising thermal recovery.",
    carbonBoostPct: 6,
    aquiferBoostPct: 2,
    phytominingBoostPct: 0,
    memoryKb: 360,
    targetAgents: ["A02", "A09"],
  },
  {
    id: "P06",
    name: "Symbolic NZU Zero-Knowledge Proof",
    category: "Registry Settlement",
    description: "Cryptographic real-time attestation eliminating audit friction across Kaitiaki clearing.",
    carbonBoostPct: 8,
    aquiferBoostPct: 5,
    phytominingBoostPct: 5,
    memoryKb: 640,
    targetAgents: ["A04", "A10"],
  },
];

export const CRISIS_PROFILES: Record<
  CrisisType,
  {
    label: string;
    shortDesc: string;
    severity: string;
    recoveryMinutes: number;
    yieldDragPct: number;
    wasiSteps: Array<{ step: string; agent: string; latencyMs: number; action: string }>;
  }
> = {
  cyclone: {
    label: "Ex-Tropical Cyclone",
    shortDesc: "145 km/h gusts · 240 mm/24h extreme surge",
    severity: "Critical Weather",
    recoveryMinutes: 140,
    yieldDragPct: 4.5,
    wasiSteps: [
      { step: "01", agent: "A12 Sentinel", latencyMs: 1.3, action: "Detected rapid 18 hPa barometric drop; broadcast Storm Mode." },
      { step: "02", agent: "A03 Arbiter", latencyMs: 2.6, action: "Opened harakeke flood bypass weirs; reserved 140 ML surge capacity." },
      { step: "03", agent: "A08 Rovers", latencyMs: 3.5, action: "Recalled 18 Pukekohe bio-rovers to anchored timber shelters." },
      { step: "04", agent: "A02 Lattice", latencyMs: 4.4, action: "Locked CLT storm shutters and isolated microgrid wind loads." },
    ],
  },
  quake: {
    label: "Mw 6.8 Hikurangi Quake",
    shortDesc: "0.42g PGA shear · P-wave intercept",
    severity: "Seismic Alert",
    recoveryMinutes: 95,
    yieldDragPct: 3.0,
    wasiSteps: [
      { step: "01", agent: "A12 Sentinel", latencyMs: 1.1, action: "P-wave trigger intercepted 9.4 s ahead of destructive S-wave." },
      { step: "02", agent: "A09 Transit", latencyMs: 2.2, action: "Braked subterranean rail stock; opened basalt lightwell exits." },
      { step: "03", agent: "A02 Lattice", latencyMs: 3.4, action: "Engaged timber-mycelial base isolators across Rotorua & Tamaki." },
      { step: "04", agent: "A11 Biofoundry", latencyMs: 4.2, action: "Sealed fermentation manifolds and islanded battery microgrid." },
    ],
  },
  pathogen: {
    label: "Airborne Pathogen Spike",
    shortDesc: "Bio-aerosol > 180 CFU/m³ in corridor",
    severity: "Biosecurity Alert",
    recoveryMinutes: 55,
    yieldDragPct: 1.5,
    wasiSteps: [
      { step: "01", agent: "A07 BioGuard", latencyMs: 1.5, action: "Optical PCR node flagged bio-aerosol plume at Portal North." },
      { step: "02", agent: "A09 Transit", latencyMs: 2.7, action: "Switched subterranean moss baffles to high-velocity UV-C scrub." },
      { step: "03", agent: "A06 Canopy", latencyMs: 3.6, action: "Raised bioclinic botanical misting curtain; sealed intake dampers." },
      { step: "04", agent: "A11 Biofoundry", latencyMs: 4.5, action: "Allocated Train B4 to emergency manuka antimicrobial extract batch." },
    ],
  },
};
