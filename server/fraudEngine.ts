import { db, type CustomerRow, type FraudRuleRow } from './db.ts';

export interface TransactionFeatureVector {
  amountRatioLog: number;
  velocity10m: number;
  geoMismatch: number;
  newDeviceFlag: number;
  offHourScore: number;
  channelRiskScore: number;
}

export interface FeatureContribution {
  feature: string;
  value: string;
  contribution: number;
}

export interface FraudEvaluationResult {
  ruleScore: number;
  mlProbability: number;
  combinedRiskScore: number;
  riskLevel: 'LOW' | 'MEDIUM' | 'HIGH';
  recommendedStatus: 'APPROVED' | 'FLAGGED' | 'BLOCKED';
  triggeredRules: { ruleKey: string; ruleName: string; weight: number; detail: string }[];
  featureContributions: FeatureContribution[];
  modelVersion: string;
  disclaimerNote: string;
}

export interface ModelMetricsSummary {
  modelName: string;
  modelVersion: string;
  treeCount: number;
  subSampleSize: number;
  trainingSamples: number;
  validationSamples: number;
  accuracy: number;
  precision: number;
  recall: number;
  f1Score: number;
  confusionMatrix: { tp: number; fp: number; tn: number; fn: number };
  features: { name: string; description: string }[];
  limitations: string[];
}

interface IsolationNode {
  type: 'external' | 'internal';
  size?: number;
  splitAttr?: number;
  splitVal?: number;
  left?: IsolationNode;
  right?: IsolationNode;
}

function createSeededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function cFactor(n: number): number {
  if (n <= 1) return 0;
  if (n === 2) return 1;
  const H = Math.log(n - 1) + 0.5772156649;
  return 2 * H - (2 * (n - 1)) / n;
}

function buildIsolationTree(
  data: number[][],
  height: number,
  maxHeight: number,
  rng: () => number
): IsolationNode {
  if (height >= maxHeight || data.length <= 1) {
    return { type: 'external', size: data.length };
  }

  const numFeatures = data[0].length;
  const attr = Math.floor(rng() * numFeatures);
  let minVal = Infinity;
  let maxVal = -Infinity;
  for (const row of data) {
    if (row[attr] < minVal) minVal = row[attr];
    if (row[attr] > maxVal) maxVal = row[attr];
  }

  if (maxVal - minVal < 1e-9) {
    return { type: 'external', size: data.length };
  }

  const splitVal = minVal + rng() * (maxVal - minVal);
  const leftData: number[][] = [];
  const rightData: number[][] = [];
  for (const row of data) {
    if (row[attr] < splitVal) leftData.push(row);
    else rightData.push(row);
  }

  return {
    type: 'internal',
    splitAttr: attr,
    splitVal,
    left: buildIsolationTree(leftData, height + 1, maxHeight, rng),
    right: buildIsolationTree(rightData, height + 1, maxHeight, rng),
  };
}

function pathLength(point: number[], node: IsolationNode, currentHeight: number): number {
  if (node.type === 'external') {
    return currentHeight + cFactor(node.size ?? 0);
  }
  const attr = node.splitAttr ?? 0;
  const splitVal = node.splitVal ?? 0;
  if (point[attr] < splitVal) {
    return pathLength(point, node.left!, currentHeight + 1);
  }
  return pathLength(point, node.right!, currentHeight + 1);
}

function vectorToArray(v: TransactionFeatureVector): number[] {
  return [
    v.amountRatioLog,
    v.velocity10m,
    v.geoMismatch,
    v.newDeviceFlag,
    v.offHourScore,
    v.channelRiskScore,
  ];
}

class SyntheticIsolationForestModel {
  private trees: IsolationNode[] = [];
  private readonly treeCount = 48;
  private readonly subSampleSize = 128;
  private readonly maxHeight = Math.ceil(Math.log2(128));
  public readonly modelVersion = 'IsolationForest-TS-v1.2';
  public metrics: ModelMetricsSummary;

