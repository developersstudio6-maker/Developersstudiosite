import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { DatabaseSync } from 'node:sqlite';
import express, { type NextFunction, type Request, type Response } from 'express';
import {
  ALL_ROLE_CODES,
  AUDIT_AUTHORIZED_ROLES,
  CEO_ONLY_PERMISSIONS,
  CONFIGURABLE_PERMISSIONS,
  DEFAULT_ROLE_PERMISSIONS,
  FINANCE_AUTHORIZED_ROLES,
  LEADERSHIP_ROLES,
  ROLE_META,
  buildRestrictionsList,
  normalizeRoleCode,
  resolveEffectivePermissions,
  type ExecutiveRoleCode,
  type PermissionKey,
} from './rbac.ts';
import {
  broadcastAdminEvent,
  broadcastSiteEvent,
  disconnectUserSockets,
  registerAdminSseClient,
} from './realtimeHub.ts';

export interface StaffAccountRow {
  id: string;
  username: string;
  full_name: string;
  role_code: string;
  title: string;
  seniority_rank: number;
  department: string;
  email: string;
  phone: string;
  skills_json: string;
  compensation_note: string;
  bio: string;
  status: 'active' | 'inactive';
  password_hash: string;
  created_at: string;
  updated_at: string;
  last_login_at: string | null;
}

export interface SafeStaffAccount {
  id: string;
  username: string;
  fullName: string;
  roleCode: ExecutiveRoleCode;
  title: string;
  seniorityRank: number;
  isSeniorMost: boolean;
  isLeadership: boolean;
  department: string;
  email: string;
  phone: string;
  skills: string[];
  compensationNote?: string;
  bio: string;
  status: 'active' | 'inactive';
  createdAt: string;
  updatedAt: string;
  lastLoginAt: string | null;
}

interface AuthenticatedRequest extends Request {
  execUser?: StaffAccountRow;
  execRole?: ExecutiveRoleCode;
  execPerms?: Set<PermissionKey>;
  execTokenJti?: string;
}

const ENV_PASSCODE_KEYS: Partial<Record<ExecutiveRoleCode, string>> = {
  CEO: 'ADMIN_CEO_PASSCODE',
  CFO: 'ADMIN_CFO_PASSCODE',
  CTO: 'ADMIN_CTO_PASSCODE',
  COO: 'ADMIN_COO_PASSCODE',
  CMO: 'ADMIN_CMO_PASSCODE',
  HR_MANAGER: 'ADMIN_HR_PASSCODE',
};

const SESSION_SECRET =
  process.env.ADMIN_SESSION_SECRET && process.env.ADMIN_SESSION_SECRET.length >= 16
    ? process.env.ADMIN_SESSION_SECRET
    : crypto.randomBytes(32).toString('hex');

const SESSION_TTL_MS = 4 * 60 * 60 * 1000;
const activeSessions = new Map<string, { userId: string; expiresAt: number }>();

const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const MAX_LOGIN_ATTEMPTS = 5;
const loginAttempts = new Map<string, { count: number; resetAt: number }>();

const PUBLIC_WINDOW_MS = 10 * 60 * 1000;
const MAX_PUBLIC_SUBMISSIONS = 8;
const publicRateLimiter = new Map<string, { count: number; resetAt: number }>();

// Strictly confined server-only data & resume upload directories (never served statically)
const DATA_DIR = path.resolve(process.cwd(), 'server-data');
const RESUMES_DIR = path.resolve(DATA_DIR, 'resumes');
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
if (!fs.existsSync(RESUMES_DIR)) fs.mkdirSync(RESUMES_DIR, { recursive: true, mode: 0o700 });

const DB_PATH = path.resolve(DATA_DIR, 'studio_vault.db');
if (!DB_PATH.startsWith(DATA_DIR + path.sep)) {
  throw new Error('Invalid vault database path.');
}

const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA synchronous = FULL;');
db.exec('PRAGMA foreign_keys = ON;');

db.exec(`
  CREATE TABLE IF NOT EXISTS vault_meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS staff_accounts (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    full_name TEXT NOT NULL,
    role_code TEXT NOT NULL,
    title TEXT NOT NULL,
    seniority_rank INTEGER NOT NULL DEFAULT 4,
    department TEXT NOT NULL,
    email TEXT NOT NULL DEFAULT '',
    phone TEXT NOT NULL DEFAULT '',
    skills_json TEXT NOT NULL DEFAULT '[]',
    compensation_note TEXT NOT NULL DEFAULT '',
    bio TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'active',
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    last_login_at TEXT
  );

  CREATE TABLE IF NOT EXISTS role_permission_overrides (
    role_code TEXT NOT NULL,
    permission_key TEXT NOT NULL,
    enabled INTEGER NOT NULL,
    updated_by TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (role_code, permission_key)
  );

  CREATE TABLE IF NOT EXISTS departments (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    head_name TEXT NOT NULL DEFAULT '',
    head_role TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '',
    budget_inr REAL NOT NULL DEFAULT 0,
    goals TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS projects (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    code TEXT NOT NULL DEFAULT '',
    category TEXT NOT NULL DEFAULT 'Web',
    status TEXT NOT NULL DEFAULT 'active',
    progress_percent INTEGER NOT NULL DEFAULT 0,
    lead_id TEXT NOT NULL DEFAULT '',
    lead_name TEXT NOT NULL DEFAULT '',
    department TEXT NOT NULL DEFAULT 'Engineering & Architecture',
    assigned_ids_json TEXT NOT NULL DEFAULT '[]',
    due_date TEXT NOT NULL DEFAULT '',
    summary TEXT NOT NULL DEFAULT '',
    created_by TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS tasks (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL DEFAULT '',
    project_name TEXT NOT NULL DEFAULT '',
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    task_type TEXT NOT NULL DEFAULT 'Engineering',
    priority TEXT NOT NULL DEFAULT 'normal',
    status TEXT NOT NULL DEFAULT 'todo',
    assignee_id TEXT NOT NULL DEFAULT '',
    assignee_name TEXT NOT NULL DEFAULT '',
    assignee_role TEXT NOT NULL DEFAULT '',
    due_date TEXT NOT NULL DEFAULT '',
    created_by TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS job_applications (
    id TEXT PRIMARY KEY,
    full_name TEXT NOT NULL,
    phone TEXT NOT NULL,
    email TEXT NOT NULL,
    applying_position TEXT NOT NULL,
    skills_json TEXT NOT NULL DEFAULT '[]',
    experience_level TEXT NOT NULL,
    portfolio_url TEXT NOT NULL DEFAULT '',
    resume_file_name TEXT NOT NULL DEFAULT '',
    resume_stored_name TEXT NOT NULL DEFAULT '',
    resume_mime TEXT NOT NULL DEFAULT '',
    why_join TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    hr_notes TEXT NOT NULL DEFAULT '',
    interview_date TEXT NOT NULL DEFAULT '',
    recommended_role TEXT NOT NULL DEFAULT 'TEAM_MEMBER',
    ceo_decision_note TEXT NOT NULL DEFAULT '',
    approved_by_ceo_at TEXT,
    account_activated INTEGER NOT NULL DEFAULT 0,
    submitted_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS member_invitations (
    id TEXT PRIMARY KEY,
    application_id TEXT NOT NULL,
    applicant_name TEXT NOT NULL,
    applicant_email TEXT NOT NULL,
    approved_role TEXT NOT NULL,
    token_hash TEXT NOT NULL UNIQUE,
    status TEXT NOT NULL DEFAULT 'pending',
    expires_at TEXT NOT NULL,
    created_by TEXT NOT NULL,
    used_at TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS finance_entries (
    id TEXT PRIMARY KEY,
    entry_type TEXT NOT NULL,
    title TEXT NOT NULL,
    category TEXT NOT NULL,
    party_name TEXT NOT NULL,
    amount_inr REAL NOT NULL,
    payment_status TEXT NOT NULL,
    reference_code TEXT NOT NULL DEFAULT '',
    entry_date TEXT NOT NULL,
    notes TEXT NOT NULL DEFAULT '',
    created_by_id TEXT NOT NULL,
    created_by_name TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS finance_notes (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'General',
    content TEXT NOT NULL,
    author_id TEXT NOT NULL,
    author_name TEXT NOT NULL,
    author_role TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS marketing_campaigns (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    channel TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'active',
    budget_inr REAL NOT NULL DEFAULT 0,
    spent_inr REAL NOT NULL DEFAULT 0,
    impressions INTEGER NOT NULL DEFAULT 0,
    leads_generated INTEGER NOT NULL DEFAULT 0,
    conversions INTEGER NOT NULL DEFAULT 0,
    start_date TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    updated_by TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS attendance_logs (
    id TEXT PRIMARY KEY,
    staff_id TEXT NOT NULL,
    staff_name TEXT NOT NULL,
    staff_role TEXT NOT NULL,
    work_date TEXT NOT NULL,
    check_in_at TEXT,
    check_out_at TEXT,
    status TEXT NOT NULL DEFAULT 'present',
    note TEXT NOT NULL DEFAULT '',
    updated_by TEXT NOT NULL DEFAULT '',
    UNIQUE(staff_id, work_date)
  );

  CREATE TABLE IF NOT EXISTS company_decisions (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    category TEXT NOT NULL,
    summary TEXT NOT NULL,
    requested_by_name TEXT NOT NULL,
    requested_by_role TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    ceo_remark TEXT NOT NULL DEFAULT '',
    decided_at TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS notifications (
    id TEXT PRIMARY KEY,
    target_role TEXT NOT NULL DEFAULT 'ALL',
    target_user_id TEXT NOT NULL DEFAULT '',
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    severity TEXT NOT NULL DEFAULT 'info',
    is_read INTEGER NOT NULL DEFAULT 0,
    created_by TEXT NOT NULL DEFAULT 'System',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS student_records (
    id TEXT PRIMARY KEY,
    full_name TEXT NOT NULL,
    email TEXT NOT NULL DEFAULT '',
    phone TEXT NOT NULL DEFAULT '',
    program TEXT NOT NULL,
    plan_tier TEXT NOT NULL,
    batch_or_school TEXT NOT NULL DEFAULT '',
    city TEXT NOT NULL DEFAULT '',
    skills_json TEXT NOT NULL DEFAULT '[]',
    fee_paid_inr REAL NOT NULL DEFAULT 0,
    fee_due_inr REAL NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'active',
    progress_percent INTEGER NOT NULL DEFAULT 0,
    mentor_name TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    updated_by TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS studio_inquiries (
    id TEXT PRIMARY KEY,
    full_name TEXT NOT NULL,
    email TEXT NOT NULL,
    phone TEXT NOT NULL,
    service_type TEXT NOT NULL,
    budget TEXT NOT NULL,
    description TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'new',
    priority TEXT NOT NULL DEFAULT 'normal',
    assigned_to_id TEXT NOT NULL DEFAULT '',
    assigned_to_name TEXT NOT NULL DEFAULT '',
    assigned_to_role TEXT NOT NULL DEFAULT '',
    escalated_to_senior INTEGER NOT NULL DEFAULT 0,
    senior_status TEXT NOT NULL DEFAULT 'pending',
    senior_remark TEXT NOT NULL DEFAULT '',
    internal_notes TEXT NOT NULL DEFAULT '',
    reviewed_by_senior_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS audit_logs (
    id TEXT PRIMARY KEY,
    actor_id TEXT NOT NULL,
    actor_name TEXT NOT NULL,
    actor_role TEXT NOT NULL,
    action TEXT NOT NULL,
    target_type TEXT NOT NULL,
    target_summary TEXT NOT NULL,
    ip_address TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );
`);

// Non-destructive real-world finance schema migrations (safe on existing SQLite DBs)
const FINANCE_MIGRATIONS = [
  "ALTER TABLE finance_entries ADD COLUMN subtotal_inr REAL NOT NULL DEFAULT 0",
  "ALTER TABLE finance_entries ADD COLUMN gst_rate REAL NOT NULL DEFAULT 0",
  "ALTER TABLE finance_entries ADD COLUMN gst_amount_inr REAL NOT NULL DEFAULT 0",
  "ALTER TABLE finance_entries ADD COLUMN payment_method TEXT NOT NULL DEFAULT 'UPI'",
  "ALTER TABLE finance_entries ADD COLUMN invoice_number TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE finance_entries ADD COLUMN party_gstin TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE finance_entries ADD COLUMN due_date TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE finance_entries ADD COLUMN bank_account TEXT NOT NULL DEFAULT 'Studio Primary Bank / UPI'",
  "ALTER TABLE finance_entries ADD COLUMN paid_for TEXT NOT NULL DEFAULT 'Our Company'",
  "ALTER TABLE finance_entries ADD COLUMN funding_source TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE finance_entries ADD COLUMN project_name TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE finance_entries ADD COLUMN party_contact TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE finance_entries ADD COLUMN equity_or_terms TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE finance_entries ADD COLUMN paid_by_name TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE finance_entries ADD COLUMN round_stage TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE finance_entries ADD COLUMN equity_percent REAL NOT NULL DEFAULT 0",
  "ALTER TABLE finance_entries ADD COLUMN valuation_inr REAL NOT NULL DEFAULT 0",
  "ALTER TABLE finance_entries ADD COLUMN capital_allocation TEXT NOT NULL DEFAULT ''",
];
for (const sql of FINANCE_MIGRATIONS) {
  try {
    db.exec(sql);
  } catch {
    // Column already exists
  }
}

// Non-destructive inquiry columns for linking authenticated clients & public Studio responses
const INQUIRY_MIGRATIONS = [
  "ALTER TABLE studio_inquiries ADD COLUMN user_id TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE studio_inquiries ADD COLUMN client_note TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE job_applications ADD COLUMN application_number TEXT NOT NULL DEFAULT ''",
];
for (const sql of INQUIRY_MIGRATIONS) {
  try {
    db.exec(sql);
  } catch {
    // Column already exists
  }
}

function generateApplicationNumber(dateIso?: string): string {
  const year = (dateIso || new Date().toISOString()).slice(0, 4);
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 12; attempt++) {
    const bytes = crypto.randomBytes(6);
    let suffix = '';
    for (let i = 0; i < 6; i++) {
      suffix += alphabet[bytes[i] % alphabet.length];
    }
    const candidate = `DS-APP-${year}-${suffix}`;
    const exists = db
      .prepare('SELECT id FROM job_applications WHERE upper(application_number) = ? LIMIT 1')
      .get(candidate) as { id: string } | undefined;
    if (!exists) return candidate;
  }
  return `DS-APP-${year}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
}

function backfillApplicationNumbers(): void {
  const missing = db
    .prepare(
      "SELECT id, submitted_at FROM job_applications WHERE application_number IS NULL OR trim(application_number) = ''"
    )
    .all() as Array<{ id: string; submitted_at: string }>;
  for (const row of missing) {
    const appNo = generateApplicationNumber(row.submitted_at);
    db.prepare('UPDATE job_applications SET application_number = ? WHERE id = ?').run(appNo, row.id);
  }
}
backfillApplicationNumbers();
function backfillFinanceFields(): void {
  db.exec('UPDATE finance_entries SET subtotal_inr = amount_inr WHERE (subtotal_inr IS NULL OR subtotal_inr <= 0) AND amount_inr > 0;');
  const missingInv = db
    .prepare("SELECT id, entry_date FROM finance_entries WHERE invoice_number IS NULL OR invoice_number = '' ORDER BY created_at ASC")
    .all() as Array<{ id: string; entry_date: string }>;
  missingInv.forEach((row, idx) => {
    const year = (row.entry_date || new Date().toISOString()).slice(0, 4);
    const inv = `DS-${year}-${String(idx + 1).padStart(4, '0')}`;
    db.prepare('UPDATE finance_entries SET invoice_number = ? WHERE id = ?').run(inv, row.id);
  });
}
backfillFinanceFields();

// One-time clean reset: remove legacy starter finance sample entries so finance starts strictly at ₹0
// and purge any finance permission overrides on non-CFO/CEO roles.
const financeZeroResetDone = db
  .prepare("SELECT value FROM vault_meta WHERE key = 'finance_zero_reset_v1'")
  .get() as { value: string } | undefined;
if (!financeZeroResetDone) {
  db.prepare("DELETE FROM finance_entries WHERE id IN ('fin_starter_targeto', 'fin_starter_infra')").run();
  db.prepare(
    "DELETE FROM role_permission_overrides WHERE permission_key LIKE 'finance.%' AND role_code NOT IN ('CEO', 'CFO')"
  ).run();
  db.prepare("INSERT OR REPLACE INTO vault_meta (key, value) VALUES ('finance_zero_reset_v1', '1')").run();
}

// One-time verified finance entry: Targeto domain (targeto.in) purchased on GoDaddy by CEO Anikat (27 Jul 2026)
const targetoDomainSeedDone = db
  .prepare("SELECT value FROM vault_meta WHERE key = 'fin_seed_targeto_domain_20260727'")
  .get() as { value: string } | undefined;
if (!targetoDomainSeedDone) {
  const existingTargetoEntry = db
    .prepare("SELECT id FROM finance_entries WHERE id = 'fin_targeto_domain_20260727'")
    .get() as { id: string } | undefined;
  if (!existingTargetoEntry) {
    const txTimestamp = '2026-07-27T12:42:00.000Z';
    const invNum = generateInvoiceNumber();
    const notesText = [
      'Domain: targeto.in (Targeto) purchased on GoDaddy by CEO Anikat.',
      'Total Paid: ₹116.82 (Base ₹99.00 + 18% GST ₹17.82 — CGST 9% ₹8.91 + SGST 9% ₹8.91).',
      "Status: Completed — Receiver's bank confirmed deposit of money to GoDaddy's bank account.",
      'Timestamp: 27 Jul 2026, 6:12 pm (Payment started, debited, sent to GoDaddy & completed at 6:12 pm).',
      'UPI Transaction ID: 657485076898',
      'Google Transaction ID: CICAgLjsu5idMg',
      'To: GoDaddy (••••bdpg@hdfcbank)',
      'From: ANIKAT (Jammu & Kashmir Bank 0656 · ••••it10@okaxis on Google Pay)',
      'Receipt Proof: /assets/aistudio/image_4b6743a1.png',
    ].join('\n');

    db.prepare(
      `INSERT INTO finance_entries (
        id, entry_type, title, category, party_name, amount_inr, subtotal_inr, gst_rate, gst_amount_inr,
        payment_status, payment_method, invoice_number, party_gstin, due_date, bank_account,
        paid_for, funding_source, project_name, party_contact, equity_or_terms, paid_by_name,
        round_stage, equity_percent, valuation_inr, capital_allocation,
        reference_code, entry_date, notes, created_by_id, created_by_name, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      'fin_targeto_domain_20260727',
      'expense',
      'Targeto Domain Purchase (targeto.in)',
      'Domain & Hosting',
      'GoDaddy',
      116.82,
      99,
      18,
      17.82,
      'paid',
      'Google Pay (UPI)',
      invNum,
      '',
      '2026-07-27',
      'Jammu & Kashmir Bank 0656 (••••it10@okaxis)',
      'Our Company',
      'CEO Personal Account (Jammu & Kashmir Bank 0656)',
      'Targeto (targeto.in)',
      '••••bdpg@hdfcbank',
      'Domain Registration · 18% GST Inclusive',
      'Anikat (CEO)',
      '',
      0,
      0,
      '',
      'UPI: 657485076898 | GPay: CICAgLjsu5idMg',
      '2026-07-27',
      notesText,
      'exec_ceo_anikat',
      'Anikat (CEO)',
      txTimestamp,
      txTimestamp
    );

    db.prepare(
      `INSERT OR IGNORE INTO audit_logs (
        id, actor_id, actor_name, actor_role, action, target_type, target_summary, ip_address, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      'audit_fin_targeto_domain_20260727',
      'exec_ceo_anikat',
      'Anikat',
      'CEO',
      'finance.created',
      'finance',
      'Targeto Domain Purchase (targeto.in) · ₹116.82 incl. 18% GST · GoDaddy · UPI 657485076898 · GPay CICAgLjsu5idMg',
      'verified-receipt',
      txTimestamp
    );

    const revRow = db.prepare("SELECT value FROM vault_meta WHERE key = 'vault_revision'").get() as
      | { value: string }
      | undefined;
    const nextRev = (Number(revRow?.value) || 0) + 1;
    db.prepare("INSERT OR REPLACE INTO vault_meta (key, value) VALUES ('vault_revision', ?)").run(String(nextRev));
    db.prepare("INSERT OR REPLACE INTO vault_meta (key, value) VALUES ('last_mutated_at', ?)").run(
      new Date().toISOString()
    );
  }
  db.prepare("INSERT OR REPLACE INTO vault_meta (key, value) VALUES ('fin_seed_targeto_domain_20260727', '1')").run();
}

function generateInvoiceNumber(): string {
  const year = new Date().getFullYear();
  const rows = db.prepare("SELECT invoice_number FROM finance_entries WHERE invoice_number LIKE ?").all(`DS-${year}-%`) as Array<{ invoice_number: string }>;
  let maxSeq = 0;
  for (const r of rows) {
    const parts = String(r.invoice_number || '').split('-');
    const n = Number(parts[2]);
    if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
  }
  return `DS-${year}-${String(maxSeq + 1).padStart(4, '0')}`;
}

// Live FX rates cache (real-world ECB/Frankfurter API with graceful fallback)
let cachedFx: {
  base: 'INR';
  rates: { USD: number; EUR: number; GBP: number };
  date: string;
  source: string;
  fetchedAt: number;
} | null = null;

async function getLiveFxRates() {
  const now = Date.now();
  if (cachedFx && now - cachedFx.fetchedAt < 30 * 60 * 1000) {
    return cachedFx;
  }
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const res = await fetch('https://api.frankfurter.app/latest?from=INR&to=USD,EUR,GBP', {
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (res.ok) {
      const data = (await res.json()) as {
        date?: string;
        rates?: { USD?: number; EUR?: number; GBP?: number };
      };
      if (data.rates?.USD && data.rates?.EUR && data.rates?.GBP) {
        cachedFx = {
          base: 'INR',
          rates: {
            USD: data.rates.USD,
            EUR: data.rates.EUR,
            GBP: data.rates.GBP,
          },
          date: data.date || new Date().toISOString().slice(0, 10),
          source: 'European Central Bank (Live)',
          fetchedAt: now,
        };
        return cachedFx;
      }
    }
  } catch {
    // Fall back gracefully if offline
  }
  return (
    cachedFx || {
      base: 'INR' as const,
      rates: { USD: 0.0119, EUR: 0.0111, GBP: 0.0094 },
      date: new Date().toISOString().slice(0, 10),
      source: 'Reference Rate',
      fetchedAt: now,
    }
  );
}

function hashPassword(password: string, supersededEnvPasscode?: string | null): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 }).toString('hex');
  if (supersededEnvPasscode !== undefined) {
    const envFp = supersededEnvPasscode ? sha256Hex(supersededEnvPasscode).slice(0, 32) : 'none';
    return `scrypt$${salt}$${derived}$v2:${envFp}`;
  }
  return `scrypt$${salt}$${derived}`;
}

function verifyPasswordHash(password: string, stored: string): boolean {
  const parts = stored.split('$');
  if ((parts.length !== 3 && parts.length !== 4) || parts[0] !== 'scrypt') return false;
  const [, salt, hexHash] = parts;
  if (!salt || !hexHash) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 });
    const storedBuf = Buffer.from(hexHash, 'hex');
    if (derived.length !== storedBuf.length) return false;
    return crypto.timingSafeEqual(derived, storedBuf);
  } catch {
    return false;
  }
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function timingSafeCompareStrings(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function getEnvPasscodeForRole(role: ExecutiveRoleCode): string | null {
  const envKey = ENV_PASSCODE_KEYS[role];
  if (!envKey) return null;
  const val = process.env[envKey];
  return typeof val === 'string' && val.trim().length > 0 ? val.trim() : null;
}

function isVaultRotationSupersedingEnv(storedHash: string, envPasscode: string): boolean {
  const parts = storedHash.split('$');
  if (parts.length !== 4 || parts[0] !== 'scrypt' || !parts[3].startsWith('v2:')) return false;
  const supersededFp = parts[3].slice(3);
  if (!supersededFp || supersededFp === 'none') return false;
  const currentEnvFp = sha256Hex(envPasscode).slice(0, 32);
  return timingSafeCompareStrings(supersededFp, currentEnvFp);
}

function verifyStaffAccountPassword(candidate: StaffAccountRow, password: string): boolean {
  if (candidate.status !== 'active') return false;
  const role = normalizeRoleCode(candidate.role_code);
  const envOverride = getEnvPasscodeForRole(role);
  const trimmed = password.trim();
  const candidatesToTest = trimmed.length > 0 && trimmed !== password ? [password, trimmed] : [password];

  if (envOverride !== null && !isVaultRotationSupersedingEnv(candidate.password_hash, envOverride)) {
    return candidatesToTest.some((pwd) => timingSafeCompareStrings(pwd, envOverride));
  }
  return candidatesToTest.some((pwd) => verifyPasswordHash(pwd, candidate.password_hash));
}

function clearLoginRateLimitsForStaff(username: string, role: ExecutiveRoleCode): void {
  const keysToMatch = new Set<string>([
    username.trim().toLowerCase(),
    role.toLowerCase(),
  ]);
  for (const mapKey of Array.from(loginAttempts.keys())) {
    const idx = mapKey.indexOf('::');
    const idPart = idx !== -1 ? mapKey.slice(idx + 2).toLowerCase() : mapKey.toLowerCase();
    if (keysToMatch.has(idPart)) {
      loginAttempts.delete(mapKey);
    }
  }
}

function isCeoCreatedRecord(createdBy: unknown): boolean {
  if (typeof createdBy !== 'string') return false;
  return /\(CEO\)\s*$/i.test(createdBy.trim());
}

function isStaffIdCeo(staffId: string): boolean {
  if (!staffId) return false;
  const row = db.prepare('SELECT role_code FROM staff_accounts WHERE id = ?').get(staffId) as
    | { role_code: string }
    | undefined;
  return Boolean(row && normalizeRoleCode(row.role_code) === 'CEO');
}

function allCoreEnvPasscodesConfigured(): boolean {
  return (['CEO', 'CFO', 'CTO', 'COO'] as ExecutiveRoleCode[]).every(
    (role) => getEnvPasscodeForRole(role) !== null
  );
}

function isVaultClaimed(): boolean {
  const row = db.prepare("SELECT value FROM vault_meta WHERE key = 'claimed'").get() as
    | { value: string }
    | undefined;
  return row?.value === '1';
}

function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.length > 0) {
    return fwd.split(',')[0].trim().slice(0, 64);
  }
  return (req.socket?.remoteAddress || 'unknown').slice(0, 64);
}

function cleanStr(val: unknown, maxLen: number): string {
  return typeof val === 'string' ? val.trim().slice(0, maxLen) : '';
}

function cleanSafeUrl(val: unknown): string {
  const raw = cleanStr(val, 300);
  if (!raw) return '';
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return '';
    return parsed.toString();
  } catch {
    return '';
  }
}

function cleanStringArray(val: unknown, maxItems = 20, maxLen = 40): string[] {
  if (Array.isArray(val)) {
    return val
      .map((item) => (typeof item === 'string' ? item.trim().slice(0, maxLen) : ''))
      .filter(Boolean)
      .slice(0, maxItems);
  }
  if (typeof val === 'string') {
    return val
      .split(',')
      .map((s) => s.trim().slice(0, maxLen))
      .filter(Boolean)
      .slice(0, maxItems);
  }
  return [];
}

function parseJsonArray(json: string): string[] {
  try {
    const parsed = JSON.parse(json);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function loadPermissionOverrides(): Map<ExecutiveRoleCode, Map<PermissionKey, boolean>> {
  const rows = db
    .prepare('SELECT role_code, permission_key, enabled FROM role_permission_overrides')
    .all() as Array<{ role_code: string; permission_key: string; enabled: number }>;

  const map = new Map<ExecutiveRoleCode, Map<PermissionKey, boolean>>();
  for (const r of rows) {
    const role = normalizeRoleCode(r.role_code);
    if (!map.has(role)) map.set(role, new Map());
    map.get(role)!.set(r.permission_key as PermissionKey, r.enabled === 1);
  }
  return map;
}

function getEffectivePermissionsForUser(user: StaffAccountRow): {
  role: ExecutiveRoleCode;
  perms: Set<PermissionKey>;
  list: PermissionKey[];
  restrictions: string[];
} {
  const role = normalizeRoleCode(user.role_code);
  const overrides = loadPermissionOverrides();
  const list = resolveEffectivePermissions(role, overrides);
  const perms = new Set<PermissionKey>(list);
  const restrictions = buildRestrictionsList(role, perms);
  return { role, perms, list, restrictions };
}

function toSafeStaff(row: StaffAccountRow, includeCompensation: boolean): SafeStaffAccount {
  const role = normalizeRoleCode(row.role_code);
  const safe: SafeStaffAccount = {
    id: row.id,
    username: row.username,
    fullName: row.full_name,
    roleCode: role,
    title: row.title,
    seniorityRank: ROLE_META[role].rank,
    isSeniorMost: role === 'CEO',
    isLeadership: ROLE_META[role].isLeadership,
    department: row.department,
    email: row.email,
    phone: row.phone,
    skills: parseJsonArray(row.skills_json),
    bio: row.bio,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    lastLoginAt: row.last_login_at,
  };
  if (includeCompensation) {
    safe.compensationNote = row.compensation_note;
  }
  return safe;
}

function writeAudit(
  actor: { id: string; name: string; role: string },
  action: string,
  targetType: string,
  targetSummary: string,
  ip: string
): void {
  const id = `aud_${crypto.randomUUID()}`;
  const createdAt = new Date().toISOString();
  const entry = {
    id,
    actor_id: actor.id.slice(0, 64),
    actor_name: actor.name.slice(0, 100),
    actor_role: actor.role.slice(0, 40),
    action: action.slice(0, 80),
    target_type: targetType.slice(0, 40),
    target_summary: targetSummary.slice(0, 240),
    ip_address: ip.slice(0, 64),
    created_at: createdAt,
  };
  db.prepare(
    `INSERT INTO audit_logs (id, actor_id, actor_name, actor_role, action, target_type, target_summary, ip_address, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    entry.id,
    entry.actor_id,
    entry.actor_name,
    entry.actor_role,
    entry.action,
    entry.target_type,
    entry.target_summary,
    entry.ip_address,
    entry.created_at
  );
  broadcastAdminEvent('audit:created', entry, (c) => AUDIT_AUTHORIZED_ROLES.has(c.roleCode));
}

