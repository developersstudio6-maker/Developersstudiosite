export type ExecutiveRoleCode =
  | 'CEO'
  | 'CTO'
  | 'CFO'
  | 'COO'
  | 'CMO'
  | 'HR_MANAGER'
  | 'DEVELOPER'
  | 'DESIGNER'
  | 'TEAM_MEMBER';

export type PermissionKey =
  | 'org.manage_permissions'
  | 'leadership.appoint_remove'
  | 'decisions.approve_major'
  | 'staff.view'
  | 'staff.manage_non_leadership'
  | 'staff.edit_tech_skills'
  | 'projects.view_all'
  | 'projects.view_assigned'
  | 'projects.manage'
  | 'tasks.view_all'
  | 'tasks.view_assigned'
  | 'tasks.manage'
  | 'tasks.update_own'
  | 'recruitment.view'
  | 'recruitment.review'
  | 'recruitment.ceo_approve'
  | 'recruitment.invite'
  | 'departments.view'
  | 'departments.manage'
  | 'finance.view_full'
  | 'finance.manage'
  | 'finance.submit_pending'
  | 'finance.delete_finalized'
  | 'marketing.view'
  | 'marketing.manage'
  | 'attendance.view_all'
  | 'attendance.manage'
  | 'attendance.self'
  | 'inquiries.view_all'
  | 'inquiries.triage'
  | 'inquiries.ceo_signoff'
  | 'students.view'
  | 'students.manage'
  | 'students.edit_fees'
  | 'students.delete'
  | 'notifications.view'
  | 'notifications.broadcast'
  | 'audit.view';

export const LEADERSHIP_ROLES: ExecutiveRoleCode[] = [
  'CEO',
  'CTO',
  'CFO',
  'COO',
  'CMO',
  'HR_MANAGER',
];

export const ALL_ROLES: Array<{ code: ExecutiveRoleCode; label: string; isLeadership: boolean }> = [
  { code: 'CEO', label: 'CEO (Chief Executive Officer)', isLeadership: true },
  { code: 'CTO', label: 'CTO (Chief Technology Officer)', isLeadership: true },
  { code: 'CFO', label: 'CFO (Chief Financial Officer)', isLeadership: true },
  { code: 'COO', label: 'COO (Chief Operations Officer)', isLeadership: true },
  { code: 'CMO', label: 'CMO (Chief Marketing Officer)', isLeadership: true },
  { code: 'HR_MANAGER', label: 'HR Manager', isLeadership: true },
  { code: 'DEVELOPER', label: 'Developer', isLeadership: false },
  { code: 'DESIGNER', label: 'Designer', isLeadership: false },
  { code: 'TEAM_MEMBER', label: 'Team Member', isLeadership: false },
];

export function hasPerm(perms: PermissionKey[], key: PermissionKey): boolean {
  return perms.includes(key);
}

export function hasAnyPerm(perms: PermissionKey[], keys: PermissionKey[]): boolean {
  return keys.some((k) => perms.includes(k));
}

