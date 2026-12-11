import { db, type BankAccountRow, type CustomerRow } from './db.ts';
import { evaluateTransactionFraud, type FraudEvaluationResult } from './fraudEngine.ts';

export interface ExecuteTransactionInput {
  accountId: number;
  targetAccountId?: number | null;
  txType: 'DEPOSIT' | 'WITHDRAWAL' | 'TRANSFER';
  amount: number;
  locationCity: string;
  locationCountry: string;
  deviceId: string;
  ipAddress: string;
  merchantOrChannel: string;
  actorEmail: string;
  actorRole: string;
  actorUserId?: number | null;
}

export interface ExecutedTransactionBundle {
  transaction: Record<string, unknown>;
  evaluation: FraudEvaluationResult;
  alertCreated: Record<string, unknown> | null;
  caseCreated: Record<string, unknown> | null;
}

export function writeAuditLog(params: {
  actorUserId?: number | null;
  actorEmail: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId?: string | number | null;
  details?: Record<string, unknown>;
}): void {
  db.prepare(
    `INSERT INTO audit_logs (actor_user_id, actor_email, actor_role, action, entity_type, entity_id, details_json)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(
    params.actorUserId ?? null,
    params.actorEmail,
    params.actorRole,
    params.action,
    params.entityType,
    params.entityId !== undefined && params.entityId !== null ? String(params.entityId) : null,
    JSON.stringify(params.details ?? {})
  );
}

export function processSimulatedTransaction(input: ExecuteTransactionInput): ExecutedTransactionBundle {
  const amount = Number(input.amount);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 10_000_000) {
    throw new Error('Transaction amount must be a positive number up to $10,000,000.');
  }

  const account = db.prepare('SELECT * FROM bank_accounts WHERE id = ?').get(input.accountId) as BankAccountRow | undefined;
  if (!account) {
    throw new Error('Source bank account not found.');
  }
  if (account.status !== 'ACTIVE') {
    throw new Error(`Account ${account.account_number} is currently ${account.status} and cannot process transactions.`);
  }

  const customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(account.customer_id) as CustomerRow | undefined;
  if (!customer) {
    throw new Error('Customer profile not found.');
  }

  let targetAccount: BankAccountRow | undefined;
  if (input.txType === 'TRANSFER' && input.targetAccountId) {
    if (input.targetAccountId === input.accountId) {
      throw new Error('Source and destination accounts cannot be identical.');
    }
    targetAccount = db.prepare('SELECT * FROM bank_accounts WHERE id = ?').get(input.targetAccountId) as BankAccountRow | undefined;
    if (!targetAccount || targetAccount.status !== 'ACTIVE') {
      throw new Error('Destination bank account is missing or inactive.');
    }
  }

  if ((input.txType === 'WITHDRAWAL' || input.txType === 'TRANSFER') && account.balance < amount) {
    throw new Error(`Insufficient simulated balance ($${account.balance.toFixed(2)} available).`);
  }

  const evaluation = evaluateTransactionFraud({
    customer,
    amount,
    txType: input.txType,
    locationCity: input.locationCity,
    locationCountry: input.locationCountry,
    deviceId: input.deviceId,
    merchantOrChannel: input.merchantOrChannel,
  });

  const referenceCode = `TXN-${Date.now().toString().slice(-7)}${Math.floor(10 + Math.random() * 89)}`;
  const nowStr = new Date().toISOString().replace('T', ' ').slice(0, 19);

  const txResult = db.transaction(() => {
    const insertTx = db
      .prepare(
        `INSERT INTO transactions (
          reference_code, account_id, target_account_id, customer_id, tx_type, amount,
          currency, location_city, location_country, device_id, ip_address, merchant_or_channel,
          status, risk_score, risk_level, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        referenceCode,
        account.id,
        targetAccount?.id ?? null,
        customer.id,
        input.txType,
        amount,
        account.currency,
        input.locationCity,
        input.locationCountry.toUpperCase(),
        input.deviceId,
        input.ipAddress,
        input.merchantOrChannel,
        evaluation.recommendedStatus,
        evaluation.combinedRiskScore,
        evaluation.riskLevel,
        nowStr
      );

    const txId = Number(insertTx.lastInsertRowid);

    db.prepare(
      `INSERT INTO fraud_predictions (
        transaction_id, rule_score, ml_probability, combined_risk_score, risk_level,
        triggered_rules_json, feature_contributions_json, model_version, disclaimer_note, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      txId,
      evaluation.ruleScore,
      evaluation.mlProbability,
      evaluation.combinedRiskScore,
      evaluation.riskLevel,
      JSON.stringify(evaluation.triggeredRules.map((r) => r.ruleKey)),
      JSON.stringify(evaluation.featureContributions),
      evaluation.modelVersion,
      evaluation.disclaimerNote,
      nowStr
    );

    // Update simulated balances only if not blocked
    if (evaluation.recommendedStatus !== 'BLOCKED') {
      if (input.txType === 'DEPOSIT') {
        db.prepare('UPDATE bank_accounts SET balance = ROUND(balance + ?, 2) WHERE id = ?').run(amount, account.id);
      } else if (input.txType === 'WITHDRAWAL') {
        db.prepare('UPDATE bank_accounts SET balance = ROUND(balance - ?, 2) WHERE id = ?').run(amount, account.id);
      } else if (input.txType === 'TRANSFER') {
        db.prepare('UPDATE bank_accounts SET balance = ROUND(balance - ?, 2) WHERE id = ?').run(amount, account.id);
        if (targetAccount) {
          db.prepare('UPDATE bank_accounts SET balance = ROUND(balance + ?, 2) WHERE id = ?').run(
            amount,
            targetAccount.id
          );
        }
      }
    }

    // Update customer's rolling average when approved
    if (evaluation.recommendedStatus === 'APPROVED') {
      const updatedAvg = Number(((customer.avg_tx_amount * 4 + amount) / 5).toFixed(2));
      db.prepare('UPDATE customers SET avg_tx_amount = ? WHERE id = ?').run(updatedAvg, customer.id);
    }

    let alertCreated: Record<string, unknown> | null = null;
    let caseCreated: Record<string, unknown> | null = null;

    if (evaluation.riskLevel === 'MEDIUM' || evaluation.riskLevel === 'HIGH') {
      const severity =
        evaluation.combinedRiskScore >= 85 ? 'CRITICAL' : evaluation.riskLevel === 'HIGH' ? 'HIGH' : 'MEDIUM';
      const alertTitle = `${severity} Risk ${input.txType} ($${amount.toLocaleString()})`;
      const alertSummary = `Score ${evaluation.combinedRiskScore}/100 · ${input.locationCity}, ${input.locationCountry.toUpperCase()} · ${evaluation.triggeredRules.length} rule(s) triggered`;

      const alertRes = db
        .prepare(
          `INSERT INTO fraud_alerts (transaction_id, customer_id, severity, title, summary, status, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, 'UNREAD', ?, ?)`
        )
        .run(txId, customer.id, severity, alertTitle, alertSummary, nowStr, nowStr);

      const alertId = Number(alertRes.lastInsertRowid);
      alertCreated = db
        .prepare(
          `SELECT a.*, c.full_name AS customer_name, t.reference_code, t.amount, t.risk_score
           FROM fraud_alerts a
           JOIN customers c ON c.id = a.customer_id
           JOIN transactions t ON t.id = a.transaction_id
           WHERE a.id = ?`
        )
        .get(alertId) as Record<string, unknown>;

      if (evaluation.riskLevel === 'HIGH') {
        const caseNumber = `CASE-${Date.now().toString().slice(-5)}`;
        const caseRes = db
          .prepare(
            `INSERT INTO investigation_cases (
              case_number, transaction_id, alert_id, customer_id, assigned_to, status, priority, created_at, updated_at
            ) VALUES (?, ?, ?, ?, 'Fraud Operations Desk', 'OPEN', ?, ?, ?)`
          )
          .run(caseNumber, txId, alertId, customer.id, severity, nowStr, nowStr);

        const caseId = Number(caseRes.lastInsertRowid);
        db.prepare(
          `INSERT INTO investigation_notes (case_id, author_user_id, author_name, note_text, created_at)
           VALUES (?, NULL, 'Automated Triage Engine', ?, ?)`
        ).run(
          caseId,
          `Auto-escalated due to risk score ${evaluation.combinedRiskScore}/100 (ML probability ${(
            evaluation.mlProbability * 100
          ).toFixed(1)}%). Triggered: ${
            evaluation.triggeredRules.map((r) => r.ruleKey).join(', ') || 'ML Anomaly Threshold'
          }.`,
          nowStr
        );

        caseCreated = db
          .prepare(
            `SELECT ic.*, c.full_name AS customer_name, t.reference_code, t.amount, t.risk_score
             FROM investigation_cases ic
             JOIN customers c ON c.id = ic.customer_id
             JOIN transactions t ON t.id = ic.transaction_id
             WHERE ic.id = ?`
          )
          .get(caseId) as Record<string, unknown>;
      }
    }

    writeAuditLog({
      actorUserId: input.actorUserId ?? null,
      actorEmail: input.actorEmail,
      actorRole: input.actorRole,
      action: `TRANSACTION_${evaluation.recommendedStatus}`,
      entityType: 'TRANSACTION',
      entityId: txId,
      details: {
        referenceCode,
        amount,
        txType: input.txType,
        riskScore: evaluation.combinedRiskScore,
        riskLevel: evaluation.riskLevel,
      },
    });

    const transaction = db
      .prepare(
        `SELECT t.*, c.full_name AS customer_name, c.home_city, c.home_country,
                ba.account_number, fp.rule_score, fp.ml_probability,
                fp.triggered_rules_json, fp.feature_contributions_json, fp.model_version, fp.disclaimer_note
         FROM transactions t
         JOIN customers c ON c.id = t.customer_id
         JOIN bank_accounts ba ON ba.id = t.account_id
         LEFT JOIN fraud_predictions fp ON fp.transaction_id = t.id
         WHERE t.id = ?`
      )
      .get(txId) as Record<string, unknown>;

    return { transaction, evaluation, alertCreated, caseCreated };
  })();

  return txResult;
}