function pushNotification(input: {
  targetRole?: string;
  targetUserId?: string;
  title: string;
  message: string;
  severity?: 'info' | 'success' | 'warning';
  createdBy?: string;
}): Record<string, unknown> {
  const id = `ntf_${crypto.randomUUID().slice(0, 12)}`;
  const targetRole = (input.targetRole || 'ALL').slice(0, 40);
  const targetUserId = (input.targetUserId || '').slice(0, 80);
  const title = input.title.slice(0, 120);
  const message = input.message.slice(0, 400);
  const severity = input.severity || 'info';
  const createdBy = (input.createdBy || 'System').slice(0, 80);
  const createdAt = new Date().toISOString();

  db.prepare(
    `INSERT INTO notifications (id, target_role, target_user_id, title, message, severity, is_read, created_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)`
  ).run(id, targetRole, targetUserId, title, message, severity, createdBy, createdAt);

  const created = {
    id,
    target_role: targetRole,
    target_user_id: targetUserId,
    title,
    message,
    severity,
    is_read: 0,
    created_by: createdBy,
    created_at: createdAt,
  };
  broadcastAdminEvent(
    'notification:created',
    created,
    (c) =>
      c.perms.has('notifications.view') &&
      (targetRole === 'ALL' || targetRole === c.roleCode || (targetUserId !== '' && targetUserId === c.userId))
  );
  return created;
}

function signSessionToken(userId: string): { token: string; jti: string; expiresAt: number } {
  const jti = crypto.randomUUID();
  const expiresAt = Date.now() + SESSION_TTL_MS;
  const payload = Buffer.from(JSON.stringify({ sub: userId, jti, exp: expiresAt })).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  activeSessions.set(jti, { userId, expiresAt });
  return { token: `${payload}.${sig}`, jti, expiresAt };
}

function verifySessionToken(token: string): { userId: string; jti: string } | null {
  const dot = token.indexOf('.');
  if (dot <= 0) return null;
  const payload = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  if (!payload || !sig) return null;

  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  if (!timingSafeCompareStrings(sig, expectedSig)) return null;

  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      sub?: string;
      jti?: string;
      exp?: number;
    };
    if (!decoded.sub || !decoded.jti || !decoded.exp) return null;
    if (Date.now() > decoded.exp) {
      activeSessions.delete(decoded.jti);
      return null;
    }
    const active = activeSessions.get(decoded.jti);
    if (!active || active.userId !== decoded.sub || Date.now() > active.expiresAt) return null;
    return { userId: decoded.sub, jti: decoded.jti };
  } catch {
    return null;
  }
}

function revokeUserSessions(userId: string): void {
  for (const [jti, session] of activeSessions.entries()) {
    if (session.userId === userId) activeSessions.delete(jti);
  }
  disconnectUserSockets(userId);
}

export function authenticateSessionTokenForWs(token: string): {
  userId: string;
  fullName: string;
  roleCode: ExecutiveRoleCode;
  perms: Set<PermissionKey>;
} | null {
  const verified = verifySessionToken(token);
  if (!verified) return null;
  const user = db.prepare('SELECT * FROM staff_accounts WHERE id = ?').get(verified.userId) as
    | StaffAccountRow
    | undefined;
  if (!user || user.status !== 'active') return null;
  const resolved = getEffectivePermissionsForUser(user);
  return {
    userId: user.id,
    fullName: user.full_name,
    roleCode: resolved.role,
    perms: resolved.perms,
  };
}

function getCoreLeadershipTemplates() {
  return [
    {
      id: 'exec_ceo_anikat',
      username: 'ceo',
      fullName: 'Anikat',
      roleCode: 'CEO' as ExecutiveRoleCode,
      title: 'Chief Executive Officer & Founder',
      seniorityRank: 1,
      department: 'Executive Leadership',
      email: 'developersstudios6@gmail.com',
      phone: '+91 70063 74040',
      skills: ['Executive Strategy', 'Product Vision', 'Leadership Governance', 'Targeto.in'],
      compensationNote: 'Founder & Executive Board',
      bio: 'Founder & CEO overseeing organization-wide governance, leadership appointments, major company approvals, and strategic product direction.',
    },
    {
      id: 'exec_cfo_akhil',
      username: 'cfo',
      fullName: 'Akhil',
      roleCode: 'CFO' as ExecutiveRoleCode,
      title: 'Chief Financial Officer',
      seniorityRank: 2,
      department: 'Finance & Compliance',
      email: 'developersstudios6@gmail.com',
      phone: '+91 70063 74040',
      skills: ['Financial Modeling', 'Revenue Operations', 'Budgeting', 'Audit & Compliance'],
      compensationNote: 'C-Suite Finance Lead',
      bio: 'Directing studio financial reports, budgets, Targeto revenue accounting, student fees, and audit compliance.',
    },
    {
      id: 'exec_cto_obaid',
      username: 'cto',
      fullName: 'Obaid Awan',
      roleCode: 'CTO' as ExecutiveRoleCode,
      title: 'Chief Technology Officer & Lead Developer',
      seniorityRank: 2,
      department: 'Engineering & Architecture',
      email: 'developersstudios6@gmail.com',
      phone: '+91 70063 74040',
      skills: ['Full-Stack Architecture', 'React & TypeScript', 'Three.js & Unity 3D', 'ESP32 / IoT', 'Security'],
      compensationNote: 'C-Suite Engineering Lead',
      bio: 'Leading core engineering architecture, Targeto.in micro-target systems, 3D WebGL/Unity builds, and technical teams.',
    },
    {
      id: 'exec_coo_suhaib',
      username: 'coo',
      fullName: 'Suhaib Awan',
      roleCode: 'COO' as ExecutiveRoleCode,
      title: 'Chief Operations Officer',
      seniorityRank: 2,
      department: 'Operations & Delivery',
      email: 'developersstudios6@gmail.com',
      phone: '+91 70063 74040',
      skills: ['Operations Management', 'Project Delivery', 'Client Onboarding', 'Student Success'],
      compensationNote: 'C-Suite Operations Lead',
      bio: 'Leading studio operations, client inquiry triage, cross-department project delivery, and Targeto student operations.',
    },
  ];
}

