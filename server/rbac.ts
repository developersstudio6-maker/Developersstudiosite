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

export const ALL_ROLE_CODES: ExecutiveRoleCode[] = [
  'CEO',
  'CTO',
  'CFO',
  'COO',
  'CMO',
  'HR_MANAGER',
  'DEVELOPER',
  'DESIGNER',
  'TEAM_MEMBER',
];

export const ROLE_META: Record<
  ExecutiveRoleCode,
  { label: string; rank: number; department: string; isLeadership: boolean; summary: string }
> = {
  CEO: {
    label: 'Chief Executive Officer',
    rank: 1,
    department: 'Executive Leadership',
    isLeadership: true,
    summary: 'Full company administration, leadership appointments, major approvals, and org-wide RBAC.',
  },
  CTO: {
    label: 'Chief Technology Officer',
    rank: 2,
    department: 'Engineering & Architecture',
    isLeadership: true,
    summary: 'Full operational & technical authority (projects, tasks, team management, recruitment, marketing, attendance, website CMS, and non-CEO password resets). Strictly locked from editing CEO account, CEO password, or CEO-owned items.',
  },
  CFO: {
    label: 'Chief Financial Officer',
    rank: 2,
    department: 'Finance & Compliance',
    isLeadership: true,
    summary: 'Exclusive finance authority (with CEO): add, edit, delete all ledger records, GST invoices, finance notes, student fees, and audit logs.',
  },
  COO: {
    label: 'Chief Operations Officer',
    rank: 2,
    department: 'Operations & Delivery',
    isLeadership: true,
    summary: 'Operations management, departments, projects/tasks, client inquiry triage, students, and attendance.',
  },
  CMO: {
    label: 'Chief Marketing Officer',
    rank: 2,
    department: 'Marketing & Growth',
    isLeadership: true,
    summary: 'Marketing analytics, growth campaigns, brand performance, and client inquiry insights.',
  },
  HR_MANAGER: {
    label: 'HR Manager',
    rank: 2,
    department: 'Human Resources & Talent',
    isLeadership: true,
    summary: 'Recruitment review, interviews, invitation onboarding, team directory, and attendance management.',
  },
  DEVELOPER: {
    label: 'Developer',
    rank: 4,
    department: 'Engineering & Architecture',
    isLeadership: false,
    summary: 'Technical task execution, assigned projects, own attendance, and personal profile/skills.',
  },
  DESIGNER: {
    label: 'Designer',
    rank: 4,
    department: 'Design & Creative',
    isLeadership: false,
    summary: 'Design task execution, assigned projects, own attendance, and personal profile/skills.',
  },
  TEAM_MEMBER: {
    label: 'Team Member',
    rank: 4,
    department: 'Operations & Delivery',
    isLeadership: false,
    summary: 'Assigned project collaboration, task updates, own attendance, and personal profile/skills.',
  },
};

// Hard-locked CEO-only permissions that can NEVER be delegated or overridden for security
export const CEO_ONLY_PERMISSIONS: ReadonlySet<PermissionKey> = new Set([
  'org.manage_permissions',
  'leadership.appoint_remove',
  'decisions.approve_major',
  'recruitment.ceo_approve',
  'inquiries.ceo_signoff',
  'students.delete',
]);

// Finance ledger, invoicing, and finance notes are strictly restricted to CFO & CEO ONLY
export const FINANCE_AUTHORIZED_ROLES: ReadonlySet<ExecutiveRoleCode> = new Set([
  'CEO',
  'CFO',
]);

export const FINANCE_PERMISSIONS: ReadonlySet<PermissionKey> = new Set([
  'finance.view_full',
  'finance.manage',
  'finance.submit_pending',
  'finance.delete_finalized',
]);

// Security & Audit Trail is strictly restricted to the 4 founding C-suite roles
export const AUDIT_AUTHORIZED_ROLES: ReadonlySet<ExecutiveRoleCode> = new Set([
  'CEO',
  'CTO',
  'CFO',
  'COO',
]);

