export type UserRole = 'ADMIN' | 'CUSTOMER';

export type NavPage =
  | 'admin-dashboard'
  | 'customer-dashboard'
  | 'customers'
  | 'accounts'
  | 'transactions'
  | 'live-monitor'
  | 'fraud-detection'
  | 'fraud-alerts'
  | 'investigations'
  | 'reports'
  | 'settings';

export interface AuthUser {
  id: number;
  email: string;
  fullName: string;
  role: UserRole;
  customerId: number | null;
  createdAt: string;
  lastLoginAt: string | null;
}

export interface CustomerRecord {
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
  account_count?: number;
  total_balance?: number;
  tx_count?: number;
}

export interface BankAccountRecord {
  id: number;
  customer_id: number;
  account_number: string;
  account_type: 'CHECKING' | 'SAVINGS' | 'CORPORATE';
  currency: string;
  balance: number;
  status: 'ACTIVE' | 'FROZEN' | 'CLOSED';
  created_at: string;
  customer_name?: string;
  customer_email?: string;
  home_country?: string;
}

export interface FeatureContribution {
  feature: string;
  value?: string;
  contribution: number;
}

export interface TransactionRecord {
  id: number;
  reference_code: string;
  account_id: number;
  target_account_id: number | null;
  customer_id: number;
  tx_type: 'DEPOSIT' | 'WITHDRAWAL' | 'TRANSFER';
  amount: number;
  currency: string;
  location_city: string;
  location_country: string;
  device_id: string;
  ip_address: string;
  merchant_or_channel: string;
  status: 'APPROVED' | 'FLAGGED' | 'BLOCKED' | 'UNDER_REVIEW';
  risk_score: number;
  risk_level: 'LOW' | 'MEDIUM' | 'HIGH';
  created_at: string;
  customer_name?: string;
  home_city?: string;
  home_country?: string;
  account_number?: string;
  rule_score?: number;
  ml_probability?: number;
  triggered_rules_json?: string;
  feature_contributions_json?: string;
  model_version?: string;
  disclaimer_note?: string;
}

export interface FraudAlertRecord {
  id: number;
  transaction_id: number;
  customer_id: number;
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  title: string;
  summary: string;
  status: 'UNREAD' | 'REVIEWED' | 'RESOLVED';
  created_at: string;
  updated_at: string;
  customer_name?: string;
  reference_code?: string;
  amount?: number;
  risk_score?: number;
  tx_type?: string;
  location_city?: string;
  location_country?: string;
}

export interface InvestigationCaseRecord {
  id: number;
  case_number: string;
  transaction_id: number;
  alert_id: number | null;
  customer_id: number;
  assigned_to: string;
  status: 'OPEN' | 'INVESTIGATING' | 'CONFIRMED_FRAUD' | 'FALSE_POSITIVE';
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  resolution_summary: string | null;
  created_at: string;
  updated_at: string;
  customer_name?: string;
  customer_email?: string;
  reference_code?: string;
  amount?: number;
  risk_score?: number;
  tx_type?: string;
  tx_status?: string;
  location_city?: string;
  location_country?: string;
  device_id?: string;
  note_count?: number;
}

export interface InvestigationNoteRecord {
  id: number;
  case_id: number;
  author_user_id: number | null;
  author_name: string;
  note_text: string;
  created_at: string;
}

export interface FraudRuleRecord {
  id: number;
  rule_key: string;
  rule_name: string;
  description: string;
  threshold_value: number;
  weight_score: number;
  enabled: number;
  updated_at: string;
}

export interface AuditLogRecord {
  id: number;
  actor_user_id: number | null;
  actor_email: string;
  actor_role: string;
  action: string;
  entity_type: string;
  entity_id: string | null;
  details_json: string;
  created_at: string;
}

export interface ModelMetrics {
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
