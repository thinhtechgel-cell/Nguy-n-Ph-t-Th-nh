export type NodeType = 'junction' | 'reservoir' | 'tank';
export type LinkType = 'pipe' | 'pump' | 'prv';
export type SolverMode = 'DDA' | 'PDA';

export type AppTab = 'network' | 'analytics' | 'pso' | 'theory' | 'tcvn';
export type CanvasTool =
  | 'select'
  | 'pan'
  | 'add-junction'
  | 'add-reservoir'
  | 'add-tank'
  | 'add-pipe'
  | 'add-pump'
  | 'add-prv'
  | 'delete';

export type NodeDisplayMetric = 'pressure' | 'head' | 'demand';
export type LinkDisplayMetric = 'velocity' | 'flow' | 'headloss';

export interface Point2D {
  x: number;
  y: number;
}

export interface HydraulicNode {
  id: string;
  name: string;
  type: NodeType;
  x: number;
  y: number;
  elevation: number; // MĐTN (m)
  designElevation?: number; // MĐTK (m)
  baseDemand: number; // L/s
  patternId: string;
  emitterCoeff: number; // C_e (L/s / m^0.5)
  requiredPressure: number; // P yêu cầu (m) theo TCVN
  locked?: boolean;
  zone?: string;
  // Reservoir specific
  reservoirHead?: number; // Total head (m)
  // Tank specific
  tankInitLevel?: number; // Mực nước ban đầu trên đáy đài (m)
  tankMinLevel?: number; // Mực nước tối thiểu (m)
  tankMaxLevel?: number; // Mực nước tối đa (m)
  tankDiameter?: number; // Đường kính đài (m)
}

export interface HydraulicLink {
  id: string;
  name: string;
  type: LinkType;
  fromId: string;
  toId: string;
  vertices: Point2D[];
  length: number; // m (for pipe)
  diameter: number; // mm
  roughness: number; // Hazen-Williams C
  minorLoss?: number; // K
  status: 'open' | 'closed';
  zoneLabel?: string;
  // Pump specific
  pumpCurveId?: string;
  pumpSpeed?: number; // Base speed multiplier (e.g., 1.0)
  pumpSchedule24h?: number[]; // 24 hourly speed ratios (0 = off, 0.5..1.2)
  // PRV specific
  prvSetting?: number; // Áp lực đặt hạ lưu (m)
  prvSchedule24h?: number[]; // 24 hourly pressure settings (m)
}

export interface TimePattern {
  id: string;
  name: string;
  description: string;
  multipliers: number[]; // 24 hourly factors
}

export interface PumpCurve {
  id: string;
  name: string;
  shutoffHead: number; // H0 (m)
  designFlow: number; // Q_design (L/s)
  designHead: number; // H_design (m)
  maxFlow: number; // Q_max (L/s)
  peakEfficiency: number; // 0..1 (e.g. 0.78)
}

export interface TcvnThresholds {
  presetName: string;
  minPressure: number; // m (TCVN 33:2006 >= 10m cho 1 tầng, +4m mỗi tầng)
  maxPressure: number; // m (<= 45m hoặc 60m)
  minVelocity: number; // m/s (tự làm sạch >= 0.5 m/s hoặc 0.3 m/s)
  maxVelocity: number; // m/s (<= 2.2 m/s)
  economicVelocityMin: number; // 0.6 m/s
  economicVelocityMax: number; // 1.5 m/s
  pdaMinPressure: number; // m (ngưỡng P_min trong công thức Wagner, thường = 0)
}

export interface HydraulicNetwork {
  name: string;
  description: string;
  nodes: HydraulicNode[];
  links: HydraulicLink[];
  patterns: TimePattern[];
  curves: PumpCurve[];
  tcvn: TcvnThresholds;
  solverMode: SolverMode;
}

export interface HourlyNodeResult {
  nodeId: string;
  head: number; // Cột áp H (m)
  pressure: number; // Áp lực dư P (m)
  demandRequested: number; // L/s
  demandActual: number; // L/s (in PDA may be < requested)
  leakageFlow: number; // L/s (emitter)
  tankLevel?: number; // m (if tank)
  satisfactionRatio: number; // 0..1
}