  constructor() {
    const rng = createSeededRng(20260411);
    const trainingCorpus: number[][] = [];

    // 1,000 normal synthetic banking feature vectors + 80 subtle outliers in training
    for (let i = 0; i < 1000; i++) {
      trainingCorpus.push([
        Math.min(1.4, Math.abs(rng() * 0.75 + rng() * 0.45)), // amountRatioLog near 0..1.2
        rng() < 0.85 ? 1 : 2, // normal velocity
        rng() < 0.94 ? 0 : 0.4, // mostly home country
        rng() < 0.95 ? 0 : 1, // mostly trusted device
        rng() * 0.35, // normal daytime/evening hours
        rng() * 0.3, // normal channels
      ]);
    }
    for (let i = 0; i < 80; i++) {
      trainingCorpus.push([
        1.6 + rng() * 1.9,
        3 + Math.floor(rng() * 5),
        rng() < 0.75 ? 1 : 0.4,
        rng() < 0.8 ? 1 : 0,
        0.55 + rng() * 0.45,
        0.55 + rng() * 0.45,
      ]);
    }

    for (let t = 0; t < this.treeCount; t++) {
      const sample: number[][] = [];
      for (let s = 0; s < this.subSampleSize; s++) {
        const idx = Math.floor(rng() * trainingCorpus.length);
        sample.push(trainingCorpus[idx]);
      }
      this.trees.push(buildIsolationTree(sample, 0, this.maxHeight, rng));
    }

    // Evaluate on held-out synthetic validation set (240 normal + 60 suspicious)
    let tp = 0;
    let fp = 0;
    let tn = 0;
    let fn = 0;

    for (let i = 0; i < 240; i++) {
      const vec = [
        Math.min(1.3, rng() * 0.8),
        rng() < 0.88 ? 1 : 2,
        rng() < 0.95 ? 0 : 0.4,
        rng() < 0.96 ? 0 : 1,
        rng() * 0.35,
        rng() * 0.3,
      ];
      const prob = this.predictProbabilityFromArray(vec);
      if (prob >= 0.58) fp++;
      else tn++;
    }

    for (let i = 0; i < 60; i++) {
      const vec = [
        1.5 + rng() * 2.1,
        2 + Math.floor(rng() * 5),
        rng() < 0.8 ? 1 : 0.4,
        rng() < 0.85 ? 1 : 0,
        0.5 + rng() * 0.5,
        0.5 + rng() * 0.5,
      ];
      const prob = this.predictProbabilityFromArray(vec);
      if (prob >= 0.58) tp++;
      else fn++;
    }

    const total = tp + fp + tn + fn;
    const accuracy = total > 0 ? Number(((tp + tn) / total).toFixed(4)) : 0;
    const precision = tp + fp > 0 ? Number((tp / (tp + fp)).toFixed(4)) : 0;
    const recall = tp + fn > 0 ? Number((tp / (tp + fn)).toFixed(4)) : 0;
    const f1Score = precision + recall > 0 ? Number(((2 * precision * recall) / (precision + recall)).toFixed(4)) : 0;

    this.metrics = {
      modelName: 'Ensemble Isolation Forest Anomaly Scorer',
      modelVersion: this.modelVersion,
      treeCount: this.treeCount,
      subSampleSize: this.subSampleSize,
      trainingSamples: trainingCorpus.length,
      validationSamples: total,
      accuracy,
      precision,
      recall,
      f1Score,
      confusionMatrix: { tp, fp, tn, fn },
      features: [
        {
          name: 'Log Amount Ratio (amountRatioLog)',
          description: 'Log-transformed ratio of transaction amount relative to the customer historical mean spend.',
        },
        {
          name: '10-Minute Velocity (velocity10m)',
          description: 'Number of transactions initiated by the customer within the trailing 10-minute window.',
        },
        {
          name: 'Geo-Distance Mismatch (geoMismatch)',
          description: 'Encoded discrepancy between transaction city/country and customer home jurisdiction.',
        },
        {
          name: 'Untrusted Device Indicator (newDeviceFlag)',
          description: 'Binary signal indicating whether the transaction device fingerprint is unrecognized.',
        },
        {
          name: 'Temporal Off-Hour Score (offHourScore)',
          description: 'Normalized deviation from standard banking activity windows (peaks between 01:00 and 04:30 UTC).',
        },
        {
          name: 'Channel Risk Weight (channelRiskScore)',
          description: 'Prior risk weighting by payment rail (e.g., International SWIFT vs domestic POS/Payroll).',
        },
      ],
      limitations: [
        'Trained on synthetic banking distributions for academic demonstration; production banks calibrate on labeled historical chargeback ledgers.',
        'Isolation Forest measures statistical novelty/outlier isolation depth, which is not equivalent to confirmed fraudulent intent.',
        'High anomaly scores must undergo analyst review before permanent account restrictions or regulatory reporting.',
      ],
    };
  }

