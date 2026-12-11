import express, { type NextFunction, type Request, type Response } from 'express';
import http from 'node:http';
import crypto from 'node:crypto';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { WebSocketServer, WebSocket } from 'ws';
import { createServer as createViteServer } from 'vite';
import dotenv from 'dotenv';
import { db, initializeDatabase, type BankAccountRow, type CustomerRow, type UserRow } from './server/db.ts';
import { getSettingsMap, isolationForestModel } from './server/fraudEngine.ts';
import { processSimulatedTransaction, writeAuditLog } from './server/txService.ts';

dotenv.config();
initializeDatabase();

const PORT = 3000;
const JWT_SECRET = process.env.JWT_SECRET && process.env.JWT_SECRET.trim().length >= 16
  ? process.env.JWT_SECRET.trim()
  : crypto.randomBytes(32).toString('hex');

interface AuthPayload {
  userId: number;
  email: string;
  fullName: string;
  role: 'ADMIN' | 'CUSTOMER';
  customerId: number | null;
}

interface AuthedRequest extends Request {
  user?: AuthPayload;
}

function sanitizeUser(user: UserRow) {
  return {
    id: user.id,
    email: user.email,
    fullName: user.full_name,
    role: user.role,
    customerId: user.customer_id,
    createdAt: user.created_at,
    lastLoginAt: user.last_login_at,
  };
}

function signToken(payload: AuthPayload): string {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: '12h' });
}

function verifyToken(token: string): AuthPayload | null {
  try {
    return jwt.verify(token, JWT_SECRET) as AuthPayload;
  } catch {
    return null;
  }
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const token = authHeader.slice(7).trim();
  const decoded = verifyToken(token);
  if (!decoded) {
    res.status(401).json({ error: 'Invalid or expired session token.' });
    return;
  }
  req.user = decoded;
  next();
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (!req.user || req.user.role !== 'ADMIN') {
    res.status(403).json({ error: 'Administrator privileges required.' });
    return;
  }
  next();
}

function csvSafeCell(value: unknown): string {
  const str = value === null || value === undefined ? '' : String(value);
  const formulaSafe = /^[=+\-@]/.test(str) ? `'${str}` : str;
  return `"${formulaSafe.replace(/"/g, '""')}"`;
}

