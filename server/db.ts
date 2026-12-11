import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';

export interface UserRow {
  id: number;
  email: string;
  password_hash: string;
  full_name: string;
  role: 'ADMIN' | 'CUSTOMER';
  customer_id: number | null;
  created_at: string;
  last_login_at: string | null;
}

export interface CustomerRow {
  id: number;
  user_id: number | null;
  full_name: string;
  email: string;
  phone: string;
  home_city: string;
  home_country: string;
  kyc_status: 'VERIFIED' | 'PENDING' | 'RESTRICTED';
  risk_tier: 'LOW' | 'MEDIUM' | 'HIGH';
  trusted_devices: string;
  avg_tx_amount: number;
  created_at: string;
}

export interface BankAccountRow {
  id: number;
  customer_id: number;
  account_number: string;
  account_type: 'CHECKING' | 'SAVINGS' | 'CORPORATE';
  currency: string;
  balance: number;
  status: 'ACTIVE' | 'FROZEN' | 'CLOSED';
  created_at: string;
}

export interface FraudRuleRow {
  id: number;
  rule_key: string;
  rule_name: string;
  description: string;
  threshold_value: number;
  weight_score: number;
  enabled: number;
  updated_at: string;
}

const dataDir = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const dbPath = path.join(dataDir, 'bank_fraud_detection.db');
export const db = new Database(dbPath);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