export type LinkOperationalState = 'open' | 'closed' | 'active_prv' | 'pump_on' | 'pump_off_check';

export interface HourlyLinkResult {
  linkId: string;
  flow: number; // L/s (positive: fromId -> toId)
  velocity: number; // m/s (magnitude)
  headloss: number; // m
  unitHeadloss: number; // m/km
  pumpHeadGain?: number; // m
  pumpPowerKw?: number; // kW
  pumpEfficiency?: number; // 0..1
  state: LinkOperationalState;
}

export interface HourlyStepResult {
  hour: number; // 0..23
  converged: boolean;
  iterations: number;
  maxResidual: number;
  nodes: Record<string, HourlyNodeResult>;
  links: Record<string, HourlyLinkResult>;
  summary: {
    minPressure: number;
    avgPressure: number;
    maxPressure: number;
    totalDemandRequested: number; // L/s
    totalDemandActual: number; // L/s
    totalLeakage: number; // L/s
    totalPumpPowerKw: number; // kW
    demandMultiplier: number;
  };
}

export type AlertSeverity = 'error' | 'warning' | 'info';

export interface HydraulicAlert {
  id: string;
  severity: AlertSeverity;
  elementId: string;
  elementName: string;
  elementType: 'node' | 'link';
  title: string;
  detail: string;
  hours: number[];
  firstHour: number;
  badgeText: string; // e.g., "Cực trị 3h", "5 bước"
}

export interface SimulationResult {
  timestamp: string;
  solverMode: SolverMode;
  hourly: HourlyStepResult[];
  alerts: HydraulicAlert[];
  kpis: {
    totalVolumeSuppliedM3: number;
    totalDemandRequestedM3: number;
    totalLeakageM3: number;
    totalPumpEnergyKwh: number;
    dailyElectricityCostVnd: number;
    minPressureAll24h: number;
    avgPressureAll24h: number;
    maxPressureAll24h: number;
    maxVelocityAll24h: number;
    tcvnCompliancePct: number;
    pdaSatisfactionPct: number;
  };
}

export interface ElectricityTariff {
  offPeakPrice: number; // VNĐ/kWh (22h - 04h)
  normalPrice: number; // VNĐ/kWh
  peakPrice: number; // VNĐ/kWh (9h-11h, 17h-20h)
}

export interface PsoConfig {
  swarmSize: number; // e.g. 24
  maxIterations: number; // e.g. 40
  inertiaWeight: number; // w e.g. 0.72
  cognitiveCoeff: number; // c1 e.g. 1.49
  socialCoeff: number; // c2 e.g. 1.49
  controlBlockHours: 3 | 1; // 3h (8 blocks) or 1h (24 blocks)
  optimizePumpIds: string[];
  optimizePrvIds: string[];
  pumpSpeedMin: number; // e.g. 0.65
  pumpSpeedMax: number; // e.g. 1.15
  prvSettingMin: number; // e.g. 14 m
  prvSettingMax: number; // e.g. 34 m
  electricityWeight: number; // 1.0
  leakageWeight: number; // 1.0
  penaltyWeight: number; // 5000
  tariff: ElectricityTariff;
}

export interface PsoIterationPoint {
  iteration: number;
  bestFitness: number;
  avgFitness: number;
  bestCostVnd: number;
  bestAvgPressure: number;
  violations: number;
}

export interface PsoResult {
  completed: boolean;
  stoppedEarly: boolean;
  elapsedMs: number;
  history: PsoIterationPoint[];
  baselineKpis: SimulationResult['kpis'];
  optimizedKpis: SimulationResult['kpis'];
  optimizedPumpSchedules: Record<string, number[]>; // linkId -> 24 hourly speeds
  optimizedPrvSchedules: Record<string, number[]>; // linkId -> 24 hourly settings (m)
  optimizedSimulation: SimulationResult;
}