export function formatRoleLabel(role: ExecutiveRoleCode | string): string {
  const found = ALL_ROLES.find((r) => r.code === role);
  return found ? found.label : role.replace(/_/g, ' ');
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

export interface ExecutiveSession {
  token: string;
  expiresAt: number;
  user: SafeStaffAccount;
  permissions: PermissionKey[];
  restrictions: string[];
}

export interface VaultStatus {
  initialized: boolean;
  envOverrides: Record<'CEO' | 'CFO' | 'CTO' | 'COO', boolean>;
  activeExecutiveCount: number;
  vaultRevision?: number;
}

export interface CompanyDecisionRecord {
  id: string;
  title: string;
  category: string;
  summary: string;
  requested_by_name: string;
  requested_by_role: string;
  status: 'pending' | 'approved' | 'rejected';
  ceo_remark: string;
  decided_at: string | null;
  created_at: string;
}

export interface DashboardSummary {
  seniorMost: SafeStaffAccount | null;
  kpis: {
    activeStaff: number;
    totalDepartments: number;
    projectsCount: number;
    tasksCount: number;
    taskStats: {
      todo: number;
      in_progress: number;
      review: number;
      done: number;
    };
    attendanceToday: number;
    unreadNotifications: number;
    seniorEscalationsPending: number;
    recruitment: {
      total: number;
      pending: number;
      under_review: number;
      interview: number;
      approved: number;
      rejected: number;
    } | null;
    finance: {
      totalIncomeInr: number;
      totalInvestmentInr?: number;
      totalExpensesInr: number;
      paidForOthersInr?: number;
      netBalanceInr: number;
      pendingInvoicesInr: number;
      targetoRevenueInr: number;
    } | null;
    marketing: {
      campaigns: number;
      impressions: number;
      leads: number;
      conversions: number;
      spentInr: number;
    } | null;
  };
  decisions: CompanyDecisionRecord[];
}

export interface DepartmentRecord {
  id: string;
  name: string;
  head_name: string;
  head_role: string;
  description: string;
  budget_inr: number;
  goals: string;
  updated_at: string;
}

export interface ProjectRecord {
  id: string;
  name: string;
  code: string;
  category: string;
  status: string;
  progress_percent: number;
  lead_id: string;
  lead_name: string;
  department: string;
  assignedIds: string[];
  due_date: string;
  summary: string;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface TaskRecord {
  id: string;
  project_id: string;
  project_name: string;
  title: string;
  description: string;
  task_type: string;
  priority: string;
  status: 'todo' | 'in_progress' | 'review' | 'done';
  assignee_id: string;
  assignee_name: string;
  assignee_role: string;
  due_date: string;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface JobApplicationRecord {
  id: string;
  application_number?: string;
  full_name: string;
  phone: string;
  email: string;
  applying_position: string;
  skills: string[];
  experience_level: string;
  portfolio_url: string;
  resume_file_name: string;
  hasResume: boolean;
  why_join: string;
  status: 'pending' | 'under_review' | 'interview' | 'approved' | 'rejected';
  hr_notes: string;
  interview_date: string;
  recommended_role: ExecutiveRoleCode;
  ceo_decision_note: string;
  approved_by_ceo_at: string | null;
  account_activated: number;
  submitted_at: string;
  updated_at: string;
}

export interface PublicApplicationStatus {
  applicationNo: string;
  applicantName: string;
  applyingPosition: string;
  experienceLevel: string;
  status: 'pending' | 'under_review' | 'interview' | 'approved' | 'rejected';
  statusLabel: string;
  statusMessage: string;
  stageStep: number;
  interviewDate: string;
  approvedRoleLabel: string | null;
  accountActivated: boolean;
  submittedAt: string;
  updatedAt: string;
  approvedAt: string | null;
}

export interface MemberInvitationSummary {
  id: string;
  application_id: string;
  applicant_email: string;
  approved_role: ExecutiveRoleCode;
  status: string;
  expires_at: string;
  created_at: string;
}

export interface IssuedInvitationPayload {
  invitationId: string;
  inviteCode: string;
  approvedRole: ExecutiveRoleCode;
  applicantName: string;
  applicantEmail: string;
  expiresAt: string;
}

export interface VerifiedInvitationPayload {
  valid: boolean;
  applicantName: string;
  applicantEmail: string;
  approvedRole: ExecutiveRoleCode;
  approvedRoleLabel: string;
  department: string;
  expiresAt: string;
}

export interface FinanceEntry {
  id: string;
  entry_type:
    | 'income'
    | 'expense'
    | 'invoice'
    | 'payroll'
    | 'targeto_revenue'
    | 'investment'
    | 'paid_for_others';
  title: string;
  category: string;
  party_name: string;
  amount_inr: number;
  subtotal_inr?: number;
  gst_rate?: number;
  gst_amount_inr?: number;
  payment_status: 'paid' | 'pending' | 'overdue' | 'approved';
  payment_method?: string;
  invoice_number?: string;
  party_gstin?: string;
  due_date?: string;
  bank_account?: string;
  paid_for?: string;
  funding_source?: string;
  project_name?: string;
  party_contact?: string;
  equity_or_terms?: string;
  paid_by_name?: string;
  round_stage?: string;
  equity_percent?: number;
  valuation_inr?: number;
  capital_allocation?: string;
  reference_code: string;
  entry_date: string;
  notes: string;
  created_by_id: string;
  created_by_name: string;
  created_at: string;
  updated_at: string;
}

export interface FinanceNote {
  id: string;
  title: string;
  category: string;
  content: string;
  author_id: string;
  author_name: string;
  author_role: string;
  created_at: string;
  updated_at: string;
}

export interface FxRatesPayload {
  base: 'INR';
  rates: { USD: number; EUR: number; GBP: number };
  date: string;
  source: string;
}

export interface OnlineExecutive {
  userId: string;
  fullName: string;
  roleCode: ExecutiveRoleCode;
  connectedAt: string;
}

export interface MarketingCampaignRecord {
  id: string;
  name: string;
  channel: string;
  status: string;
  budget_inr: number;
  spent_inr: number;
  impressions: number;
  leads_generated: number;
  conversions: number;
  start_date: string;
  notes: string;
  updated_by: string;
  created_at: string;
  updated_at: string;
}

export interface AttendanceRecord {
  id: string;
  staff_id: string;
  staff_name: string;
  staff_role: string;
  work_date: string;
  check_in_at: string | null;
  check_out_at: string | null;
  status: string;
  note: string;
  updated_by: string;
}

export interface StudentRecord {
  id: string;
  full_name: string;
  email: string;
  phone: string;
  program: string;
  plan_tier: string;
  batch_or_school: string;
  city: string;
  skills: string[];
  fee_paid_inr: number;
  fee_due_inr: number;
  status: 'active' | 'graduated' | 'paused';
  progress_percent: number;
  mentor_name: string;
  notes: string;
  updated_by: string;
  created_at: string;
  updated_at: string;
}

export interface StudioInquiry {
  id: string;
  full_name: string;
  email: string;
  phone: string;
  service_type: string;
  budget: string;
  description: string;
  status: 'new' | 'in_review' | 'quoted' | 'closed';
  priority: 'normal' | 'high' | 'urgent';
  assigned_to_id: string;
  assigned_to_name: string;
  assigned_to_role: string;
  escalated_to_senior: number;
  senior_status: 'pending' | 'approved' | 'follow_up';
  senior_remark: string;
  internal_notes: string;
  reviewed_by_senior_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface NotificationRecord {
  id: string;
  target_role: string;
  target_user_id: string;
  title: string;
  message: string;
  severity: 'info' | 'success' | 'warning';
  is_read: number;
  created_by: string;
  created_at: string;
}

export interface AuditLogEntry {
  id: string;
  actor_id: string;
  actor_name: string;
  actor_role: string;
  action: string;
  target_type: string;
  target_summary: string;
  ip_address: string;
  created_at: string;
}

export interface OrgPermissionSettings {
  roles: Array<{
    code: ExecutiveRoleCode;
    label: string;
    rank: number;
    department: string;
    isLeadership: boolean;
    summary: string;
  }>;
  configurablePermissions: Array<{ key: PermissionKey; label: string; group: string }>;
  ceoOnlyPermissions: PermissionKey[];
  matrix: Record<string, PermissionKey[]>;
}

async function apiFetch<T>(
  path: string,
  options: { method?: string; token?: string; body?: unknown } = {}
): Promise<T> {
  const headers: Record<string, string> = {};
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }

  const res = await fetch(`/api/admin${path}`, {
    method: options.method || 'GET',
    headers,
    cache: 'no-store',
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string })?.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const adminApi = {
  // Public Status, Bootstrap & Auth
  getStatus: () => apiFetch<VaultStatus>('/status'),

  bootstrap: (payload: {
    ceoUsername?: string;
    cfoUsername?: string;
    ctoUsername?: string;
    cooUsername?: string;
    ceoPassword: string;
    cfoPassword: string;
    ctoPassword: string;
    cooPassword: string;
  }) => apiFetch<{ ok: boolean; message: string }>('/bootstrap', { method: 'POST', body: payload }),

  login: (identifier: string, password: string) =>
    apiFetch<ExecutiveSession>('/login', { method: 'POST', body: { identifier, password } }),

  me: (token: string) =>
    apiFetch<{
      user: SafeStaffAccount;
      permissions: PermissionKey[];
      restrictions: string[];
      seniorMost: SafeStaffAccount | null;
    }>('/me', { token }),

  logout: (token: string) => apiFetch<{ ok: boolean }>('/logout', { method: 'POST', token }),

  changePassword: (token: string, currentPassword: string, newPassword: string) =>
    apiFetch<{ ok: boolean; token: string; expiresAt: number; message: string }>('/change-password', {
      method: 'POST',
      token,
      body: { currentPassword, newPassword },
    }),

  bulkResetPasswords: (
    token: string,
    updates: Array<{ staffId: string; newPassword: string }>
  ) =>
    apiFetch<{
      ok: boolean;
      updatedCount: number;
      token?: string;
      expiresAt?: number;
      message: string;
    }>('/staff/bulk-reset-passwords', {
      method: 'POST',
      token,
      body: { updates },
    }),

  // Public Recruitment Application & Invitation Activation
  submitPublicApplication: (payload: {
    fullName: string;
    phone: string;
    email: string;
    applyingPosition: string;
    skills: string[];
    experienceLevel: string;
    portfolioUrl?: string;
    resumeFileName?: string;
    resumeBase64?: string;
    resumeMimeType?: string;
    whyJoin: string;
  }) =>
    apiFetch<{ id: string; applicationNo: string; status: string; submittedAt: string; message: string }>('/public/apply', {
      method: 'POST',
      body: payload,
    }),

  trackPublicApplication: (applicationNo: string) =>
    apiFetch<PublicApplicationStatus>(
      `/public/application-status?applicationNo=${encodeURIComponent(applicationNo.trim())}`
    ),

  verifyInvite: (token: string) =>
    apiFetch<VerifiedInvitationPayload>(`/invitations/verify?token=${encodeURIComponent(token)}`),

  registerWithInvite: (payload: {
    token: string;
    username: string;
    password: string;
    phone?: string;
  }) =>
    apiFetch<{ ok: boolean; username: string; roleCode: ExecutiveRoleCode; message: string }>(
      '/invitations/register',
      { method: 'POST', body: payload }
    ),

  // Dashboard & Major Decisions
  getDashboard: (token: string) => apiFetch<DashboardSummary>('/dashboard', { token }),

  createDecision: (token: string, payload: { title: string; category: string; summary: string }) =>
    apiFetch<{ decision: CompanyDecisionRecord }>('/decisions', {
      method: 'POST',
      token,
      body: payload,
    }),

  decideMajorDecision: (
    token: string,
    id: string,
    payload: { status: 'approved' | 'rejected'; ceoRemark?: string }
  ) =>
    apiFetch<{ decision: CompanyDecisionRecord }>(`/decisions/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      token,
      body: payload,
    }),

  // Team Directory & Leadership
  getStaff: (token: string) => apiFetch<{ staff: SafeStaffAccount[] }>('/staff', { token }),

  createStaff: (
    token: string,
    payload: {
      username: string;
      fullName: string;
      roleCode: ExecutiveRoleCode;
      title?: string;
      department?: string;
      email?: string;
      phone?: string;
      skills?: string[];
      compensationNote?: string;
      bio?: string;
      password: string;
    }
  ) => apiFetch<{ staff: SafeStaffAccount }>('/staff', { method: 'POST', token, body: payload }),

  updateStaff: (
    token: string,
    id: string,
    payload: Partial<{
      fullName: string;
      roleCode: ExecutiveRoleCode;
      title: string;
      department: string;
      email: string;
      phone: string;
      skills: string[];
      compensationNote: string;
      bio: string;
      status: 'active' | 'inactive';
      newPassword: string;
    }>
  ) =>
    apiFetch<{ staff: SafeStaffAccount }>(`/staff/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      token,
      body: payload,
    }),

  deleteStaff: (token: string, id: string) =>
    apiFetch<{ ok: boolean }>(`/staff/${encodeURIComponent(id)}`, { method: 'DELETE', token }),

  // Recruitment & Secure Resumes
  getRecruitment: (token: string) =>
    apiFetch<{
      applications: JobApplicationRecord[];
      invitations: MemberInvitationSummary[];
    }>('/recruitment', { token }),

  updateApplication: (
    token: string,
    id: string,
    payload: Partial<{
      status: JobApplicationRecord['status'];
      hrNotes: string;
      interviewDate: string;
      recommendedRole: ExecutiveRoleCode;
      ceoDecisionNote: string;
    }>
  ) =>
    apiFetch<{ application: JobApplicationRecord }>(`/recruitment/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      token,
      body: payload,
    }),

  issueInvitation: (token: string, applicationId: string) =>
    apiFetch<IssuedInvitationPayload>(`/recruitment/${encodeURIComponent(applicationId)}/invite`, {
      method: 'POST',
      token,
    }),

  downloadResumeBlob: async (token: string, applicationId: string, fallbackFileName: string) => {
    const res = await fetch(`/api/admin/recruitment/${encodeURIComponent(applicationId)}/resume`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error((data as { error?: string })?.error || 'Could not download resume.');
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fallbackFileName || 'resume.pdf';
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 10000);
  },

  // Projects
  getProjects: (token: string) => apiFetch<{ projects: ProjectRecord[] }>('/projects', { token }),

  createProject: (
    token: string,
    payload: {
      name: string;
      code?: string;
      category?: string;
      status?: string;
      progressPercent?: number;
      leadId?: string;
      department?: string;
      assignedIds?: string[];
      dueDate?: string;
      summary?: string;
    }
  ) => apiFetch<{ project: ProjectRecord }>('/projects', { method: 'POST', token, body: payload }),

  updateProject: (
    token: string,
    id: string,
    payload: Partial<{
      name: string;
      category: string;
      department: string;
      dueDate: string;
      summary: string;
      leadId: string;
      status: string;
      progressPercent: number;
      assignedIds: string[];
    }>
  ) =>
    apiFetch<{ project: ProjectRecord }>(`/projects/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      token,
      body: payload,
    }),

  deleteProject: (token: string, id: string) =>
    apiFetch<{ ok: boolean }>(`/projects/${encodeURIComponent(id)}`, { method: 'DELETE', token }),

  // Tasks
  getTasks: (token: string) => apiFetch<{ tasks: TaskRecord[] }>('/tasks', { token }),

  createTask: (
    token: string,
    payload: {
      projectId?: string;
      title: string;
      description?: string;
      taskType?: string;
      priority?: string;
      assigneeId?: string;
      dueDate?: string;
    }
  ) => apiFetch<{ task: TaskRecord }>('/tasks', { method: 'POST', token, body: payload }),

  updateTask: (
    token: string,
    id: string,
    payload: Partial<{
      status: TaskRecord['status'];
      title: string;
      description: string;
      priority: string;
      taskType: string;
      assigneeId: string;
      dueDate: string;
    }>
  ) =>
    apiFetch<{ task: TaskRecord }>(`/tasks/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      token,
      body: payload,
    }),

  deleteTask: (token: string, id: string) =>
    apiFetch<{ ok: boolean }>(`/tasks/${encodeURIComponent(id)}`, { method: 'DELETE', token }),

  // Departments
  getDepartments: (token: string) =>
    apiFetch<{ departments: DepartmentRecord[] }>('/departments', { token }),

  createDepartment: (
    token: string,
    payload: {
      name: string;
      headName?: string;
      headRole?: string;
      description?: string;
      budgetInr?: number;
      goals?: string;
    }
  ) =>
    apiFetch<{ department: DepartmentRecord }>('/departments', {
      method: 'POST',
      token,
      body: payload,
    }),

  updateDepartment: (
    token: string,
    id: string,
    payload: Partial<{
      headName: string;
      headRole: string;
      description: string;
      budgetInr: number;
      goals: string;
    }>
  ) =>
    apiFetch<{ department: DepartmentRecord }>(`/departments/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      token,
      body: payload,
    }),

  // Live Real-World FX Rates & Finance
  getFxRates: (token: string) => apiFetch<FxRatesPayload>('/fx-rates', { token }),

  getFinance: (token: string) => apiFetch<{ entries: FinanceEntry[] }>('/finance', { token }),

  createFinance: (
    token: string,
    payload: {
      entryType: FinanceEntry['entry_type'];
      title: string;
      category: string;
      partyName: string;
      subtotalInr: number;
      gstRate?: number;
      amountInr?: number;
      paymentStatus: FinanceEntry['payment_status'];
      paymentMethod?: string;
      invoiceNumber?: string;
      partyGstin?: string;
      dueDate?: string;
      bankAccount?: string;
      paidFor?: string;
      fundingSource?: string;
      projectName?: string;
      partyContact?: string;
      equityOrTerms?: string;
      paidByName?: string;
      roundStage?: string;
      equityPercent?: number;
      valuationInr?: number;
      capitalAllocation?: string;
      referenceCode?: string;
      entryDate?: string;
      notes?: string;
    }
  ) => apiFetch<{ entry: FinanceEntry }>('/finance', { method: 'POST', token, body: payload }),

  updateFinance: (
    token: string,
    id: string,
    payload: Partial<{
      entryType: FinanceEntry['entry_type'];
      title: string;
      category: string;
      partyName: string;
      paymentStatus: FinanceEntry['payment_status'];
      subtotalInr: number;
      amountInr: number;
      gstRate: number;
      paymentMethod: string;
      referenceCode: string;
      partyGstin: string;
      entryDate: string;
      dueDate: string;
      bankAccount: string;
      paidFor: string;
      fundingSource: string;
      projectName: string;
      partyContact: string;
      equityOrTerms: string;
      paidByName: string;
      roundStage: string;
      equityPercent: number;
      valuationInr: number;
      capitalAllocation: string;
      notes: string;
    }>
  ) =>
    apiFetch<{ entry: FinanceEntry }>(`/finance/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      token,
      body: payload,
    }),

  deleteFinance: (token: string, id: string) =>
    apiFetch<{ ok: boolean }>(`/finance/${encodeURIComponent(id)}`, { method: 'DELETE', token }),

  // CFO & CEO Exclusive Finance Notes
  getFinanceNotes: (token: string) =>
    apiFetch<{ notes: FinanceNote[] }>('/finance/notes', { token }),

  createFinanceNote: (
    token: string,
    payload: { title: string; category?: string; content: string }
  ) =>
    apiFetch<{ note: FinanceNote }>('/finance/notes', {
      method: 'POST',
      token,
      body: payload,
    }),

  updateFinanceNote: (
    token: string,
    id: string,
    payload: Partial<{ title: string; category: string; content: string }>
  ) =>
    apiFetch<{ note: FinanceNote }>(`/finance/notes/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      token,
      body: payload,
    }),

  deleteFinanceNote: (token: string, id: string) =>
    apiFetch<{ ok: boolean }>(`/finance/notes/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      token,
    }),

  // Marketing Analytics
  getMarketing: (token: string) =>
    apiFetch<{ campaigns: MarketingCampaignRecord[] }>('/marketing', { token }),

  createMarketing: (
    token: string,
    payload: {
      name: string;
      channel: string;
      status?: string;
      budgetInr?: number;
      spentInr?: number;
      impressions?: number;
      leadsGenerated?: number;
      conversions?: number;
      startDate?: string;
      notes?: string;
    }
  ) =>
    apiFetch<{ campaign: MarketingCampaignRecord }>('/marketing', {
      method: 'POST',
      token,
      body: payload,
    }),

  updateMarketing: (
    token: string,
    id: string,
    payload: Partial<{
      name: string;
      channel: string;
      budgetInr: number;
      notes: string;
      status: string;
      spentInr: number;
      impressions: number;
      leadsGenerated: number;
      conversions: number;
    }>
  ) =>
    apiFetch<{ campaign: MarketingCampaignRecord }>(`/marketing/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      token,
      body: payload,
    }),

  deleteMarketing: (token: string, id: string) =>
    apiFetch<{ ok: boolean }>(`/marketing/${encodeURIComponent(id)}`, { method: 'DELETE', token }),

  // Attendance
  getAttendance: (token: string) => apiFetch<{ logs: AttendanceRecord[] }>('/attendance', { token }),

  checkAttendance: (token: string, action: 'checkin' | 'checkout', note?: string) =>
    apiFetch<{ record: AttendanceRecord }>('/attendance/check', {
      method: 'POST',
      token,
      body: { action, note },
    }),

  // Inquiries & Students
  getInquiries: (token: string) =>
    apiFetch<{ inquiries: StudioInquiry[]; seniorMost: SafeStaffAccount | null }>('/inquiries', {
      token,
    }),

  updateInquiry: (
    token: string,
    id: string,
    payload: Partial<{
      status: StudioInquiry['status'];
      priority: StudioInquiry['priority'];
      assignedToId: string;
      escalatedToSenior: boolean;
      seniorStatus: StudioInquiry['senior_status'];
      seniorRemark: string;
      internalNotes: string;
    }>
  ) =>
    apiFetch<{ inquiry: StudioInquiry }>(`/inquiries/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      token,
      body: payload,
    }),

  getStudents: (token: string) => apiFetch<{ students: StudentRecord[] }>('/students', { token }),

  createStudent: (
    token: string,
    payload: {
      fullName: string;
      email?: string;
      phone?: string;
      program: string;
      planTier: string;
      batchOrSchool?: string;
      city?: string;
      skills?: string[];
      feePaidInr?: number;
      feeDueInr?: number;
      progressPercent?: number;
      mentorName?: string;
      notes?: string;
    }
  ) => apiFetch<{ student: StudentRecord }>('/students', { method: 'POST', token, body: payload }),

  updateStudent: (
    token: string,
    id: string,
    payload: Partial<{
      fullName: string;
      program: string;
      progressPercent: number;
      feePaidInr: number;
      feeDueInr: number;
      notes: string;
    }>
  ) =>
    apiFetch<{ student: StudentRecord }>(`/students/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      token,
      body: payload,
    }),

  deleteStudent: (token: string, id: string) =>
    apiFetch<{ ok: boolean }>(`/students/${encodeURIComponent(id)}`, { method: 'DELETE', token }),

  // Notifications
  getNotifications: (token: string) =>
    apiFetch<{ notifications: NotificationRecord[] }>('/notifications', { token }),

  broadcastNotification: (
    token: string,
    payload: { title: string; message: string; targetRole: string; severity?: 'info' | 'warning' }
  ) => apiFetch<{ ok: boolean }>('/notifications', { method: 'POST', token, body: payload }),

  markAllNotificationsRead: (token: string) =>
    apiFetch<{ ok: boolean }>('/notifications/read-all', { method: 'PATCH', token }),

  // Audit Logs
  getAuditLogs: (token: string) => apiFetch<{ logs: AuditLogEntry[] }>('/audit', { token }),

  // CEO Organization Permissions
  getOrgPermissions: (token: string) =>
    apiFetch<OrgPermissionSettings>('/settings/permissions', { token }),

  updateOrgPermission: (
    token: string,
    payload: { roleCode: ExecutiveRoleCode; permissionKey: PermissionKey; enabled: boolean }
  ) => apiFetch<{ ok: boolean }>('/settings/permissions', { method: 'PUT', token, body: payload }),
};