// Centralized default RBAC permission matrix for all 9 roles
export const DEFAULT_ROLE_PERMISSIONS: Record<ExecutiveRoleCode, PermissionKey[]> = {
  CEO: [
    'org.manage_permissions',
    'leadership.appoint_remove',
    'decisions.approve_major',
    'staff.view',
    'staff.manage_non_leadership',
    'staff.edit_tech_skills',
    'projects.view_all',
    'projects.view_assigned',
    'projects.manage',
    'tasks.view_all',
    'tasks.view_assigned',
    'tasks.manage',
    'tasks.update_own',
    'recruitment.view',
    'recruitment.review',
    'recruitment.ceo_approve',
    'recruitment.invite',
    'departments.view',
    'departments.manage',
    'finance.view_full',
    'finance.manage',
    'finance.submit_pending',
    'finance.delete_finalized',
    'marketing.view',
    'marketing.manage',
    'attendance.view_all',
    'attendance.manage',
    'attendance.self',
    'inquiries.view_all',
    'inquiries.triage',
    'inquiries.ceo_signoff',
    'students.view',
    'students.manage',
    'students.edit_fees',
    'students.delete',
    'notifications.view',
    'notifications.broadcast',
    'audit.view',
  ],
  CTO: [
    'staff.view',
    'staff.manage_non_leadership',
    'staff.edit_tech_skills',
    'projects.view_all',
    'projects.view_assigned',
    'projects.manage',
    'tasks.view_all',
    'tasks.view_assigned',
    'tasks.manage',
    'tasks.update_own',
    'recruitment.view',
    'recruitment.review',
    'recruitment.invite',
    'departments.view',
    'departments.manage',
    'marketing.view',
    'marketing.manage',
    'attendance.view_all',
    'attendance.manage',
    'attendance.self',
    'inquiries.view_all',
    'inquiries.triage',
    'students.view',
    'students.manage',
    'notifications.view',
    'notifications.broadcast',
    'audit.view',
  ],
  CFO: [
    'staff.view',
    'staff.manage_non_leadership',
    'projects.view_all',
    'projects.view_assigned',
    'tasks.view_assigned',
    'tasks.update_own',
    'departments.view',
    'finance.view_full',
    'finance.manage',
    'finance.submit_pending',
    'finance.delete_finalized',
    'attendance.view_all',
    'attendance.self',
    'inquiries.view_all',
    'students.view',
    'students.edit_fees',
    'notifications.view',
    'audit.view',
  ],
  COO: [
    'staff.view',
    'projects.view_all',
    'projects.view_assigned',
    'projects.manage',
    'tasks.view_all',
    'tasks.view_assigned',
    'tasks.manage',
    'tasks.update_own',
    'departments.view',
    'departments.manage',
    'attendance.view_all',
    'attendance.manage',
    'attendance.self',
    'inquiries.view_all',
    'inquiries.triage',
    'students.view',
    'students.manage',
    'notifications.view',
    'notifications.broadcast',
    'audit.view',
  ],
  CMO: [
    'staff.view',
    'projects.view_all',
    'projects.view_assigned',
    'tasks.view_all',
    'tasks.view_assigned',
    'tasks.manage',
    'tasks.update_own',
    'departments.view',
    'marketing.view',
    'marketing.manage',
    'attendance.self',
    'inquiries.view_all',
    'notifications.view',
    'notifications.broadcast',
  ],
  HR_MANAGER: [
    'staff.view',
    'staff.manage_non_leadership',
    'projects.view_assigned',
    'tasks.view_assigned',
    'tasks.update_own',
    'recruitment.view',
    'recruitment.review',
    'recruitment.invite',
    'departments.view',
    'departments.manage',
    'attendance.view_all',
    'attendance.manage',
    'attendance.self',
    'notifications.view',
    'notifications.broadcast',
  ],
  DEVELOPER: [
    'staff.view',
    'projects.view_assigned',
    'tasks.view_assigned',
    'tasks.update_own',
    'departments.view',
    'attendance.self',
    'notifications.view',
  ],
  DESIGNER: [
    'staff.view',
    'projects.view_assigned',
    'tasks.view_assigned',
    'tasks.update_own',
    'departments.view',
    'attendance.self',
    'notifications.view',
  ],
  TEAM_MEMBER: [
    'staff.view',
    'projects.view_assigned',
    'tasks.view_assigned',
    'tasks.update_own',
    'departments.view',
    'attendance.self',
    'notifications.view',
  ],
};