function seedEnterpriseStarterDataOnce(): void {
  const now = new Date().toISOString();
  const today = now.slice(0, 10);

  // Departments
  const deptCount = (db.prepare('SELECT COUNT(*) as c FROM departments').get() as { c: number }).c;
  if (deptCount === 0) {
    const stmt = db.prepare(
      `INSERT OR IGNORE INTO departments (id, name, head_name, head_role, description, budget_inr, goals, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const depts = [
      ['dept_exec', 'Executive Leadership', 'Anikat', 'CEO', 'Company vision, board governance, and final approvals.', 150000, 'Scale Targeto.in & agency partnerships across India.', now],
      ['dept_eng', 'Engineering & Architecture', 'Obaid Awan', 'CTO', 'Full-stack web apps, Unity/Three.js 3D games, mobile apps, AI, and ESP32 IoT.', 240000, 'Ship zero-downtime releases and expand 3D WebGL game demos.', now],
      ['dept_fin', 'Finance & Compliance', 'Akhil', 'CFO', 'Financial reporting, billing, Targeto subscription reconciliation, and payroll.', 90000, 'Maintain positive studio margin and transparent monthly ledgers.', now],
      ['dept_ops', 'Operations & Delivery', 'Suhaib Awan', 'COO', 'Client delivery sprints, Targeto student support, and vendor coordination.', 110000, 'Achieve 98%+ on-time project milestones and student retention.', now],
      ['dept_mkt', 'Marketing & Growth', 'CMO Seat', 'CMO', 'Brand growth, Instagram @DEVELOPERS_STUDIO6, SEO, and Targeto student acquisition.', 100000, 'Grow organic inquiries and Targeto Pro conversions.', now],
      ['dept_hr', 'Human Resources & Talent', 'HR Manager Seat', 'HR_MANAGER', 'Recruitment screening, interviews, onboarding invitations, and attendance culture.', 75000, 'Build a vetted multi-disciplinary studio team.', now],
      ['dept_des', 'Design & Creative', 'Design Lead', 'DESIGNER', 'UI/UX design systems, editorial brand identity, and 3D visual assets.', 65000, 'Elevate product craft across web, mobile, and games.', now],
    ];
    for (const d of depts) stmt.run(...d);
  }

  // Projects
  const projCount = (db.prepare('SELECT COUNT(*) as c FROM projects').get() as { c: number }).c;
  if (projCount === 0) {
    const stmt = db.prepare(
      `INSERT INTO projects (
        id, name, code, category, status, progress_percent, lead_id, lead_name, department,
        assigned_ids_json, due_date, summary, created_by, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    stmt.run(
      'proj_targeto',
      'Targeto.in — NEET & JEE Micro-Syllabus PWA',
      'DS-TGT-01',
      'EdTech & Web',
      'active',
      92,
      'exec_cto_obaid',
      'Obaid Awan',
      'Engineering & Architecture',
      JSON.stringify(['exec_ceo_anikat', 'exec_cto_obaid', 'exec_coo_suhaib']),
      '2026-12-30',
      'Flagship live EdTech platform serving 25,000+ students with 45-min focus blocks, spaced repetition, and NTA PYQ analytics.',
      'Anikat (CEO)',
      now,
      now
    );
    stmt.run(
      'proj_arcade3d',
      'Interactive 3D Browser Game Arcade',
      'DS-G3D-02',
      '3D Games',
      'active',
      85,
      'exec_cto_obaid',
      'Obaid Awan',
      'Engineering & Architecture',
      JSON.stringify(['exec_cto_obaid']),
      '2026-12-28',
      'Three.js PBR racing, space interceptor, and cyber runner showcase with real-time cloud leaderboards.',
      'Obaid Awan (CTO)',
      now,
      now
    );
    stmt.run(
      'proj_iot_hub',
      'ESP32 Smart Automation Telemetry Kit',
      'DS-IOT-03',
      'IoT Hardware',
      'planning',
      45,
      'exec_coo_suhaib',
      'Suhaib Awan',
      'Operations & Delivery',
      JSON.stringify(['exec_cto_obaid', 'exec_coo_suhaib']),
      '2027-01-20',
      'ESP32 microcontroller sensor array with real-time cloud relay control and mobile alerts.',
      'Suhaib Awan (COO)',
      now,
      now
    );
  }

  // Tasks
  const taskCount = (db.prepare('SELECT COUNT(*) as c FROM tasks').get() as { c: number }).c;
  if (taskCount === 0) {
    const stmt = db.prepare(
      `INSERT INTO tasks (
        id, project_id, project_name, title, description, task_type, priority, status,
        assignee_id, assignee_name, assignee_role, due_date, created_by, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    stmt.run(
      'tsk_01',
      'proj_targeto',
      'Targeto.in — NEET & JEE Micro-Syllabus PWA',
      'Optimize offline PWA sync for 15+ years PYQ bank',
      'Verify IndexedDB cache invalidation and delta sync under low-bandwidth 3G mobile networks.',
      'Engineering',
      'high',
      'in_progress',
      'exec_cto_obaid',
      'Obaid Awan',
      'CTO',
      today,
      'Anikat (CEO)',
      now,
      now
    );
    stmt.run(
      'tsk_02',
      'proj_targeto',
      'Targeto.in — NEET & JEE Micro-Syllabus PWA',
      'Q4 Targeto Pro subscription financial reconciliation',
      'Reconcile ₹149/mo Pro renewals and cloud hosting cost ratio for Q4 executive report.',
      'Finance',
      'normal',
      'review',
      'exec_cfo_akhil',
      'Akhil',
      'CFO',
      today,
      'Anikat (CEO)',
      now,
      now
    );
    stmt.run(
      'tsk_03',
      'proj_arcade3d',
      'Interactive 3D Browser Game Arcade',
      'Design promotional social cards for 3D Game Demos',
      'Prepare high-contrast editorial visuals for @DEVELOPERS_STUDIO6 Instagram campaign.',
      'Design',
      'normal',
      'todo',
      'exec_coo_suhaib',
      'Suhaib Awan',
      'COO',
      today,
      'Suhaib Awan (COO)',
      now,
      now
    );
  }

  // Marketing Campaigns
  const mktCount = (db.prepare('SELECT COUNT(*) as c FROM marketing_campaigns').get() as { c: number }).c;
  if (mktCount === 0) {
    const stmt = db.prepare(
      `INSERT INTO marketing_campaigns (
        id, name, channel, status, budget_inr, spent_inr, impressions, leads_generated, conversions,
        start_date, notes, updated_by, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    stmt.run(
      'mkt_01',
      'Targeto NEET 2026 Micro-Target Launch',
      'Instagram & YouTube Shorts',
      'active',
      25000,
      14200,
      148000,
      1840,
      312,
      today,
      'Driving student signups for 45-minute micro-syllabus daily planner.',
      'Executive Seed',
      now,
      now
    );
    stmt.run(
      'mkt_02',
      'DEVELOPERS STUDIOS Agency & 3D Game Showcase',
      'Instagram (@DEVELOPERS_STUDIO6) & SEO',
      'active',
      15000,
      6800,
      64500,
      215,
      19,
      today,
      'Inbound lead generation for custom web, 3D games, mobile apps, and IoT systems.',
      'Executive Seed',
      now,
      now
    );
  }

  // Finance starts cleanly at ₹0 — CFO & CEO add, edit, and delete all real-world entries directly.

  // Starter Student Record
  const stuCount = (db.prepare('SELECT COUNT(*) as c FROM student_records').get() as { c: number }).c;
  if (stuCount === 0) {
    db.prepare(
      `INSERT INTO student_records (
        id, full_name, email, phone, program, plan_tier, batch_or_school, city,
        skills_json, fee_paid_inr, fee_due_inr, status, progress_percent, mentor_name, notes, updated_by, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?, ?, ?)`
    ).run(
      'stu_starter_1',
      'Targeto Sample Student (Editable)',
      'student.sample@targeto.in',
      '+91 98000 00000',
      'Targeto NEET UG',
      'Targeto Pro',
      '2026 Dropper Batch',
      'Chandigarh, Punjab',
      JSON.stringify(['Biology Micro-Targets', 'Physics PYQs', '45-Min Deep Focus']),
      149,
      0,
      68,
      'Suhaib Awan',
      'Starter Targeto student profile — edit or replace anytime.',
      'Suhaib Awan (COO)',
      now,
      now
    );
  }

  // Starter Major Company Decision (CEO Approval Queue)
  const decCount = (db.prepare('SELECT COUNT(*) as c FROM company_decisions').get() as { c: number }).c;
  if (decCount === 0) {
    db.prepare(
      `INSERT INTO company_decisions (
        id, title, category, summary, requested_by_name, requested_by_role, status, ceo_remark, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, 'pending', '', ?)`
    ).run(
      'dec_starter_01',
      'Expand Q1 Engineering & Design Recruitment Cohort',
      'Hiring & Budget',
      'Proposal to onboard 2 React/Three.js Developers and 1 UI/UX Designer through the new Join Our Team pipeline.',
      'Suhaib Awan',
      'COO',
      now
    );
  }

  // Welcome Notification
  const ntfCount = (db.prepare('SELECT COUNT(*) as c FROM notifications').get() as { c: number }).c;
  if (ntfCount === 0) {
    pushNotification({
      targetRole: 'ALL',
      title: 'DEVELOPERS STUDIOS Enterprise RBAC Live',
      message:
        'Centralized 9-role permission system, Recruitment pipeline with CEO approval, Invitation onboarding, Projects/Tasks, Marketing Analytics, and Attendance are active.',
      severity: 'success',
      createdBy: 'System',
    });
  }
}

function ensureLeadershipProfilesForEnvMode(): void {
  if (!allCoreEnvPasscodesConfigured()) return;
  const countRow = db.prepare('SELECT COUNT(*) as c FROM staff_accounts').get() as { c: number };
  if (countRow.c > 0) {
    seedEnterpriseStarterDataOnce();
    return;
  }

  const now = new Date().toISOString();
  const coreLeaders = getCoreLeadershipTemplates();
  const stmt = db.prepare(
    `INSERT OR IGNORE INTO staff_accounts (
      id, username, full_name, role_code, title, seniority_rank, department,
      email, phone, skills_json, compensation_note, bio, status, password_hash, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?)`
  );

  for (const leader of coreLeaders) {
    const envPass = getEnvPasscodeForRole(leader.roleCode)!;
    stmt.run(
      leader.id,
      leader.username,
      leader.fullName,
      leader.roleCode,
      leader.title,
      leader.seniorityRank,
      leader.department,
      leader.email,
      leader.phone,
      JSON.stringify(leader.skills),
      leader.compensationNote,
      leader.bio,
      hashPassword(envPass),
      now,
      now
    );
  }
  db.prepare("INSERT OR REPLACE INTO vault_meta (key, value) VALUES ('claimed', '1')").run();
  seedEnterpriseStarterDataOnce();
}

function getSeniorMostExecutive(): SafeStaffAccount | null {
  const row = db
    .prepare(
      `SELECT * FROM staff_accounts WHERE status = 'active' ORDER BY seniority_rank ASC, created_at ASC LIMIT 1`
    )
    .get() as StaffAccountRow | undefined;
  return row ? toSafeStaff(row, false) : null;
}

// --- Centralized Auth & Permission Middleware ---
function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  const token = authHeader.slice(7).trim();
  const verified = verifySessionToken(token);
  if (!verified) {
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
    return;
  }

  const user = db.prepare('SELECT * FROM staff_accounts WHERE id = ?').get(verified.userId) as
    | StaffAccountRow
    | undefined;
  if (!user || user.status !== 'active') {
    activeSessions.delete(verified.jti);
    res.status(403).json({ error: 'Account is inactive or no longer authorized.' });
    return;
  }

  const resolved = getEffectivePermissionsForUser(user);
  req.execUser = user;
  req.execRole = resolved.role;
  req.execPerms = resolved.perms;
  req.execTokenJti = verified.jti;
  next();
}

function requireAnyPermission(...required: PermissionKey[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    const perms = req.execPerms;
    if (!perms || !required.some((p) => perms.has(p))) {
      res.status(403).json({
        error: `Access denied: your role (${req.execRole || 'UNKNOWN'}) does not have permission for this action.`,
      });
      return;
    }
    next();
  };
}

// Strict Finance Role Guard: ONLY CFO and CEO may view, add, edit, delete, or take notes on Finance
function requireFinanceRole(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  if (!req.execRole || !FINANCE_AUTHORIZED_ROLES.has(req.execRole)) {
    res.status(403).json({
      error: 'Access denied: Finance & Finance Notes are strictly restricted to the CFO and CEO only.',
    });
    return;
  }
  next();
}

// Secure resume validation (PDF, DOC, DOCX only; checks magic bytes + max 3 MB)
function validateAndStoreResume(input: {
  fileName?: unknown;
  base64?: unknown;
  mimeType?: unknown;
}): { fileName: string; storedName: string; mime: string } | null {
  const rawBase64 = cleanStr(input.base64, 5_000_000);
  if (!rawBase64) return null;

  const cleanedB64 = rawBase64.replace(/^data:[a-zA-Z0-9/+.-]+;base64,/, '');
  const buf = Buffer.from(cleanedB64, 'base64');
  if (buf.length === 0) return null;
  if (buf.length > 3 * 1024 * 1024) {
    throw new Error('Resume file must be under 3 MB.');
  }

  const originalName = cleanStr(input.fileName, 120).replace(/[^a-zA-Z0-9._ -]/g, '_') || 'resume.pdf';
  const ext = path.extname(originalName).toLowerCase();

  // Verify magic bytes strictly so HTML/scripts disguised as PDF cannot be uploaded
  const isPdf = buf.length >= 5 && buf.subarray(0, 5).toString('ascii') === '%PDF-';
  const isZipDocx =
    buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04;
  const isOleDoc =
    buf.length >= 4 && buf[0] === 0xd0 && buf[1] === 0xcf && buf[2] === 0x11 && buf[3] === 0xe0;

  let safeExt = '';
  let safeMime = '';
  if (isPdf && (ext === '.pdf' || !ext)) {
    safeExt = '.pdf';
    safeMime = 'application/pdf';
  } else if (isZipDocx && ext === '.docx') {
    safeExt = '.docx';
    safeMime = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  } else if (isOleDoc && ext === '.doc') {
    safeExt = '.doc';
    safeMime = 'application/msword';
  } else {
    throw new Error('Invalid resume file. Only verified PDF, DOC, or DOCX documents are allowed.');
  }

  const storedName = `res_${crypto.randomUUID()}${safeExt}`;
  const fullPath = path.resolve(RESUMES_DIR, storedName);
  if (!fullPath.startsWith(RESUMES_DIR + path.sep)) {
    throw new Error('Invalid resume storage path.');
  }
  fs.writeFileSync(fullPath, buf, { mode: 0o600 });

  return { fileName: originalName, storedName, mime: safeMime };
}

function checkPublicRateLimit(ip: string): boolean {
  const now = Date.now();
  const state = publicRateLimiter.get(ip);
  if (state && now < state.resetAt && state.count >= MAX_PUBLIC_SUBMISSIONS) {
    return false;
  }
  publicRateLimiter.set(ip, {
    count: state && now < state.resetAt ? state.count + 1 : 1,
    resetAt: state && now < state.resetAt ? state.resetAt : now + PUBLIC_WINDOW_MS,
  });
  return true;
}

// --- FIREBASE STUDIO ADMIN ID TOKEN VERIFICATION (RS256 PUBLIC X.509 CERTS, ZERO IAM REQUIRED) ---
const FIREBASE_ADMIN_EMAIL = 'developersstudios6@gmail.com';
let cachedFirebaseProjectId: string | null = null;
function getFirebaseProjectId(): string {
  if (cachedFirebaseProjectId) return cachedFirebaseProjectId;
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as { projectId?: string };
    cachedFirebaseProjectId = typeof parsed.projectId === 'string' ? parsed.projectId : '';
  } catch {
    cachedFirebaseProjectId = '';
  }
  return cachedFirebaseProjectId;
}

let cachedGoogleCerts: { certs: Record<string, string>; expiresAt: number } | null = null;
async function getGoogleSecureTokenCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (cachedGoogleCerts && now < cachedGoogleCerts.expiresAt) {
    return cachedGoogleCerts.certs;
  }
  const res = await fetch(
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com'
  );
  if (!res.ok) throw new Error('Unable to fetch Google token verification certificates.');
  const certs = (await res.json()) as Record<string, string>;
  const cc = res.headers.get('cache-control') || '';
  const maxAgeMatch = /max-age=(\d+)/i.exec(cc);
  const ttlSec = maxAgeMatch ? Math.min(21600, Math.max(300, Number(maxAgeMatch[1]))) : 3600;
  cachedGoogleCerts = { certs, expiresAt: now + ttlSec * 1000 };
  return certs;
}

export interface VerifiedFirebaseUser {
  uid: string;
  email: string;
  name: string;
  isStudioAdmin: boolean;
}

export async function verifyFirebaseUserToken(
  idToken: string | undefined
): Promise<VerifiedFirebaseUser | null> {
  if (!idToken || typeof idToken !== 'string') return null;
  const parts = idToken.trim().split('.');
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, sigB64] = parts;
  try {
    const header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8')) as {
      alg?: string;
      kid?: string;
    };
    if (header.alg !== 'RS256' || !header.kid) return null;

    const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      aud?: string;
      iss?: string;
      sub?: string;
      exp?: number;
      iat?: number;
      email?: string;
      email_verified?: boolean;
      name?: string;
    };

    const projectId = getFirebaseProjectId();
    const nowSec = Math.floor(Date.now() / 1000);
    if (!projectId || payload.aud !== projectId) return null;
    if (payload.iss !== `https://securetoken.google.com/${projectId}`) return null;
    if (!payload.sub || typeof payload.sub !== 'string') return null;
    if (typeof payload.exp !== 'number' || payload.exp <= nowSec) return null;
    if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) return null;
    if (payload.email_verified !== true) return null;
    if (typeof payload.email !== 'string' || !payload.email.includes('@')) return null;

    const certs = await getGoogleSecureTokenCerts();
    const certPem = certs[header.kid];
    if (!certPem) return null;

    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${headerB64}.${payloadB64}`);
    verifier.end();
    const signature = Buffer.from(sigB64, 'base64url');
    if (!verifier.verify(certPem, signature)) return null;

    const email = payload.email.toLowerCase();
    return {
      uid: payload.sub,
      email,
      name: typeof payload.name === 'string' ? payload.name.slice(0, 100) : '',
      isStudioAdmin: email === FIREBASE_ADMIN_EMAIL,
    };
  } catch {
    return null;
  }
}

export async function verifyFirebaseStudioAdminToken(
  idToken: string | undefined
): Promise<{ uid: string; email: string } | null> {
  const verified = await verifyFirebaseUserToken(idToken);
  if (!verified || !verified.isStudioAdmin) return null;
  return { uid: verified.uid, email: verified.email };
}

export function authenticateExecutiveBearer(authHeader: string | undefined): {
  user: StaffAccountRow;
  role: ExecutiveRoleCode;
  perms: Set<PermissionKey>;
} | null {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const rawToken = authHeader.slice(7).trim();
  const verified = rawToken ? verifySessionToken(rawToken) : null;
  if (!verified) return null;
  const userRow = db.prepare('SELECT * FROM staff_accounts WHERE id = ? AND status = ?').get(verified.userId, 'active') as
    | StaffAccountRow
    | undefined;
  if (!userRow) return null;
  const resolved = getEffectivePermissionsForUser(userRow);
  return { user: userRow, role: resolved.role, perms: resolved.perms };
}

export interface PublicTeamMember {
  id: string;
  fullName: string;
  roleCode: ExecutiveRoleCode;
  title: string;
  department: string;
  bio: string;
  skills: string[];
  seniorityRank: number;
}

export function getPublicLeadershipRoster(): PublicTeamMember[] {
  const rows = db
    .prepare(
      `SELECT id, full_name, role_code, title, department, bio, skills_json, seniority_rank
       FROM staff_accounts
       WHERE status = 'active'
       ORDER BY seniority_rank ASC, created_at ASC
       LIMIT 30`
    )
    .all() as Array<{
    id: string;
    full_name: string;
    role_code: string;
    title: string;
    department: string;
    bio: string;
    skills_json: string;
    seniority_rank: number;
  }>;

  return rows.map((r) => ({
    id: String(r.id),
    fullName: String(r.full_name || ''),
    roleCode: normalizeRoleCode(String(r.role_code || 'TEAM_MEMBER')),
    title: String(r.title || ''),
    department: String(r.department || ''),
    bio: String(r.bio || ''),
    skills: parseJsonArray(String(r.skills_json || '[]')).slice(0, 10),
    seniorityRank: Number(r.seniority_rank) || 4,
  }));
}

export const vaultDb = db;
export const pushExecutiveNotification = pushNotification;
export const writeExecutiveAudit = writeAudit;

function getVaultRevision(): number {
  const row = db.prepare("SELECT value FROM vault_meta WHERE key = 'vault_revision'").get() as
    | { value: string }
    | undefined;
  const n = row ? Number(row.value) : 0;
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

export function bumpVaultRevision(): number {
  const next = getVaultRevision() + 1;
  const now = new Date().toISOString();
  try {
    db.prepare("INSERT OR REPLACE INTO vault_meta (key, value) VALUES ('vault_revision', ?)").run(String(next));
    db.prepare("INSERT OR REPLACE INTO vault_meta (key, value) VALUES ('last_mutated_at', ?)").run(now);
    db.exec('PRAGMA wal_checkpoint(PASSIVE);');
  } catch {
    // non-fatal
  }
  broadcastAdminEvent('vault:changed', { revision: next, updatedAt: now }, () => true);
  return next;
}

const SYNCED_OPERATIONAL_TABLES = [
  'role_permission_overrides',
  'departments',
  'projects',
  'tasks',
  'company_decisions',
  'marketing_campaigns',
  'attendance_logs',
  'student_records',
  'studio_inquiries',
  'job_applications',
  'notifications',
  'audit_logs',
] as const;

type SyncedOperationalTable = (typeof SYNCED_OPERATIONAL_TABLES)[number];

function sanitizeDocId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned || `rec_${crypto.randomUUID().slice(0, 10)}`;
}

function exportVaultSnapshot() {
  const staffRows = db.prepare('SELECT * FROM staff_accounts ORDER BY seniority_rank ASC, created_at ASC').all() as unknown as StaffAccountRow[];
  const financeRows = db.prepare('SELECT * FROM finance_entries ORDER BY created_at DESC LIMIT 500').all() as Array<Record<string, unknown>>;
  const financeNoteRows = db.prepare('SELECT * FROM finance_notes ORDER BY updated_at DESC LIMIT 200').all() as Array<Record<string, unknown>>;

  const staff = staffRows.map((r) => ({
    id: sanitizeDocId(String(r.id)),
    username: String(r.username || '').slice(0, 60),
    full_name: String(r.full_name || '').slice(0, 120),
    role_code: String(r.role_code || 'TEAM_MEMBER').slice(0, 40),
    title: String(r.title || '').slice(0, 120),
    seniority_rank: Math.max(1, Math.min(20, Number(r.seniority_rank) || 4)),
    department: String(r.department || '').slice(0, 100),
    email: String(r.email || '').slice(0, 160),
    phone: String(r.phone || '').slice(0, 30),
    skills: parseJsonArray(String(r.skills_json || '[]')).slice(0, 50),
    compensation_note: String(r.compensation_note || '').slice(0, 200),
    bio: String(r.bio || '').slice(0, 500),
    status: r.status === 'inactive' ? 'inactive' : 'active',
    password_hash: String(r.password_hash || '').slice(0, 260),
    created_at: String(r.created_at || '').slice(0, 60),
    updated_at: String(r.updated_at || '').slice(0, 60),
    last_login_at: String(r.last_login_at || '').slice(0, 60),
  }));

  const finance = financeRows.map((r) => ({
    id: sanitizeDocId(String(r.id)),
    entry_type: String(r.entry_type || 'income'),
    title: String(r.title || '').slice(0, 140),
    category: String(r.category || '').slice(0, 100),
    party_name: String(r.party_name || '').slice(0, 140),
    amount_inr: Math.max(0, Number(r.amount_inr) || 0),
    subtotal_inr: Math.max(0, Number(r.subtotal_inr) || Number(r.amount_inr) || 0),
    gst_rate: Math.max(0, Math.min(100, Number(r.gst_rate) || 0)),
    gst_amount_inr: Math.max(0, Number(r.gst_amount_inr) || 0),
    payment_status: String(r.payment_status || 'paid'),
    payment_method: String(r.payment_method || 'UPI').slice(0, 80),
    invoice_number: String(r.invoice_number || '').slice(0, 60),
    party_gstin: String(r.party_gstin || '').slice(0, 40),
    due_date: String(r.due_date || '').slice(0, 40),
    bank_account: String(r.bank_account || '').slice(0, 100),
    paid_for: String(r.paid_for || 'Our Company').slice(0, 80),
    funding_source: String(r.funding_source || '').slice(0, 100),
    project_name: String(r.project_name || '').slice(0, 100),
    party_contact: String(r.party_contact || '').slice(0, 100),
    equity_or_terms: String(r.equity_or_terms || '').slice(0, 160),
    paid_by_name: String(r.paid_by_name || '').slice(0, 100),
    round_stage: String(r.round_stage || '').slice(0, 80),
    equity_percent: Math.max(0, Math.min(100, Number(r.equity_percent) || 0)),
    valuation_inr: Math.max(0, Number(r.valuation_inr) || 0),
    capital_allocation: String(r.capital_allocation || '').slice(0, 240),
    reference_code: String(r.reference_code || '').slice(0, 80),
    entry_date: String(r.entry_date || '').slice(0, 40),
    notes: String(r.notes || '').slice(0, 1000),
    created_by_id: String(r.created_by_id || '').slice(0, 80),
    created_by_name: String(r.created_by_name || '').slice(0, 120),
    created_at: String(r.created_at || '').slice(0, 60),
    updated_at: String(r.updated_at || '').slice(0, 60),
  }));

  const financeNotes = financeNoteRows.map((r) => ({
    id: sanitizeDocId(String(r.id)),
    title: String(r.title || '').slice(0, 140),
    category: String(r.category || 'General').slice(0, 80),
    content: String(r.content || '').slice(0, 3000),
    author_id: String(r.author_id || '').slice(0, 80),
    author_name: String(r.author_name || '').slice(0, 120),
    author_role: String(r.author_role || '').slice(0, 40),
    created_at: String(r.created_at || '').slice(0, 60),
    updated_at: String(r.updated_at || '').slice(0, 60),
  }));

  const records: Array<{ id: string; table: SyncedOperationalTable; record: Record<string, unknown> }> = [];
  const tableQueries: Array<{ table: SyncedOperationalTable; sql: string; idFn: (r: Record<string, unknown>) => string }> = [
    {
      table: 'role_permission_overrides',
      sql: 'SELECT * FROM role_permission_overrides',
      idFn: (r) => sanitizeDocId(`rpo_${String(r.role_code)}_${String(r.permission_key)}`),
    },
    { table: 'departments', sql: 'SELECT * FROM departments', idFn: (r) => sanitizeDocId(`dept_${String(r.id)}`) },
    { table: 'projects', sql: 'SELECT * FROM projects LIMIT 120', idFn: (r) => sanitizeDocId(`proj_${String(r.id)}`) },
    { table: 'tasks', sql: 'SELECT * FROM tasks LIMIT 250', idFn: (r) => sanitizeDocId(`task_${String(r.id)}`) },
    { table: 'company_decisions', sql: 'SELECT * FROM company_decisions LIMIT 120', idFn: (r) => sanitizeDocId(`dec_${String(r.id)}`) },
    { table: 'marketing_campaigns', sql: 'SELECT * FROM marketing_campaigns LIMIT 120', idFn: (r) => sanitizeDocId(`mkt_${String(r.id)}`) },
    { table: 'attendance_logs', sql: 'SELECT * FROM attendance_logs ORDER BY work_date DESC LIMIT 200', idFn: (r) => sanitizeDocId(`att_${String(r.id)}`) },
    { table: 'student_records', sql: 'SELECT * FROM student_records LIMIT 200', idFn: (r) => sanitizeDocId(`stu_${String(r.id)}`) },
    { table: 'studio_inquiries', sql: 'SELECT * FROM studio_inquiries ORDER BY created_at DESC LIMIT 200', idFn: (r) => sanitizeDocId(`inq_${String(r.id)}`) },
    { table: 'job_applications', sql: 'SELECT * FROM job_applications ORDER BY submitted_at DESC LIMIT 150', idFn: (r) => sanitizeDocId(`app_${String(r.id)}`) },
    { table: 'notifications', sql: 'SELECT * FROM notifications ORDER BY created_at DESC LIMIT 100', idFn: (r) => sanitizeDocId(`ntf_${String(r.id)}`) },
    { table: 'audit_logs', sql: 'SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 150', idFn: (r) => sanitizeDocId(`aud_${String(r.id)}`) },
  ];

  for (const tq of tableQueries) {
    const rows = db.prepare(tq.sql).all() as Array<Record<string, unknown>>;
    for (const row of rows) {
      const cleanRecord: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(row)) {
        if (k === 'skills_json' || k === 'assigned_ids_json') {
          cleanRecord[k === 'skills_json' ? 'skills' : 'assignedIds'] = parseJsonArray(String(v || '[]'));
        } else if (v === null || v === undefined) {
          cleanRecord[k] = '';
        } else if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
          cleanRecord[k] = v;
        }
      }
      records.push({
        id: tq.idFn(row),
        table: tq.table,
        record: cleanRecord,
      });
    }
  }

  return {
    meta: {
      claimed: isVaultClaimed(),
      vaultRevision: getVaultRevision(),
      staffCount: staff.length,
      financeCount: finance.length,
    },
    staff,
    finance,
    financeNotes,
    records,
  };
}

export function createAdminVaultRouter(): express.Router {
  const router = express.Router();

  ensureLeadershipProfilesForEnvMode();
  if (isVaultClaimed()) {
    seedEnterpriseStarterDataOnce();
  }

  // Automatically bump revision & broadcast vault:changed on any successful mutation
  router.use((req, res, next) => {
    if (
      ['POST', 'PATCH', 'PUT', 'DELETE'].includes(req.method) &&
      !req.path.startsWith('/login') &&
      !req.path.startsWith('/logout') &&
      !req.path.startsWith('/vault/')
    ) {
      res.on('finish', () => {
        if (res.statusCode >= 200 && res.statusCode < 400) {
          bumpVaultRevision();
        }
      });
    }
    next();
  });

  // --- PUBLIC STATUS, BOOTSTRAP, LOGIN, APPLICATIONS & INVITE REGISTRATION ---
  router.get('/status', (_req, res) => {
    ensureLeadershipProfilesForEnvMode();
    const claimed = isVaultClaimed();
    const staffCount = (
      db.prepare("SELECT COUNT(*) as c FROM staff_accounts WHERE status = 'active'").get() as { c: number }
    ).c;

    res.json({
      initialized: claimed && staffCount > 0,
      envOverrides: {
        CEO: getEnvPasscodeForRole('CEO') !== null,
        CFO: getEnvPasscodeForRole('CFO') !== null,
        CTO: getEnvPasscodeForRole('CTO') !== null,
        COO: getEnvPasscodeForRole('COO') !== null,
      },
      activeExecutiveCount: staffCount,
      vaultRevision: getVaultRevision(),
    });
  });

  // --- DURABLE FIRESTORE CLOUD VAULT EXPORT & HYDRATE ---
  router.get('/vault/export', async (req, res) => {
    const firebaseToken = typeof req.headers['x-firebase-id-token'] === 'string' ? req.headers['x-firebase-id-token'] : undefined;
    const fbAdmin = await verifyFirebaseStudioAdminToken(firebaseToken);

    let authorized = Boolean(fbAdmin);
    if (!authorized) {
      const authHeader = typeof req.headers.authorization === 'string' ? req.headers.authorization : '';
      const rawToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      const verified = rawToken ? verifySessionToken(rawToken) : null;
      if (verified) {
        const userRow = db.prepare('SELECT * FROM staff_accounts WHERE id = ? AND status = ?').get(verified.userId, 'active') as
          | StaffAccountRow
          | undefined;
        if (userRow && AUDIT_AUTHORIZED_ROLES.has(normalizeRoleCode(userRow.role_code))) {
          authorized = true;
        }
      }
    }

    if (!authorized) {
      res.status(403).json({ error: 'Cloud Vault export requires verified Studio Admin or Executive session.' });
      return;
    }

    res.json(exportVaultSnapshot());
  });

  router.post('/vault/hydrate', async (req, res) => {
    const firebaseToken = typeof req.headers['x-firebase-id-token'] === 'string' ? req.headers['x-firebase-id-token'] : undefined;
    const fbAdmin = await verifyFirebaseStudioAdminToken(firebaseToken);

    let isExecLeader = false;
    const authHeader = typeof req.headers.authorization === 'string' ? req.headers.authorization : '';
    const rawToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const verified = rawToken ? verifySessionToken(rawToken) : null;
    if (verified) {
      const userRow = db.prepare('SELECT * FROM staff_accounts WHERE id = ? AND status = ?').get(verified.userId, 'active') as
        | StaffAccountRow
        | undefined;
      if (userRow && FINANCE_AUTHORIZED_ROLES.has(normalizeRoleCode(userRow.role_code))) {
        isExecLeader = true;
      }
    }

    if (!fbAdmin && !isExecLeader) {
      res.status(403).json({ error: 'Cloud Vault restore requires verified Studio Admin (Google) or CEO/CFO session.' });
      return;
    }

    const force = Boolean(req.body?.force);
    const alreadyClaimed = isVaultClaimed();
    if (alreadyClaimed && !force) {
      res.json({
        restored: false,
        reason: 'already_initialized',
        vaultRevision: getVaultRevision(),
      });
      return;
    }

    const staffList = Array.isArray(req.body?.staff) ? (req.body.staff as Array<Record<string, unknown>>) : [];
    const financeList = Array.isArray(req.body?.finance) ? (req.body.finance as Array<Record<string, unknown>>) : [];
    const notesList = Array.isArray(req.body?.financeNotes) ? (req.body.financeNotes as Array<Record<string, unknown>>) : [];
    const recordsList = Array.isArray(req.body?.records) ? (req.body.records as Array<Record<string, unknown>>) : [];
    const incomingRevision = Math.max(1, Math.round(Number(req.body?.meta?.vaultRevision) || 1));

    if (staffList.length === 0) {
      res.status(400).json({ error: 'Cloud backup contains no executive staff accounts to restore.' });
      return;
    }

    try {
      db.exec('BEGIN IMMEDIATE');

      // Clear & restore core tables cleanly from cloud source of truth
      db.exec('DELETE FROM staff_accounts;');
      db.exec('DELETE FROM finance_entries;');
      db.exec('DELETE FROM finance_notes;');
      db.exec('DELETE FROM role_permission_overrides;');
      db.exec('DELETE FROM departments;');
      db.exec('DELETE FROM projects;');
      db.exec('DELETE FROM tasks;');
      db.exec('DELETE FROM company_decisions;');
      db.exec('DELETE FROM marketing_campaigns;');
      db.exec('DELETE FROM attendance_logs;');
      db.exec('DELETE FROM student_records;');
      db.exec('DELETE FROM studio_inquiries;');
      db.exec('DELETE FROM job_applications;');
      db.exec('DELETE FROM notifications;');
      db.exec('DELETE FROM audit_logs;');

      const staffStmt = db.prepare(
        `INSERT OR REPLACE INTO staff_accounts (
          id, username, full_name, role_code, title, seniority_rank, department,
          email, phone, skills_json, compensation_note, bio, status, password_hash,
          created_at, updated_at, last_login_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      for (const s of staffList) {
        const id = cleanStr(s.id, 80);
        const username = cleanStr(s.username, 60);
        const passwordHash = typeof s.password_hash === 'string' ? s.password_hash.slice(0, 260) : '';
        if (!id || !username || passwordHash.length < 10) continue;
        const skillsArr = Array.isArray(s.skills)
          ? s.skills.filter((x): x is string => typeof x === 'string').slice(0, 50)
          : [];
        staffStmt.run(
          id,
          username,
          cleanStr(s.full_name, 120) || username,
          normalizeRoleCode(cleanStr(s.role_code, 40)),
          cleanStr(s.title, 120),
          Math.max(1, Math.min(20, Number(s.seniority_rank) || 4)),
          cleanStr(s.department, 100),
          cleanStr(s.email, 160),
          cleanStr(s.phone, 30),
          JSON.stringify(skillsArr),
          cleanStr(s.compensation_note, 200),
          cleanStr(s.bio, 500),
          s.status === 'inactive' ? 'inactive' : 'active',
          passwordHash,
          cleanStr(s.created_at, 60) || new Date().toISOString(),
          cleanStr(s.updated_at, 60) || new Date().toISOString(),
          cleanStr(s.last_login_at, 60) || null
        );
      }

      const finStmt = db.prepare(
        `INSERT OR REPLACE INTO finance_entries (
          id, entry_type, title, category, party_name, amount_inr, subtotal_inr, gst_rate, gst_amount_inr,
          payment_status, payment_method, invoice_number, party_gstin, due_date, bank_account,
          paid_for, funding_source, project_name, party_contact, equity_or_terms, paid_by_name,
          round_stage, equity_percent, valuation_inr, capital_allocation,
          reference_code, entry_date, notes, created_by_id, created_by_name, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      for (const f of financeList) {
        const id = cleanStr(f.id, 80);
        if (!id) continue;
        finStmt.run(
          id,
          cleanStr(f.entry_type, 30) || 'income',
          cleanStr(f.title, 140),
          cleanStr(f.category, 100),
          cleanStr(f.party_name, 140),
          Math.max(0, Number(f.amount_inr) || 0),
          Math.max(0, Number(f.subtotal_inr) || Number(f.amount_inr) || 0),
          Math.max(0, Math.min(100, Number(f.gst_rate) || 0)),
          Math.max(0, Number(f.gst_amount_inr) || 0),
          cleanStr(f.payment_status, 20) || 'paid',
          cleanStr(f.payment_method, 80) || 'UPI',
          cleanStr(f.invoice_number, 60),
          cleanStr(f.party_gstin, 40),
          cleanStr(f.due_date, 40),
          cleanStr(f.bank_account, 100),
          cleanStr(f.paid_for, 80) || 'Our Company',
          cleanStr(f.funding_source, 100),
          cleanStr(f.project_name, 100),
          cleanStr(f.party_contact, 100),
          cleanStr(f.equity_or_terms, 160),
          cleanStr(f.paid_by_name, 100),
          cleanStr(f.round_stage, 80),
          Math.max(0, Math.min(100, Number(f.equity_percent) || 0)),
          Math.max(0, Number(f.valuation_inr) || 0),
          cleanStr(f.capital_allocation, 240),
          cleanStr(f.reference_code, 80),
          cleanStr(f.entry_date, 40),
          cleanStr(f.notes, 1000),
          cleanStr(f.created_by_id, 80),
          cleanStr(f.created_by_name, 120),
          cleanStr(f.created_at, 60) || new Date().toISOString(),
          cleanStr(f.updated_at, 60) || new Date().toISOString()
        );
      }

      const noteStmt = db.prepare(
        `INSERT OR REPLACE INTO finance_notes (
          id, title, category, content, author_id, author_name, author_role, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      for (const n of notesList) {
        const id = cleanStr(n.id, 80);
        if (!id) continue;
        noteStmt.run(
          id,
          cleanStr(n.title, 140),
          cleanStr(n.category, 80) || 'General',
          cleanStr(n.content, 3000),
          cleanStr(n.author_id, 80),
          cleanStr(n.author_name, 120),
          cleanStr(n.author_role, 40),
          cleanStr(n.created_at, 60) || new Date().toISOString(),
          cleanStr(n.updated_at, 60) || new Date().toISOString()
        );
      }

      for (const item of recordsList) {
        const tbl = String(item.table || '');
        const rec = (item.record && typeof item.record === 'object' ? item.record : {}) as Record<string, unknown>;
        if (tbl === 'role_permission_overrides') {
          db.prepare(
            `INSERT OR REPLACE INTO role_permission_overrides (role_code, permission_key, enabled, updated_by, updated_at)
             VALUES (?, ?, ?, ?, ?)`
          ).run(
            cleanStr(rec.role_code, 40),
            cleanStr(rec.permission_key, 80),
            Number(rec.enabled) ? 1 : 0,
            cleanStr(rec.updated_by, 100),
            cleanStr(rec.updated_at, 60)
          );
        } else if (tbl === 'departments') {
          db.prepare(
            `INSERT OR REPLACE INTO departments (id, name, head_name, head_role, description, budget_inr, goals, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
          ).run(
            cleanStr(rec.id, 80),
            cleanStr(rec.name, 100),
            cleanStr(rec.head_name, 100),
            cleanStr(rec.head_role, 40),
            cleanStr(rec.description, 400),
            Number(rec.budget_inr) || 0,
            cleanStr(rec.goals, 400),
            cleanStr(rec.updated_at, 60)
          );
        } else if (tbl === 'projects') {
          const assignedIds = Array.isArray(rec.assignedIds) ? rec.assignedIds : [];
          db.prepare(
            `INSERT OR REPLACE INTO projects (
              id, name, code, category, status, progress_percent, lead_id, lead_name, department,
              assigned_ids_json, due_date, summary, created_by, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          ).run(
            cleanStr(rec.id, 80),
            cleanStr(rec.name, 140),
            cleanStr(rec.code, 40),
            cleanStr(rec.category, 60),
            cleanStr(rec.status, 30),
            Number(rec.progress_percent) || 0,
            cleanStr(rec.lead_id, 80),
            cleanStr(rec.lead_name, 100),
            cleanStr(rec.department, 100),
            JSON.stringify(assignedIds),
            cleanStr(rec.due_date, 30),
            cleanStr(rec.summary, 600),
            cleanStr(rec.created_by, 100),
            cleanStr(rec.created_at, 60),
            cleanStr(rec.updated_at, 60)
          );
        } else if (tbl === 'tasks') {
          db.prepare(
            `INSERT OR REPLACE INTO tasks (
              id, project_id, project_name, title, description, task_type, priority, status,
              assignee_id, assignee_name, assignee_role, due_date, created_by, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          ).run(
            cleanStr(rec.id, 80),
            cleanStr(rec.project_id, 80),
            cleanStr(rec.project_name, 140),
            cleanStr(rec.title, 160),
            cleanStr(rec.description, 800),
            cleanStr(rec.task_type, 60),
            cleanStr(rec.priority, 30),
            cleanStr(rec.status, 30),
            cleanStr(rec.assignee_id, 80),
            cleanStr(rec.assignee_name, 100),
            cleanStr(rec.assignee_role, 40),
            cleanStr(rec.due_date, 30),
            cleanStr(rec.created_by, 100),
            cleanStr(rec.created_at, 60),
            cleanStr(rec.updated_at, 60)
          );
        } else if (tbl === 'company_decisions') {
          db.prepare(
            `INSERT OR REPLACE INTO company_decisions (
              id, title, category, summary, requested_by_name, requested_by_role, status, ceo_remark, decided_at, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          ).run(
            cleanStr(rec.id, 80),
            cleanStr(rec.title, 160),
            cleanStr(rec.category, 60),
            cleanStr(rec.summary, 1000),
            cleanStr(rec.requested_by_name, 100),
            cleanStr(rec.requested_by_role, 40),
            cleanStr(rec.status, 30),
            cleanStr(rec.ceo_remark, 500),
            cleanStr(rec.decided_at, 60) || null,
            cleanStr(rec.created_at, 60)
          );
        } else if (tbl === 'marketing_campaigns') {
          db.prepare(
            `INSERT OR REPLACE INTO marketing_campaigns (
              id, name, channel, status, budget_inr, spent_inr, impressions, leads_generated, conversions,
              start_date, notes, updated_by, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          ).run(
            cleanStr(rec.id, 80),
            cleanStr(rec.name, 140),
            cleanStr(rec.channel, 80),
            cleanStr(rec.status, 30),
            Number(rec.budget_inr) || 0,
            Number(rec.spent_inr) || 0,
            Number(rec.impressions) || 0,
            Number(rec.leads_generated) || 0,
            Number(rec.conversions) || 0,
            cleanStr(rec.start_date, 30),
            cleanStr(rec.notes, 600),
            cleanStr(rec.updated_by, 100),
            cleanStr(rec.created_at, 60),
            cleanStr(rec.updated_at, 60)
          );
        } else if (tbl === 'attendance_logs') {
          db.prepare(
            `INSERT OR REPLACE INTO attendance_logs (
              id, staff_id, staff_name, staff_role, work_date, check_in_at, check_out_at, status, note, updated_by
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          ).run(
            cleanStr(rec.id, 80),
            cleanStr(rec.staff_id, 80),
            cleanStr(rec.staff_name, 100),
            cleanStr(rec.staff_role, 40),
            cleanStr(rec.work_date, 30),
            cleanStr(rec.check_in_at, 60) || null,
            cleanStr(rec.check_out_at, 60) || null,
            cleanStr(rec.status, 30),
            cleanStr(rec.note, 400),
            cleanStr(rec.updated_by, 100)
          );
        } else if (tbl === 'student_records') {
          const skillsArr = Array.isArray(rec.skills) ? rec.skills : [];
          db.prepare(
            `INSERT OR REPLACE INTO student_records (
              id, full_name, email, phone, program, plan_tier, batch_or_school, city, skills_json,
              fee_paid_inr, fee_due_inr, status, progress_percent, mentor_name, notes, updated_by, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          ).run(
            cleanStr(rec.id, 80),
            cleanStr(rec.full_name, 120),
            cleanStr(rec.email, 160),
            cleanStr(rec.phone, 30),
            cleanStr(rec.program, 100),
            cleanStr(rec.plan_tier, 60),
            cleanStr(rec.batch_or_school, 120),
            cleanStr(rec.city, 80),
            JSON.stringify(skillsArr),
            Number(rec.fee_paid_inr) || 0,
            Number(rec.fee_due_inr) || 0,
            cleanStr(rec.status, 30) || 'active',
            Number(rec.progress_percent) || 0,
            cleanStr(rec.mentor_name, 100),
            cleanStr(rec.notes, 600),
            cleanStr(rec.updated_by, 100),
            cleanStr(rec.created_at, 60),
            cleanStr(rec.updated_at, 60)
          );
        } else if (tbl === 'studio_inquiries') {
          db.prepare(
            `INSERT OR REPLACE INTO studio_inquiries (
              id, user_id, full_name, email, phone, service_type, budget, description, status, priority,
              assigned_to_id, assigned_to_name, assigned_to_role, escalated_to_senior,
              senior_status, senior_remark, internal_notes, client_note, reviewed_by_senior_at, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          ).run(
            cleanStr(rec.id, 80),
            cleanStr(rec.user_id, 128),
            cleanStr(rec.full_name, 120),
            cleanStr(rec.email, 160),
            cleanStr(rec.phone, 30),
            cleanStr(rec.service_type, 80),
            cleanStr(rec.budget, 80),
            cleanStr(rec.description, 2000),
            cleanStr(rec.status, 30) || 'new',
            cleanStr(rec.priority, 30) || 'normal',
            cleanStr(rec.assigned_to_id, 80),
            cleanStr(rec.assigned_to_name, 100),
            cleanStr(rec.assigned_to_role, 40),
            Number(rec.escalated_to_senior) ? 1 : 0,
            cleanStr(rec.senior_status, 30) || 'pending',
            cleanStr(rec.senior_remark, 500),
            cleanStr(rec.internal_notes, 1000),
            cleanStr(rec.client_note, 500),
            cleanStr(rec.reviewed_by_senior_at, 60) || null,
            cleanStr(rec.created_at, 60),
            cleanStr(rec.updated_at, 60)
          );
        } else if (tbl === 'job_applications') {
          const skillsArr = Array.isArray(rec.skills) ? rec.skills : [];
          const submittedAtVal = cleanStr(rec.submitted_at, 60) || new Date().toISOString();
          const appNoVal =
            cleanStr(rec.application_number, 40) || generateApplicationNumber(submittedAtVal);
          db.prepare(
            `INSERT OR REPLACE INTO job_applications (
              id, application_number, full_name, phone, email, applying_position, skills_json, experience_level,
              portfolio_url, resume_file_name, resume_stored_name, resume_mime, why_join,
              status, hr_notes, interview_date, recommended_role, ceo_decision_note,
              approved_by_ceo_at, account_activated, submitted_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          ).run(
            cleanStr(rec.id, 80),
            appNoVal,
            cleanStr(rec.full_name, 120),
            cleanStr(rec.phone, 30),
            cleanStr(rec.email, 160),
            cleanStr(rec.applying_position, 100),
            JSON.stringify(skillsArr),
            cleanStr(rec.experience_level, 60),
            cleanStr(rec.portfolio_url, 300),
            cleanStr(rec.resume_file_name, 160),
            cleanStr(rec.resume_stored_name, 160),
            cleanStr(rec.resume_mime, 80),
            cleanStr(rec.why_join, 2000),
            cleanStr(rec.status, 30) || 'pending',
            cleanStr(rec.hr_notes, 1000),
            cleanStr(rec.interview_date, 40),
            cleanStr(rec.recommended_role, 40) || 'TEAM_MEMBER',
            cleanStr(rec.ceo_decision_note, 600),
            cleanStr(rec.approved_by_ceo_at, 60) || null,
            Number(rec.account_activated) ? 1 : 0,
            submittedAtVal,
            cleanStr(rec.updated_at, 60) || submittedAtVal
          );
        } else if (tbl === 'notifications') {
          db.prepare(
            `INSERT OR REPLACE INTO notifications (
              id, target_role, target_user_id, title, message, severity, is_read, created_by, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
          ).run(
            cleanStr(rec.id, 80),
            cleanStr(rec.target_role, 40) || 'ALL',
            cleanStr(rec.target_user_id, 80),
            cleanStr(rec.title, 140),
            cleanStr(rec.message, 500),
            cleanStr(rec.severity, 20) || 'info',
            Number(rec.is_read) ? 1 : 0,
            cleanStr(rec.created_by, 100),
            cleanStr(rec.created_at, 60)
          );
        } else if (tbl === 'audit_logs') {
          db.prepare(
            `INSERT OR REPLACE INTO audit_logs (
              id, actor_id, actor_name, actor_role, action, target_type, target_summary, ip_address, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
          ).run(
            cleanStr(rec.id, 80),
            cleanStr(rec.actor_id, 80),
            cleanStr(rec.actor_name, 100),
            cleanStr(rec.actor_role, 40),
            cleanStr(rec.action, 80),
            cleanStr(rec.target_type, 40),
            cleanStr(rec.target_summary, 240),
            cleanStr(rec.ip_address, 64),
            cleanStr(rec.created_at, 60)
          );
        }
      }

      db.prepare("INSERT OR REPLACE INTO vault_meta (key, value) VALUES ('claimed', '1')").run();
      db.prepare("INSERT OR REPLACE INTO vault_meta (key, value) VALUES ('seeded_v2', '1')").run();
      db.prepare("INSERT OR REPLACE INTO vault_meta (key, value) VALUES ('finance_zero_reset_v1', '1')").run();
      db.prepare("INSERT OR REPLACE INTO vault_meta (key, value) VALUES ('fin_seed_targeto_domain_20260727', '1')").run();
      db.prepare("INSERT OR REPLACE INTO vault_meta (key, value) VALUES ('vault_revision', ?)").run(String(incomingRevision));
      db.exec('COMMIT');
      db.exec('PRAGMA wal_checkpoint(TRUNCATE);');

      res.json({
        restored: true,
        staffCount: staffList.length,
        financeCount: financeList.length,
        vaultRevision: incomingRevision,
      });
    } catch (err) {
      try {
        db.exec('ROLLBACK');
      } catch {
        // ignore
      }
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to hydrate vault from cloud backup.' });
    }
  });

  router.post('/bootstrap', (req, res) => {
    ensureLeadershipProfilesForEnvMode();
    if (isVaultClaimed()) {
      res.status(403).json({ error: 'Admin Vault is already initialized. Please sign in.' });
      return;
    }

    const cleanUser = (val: unknown, fallback: string) => {
      const cleaned = cleanStr(val, 40).toLowerCase().replace(/[^a-z0-9._-]/g, '');
      return cleaned.length >= 2 ? cleaned : fallback;
    };
    const usernames: Record<'CEO' | 'CFO' | 'CTO' | 'COO', string> = {
      CEO: cleanUser(req.body?.ceoUsername, 'ceo'),
      CFO: cleanUser(req.body?.cfoUsername, 'cfo'),
      CTO: cleanUser(req.body?.ctoUsername, 'cto'),
      COO: cleanUser(req.body?.cooUsername, 'coo'),
    };
    if (new Set(Object.values(usernames)).size < 4) {
      res.status(400).json({ error: 'CEO, CFO, CTO, and COO must each have a unique username.' });
      return;
    }

    const passwords: Record<'CEO' | 'CFO' | 'CTO' | 'COO', string> = {
      CEO: getEnvPasscodeForRole('CEO') || cleanStr(req.body?.ceoPassword, 128),
      CFO: getEnvPasscodeForRole('CFO') || cleanStr(req.body?.cfoPassword, 128),
      CTO: getEnvPasscodeForRole('CTO') || cleanStr(req.body?.ctoPassword, 128),
      COO: getEnvPasscodeForRole('COO') || cleanStr(req.body?.cooPassword, 128),
    };
    for (const [role, pwd] of Object.entries(passwords)) {
      if (pwd.length < 8) {
        res.status(400).json({ error: `${role} password must be at least 8 characters.` });
        return;
      }
    }
    if (new Set(Object.values(passwords)).size < 4) {
      res.status(400).json({ error: 'Each leadership role must have a completely different password.' });
      return;
    }

    const now = new Date().toISOString();
    try {
      db.exec('BEGIN IMMEDIATE');
      if (isVaultClaimed()) {
        db.exec('ROLLBACK');
        res.status(403).json({ error: 'Admin Vault already initialized.' });
        return;
      }

      const stmt = db.prepare(
        `INSERT INTO staff_accounts (
          id, username, full_name, role_code, title, seniority_rank, department,
          email, phone, skills_json, compensation_note, bio, status, password_hash, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?)`
      );
      for (const leader of getCoreLeadershipTemplates()) {
        const key = leader.roleCode as 'CEO' | 'CFO' | 'CTO' | 'COO';
        stmt.run(
          leader.id,
          usernames[key],
          leader.fullName,
          leader.roleCode,
          leader.title,
          leader.seniorityRank,
          leader.department,
          leader.email,
          leader.phone,
          JSON.stringify(leader.skills),
          leader.compensationNote,
          leader.bio,
          hashPassword(passwords[key]),
          now,
          now
        );
      }
      db.prepare("INSERT OR REPLACE INTO vault_meta (key, value) VALUES ('claimed', '1')").run();
      seedEnterpriseStarterDataOnce();
      db.exec('COMMIT');

      writeAudit(
        { id: 'exec_ceo_anikat', name: 'Anikat', role: 'CEO' },
        'VAULT_INITIALIZED',
        'security',
        'Admin Vault initialized with unique salted passwords for leadership.',
        getClientIp(req)
      );

      res.status(201).json({ ok: true, message: 'Admin Vault secured! Sign in with your username and password.' });
    } catch (err) {
      try {
        db.exec('ROLLBACK');
      } catch {
        // ignore
      }
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to initialize vault.' });
    }
  });

  router.post('/login', (req, res) => {
    ensureLeadershipProfilesForEnvMode();
    if (!isVaultClaimed()) {
      res.status(409).json({ error: 'Admin Vault has not been initialized yet.' });
      return;
    }

    const rawIdentifier = cleanStr(req.body?.identifier, 80);
    const identifier = rawIdentifier.replace(/^@+/, '').trim().toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password.slice(0, 128) : '';
    if (!identifier || !password) {
      res.status(400).json({ error: 'Please enter both username and password.' });
      return;
    }

    const ip = getClientIp(req);
    const rateKey = `${ip}::${identifier}`;
    const nowMs = Date.now();
    const attemptState = loginAttempts.get(rateKey);
    if (attemptState && nowMs < attemptState.resetAt && attemptState.count >= MAX_LOGIN_ATTEMPTS) {
      const waitMin = Math.max(1, Math.ceil((attemptState.resetAt - nowMs) / 60000));
      res.status(429).json({ error: `Too many failed attempts. Try again in ${waitMin} minute(s).` });
      return;
    }

    const verifyCandidatePassword = (candidate: StaffAccountRow): boolean => {
      return verifyStaffAccountPassword(candidate, password);
    };

    // 1) Case-insensitive username lookup (capital or small letters both work)
    let user = db
      .prepare('SELECT * FROM staff_accounts WHERE lower(trim(username)) = ? LIMIT 1')
      .get(identifier) as StaffAccountRow | undefined;

    let validPassword = false;
    if (user) {
      validPassword = verifyCandidatePassword(user);
    }

    // 2) Case-insensitive post / role alias lookup (e.g., CEO, ceo, CFO, CTO, COO, CMO, HR, hr_manager)
    if (!user || !validPassword) {
      const compactPost = identifier.replace(/[\s_-]+/g, '');
      const postAliasMap: Record<string, ExecutiveRoleCode> = {
        ceo: 'CEO',
        chiefexecutiveofficer: 'CEO',
        cfo: 'CFO',
        chieffinancialofficer: 'CFO',
        cto: 'CTO',
        chieftechnologyofficer: 'CTO',
        coo: 'COO',
        chiefoperatingofficer: 'COO',
        chiefoperationsofficer: 'COO',
        cmo: 'CMO',
        chiefmarketingofficer: 'CMO',
        hr: 'HR_MANAGER',
        hrmanager: 'HR_MANAGER',
        humanresources: 'HR_MANAGER',
        developer: 'DEVELOPER',
        designer: 'DESIGNER',
        teammember: 'TEAM_MEMBER',
      };
      const matchedRole = postAliasMap[compactPost];
      if (matchedRole) {
        const candidates = db
          .prepare(
            "SELECT * FROM staff_accounts WHERE upper(role_code) = ? AND status = 'active' ORDER BY seniority_rank ASC, created_at ASC"
          )
          .all(matchedRole) as unknown as StaffAccountRow[];
        for (const candidate of candidates) {
          if (verifyCandidatePassword(candidate)) {
            user = candidate;
            validPassword = true;
            break;
          }
        }
        if (!user && candidates.length > 0) {
          user = candidates[0];
        }
      }
    }

    if (!user || user.status !== 'active' || !validPassword) {
      const nextCount = attemptState && nowMs < attemptState.resetAt ? attemptState.count + 1 : 1;
      loginAttempts.set(rateKey, {
        count: nextCount,
        resetAt: attemptState && nowMs < attemptState.resetAt ? attemptState.resetAt : nowMs + LOGIN_WINDOW_MS,
      });
      writeAudit(
        { id: user?.id || 'anonymous', name: identifier, role: user?.role_code || 'UNKNOWN' },
        'LOGIN_FAILED',
        'auth',
        `Failed sign-in for "${identifier}" (attempt ${nextCount}/${MAX_LOGIN_ATTEMPTS}).`,
        ip
      );
      res.status(401).json({ error: 'Invalid username or password.' });
      return;
    }

    loginAttempts.delete(rateKey);
    const nowIso = new Date().toISOString();
    db.prepare('UPDATE staff_accounts SET last_login_at = ? WHERE id = ?').run(nowIso, user.id);
    user.last_login_at = nowIso;

    const { token, expiresAt } = signSessionToken(user.id);
    const resolved = getEffectivePermissionsForUser(user);

    // Automatic Check-In when employee signs in
    const todayIso = nowIso.slice(0, 10);
    const existingAtt = db
      .prepare('SELECT * FROM attendance_logs WHERE staff_id = ? AND work_date = ?')
      .get(user.id, todayIso) as Record<string, unknown> | undefined;

    if (!existingAtt) {
      const attId = `att_${crypto.randomUUID().slice(0, 10)}`;
      db.prepare(
        `INSERT INTO attendance_logs (id, staff_id, staff_name, staff_role, work_date, check_in_at, check_out_at, status, note, updated_by)
         VALUES (?, ?, ?, ?, ?, ?, NULL, 'present', ?, ?)`
      ).run(attId, user.id, user.full_name, resolved.role, todayIso, nowIso, 'Auto check-in on login', 'System (Auto)');
    } else {
      const nextNote =
        String(existingAtt.note || '').trim() || 'Auto check-in on login';
      db.prepare(
        `UPDATE attendance_logs
         SET check_out_at = NULL, status = 'present', note = ?, updated_by = ?
         WHERE id = ?`
      ).run(nextNote, 'System (Auto)', String(existingAtt.id));
    }

    const autoCheckInRecord = db
      .prepare('SELECT * FROM attendance_logs WHERE staff_id = ? AND work_date = ?')
      .get(user.id, todayIso);
    bumpVaultRevision();
    broadcastAdminEvent(
      'attendance:updated',
      autoCheckInRecord,
      (c) => c.perms.has('attendance.view_all') || c.userId === user.id
    );
    broadcastAdminEvent('vault:changed', { reason: 'attendance_auto_login' });

    writeAudit(
      { id: user.id, name: user.full_name, role: resolved.role },
      'LOGIN_SUCCESS',
      'auth',
      `${user.full_name} (${resolved.role}) signed in (auto check-in recorded).`,
      ip
    );

    res.json({
      token,
      expiresAt,
      user: toSafeStaff(user, resolved.perms.has('finance.view_full')),
      permissions: resolved.list,
      restrictions: resolved.restrictions,
      todayAttendance: autoCheckInRecord,
    });
  });

  // Public Client Inquiry Endpoint
  router.post('/public-inquiry', (req, res) => {
    const ip = getClientIp(req);
    if (!checkPublicRateLimit(ip)) {
      res.status(429).json({ error: 'Too many requests recently. Please wait a few minutes.' });
      return;
    }
    const fullName = cleanStr(req.body?.fullName, 100);
    const email = cleanStr(req.body?.email, 160);
    const phone = cleanStr(req.body?.phone, 25);
    const serviceType = cleanStr(req.body?.serviceType, 60) || 'Website Development';
    const budget = cleanStr(req.body?.budget, 60) || 'Flexible / Discuss';
    const description = cleanStr(req.body?.description, 2000);

    if (fullName.length < 2 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || phone.length < 7 || description.length < 10) {
      res.status(400).json({ error: 'Please complete all required inquiry fields.' });
      return;
    }

    const id = `inq_${crypto.randomUUID().slice(0, 12)}`;
    const now = new Date().toISOString();
    const isHighValue = budget === '₹2,00,000+' || serviceType === 'Full Digital Product';

    db.prepare(
      `INSERT INTO studio_inquiries (
        id, full_name, email, phone, service_type, budget, description, status,
        priority, escalated_to_senior, senior_status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'new', ?, ?, 'pending', ?, ?)`
    ).run(id, fullName, email, phone, serviceType, budget, description, isHighValue ? 'high' : 'normal', isHighValue ? 1 : 0, now, now);

    pushNotification({
      targetRole: isHighValue ? 'CEO' : 'COO',
      title: isHighValue ? 'High-Value Inquiry Escalated to CEO' : 'New Client Inquiry Received',
      message: `${fullName} requested ${serviceType} (${budget}).`,
      severity: isHighValue ? 'warning' : 'info',
      createdBy: 'Website Contact Form',
    });

    const createdInquiry = db.prepare('SELECT * FROM studio_inquiries WHERE id = ?').get(id);
    broadcastAdminEvent('inquiry:created', createdInquiry, (c) => c.perms.has('inquiries.view_all'));

    res.status(201).json({ id, escalatedToSenior: isHighValue });
  });

  // Public "Join Our Team" Recruitment Application (NEVER creates an active employee account!)
  router.post('/public/apply', (req, res) => {
    const ip = getClientIp(req);
    if (!checkPublicRateLimit(ip)) {
      res.status(429).json({ error: 'Too many applications submitted recently. Please try again later.' });
      return;
    }

    const fullName = cleanStr(req.body?.fullName, 100);
    const phone = cleanStr(req.body?.phone, 25);
    const email = cleanStr(req.body?.email, 160).toLowerCase();
    const applyingPosition = cleanStr(req.body?.applyingPosition, 80);
    const skills = cleanStringArray(req.body?.skills, 20, 40);
    const experienceLevel = cleanStr(req.body?.experienceLevel, 60);
    const portfolioUrl = cleanSafeUrl(req.body?.portfolioUrl);
    const whyJoin = cleanStr(req.body?.whyJoin, 2000);

    if (fullName.length < 2) {
      res.status(400).json({ error: 'Full name is required.' });
      return;
    }
    if (phone.length < 7) {
      res.status(400).json({ error: 'Please enter a valid phone number.' });
      return;
    }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    if (!applyingPosition || !experienceLevel) {
      res.status(400).json({ error: 'Please choose your applying position and experience level.' });
      return;
    }
    if (whyJoin.length < 10) {
      res.status(400).json({ error: 'Please share at least 10 characters about why you want to join DEVELOPERS STUDIO.' });
      return;
    }

    let resumeMeta: { fileName: string; storedName: string; mime: string } | null = null;
    try {
      resumeMeta = validateAndStoreResume({
        fileName: req.body?.resumeFileName,
        base64: req.body?.resumeBase64,
        mimeType: req.body?.resumeMimeType,
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid resume file.' });
      return;
    }

    // Map position hint to safe default non-leadership recommended role (CEO can adjust on approval)
    const posLower = applyingPosition.toLowerCase();
    const recommendedRole: ExecutiveRoleCode = posLower.includes('design')
      ? 'DESIGNER'
      : posLower.includes('dev') || posLower.includes('engineer') || posLower.includes('iot')
      ? 'DEVELOPER'
      : posLower.includes('hr')
      ? 'HR_MANAGER'
      : posLower.includes('market') || posLower.includes('cmo')
      ? 'CMO'
      : 'TEAM_MEMBER';

    const id = `app_${crypto.randomUUID().slice(0, 12)}`;
    const now = new Date().toISOString();
    const applicationNumber = generateApplicationNumber(now);

    db.prepare(
      `INSERT INTO job_applications (
        id, application_number, full_name, phone, email, applying_position, skills_json, experience_level,
        portfolio_url, resume_file_name, resume_stored_name, resume_mime, why_join,
        status, recommended_role, submitted_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)`
    ).run(
      id,
      applicationNumber,
      fullName,
      phone,
      email,
      applyingPosition,
      JSON.stringify(skills),
      experienceLevel,
      portfolioUrl,
      resumeMeta?.fileName || '',
      resumeMeta?.storedName || '',
      resumeMeta?.mime || '',
      whyJoin,
      recommendedRole,
      now,
      now
    );

    bumpVaultRevision();

    pushNotification({
      targetRole: 'HR_MANAGER',
      title: 'New Team Application Received',
      message: `${fullName} (${applicationNumber}) applied for ${applyingPosition} (${experienceLevel}). Awaiting HR review & CEO approval.`,
      severity: 'info',
      createdBy: 'Join Our Team',
    });
    pushNotification({
      targetRole: 'CEO',
      title: 'New Recruitment Application',
      message: `${fullName} (${applicationNumber}) applied for ${applyingPosition}.`,
      severity: 'info',
      createdBy: 'Join Our Team',
    });

    writeAudit(
      { id: 'public_applicant', name: fullName, role: 'APPLICANT' },
      'APPLICATION_SUBMITTED',
      'recruitment',
      `${fullName} (${applicationNumber} · ${email}) applied for ${applyingPosition}. No employee account created.`,
      ip
    );

    const createdAppRow = db.prepare('SELECT * FROM job_applications WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    if (createdAppRow) {
      const safeApp = {
        ...createdAppRow,
        skills: parseJsonArray(String(createdAppRow.skills_json || '[]')),
        hasResume: Boolean(createdAppRow.resume_stored_name),
      };
      broadcastAdminEvent(
        'application:created',
        safeApp,
        (c) => c.perms.has('recruitment.view') || AUDIT_AUTHORIZED_ROLES.has(c.roleCode)
      );
    }

    res.status(201).json({
      id,
      applicationNo: applicationNumber,
      status: 'pending',
      submittedAt: now,
      message:
        'Application received! Save your Application No to track your live hiring status anytime.',
    });
  });

  // Public Live Application Status Tracker (Rate-limited, case-insensitive Application No, zero PII exposure)
  router.get('/public/application-status', (req, res) => {
    const ip = getClientIp(req);
    if (!checkPublicRateLimit(ip)) {
      res.status(429).json({ error: 'Too many status checks right now. Please wait a moment and try again.' });
      return;
    }

    const rawNo = cleanStr(req.query?.applicationNo, 40).trim();
    if (rawNo.length < 6) {
      res.status(400).json({ error: 'Please enter a valid Application No (e.g. DS-APP-2026-XXXXXX).' });
      return;
    }

    const upperNo = rawNo.toUpperCase();
    const lowerId = rawNo.toLowerCase();

    const row = db
      .prepare(
        `SELECT id, application_number, full_name, applying_position, experience_level,
                status, interview_date, recommended_role, account_activated,
                submitted_at, updated_at, approved_by_ceo_at
         FROM job_applications
         WHERE upper(trim(application_number)) = ? OR lower(trim(id)) = ?
         LIMIT 1`
      )
      .get(upperNo, lowerId) as
      | {
          id: string;
          application_number: string;
          full_name: string;
          applying_position: string;
          experience_level: string;
          status: 'pending' | 'under_review' | 'interview' | 'approved' | 'rejected';
          interview_date: string;
          recommended_role: string;
          account_activated: number;
          submitted_at: string;
          updated_at: string;
          approved_by_ceo_at: string | null;
        }
      | undefined;

    if (!row) {
      res.status(404).json({
        error: 'Application number not found. Double-check your Application No and try again.',
      });
      return;
    }

    // Mask last name so applicant recognizes their record without exposing full personal PII publicly
    const nameParts = String(row.full_name || '').trim().split(/\s+/).filter(Boolean);
    const maskedName =
      nameParts.length > 1
        ? `${nameParts[0]} ${nameParts[nameParts.length - 1][0].toUpperCase()}.`
        : nameParts[0] || 'Applicant';

    const statusMeta: Record<
      string,
      { label: string; step: number; message: string }
    > = {
      pending: {
        label: 'Application Received',
        step: 1,
        message:
          'Your application is safely stored on the DEVELOPERS STUDIO server and queued for HR & Leadership review.',
      },
      under_review: {
        label: 'Under Leadership Review',
        step: 2,
        message:
          'Our HR & Engineering leadership team is actively reviewing your profile, skills, and portfolio.',
      },
      interview: {
        label: 'Interview Stage',
        step: 3,
        message: row.interview_date
          ? `You have been shortlisted for an interview scheduled on ${row.interview_date}. Our team will connect with you on phone/WhatsApp.`
          : 'You have been shortlisted for an interview! Our team will reach out shortly to finalize your interview slot.',
      },
      approved: {
        label: row.account_activated ? 'Approved & Onboarded' : 'CEO Approved',
        step: 4,
        message: row.account_activated
          ? 'Congratulations! Your CEO-approved role is active and your DEVELOPERS STUDIO team account has been activated.'
          : 'Congratulations! Your application has been approved by the CEO. Watch for your private onboarding invite code from our leadership team.',
      },
      rejected: {
        label: 'Not Selected This Cycle',
        step: 4,
        message:
          'Thank you for applying to DEVELOPERS STUDIO. We are not moving forward for this slot right now, but you are welcome to apply again as new roles open.',
      },
    };

    const meta = statusMeta[row.status] || statusMeta.pending;
    const roleMeta = ROLE_META[normalizeRoleCode(row.recommended_role)];

    res.json({
      applicationNo: row.application_number || row.id,
      applicantName: maskedName,
      applyingPosition: row.applying_position,
      experienceLevel: row.experience_level,
      status: row.status,
      statusLabel: meta.label,
      statusMessage: meta.message,
      stageStep: meta.step,
      interviewDate: row.interview_date || '',
      approvedRoleLabel: row.status === 'approved' ? roleMeta?.label || row.recommended_role : null,
      accountActivated: Boolean(row.account_activated),
      submittedAt: row.submitted_at,
      updatedAt: row.updated_at,
      approvedAt: row.approved_by_ceo_at || null,
    });
  });

  // Public Invitation Verification (for approved applicants activating their account)
  router.get('/invitations/verify', (req, res) => {
    const rawToken = cleanStr(req.query.token, 128);
    if (!rawToken || rawToken.length < 16) {
      res.status(400).json({ error: 'Invalid invitation code.' });
      return;
    }

    const inv = db
      .prepare('SELECT * FROM member_invitations WHERE token_hash = ? LIMIT 1')
      .get(sha256Hex(rawToken)) as Record<string, unknown> | undefined;

    if (!inv || inv.status !== 'pending') {
      res.status(404).json({ error: 'This invitation code is invalid or has already been used.' });
      return;
    }
    if (Date.now() > Date.parse(String(inv.expires_at))) {
      db.prepare("UPDATE member_invitations SET status = 'expired' WHERE id = ?").run(String(inv.id));
      res.status(410).json({ error: 'This invitation has expired. Please ask HR or the CEO for a new invitation.' });
      return;
    }

    const role = normalizeRoleCode(String(inv.approved_role));
    res.json({
      valid: true,
      applicantName: inv.applicant_name,
      applicantEmail: inv.applicant_email,
      approvedRole: role,
      approvedRoleLabel: ROLE_META[role].label,
      department: ROLE_META[role].department,
      expiresAt: inv.expires_at,
    });
  });

  // Public Secure Account Registration using a CEO-Approved Invitation Token
  router.post('/invitations/register', (req, res) => {
    const rawToken = cleanStr(req.body?.token, 128);
    const username = cleanStr(req.body?.username, 40).toLowerCase().replace(/[^a-z0-9._-]/g, '');
    const password = typeof req.body?.password === 'string' ? req.body.password.slice(0, 128) : '';
    const phone = cleanStr(req.body?.phone, 25);

    if (!rawToken || rawToken.length < 16) {
      res.status(400).json({ error: 'Valid invitation token is required.' });
      return;
    }
    if (username.length < 3) {
      res.status(400).json({ error: 'Username must be at least 3 characters (letters, numbers, dot, underscore, hyphen).' });
      return;
    }
    if (password.length < 8) {
      res.status(400).json({ error: 'Password must be at least 8 characters long.' });
      return;
    }

    const tokenHash = sha256Hex(rawToken);
    const now = new Date().toISOString();

    try {
      db.exec('BEGIN IMMEDIATE');
      const inv = db
        .prepare('SELECT * FROM member_invitations WHERE token_hash = ? LIMIT 1')
        .get(tokenHash) as Record<string, unknown> | undefined;

      if (!inv || inv.status !== 'pending') {
        db.exec('ROLLBACK');
        res.status(404).json({ error: 'Invitation token is invalid or already used.' });
        return;
      }
      if (Date.now() > Date.parse(String(inv.expires_at))) {
        db.prepare("UPDATE member_invitations SET status = 'expired' WHERE id = ?").run(String(inv.id));
        db.exec('COMMIT');
        res.status(410).json({ error: 'Invitation token has expired.' });
        return;
      }

      const existingUser = db
        .prepare('SELECT id FROM staff_accounts WHERE lower(username) = ?')
        .get(username) as { id: string } | undefined;
      if (existingUser) {
        db.exec('ROLLBACK');
        res.status(409).json({ error: `Username "${username}" is already taken. Choose another username.` });
        return;
      }

      const appRow = db
        .prepare('SELECT * FROM job_applications WHERE id = ?')
        .get(String(inv.application_id)) as Record<string, unknown> | undefined;

      // Role is strictly locked to the CEO-approved role from the invitation!
      const approvedRole = normalizeRoleCode(String(inv.approved_role));
      const meta = ROLE_META[approvedRole];
      const staffId = `staff_${crypto.randomUUID().slice(0, 12)}`;

      db.prepare(
        `INSERT INTO staff_accounts (
          id, username, full_name, role_code, title, seniority_rank, department,
          email, phone, skills_json, compensation_note, bio, status, password_hash, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, 'active', ?, ?, ?)`
      ).run(
        staffId,
        username,
        String(inv.applicant_name),
        approvedRole,
        String(appRow?.applying_position || meta.label),
        meta.rank,
        meta.department,
        String(inv.applicant_email),
        phone || String(appRow?.phone || ''),
        String(appRow?.skills_json || '[]'),
        `Onboarded via CEO-approved invitation as ${meta.label}.`,
        hashPassword(password),
        now,
        now
      );

      db.prepare("UPDATE member_invitations SET status = 'used', used_at = ? WHERE id = ?").run(now, String(inv.id));
      db.prepare('UPDATE job_applications SET account_activated = 1, updated_at = ? WHERE id = ?').run(
        now,
        String(inv.application_id)
      );
      db.exec('COMMIT');

      pushNotification({
        targetRole: 'CEO',
        title: 'Invited Member Activated Account',
        message: `${String(inv.applicant_name)} completed registration as ${approvedRole} (@${username}).`,
        severity: 'success',
        createdBy: 'Onboarding System',
      });
      pushNotification({
        targetRole: 'HR_MANAGER',
        title: 'New Hire Account Active',
        message: `${String(inv.applicant_name)} registered with username @${username} (${approvedRole}).`,
        severity: 'success',
        createdBy: 'Onboarding System',
      });

      writeAudit(
        { id: staffId, name: String(inv.applicant_name), role: approvedRole },
        'INVITATION_ACCOUNT_ACTIVATED',
        'recruitment',
        `Activated invited employee ${String(inv.applicant_name)} (@${username}) with CEO-approved role ${approvedRole}.`,
        getClientIp(req)
      );

      res.status(201).json({
        ok: true,
        username,
        roleCode: approvedRole,
        message: `Account activated for @${username} (${meta.label})! You can now sign in with your username and password.`,
      });
    } catch (err) {
      try {
        db.exec('ROLLBACK');
      } catch {
        // ignore
      }
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to register account.' });
    }
  });

  // =========================================================================
  // AUTHENTICATED ADMIN & ROLE-BASED ENDPOINTS BELOW
  // =========================================================================
  router.get('/me', requireAuth, (req: AuthenticatedRequest, res) => {
    const resolved = getEffectivePermissionsForUser(req.execUser!);
    res.json({
      user: toSafeStaff(req.execUser!, resolved.perms.has('finance.view_full')),
      permissions: resolved.list,
      restrictions: resolved.restrictions,
      seniorMost: getSeniorMostExecutive(),
    });
  });

  router.post('/logout', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.execUser!;
    const role = req.execRole!;
    const nowIso = new Date().toISOString();
    const todayIso = nowIso.slice(0, 10);

    // Automatic Check-Out when employee signs out
    const existingAtt = db
      .prepare('SELECT * FROM attendance_logs WHERE staff_id = ? AND work_date = ?')
      .get(user.id, todayIso) as Record<string, unknown> | undefined;

    if (existingAtt) {
      const prevNote = String(existingAtt.note || '').trim();
      const nextNote = prevNote || 'Auto check-out on logout';
      db.prepare(
        `UPDATE attendance_logs
         SET check_out_at = ?, note = ?, updated_by = ?
         WHERE id = ?`
      ).run(nowIso, nextNote, 'System (Auto)', String(existingAtt.id));
    } else {
      const attId = `att_${crypto.randomUUID().slice(0, 10)}`;
      db.prepare(
        `INSERT INTO attendance_logs (id, staff_id, staff_name, staff_role, work_date, check_in_at, check_out_at, status, note, updated_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'present', ?, ?)`
      ).run(attId, user.id, user.full_name, role, todayIso, nowIso, nowIso, 'Auto check-out on logout', 'System (Auto)');
    }

    const autoCheckOutRecord = db
      .prepare('SELECT * FROM attendance_logs WHERE staff_id = ? AND work_date = ?')
      .get(user.id, todayIso);
    bumpVaultRevision();
    broadcastAdminEvent(
      'attendance:updated',
      autoCheckOutRecord,
      (c) => c.perms.has('attendance.view_all') || c.userId === user.id
    );
    broadcastAdminEvent('vault:changed', { reason: 'attendance_auto_logout' });

    if (req.execTokenJti) activeSessions.delete(req.execTokenJti);
    writeAudit(
      { id: user.id, name: user.full_name, role },
      'LOGOUT',
      'auth',
      'Signed out securely (auto check-out recorded).',
      getClientIp(req)
    );
    res.json({ ok: true, todayAttendance: autoCheckOutRecord });
  });

  router.post('/change-password', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.execUser!;
    const role = req.execRole!;
    const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword.slice(0, 128) : '';
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword.trim().slice(0, 128) : '';

    if (!verifyStaffAccountPassword(user, currentPassword)) {
      res.status(401).json({ error: 'Current password is incorrect.' });
      return;
    }
    if (newPassword.length < 8 || currentPassword.trim() === newPassword) {
      res.status(400).json({ error: 'New password must be at least 8 characters and different from current.' });
      return;
    }

    const activeEnvPass = getEnvPasscodeForRole(role);
    db.prepare('UPDATE staff_accounts SET password_hash = ?, updated_at = ? WHERE id = ?').run(
      hashPassword(newPassword, activeEnvPass),
      new Date().toISOString(),
      user.id
    );
    revokeUserSessions(user.id);
    clearLoginRateLimitsForStaff(user.username, role);
    const nextSession = signSessionToken(user.id);

    bumpVaultRevision();
    writeAudit(
      { id: user.id, name: user.full_name, role },
      'PASSWORD_CHANGED',
      'security',
      `${user.full_name} rotated personal password.`,
      getClientIp(req)
    );
    broadcastAdminEvent('vault:changed', { reason: 'password_changed' });
    res.json({ ok: true, token: nextSession.token, expiresAt: nextSession.expiresAt, message: 'Password updated!' });
  });

  // CEO & CTO Bulk Password Rotation (CTO is strictly blocked from changing CEO password)
  router.post('/staff/bulk-reset-passwords', requireAuth, (req: AuthenticatedRequest, res) => {
    const actor = req.execUser!;
    const actorRole = req.execRole!;
    if (actorRole !== 'CEO' && actorRole !== 'CTO') {
      res.status(403).json({ error: 'Only the CEO or CTO can rotate team passwords.' });
      return;
    }

    const rawUpdates = Array.isArray(req.body?.updates)
      ? (req.body.updates as Array<{ staffId?: unknown; newPassword?: unknown }>)
      : [];

    if (rawUpdates.length === 0 || rawUpdates.length > 100) {
      res.status(400).json({ error: 'Provide between 1 and 100 account password updates.' });
      return;
    }

    const prepared: Array<{ target: StaffAccountRow; role: ExecutiveRoleCode; password: string }> = [];
    const seenIds = new Set<string>();
    const seenLeadershipPwds = new Set<string>();

    for (const item of rawUpdates) {
      const staffId = cleanStr(item?.staffId, 80);
      const newPassword = typeof item?.newPassword === 'string' ? item.newPassword.trim().slice(0, 128) : '';
      if (!staffId || !newPassword) continue;
      if (seenIds.has(staffId)) continue;
      seenIds.add(staffId);

      if (newPassword.length < 8) {
        res.status(400).json({ error: 'Every password must be at least 8 characters long.' });
        return;
      }

      const target = db.prepare('SELECT * FROM staff_accounts WHERE id = ?').get(staffId) as
        | StaffAccountRow
        | undefined;
      if (!target) {
        res.status(404).json({ error: `Account "${staffId}" not found.` });
        return;
      }

      const targetRole = normalizeRoleCode(target.role_code);
      // STRICT CEO PROTECTION: CTO (and any non-CEO) can NEVER change the CEO's password
      if (targetRole === 'CEO' && actorRole !== 'CEO') {
        res.status(403).json({ error: 'Protected CEO account: Only the CEO can change the CEO password.' });
        return;
      }

      if (LEADERSHIP_ROLES.includes(targetRole)) {
        if (seenLeadershipPwds.has(newPassword)) {
          res.status(400).json({ error: 'Each leadership executive must have a unique password.' });
          return;
        }
        seenLeadershipPwds.add(newPassword);
      }

      prepared.push({ target, role: targetRole, password: newPassword });
    }

    if (prepared.length === 0) {
      res.status(400).json({ error: 'Enter at least one new password (8+ characters) to update.' });
      return;
    }

    const nowIso = new Date().toISOString();
    let updatedSelf = false;
    const updatedNames: string[] = [];

    try {
      db.exec('BEGIN IMMEDIATE');
      const updateStmt = db.prepare('UPDATE staff_accounts SET password_hash = ?, updated_at = ? WHERE id = ?');
      for (const entry of prepared) {
        const activeEnvPass = getEnvPasscodeForRole(entry.role);
        updateStmt.run(hashPassword(entry.password, activeEnvPass), nowIso, entry.target.id);
        updatedNames.push(`${entry.target.full_name} (${entry.role})`);
        if (entry.target.id === actor.id) {
          updatedSelf = true;
        }
      }
      db.exec('COMMIT');
    } catch (err) {
      try {
        db.exec('ROLLBACK');
      } catch {
        // ignore
      }
      console.error('Bulk password rotation error:', err instanceof Error ? err.message : err);
      res.status(500).json({ error: 'Failed to update passwords in server database.' });
      return;
    }

    for (const entry of prepared) {
      revokeUserSessions(entry.target.id);
      clearLoginRateLimitsForStaff(entry.target.username, entry.role);
      if (entry.target.id !== actor.id) {
        disconnectUserSockets(entry.target.id);
      }
    }

    let freshSession: { token: string; expiresAt: number } | null = null;
    if (updatedSelf) {
      freshSession = signSessionToken(actor.id);
    }

    bumpVaultRevision();
    writeAudit(
      { id: actor.id, name: actor.full_name, role: actorRole },
      'BULK_PASSWORD_ROTATION',
      'security',
      `Rotated passwords for ${prepared.length} account(s): ${updatedNames.slice(0, 6).join(', ')}${
        updatedNames.length > 6 ? ` +${updatedNames.length - 6} more` : ''
      }.`,
      getClientIp(req)
    );
    broadcastAdminEvent('vault:changed', { reason: 'bulk_password_rotation', count: prepared.length });

    res.json({
      ok: true,
      updatedCount: prepared.length,
      token: freshSession?.token,
      expiresAt: freshSession?.expiresAt,
      message: `Updated ${prepared.length} account password(s) permanently on server and queued Cloud Vault sync.`,
    });
  });

  // --- OVERVIEW DASHBOARD (ROLE-SCOPED KPIs & CHART SERIES) ---
  router.get('/dashboard', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.execUser!;
    const role = req.execRole!;
    const perms = req.execPerms!;
    const today = new Date().toISOString().slice(0, 10);

    const activeStaff = (db.prepare("SELECT COUNT(*) as c FROM staff_accounts WHERE status = 'active'").get() as { c: number }).c;
    const totalDepartments = (db.prepare('SELECT COUNT(*) as c FROM departments').get() as { c: number }).c;
    const allProjects = db.prepare('SELECT id, status, assigned_ids_json, lead_id FROM projects').all() as Array<{
      id: string;
      status: string;
      assigned_ids_json: string;
      lead_id: string;
    }>;
    const myProjectsCount = perms.has('projects.view_all')
      ? allProjects.length
      : allProjects.filter((p) => p.lead_id === user.id || parseJsonArray(p.assigned_ids_json).includes(user.id)).length;

    const allTasks = db.prepare('SELECT status, assignee_id FROM tasks').all() as Array<{
      status: string;
      assignee_id: string;
    }>;
    const relevantTasks = perms.has('tasks.view_all')
      ? allTasks
      : allTasks.filter((t) => t.assignee_id === user.id);

    const taskStats = {
      todo: relevantTasks.filter((t) => t.status === 'todo').length,
      in_progress: relevantTasks.filter((t) => t.status === 'in_progress').length,
      review: relevantTasks.filter((t) => t.status === 'review').length,
      done: relevantTasks.filter((t) => t.status === 'done').length,
    };

    const attendanceToday = (
      db.prepare("SELECT COUNT(*) as c FROM attendance_logs WHERE work_date = ? AND status = 'present'").get(today) as {
        c: number;
      }
    ).c;

    const unreadNotifications = (
      db
        .prepare(
          "SELECT COUNT(*) as c FROM notifications WHERE is_read = 0 AND (target_role = 'ALL' OR target_role = ? OR target_user_id = ?)"
        )
        .get(role, user.id) as { c: number }
    ).c;

    let recruitmentStats: Record<string, number> | null = null;
    if (perms.has('recruitment.view')) {
      const apps = db.prepare('SELECT status FROM job_applications').all() as Array<{ status: string }>;
      recruitmentStats = {
        total: apps.length,
        pending: apps.filter((a) => a.status === 'pending').length,
        under_review: apps.filter((a) => a.status === 'under_review').length,
        interview: apps.filter((a) => a.status === 'interview').length,
        approved: apps.filter((a) => a.status === 'approved').length,
        rejected: apps.filter((a) => a.status === 'rejected').length,
      };
    }

    let financeSummary: Record<string, number> | null = null;
    if (FINANCE_AUTHORIZED_ROLES.has(role) && perms.has('finance.view_full')) {
      const finRows = db.prepare('SELECT entry_type, amount_inr, payment_status FROM finance_entries').all() as Array<{
        entry_type: string;
        amount_inr: number;
        payment_status: string;
      }>;
      let totalIncome = 0;
      let totalInvestment = 0;
      let totalExpenses = 0;
      let paidForOthers = 0;
      let pendingInvoices = 0;
      let targetoRevenue = 0;
      for (const r of finRows) {
        const amt = Number(r.amount_inr) || 0;
        const settled = r.payment_status === 'paid' || r.payment_status === 'approved';
        if (r.entry_type === 'investment') {
          if (settled) totalInvestment += amt;
          else pendingInvoices += amt;
        } else if (r.entry_type === 'income' || r.entry_type === 'targeto_revenue' || r.entry_type === 'invoice') {
          if (settled) {
            totalIncome += amt;
            if (r.entry_type === 'targeto_revenue') targetoRevenue += amt;
          } else {
            pendingInvoices += amt;
          }
        } else if (r.entry_type === 'paid_for_others') {
          if (settled) paidForOthers += amt;
        } else if (r.entry_type === 'expense' || r.entry_type === 'payroll') {
          if (settled) totalExpenses += amt;
        }
      }
      financeSummary = {
        totalIncomeInr: totalIncome,
        totalInvestmentInr: totalInvestment,
        totalExpensesInr: totalExpenses,
        paidForOthersInr: paidForOthers,
        netBalanceInr: totalIncome + totalInvestment - totalExpenses - paidForOthers,
        pendingInvoicesInr: pendingInvoices,
        targetoRevenueInr: targetoRevenue,
      };
    }

    let marketingSummary: Record<string, number> | null = null;
    if (perms.has('marketing.view')) {
      const mktRows = db
        .prepare('SELECT budget_inr, spent_inr, impressions, leads_generated, conversions FROM marketing_campaigns')
        .all() as Array<{
        budget_inr: number;
        spent_inr: number;
        impressions: number;
        leads_generated: number;
        conversions: number;
      }>;
      marketingSummary = {
        campaigns: mktRows.length,
        impressions: mktRows.reduce((s, r) => s + Number(r.impressions || 0), 0),
        leads: mktRows.reduce((s, r) => s + Number(r.leads_generated || 0), 0),
        conversions: mktRows.reduce((s, r) => s + Number(r.conversions || 0), 0),
        spentInr: mktRows.reduce((s, r) => s + Number(r.spent_inr || 0), 0),
      };
    }

    const seniorEscalationsPending = perms.has('inquiries.view_all')
      ? (
          db
            .prepare("SELECT COUNT(*) as c FROM studio_inquiries WHERE escalated_to_senior = 1 AND senior_status != 'approved'")
            .get() as { c: number }
        ).c
      : 0;

    const decisions = db.prepare('SELECT * FROM company_decisions ORDER BY created_at DESC LIMIT 20').all();

    res.json({
      seniorMost: getSeniorMostExecutive(),
      kpis: {
        activeStaff,
        totalDepartments,
        projectsCount: myProjectsCount,
        tasksCount: relevantTasks.length,
        taskStats,
        attendanceToday,
        unreadNotifications,
        seniorEscalationsPending,
        recruitment: recruitmentStats,
        finance: financeSummary,
        marketing: marketingSummary,
      },
      decisions,
    });
  });

  // --- MAJOR COMPANY DECISIONS (CEO APPROVAL) ---
  router.post('/decisions', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.execUser!;
    const role = req.execRole!;
    if (!LEADERSHIP_ROLES.includes(role)) {
      res.status(403).json({ error: 'Only leadership roles can submit major company decision proposals.' });
      return;
    }
    const title = cleanStr(req.body?.title, 140);
    const category = cleanStr(req.body?.category, 60) || 'Strategy';
    const summary = cleanStr(req.body?.summary, 800);
    if (title.length < 3 || summary.length < 10) {
      res.status(400).json({ error: 'Title and summary are required.' });
      return;
    }
    const id = `dec_${crypto.randomUUID().slice(0, 10)}`;
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO company_decisions (id, title, category, summary, requested_by_name, requested_by_role, status, ceo_remark, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'pending', '', ?)`
    ).run(id, title, category, summary, user.full_name, role, now);

    pushNotification({
      targetRole: 'CEO',
      title: 'Major Decision Awaiting CEO Approval',
      message: `${user.full_name} (${role}) proposed: "${title}".`,
      severity: 'warning',
      createdBy: user.full_name,
    });
    const createdDecision = db.prepare('SELECT * FROM company_decisions WHERE id = ?').get(id);
    broadcastAdminEvent('decision:created', createdDecision, () => true);
    res.status(201).json({ decision: createdDecision });
  });

  router.patch(
    '/decisions/:id',
    requireAuth,
    requireAnyPermission('decisions.approve_major'),
    (req: AuthenticatedRequest, res) => {
      const id = cleanStr(req.params.id, 64);
      const status = req.body?.status === 'approved' ? 'approved' : req.body?.status === 'rejected' ? 'rejected' : 'pending';
      const ceoRemark = cleanStr(req.body?.ceoRemark, 500);
      const now = new Date().toISOString();
      db.prepare('UPDATE company_decisions SET status = ?, ceo_remark = ?, decided_at = ? WHERE id = ?').run(
        status,
        ceoRemark,
        now,
        id
      );
      writeAudit(
        { id: req.execUser!.id, name: req.execUser!.full_name, role: req.execRole! },
        'CEO_MAJOR_DECISION',
        'decision',
        `Marked decision ${id} as ${status}.`,
        getClientIp(req)
      );
      const updatedDecision = db.prepare('SELECT * FROM company_decisions WHERE id = ?').get(id);
      broadcastAdminEvent('decision:updated', updatedDecision, () => true);
      res.json({ decision: updatedDecision });
    }
  );

  // --- TEAM DIRECTORY & LEADERSHIP APPOINTMENTS (STRICT ANTI-ESCALATION) ---
  router.get('/staff', requireAuth, requireAnyPermission('staff.view'), (req: AuthenticatedRequest, res) => {
    const showComp = req.execPerms!.has('finance.view_full');
    const rows = db.prepare('SELECT * FROM staff_accounts ORDER BY seniority_rank ASC, created_at ASC').all() as unknown as StaffAccountRow[];
    res.json({
      staff: rows.map((r) => toSafeStaff(r, showComp || r.id === req.execUser!.id)),
    });
  });

  router.post('/staff', requireAuth, (req: AuthenticatedRequest, res) => {
    const actor = req.execUser!;
    const actorRole = req.execRole!;
    const perms = req.execPerms!;
    const roleCode = normalizeRoleCode(cleanStr(req.body?.roleCode, 30));
    const isLeadershipTarget = LEADERSHIP_ROLES.includes(roleCode);

    // STRICT: Only CEO can appoint leadership roles!
    if (isLeadershipTarget && !perms.has('leadership.appoint_remove')) {
      res.status(403).json({ error: 'Only the CEO can appoint leadership members (CEO, CTO, CFO, COO, CMO, HR Manager).' });
      return;
    }
    if (!isLeadershipTarget && !perms.has('staff.manage_non_leadership') && !perms.has('leadership.appoint_remove')) {
      res.status(403).json({ error: 'You do not have permission to create team accounts.' });
      return;
    }

    const username = cleanStr(req.body?.username, 40).toLowerCase().replace(/[^a-z0-9._-]/g, '');
    const fullName = cleanStr(req.body?.fullName, 100);
    const password = typeof req.body?.password === 'string' ? req.body.password.slice(0, 128) : '';
    if (username.length < 2 || fullName.length < 2 || password.length < 8) {
      res.status(400).json({ error: 'Username (2+ chars), full name, and unique password (8+ chars) are required.' });
      return;
    }

    const exists = db.prepare('SELECT id FROM staff_accounts WHERE lower(username) = ?').get(username);
    if (exists) {
      res.status(409).json({ error: `Username "${username}" is already in use.` });
      return;
    }

    const meta = ROLE_META[roleCode];
    const id = `staff_${crypto.randomUUID().slice(0, 12)}`;
    const now = new Date().toISOString();
    const skills = cleanStringArray(req.body?.skills);

    db.prepare(
      `INSERT INTO staff_accounts (
        id, username, full_name, role_code, title, seniority_rank, department,
        email, phone, skills_json, compensation_note, bio, status, password_hash, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?)`
    ).run(
      id,
      username,
      fullName,
      roleCode,
      cleanStr(req.body?.title, 100) || meta.label,
      meta.rank,
      cleanStr(req.body?.department, 80) || meta.department,
      cleanStr(req.body?.email, 160),
      cleanStr(req.body?.phone, 25),
      JSON.stringify(skills),
      perms.has('finance.manage') ? cleanStr(req.body?.compensationNote, 160) : '',
      cleanStr(req.body?.bio, 400),
      hashPassword(password),
      now,
      now
    );

    writeAudit(
      { id: actor.id, name: actor.full_name, role: actorRole },
      isLeadershipTarget ? 'LEADERSHIP_APPOINTED' : 'STAFF_CREATED',
      'staff',
      `Created ${fullName} (@${username}) as ${roleCode}.`,
      getClientIp(req)
    );

    const created = db.prepare('SELECT * FROM staff_accounts WHERE id = ?').get(id) as unknown as StaffAccountRow;
    broadcastAdminEvent('staff:created', toSafeStaff(created, false), (c) => c.perms.has('staff.view'));
    broadcastSiteEvent('site:team_updated', { team: getPublicLeadershipRoster() });
    res.status(201).json({ staff: toSafeStaff(created, perms.has('finance.view_full')) });
  });

  router.patch('/staff/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const actor = req.execUser!;
    const actorRole = req.execRole!;
    const perms = req.execPerms!;
    const targetId = cleanStr(req.params.id, 80);

    const target = db.prepare('SELECT * FROM staff_accounts WHERE id = ?').get(targetId) as
      | StaffAccountRow
      | undefined;
    if (!target) {
      res.status(404).json({ error: 'Team member not found.' });
      return;
    }

    const isSelf = actor.id === target.id;
    const targetRole = normalizeRoleCode(target.role_code);
    const targetIsLeadership = LEADERSHIP_ROLES.includes(targetRole);
    const isCeo = perms.has('leadership.appoint_remove');
    const canManageNonLead = perms.has('staff.manage_non_leadership') && !targetIsLeadership;
    const ctoCanEditTech =
      actorRole === 'CTO' && !targetIsLeadership && (targetRole === 'DEVELOPER' || targetRole === 'TEAM_MEMBER');

    // STRICT CEO PROTECTION SHIELD: Nobody other than the CEO can edit or reset the CEO account
    if (targetRole === 'CEO' && actorRole !== 'CEO') {
      res.status(403).json({ error: 'Protected CEO account: Only the CEO can edit or reset the CEO profile or password.' });
      return;
    }

    // STRICT ANTI-SELF-ESCALATION: nobody can modify their own role or status!
    if (isSelf && req.body?.roleCode !== undefined && normalizeRoleCode(String(req.body.roleCode)) !== targetRole) {
      res.status(403).json({ error: 'Security violation blocked: Users cannot modify their own role or escalate permissions.' });
      return;
    }

    // Leadership profiles can ONLY be edited by CEO (except own email/phone/bio/skills)
    if (targetIsLeadership && !isCeo && !isSelf) {
      res.status(403).json({ error: 'Only the CEO can modify leadership accounts.' });
      return;
    }
    if (!isCeo && !canManageNonLead && !ctoCanEditTech && !isSelf) {
      res.status(403).json({ error: 'Role limitation: You do not have permission to edit this team member.' });
      return;
    }

    let nextRole = targetRole;
    let nextRank = ROLE_META[targetRole].rank;
    if (req.body?.roleCode !== undefined) {
      const requestedRole = normalizeRoleCode(String(req.body.roleCode));
      if (requestedRole !== targetRole) {
        // Assigning or changing ANY leadership role is CEO-only; non-leadership changes require staff.manage_non_leadership
        if (LEADERSHIP_ROLES.includes(requestedRole) || targetIsLeadership) {
          if (!isCeo) {
            res.status(403).json({ error: 'Only the CEO can assign or change leadership roles.' });
            return;
          }
        } else if (!isCeo && !canManageNonLead) {
          res.status(403).json({ error: 'You cannot change this member role.' });
          return;
        }
        nextRole = requestedRole;
        nextRank = ROLE_META[requestedRole].rank;
      }
    }

    let nextStatus = target.status;
    if (req.body?.status !== undefined && !isSelf) {
      const s = req.body.status === 'inactive' ? 'inactive' : 'active';
      if (targetIsLeadership && !isCeo) {
        res.status(403).json({ error: 'Only the CEO can deactivate leadership accounts.' });
        return;
      }
      if (isCeo || canManageNonLead) nextStatus = s;
    }

    let nextHash = target.password_hash;
    let pwdReset = false;
    if (typeof req.body?.newPassword === 'string' && req.body.newPassword.trim().length > 0) {
      if (!isCeo && !canManageNonLead) {
        res.status(403).json({ error: 'You cannot reset passwords for this account.' });
        return;
      }
      const rawNew = req.body.newPassword.trim().slice(0, 128);
      if (rawNew.length < 8) {
        res.status(400).json({ error: 'Reset password must be at least 8 characters.' });
        return;
      }
      nextHash = hashPassword(rawNew, getEnvPasscodeForRole(nextRole));
      pwdReset = true;
    }

    const canEditFull = isCeo || canManageNonLead;
    const nextFullName = canEditFull && req.body?.fullName !== undefined ? cleanStr(req.body.fullName, 100) || target.full_name : target.full_name;
    const nextTitle = canEditFull && req.body?.title !== undefined ? cleanStr(req.body.title, 100) || target.title : target.title;
    const nextDept = canEditFull && req.body?.department !== undefined ? cleanStr(req.body.department, 80) || target.department : target.department;
    const nextEmail = (canEditFull || isSelf) && req.body?.email !== undefined ? cleanStr(req.body.email, 160) : target.email;
    const nextPhone = (canEditFull || isSelf) && req.body?.phone !== undefined ? cleanStr(req.body.phone, 25) : target.phone;
    const nextBio = (canEditFull || isSelf || ctoCanEditTech) && req.body?.bio !== undefined ? cleanStr(req.body.bio, 400) : target.bio;
    const nextSkills = (canEditFull || isSelf || ctoCanEditTech) && req.body?.skills !== undefined
      ? cleanStringArray(req.body.skills)
      : parseJsonArray(target.skills_json);
    const nextComp = perms.has('finance.manage') && req.body?.compensationNote !== undefined
      ? cleanStr(req.body.compensationNote, 160)
      : target.compensation_note;

    db.prepare(
      `UPDATE staff_accounts
       SET full_name = ?, role_code = ?, title = ?, seniority_rank = ?, department = ?,
           email = ?, phone = ?, skills_json = ?, compensation_note = ?, bio = ?,
           status = ?, password_hash = ?, updated_at = ?
       WHERE id = ?`
    ).run(
      nextFullName,
      nextRole,
      nextTitle,
      nextRank,
      nextDept,
      nextEmail,
      nextPhone,
      JSON.stringify(nextSkills),
      nextComp,
      nextBio,
      nextStatus,
      nextHash,
      new Date().toISOString(),
      target.id
    );

    if (pwdReset || nextStatus === 'inactive' || nextRole !== targetRole) {
      revokeUserSessions(target.id);
      clearLoginRateLimitsForStaff(target.username, nextRole);
      if (target.id !== actor.id) {
        disconnectUserSockets(target.id);
      }
    }

    if (pwdReset || nextRole !== targetRole || nextStatus !== target.status) {
      bumpVaultRevision();
    }

    writeAudit(
      { id: actor.id, name: actor.full_name, role: actorRole },
      nextRole !== targetRole ? 'ROLE_CHANGED' : pwdReset ? 'STAFF_PWD_RESET' : 'STAFF_UPDATED',
      'staff',
      `Updated ${nextFullName} (@${target.username}) -> ${nextRole} (${nextStatus}).`,
      getClientIp(req)
    );

    const updated = db.prepare('SELECT * FROM staff_accounts WHERE id = ?').get(target.id) as unknown as StaffAccountRow;
    broadcastAdminEvent('staff:updated', toSafeStaff(updated, false), (c) => c.perms.has('staff.view'));
    if (pwdReset) {
      broadcastAdminEvent('vault:changed', { reason: 'staff_pwd_reset' });
    }
    broadcastSiteEvent('site:team_updated', { team: getPublicLeadershipRoster() });
    res.json({ staff: toSafeStaff(updated, perms.has('finance.view_full') || isSelf) });
  });

  router.delete(
    '/staff/:id',
    requireAuth,
    requireAnyPermission('leadership.appoint_remove'),
    (req: AuthenticatedRequest, res) => {
      const targetId = cleanStr(req.params.id, 80);
      if (targetId === req.execUser!.id) {
        res.status(400).json({ error: 'You cannot remove your own active CEO account.' });
        return;
      }
      const target = db.prepare('SELECT full_name, username, role_code FROM staff_accounts WHERE id = ?').get(targetId) as
        | { full_name: string; username: string; role_code: string }
        | undefined;
      if (!target) {
        res.status(404).json({ error: 'Account not found.' });
        return;
      }
      db.prepare('DELETE FROM staff_accounts WHERE id = ?').run(targetId);
      revokeUserSessions(targetId);
      writeAudit(
        { id: req.execUser!.id, name: req.execUser!.full_name, role: req.execRole! },
        'STAFF_REMOVED',
        'staff',
        `Removed ${target.full_name} (@${target.username}, ${target.role_code}).`,
        getClientIp(req)
      );
      broadcastAdminEvent('staff:deleted', { id: targetId }, (c) => c.perms.has('staff.view'));
      broadcastSiteEvent('site:team_updated', { team: getPublicLeadershipRoster() });
      res.json({ ok: true });
    }
  );

  // --- RECRUITMENT DASHBOARD, SECURE RESUME DOWNLOAD & INVITATIONS ---
  router.get('/recruitment', requireAuth, (req: AuthenticatedRequest, res) => {
    if (!req.execPerms!.has('recruitment.view') && !AUDIT_AUTHORIZED_ROLES.has(req.execRole!)) {
      res.status(403).json({ error: 'Restricted: Authorized leadership or HR access required.' });
      return;
    }
    const rows = db.prepare('SELECT * FROM job_applications ORDER BY submitted_at DESC LIMIT 200').all() as Array<
      Record<string, unknown>
    >;
    const invs = db
      .prepare('SELECT id, application_id, applicant_email, approved_role, status, expires_at, created_at FROM member_invitations ORDER BY created_at DESC LIMIT 100')
      .all();

    res.json({
      applications: rows.map((r) => ({
        ...r,
        skills: parseJsonArray(String(r.skills_json || '[]')),
        hasResume: Boolean(r.resume_stored_name),
      })),
      invitations: invs,
    });
  });

  router.get('/recruitment/:id/resume', requireAuth, requireAnyPermission('recruitment.view'), (req: AuthenticatedRequest, res) => {
    const id = cleanStr(req.params.id, 80);
    const appRow = db
      .prepare('SELECT resume_file_name, resume_stored_name, resume_mime FROM job_applications WHERE id = ?')
      .get(id) as { resume_file_name: string; resume_stored_name: string; resume_mime: string } | undefined;

    if (!appRow || !appRow.resume_stored_name) {
      res.status(404).json({ error: 'No resume uploaded for this application.' });
      return;
    }

    const fullPath = path.resolve(RESUMES_DIR, path.basename(appRow.resume_stored_name));
    if (!fullPath.startsWith(RESUMES_DIR + path.sep) || !fs.existsSync(fullPath)) {
      res.status(404).json({ error: 'Resume file not found.' });
      return;
    }

    res.setHeader('Content-Type', appRow.resume_mime || 'application/octet-stream');
    res.setHeader('Content-Disposition', `attachment; filename="${appRow.resume_file_name.replace(/"/g, '')}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.sendFile(fullPath);
  });

  router.patch('/recruitment/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const actor = req.execUser!;
    const role = req.execRole!;
    const perms = req.execPerms!;
    if (
      !perms.has('recruitment.review') &&
      !perms.has('recruitment.ceo_approve') &&
      !AUDIT_AUTHORIZED_ROLES.has(role)
    ) {
      res.status(403).json({ error: 'Restricted: Authorized leadership or HR review access required.' });
      return;
    }
    const id = cleanStr(req.params.id, 80);

    const existing = db.prepare('SELECT * FROM job_applications WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Application not found.' });
      return;
    }

    const validStatuses = ['pending', 'under_review', 'interview', 'approved', 'rejected'];
    let nextStatus = String(existing.status);
    let approvedByCeoAt = existing.approved_by_ceo_at ? String(existing.approved_by_ceo_at) : null;
    let ceoDecisionNote = String(existing.ceo_decision_note || '');

    if (req.body?.status !== undefined && validStatuses.includes(String(req.body.status))) {
      const requested = String(req.body.status);
      // STRICT: Final Approval is CEO ONLY!
      if (requested === 'approved' && !perms.has('recruitment.ceo_approve')) {
        res.status(403).json({
          error: 'Only the CEO has final approval authority for new members. Move to Interview/Under Review for CEO sign-off.',
        });
        return;
      }
      nextStatus = requested;
      if (requested === 'approved') {
        approvedByCeoAt = new Date().toISOString();
      }
    }

    if (req.body?.ceoDecisionNote !== undefined && perms.has('recruitment.ceo_approve')) {
      ceoDecisionNote = cleanStr(req.body.ceoDecisionNote, 600);
    }

    const hrNotes = req.body?.hrNotes !== undefined ? cleanStr(req.body.hrNotes, 1000) : String(existing.hr_notes || '');
    const interviewDate = req.body?.interviewDate !== undefined ? cleanStr(req.body.interviewDate, 40) : String(existing.interview_date || '');
    let recommendedRole = normalizeRoleCode(String(existing.recommended_role || 'TEAM_MEMBER'));

    if (req.body?.recommendedRole !== undefined) {
      const reqRole = normalizeRoleCode(String(req.body.recommendedRole));
      if (LEADERSHIP_ROLES.includes(reqRole) && !perms.has('leadership.appoint_remove')) {
        res.status(403).json({ error: 'Only the CEO can approve or assign a leadership role.' });
        return;
      }
      recommendedRole = reqRole;
    }

    const now = new Date().toISOString();
    db.prepare(
      `UPDATE job_applications
       SET status = ?, hr_notes = ?, interview_date = ?, recommended_role = ?,
           ceo_decision_note = ?, approved_by_ceo_at = ?, updated_at = ?
       WHERE id = ?`
    ).run(nextStatus, hrNotes, interviewDate, recommendedRole, ceoDecisionNote, approvedByCeoAt, now, id);
    bumpVaultRevision();

    if (nextStatus === 'approved') {
      pushNotification({
        targetRole: 'HR_MANAGER',
        title: 'CEO Approved New Candidate',
        message: `${String(existing.full_name)} was approved by CEO for ${recommendedRole}. Ready to generate secure invitation.`,
        severity: 'success',
        createdBy: actor.full_name,
      });
    }

    writeAudit(
      { id: actor.id, name: actor.full_name, role },
      nextStatus === 'approved' ? 'CANDIDATE_CEO_APPROVED' : 'APPLICATION_UPDATED',
      'recruitment',
      `Application "${String(existing.full_name)}" -> ${nextStatus} (role: ${recommendedRole}).`,
      getClientIp(req)
    );

    const updated = db.prepare('SELECT * FROM job_applications WHERE id = ?').get(id) as Record<string, unknown>;
    const safeUpdated = {
      ...updated,
      skills: parseJsonArray(String(updated.skills_json || '[]')),
      hasResume: Boolean(updated.resume_stored_name),
    };
    broadcastAdminEvent(
      'application:updated',
      safeUpdated,
      (c) => c.perms.has('recruitment.view') || AUDIT_AUTHORIZED_ROLES.has(c.roleCode)
    );
    res.json({ application: safeUpdated });
  });

  // Generate One-Time Secure Onboarding Invitation (ONLY after CEO approval!)
  router.post(
    '/recruitment/:id/invite',
    requireAuth,
    requireAnyPermission('recruitment.invite', 'recruitment.ceo_approve'),
    (req: AuthenticatedRequest, res) => {
      const actor = req.execUser!;
      const role = req.execRole!;
      const id = cleanStr(req.params.id, 80);

      const appRow = db.prepare('SELECT * FROM job_applications WHERE id = ?').get(id) as Record<string, unknown> | undefined;
      if (!appRow) {
        res.status(404).json({ error: 'Application not found.' });
        return;
      }
      if (appRow.status !== 'approved') {
        res.status(403).json({
          error: 'Invitations can ONLY be generated after the CEO grants final approval.',
        });
        return;
      }
      if (Number(appRow.account_activated) === 1) {
        res.status(409).json({ error: 'This applicant has already activated their account.' });
        return;
      }

      const approvedRole = normalizeRoleCode(String(appRow.recommended_role || 'TEAM_MEMBER'));
      if (LEADERSHIP_ROLES.includes(approvedRole) && !req.execPerms!.has('leadership.appoint_remove')) {
        res.status(403).json({ error: 'Only the CEO can issue an invitation for a leadership role.' });
        return;
      }

      // Revoke any older unused invitations for this application
      db.prepare("UPDATE member_invitations SET status = 'revoked' WHERE application_id = ? AND status = 'pending'").run(id);

      const rawToken = crypto.randomBytes(24).toString('hex');
      const tokenHash = sha256Hex(rawToken);
      const now = new Date().toISOString();
      const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
      const invId = `inv_${crypto.randomUUID().slice(0, 12)}`;

      db.prepare(
        `INSERT INTO member_invitations (
          id, application_id, applicant_name, applicant_email, approved_role, token_hash, status, expires_at, created_by, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)`
      ).run(
        invId,
        id,
        String(appRow.full_name),
        String(appRow.email),
        approvedRole,
        tokenHash,
        expiresAt,
        `${actor.full_name} (${role})`,
        now
      );

      writeAudit(
        { id: actor.id, name: actor.full_name, role },
        'INVITATION_ISSUED',
        'recruitment',
        `Issued secure 7-day onboarding invite for ${String(appRow.full_name)} as ${approvedRole}.`,
        getClientIp(req)
      );

      res.status(201).json({
        invitationId: invId,
        inviteCode: rawToken,
        approvedRole,
        applicantName: appRow.full_name,
        applicantEmail: appRow.email,
        expiresAt,
      });
    }
  );

  // --- PROJECTS ---
  router.get('/projects', requireAuth, requireAnyPermission('projects.view_all', 'projects.view_assigned'), (req: AuthenticatedRequest, res) => {
    const user = req.execUser!;
    const rows = db.prepare('SELECT * FROM projects ORDER BY updated_at DESC LIMIT 100').all() as Array<Record<string, unknown>>;
    const mapped: Array<Record<string, unknown> & { assignedIds: string[] }> = rows.map((r) => ({
      ...r,
      assignedIds: parseJsonArray(String(r.assigned_ids_json || '[]')),
    }));
    const visible = req.execPerms!.has('projects.view_all')
      ? mapped
      : mapped.filter((p) => String(p.lead_id || '') === user.id || p.assignedIds.includes(user.id));
    res.json({ projects: visible });
  });

  router.post('/projects', requireAuth, requireAnyPermission('projects.manage'), (req: AuthenticatedRequest, res) => {
    const name = cleanStr(req.body?.name, 120);
    if (name.length < 2) {
      res.status(400).json({ error: 'Project name is required.' });
      return;
    }
    const id = `proj_${crypto.randomUUID().slice(0, 10)}`;
    const now = new Date().toISOString();
    const leadId = cleanStr(req.body?.leadId, 80);
    if (req.execRole !== 'CEO' && isStaffIdCeo(leadId)) {
      res.status(403).json({ error: 'Protected CEO account: Only the CEO can assign the CEO as project lead.' });
      return;
    }
    const leadRow = leadId ? (db.prepare('SELECT full_name FROM staff_accounts WHERE id = ?').get(leadId) as { full_name: string } | undefined) : undefined;
    const assignedIds = cleanStringArray(req.body?.assignedIds, 30, 80);

    db.prepare(
      `INSERT INTO projects (
        id, name, code, category, status, progress_percent, lead_id, lead_name, department,
        assigned_ids_json, due_date, summary, created_by, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      name,
      cleanStr(req.body?.code, 30) || `DS-${Date.now().toString().slice(-4)}`,
      cleanStr(req.body?.category, 60) || 'Web',
      cleanStr(req.body?.status, 30) || 'active',
      Math.max(0, Math.min(100, Math.round(Number(req.body?.progressPercent) || 0))),
      leadId,
      leadRow?.full_name || req.execUser!.full_name,
      cleanStr(req.body?.department, 80) || 'Engineering & Architecture',
      JSON.stringify(assignedIds),
      cleanStr(req.body?.dueDate, 20),
      cleanStr(req.body?.summary, 600),
      `${req.execUser!.full_name} (${req.execRole!})`,
      now,
      now
    );

    writeAudit(
      { id: req.execUser!.id, name: req.execUser!.full_name, role: req.execRole! },
      'PROJECT_CREATED',
      'project',
      `Created project "${name}".`,
      getClientIp(req)
    );
    const created = db.prepare('SELECT * FROM projects WHERE id = ?').get(id) as Record<string, unknown>;
    const payload = { ...created, assignedIds };
    broadcastAdminEvent(
      'project:created',
      payload,
      (c) => c.perms.has('projects.view_all') || c.userId === leadId || assignedIds.includes(c.userId)
    );
    res.status(201).json({ project: payload });
  });

  router.patch('/projects/:id', requireAuth, requireAnyPermission('projects.manage'), (req: AuthenticatedRequest, res) => {
    const id = cleanStr(req.params.id, 80);
    const existing = db.prepare('SELECT * FROM projects WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    if (
      req.execRole !== 'CEO' &&
      (isCeoCreatedRecord(existing.created_by) || isStaffIdCeo(String(existing.lead_id || '')))
    ) {
      res.status(403).json({ error: 'Protected CEO project: Only the CEO can edit projects created or led by the CEO.' });
      return;
    }
    const name = req.body?.name !== undefined ? cleanStr(req.body.name, 120) || String(existing.name) : String(existing.name);
    const category = req.body?.category !== undefined ? cleanStr(req.body.category, 60) || String(existing.category) : String(existing.category);
    const department = req.body?.department !== undefined ? cleanStr(req.body.department, 80) || String(existing.department) : String(existing.department);
    const dueDate = req.body?.dueDate !== undefined ? cleanStr(req.body.dueDate, 20) : String(existing.due_date || '');
    const summary = req.body?.summary !== undefined ? cleanStr(req.body.summary, 600) : String(existing.summary || '');
    const status = req.body?.status !== undefined ? cleanStr(req.body.status, 30) : String(existing.status);
    const progress = req.body?.progressPercent !== undefined
      ? Math.max(0, Math.min(100, Math.round(Number(req.body.progressPercent) || 0)))
      : Number(existing.progress_percent);
    const assignedIds = req.body?.assignedIds !== undefined
      ? cleanStringArray(req.body.assignedIds, 30, 80)
      : parseJsonArray(String(existing.assigned_ids_json || '[]'));

    let leadId = String(existing.lead_id || '');
    let leadName = String(existing.lead_name || '');
    if (req.body?.leadId !== undefined) {
      const requestedLeadId = cleanStr(req.body.leadId, 80);
      if (req.execRole !== 'CEO' && isStaffIdCeo(requestedLeadId)) {
        res.status(403).json({ error: 'Protected CEO account: Only the CEO can assign the CEO as project lead.' });
        return;
      }
      leadId = requestedLeadId;
      const leadRow = leadId
        ? (db.prepare('SELECT full_name FROM staff_accounts WHERE id = ?').get(leadId) as { full_name: string } | undefined)
        : undefined;
      leadName = leadRow?.full_name || leadName;
    }

    db.prepare(
      `UPDATE projects
       SET name = ?, category = ?, department = ?, due_date = ?, summary = ?, status = ?,
           progress_percent = ?, lead_id = ?, lead_name = ?, assigned_ids_json = ?, updated_at = ?
       WHERE id = ?`
    ).run(
      name,
      category,
      department,
      dueDate,
      summary,
      status,
      progress,
      leadId,
      leadName,
      JSON.stringify(assignedIds),
      new Date().toISOString(),
      id
    );
    writeAudit(
      { id: req.execUser!.id, name: req.execUser!.full_name, role: req.execRole! },
      'PROJECT_UPDATED',
      'project',
      `Updated project "${name}" (${status}, ${progress}%).`,
      getClientIp(req)
    );
    const updated = db.prepare('SELECT * FROM projects WHERE id = ?').get(id) as Record<string, unknown>;
    const payload = { ...updated, assignedIds };
    broadcastAdminEvent(
      'project:updated',
      payload,
      (c) => c.perms.has('projects.view_all') || c.userId === leadId || assignedIds.includes(c.userId)
    );
    res.json({ project: payload });
  });

  router.delete('/projects/:id', requireAuth, requireAnyPermission('projects.manage'), (req: AuthenticatedRequest, res) => {
    const id = cleanStr(req.params.id, 80);
    const existing = db.prepare('SELECT name, created_by, lead_id FROM projects WHERE id = ?').get(id) as
      | { name: string; created_by: string; lead_id: string }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    if (
      req.execRole !== 'CEO' &&
      (isCeoCreatedRecord(existing.created_by) || isStaffIdCeo(String(existing.lead_id || '')))
    ) {
      res.status(403).json({ error: 'Protected CEO project: Only the CEO can delete projects created or led by the CEO.' });
      return;
    }
    db.prepare('DELETE FROM projects WHERE id = ?').run(id);
    writeAudit(
      { id: req.execUser!.id, name: req.execUser!.full_name, role: req.execRole! },
      'PROJECT_DELETED',
      'project',
      `Deleted project "${existing.name}".`,
      getClientIp(req)
    );
    broadcastAdminEvent('project:deleted', { id }, () => true);
    res.json({ ok: true });
  });

  // --- TASKS ---
  router.get('/tasks', requireAuth, requireAnyPermission('tasks.view_all', 'tasks.view_assigned'), (req: AuthenticatedRequest, res) => {
    const user = req.execUser!;
    const rows = req.execPerms!.has('tasks.view_all')
      ? db.prepare('SELECT * FROM tasks ORDER BY updated_at DESC LIMIT 200').all()
      : db.prepare('SELECT * FROM tasks WHERE assignee_id = ? ORDER BY updated_at DESC LIMIT 100').all(user.id);
    res.json({ tasks: rows });
  });

  router.post('/tasks', requireAuth, requireAnyPermission('tasks.manage'), (req: AuthenticatedRequest, res) => {
    const title = cleanStr(req.body?.title, 140);
    if (title.length < 2) {
      res.status(400).json({ error: 'Task title is required.' });
      return;
    }
    const id = `tsk_${crypto.randomUUID().slice(0, 10)}`;
    const now = new Date().toISOString();
    const assigneeId = cleanStr(req.body?.assigneeId, 80);
    const assignee = assigneeId
      ? (db.prepare('SELECT full_name, role_code FROM staff_accounts WHERE id = ?').get(assigneeId) as
          | { full_name: string; role_code: string }
          | undefined)
      : undefined;
    if (req.execRole !== 'CEO' && assignee && normalizeRoleCode(assignee.role_code) === 'CEO') {
      res.status(403).json({ error: 'Protected CEO account: Only the CEO can assign tasks to the CEO.' });
      return;
    }
    const projectId = cleanStr(req.body?.projectId, 80);
    const project = projectId
      ? (db.prepare('SELECT name FROM projects WHERE id = ?').get(projectId) as { name: string } | undefined)
      : undefined;

    db.prepare(
      `INSERT INTO tasks (
        id, project_id, project_name, title, description, task_type, priority, status,
        assignee_id, assignee_name, assignee_role, due_date, created_by, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'todo', ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      projectId,
      project?.name || 'General Studio',
      title,
      cleanStr(req.body?.description, 800),
      cleanStr(req.body?.taskType, 40) || 'Engineering',
      cleanStr(req.body?.priority, 20) || 'normal',
      assigneeId,
      assignee?.full_name || 'Unassigned',
      assignee?.role_code || '',
      cleanStr(req.body?.dueDate, 20),
      `${req.execUser!.full_name} (${req.execRole!})`,
      now,
      now
    );

    if (assigneeId) {
      pushNotification({
        targetUserId: assigneeId,
        targetRole: 'USER_ONLY',
        title: 'New Task Assigned',
        message: `You were assigned "${title}" by ${req.execUser!.full_name}.`,
        severity: 'info',
        createdBy: req.execUser!.full_name,
      });
    }
    const createdTask = db.prepare('SELECT * FROM tasks WHERE id = ?').get(id);
    broadcastAdminEvent(
      'task:created',
      createdTask,
      (c) => c.perms.has('tasks.view_all') || c.userId === assigneeId
    );
    res.status(201).json({ task: createdTask });
  });

  router.patch('/tasks/:id', requireAuth, requireAnyPermission('tasks.manage', 'tasks.update_own'), (req: AuthenticatedRequest, res) => {
    const id = cleanStr(req.params.id, 80);
    const existing = db.prepare('SELECT * FROM tasks WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Task not found.' });
      return;
    }
    const isCeoActor = req.execRole === 'CEO';
    const isAssignedToCeo =
      String(existing.assignee_role || '').toUpperCase() === 'CEO' ||
      isStaffIdCeo(String(existing.assignee_id || ''));
    const isCreatedByCeo = isCeoCreatedRecord(existing.created_by);
    const isAssignee = String(existing.assignee_id) === req.execUser!.id;

    // Strict CEO Protection Shield: Nobody other than CEO can edit tasks assigned to the CEO
    if (!isCeoActor && isAssignedToCeo) {
      res.status(403).json({ error: 'Protected CEO task: Only the CEO can edit tasks assigned to the CEO.' });
      return;
    }

    // Tasks created by CEO: assignees may update only status; nobody else may edit details
    const isManager = req.execPerms!.has('tasks.manage');
    if (!isCeoActor && isCreatedByCeo && !isAssignee) {
      res.status(403).json({ error: 'Protected CEO task: Only the CEO can edit tasks created by the CEO.' });
      return;
    }
    if (!isManager && !isAssignee) {
      res.status(403).json({ error: 'You can only update status on tasks assigned to you.' });
      return;
    }
    const validStatuses = ['todo', 'in_progress', 'review', 'done'];
    const status = req.body?.status && validStatuses.includes(String(req.body.status))
      ? String(req.body.status)
      : String(existing.status);

    let title = String(existing.title);
    let description = String(existing.description || '');
    let priority = String(existing.priority || 'normal');
    let taskType = String(existing.task_type || 'Engineering');
    let dueDate = String(existing.due_date || '');
    let assigneeId = String(existing.assignee_id || '');
    let assigneeName = String(existing.assignee_name || 'Unassigned');
    let assigneeRole = String(existing.assignee_role || '');

    const canEditTaskDetails = isManager && (isCeoActor || !isCreatedByCeo);
    if (canEditTaskDetails) {
      if (req.body?.title !== undefined) title = cleanStr(req.body.title, 140) || title;
      if (req.body?.description !== undefined) description = cleanStr(req.body.description, 800);
      if (req.body?.priority !== undefined) priority = cleanStr(req.body.priority, 20) || priority;
      if (req.body?.taskType !== undefined) taskType = cleanStr(req.body.taskType, 40) || taskType;
      if (req.body?.dueDate !== undefined) dueDate = cleanStr(req.body.dueDate, 20);
      if (req.body?.assigneeId !== undefined) {
        const nextAssigneeId = cleanStr(req.body.assigneeId, 80);
        if (!isCeoActor && isStaffIdCeo(nextAssigneeId)) {
          res.status(403).json({ error: 'Protected CEO account: Only the CEO can assign tasks to the CEO.' });
          return;
        }
        assigneeId = nextAssigneeId;
        if (!assigneeId) {
          assigneeName = 'Unassigned';
          assigneeRole = '';
        } else {
          const staffRow = db
            .prepare('SELECT full_name, role_code FROM staff_accounts WHERE id = ?')
            .get(assigneeId) as { full_name: string; role_code: string } | undefined;
          if (staffRow) {
            assigneeName = staffRow.full_name;
            assigneeRole = staffRow.role_code;
          }
        }
      }
    }

    db.prepare(
      `UPDATE tasks
       SET title = ?, description = ?, task_type = ?, priority = ?, status = ?,
           assignee_id = ?, assignee_name = ?, assignee_role = ?, due_date = ?, updated_at = ?
       WHERE id = ?`
    ).run(title, description, taskType, priority, status, assigneeId, assigneeName, assigneeRole, dueDate, new Date().toISOString(), id);

    const updatedTask = db.prepare('SELECT * FROM tasks WHERE id = ?').get(id);
    broadcastAdminEvent(
      'task:updated',
      updatedTask,
      (c) => c.perms.has('tasks.view_all') || c.userId === assigneeId || c.userId === String(existing.assignee_id)
    );
    res.json({ task: updatedTask });
  });

  router.delete('/tasks/:id', requireAuth, requireAnyPermission('tasks.manage'), (req: AuthenticatedRequest, res) => {
    const id = cleanStr(req.params.id, 80);
    const existing = db.prepare('SELECT title, assignee_id, assignee_role, created_by FROM tasks WHERE id = ?').get(id) as
      | { title: string; assignee_id: string; assignee_role: string; created_by: string }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Task not found.' });
      return;
    }
    if (
      req.execRole !== 'CEO' &&
      (String(existing.assignee_role || '').toUpperCase() === 'CEO' ||
        isStaffIdCeo(String(existing.assignee_id || '')) ||
        isCeoCreatedRecord(existing.created_by))
    ) {
      res.status(403).json({ error: 'Protected CEO task: Only the CEO can delete tasks created by or assigned to the CEO.' });
      return;
    }
    db.prepare('DELETE FROM tasks WHERE id = ?').run(id);
    broadcastAdminEvent('task:deleted', { id }, () => true);
    res.json({ ok: true });
  });

  // --- DEPARTMENTS ---
  router.get('/departments', requireAuth, requireAnyPermission('departments.view'), (_req, res) => {
    const rows = db.prepare('SELECT * FROM departments ORDER BY name ASC').all();
    res.json({ departments: rows });
  });

  router.post('/departments', requireAuth, requireAnyPermission('departments.manage'), (req: AuthenticatedRequest, res) => {
    const name = cleanStr(req.body?.name, 80);
    if (name.length < 2) {
      res.status(400).json({ error: 'Department name is required.' });
      return;
    }
    const id = `dept_${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO departments (id, name, head_name, head_role, description, budget_inr, goals, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      name,
      cleanStr(req.body?.headName, 80),
      cleanStr(req.body?.headRole, 40),
      cleanStr(req.body?.description, 300),
      Math.max(0, Number(req.body?.budgetInr) || 0),
      cleanStr(req.body?.goals, 300),
      now
    );
    const createdDept = db.prepare('SELECT * FROM departments WHERE id = ?').get(id);
    broadcastAdminEvent('department:created', createdDept, (c) => c.perms.has('departments.view'));
    res.status(201).json({ department: createdDept });
  });

  router.patch('/departments/:id', requireAuth, requireAnyPermission('departments.manage'), (req: AuthenticatedRequest, res) => {
    const id = cleanStr(req.params.id, 80);
    const existing = db.prepare('SELECT * FROM departments WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Department not found.' });
      return;
    }
    const headName = req.body?.headName !== undefined ? cleanStr(req.body.headName, 80) : String(existing.head_name || '');
    const headRole = req.body?.headRole !== undefined ? cleanStr(req.body.headRole, 40) : String(existing.head_role || '');
    const description = req.body?.description !== undefined ? cleanStr(req.body.description, 300) : String(existing.description || '');
    const budgetInr = req.body?.budgetInr !== undefined ? Math.max(0, Number(req.body.budgetInr) || 0) : Number(existing.budget_inr || 0);
    const goals = req.body?.goals !== undefined ? cleanStr(req.body.goals, 300) : String(existing.goals || '');

    db.prepare(
      `UPDATE departments SET head_name = ?, head_role = ?, description = ?, budget_inr = ?, goals = ?, updated_at = ? WHERE id = ?`
    ).run(headName, headRole, description, budgetInr, goals, new Date().toISOString(), id);

    writeAudit(
      { id: req.execUser!.id, name: req.execUser!.full_name, role: req.execRole! },
      'DEPARTMENT_UPDATED',
      'department',
      `Updated department "${String(existing.name)}" (Head: ${headName}, Budget: ₹${budgetInr}).`,
      getClientIp(req)
    );
    const updatedDept = db.prepare('SELECT * FROM departments WHERE id = ?').get(id);
    broadcastAdminEvent('department:updated', updatedDept, (c) => c.perms.has('departments.view'));
    res.json({ department: updatedDept });
  });

  // --- REAL-TIME LIVE EVENT STREAM (SSE over HTTPS — works seamlessly across all proxies) ---
  router.get('/stream', requireAuth, (req: AuthenticatedRequest, res) => {
    registerAdminSseClient(req, res, {
      userId: req.execUser!.id,
      fullName: req.execUser!.full_name,
      roleCode: req.execRole!,
      perms: req.execPerms!,
    });
  });

  // --- LIVE REAL-WORLD EXCHANGE RATES (INR -> USD/EUR/GBP — CFO & CEO ONLY) ---
  router.get('/fx-rates', requireAuth, requireFinanceRole, async (_req, res) => {
    const fx = await getLiveFxRates();
    res.json(fx);
  });

  // --- FINANCE REPORTS & REAL-WORLD GST LEDGER (STRICTLY CFO & CEO ONLY) ---
  router.get('/finance', requireAuth, requireFinanceRole, (_req: AuthenticatedRequest, res) => {
    backfillFinanceFields();
    const entries = db.prepare('SELECT * FROM finance_entries ORDER BY entry_date DESC, created_at DESC LIMIT 300').all();
    res.json({ entries });
  });

  router.post('/finance', requireAuth, requireFinanceRole, (req: AuthenticatedRequest, res) => {
    const actor = req.execUser!;
    const validTypes = ['income', 'expense', 'invoice', 'payroll', 'targeto_revenue', 'investment', 'paid_for_others'];
    const validStatuses = ['paid', 'pending', 'overdue', 'approved'];
    const validGstRates = [0, 5, 12, 18, 28];
    const entryType = cleanStr(req.body?.entryType, 30);
    const title = cleanStr(req.body?.title, 120);
    const partyName = cleanStr(req.body?.partyName, 120);

    const rawSubtotal = Number(req.body?.subtotalInr ?? req.body?.amountInr);
    const rawGstRate = Number(req.body?.gstRate ?? 0);
    const gstRate = validGstRates.includes(rawGstRate) ? rawGstRate : 0;

    if (!validTypes.includes(entryType) || title.length < 2 || partyName.length < 2 || !Number.isFinite(rawSubtotal) || rawSubtotal <= 0) {
      res.status(400).json({ error: 'Valid finance type, title, party name, and positive INR amount are required.' });
      return;
    }

    const subtotalInr = Math.round(rawSubtotal * 100) / 100;
    const gstAmountInr = Math.round(((subtotalInr * gstRate) / 100) * 100) / 100;
    const totalAmountInr = Math.round((subtotalInr + gstAmountInr) * 100) / 100;

    const requestedStatus = cleanStr(req.body?.paymentStatus, 20) || 'paid';
    const paymentStatus = validStatuses.includes(requestedStatus) ? requestedStatus : 'paid';
    const paymentMethod = cleanStr(req.body?.paymentMethod, 50) || 'UPI';
    const invoiceNumber = cleanStr(req.body?.invoiceNumber, 40) || generateInvoiceNumber();
    const partyGstin = cleanStr(req.body?.partyGstin, 25).toUpperCase();
    const dueDate = cleanStr(req.body?.dueDate, 20);
    const bankAccount = cleanStr(req.body?.bankAccount, 80) || 'Studio Primary Bank / UPI';
    const paidFor =
      cleanStr(req.body?.paidFor, 60) ||
      (entryType === 'paid_for_others'
        ? 'Paid for Others / Client'
        : entryType === 'investment'
        ? 'Investor / Founder Capital'
        : 'Our Company');
    const fundingSource = cleanStr(req.body?.fundingSource, 80);
    const projectName = cleanStr(req.body?.projectName, 80);
    const partyContact = cleanStr(req.body?.partyContact, 80);
    const equityOrTerms = cleanStr(req.body?.equityOrTerms, 120);
    const paidByName = cleanStr(req.body?.paidByName, 80);
    const roundStage = cleanStr(req.body?.roundStage, 60);
    const rawEquityPct = Number(req.body?.equityPercent ?? 0);
    const equityPercent = Number.isFinite(rawEquityPct) ? Math.max(0, Math.min(100, Math.round(rawEquityPct * 100) / 100)) : 0;
    const rawValuationInr = Number(req.body?.valuationInr ?? 0);
    const valuationInr = Number.isFinite(rawValuationInr) ? Math.max(0, Math.round(rawValuationInr * 100) / 100) : 0;
    const capitalAllocation = cleanStr(req.body?.capitalAllocation, 220);

    const id = `fin_${crypto.randomUUID().slice(0, 12)}`;
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO finance_entries (
        id, entry_type, title, category, party_name, amount_inr, subtotal_inr, gst_rate, gst_amount_inr,
        payment_status, payment_method, invoice_number, party_gstin, due_date, bank_account,
        paid_for, funding_source, project_name, party_contact, equity_or_terms, paid_by_name,
        round_stage, equity_percent, valuation_inr, capital_allocation,
        reference_code, entry_date, notes, created_by_id, created_by_name, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      entryType,
      title,
      cleanStr(req.body?.category, 80) || 'General',
      partyName,
      totalAmountInr,
      subtotalInr,
      gstRate,
      gstAmountInr,
      paymentStatus,
      paymentMethod,
      invoiceNumber,
      partyGstin,
      dueDate,
      bankAccount,
      paidFor,
      fundingSource,
      projectName,
      partyContact,
      equityOrTerms,
      paidByName,
      roundStage,
      equityPercent,
      valuationInr,
      capitalAllocation,
      cleanStr(req.body?.referenceCode, 60),
      cleanStr(req.body?.entryDate, 20) || now.slice(0, 10),
      cleanStr(req.body?.notes, 500),
      actor.id,
      `${actor.full_name} (${req.execRole!})`,
      now,
      now
    );

    const created = db.prepare('SELECT * FROM finance_entries WHERE id = ?').get(id);

    const isInvestment = entryType === 'investment';
    writeAudit(
      { id: actor.id, name: actor.full_name, role: req.execRole! },
      isInvestment ? 'INVESTMENT_LOGGED' : 'FINANCE_CREATED',
      'finance',
      isInvestment
        ? `Logged investment ${invoiceNumber} from ${partyName}${roundStage ? ` (${roundStage})` : ''}: ₹${totalAmountInr}${equityPercent > 0 ? `, ${equityPercent}% equity` : ''}${capitalAllocation ? ` · Allocation: ${capitalAllocation}` : ''}.`
        : `Recorded ${entryType} (${paidFor}) ${invoiceNumber} "${title}" ₹${totalAmountInr} (GST ${gstRate}%, ${paymentMethod}).`,
      getClientIp(req)
    );

    broadcastAdminEvent(
      'finance:created',
      created,
      (c) => FINANCE_AUTHORIZED_ROLES.has(c.roleCode)
    );

    res.status(201).json({ entry: created });
  });

  // --- CFO & CEO EXCLUSIVE FINANCE NOTES (PRIVATE FINANCIAL NOTEBOOK) ---
  router.get('/finance/notes', requireAuth, requireFinanceRole, (_req: AuthenticatedRequest, res) => {
    const notes = db.prepare('SELECT * FROM finance_notes ORDER BY updated_at DESC, created_at DESC LIMIT 200').all();
    res.json({ notes });
  });

  router.post('/finance/notes', requireAuth, requireFinanceRole, (req: AuthenticatedRequest, res) => {
    const actor = req.execUser!;
    const title = cleanStr(req.body?.title, 120);
    const category = cleanStr(req.body?.category, 50) || 'General';
    const content = cleanStr(req.body?.content, 2000);
    if (title.length < 2 || content.length < 2) {
      res.status(400).json({ error: 'Please enter both a finance note title and note details.' });
      return;
    }

    const id = `fnote_${crypto.randomUUID().slice(0, 12)}`;
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO finance_notes (
        id, title, category, content, author_id, author_name, author_role, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(id, title, category, content, actor.id, actor.full_name, req.execRole!, now, now);

    const note = db.prepare('SELECT * FROM finance_notes WHERE id = ?').get(id);

    writeAudit(
      { id: actor.id, name: actor.full_name, role: req.execRole! },
      'FINANCE_NOTE_CREATED',
      'finance',
      `Added finance note "${title}" (${category}).`,
      getClientIp(req)
    );

    broadcastAdminEvent(
      'finance_note:created',
      note,
      (c) => FINANCE_AUTHORIZED_ROLES.has(c.roleCode)
    );

    res.status(201).json({ note });
  });

  router.patch('/finance/notes/:id', requireAuth, requireFinanceRole, (req: AuthenticatedRequest, res) => {
    const id = cleanStr(req.params.id, 80);
    const existing = db.prepare('SELECT * FROM finance_notes WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Finance note not found.' });
      return;
    }

    const title =
      req.body?.title !== undefined && cleanStr(req.body.title, 120).length >= 2
        ? cleanStr(req.body.title, 120)
        : String(existing.title);
    const category =
      req.body?.category !== undefined && cleanStr(req.body.category, 50).length > 0
        ? cleanStr(req.body.category, 50)
        : String(existing.category || 'General');
    const content =
      req.body?.content !== undefined && cleanStr(req.body.content, 2000).length >= 2
        ? cleanStr(req.body.content, 2000)
        : String(existing.content);

    const now = new Date().toISOString();
    db.prepare(
      `UPDATE finance_notes SET title = ?, category = ?, content = ?, updated_at = ? WHERE id = ?`
    ).run(title, category, content, now, id);

    const note = db.prepare('SELECT * FROM finance_notes WHERE id = ?').get(id);

    writeAudit(
      { id: req.execUser!.id, name: req.execUser!.full_name, role: req.execRole! },
      'FINANCE_NOTE_UPDATED',
      'finance',
      `Updated finance note "${title}" (${category}).`,
      getClientIp(req)
    );

    broadcastAdminEvent(
      'finance_note:updated',
      note,
      (c) => FINANCE_AUTHORIZED_ROLES.has(c.roleCode)
    );

    res.json({ note });
  });

  router.delete('/finance/notes/:id', requireAuth, requireFinanceRole, (req: AuthenticatedRequest, res) => {
    const id = cleanStr(req.params.id, 80);
    const existing = db.prepare('SELECT title FROM finance_notes WHERE id = ?').get(id) as { title: string } | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Finance note not found.' });
      return;
    }
    db.prepare('DELETE FROM finance_notes WHERE id = ?').run(id);
    writeAudit(
      { id: req.execUser!.id, name: req.execUser!.full_name, role: req.execRole! },
      'FINANCE_NOTE_DELETED',
      'finance',
      `Deleted finance note "${existing.title}".`,
      getClientIp(req)
    );
    broadcastAdminEvent(
      'finance_note:deleted',
      { id },
      (c) => FINANCE_AUTHORIZED_ROLES.has(c.roleCode)
    );
    res.json({ ok: true });
  });

  router.patch('/finance/:id', requireAuth, requireFinanceRole, (req: AuthenticatedRequest, res) => {
    const id = cleanStr(req.params.id, 80);
    const existing = db.prepare('SELECT * FROM finance_entries WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Entry not found.' });
      return;
    }
    const validTypes = ['income', 'expense', 'invoice', 'payroll', 'targeto_revenue', 'investment', 'paid_for_others'];
    const validStatuses = ['paid', 'pending', 'overdue', 'approved'];
    const validGstRates = [0, 5, 12, 18, 28];

    const entryType =
      req.body?.entryType !== undefined && validTypes.includes(String(req.body.entryType))
        ? String(req.body.entryType)
        : String(existing.entry_type);
    const title =
      req.body?.title !== undefined && cleanStr(req.body.title, 120).length >= 2
        ? cleanStr(req.body.title, 120)
        : String(existing.title);
    const category =
      req.body?.category !== undefined && cleanStr(req.body.category, 80).length > 0
        ? cleanStr(req.body.category, 80)
        : String(existing.category || 'General');
    const partyName =
      req.body?.partyName !== undefined && cleanStr(req.body.partyName, 120).length >= 2
        ? cleanStr(req.body.partyName, 120)
        : String(existing.party_name);

    const paymentStatus = validStatuses.includes(String(req.body?.paymentStatus))
      ? String(req.body.paymentStatus)
      : String(existing.payment_status);

    const incomingSubtotal = req.body?.subtotalInr ?? req.body?.amountInr;
    const nextSubtotal =
      incomingSubtotal !== undefined && Number.isFinite(Number(incomingSubtotal)) && Number(incomingSubtotal) > 0
        ? Math.round(Number(incomingSubtotal) * 100) / 100
        : Number(existing.subtotal_inr || existing.amount_inr);

    const nextGstRate =
      req.body?.gstRate !== undefined && validGstRates.includes(Number(req.body.gstRate))
        ? Number(req.body.gstRate)
        : Number(existing.gst_rate || 0);

    const nextGstAmount = Math.round(((nextSubtotal * nextGstRate) / 100) * 100) / 100;
    const nextTotal = Math.round((nextSubtotal + nextGstAmount) * 100) / 100;

    const paymentMethod = req.body?.paymentMethod !== undefined ? cleanStr(req.body.paymentMethod, 50) || String(existing.payment_method) : String(existing.payment_method || 'UPI');
    const referenceCode = req.body?.referenceCode !== undefined ? cleanStr(req.body.referenceCode, 60) : String(existing.reference_code || '');
    const partyGstin = req.body?.partyGstin !== undefined ? cleanStr(req.body.partyGstin, 25).toUpperCase() : String(existing.party_gstin || '');
    const entryDate = req.body?.entryDate !== undefined && cleanStr(req.body.entryDate, 20) ? cleanStr(req.body.entryDate, 20) : String(existing.entry_date || '');
    const dueDate = req.body?.dueDate !== undefined ? cleanStr(req.body.dueDate, 20) : String(existing.due_date || '');
    const bankAccount = req.body?.bankAccount !== undefined ? cleanStr(req.body.bankAccount, 80) || String(existing.bank_account) : String(existing.bank_account || 'Studio Primary Bank / UPI');
    const paidFor = req.body?.paidFor !== undefined ? cleanStr(req.body.paidFor, 60) || String(existing.paid_for || 'Our Company') : String(existing.paid_for || 'Our Company');
    const fundingSource = req.body?.fundingSource !== undefined ? cleanStr(req.body.fundingSource, 80) : String(existing.funding_source || '');
    const projectName = req.body?.projectName !== undefined ? cleanStr(req.body.projectName, 80) : String(existing.project_name || '');
    const partyContact = req.body?.partyContact !== undefined ? cleanStr(req.body.partyContact, 80) : String(existing.party_contact || '');
    const equityOrTerms = req.body?.equityOrTerms !== undefined ? cleanStr(req.body.equityOrTerms, 120) : String(existing.equity_or_terms || '');
    const paidByName = req.body?.paidByName !== undefined ? cleanStr(req.body.paidByName, 80) : String(existing.paid_by_name || '');
    const roundStage = req.body?.roundStage !== undefined ? cleanStr(req.body.roundStage, 60) : String(existing.round_stage || '');
    const equityPercent =
      req.body?.equityPercent !== undefined && Number.isFinite(Number(req.body.equityPercent))
        ? Math.max(0, Math.min(100, Math.round(Number(req.body.equityPercent) * 100) / 100))
        : Number(existing.equity_percent || 0);
    const valuationInr =
      req.body?.valuationInr !== undefined && Number.isFinite(Number(req.body.valuationInr))
        ? Math.max(0, Math.round(Number(req.body.valuationInr) * 100) / 100)
        : Number(existing.valuation_inr || 0);
    const capitalAllocation =
      req.body?.capitalAllocation !== undefined
        ? cleanStr(req.body.capitalAllocation, 220)
        : String(existing.capital_allocation || '');
    const notes = req.body?.notes !== undefined ? cleanStr(req.body.notes, 500) : String(existing.notes || '');

    db.prepare(
      `UPDATE finance_entries
       SET entry_type = ?, title = ?, category = ?, party_name = ?,
           payment_status = ?, subtotal_inr = ?, gst_rate = ?, gst_amount_inr = ?, amount_inr = ?,
           payment_method = ?, reference_code = ?, party_gstin = ?, entry_date = ?, due_date = ?, bank_account = ?,
           paid_for = ?, funding_source = ?, project_name = ?, party_contact = ?, equity_or_terms = ?, paid_by_name = ?,
           round_stage = ?, equity_percent = ?, valuation_inr = ?, capital_allocation = ?,
           notes = ?, updated_at = ?
       WHERE id = ?`
    ).run(
      entryType,
      title,
      category,
      partyName,
      paymentStatus,
      nextSubtotal,
      nextGstRate,
      nextGstAmount,
      nextTotal,
      paymentMethod,
      referenceCode,
      partyGstin,
      entryDate,
      dueDate,
      bankAccount,
      paidFor,
      fundingSource,
      projectName,
      partyContact,
      equityOrTerms,
      paidByName,
      roundStage,
      equityPercent,
      valuationInr,
      capitalAllocation,
      notes,
      new Date().toISOString(),
      id
    );

    const updated = db.prepare('SELECT * FROM finance_entries WHERE id = ?').get(id);

    writeAudit(
      { id: req.execUser!.id, name: req.execUser!.full_name, role: req.execRole! },
      entryType === 'investment' ? 'INVESTMENT_UPDATED' : 'FINANCE_UPDATED',
      'finance',
      entryType === 'investment'
        ? `Updated investment "${title}" (${partyName}${roundStage ? `, ${roundStage}` : ''}) -> ${paymentStatus}, ₹${nextTotal}${equityPercent > 0 ? `, ${equityPercent}% equity` : ''}.`
        : `Updated "${title}" (${paidFor}) -> ${paymentStatus}, ₹${nextTotal} (${paymentMethod}).`,
      getClientIp(req)
    );

    broadcastAdminEvent(
      'finance:updated',
      updated,
      (c) => FINANCE_AUTHORIZED_ROLES.has(c.roleCode)
    );

    res.json({ entry: updated });
  });

  router.delete('/finance/:id', requireAuth, requireFinanceRole, (req: AuthenticatedRequest, res) => {
    const id = cleanStr(req.params.id, 80);
    const existing = db.prepare('SELECT title, payment_status, created_by_id FROM finance_entries WHERE id = ?').get(id) as
      | { title: string; payment_status: string; created_by_id: string }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Entry not found.' });
      return;
    }
    db.prepare('DELETE FROM finance_entries WHERE id = ?').run(id);
    writeAudit(
      { id: req.execUser!.id, name: req.execUser!.full_name, role: req.execRole! },
      'FINANCE_DELETED',
      'finance',
      `Deleted finance record "${existing.title}".`,
      getClientIp(req)
    );
    broadcastAdminEvent(
      'finance:deleted',
      { id },
      (c) => FINANCE_AUTHORIZED_ROLES.has(c.roleCode)
    );
    res.json({ ok: true });
  });

  // --- MARKETING ANALYTICS (CMO & CEO) ---
  router.get('/marketing', requireAuth, requireAnyPermission('marketing.view'), (_req, res) => {
    const campaigns = db.prepare('SELECT * FROM marketing_campaigns ORDER BY updated_at DESC LIMIT 100').all();
    res.json({ campaigns });
  });

  router.post('/marketing', requireAuth, requireAnyPermission('marketing.manage'), (req: AuthenticatedRequest, res) => {
    const name = cleanStr(req.body?.name, 120);
    const channel = cleanStr(req.body?.channel, 80);
    if (name.length < 2 || channel.length < 2) {
      res.status(400).json({ error: 'Campaign name and channel are required.' });
      return;
    }
    const id = `mkt_${crypto.randomUUID().slice(0, 10)}`;
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO marketing_campaigns (
        id, name, channel, status, budget_inr, spent_inr, impressions, leads_generated, conversions,
        start_date, notes, updated_by, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      name,
      channel,
      cleanStr(req.body?.status, 30) || 'active',
      Math.max(0, Number(req.body?.budgetInr) || 0),
      Math.max(0, Number(req.body?.spentInr) || 0),
      Math.max(0, Math.round(Number(req.body?.impressions) || 0)),
      Math.max(0, Math.round(Number(req.body?.leadsGenerated) || 0)),
      Math.max(0, Math.round(Number(req.body?.conversions) || 0)),
      cleanStr(req.body?.startDate, 20) || now.slice(0, 10),
      cleanStr(req.body?.notes, 500),
      `${req.execUser!.full_name} (${req.execRole!})`,
      now,
      now
    );
    writeAudit(
      { id: req.execUser!.id, name: req.execUser!.full_name, role: req.execRole! },
      'MARKETING_CREATED',
      'marketing',
      `Created campaign "${name}" on ${channel}.`,
      getClientIp(req)
    );
    const createdCampaign = db.prepare('SELECT * FROM marketing_campaigns WHERE id = ?').get(id);
    broadcastAdminEvent('marketing:created', createdCampaign, (c) => c.perms.has('marketing.view'));
    res.status(201).json({ campaign: createdCampaign });
  });

  router.patch('/marketing/:id', requireAuth, requireAnyPermission('marketing.manage'), (req: AuthenticatedRequest, res) => {
    const id = cleanStr(req.params.id, 80);
    const existing = db.prepare('SELECT * FROM marketing_campaigns WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Campaign not found.' });
      return;
    }
    db.prepare(
      `UPDATE marketing_campaigns
       SET name = ?, channel = ?, status = ?, budget_inr = ?, spent_inr = ?, impressions = ?,
           leads_generated = ?, conversions = ?, notes = ?, updated_by = ?, updated_at = ?
       WHERE id = ?`
    ).run(
      req.body?.name !== undefined ? cleanStr(req.body.name, 120) || String(existing.name) : String(existing.name),
      req.body?.channel !== undefined ? cleanStr(req.body.channel, 80) || String(existing.channel) : String(existing.channel),
      req.body?.status !== undefined ? cleanStr(req.body.status, 30) : String(existing.status),
      req.body?.budgetInr !== undefined ? Math.max(0, Number(req.body.budgetInr) || 0) : Number(existing.budget_inr),
      req.body?.spentInr !== undefined ? Math.max(0, Number(req.body.spentInr) || 0) : Number(existing.spent_inr),
      req.body?.impressions !== undefined ? Math.max(0, Math.round(Number(req.body.impressions) || 0)) : Number(existing.impressions),
      req.body?.leadsGenerated !== undefined ? Math.max(0, Math.round(Number(req.body.leadsGenerated) || 0)) : Number(existing.leads_generated),
      req.body?.conversions !== undefined ? Math.max(0, Math.round(Number(req.body.conversions) || 0)) : Number(existing.conversions),
      req.body?.notes !== undefined ? cleanStr(req.body.notes, 500) : String(existing.notes || ''),
      `${req.execUser!.full_name} (${req.execRole!})`,
      new Date().toISOString(),
      id
    );
    const updatedCampaign = db.prepare('SELECT * FROM marketing_campaigns WHERE id = ?').get(id);
    broadcastAdminEvent('marketing:updated', updatedCampaign, (c) => c.perms.has('marketing.view'));
    res.json({ campaign: updatedCampaign });
  });

  router.delete('/marketing/:id', requireAuth, requireAnyPermission('marketing.manage'), (req: AuthenticatedRequest, res) => {
    const id = cleanStr(req.params.id, 80);
    const existing = db.prepare('SELECT name FROM marketing_campaigns WHERE id = ?').get(id) as { name: string } | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Campaign not found.' });
      return;
    }
    db.prepare('DELETE FROM marketing_campaigns WHERE id = ?').run(id);
    writeAudit(
      { id: req.execUser!.id, name: req.execUser!.full_name, role: req.execRole! },
      'MARKETING_DELETED',
      'marketing',
      `Deleted campaign "${existing.name}".`,
      getClientIp(req)
    );
    broadcastAdminEvent('marketing:deleted', { id }, (c) => c.perms.has('marketing.view'));
    res.json({ ok: true });
  });

  // --- ATTENDANCE ---
  router.get('/attendance', requireAuth, requireAnyPermission('attendance.view_all', 'attendance.self'), (req: AuthenticatedRequest, res) => {
    const rows = req.execPerms!.has('attendance.view_all')
      ? db.prepare('SELECT * FROM attendance_logs ORDER BY work_date DESC, check_in_at DESC LIMIT 500').all()
      : db.prepare('SELECT * FROM attendance_logs WHERE staff_id = ? ORDER BY work_date DESC LIMIT 90').all(req.execUser!.id);
    res.json({ logs: rows });
  });

  router.post('/attendance/check', requireAuth, requireAnyPermission('attendance.self'), (req: AuthenticatedRequest, res) => {
    const user = req.execUser!;
    const role = req.execRole!;
    const action = req.body?.action === 'checkout' ? 'checkout' : 'checkin';
    const note = cleanStr(req.body?.note, 200);
    const now = new Date().toISOString();
    const today = now.slice(0, 10);

    const existing = db
      .prepare('SELECT * FROM attendance_logs WHERE staff_id = ? AND work_date = ?')
      .get(user.id, today) as Record<string, unknown> | undefined;

    if (!existing) {
      const id = `att_${crypto.randomUUID().slice(0, 10)}`;
      db.prepare(
        `INSERT INTO attendance_logs (id, staff_id, staff_name, staff_role, work_date, check_in_at, check_out_at, status, note, updated_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'present', ?, ?)`
      ).run(id, user.id, user.full_name, role, today, now, action === 'checkout' ? now : null, note, user.full_name);
    } else if (action === 'checkout') {
      db.prepare('UPDATE attendance_logs SET check_out_at = ?, note = ?, updated_by = ? WHERE id = ?').run(
        now,
        note || String(existing.note || ''),
        user.full_name,
        String(existing.id)
      );
    } else {
      db.prepare("UPDATE attendance_logs SET check_out_at = NULL, status = 'present', note = ?, updated_by = ? WHERE id = ?").run(
        note || String(existing.note || ''),
        user.full_name,
        String(existing.id)
      );
    }

    const record = db.prepare('SELECT * FROM attendance_logs WHERE staff_id = ? AND work_date = ?').get(user.id, today);
    bumpVaultRevision();
    broadcastAdminEvent(
      'attendance:updated',
      record,
      (c) => c.perms.has('attendance.view_all') || c.userId === user.id
    );
    broadcastAdminEvent('vault:changed', { reason: 'attendance_manual' });
    res.json({ record });
  });

  // --- INQUIRIES & STUDENTS ---
  router.get('/inquiries', requireAuth, (req: AuthenticatedRequest, res) => {
    const rows = req.execPerms!.has('inquiries.view_all')
      ? db.prepare('SELECT * FROM studio_inquiries ORDER BY escalated_to_senior DESC, created_at DESC LIMIT 200').all()
      : db.prepare('SELECT * FROM studio_inquiries WHERE assigned_to_id = ? ORDER BY created_at DESC LIMIT 100').all(req.execUser!.id);
    res.json({ inquiries: rows, seniorMost: getSeniorMostExecutive() });
  });

  router.patch('/inquiries/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const actor = req.execUser!;
    const perms = req.execPerms!;
    const id = cleanStr(req.params.id, 80);
    const existing = db.prepare('SELECT * FROM studio_inquiries WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Inquiry not found.' });
      return;
    }
    const isAssignee = String(existing.assigned_to_id) === actor.id;
    if (!perms.has('inquiries.view_all') && !isAssignee) {
      res.status(403).json({ error: 'No permission to update this inquiry.' });
      return;
    }

    const canTriage = perms.has('inquiries.triage');
    const status = (canTriage || isAssignee) && req.body?.status ? cleanStr(req.body.status, 30) : String(existing.status);
    const priority = canTriage && req.body?.priority ? cleanStr(req.body.priority, 20) : String(existing.priority);
    const internalNotes = req.body?.internalNotes !== undefined ? cleanStr(req.body.internalNotes, 1000) : String(existing.internal_notes);

    let assignedToId = String(existing.assigned_to_id || '');
    let assignedToName = String(existing.assigned_to_name || '');
    let assignedToRole = String(existing.assigned_to_role || '');
    if (canTriage && req.body?.assignedToId !== undefined) {
      const sid = cleanStr(req.body.assignedToId, 80);
      if (!sid) {
        assignedToId = assignedToName = assignedToRole = '';
      } else {
        const s = db.prepare('SELECT id, full_name, role_code FROM staff_accounts WHERE id = ?').get(sid) as
          | { id: string; full_name: string; role_code: string }
          | undefined;
        if (s) {
          assignedToId = s.id;
          assignedToName = s.full_name;
          assignedToRole = s.role_code;
        }
      }
    }

    let escalated = Number(existing.escalated_to_senior) === 1 ? 1 : 0;
    if (req.body?.escalatedToSenior !== undefined) {
      if (req.body.escalatedToSenior) escalated = 1;
      else if (perms.has('inquiries.ceo_signoff')) escalated = 0;
    }

    let seniorStatus = String(existing.senior_status || 'pending');
    let seniorRemark = String(existing.senior_remark || '');
    let reviewedAt = existing.reviewed_by_senior_at ? String(existing.reviewed_by_senior_at) : null;
    if (req.body?.seniorStatus !== undefined || req.body?.seniorRemark !== undefined) {
      if (!perms.has('inquiries.ceo_signoff')) {
        res.status(403).json({ error: 'Only the CEO can submit Senior Sign-Off.' });
        return;
      }
      if (req.body?.seniorStatus) seniorStatus = cleanStr(req.body.seniorStatus, 30);
      if (req.body?.seniorRemark !== undefined) seniorRemark = cleanStr(req.body.seniorRemark, 600);
      reviewedAt = new Date().toISOString();
    }

    db.prepare(
      `UPDATE studio_inquiries
       SET status = ?, priority = ?, assigned_to_id = ?, assigned_to_name = ?, assigned_to_role = ?,
           escalated_to_senior = ?, senior_status = ?, senior_remark = ?, internal_notes = ?,
           reviewed_by_senior_at = ?, updated_at = ?
       WHERE id = ?`
    ).run(status, priority, assignedToId, assignedToName, assignedToRole, escalated, seniorStatus, seniorRemark, internalNotes, reviewedAt, new Date().toISOString(), id);

    const updatedInquiry = db.prepare('SELECT * FROM studio_inquiries WHERE id = ?').get(id);
    broadcastAdminEvent(
      'inquiry:updated',
      updatedInquiry,
      (c) => c.perms.has('inquiries.view_all') || c.userId === assignedToId
    );
    res.json({ inquiry: updatedInquiry });
  });

  router.get('/students', requireAuth, requireAnyPermission('students.view'), (_req, res) => {
    const rows = db.prepare('SELECT * FROM student_records ORDER BY updated_at DESC LIMIT 200').all() as Array<Record<string, unknown>>;
    res.json({ students: rows.map((r) => ({ ...r, skills: parseJsonArray(String(r.skills_json || '[]')) })) });
  });

  router.post('/students', requireAuth, requireAnyPermission('students.manage'), (req: AuthenticatedRequest, res) => {
    const fullName = cleanStr(req.body?.fullName, 100);
    if (fullName.length < 2) {
      res.status(400).json({ error: 'Student full name is required.' });
      return;
    }
    const id = `stu_${crypto.randomUUID().slice(0, 12)}`;
    const now = new Date().toISOString();
    const canFee = req.execPerms!.has('students.edit_fees');
    db.prepare(
      `INSERT INTO student_records (
        id, full_name, email, phone, program, plan_tier, batch_or_school, city,
        skills_json, fee_paid_inr, fee_due_inr, status, progress_percent, mentor_name, notes, updated_by, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      fullName,
      cleanStr(req.body?.email, 160),
      cleanStr(req.body?.phone, 25),
      cleanStr(req.body?.program, 80) || 'Targeto NEET UG',
      cleanStr(req.body?.planTier, 40) || 'Targeto Pro',
      cleanStr(req.body?.batchOrSchool, 100),
      cleanStr(req.body?.city, 80),
      JSON.stringify(cleanStringArray(req.body?.skills)),
      canFee ? Math.max(0, Number(req.body?.feePaidInr) || 0) : 0,
      canFee ? Math.max(0, Number(req.body?.feeDueInr) || 0) : 0,
      Math.max(0, Math.min(100, Math.round(Number(req.body?.progressPercent) || 0))),
      cleanStr(req.body?.mentorName, 80),
      cleanStr(req.body?.notes, 600),
      `${req.execUser!.full_name} (${req.execRole!})`,
      now,
      now
    );
    const created = db.prepare('SELECT * FROM student_records WHERE id = ?').get(id) as Record<string, unknown>;
    const payload = { ...created, skills: parseJsonArray(String(created.skills_json || '[]')) };
    broadcastAdminEvent('student:created', payload, (c) => c.perms.has('students.view'));
    res.status(201).json({ student: payload });
  });

  router.patch('/students/:id', requireAuth, requireAnyPermission('students.manage', 'students.edit_fees'), (req: AuthenticatedRequest, res) => {
    const id = cleanStr(req.params.id, 80);
    const existing = db.prepare('SELECT * FROM student_records WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }
    const canAcad = req.execPerms!.has('students.manage');
    const canFee = req.execPerms!.has('students.edit_fees');
    db.prepare(
      `UPDATE student_records
       SET full_name = ?, program = ?, progress_percent = ?, fee_paid_inr = ?, fee_due_inr = ?, notes = ?, updated_by = ?, updated_at = ?
       WHERE id = ?`
    ).run(
      canAcad && req.body?.fullName ? cleanStr(req.body.fullName, 100) : String(existing.full_name),
      canAcad && req.body?.program ? cleanStr(req.body.program, 80) : String(existing.program),
      canAcad && req.body?.progressPercent !== undefined ? Math.max(0, Math.min(100, Math.round(Number(req.body.progressPercent) || 0))) : Number(existing.progress_percent),
      canFee && req.body?.feePaidInr !== undefined ? Math.max(0, Number(req.body.feePaidInr) || 0) : Number(existing.fee_paid_inr),
      canFee && req.body?.feeDueInr !== undefined ? Math.max(0, Number(req.body.feeDueInr) || 0) : Number(existing.fee_due_inr),
      req.body?.notes !== undefined ? cleanStr(req.body.notes, 600) : String(existing.notes),
      `${req.execUser!.full_name} (${req.execRole!})`,
      new Date().toISOString(),
      id
    );
    const updated = db.prepare('SELECT * FROM student_records WHERE id = ?').get(id) as Record<string, unknown>;
    const payload = { ...updated, skills: parseJsonArray(String(updated.skills_json || '[]')) };
    broadcastAdminEvent('student:updated', payload, (c) => c.perms.has('students.view'));
    res.json({ student: payload });
  });

  router.delete('/students/:id', requireAuth, requireAnyPermission('students.delete'), (req: AuthenticatedRequest, res) => {
    const id = cleanStr(req.params.id, 80);
    const existing = db.prepare('SELECT full_name FROM student_records WHERE id = ?').get(id) as { full_name: string } | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }
    db.prepare('DELETE FROM student_records WHERE id = ?').run(id);
    writeAudit(
      { id: req.execUser!.id, name: req.execUser!.full_name, role: req.execRole! },
      'STUDENT_DELETED',
      'student',
      `Removed student record "${existing.full_name}".`,
      getClientIp(req)
    );
    broadcastAdminEvent('student:deleted', { id }, (c) => c.perms.has('students.view'));
    res.json({ ok: true });
  });

  // --- NOTIFICATIONS ---
  router.get('/notifications', requireAuth, requireAnyPermission('notifications.view'), (req: AuthenticatedRequest, res) => {
    const rows = db
      .prepare(
        `SELECT * FROM notifications
         WHERE target_role = 'ALL' OR target_role = ? OR target_user_id = ?
         ORDER BY created_at DESC LIMIT 80`
      )
      .all(req.execRole!, req.execUser!.id);
    res.json({ notifications: rows });
  });

  router.post('/notifications', requireAuth, requireAnyPermission('notifications.broadcast'), (req: AuthenticatedRequest, res) => {
    const title = cleanStr(req.body?.title, 120);
    const message = cleanStr(req.body?.message, 400);
    const targetRole = cleanStr(req.body?.targetRole, 40) || 'ALL';
    if (title.length < 2 || message.length < 5) {
      res.status(400).json({ error: 'Notification title and message are required.' });
      return;
    }
    pushNotification({
      targetRole,
      title,
      message,
      severity: req.body?.severity === 'warning' ? 'warning' : 'info',
      createdBy: `${req.execUser!.full_name} (${req.execRole!})`,
    });
    res.status(201).json({ ok: true });
  });

  router.patch('/notifications/read-all', requireAuth, (req: AuthenticatedRequest, res) => {
    db.prepare("UPDATE notifications SET is_read = 1 WHERE target_role = 'ALL' OR target_role = ? OR target_user_id = ?").run(
      req.execRole!,
      req.execUser!.id
    );
    res.json({ ok: true });
  });

  // --- SECURITY & AUDIT LOGS (Strictly CEO, CTO, CFO, and COO ONLY) ---
  router.get('/audit', requireAuth, (req: AuthenticatedRequest, res) => {
    if (!req.execRole || !AUDIT_AUTHORIZED_ROLES.has(req.execRole)) {
      res.status(403).json({
        error: 'Security & Audit Logs are strictly restricted to CEO, CTO, CFO, and COO.',
      });
      return;
    }
    const logs = db.prepare('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 150').all();
    res.json({ logs });
  });

  // --- CEO ORGANIZATION-WIDE PERMISSIONS SETTINGS ---
  router.get('/settings/permissions', requireAuth, requireAnyPermission('org.manage_permissions'), (_req, res) => {
    const overrides = loadPermissionOverrides();
    const matrix: Record<string, PermissionKey[]> = {};
    for (const r of ALL_ROLE_CODES) {
      matrix[r] = resolveEffectivePermissions(r, overrides);
    }
    res.json({
      roles: ALL_ROLE_CODES.map((code) => ({ code, ...ROLE_META[code] })),
      configurablePermissions: CONFIGURABLE_PERMISSIONS,
      ceoOnlyPermissions: Array.from(CEO_ONLY_PERMISSIONS),
      matrix,
    });
  });

  router.put('/settings/permissions', requireAuth, requireAnyPermission('org.manage_permissions'), (req: AuthenticatedRequest, res) => {
    const roleCode = normalizeRoleCode(cleanStr(req.body?.roleCode, 30));
    const permissionKey = cleanStr(req.body?.permissionKey, 60) as PermissionKey;
    const enabled = Boolean(req.body?.enabled);

    if (roleCode === 'CEO') {
      res.status(400).json({ error: 'CEO retains full organization-wide authority and cannot be restricted.' });
      return;
    }
    if (CEO_ONLY_PERMISSIONS.has(permissionKey)) {
      res.status(403).json({ error: 'CEO-only governance permissions cannot be delegated to other roles.' });
      return;
    }
    const allowedKeys = new Set(CONFIGURABLE_PERMISSIONS.map((c) => c.key));
    if (!allowedKeys.has(permissionKey)) {
      res.status(400).json({ error: 'Invalid configurable permission key.' });
      return;
    }

    db.prepare(
      `INSERT OR REPLACE INTO role_permission_overrides (role_code, permission_key, enabled, updated_by, updated_at)
       VALUES (?, ?, ?, ?, ?)`
    ).run(roleCode, permissionKey, enabled ? 1 : 0, req.execUser!.full_name, new Date().toISOString());

    writeAudit(
      { id: req.execUser!.id, name: req.execUser!.full_name, role: 'CEO' },
      'ORG_PERMISSION_UPDATED',
      'security',
      `CEO set ${roleCode} -> ${permissionKey} = ${enabled ? 'ENABLED' : 'DISABLED'}.`,
      getClientIp(req)
    );
    res.json({ ok: true });
  });

  return router;
}