function generateDemoAccountNumber(): string {
  const p1 = Math.floor(1000 + Math.random() * 8999);
  const p2 = Math.floor(1000 + Math.random() * 8999);
  return `4829-${p1}-${p2}`;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });
  const wsClients = new Set<{ ws: WebSocket; user: AuthPayload }>();

  function broadcastEvent(event: string, payload: unknown, targetCustomerId?: number | null): void {
    const msg = JSON.stringify({ event, payload, timestamp: new Date().toISOString() });
    for (const client of wsClients) {
      if (client.ws.readyState !== WebSocket.OPEN) continue;
      if (client.user.role === 'ADMIN' || (targetCustomerId && client.user.customerId === targetCustomerId)) {
        client.ws.send(msg);
      }
    }
  }

  wss.on('connection', (ws, req) => {
    const url = new URL(req.url ?? '/ws', `http://${req.headers.host ?? 'localhost'}`);
    const token = url.searchParams.get('token') ?? '';
    const user = verifyToken(token);
    if (!user) {
      ws.close(4001, 'Unauthorized');
      return;
    }

    const clientRecord = { ws, user };
    wsClients.add(clientRecord);

    const settings = getSettingsMap();
    ws.send(
      JSON.stringify({
        event: 'stream:status',
        payload: {
          connected: true,
          liveStreamEnabled: settings.live_stream_enabled === 'true',
          intervalMs: Number(settings.live_stream_interval_ms ?? 6500),
        },
      })
    );

    ws.on('close', () => {
      wsClients.delete(clientRecord);
    });
  });

  // Live Simulated Banking Traffic Engine (runs only when stream enabled & authenticated clients connected)
  let streamTimer: NodeJS.Timeout | null = null;
  function scheduleLiveTraffic() {
    if (streamTimer) clearTimeout(streamTimer);
    const settings = getSettingsMap();
    const intervalMs = Math.max(3000, Math.min(30000, Number(settings.live_stream_interval_ms ?? 6500)));

    streamTimer = setInterval(() => {
      try {
        const currentSettings = getSettingsMap();
        if (currentSettings.live_stream_enabled !== 'true') return;
        if (wsClients.size === 0) return;

        const accounts = db
          .prepare(
            `SELECT ba.*, c.home_city, c.home_country, c.trusted_devices, c.avg_tx_amount
             FROM bank_accounts ba
             JOIN customers c ON c.id = ba.customer_id
             WHERE ba.status = 'ACTIVE' AND ba.balance > 2500`
          )
          .all() as (BankAccountRow & {
            home_city: string;
            home_country: string;
            trusted_devices: string;
            avg_tx_amount: number;
          })[];

        if (accounts.length === 0) return;
        const acc = accounts[Math.floor(Math.random() * accounts.length)];
        let devices: string[] = [];
        try {
          devices = JSON.parse(acc.trusted_devices) as string[];
        } catch {
          devices = ['DEV-WEB-001'];
        }

        const isSuspiciousRoll = Math.random() < 0.24;
        const foreignCities = [
          { city: 'Lagos', country: 'NG' },
          { city: 'Bucharest', country: 'RO' },
          { city: 'Jakarta', country: 'ID' },
          { city: 'Zurich', country: 'CH' },
          { city: 'Sao Paulo', country: 'BR' },
        ];
        const normalChannels = ['Merchant POS Terminal', 'Mobile Banking App', 'ATM Cash Withdrawal', 'E-Commerce Checkout'];
        const riskyChannels = ['International SWIFT Gateway', 'ACH Wire Transfer', 'External Crypto Rail'];

        const txType: 'DEPOSIT' | 'WITHDRAWAL' | 'TRANSFER' = isSuspiciousRoll
          ? 'TRANSFER'
          : Math.random() < 0.25
            ? 'DEPOSIT'
            : Math.random() < 0.6
              ? 'WITHDRAWAL'
              : 'TRANSFER';

        const amount = isSuspiciousRoll
          ? Number((3800 + Math.random() * 6800).toFixed(2))
          : Number((65 + Math.random() * Math.min(1100, acc.avg_tx_amount * 1.4)).toFixed(2));

        const loc = isSuspiciousRoll
          ? foreignCities[Math.floor(Math.random() * foreignCities.length)]
          : { city: acc.home_city, country: acc.home_country };

        const deviceId = isSuspiciousRoll
          ? `DEV-UNK-${Math.floor(100 + Math.random() * 899)}`
          : devices[0] ?? 'DEV-WEB-001';

        const bundle = processSimulatedTransaction({
          accountId: acc.id,
          txType,
          amount: Math.min(amount, Math.max(50, acc.balance * 0.6)),
          locationCity: loc.city,
          locationCountry: loc.country,
          deviceId,
          ipAddress: isSuspiciousRoll ? `185.${Math.floor(20 + Math.random() * 190)}.44.19` : '172.16.10.42',
          merchantOrChannel: isSuspiciousRoll
            ? riskyChannels[Math.floor(Math.random() * riskyChannels.length)]
            : normalChannels[Math.floor(Math.random() * normalChannels.length)],
          actorEmail: 'stream-engine@sentinelbank.demo',
          actorRole: 'SYSTEM',
        });

        broadcastEvent('transaction:new', bundle.transaction, acc.customer_id);
        if (bundle.alertCreated) {
          broadcastEvent('alert:new', bundle.alertCreated, acc.customer_id);
        }
        if (bundle.caseCreated) {
          broadcastEvent('case:new', bundle.caseCreated, null);
        }
      } catch (err) {
        console.error('Live traffic tick error:', err);
      }
    }, intervalMs);
  }
  scheduleLiveTraffic();

  // ==================== AUTH ROUTES ====================
  app.get('/api/auth/bootstrap-status', (_req, res) => {
    const adminRow = db.prepare(`SELECT id, email FROM users WHERE role = 'ADMIN' LIMIT 1`).get() as
      | { id: number; email: string }
      | undefined;
    const hasEnvPasscode = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0);
    res.json({
      adminClaimed: Boolean(adminRow),
      hasEnvPasscode,
      adminEmailHint: adminRow ? adminRow.email : hasEnvPasscode ? 'admin@sentinelbank.demo' : null,
    });
  });

  app.post('/api/auth/setup-admin', async (req, res) => {
    try {
      const existingAdmin = db.prepare(`SELECT id FROM users WHERE role = 'ADMIN' LIMIT 1`).get();
      const hasEnvPasscode = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0);
      if (existingAdmin || hasEnvPasscode) {
        res.status(403).json({ error: 'Administrator account is already initialized.' });
        return;
      }

      const email = String(req.body.email ?? '').trim().toLowerCase();
      const fullName = String(req.body.fullName ?? '').trim();
      const password = String(req.body.password ?? '');

      if (!email || !email.includes('@') || fullName.length < 2 || password.length < 6) {
        res.status(400).json({ error: 'Provide a valid email, full name, and password (min 6 chars).' });
        return;
      }

      const hash = await bcrypt.hash(password, 10);
      const insertRes = db
        .prepare(
          `INSERT INTO users (email, password_hash, full_name, role, customer_id, last_login_at)
           VALUES (?, ?, ?, 'ADMIN', NULL, datetime('now'))`
        )
        .run(email, hash, fullName);

      const user = db.prepare('SELECT * FROM users WHERE id = ?').get(insertRes.lastInsertRowid) as UserRow;
      writeAuditLog({
        actorUserId: user.id,
        actorEmail: user.email,
        actorRole: user.role,
        action: 'ADMIN_ACCOUNT_INITIALIZED',
        entityType: 'USER',
        entityId: user.id,
      });

      const token = signToken({
        userId: user.id,
        email: user.email,
        fullName: user.full_name,
        role: user.role,
        customerId: null,
      });

      res.status(201).json({ token, user: sanitizeUser(user) });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to initialize admin account.' });
    }
  });

  app.post('/api/auth/login', async (req, res) => {
    try {
      const email = String(req.body.email ?? '').trim().toLowerCase();
      const password = String(req.body.password ?? '');

      if (!email || !password) {
        res.status(400).json({ error: 'Email and password are required.' });
        return;
      }

      const envPasscode = process.env.ADMIN_PASSCODE?.trim();
      let user = db.prepare('SELECT * FROM users WHERE email = ?').get(email) as UserRow | undefined;

      // Support ADMIN_PASSCODE override if configured in environment secrets
      if (envPasscode && password === envPasscode && (email === 'admin@sentinelbank.demo' || user?.role === 'ADMIN')) {
        if (!user) {
          const hash = await bcrypt.hash(envPasscode, 10);
          const created = db
            .prepare(
              `INSERT INTO users (email, password_hash, full_name, role, customer_id, last_login_at)
               VALUES (?, ?, 'Security Administrator', 'ADMIN', NULL, datetime('now'))`
            )
            .run(email, hash);
          user = db.prepare('SELECT * FROM users WHERE id = ?').get(created.lastInsertRowid) as UserRow;
        } else {
          db.prepare(`UPDATE users SET last_login_at = datetime('now') WHERE id = ?`).run(user.id);
        }
      } else {
        if (!user) {
          res.status(401).json({ error: 'Invalid email or password.' });
          return;
        }
        const valid = await bcrypt.compare(password, user.password_hash);
        if (!valid) {
          res.status(401).json({ error: 'Invalid email or password.' });
          return;
        }
        db.prepare(`UPDATE users SET last_login_at = datetime('now') WHERE id = ?`).run(user.id);
      }

      writeAuditLog({
        actorUserId: user.id,
        actorEmail: user.email,
        actorRole: user.role,
        action: 'USER_LOGIN',
        entityType: 'USER',
        entityId: user.id,
      });

      const token = signToken({
        userId: user.id,
        email: user.email,
        fullName: user.full_name,
        role: user.role,
        customerId: user.customer_id,
      });

      res.json({ token, user: sanitizeUser(user) });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Login failed.' });
    }
  });

  app.post('/api/auth/register-customer', async (req, res) => {
    try {
      const email = String(req.body.email ?? '').trim().toLowerCase();
      const fullName = String(req.body.fullName ?? '').trim();
      const password = String(req.body.password ?? '');
      const phone = String(req.body.phone ?? '+1-555-0100').trim();
      const homeCity = String(req.body.homeCity ?? 'Chicago').trim();
      const homeCountry = String(req.body.homeCountry ?? 'US').trim().toUpperCase().slice(0, 2);

      if (!email || !email.includes('@') || fullName.length < 2 || password.length < 6) {
        res.status(400).json({ error: 'Provide a valid email, full name, and password (min 6 chars).' });
        return;
      }

      const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
      if (existing) {
        res.status(409).json({ error: 'An account with this email already exists.' });
        return;
      }

      const hash = await bcrypt.hash(password, 10);

      const created = db.transaction(() => {
        const custRes = db
          .prepare(
            `INSERT INTO customers (full_name, email, phone, home_city, home_country, kyc_status, risk_tier, trusted_devices, avg_tx_amount)
             VALUES (?, ?, ?, ?, ?, 'VERIFIED', 'LOW', ?, 350.0)`
          )
          .run(fullName, email, phone, homeCity, homeCountry || 'US', JSON.stringify(['DEV-WEB-PORTAL']));
        const customerId = Number(custRes.lastInsertRowid);

        const userRes = db
          .prepare(
            `INSERT INTO users (email, password_hash, full_name, role, customer_id, last_login_at)
             VALUES (?, ?, ?, 'CUSTOMER', ?, datetime('now'))`
          )
          .run(email, hash, fullName, customerId);
        const userId = Number(userRes.lastInsertRowid);

        db.prepare('UPDATE customers SET user_id = ? WHERE id = ?').run(userId, customerId);

        db.prepare(
          `INSERT INTO bank_accounts (customer_id, account_number, account_type, currency, balance, status)
           VALUES (?, ?, 'CHECKING', 'USD', 10000.00, 'ACTIVE')`
        ).run(customerId, generateDemoAccountNumber());

        const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as UserRow;
        writeAuditLog({
          actorUserId: user.id,
          actorEmail: user.email,
          actorRole: user.role,
          action: 'CUSTOMER_REGISTERED',
          entityType: 'CUSTOMER',
          entityId: customerId,
        });
        return user;
      })();

      const token = signToken({
        userId: created.id,
        email: created.email,
        fullName: created.full_name,
        role: created.role,
        customerId: created.customer_id,
      });

      res.status(201).json({ token, user: sanitizeUser(created) });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Registration failed.' });
    }
  });

  app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user!.userId) as UserRow | undefined;
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    res.json({ user: sanitizeUser(user) });
  });

  // ==================== DASHBOARD & ANALYTICS ====================
  app.get('/api/dashboard/analytics', requireAuth, requireAdmin, (_req, res) => {
    const totals = db
      .prepare(
        `SELECT
          (SELECT COUNT(*) FROM customers) AS totalCustomers,
          (SELECT COUNT(*) FROM bank_accounts) AS totalAccounts,
          (SELECT COALESCE(SUM(balance), 0) FROM bank_accounts) AS totalLiquidity,
          (SELECT COUNT(*) FROM transactions) AS totalTransactions,
          (SELECT COALESCE(SUM(amount), 0) FROM transactions) AS totalVolume,
          (SELECT COUNT(*) FROM transactions WHERE status IN ('FLAGGED', 'BLOCKED', 'UNDER_REVIEW')) AS suspiciousTransactions,
          (SELECT COUNT(*) FROM transactions WHERE risk_level = 'HIGH') AS highRiskTransactions,
          (SELECT COUNT(*) FROM fraud_alerts WHERE status = 'UNREAD') AS unreadAlerts,
          (SELECT COUNT(*) FROM investigation_cases WHERE status IN ('OPEN', 'INVESTIGATING')) AS activeCases`
      )
      .get() as Record<string, number>;

    const riskDistribution = db
      .prepare(`SELECT risk_level AS level, COUNT(*) AS count FROM transactions GROUP BY risk_level`)
      .all() as { level: string; count: number }[];

    const dailySeries = db
      .prepare(
        `SELECT substr(created_at, 1, 10) AS day,
                COUNT(*) AS totalCount,
                SUM(CASE WHEN risk_level IN ('MEDIUM', 'HIGH') THEN 1 ELSE 0 END) AS suspiciousCount,
                ROUND(SUM(amount), 2) AS totalAmount
         FROM transactions
         GROUP BY substr(created_at, 1, 10)
         ORDER BY day ASC
         LIMIT 30`
      )
      .all();

    const predictions = db.prepare('SELECT triggered_rules_json FROM fraud_predictions').all() as {
      triggered_rules_json: string;
    }[];
    const ruleCounts: Record<string, number> = {};
    for (const p of predictions) {
      try {
        const list = JSON.parse(p.triggered_rules_json) as string[];
        for (const key of list) {
          ruleCounts[key] = (ruleCounts[key] ?? 0) + 1;
        }
      } catch {
        // ignore malformed json
      }
    }

    const recentAlerts = db
      .prepare(
        `SELECT a.*, c.full_name AS customer_name, t.reference_code, t.amount, t.risk_score
         FROM fraud_alerts a
         JOIN customers c ON c.id = a.customer_id
         JOIN transactions t ON t.id = a.transaction_id
         ORDER BY a.created_at DESC
         LIMIT 6`
      )
      .all();

    res.json({
      totals,
      riskDistribution,
      dailySeries,
      ruleCounts,
      recentAlerts,
      modelMetrics: isolationForestModel.metrics,
    });
  });

  // ==================== CUSTOMER PORTAL ====================
  app.get('/api/customer/portal', requireAuth, (req: AuthedRequest, res) => {
    const requestedId = req.query.customerId ? Number(req.query.customerId) : null;
    let targetCustomerId = req.user!.customerId;

    if (req.user!.role === 'ADMIN') {
      if (requestedId) {
        targetCustomerId = requestedId;
      } else {
        const firstCustomer = db.prepare('SELECT id FROM customers ORDER BY id ASC LIMIT 1').get() as
          | { id: number }
          | undefined;
        targetCustomerId = firstCustomer?.id ?? null;
      }
    }

    if (!targetCustomerId) {
      res.status(404).json({ error: 'No customer profile associated with this session.' });
      return;
    }

    const customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(targetCustomerId) as CustomerRow | undefined;
    if (!customer) {
      res.status(404).json({ error: 'Customer not found.' });
      return;
    }

    const accounts = db
      .prepare('SELECT * FROM bank_accounts WHERE customer_id = ? ORDER BY id ASC')
      .all(targetCustomerId);

    const transactions = db
      .prepare(
        `SELECT t.*, ba.account_number, fp.rule_score, fp.ml_probability, fp.triggered_rules_json
         FROM transactions t
         JOIN bank_accounts ba ON ba.id = t.account_id
         LEFT JOIN fraud_predictions fp ON fp.transaction_id = t.id
         WHERE t.customer_id = ?
         ORDER BY t.created_at DESC, t.id DESC
         LIMIT 35`
      )
      .all(targetCustomerId);

    const alerts = db
      .prepare(
        `SELECT a.*, t.reference_code, t.amount, t.risk_score
         FROM fraud_alerts a
         JOIN transactions t ON t.id = a.transaction_id
         WHERE a.customer_id = ?
         ORDER BY a.created_at DESC
         LIMIT 15`
      )
      .all(targetCustomerId);

    res.json({ customer, accounts, transactions, alerts });
  });

  // ==================== CUSTOMERS CRUD ====================
  app.get('/api/customers', requireAuth, requireAdmin, (_req, res) => {
    const rows = db
      .prepare(
        `SELECT c.*,
                (SELECT COUNT(*) FROM bank_accounts ba WHERE ba.customer_id = c.id) AS account_count,
                (SELECT COALESCE(SUM(ba.balance), 0) FROM bank_accounts ba WHERE ba.customer_id = c.id) AS total_balance,
                (SELECT COUNT(*) FROM transactions t WHERE t.customer_id = c.id) AS tx_count
         FROM customers c
         ORDER BY c.id DESC`
      )
      .all();
    res.json({ customers: rows });
  });

  app.post('/api/customers', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    try {
      const fullName = String(req.body.fullName ?? '').trim();
      const email = String(req.body.email ?? '').trim().toLowerCase();
      const phone = String(req.body.phone ?? '').trim();
      const homeCity = String(req.body.homeCity ?? '').trim();
      const homeCountry = String(req.body.homeCountry ?? 'US').trim().toUpperCase().slice(0, 2);
      const initialDeposit = Number(req.body.initialDeposit ?? 5000);
      const accountType = ['CHECKING', 'SAVINGS', 'CORPORATE'].includes(String(req.body.accountType))
        ? String(req.body.accountType)
        : 'CHECKING';

      if (fullName.length < 2 || !email.includes('@') || !homeCity || !homeCountry) {
        res.status(400).json({ error: 'Full name, valid email, city, and 2-letter country code are required.' });
        return;
      }

      const result = db.transaction(() => {
        const custRes = db
          .prepare(
            `INSERT INTO customers (full_name, email, phone, home_city, home_country, kyc_status, risk_tier, trusted_devices, avg_tx_amount)
             VALUES (?, ?, ?, ?, ?, 'VERIFIED', 'LOW', ?, ?)`
          )
          .run(
            fullName,
            email,
            phone || '+1-555-0199',
            homeCity,
            homeCountry,
            JSON.stringify([`DEV-WEB-${Math.floor(100 + Math.random() * 899)}`]),
            Math.max(250, Math.round(initialDeposit * 0.1))
          );
        const customerId = Number(custRes.lastInsertRowid);
        const accNum = generateDemoAccountNumber();
        db.prepare(
          `INSERT INTO bank_accounts (customer_id, account_number, account_type, currency, balance, status)
           VALUES (?, ?, ?, 'USD', ?, 'ACTIVE')`
        ).run(customerId, accNum, accountType, Math.max(0, initialDeposit));

        writeAuditLog({
          actorUserId: req.user!.userId,
          actorEmail: req.user!.email,
          actorRole: req.user!.role,
          action: 'CUSTOMER_CREATED',
          entityType: 'CUSTOMER',
          entityId: customerId,
          details: { fullName, email, accountNumber: accNum },
        });

        return db.prepare('SELECT * FROM customers WHERE id = ?').get(customerId);
      })();

      res.status(201).json({ customer: result });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to create customer.' });
    }
  });

  app.patch('/api/customers/:id', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const kycStatus = req.body.kycStatus;
    const riskTier = req.body.riskTier;
    if (!['VERIFIED', 'PENDING', 'RESTRICTED'].includes(kycStatus) || !['LOW', 'MEDIUM', 'HIGH'].includes(riskTier)) {
      res.status(400).json({ error: 'Invalid KYC status or risk tier.' });
      return;
    }
    db.prepare('UPDATE customers SET kyc_status = ?, risk_tier = ? WHERE id = ?').run(kycStatus, riskTier, id);
    writeAuditLog({
      actorUserId: req.user!.userId,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'CUSTOMER_UPDATED',
      entityType: 'CUSTOMER',
      entityId: id,
      details: { kycStatus, riskTier },
    });
    res.json({ ok: true });
  });

  // ==================== BANK ACCOUNTS ====================
  app.get('/api/accounts', requireAuth, (req: AuthedRequest, res) => {
    const isCustomer = req.user!.role === 'CUSTOMER';
    const rows = db
      .prepare(
        `SELECT ba.*, c.full_name AS customer_name, c.email AS customer_email, c.home_country
         FROM bank_accounts ba
         JOIN customers c ON c.id = ba.customer_id
         ${isCustomer ? 'WHERE ba.customer_id = ?' : ''}
         ORDER BY ba.id DESC`
      )
      .all(...(isCustomer ? [req.user!.customerId] : []));
    res.json({ accounts: rows });
  });

  app.post('/api/accounts', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const customerId = Number(req.body.customerId);
    const accountType = ['CHECKING', 'SAVINGS', 'CORPORATE'].includes(String(req.body.accountType))
      ? String(req.body.accountType)
      : 'CHECKING';
    const initialBalance = Math.max(0, Number(req.body.initialBalance ?? 5000));

    const customer = db.prepare('SELECT id FROM customers WHERE id = ?').get(customerId);
    if (!customer) {
      res.status(404).json({ error: 'Customer not found.' });
      return;
    }

    const accountNumber = generateDemoAccountNumber();
    const insertRes = db
      .prepare(
        `INSERT INTO bank_accounts (customer_id, account_number, account_type, currency, balance, status)
         VALUES (?, ?, ?, 'USD', ?, 'ACTIVE')`
      )
      .run(customerId, accountNumber, accountType, initialBalance);

    writeAuditLog({
      actorUserId: req.user!.userId,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'ACCOUNT_CREATED',
      entityType: 'BANK_ACCOUNT',
      entityId: Number(insertRes.lastInsertRowid),
      details: { customerId, accountNumber, accountType, initialBalance },
    });

    const account = db.prepare('SELECT * FROM bank_accounts WHERE id = ?').get(insertRes.lastInsertRowid);
    res.status(201).json({ account });
  });

  app.patch('/api/accounts/:id/status', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const status = String(req.body.status ?? '');
    if (!['ACTIVE', 'FROZEN', 'CLOSED'].includes(status)) {
      res.status(400).json({ error: 'Invalid account status.' });
      return;
    }
    db.prepare('UPDATE bank_accounts SET status = ? WHERE id = ?').run(status, id);
    writeAuditLog({
      actorUserId: req.user!.userId,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'ACCOUNT_STATUS_CHANGED',
      entityType: 'BANK_ACCOUNT',
      entityId: id,
      details: { status },
    });
    res.json({ ok: true });
  });

  // ==================== TRANSACTIONS & LIVE MONITORING ====================
  app.get('/api/transactions', requireAuth, (req: AuthedRequest, res) => {
    const statusFilter = req.query.status ? String(req.query.status) : '';
    const riskFilter = req.query.riskLevel ? String(req.query.riskLevel) : '';
    const search = req.query.q ? String(req.query.q).trim() : '';

    const conditions: string[] = [];
    const params: unknown[] = [];

    if (req.user!.role === 'CUSTOMER') {
      conditions.push('t.customer_id = ?');
      params.push(req.user!.customerId);
    }
    if (statusFilter && ['APPROVED', 'FLAGGED', 'BLOCKED', 'UNDER_REVIEW'].includes(statusFilter)) {
      conditions.push('t.status = ?');
      params.push(statusFilter);
    }
    if (riskFilter && ['LOW', 'MEDIUM', 'HIGH'].includes(riskFilter)) {
      conditions.push('t.risk_level = ?');
      params.push(riskFilter);
    }
    if (search) {
      conditions.push('(t.reference_code LIKE ? OR c.full_name LIKE ? OR ba.account_number LIKE ? OR t.location_city LIKE ?)');
      const like = `%${search}%`;
      params.push(like, like, like, like);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const rows = db
      .prepare(
        `SELECT t.*, c.full_name AS customer_name, c.home_city, c.home_country,
                ba.account_number, fp.rule_score, fp.ml_probability,
                fp.triggered_rules_json, fp.feature_contributions_json, fp.model_version, fp.disclaimer_note
         FROM transactions t
         JOIN customers c ON c.id = t.customer_id
         JOIN bank_accounts ba ON ba.id = t.account_id
         LEFT JOIN fraud_predictions fp ON fp.transaction_id = t.id
         ${whereClause}
         ORDER BY t.created_at DESC, t.id DESC
         LIMIT 200`
      )
      .all(...params);

    res.json({ transactions: rows });
  });

  app.post('/api/transactions', requireAuth, (req: AuthedRequest, res) => {
    try {
      const accountId = Number(req.body.accountId);
      const targetAccountId = req.body.targetAccountId ? Number(req.body.targetAccountId) : null;
      const txType = String(req.body.txType ?? '').toUpperCase();
      const amount = Number(req.body.amount);

      if (!['DEPOSIT', 'WITHDRAWAL', 'TRANSFER'].includes(txType)) {
        res.status(400).json({ error: 'Invalid transaction type.' });
        return;
      }

      const account = db.prepare('SELECT * FROM bank_accounts WHERE id = ?').get(accountId) as BankAccountRow | undefined;
      if (!account) {
        res.status(404).json({ error: 'Account not found.' });
        return;
      }
      if (req.user!.role === 'CUSTOMER' && account.customer_id !== req.user!.customerId) {
        res.status(403).json({ error: 'You may only initiate transactions on your own accounts.' });
        return;
      }

      const customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(account.customer_id) as CustomerRow;
      let devices: string[] = [];
      try {
        devices = JSON.parse(customer.trusted_devices) as string[];
      } catch {
        devices = [];
      }

      const bundle = processSimulatedTransaction({
        accountId,
        targetAccountId,
        txType: txType as 'DEPOSIT' | 'WITHDRAWAL' | 'TRANSFER',
        amount,
        locationCity: String(req.body.locationCity ?? customer.home_city).trim() || customer.home_city,
        locationCountry: String(req.body.locationCountry ?? customer.home_country).trim() || customer.home_country,
        deviceId: String(req.body.deviceId ?? devices[0] ?? 'DEV-WEB-PORTAL').trim(),
        ipAddress: String(req.body.ipAddress ?? '172.16.20.14').trim(),
        merchantOrChannel: String(req.body.merchantOrChannel ?? 'Online Banking Portal').trim(),
        actorEmail: req.user!.email,
        actorRole: req.user!.role,
        actorUserId: req.user!.userId,
      });

      broadcastEvent('transaction:new', bundle.transaction, customer.id);
      if (bundle.alertCreated) {
        broadcastEvent('alert:new', bundle.alertCreated, customer.id);
      }
      if (bundle.caseCreated) {
        broadcastEvent('case:new', bundle.caseCreated, null);
      }

      res.status(201).json(bundle);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Transaction failed.' });
    }
  });

  app.post('/api/transactions/simulate-attack', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    try {
      const scenario = String(req.body.scenario ?? 'HIGH_VALUE_FOREIGN');
      const accounts = db
        .prepare(
          `SELECT ba.*, c.home_city, c.home_country, c.trusted_devices
           FROM bank_accounts ba
           JOIN customers c ON c.id = ba.customer_id
           WHERE ba.status = 'ACTIVE' AND ba.balance >= 12000
           ORDER BY ba.balance DESC LIMIT 3`
        )
        .all() as (BankAccountRow & { home_city: string; home_country: string; trusted_devices: string })[];

      if (accounts.length === 0) {
        res.status(400).json({ error: 'No active accounts with sufficient simulated funds found.' });
        return;
      }

      const target = accounts[Math.floor(Math.random() * accounts.length)];
      const generatedBundles = [];

      if (scenario === 'VELOCITY_BURST') {
        for (let i = 0; i < 3; i++) {
          const b = processSimulatedTransaction({
            accountId: target.id,
            txType: 'TRANSFER',
            amount: 1850 + i * 420,
            locationCity: target.home_city,
            locationCountry: target.home_country,
            deviceId: `DEV-RAPID-${700 + i}`,
            ipAddress: '198.51.100.88',
            merchantOrChannel: 'ACH Wire Transfer',
            actorEmail: req.user!.email,
            actorRole: req.user!.role,
            actorUserId: req.user!.userId,
          });
          generatedBundles.push(b);
        }
      } else {
        const b = processSimulatedTransaction({
          accountId: target.id,
          txType: 'TRANSFER',
          amount: scenario === 'HIGH_VALUE_FOREIGN' ? 9850 : 6200,
          locationCity: scenario === 'HIGH_VALUE_FOREIGN' ? 'Bucharest' : 'Lagos',
          locationCountry: scenario === 'HIGH_VALUE_FOREIGN' ? 'RO' : 'NG',
          deviceId: `DEV-UNTRUSTED-${Math.floor(100 + Math.random() * 899)}`,
          ipAddress: '185.220.101.44',
          merchantOrChannel: 'International SWIFT Gateway',
          actorEmail: req.user!.email,
          actorRole: req.user!.role,
          actorUserId: req.user!.userId,
        });
        generatedBundles.push(b);
      }

      for (const bundle of generatedBundles) {
        broadcastEvent('transaction:new', bundle.transaction, target.customer_id);
        if (bundle.alertCreated) broadcastEvent('alert:new', bundle.alertCreated, target.customer_id);
        if (bundle.caseCreated) broadcastEvent('case:new', bundle.caseCreated, null);
      }

      res.status(201).json({ simulatedCount: generatedBundles.length, results: generatedBundles });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Simulation failed.' });
    }
  });

  // ==================== FRAUD DETECTION & ML RESULTS ====================
  app.get('/api/fraud/model-metrics', requireAuth, requireAdmin, (_req, res) => {
    res.json({ metrics: isolationForestModel.metrics });
  });

  app.get('/api/fraud/results', requireAuth, requireAdmin, (_req, res) => {
    const rows = db
      .prepare(
        `SELECT fp.*, t.reference_code, t.amount, t.tx_type, t.status AS tx_status,
                t.location_city, t.location_country, t.device_id, t.merchant_or_channel,
                c.full_name AS customer_name, ba.account_number
         FROM fraud_predictions fp
         JOIN transactions t ON t.id = fp.transaction_id
         JOIN customers c ON c.id = t.customer_id
         JOIN bank_accounts ba ON ba.id = t.account_id
         ORDER BY fp.combined_risk_score DESC, fp.created_at DESC
         LIMIT 150`
      )
      .all();
    res.json({ predictions: rows, metrics: isolationForestModel.metrics });
  });

  // ==================== FRAUD ALERTS ====================
  app.get('/api/alerts', requireAuth, requireAdmin, (req, res) => {
    const status = req.query.status ? String(req.query.status) : '';
    const where = status && ['UNREAD', 'REVIEWED', 'RESOLVED'].includes(status) ? 'WHERE a.status = ?' : '';
    const rows = db
      .prepare(
        `SELECT a.*, c.full_name AS customer_name, t.reference_code, t.amount, t.risk_score, t.tx_type, t.location_city, t.location_country
         FROM fraud_alerts a
         JOIN customers c ON c.id = a.customer_id
         JOIN transactions t ON t.id = a.transaction_id
         ${where}
         ORDER BY a.created_at DESC, a.id DESC
         LIMIT 150`
      )
      .all(...(where ? [status] : []));
    res.json({ alerts: rows });
  });

  app.patch('/api/alerts/:id/status', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const status = String(req.body.status ?? '');
    if (!['UNREAD', 'REVIEWED', 'RESOLVED'].includes(status)) {
      res.status(400).json({ error: 'Invalid alert status.' });
      return;
    }
    db.prepare(`UPDATE fraud_alerts SET status = ?, updated_at = datetime('now') WHERE id = ?`).run(status, id);
    writeAuditLog({
      actorUserId: req.user!.userId,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: `ALERT_MARKED_${status}`,
      entityType: 'FRAUD_ALERT',
      entityId: id,
    });
    res.json({ ok: true });
  });

  // ==================== INVESTIGATION CASES & NOTES ====================
  app.get('/api/cases', requireAuth, requireAdmin, (_req, res) => {
    const rows = db
      .prepare(
        `SELECT ic.*, c.full_name AS customer_name, c.email AS customer_email,
                t.reference_code, t.amount, t.risk_score, t.tx_type, t.status AS tx_status,
                t.location_city, t.location_country, t.device_id,
                (SELECT COUNT(*) FROM investigation_notes n WHERE n.case_id = ic.id) AS note_count
         FROM investigation_cases ic
         JOIN customers c ON c.id = ic.customer_id
         JOIN transactions t ON t.id = ic.transaction_id
         ORDER BY ic.updated_at DESC, ic.id DESC`
      )
      .all();
    res.json({ cases: rows });
  });

  app.post('/api/cases', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const transactionId = Number(req.body.transactionId);
    const tx = db.prepare('SELECT * FROM transactions WHERE id = ?').get(transactionId) as
      | { id: number; customer_id: number; risk_level: string; risk_score: number }
      | undefined;
    if (!tx) {
      res.status(404).json({ error: 'Transaction not found.' });
      return;
    }
    const existing = db.prepare('SELECT id FROM investigation_cases WHERE transaction_id = ?').get(transactionId);
    if (existing) {
      res.status(409).json({ error: 'An investigation case already exists for this transaction.' });
      return;
    }

    const priority = tx.risk_score >= 85 ? 'CRITICAL' : tx.risk_level;
    const caseNumber = `CASE-${Date.now().toString().slice(-5)}`;
    const insertRes = db
      .prepare(
        `INSERT INTO investigation_cases (case_number, transaction_id, customer_id, assigned_to, status, priority)
         VALUES (?, ?, ?, ?, 'OPEN', ?)`
      )
      .run(caseNumber, transactionId, tx.customer_id, req.user!.fullName, priority);

    const caseId = Number(insertRes.lastInsertRowid);
    db.prepare(`UPDATE transactions SET status = 'UNDER_REVIEW' WHERE id = ? AND status != 'BLOCKED'`).run(transactionId);
    db.prepare(
      `INSERT INTO investigation_notes (case_id, author_user_id, author_name, note_text)
       VALUES (?, ?, ?, 'Manual investigation case opened by administrator.')`
    ).run(caseId, req.user!.userId, req.user!.fullName);

    writeAuditLog({
      actorUserId: req.user!.userId,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'CASE_OPENED',
      entityType: 'INVESTIGATION_CASE',
      entityId: caseId,
      details: { caseNumber, transactionId },
    });

    res.status(201).json({ caseId, caseNumber });
  });

  app.patch('/api/cases/:id', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const status = String(req.body.status ?? '');
    const resolutionSummary = req.body.resolutionSummary !== undefined ? String(req.body.resolutionSummary) : null;
    const assignedTo = req.body.assignedTo ? String(req.body.assignedTo) : undefined;

    if (!['OPEN', 'INVESTIGATING', 'CONFIRMED_FRAUD', 'FALSE_POSITIVE'].includes(status)) {
      res.status(400).json({ error: 'Invalid case status.' });
      return;
    }

    const caseRow = db.prepare('SELECT * FROM investigation_cases WHERE id = ?').get(id) as
      | { id: number; transaction_id: number; alert_id: number | null }
      | undefined;
    if (!caseRow) {
      res.status(404).json({ error: 'Case not found.' });
      return;
    }

    db.transaction(() => {
      db.prepare(
        `UPDATE investigation_cases
         SET status = ?,
             resolution_summary = COALESCE(?, resolution_summary),
             assigned_to = COALESCE(?, assigned_to),
             updated_at = datetime('now')
         WHERE id = ?`
      ).run(status, resolutionSummary, assignedTo ?? null, id);

      if (status === 'CONFIRMED_FRAUD') {
        db.prepare(`UPDATE transactions SET status = 'BLOCKED' WHERE id = ?`).run(caseRow.transaction_id);
        if (caseRow.alert_id) {
          db.prepare(`UPDATE fraud_alerts SET status = 'RESOLVED', updated_at = datetime('now') WHERE id = ?`).run(
            caseRow.alert_id
          );
        }
      } else if (status === 'FALSE_POSITIVE') {
        db.prepare(`UPDATE transactions SET status = 'APPROVED' WHERE id = ?`).run(caseRow.transaction_id);
        if (caseRow.alert_id) {
          db.prepare(`UPDATE fraud_alerts SET status = 'RESOLVED', updated_at = datetime('now') WHERE id = ?`).run(
            caseRow.alert_id
          );
        }
      } else if (status === 'INVESTIGATING') {
        db.prepare(`UPDATE transactions SET status = 'UNDER_REVIEW' WHERE id = ? AND status != 'BLOCKED'`).run(
          caseRow.transaction_id
        );
      }

      writeAuditLog({
        actorUserId: req.user!.userId,
        actorEmail: req.user!.email,
        actorRole: req.user!.role,
        action: `CASE_STATUS_${status}`,
        entityType: 'INVESTIGATION_CASE',
        entityId: id,
        details: { status, resolutionSummary },
      });
    })();

    res.json({ ok: true });
  });

  app.get('/api/cases/:id/notes', requireAuth, requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    const notes = db
      .prepare('SELECT * FROM investigation_notes WHERE case_id = ? ORDER BY created_at DESC, id DESC')
      .all(id);
    res.json({ notes });
  });

  app.post('/api/cases/:id/notes', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const noteText = String(req.body.noteText ?? '').trim();
    if (noteText.length < 2) {
      res.status(400).json({ error: 'Note text cannot be empty.' });
      return;
    }

    const insertRes = db
      .prepare(
        `INSERT INTO investigation_notes (case_id, author_user_id, author_name, note_text)
         VALUES (?, ?, ?, ?)`
      )
      .run(id, req.user!.userId, req.user!.fullName, noteText);

    db.prepare(`UPDATE investigation_cases SET updated_at = datetime('now') WHERE id = ?`).run(id);
    writeAuditLog({
      actorUserId: req.user!.userId,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'CASE_NOTE_ADDED',
      entityType: 'INVESTIGATION_CASE',
      entityId: id,
    });

    const note = db.prepare('SELECT * FROM investigation_notes WHERE id = ?').get(insertRes.lastInsertRowid);
    res.status(201).json({ note });
  });

  // ==================== SETTINGS, RULES, AUDIT LOGS & CSV REPORTS ====================
  app.get('/api/settings', requireAuth, requireAdmin, (_req, res) => {
    const settings = getSettingsMap();
    const rules = db.prepare('SELECT * FROM fraud_rules ORDER BY id ASC').all();
    res.json({ settings, rules });
  });

  app.patch('/api/settings', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const allowedKeys = [
      'low_risk_max',
      'medium_risk_max',
      'auto_block_threshold',
      'rule_weight_ratio',
      'ml_weight_ratio',
      'live_stream_enabled',
      'live_stream_interval_ms',
    ];
    const updates = req.body.settings as Record<string, unknown> | undefined;
    if (!updates || typeof updates !== 'object') {
      res.status(400).json({ error: 'Settings payload is required.' });
      return;
    }

    const upsert = db.prepare(
      `INSERT INTO system_settings (setting_key, setting_value, updated_at)
       VALUES (?, ?, datetime('now'))
       ON CONFLICT(setting_key) DO UPDATE SET setting_value = excluded.setting_value, updated_at = datetime('now')`
    );

    for (const [k, v] of Object.entries(updates)) {
      if (allowedKeys.includes(k)) {
        upsert.run(k, String(v));
      }
    }

    scheduleLiveTraffic();
    const newSettings = getSettingsMap();
    broadcastEvent('stream:status', {
      connected: true,
      liveStreamEnabled: newSettings.live_stream_enabled === 'true',
      intervalMs: Number(newSettings.live_stream_interval_ms ?? 6500),
    });

    writeAuditLog({
      actorUserId: req.user!.userId,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'SETTINGS_UPDATED',
      entityType: 'SYSTEM_SETTINGS',
      entityId: 'global',
      details: updates,
    });

    res.json({ settings: newSettings });
  });

  app.patch('/api/rules/:id', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const thresholdValue = Number(req.body.thresholdValue);
    const weightScore = Number(req.body.weightScore);
    const enabled = req.body.enabled ? 1 : 0;

    if (!Number.isFinite(thresholdValue) || !Number.isFinite(weightScore) || weightScore < 0 || weightScore > 100) {
      res.status(400).json({ error: 'Valid numeric threshold and weight (0-100) are required.' });
      return;
    }

    db.prepare(
      `UPDATE fraud_rules SET threshold_value = ?, weight_score = ?, enabled = ?, updated_at = datetime('now') WHERE id = ?`
    ).run(thresholdValue, weightScore, enabled, id);

    writeAuditLog({
      actorUserId: req.user!.userId,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'FRAUD_RULE_UPDATED',
      entityType: 'FRAUD_RULE',
      entityId: id,
      details: { thresholdValue, weightScore, enabled: Boolean(enabled) },
    });

    res.json({ ok: true });
  });

  app.post('/api/stream/toggle', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const enabled = Boolean(req.body.enabled);
    db.prepare(
      `INSERT INTO system_settings (setting_key, setting_value, updated_at)
       VALUES ('live_stream_enabled', ?, datetime('now'))
       ON CONFLICT(setting_key) DO UPDATE SET setting_value = excluded.setting_value, updated_at = datetime('now')`
    ).run(enabled ? 'true' : 'false');

    const settings = getSettingsMap();
    broadcastEvent('stream:status', {
      connected: true,
      liveStreamEnabled: enabled,
      intervalMs: Number(settings.live_stream_interval_ms ?? 6500),
    });

    writeAuditLog({
      actorUserId: req.user!.userId,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: enabled ? 'LIVE_STREAM_STARTED' : 'LIVE_STREAM_PAUSED',
      entityType: 'SYSTEM',
      entityId: 'ws-stream',
    });

    res.json({ liveStreamEnabled: enabled });
  });

  app.get('/api/audit-logs', requireAuth, requireAdmin, (_req, res) => {
    const logs = db.prepare('SELECT * FROM audit_logs ORDER BY created_at DESC, id DESC LIMIT 200').all();
    res.json({ logs });
  });

  app.get('/api/reports/transactions.csv', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const rows = db
      .prepare(
        `SELECT t.reference_code, c.full_name AS customer_name, ba.account_number,
                t.tx_type, t.amount, t.currency, t.location_city, t.location_country,
                t.device_id, t.merchant_or_channel, t.status, t.risk_score, t.risk_level,
                fp.rule_score, fp.ml_probability, t.created_at
         FROM transactions t
         JOIN customers c ON c.id = t.customer_id
         JOIN bank_accounts ba ON ba.id = t.account_id
         LEFT JOIN fraud_predictions fp ON fp.transaction_id = t.id
         ORDER BY t.created_at DESC`
      )
      .all() as Record<string, unknown>[];

    const headers = [
      'Reference Code',
      'Customer Name',
      'Account Number',
      'Type',
      'Amount',
      'Currency',
      'City',
      'Country',
      'Device ID',
      'Channel',
      'Status',
      'Risk Score',
      'Risk Level',
      'Rule Score',
      'ML Probability',
      'Timestamp',
    ];

    const lines = [headers.map(csvSafeCell).join(',')];
    for (const r of rows) {
      lines.push(
        [
          r.reference_code,
          r.customer_name,
          r.account_number,
          r.tx_type,
          r.amount,
          r.currency,
          r.location_city,
          r.location_country,
          r.device_id,
          r.merchant_or_channel,
          r.status,
          r.risk_score,
          r.risk_level,
          r.rule_score,
          r.ml_probability,
          r.created_at,
        ]
          .map(csvSafeCell)
          .join(',')
      );
    }

    writeAuditLog({
      actorUserId: req.user!.userId,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'CSV_REPORT_EXPORTED',
      entityType: 'REPORT',
      entityId: 'transactions.csv',
    });

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="sentinelbank_transactions_report.csv"');
    res.send(lines.join('\n'));
  });

  // ==================== VITE / STATIC SERVING ====================
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`SentinelBank Fraud Monitoring server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