// Configurable permissions that CEO may toggle per non-CEO role in Organization Settings
export const CONFIGURABLE_PERMISSIONS: Array<{ key: PermissionKey; label: string; group: string }> = [
  { key: 'staff.manage_non_leadership', label: 'Add & Manage Team Members (Non-Leadership)', group: 'Organization' },
  { key: 'projects.manage', label: 'Create & Manage Projects', group: 'Projects & Tasks' },
  { key: 'tasks.manage', label: 'Create & Assign Tasks', group: 'Projects & Tasks' },
  { key: 'recruitment.view', label: 'View Job Applications', group: 'Recruitment' },
  { key: 'recruitment.review', label: 'Add HR Notes & Schedule Interviews', group: 'Recruitment' },
  { key: 'recruitment.invite', label: 'Generate Onboarding Invites', group: 'Recruitment' },
  { key: 'departments.manage', label: 'Manage Departments', group: 'Organization' },
  { key: 'marketing.view', label: 'View Marketing Analytics', group: 'Marketing' },
  { key: 'marketing.manage', label: 'Manage Marketing Campaigns', group: 'Marketing' },
  { key: 'attendance.view_all', label: 'View All Team Attendance', group: 'Attendance' },
  { key: 'attendance.manage', label: 'Manage Team Attendance', group: 'Attendance' },
  { key: 'inquiries.view_all', label: 'View Client Inquiries', group: 'Clients & Students' },
  { key: 'inquiries.triage', label: 'Triage & Assign Inquiries', group: 'Clients & Students' },
  { key: 'students.manage', label: 'Manage Student Records', group: 'Clients & Students' },
  { key: 'notifications.broadcast', label: 'Send Company Notifications', group: 'Communications' },
];

export function normalizeRoleCode(raw: string): ExecutiveRoleCode {
  const upper = raw.trim().toUpperCase();
  if ((ALL_ROLE_CODES as string[]).includes(upper)) {
    return upper as ExecutiveRoleCode;
  }
  // Map legacy role aliases smoothly so existing database rows keep working
  if (upper === 'LEAD_DEV') return 'DEVELOPER';
  if (upper === 'OPS_MANAGER' || upper === 'FINANCE_ANALYST' || upper === 'STUDENT_MENTOR') {
    return 'TEAM_MEMBER';
  }
  return 'TEAM_MEMBER';
}

export function resolveEffectivePermissions(
  roleInput: string,
  overridesByRole: Map<ExecutiveRoleCode, Map<PermissionKey, boolean>>
): PermissionKey[] {
  const role = normalizeRoleCode(roleInput);
  if (role === 'CEO') {
    return [...DEFAULT_ROLE_PERMISSIONS.CEO];
  }
  const base = new Set<PermissionKey>(DEFAULT_ROLE_PERMISSIONS[role] || DEFAULT_ROLE_PERMISSIONS.TEAM_MEMBER);
  const roleOverrides = overridesByRole.get(role);
  if (roleOverrides) {
    for (const [perm, enabled] of roleOverrides.entries()) {
      if (CEO_ONLY_PERMISSIONS.has(perm)) continue; // Never allow granting CEO-only permissions
      if (FINANCE_PERMISSIONS.has(perm) && !FINANCE_AUTHORIZED_ROLES.has(role)) continue; // Finance strictly for CFO & CEO
      if (perm === 'audit.view' && !AUDIT_AUTHORIZED_ROLES.has(role)) continue; // Security & Audit strictly for CEO, CTO, CFO, COO
      if (enabled) base.add(perm);
      else base.delete(perm);
    }
  }
  // Hard-enforce finance isolation for non-CFO/CEO roles
  if (!FINANCE_AUTHORIZED_ROLES.has(role)) {
    for (const fp of FINANCE_PERMISSIONS) {
      base.delete(fp);
    }
  }
  return Array.from(base);
}

export function buildRestrictionsList(role: ExecutiveRoleCode, perms: Set<PermissionKey>): string[] {
  if (role === 'CEO') return [];
  const list: string[] = [
    'Protected CEO Shield: Cannot edit the CEO profile, reset the CEO password, or edit/delete tasks, projects, or files owned by the CEO',
    'Cannot modify your own role, escalate permissions, or appoint/remove leadership (CEO only)',
  ];
  if (!perms.has('recruitment.ceo_approve')) {
    list.push('Cannot grant final approval for new hires or major company decisions (CEO only)');
  }
  if (!FINANCE_AUTHORIZED_ROLES.has(role)) {
    list.push('No access to company Finance, Ledger, or Finance Notes (strictly CFO & CEO only)');
  }
  if (!perms.has('marketing.manage')) {
    list.push('Cannot edit or launch Marketing Analytics campaigns');
  }
  if (!perms.has('recruitment.view')) {
    list.push('No access to Recruitment applications or applicant resumes');
  }
  if (!perms.has('audit.view')) {
    list.push('No access to Security Audit Logs');
  }
  return list;
}