  public predictProbabilityFromArray(point: number[]): number {
    let totalPath = 0;
    for (const tree of this.trees) {
      totalPath += pathLength(point, tree, 0);
    }
    const avgPath = totalPath / this.trees.length;
    const c = cFactor(this.subSampleSize);
    const rawAnomaly = Math.pow(2, -avgPath / c);
    // Calibrate around 0.48..0.82 Isolation Forest score range into 0.03..0.98 probability
    const calibrated = Math.max(0.03, Math.min(0.98, (rawAnomaly - 0.36) / 0.34));
    return Number(calibrated.toFixed(4));
  }

  public predict(vec: TransactionFeatureVector): number {
    return this.predictProbabilityFromArray(vectorToArray(vec));
  }
}

export const isolationForestModel = new SyntheticIsolationForestModel();

export function getSettingsMap(): Record<string, string> {
  const rows = db.prepare('SELECT setting_key, setting_value FROM system_settings').all() as {
    setting_key: string;
    setting_value: string;
  }[];
  const map: Record<string, string> = {};
  for (const r of rows) {
    map[r.setting_key] = r.setting_value;
  }
  return map;
}

export function evaluateTransactionFraud(input: {
  customer: CustomerRow;
  amount: number;
  txType: 'DEPOSIT' | 'WITHDRAWAL' | 'TRANSFER';
  locationCity: string;
  locationCountry: string;
  deviceId: string;
  merchantOrChannel: string;
  timestampIso?: string;
}): FraudEvaluationResult {
  const rules = db.prepare('SELECT * FROM fraud_rules WHERE enabled = 1').all() as FraudRuleRow[];
  const settings = getSettingsMap();

  const lowMax = Number(settings.low_risk_max ?? 39);
  const mediumMax = Number(settings.medium_risk_max ?? 69);
  const autoBlockThreshold = Number(settings.auto_block_threshold ?? 88);
  const ruleWeightRatio = Number(settings.rule_weight_ratio ?? 0.45);
  const mlWeightRatio = Number(settings.ml_weight_ratio ?? 0.55);

  // Recent 10 minute transactions count for velocity check
  const velocityRow = db
    .prepare(
      `SELECT COUNT(*) AS cnt FROM transactions
       WHERE customer_id = ? AND datetime(created_at) >= datetime('now', '-10 minutes')`
    )
    .get(input.customer.id) as { cnt: number };
  const velocityCount = (velocityRow?.cnt ?? 0) + 1;

  let trustedDevices: string[] = [];
  try {
    trustedDevices = JSON.parse(input.customer.trusted_devices) as string[];
  } catch {
    trustedDevices = [];
  }
  const isNewDevice = !trustedDevices.includes(input.deviceId);
  const isCrossBorder = input.locationCountry.toUpperCase() !== input.customer.home_country.toUpperCase();
  const isDifferentCity = input.locationCity.toLowerCase() !== input.customer.home_city.toLowerCase();
  const avgTx = Math.max(50, input.customer.avg_tx_amount || 300);
  const amountRatio = input.amount / avgTx;

  let ruleScoreAccum = 0;
  const triggeredRules: { ruleKey: string; ruleName: string; weight: number; detail: string }[] = [];

  for (const rule of rules) {
    if (rule.rule_key === 'MAX_SINGLE_AMOUNT' && input.amount > rule.threshold_value) {
      ruleScoreAccum += rule.weight_score;
      triggeredRules.push({
        ruleKey: rule.rule_key,
        ruleName: rule.rule_name,
        weight: rule.weight_score,
        detail: `Amount $${input.amount.toLocaleString()} exceeded threshold $${rule.threshold_value.toLocaleString()}`,
      });
    } else if (rule.rule_key === 'HIGH_VELOCITY_WINDOW' && velocityCount >= rule.threshold_value) {
      ruleScoreAccum += rule.weight_score;
      triggeredRules.push({
        ruleKey: rule.rule_key,
        ruleName: rule.rule_name,
        weight: rule.weight_score,
        detail: `${velocityCount} transactions in 10 minutes (limit ${rule.threshold_value})`,
      });
    } else if (rule.rule_key === 'UNUSUAL_LOCATION' && isCrossBorder) {
      ruleScoreAccum += rule.weight_score;
      triggeredRules.push({
        ruleKey: rule.rule_key,
        ruleName: rule.rule_name,
        weight: rule.weight_score,
        detail: `Origin ${input.locationCity}, ${input.locationCountry} differs from home ${input.customer.home_country}`,
      });
    } else if (rule.rule_key === 'UNRECOGNIZED_DEVICE' && isNewDevice) {
      ruleScoreAccum += rule.weight_score;
      triggeredRules.push({
        ruleKey: rule.rule_key,
        ruleName: rule.rule_name,
        weight: rule.weight_score,
        detail: `Device ${input.deviceId} is not registered in customer trusted device list`,
      });
    } else if (rule.rule_key === 'HISTORICAL_DEVIATION' && amountRatio >= rule.threshold_value) {
      ruleScoreAccum += rule.weight_score;
      triggeredRules.push({
        ruleKey: rule.rule_key,
        ruleName: rule.rule_name,
        weight: rule.weight_score,
        detail: `${amountRatio.toFixed(1)}x customer average spend ($${avgTx.toFixed(0)})`,
      });
    }
  }

  const ruleScore = Math.min(100, ruleScoreAccum);

  const txDate = input.timestampIso ? new Date(input.timestampIso) : new Date();
  const hour = txDate.getUTCHours();
  const offHourScore = hour >= 1 && hour <= 5 ? 0.82 : hour >= 22 || hour <= 6 ? 0.45 : 0.15;

  const chLower = input.merchantOrChannel.toLowerCase();
  const channelRiskScore = chLower.includes('swift') || chLower.includes('crypto') || chLower.includes('wire')
    ? 0.72
    : input.txType === 'TRANSFER'
      ? 0.42
      : 0.18;

  const featureVec: TransactionFeatureVector = {
    amountRatioLog: Math.log1p(amountRatio),
    velocity10m: velocityCount,
    geoMismatch: isCrossBorder ? 1 : isDifferentCity ? 0.4 : 0,
    newDeviceFlag: isNewDevice ? 1 : 0,
    offHourScore,
    channelRiskScore,
  };

  const mlProbability = isolationForestModel.predict(featureVec);
  const mlScore = mlProbability * 100;

  // Deposits carry slightly lower fraud severity unless extremely anomalous
  const typeDampener = input.txType === 'DEPOSIT' ? 0.78 : 1.0;
  const rawCombined = (ruleScore * ruleWeightRatio + mlScore * mlWeightRatio) * typeDampener;
  const combinedRiskScore = Math.max(1, Math.min(100, Math.round(rawCombined)));

  let riskLevel: 'LOW' | 'MEDIUM' | 'HIGH' = 'LOW';
  if (combinedRiskScore > mediumMax) riskLevel = 'HIGH';
  else if (combinedRiskScore > lowMax) riskLevel = 'MEDIUM';

  let recommendedStatus: 'APPROVED' | 'FLAGGED' | 'BLOCKED' = 'APPROVED';
  if (combinedRiskScore >= autoBlockThreshold) recommendedStatus = 'BLOCKED';
  else if (combinedRiskScore > lowMax) recommendedStatus = 'FLAGGED';

  const featureContributions: FeatureContribution[] = [
    {
      feature: 'Amount Ratio vs Historical Avg',
      value: `${amountRatio.toFixed(2)}x ($${input.amount.toLocaleString()} vs $${avgTx.toFixed(0)})`,
      contribution: Number(Math.min(0.42, featureVec.amountRatioLog * 0.16).toFixed(2)),
    },
    {
      feature: 'Cross-Border Geo Distance',
      value: `${input.locationCity}, ${input.locationCountry} (Home: ${input.customer.home_country})`,
      contribution: Number((featureVec.geoMismatch * 0.32).toFixed(2)),
    },
    {
      feature: 'Device Fingerprint Novelty',
      value: isNewDevice ? `Untrusted (${input.deviceId})` : `Trusted (${input.deviceId})`,
      contribution: isNewDevice ? 0.28 : 0.02,
    },
    {
      feature: '10-Min Transaction Velocity',
      value: `${velocityCount} tx in trailing 10m`,
      contribution: Number(Math.min(0.3, Math.max(0, velocityCount - 1) * 0.09).toFixed(2)),
    },
    {
      feature: 'Channel & Temporal Profile',
      value: `${input.merchantOrChannel} (${String(hour).padStart(2, '0')}:00 UTC)`,
      contribution: Number(((offHourScore * 0.12) + (channelRiskScore * 0.14)).toFixed(2)),
    },
  ];

  return {
    ruleScore,
    mlProbability,
    combinedRiskScore,
    riskLevel,
    recommendedStatus,
    triggeredRules,
    featureContributions,
    modelVersion: isolationForestModel.modelVersion,
    disclaimerNote:
      'Automated risk score combines configurable demo rules and synthetic Isolation Forest probability. Predictions require analyst investigation before confirming actual fraud.',
  };
}