export function initializeDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      full_name TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('ADMIN', 'CUSTOMER')),
      customer_id INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      last_login_at TEXT
    );

    CREATE TABLE IF NOT EXISTS customers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      phone TEXT NOT NULL,
      home_city TEXT NOT NULL,
      home_country TEXT NOT NULL,
      kyc_status TEXT NOT NULL DEFAULT 'VERIFIED' CHECK(kyc_status IN ('VERIFIED', 'PENDING', 'RESTRICTED')),
      risk_tier TEXT NOT NULL DEFAULT 'LOW' CHECK(risk_tier IN ('LOW', 'MEDIUM', 'HIGH')),
      trusted_devices TEXT NOT NULL DEFAULT '[]',
      avg_tx_amount REAL NOT NULL DEFAULT 320.0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS bank_accounts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_id INTEGER NOT NULL,
      account_number TEXT NOT NULL UNIQUE,
      account_type TEXT NOT NULL CHECK(account_type IN ('CHECKING', 'SAVINGS', 'CORPORATE')),
      currency TEXT NOT NULL DEFAULT 'USD',
      balance REAL NOT NULL DEFAULT 0.0,
      status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(status IN ('ACTIVE', 'FROZEN', 'CLOSED')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      reference_code TEXT NOT NULL UNIQUE,
      account_id INTEGER NOT NULL,
      target_account_id INTEGER,
      customer_id INTEGER NOT NULL,
      tx_type TEXT NOT NULL CHECK(tx_type IN ('DEPOSIT', 'WITHDRAWAL', 'TRANSFER')),
      amount REAL NOT NULL,
      currency TEXT NOT NULL DEFAULT 'USD',
      location_city TEXT NOT NULL,
      location_country TEXT NOT NULL,
      device_id TEXT NOT NULL,
      ip_address TEXT NOT NULL,
      merchant_or_channel TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('APPROVED', 'FLAGGED', 'BLOCKED', 'UNDER_REVIEW')),
      risk_score INTEGER NOT NULL DEFAULT 0,
      risk_level TEXT NOT NULL CHECK(risk_level IN ('LOW', 'MEDIUM', 'HIGH')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (account_id) REFERENCES bank_accounts(id),
      FOREIGN KEY (customer_id) REFERENCES customers(id)
    );

    CREATE TABLE IF NOT EXISTS fraud_rules (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      rule_key TEXT NOT NULL UNIQUE,
      rule_name TEXT NOT NULL,
      description TEXT NOT NULL,
      threshold_value REAL NOT NULL,
      weight_score INTEGER NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS fraud_predictions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      transaction_id INTEGER NOT NULL UNIQUE,
      rule_score REAL NOT NULL,
      ml_probability REAL NOT NULL,
      combined_risk_score INTEGER NOT NULL,
      risk_level TEXT NOT NULL CHECK(risk_level IN ('LOW', 'MEDIUM', 'HIGH')),
      triggered_rules_json TEXT NOT NULL,
      feature_contributions_json TEXT NOT NULL,
      model_version TEXT NOT NULL,
      disclaimer_note TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (transaction_id) REFERENCES transactions(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS fraud_alerts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      transaction_id INTEGER NOT NULL,
      customer_id INTEGER NOT NULL,
      severity TEXT NOT NULL CHECK(severity IN ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL')),
      title TEXT NOT NULL,
      summary TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'UNREAD' CHECK(status IN ('UNREAD', 'REVIEWED', 'RESOLVED')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (transaction_id) REFERENCES transactions(id) ON DELETE CASCADE,
      FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS investigation_cases (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      case_number TEXT NOT NULL UNIQUE,
      transaction_id INTEGER NOT NULL,
      alert_id INTEGER,
      customer_id INTEGER NOT NULL,
      assigned_to TEXT NOT NULL DEFAULT 'Fraud Operations Desk',
      status TEXT NOT NULL DEFAULT 'OPEN' CHECK(status IN ('OPEN', 'INVESTIGATING', 'CONFIRMED_FRAUD', 'FALSE_POSITIVE')),
      priority TEXT NOT NULL DEFAULT 'MEDIUM' CHECK(priority IN ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL')),
      resolution_summary TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (transaction_id) REFERENCES transactions(id) ON DELETE CASCADE,
      FOREIGN KEY (alert_id) REFERENCES fraud_alerts(id) ON DELETE SET NULL,
      FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS investigation_notes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      case_id INTEGER NOT NULL,
      author_user_id INTEGER,
      author_name TEXT NOT NULL,
      note_text TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (case_id) REFERENCES investigation_cases(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      actor_user_id INTEGER,
      actor_email TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT,
      details_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS system_settings (
      setting_key TEXT PRIMARY KEY,
      setting_value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_tx_customer_created ON transactions(customer_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_tx_status ON transactions(status);
    CREATE INDEX IF NOT EXISTS idx_tx_risk_level ON transactions(risk_level);
    CREATE INDEX IF NOT EXISTS idx_alerts_status ON fraud_alerts(status, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_cases_status ON investigation_cases(status, updated_at DESC);
    CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at DESC);
  `);

  seedDefaultsAndSimulatedData();
}

function seedDefaultsAndSimulatedData(): void {
  const existingRules = db.prepare('SELECT COUNT(*) AS cnt FROM fraud_rules').get() as { cnt: number };
  if (existingRules.cnt === 0) {
    const insertRule = db.prepare(`
      INSERT INTO fraud_rules (rule_key, rule_name, description, threshold_value, weight_score, enabled)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    insertRule.run(
      'MAX_SINGLE_AMOUNT',
      'High-Value Transaction Threshold',
      'Flags single transactions exceeding the configured USD threshold.',
      5000,
      30,
      1
    );
    insertRule.run(
      'HIGH_VELOCITY_WINDOW',
      'Rapid Velocity Burst (10 min)',
      'Detects repeated transactions from the same customer within a 10-minute window.',
      3,
      25,
      1
    );
    insertRule.run(
      'UNUSUAL_LOCATION',
      'Cross-Border / Unusual Location',
      'Flags transactions originating outside the customer home country.',
      1,
      22,
      1
    );
    insertRule.run(
      'UNRECOGNIZED_DEVICE',
      'New or Untrusted Device',
      'Detects transactions initiated from a device fingerprint not in trusted devices.',
      1,
      20,
      1
    );
    insertRule.run(
      'HISTORICAL_DEVIATION',
      'Historical Spend Deviation Multiplier',
      'Triggers when transaction amount exceeds N times the customer historical average.',
      4,
      18,
      1
    );
  }

  const existingSettings = db.prepare('SELECT COUNT(*) AS cnt FROM system_settings').get() as { cnt: number };
  if (existingSettings.cnt === 0) {
    const insertSetting = db.prepare('INSERT INTO system_settings (setting_key, setting_value) VALUES (?, ?)');
    insertSetting.run('low_risk_max', '39');
    insertSetting.run('medium_risk_max', '69');
    insertSetting.run('auto_block_threshold', '88');
    insertSetting.run('rule_weight_ratio', '0.45');
    insertSetting.run('ml_weight_ratio', '0.55');
    insertSetting.run('live_stream_enabled', 'true');
    insertSetting.run('live_stream_interval_ms', '6500');
  }

  const existingCustomers = db.prepare('SELECT COUNT(*) AS cnt FROM customers').get() as { cnt: number };
  if (existingCustomers.cnt > 0) {
    return;
  }

  // Seed simulated banking customers (no real user data)
  const insertCustomer = db.prepare(`
    INSERT INTO customers (full_name, email, phone, home_city, home_country, kyc_status, risk_tier, trusted_devices, avg_tx_amount)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertAccount = db.prepare(`
    INSERT INTO bank_accounts (customer_id, account_number, account_type, currency, balance, status)
    VALUES (?, ?, ?, 'USD', ?, ?)
  `);

  const seedCustomers = [
    {
      name: 'Arjun Subramanian',
      email: 'arjun.s@demo-bank.local',
      phone: '+1-415-555-0142',
      city: 'San Francisco',
      country: 'US',
      kyc: 'VERIFIED',
      tier: 'LOW',
      devices: JSON.stringify(['DEV-IOS-991A', 'DEV-MAC-402B']),
      avg: 420,
      accounts: [
        { num: '4829-1004-8821', type: 'CHECKING', bal: 28450.5, status: 'ACTIVE' },
        { num: '4829-2009-3310', type: 'SAVINGS', bal: 84200.0, status: 'ACTIVE' },
      ],
    },
    {
      name: 'Priya Narayanan',
      email: 'priya.n@demo-bank.local',
      phone: '+1-212-555-0188',
      city: 'New York',
      country: 'US',
      kyc: 'VERIFIED',
      tier: 'MEDIUM',
      devices: JSON.stringify(['DEV-AND-774C', 'DEV-WIN-118D']),
      avg: 680,
      accounts: [
        { num: '4829-3011-7742', type: 'CHECKING', bal: 41200.0, status: 'ACTIVE' },
        { num: '4829-9045-1209', type: 'CORPORATE', bal: 152800.75, status: 'ACTIVE' },
      ],
    },
    {
      name: 'Marcus Vance',
      email: 'marcus.v@demo-bank.local',
      phone: '+44-20-7946-0921',
      city: 'London',
      country: 'UK',
      kyc: 'VERIFIED',
      tier: 'LOW',
      devices: JSON.stringify(['DEV-IOS-319E']),
      avg: 310,
      accounts: [{ num: '4829-4410-5503', type: 'CHECKING', bal: 19340.25, status: 'ACTIVE' }],
    },
    {
      name: 'Elena Rostova',
      email: 'elena.r@demo-bank.local',
      phone: '+49-30-5550-8211',
      city: 'Berlin',
      country: 'DE',
      kyc: 'VERIFIED',
      tier: 'HIGH',
      devices: JSON.stringify(['DEV-LIN-552F', 'DEV-AND-808G']),
      avg: 520,
      accounts: [{ num: '4829-6120-9044', type: 'CHECKING', bal: 63910.0, status: 'ACTIVE' }],
    },
    {
      name: 'Karthik Rajan',
      email: 'karthik.r@demo-bank.local',
      phone: '+65-6555-0194',
      city: 'Singapore',
      country: 'SG',
      kyc: 'VERIFIED',
      tier: 'LOW',
      devices: JSON.stringify(['DEV-IOS-640H', 'DEV-MAC-712J']),
      avg: 890,
      accounts: [
        { num: '4829-7731-2105', type: 'CORPORATE', bal: 215400.0, status: 'ACTIVE' },
        { num: '4829-7731-8890', type: 'SAVINGS', bal: 95000.0, status: 'ACTIVE' },
      ],
    },
    {
      name: 'Sofia Mendoza',
      email: 'sofia.m@demo-bank.local',
      phone: '+1-305-555-0163',
      city: 'Miami',
      country: 'US',
      kyc: 'PENDING',
      tier: 'MEDIUM',
      devices: JSON.stringify(['DEV-AND-209K']),
      avg: 245,
      accounts: [{ num: '4829-8802-4419', type: 'CHECKING', bal: 12780.4, status: 'ACTIVE' }],
    },
  ];

  const accountIds: { customerId: number; accountId: number; city: string; country: string; device: string }[] = [];

  for (const c of seedCustomers) {
    const res = insertCustomer.run(c.name, c.email, c.phone, c.city, c.country, c.kyc, c.tier, c.devices, c.avg);
    const customerId = Number(res.lastInsertRowid);
    const firstDev = (JSON.parse(c.devices) as string[])[0];
    for (const acc of c.accounts) {
      const accRes = insertAccount.run(customerId, acc.num, acc.type, acc.bal, acc.status);
      accountIds.push({
        customerId,
        accountId: Number(accRes.lastInsertRowid),
        city: c.city,
        country: c.country,
        device: firstDev,
      });
    }
  }

  // Seed historical simulated transactions spanning the past 14 days
  const insertTx = db.prepare(`
    INSERT INTO transactions (
      reference_code, account_id, target_account_id, customer_id, tx_type, amount,
      location_city, location_country, device_id, ip_address, merchant_or_channel,
      status, risk_score, risk_level, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertPred = db.prepare(`
    INSERT INTO fraud_predictions (
      transaction_id, rule_score, ml_probability, combined_risk_score, risk_level,
      triggered_rules_json, feature_contributions_json, model_version, disclaimer_note, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertAlert = db.prepare(`
    INSERT INTO fraud_alerts (transaction_id, customer_id, severity, title, summary, status, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertCase = db.prepare(`
    INSERT INTO investigation_cases (case_number, transaction_id, alert_id, customer_id, assigned_to, status, priority, resolution_summary, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertNote = db.prepare(`
    INSERT INTO investigation_notes (case_id, author_user_id, author_name, note_text, created_at)
    VALUES (?, NULL, ?, ?, ?)
  `);

  const now = Date.now();
  const sampleChannels = [
    'ACH Wire Transfer',
    'Merchant POS Terminal',
    'ATM Cash Withdrawal',
    'Online Payroll Deposit',
    'Mobile Banking App',
    'International SWIFT Gateway',
    'E-Commerce Checkout',
  ];

  const historicalSpecs = [
    { idx: 0, daysAgo: 13, type: 'DEPOSIT', amt: 3200, city: 'San Francisco', country: 'US', newDev: false, score: 8, level: 'LOW', status: 'APPROVED', ch: 'Online Payroll Deposit' },
    { idx: 1, daysAgo: 12, type: 'WITHDRAWAL', amt: 240, city: 'San Francisco', country: 'US', newDev: false, score: 11, level: 'LOW', status: 'APPROVED', ch: 'ATM Cash Withdrawal' },
    { idx: 2, daysAgo: 11, type: 'TRANSFER', amt: 1450, city: 'New York', country: 'US', newDev: false, score: 19, level: 'LOW', status: 'APPROVED', ch: 'Mobile Banking App' },
    { idx: 3, daysAgo: 10, type: 'TRANSFER', amt: 6850, city: 'Lagos', country: 'NG', newDev: true, score: 86, level: 'HIGH', status: 'BLOCKED', ch: 'International SWIFT Gateway' },
    { idx: 4, daysAgo: 9, type: 'WITHDRAWAL', amt: 310, city: 'London', country: 'UK', newDev: false, score: 14, level: 'LOW', status: 'APPROVED', ch: 'Merchant POS Terminal' },
    { idx: 5, daysAgo: 8, type: 'TRANSFER', amt: 4800, city: 'Berlin', country: 'DE', newDev: true, score: 54, level: 'MEDIUM', status: 'FLAGGED', ch: 'ACH Wire Transfer' },
    { idx: 6, daysAgo: 7, type: 'DEPOSIT', amt: 12500, city: 'Singapore', country: 'SG', newDev: false, score: 29, level: 'LOW', status: 'APPROVED', ch: 'ACH Wire Transfer' },
    { idx: 7, daysAgo: 6, type: 'TRANSFER', amt: 9400, city: 'Bucharest', country: 'RO', newDev: true, score: 91, level: 'HIGH', status: 'FLAGGED', ch: 'International SWIFT Gateway' },
    { idx: 8, daysAgo: 5, type: 'WITHDRAWAL', amt: 185, city: 'Miami', country: 'US', newDev: false, score: 12, level: 'LOW', status: 'APPROVED', ch: 'E-Commerce Checkout' },
    { idx: 9, daysAgo: 4, type: 'TRANSFER', amt: 3900, city: 'New York', country: 'US', newDev: true, score: 48, level: 'MEDIUM', status: 'UNDER_REVIEW', ch: 'Mobile Banking App' },
    { idx: 10, daysAgo: 3, type: 'DEPOSIT', amt: 2150, city: 'San Francisco', country: 'US', newDev: false, score: 9, level: 'LOW', status: 'APPROVED', ch: 'Online Payroll Deposit' },
    { idx: 11, daysAgo: 2, type: 'TRANSFER', amt: 11200, city: 'Moscow', country: 'RU', newDev: true, score: 94, level: 'HIGH', status: 'BLOCKED', ch: 'International SWIFT Gateway' },
    { idx: 12, daysAgo: 1, type: 'WITHDRAWAL', amt: 420, city: 'London', country: 'UK', newDev: false, score: 15, level: 'LOW', status: 'APPROVED', ch: 'ATM Cash Withdrawal' },
    { idx: 13, daysAgo: 1, type: 'TRANSFER', amt: 5450, city: 'Toronto', country: 'CA', newDev: false, score: 62, level: 'MEDIUM', status: 'FLAGGED', ch: 'ACH Wire Transfer' },
    { idx: 14, daysAgo: 0, type: 'WITHDRAWAL', amt: 160, city: 'Singapore', country: 'SG', newDev: false, score: 7, level: 'LOW', status: 'APPROVED', ch: 'Merchant POS Terminal' },
    { idx: 15, daysAgo: 0, type: 'TRANSFER', amt: 7850, city: 'Jakarta', country: 'ID', newDev: true, score: 83, level: 'HIGH', status: 'FLAGGED', ch: 'Mobile Banking App' },
  ];

  let caseSeq = 1001;
  historicalSpecs.forEach((spec, idx) => {
    const accInfo = accountIds[spec.idx % accountIds.length];
    const ts = new Date(now - spec.daysAgo * 86400000 - (idx * 1800000)).toISOString().replace('T', ' ').slice(0, 19);
    const refCode = `TXN-${20260000 + idx + 1}`;
    const devId = spec.newDev ? `DEV-UNK-${900 + idx}` : accInfo.device;
    const ip = spec.newDev ? `185.${40 + idx}.${12 + idx}.94` : `172.16.${10 + idx}.24`;

    const txRes = insertTx.run(
      refCode,
      accInfo.accountId,
      null,
      accInfo.customerId,
      spec.type,
      spec.amt,
      spec.city,
      spec.country,
      devId,
      ip,
      spec.ch || sampleChannels[idx % sampleChannels.length],
      spec.status,
      spec.score,
      spec.level,
      ts
    );
    const txId = Number(txRes.lastInsertRowid);

    const triggeredRules: string[] = [];
    if (spec.amt > 5000) triggeredRules.push('MAX_SINGLE_AMOUNT');
    if (spec.country !== accInfo.country) triggeredRules.push('UNUSUAL_LOCATION');
    if (spec.newDev) triggeredRules.push('UNRECOGNIZED_DEVICE');
    if (spec.amt > 2200) triggeredRules.push('HISTORICAL_DEVIATION');

    const mlProb = Math.min(0.98, Math.max(0.04, spec.score / 100));
    const features = [
      { feature: 'Amount Ratio vs Historical Avg', contribution: spec.amt > 3000 ? 0.36 : 0.07 },
      { feature: 'Cross-Border Geo Distance', contribution: spec.country !== accInfo.country ? 0.32 : 0.02 },
      { feature: 'Device Fingerprint Novelty', contribution: spec.newDev ? 0.28 : 0.01 },
      { feature: '10-Min Transaction Velocity', contribution: spec.score > 70 ? 0.14 : 0.04 },
      { feature: 'Off-Hour Temporal Deviation', contribution: spec.score > 50 ? 0.11 : 0.03 },
    ];

    insertPred.run(
      txId,
      Math.max(0, spec.score - 6),
      Number(mlProb.toFixed(4)),
      spec.score,
      spec.level,
      JSON.stringify(triggeredRules),
      JSON.stringify(features),
      'IsolationForest-TS-v1.2',
      'Model risk score indicates statistical anomaly probability; human review is required to confirm actual fraud.',
      ts
    );

    if (spec.score >= 40) {
      const severity = spec.score >= 85 ? 'CRITICAL' : spec.score >= 70 ? 'HIGH' : 'MEDIUM';
      const alertStatus = spec.daysAgo > 5 ? 'RESOLVED' : spec.daysAgo > 2 ? 'REVIEWED' : 'UNREAD';
      const alertRes = insertAlert.run(
        txId,
        accInfo.customerId,
        severity,
        `${severity} Risk ${spec.type} ($${spec.amt.toLocaleString()})`,
        `Score ${spec.score}/100 · ${spec.city}, ${spec.country} · ${triggeredRules.length} rules triggered`,
        alertStatus,
        ts,
        ts
      );
      const alertId = Number(alertRes.lastInsertRowid);

      if (spec.score >= 50) {
        const caseStatus =
          spec.daysAgo >= 9
            ? 'CONFIRMED_FRAUD'
            : spec.daysAgo >= 5
              ? 'FALSE_POSITIVE'
              : spec.daysAgo >= 3
                ? 'INVESTIGATING'
                : 'OPEN';
        const caseRes = insertCase.run(
          `CASE-${caseSeq++}`,
          txId,
          alertId,
          accInfo.customerId,
          'Senior Risk Analyst',
          caseStatus,
          severity,
          caseStatus === 'CONFIRMED_FRAUD'
            ? 'Verified unauthorized foreign credential takeover; account secured.'
            : caseStatus === 'FALSE_POSITIVE'
              ? 'Customer confirmed travel itinerary via out-of-band verification.'
              : null,
          ts,
          ts
        );
        const caseId = Number(caseRes.lastInsertRowid);
        insertNote.run(
          caseId,
          'Automated Triage Engine',
          `Initial anomaly flags recorded: ${triggeredRules.join(', ') || 'ML Outlier'}.`,
          ts
        );
      }
    }
  });

  db.prepare(`
    INSERT INTO audit_logs (actor_email, actor_role, action, entity_type, entity_id, details_json)
    VALUES ('system@sentinelbank.demo', 'SYSTEM', 'DATABASE_INITIALIZED', 'SYSTEM', 'init', ?)
  `).run(JSON.stringify({ message: 'Simulated banking environment initialized with synthetic records.' }));
}
