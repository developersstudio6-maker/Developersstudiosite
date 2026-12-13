import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowRight,
  Bell,
  Briefcase,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Crown,
  Download,
  FolderKanban,
  Gavel,
  IndianRupee,
  Layers,
  Lock,
  Megaphone,
  Plus,
  Save,
  Search,
  Send,
  Shield,
  SlidersHorizontal,
  Target,
  Trash2,
  TrendingUp,
  UserCheck,
  Users,
  XCircle,
} from 'lucide-react';
import {
  ALL_ROLES,
  LEADERSHIP_ROLES,
  adminApi,
  formatRoleLabel,
  hasPerm,
  type AttendanceRecord,
  type CompanyDecisionRecord,
  type DepartmentRecord,
  type ExecutiveRoleCode,
  type ExecutiveSession,
  type FinanceEntry,
  type JobApplicationRecord,
  type MarketingCampaignRecord,
  type NotificationRecord,
  type OnlineExecutive,
  type OrgPermissionSettings,
  type PermissionKey,
  type ProjectRecord,
  type SafeStaffAccount,
  type StudentRecord,
  type StudioInquiry,
  type TaskRecord,
} from '../../lib/adminApi';

function formatInr(amount: number): string {
  const safe = Number(amount) || 0;
  const hasFraction = Math.abs(safe - Math.round(safe)) > 0.001;
  return `₹${safe.toLocaleString('en-IN', {
    minimumFractionDigits: hasFraction ? 2 : 0,
    maximumFractionDigits: 2,
  })}`;
}

function formatShortTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
}

function formatDateLabel(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function computeDuration(inIso: string | null, outIso: string | null): string {
  if (!inIso) return '—';
  const start = new Date(inIso).getTime();
  const end = outIso ? new Date(outIso).getTime() : Date.now();
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) return '—';
  const mins = Math.floor((end - start) / 60000);
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  return `${hrs}h ${rem}m`;
}

function downloadCsv(filename: string, rows: string[][]): void {
  const csv = rows
    .map((r) => r.map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(','))
    .join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export type WorkspaceNavId =
  | 'overview'
  | 'projects'
  | 'inquiries'
  | 'media'
  | 'finance'
  | 'marketing'
  | 'students'
  | 'attendance'
  | 'decisions'
  | 'team'
  | 'announcements'
  | 'website'
  | 'permissions'
  | 'security';

/* ============================================================================
 * 1. PERSONALIZED FULL-SCREEN EXECUTIVE OVERVIEW MODULE (ALL 9 ROLES)
 * ============================================================================ */
export const ExecutiveOverviewModule: React.FC<{
  session: ExecutiveSession;
  staff: SafeStaffAccount[];
  projects: ProjectRecord[];
  tasks: TaskRecord[];
  inquiries: StudioInquiry[];
  applications: JobApplicationRecord[];
  students: StudentRecord[];
  decisions: CompanyDecisionRecord[];
  marketing: MarketingCampaignRecord[];
  attendance: AttendanceRecord[];
  notifications: NotificationRecord[];
  financeEntries: FinanceEntry[];
  liveNetBalanceInr: number | null;
  onlineExecutives: OnlineExecutive[];
  onNavigate: (tab: WorkspaceNavId) => void;
  onQuickCheckIn: (action: 'checkin' | 'checkout') => Promise<void>;
  checkingAttendance: boolean;
}> = ({
  session,
  staff,
  projects,
  tasks,
  inquiries,
  applications,
  students,
  decisions,
  marketing,
  attendance,
  notifications,
  financeEntries,
  liveNetBalanceInr,
  onlineExecutives,
  onNavigate,
  onQuickCheckIn,
  checkingAttendance,
}) => {
  const p = session.permissions;
  const role = session.user.roleCode;
  const today = new Date().toISOString().slice(0, 10);

  const myTodayAttendance = useMemo(
    () => attendance.find((a) => a.staff_id === session.user.id && a.work_date === today),
    [attendance, session.user.id, today]
  );

  const activeStaffCount = staff.filter((m) => m.status === 'active').length;
  const presentTodayCount = attendance.filter((a) => a.work_date === today && a.status === 'present').length;
  const pendingInquiries = inquiries.filter((i) => i.status === 'new' || i.status === 'in_review').length;
  const pendingApps = applications.filter((a) => a.status === 'pending' || a.status === 'under_review').length;
  const pendingDecisions = decisions.filter((d) => d.status === 'pending');
  const myTasks = tasks.filter((t) => t.assignee_id === session.user.id);
  const openTasks = tasks.filter((t) => t.status !== 'done');
  const unreadNotices = notifications.filter((n) => n.is_read === 0);

  const marketingLeads = marketing.reduce((sum, c) => sum + (Number(c.leads_generated) || 0), 0);
  const marketingConversions = marketing.reduce((sum, c) => sum + (Number(c.conversions) || 0), 0);

  const financePendingInr = useMemo(() => {
    return financeEntries
      .filter((e) => e.payment_status === 'pending' || e.payment_status === 'overdue')
      .reduce((sum, e) => sum + (Number(e.amount_inr) || 0), 0);
  }, [financeEntries]);

  const taskStatusCounts = useMemo(
    () => ({
      todo: tasks.filter((t) => t.status === 'todo').length,
      in_progress: tasks.filter((t) => t.status === 'in_progress').length,
      review: tasks.filter((t) => t.status === 'review').length,
      done: tasks.filter((t) => t.status === 'done').length,
    }),
    [tasks]
  );

  const totalTasksCount = Math.max(1, tasks.length);

  return (
    <div className="space-y-6">
      {/* Welcome Banner & Instant Shift Action */}
      <div className="rounded-2xl bg-white border border-neutral-200 p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="text-xs font-medium text-neutral-500">
            {formatRoleLabel(role)} · {session.user.department} · {formatDateLabel(today)}
          </div>
          <h1 className="font-serif text-2xl sm:text-3xl font-bold text-[#111111] tracking-tight">
            Welcome back, {session.user.fullName}
          </h1>
          <p className="text-xs sm:text-sm text-neutral-600 max-w-2xl">
            {role === 'CEO' &&
              'Full organization command: oversee approvals, revenue ledger, hiring sign-offs, role permissions, and live team delivery.'}
            {role === 'CFO' &&
              'Financial command center: manage real-world GST ledgers, investments, payouts, executive finance notes, and student fees.'}
            {role === 'CTO' &&
              'Full technical & operational command: assign work, manage team members, projects, recruitment, marketing, attendance, website CMS, and team password resets (CEO account & CEO-owned items stay strictly protected).'}
            {role === 'COO' &&
              'Operations & delivery command: coordinate departments, client inquiries, project milestones, students, and daily attendance.'}
            {role === 'CMO' &&
              'Growth & marketing command: monitor live campaign ROI, lead conversion pipelines, client inquiries, and studio broadcasts.'}
            {role === 'HR_MANAGER' &&
              'Talent & people operations: review applicants, schedule interviews, issue onboarding invites, and oversee daily attendance.'}
            {!LEADERSHIP_ROLES.includes(role) &&
              'Team workspace: track your assigned projects, update sprint task progress, log daily attendance, and view studio updates.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {hasPerm(p, 'attendance.self') && (
            <button
              type="button"
              disabled={checkingAttendance}
              onClick={() => onQuickCheckIn(myTodayAttendance && !myTodayAttendance.check_out_at ? 'checkout' : 'checkin')}
              className={`min-h-[42px] inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer disabled:opacity-50 ${
                myTodayAttendance && !myTodayAttendance.check_out_at
                  ? 'bg-amber-600 hover:bg-amber-700 text-white'
                  : 'bg-[#00B050] hover:bg-[#009945] text-white'
              }`}
            >
              <Clock className="w-4 h-4" />
              <span>
                {checkingAttendance
                  ? 'Updating...'
                  : myTodayAttendance && !myTodayAttendance.check_out_at
                  ? `Check Out (In ${formatShortTime(myTodayAttendance.check_in_at)})`
                  : myTodayAttendance?.check_out_at
                  ? 'Checked Out · Check In Again'
                  : 'Check In for Today'}
              </span>
            </button>
          )}
          {hasPerm(p, 'projects.manage') && (
            <button
              type="button"
              onClick={() => onNavigate('projects')}
              className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#111111] hover:bg-[#D65F24] text-white text-xs font-bold transition-colors cursor-pointer"
            >
              <FolderKanban className="w-4 h-4" />
              <span>Projects &amp; Tasks</span>
            </button>
          )}
          {liveNetBalanceInr !== null && (
            <button
              type="button"
              onClick={() => onNavigate('finance')}
              className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white hover:bg-[#F8F7F5] border border-neutral-300 text-[#111111] text-xs font-bold transition-colors cursor-pointer"
            >
              <IndianRupee className="w-4 h-4 text-[#00B050]" />
              <span>Open Finance Vault</span>
            </button>
          )}
        </div>
      </div>

      {/* Primary KPI Grid (Role-Aware, Tabular Numerals) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
        <button
          type="button"
          onClick={() => onNavigate('projects')}
          className="text-left rounded-2xl bg-white border border-neutral-200 hover:border-neutral-400 p-4 sm:p-5 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs font-semibold text-neutral-500">
            <span>Active Projects</span>
            <FolderKanban className="w-4 h-4 text-neutral-400" />
          </div>
          <div className="font-serif text-2xl sm:text-3xl font-bold text-[#111111] mt-2 tabular-nums">
            {projects.length}
          </div>
          <div className="text-[11px] text-neutral-500 mt-1 tabular-nums">
            {openTasks.length} open task{openTasks.length === 1 ? '' : 's'} · {myTasks.length} assigned to you
          </div>
        </button>

        {liveNetBalanceInr !== null ? (
          <button
            type="button"
            onClick={() => onNavigate('finance')}
            className="text-left rounded-2xl bg-white border border-neutral-200 hover:border-[#00B050] p-4 sm:p-5 transition-colors cursor-pointer"
          >
            <div className="flex items-center justify-between text-xs font-semibold text-neutral-500">
              <span>Net Studio Balance</span>
              <IndianRupee className="w-4 h-4 text-[#00B050]" />
            </div>
            <div
              className={`font-serif text-2xl sm:text-3xl font-bold mt-2 tabular-nums ${
                liveNetBalanceInr >= 0 ? 'text-[#00B050]' : 'text-red-600'
              }`}
            >
              {formatInr(liveNetBalanceInr)}
            </div>
            <div className="text-[11px] text-neutral-500 mt-1 tabular-nums">
              {financeEntries.length} records · {formatInr(financePendingInr)} pending
            </div>
          </button>
        ) : hasPerm(p, 'marketing.view') ? (
          <button
            type="button"
            onClick={() => onNavigate('marketing')}
            className="text-left rounded-2xl bg-white border border-neutral-200 hover:border-[#D65F24] p-4 sm:p-5 transition-colors cursor-pointer"
          >
            <div className="flex items-center justify-between text-xs font-semibold text-neutral-500">
              <span>Marketing Leads</span>
              <TrendingUp className="w-4 h-4 text-[#D65F24]" />
            </div>
            <div className="font-serif text-2xl sm:text-3xl font-bold text-[#D65F24] mt-2 tabular-nums">
              {marketingLeads.toLocaleString('en-IN')}
            </div>
            <div className="text-[11px] text-neutral-500 mt-1 tabular-nums">
              {marketingConversions.toLocaleString('en-IN')} conversions · {marketing.length} campaigns
            </div>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onNavigate('attendance')}
            className="text-left rounded-2xl bg-white border border-neutral-200 hover:border-neutral-400 p-4 sm:p-5 transition-colors cursor-pointer"
          >
            <div className="flex items-center justify-between text-xs font-semibold text-neutral-500">
              <span>Present Today</span>
              <UserCheck className="w-4 h-4 text-[#00B050]" />
            </div>
            <div className="font-serif text-2xl sm:text-3xl font-bold text-[#111111] mt-2 tabular-nums">
              {presentTodayCount}
            </div>
            <div className="text-[11px] text-neutral-500 mt-1 tabular-nums">
              {myTodayAttendance ? `You checked in at ${formatShortTime(myTodayAttendance.check_in_at)}` : 'Not checked in yet'}
            </div>
          </button>
        )}

        <button
          type="button"
          onClick={() => onNavigate('inquiries')}
          className="text-left rounded-2xl bg-white border border-neutral-200 hover:border-[#D65F24] p-4 sm:p-5 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs font-semibold text-neutral-500">
            <span>Inquiries &amp; Hiring</span>
            <Briefcase className="w-4 h-4 text-[#D65F24]" />
          </div>
          <div className="font-serif text-2xl sm:text-3xl font-bold text-[#D65F24] mt-2 tabular-nums">
            {inquiries.length + applications.length}
          </div>
          <div className="text-[11px] text-neutral-500 mt-1 tabular-nums">
            {pendingInquiries} open inquiries · {pendingApps} new applicants
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate(hasPerm(p, 'students.view') ? 'students' : 'team')}
          className="text-left rounded-2xl bg-white border border-neutral-200 hover:border-neutral-400 p-4 sm:p-5 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs font-semibold text-neutral-500">
            <span>Team &amp; Students</span>
            <Users className="w-4 h-4 text-neutral-400" />
          </div>
          <div className="font-serif text-2xl sm:text-3xl font-bold text-[#111111] mt-2 tabular-nums">
            {activeStaffCount}
            {hasPerm(p, 'students.view') && (
              <span className="text-base font-sans font-semibold text-neutral-400"> / {students.length}</span>
            )}
          </div>
          <div className="text-[11px] text-neutral-500 mt-1 tabular-nums">
            {activeStaffCount} active staff · {onlineExecutives.length} online now
          </div>
        </button>
      </div>

      {/* Main 2-Column Operational Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Left 7 cols: Active Projects + Task Velocity */}
        <div className="xl:col-span-7 space-y-5">
          {/* Active Projects Summary */}
          <div className="rounded-2xl bg-white border border-neutral-200 p-5">
            <div className="flex items-center justify-between gap-2 mb-4">
              <div>
                <h2 className="text-sm font-bold text-[#111111]">Active Studio Projects</h2>
                <p className="text-xs text-neutral-500">Live progress across engineering, products, and operations</p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('projects')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#D65F24] hover:underline cursor-pointer whitespace-nowrap"
              >
                <span>Manage All</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
            {projects.length === 0 ? (
              <div className="text-xs text-neutral-500 py-6 text-center">
                No projects assigned yet. Open Projects &amp; Tasks to create one.
              </div>
            ) : (
              <div className="divide-y divide-neutral-100">
                {projects.slice(0, 5).map((proj) => (
                  <div key={proj.id} className="py-3 first:pt-0 last:pb-0 space-y-2">
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[#111111] truncate">{proj.name}</div>
                        <div className="text-[11px] text-neutral-500 truncate">
                          {proj.code} · {proj.department} · Lead: {proj.lead_name || 'Studio'}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-mono text-xs font-bold text-[#111111] tabular-nums">
                          {proj.progress_percent}%
                        </div>
                        <div className="text-[11px] text-neutral-500 capitalize">{proj.status}</div>
                      </div>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-neutral-100 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#D65F24] transition-all"
                        style={{ width: `${Math.min(100, Math.max(0, proj.progress_percent))}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Sprint Task Pipeline */}
          <div className="rounded-2xl bg-white border border-neutral-200 p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-[#111111]">Task Pipeline Overview</h2>
                <p className="text-xs text-neutral-500">Live sprint workload breakdown</p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('projects')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#D65F24] hover:underline cursor-pointer whitespace-nowrap"
              >
                <span>Open Board</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[
                { label: 'To Do', count: taskStatusCounts.todo, color: 'bg-neutral-500' },
                { label: 'In Progress', count: taskStatusCounts.in_progress, color: 'bg-[#D65F24]' },
                { label: 'In Review', count: taskStatusCounts.review, color: 'bg-amber-500' },
                { label: 'Completed', count: taskStatusCounts.done, color: 'bg-[#00B050]' },
              ].map((st) => (
                <div key={st.label} className="rounded-xl bg-[#F8F7F5] border border-neutral-200/80 p-3">
                  <div className="text-[11px] font-medium text-neutral-500">{st.label}</div>
                  <div className="font-mono text-xl font-bold text-[#111111] mt-1 tabular-nums">{st.count}</div>
                  <div className="h-1 w-full rounded-full bg-neutral-200 mt-2 overflow-hidden">
                    <div
                      className={`h-full ${st.color}`}
                      style={{ width: `${Math.round((st.count / totalTasksCount) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right 5 cols: Executive Decisions + Live Notices + Role Governance */}
        <div className="xl:col-span-5 space-y-5">
          {/* Executive Decisions Queue */}
          <div className="rounded-2xl bg-white border border-neutral-200 p-5">
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2">
                <Gavel className="w-4 h-4 text-[#D65F24]" />
                <h2 className="text-sm font-bold text-[#111111]">
                  Executive Decisions ({pendingDecisions.length} pending)
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('decisions')}
                className="text-xs font-semibold text-[#D65F24] hover:underline cursor-pointer"
              >
                Review All
              </button>
            </div>
            {decisions.length === 0 ? (
              <p className="text-xs text-neutral-500 py-3">No executive decision proposals yet.</p>
            ) : (
              <div className="divide-y divide-neutral-100">
                {decisions.slice(0, 3).map((d) => (
                  <div key={d.id} className="py-2.5 first:pt-0 last:pb-0">
                    <div className="flex items-start justify-between gap-2">
                      <div className="text-xs font-semibold text-[#111111] leading-snug">{d.title}</div>
                      <span
                        className={`text-[11px] font-semibold shrink-0 capitalize ${
                          d.status === 'approved'
                            ? 'text-[#00B050]'
                            : d.status === 'rejected'
                            ? 'text-red-600'
                            : 'text-amber-600'
                        }`}
                      >
                        {d.status}
                      </span>
                    </div>
                    <div className="text-[11px] text-neutral-500 mt-0.5">
                      {d.category} · Proposed by {d.requested_by_name} ({d.requested_by_role})
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Recent Studio Announcements */}
          <div className="rounded-2xl bg-white border border-neutral-200 p-5">
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2">
                <Bell className="w-4 h-4 text-[#D65F24]" />
                <h2 className="text-sm font-bold text-[#111111]">
                  Announcements ({unreadNotices.length} unread)
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('announcements')}
                className="text-xs font-semibold text-[#D65F24] hover:underline cursor-pointer"
              >
                Open Inbox
              </button>
            </div>
            {notifications.length === 0 ? (
              <p className="text-xs text-neutral-500 py-2">No announcements yet.</p>
            ) : (
              <div className="divide-y divide-neutral-100">
                {notifications.slice(0, 3).map((n) => (
                  <div key={n.id} className="py-2.5 first:pt-0 last:pb-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#111111] truncate">{n.title}</span>
                      <span className="text-[10px] font-mono text-neutral-400 shrink-0">
                        {formatDateLabel(n.created_at)}
                      </span>
                    </div>
                    <p className="text-[11px] text-neutral-600 mt-0.5 line-clamp-2">{n.message}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Role Scope & Authority */}
          <div className="rounded-2xl bg-white border border-neutral-200 p-5 space-y-2.5">
            <div className="flex items-center gap-2 text-sm font-bold text-[#111111]">
              {role === 'CEO' ? (
                <Crown className="w-4 h-4 text-[#D65F24]" />
              ) : (
                <Lock className="w-4 h-4 text-[#D65F24]" />
              )}
              <span>{role === 'CEO' ? 'CEO Full Governance Authority' : `Active Role Boundaries (${role})`}</span>
            </div>
            {role === 'CEO' ? (
              <p className="text-xs text-neutral-600 leading-relaxed">
                Unrestricted executive control across Role Permissions, Leadership Appointments, Major Approvals, Real-World GST Finance, Recruitment Sign-Off, Projects, Marketing, Students, and Security Audits.
              </p>
            ) : (
              <ul className="space-y-1.5 text-xs text-neutral-600">
                {session.restrictions.slice(0, 4).map((r) => (
                  <li key={r} className="flex items-start gap-2">
                    <Lock className="w-3.5 h-3.5 text-[#D65F24] shrink-0 mt-0.5" />
                    <span>{r}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
 * 2. PROJECTS & TASK BOARD MODULE (CTO, COO, CEO, CMO, DEVELOPERS, DESIGNERS)
 * ============================================================================ */
export const ProjectsTasksModule: React.FC<{
  session: ExecutiveSession;
  projects: ProjectRecord[];
  tasks: TaskRecord[];
  staff: SafeStaffAccount[];
  departments: DepartmentRecord[];
  onProjectUpsert: (proj: ProjectRecord) => void;
  onProjectDelete: (id: string) => void;
  onTaskUpsert: (task: TaskRecord) => void;
  onTaskDelete: (id: string) => void;
  onToast: (msg: string, tone?: 'success' | 'error') => void;
}> = ({
  session,
  projects,
  tasks,
  staff,
  departments,
  onProjectUpsert,
  onProjectDelete,
  onTaskUpsert,
  onTaskDelete,
  onToast,
}) => {
  const canManageProjects = hasPerm(session.permissions, 'projects.manage');
  const canManageTasks = hasPerm(session.permissions, 'tasks.manage');
  const [view, setView] = useState<'projects' | 'tasks'>('projects');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [onlyMine, setOnlyMine] = useState(false);

  // Create Project Form
  const [showCreateProject, setShowCreateProject] = useState(false);
  const [pName, setPName] = useState('');
  const [pCode, setPCode] = useState('');
  const [pCategory, setPCategory] = useState('Web & SaaS');
  const [pDept, setPDept] = useState('Engineering & Architecture');
  const [pLeadId, setPLeadId] = useState(session.user.id);
  const [pDue, setPDue] = useState('');
  const [pSummary, setPSummary] = useState('');
  const [savingProj, setSavingProj] = useState(false);

  // Local edits per project
  const [projDrafts, setProjDrafts] = useState<Record<string, { status: string; progress: number; dueDate: string }>>({});
  const [updatingProjId, setUpdatingProjId] = useState<string | null>(null);

  // Create Task Form
  const [showCreateTask, setShowCreateTask] = useState(false);
  const [tTitle, setTTitle] = useState('');
  const [tProjectId, setTProjectId] = useState('');
  const [tType, setTType] = useState('Engineering');
  const [tPriority, setTPriority] = useState('normal');
  const [tAssigneeId, setTAssigneeId] = useState(session.user.id);
  const [tDue, setTDue] = useState('');
  const [tDesc, setTDesc] = useState('');
  const [savingTask, setSavingTask] = useState(false);
  const [updatingTaskId, setUpdatingTaskId] = useState<string | null>(null);

  const filteredProjects = useMemo(() => {
    const q = search.trim().toLowerCase();
    return projects.filter((p) => {
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.code.toLowerCase().includes(q) ||
        p.department.toLowerCase().includes(q) ||
        p.lead_name.toLowerCase().includes(q)
      );
    });
  }, [projects, search, statusFilter]);

  const filteredTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tasks.filter((t) => {
      if (onlyMine && t.assignee_id !== session.user.id) return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        t.project_name.toLowerCase().includes(q) ||
        t.assignee_name.toLowerCase().includes(q) ||
        t.task_type.toLowerCase().includes(q)
      );
    });
  }, [tasks, search, onlyMine, session.user.id]);

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pName.trim().length < 2) return;
    setSavingProj(true);
    try {
      const res = await adminApi.createProject(session.token, {
        name: pName.trim(),
        code: pCode.trim() || undefined,
        category: pCategory,
        department: pDept,
        leadId: pLeadId,
        dueDate: pDue,
        summary: pSummary.trim(),
        assignedIds: [pLeadId],
      });
      onProjectUpsert(res.project);
      setPName('');
      setPCode('');
      setPSummary('');
      setPDue('');
      setShowCreateProject(false);
      onToast(`Project "${res.project.name}" created.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to create project.', 'error');
    } finally {
      setSavingProj(false);
    }
  };

  const handleSaveProject = async (proj: ProjectRecord) => {
    const draft = projDrafts[proj.id] || {
      status: proj.status,
      progress: proj.progress_percent,
      dueDate: proj.due_date,
    };
    setUpdatingProjId(proj.id);
    try {
      const res = await adminApi.updateProject(session.token, proj.id, {
        status: draft.status,
        progressPercent: draft.progress,
        dueDate: draft.dueDate,
      });
      onProjectUpsert(res.project);
      onToast(`Updated "${res.project.name}" (${res.project.progress_percent}%).`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not update project.', 'error');
    } finally {
      setUpdatingProjId(null);
    }
  };

  const handleDeleteProject = async (proj: ProjectRecord) => {
    setUpdatingProjId(proj.id);
    try {
      await adminApi.deleteProject(session.token, proj.id);
      onProjectDelete(proj.id);
      onToast(`Deleted project "${proj.name}".`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not delete project.', 'error');
    } finally {
      setUpdatingProjId(null);
    }
  };

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (tTitle.trim().length < 2) return;
    setSavingTask(true);
    try {
      const res = await adminApi.createTask(session.token, {
        projectId: tProjectId || undefined,
        title: tTitle.trim(),
        description: tDesc.trim(),
        taskType: tType,
        priority: tPriority,
        assigneeId: tAssigneeId || undefined,
        dueDate: tDue,
      });
      onTaskUpsert(res.task);
      setTTitle('');
      setTDesc('');
      setTDue('');
      setShowCreateTask(false);
      onToast(`Task "${res.task.title}" assigned.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not create task.', 'error');
    } finally {
      setSavingTask(false);
    }
  };

  const handleMoveTask = async (task: TaskRecord, status: TaskRecord['status']) => {
    setUpdatingTaskId(task.id);
    try {
      const res = await adminApi.updateTask(session.token, task.id, { status });
      onTaskUpsert(res.task);
      onToast(`Moved "${task.title}" to ${status.replace('_', ' ')}.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not update task status.', 'error');
    } finally {
      setUpdatingTaskId(null);
    }
  };

  const handleDeleteTask = async (task: TaskRecord) => {
    setUpdatingTaskId(task.id);
    try {
      await adminApi.deleteTask(session.token, task.id);
      onTaskDelete(task.id);
      onToast(`Removed task "${task.title}".`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not delete task.', 'error');
    } finally {
      setUpdatingTaskId(null);
    }
  };

  const KANBAN_COLS: Array<{ id: TaskRecord['status']; label: string; accent: string }> = [
    { id: 'todo', label: 'To Do', accent: 'text-neutral-700' },
    { id: 'in_progress', label: 'In Progress', accent: 'text-[#D65F24]' },
    { id: 'review', label: 'In Review', accent: 'text-amber-700' },
    { id: 'done', label: 'Completed', accent: 'text-[#00B050]' },
  ];

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="rounded-2xl bg-white border border-neutral-200 p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-[#F4F3F0] rounded-xl w-fit">
          <button
            type="button"
            onClick={() => setView('projects')}
            className={`min-h-[38px] px-4 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
              view === 'projects' ? 'bg-[#111111] text-white' : 'text-neutral-600 hover:text-[#111111]'
            }`}
          >
            Projects ({projects.length})
          </button>
          <button
            type="button"
            onClick={() => setView('tasks')}
            className={`min-h-[38px] px-4 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
              view === 'tasks' ? 'bg-[#111111] text-white' : 'text-neutral-600 hover:text-[#111111]'
            }`}
          >
            Task Board ({tasks.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 sm:flex-none sm:w-56">
            <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={view === 'projects' ? 'Search projects...' : 'Search tasks...'}
              className="w-full min-h-[40px] pl-8 pr-3 py-1.5 rounded-xl bg-[#F8F7F5] border border-neutral-200 text-xs focus:outline-none focus:border-[#D65F24]"
            />
          </div>

          {view === 'projects' ? (
            <>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#F8F7F5] border border-neutral-200 text-xs font-semibold"
              >
                <option value="all">All Statuses</option>
                <option value="planning">Planning</option>
                <option value="active">Active</option>
                <option value="on_hold">On Hold</option>
                <option value="completed">Completed</option>
              </select>
              {canManageProjects && (
                <button
                  type="button"
                  onClick={() => setShowCreateProject((s) => !s)}
                  className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#D65F24] hover:bg-[#b84c18] text-white text-xs font-bold cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>New Project</span>
                </button>
              )}
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setOnlyMine((v) => !v)}
                className={`min-h-[40px] px-3 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer whitespace-nowrap ${
                  onlyMine
                    ? 'bg-[#111111] text-white border-[#111111]'
                    : 'bg-[#F8F7F5] text-neutral-700 border-neutral-200'
                }`}
              >
                My Tasks Only
              </button>
              {canManageTasks && (
                <button
                  type="button"
                  onClick={() => setShowCreateTask((s) => !s)}
                  className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#D65F24] hover:bg-[#b84c18] text-white text-xs font-bold cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Assign Task</span>
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* Create Project Form */}
      {view === 'projects' && showCreateProject && canManageProjects && (
        <form onSubmit={handleCreateProject} className="rounded-2xl bg-white border border-neutral-200 p-5 space-y-4">
          <div className="text-sm font-bold text-[#111111]">Launch New Studio Project</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <input
              required
              value={pName}
              onChange={(e) => setPName(e.target.value)}
              placeholder="Project Name (e.g. Targeto Mobile v2)"
              className="px-3.5 py-2.5 rounded-xl bg-[#F8F7F5] border border-neutral-200 text-xs"
            />
            <input
              value={pCode}
              onChange={(e) => setPCode(e.target.value)}
              placeholder="Project Code (e.g. DS-MOB-04)"
              className="px-3.5 py-2.5 rounded-xl bg-[#F8F7F5] border border-neutral-200 text-xs font-mono"
            />
            <select
              value={pCategory}
              onChange={(e) => setPCategory(e.target.value)}
              className="px-3.5 py-2.5 rounded-xl bg-[#F8F7F5] border border-neutral-200 text-xs"
            >
              <option value="Web & SaaS">Web &amp; SaaS</option>
              <option value="EdTech & Web">EdTech &amp; Web</option>
              <option value="3D Games">3D Games</option>
              <option value="Mobile App">Mobile App</option>
              <option value="IoT Hardware">IoT Hardware</option>
              <option value="AI & Voice">AI &amp; Voice</option>
            </select>
            <select
              value={pDept}
              onChange={(e) => setPDept(e.target.value)}
              className="px-3.5 py-2.5 rounded-xl bg-[#F8F7F5] border border-neutral-200 text-xs"
            >
              {departments.length > 0 ? (
                departments.map((d) => (
                  <option key={d.id} value={d.name}>
                    {d.name}
                  </option>
                ))
              ) : (
                <option value="Engineering & Architecture">Engineering &amp; Architecture</option>
              )}
            </select>
            <select
              value={pLeadId}
              onChange={(e) => setPLeadId(e.target.value)}
              className="px-3.5 py-2.5 rounded-xl bg-[#F8F7F5] border border-neutral-200 text-xs"
            >
              {staff.map((m) => (
                <option key={m.id} value={m.id}>
                  Lead: {m.fullName} ({m.roleCode})
                </option>
              ))}
            </select>
            <input
              type="date"
              value={pDue}
              onChange={(e) => setPDue(e.target.value)}
              className="px-3.5 py-2.5 rounded-xl bg-[#F8F7F5] border border-neutral-200 text-xs"
            />
          </div>
          <textarea
            rows={2}
            value={pSummary}
            onChange={(e) => setPSummary(e.target.value)}
            placeholder="Deliverables, technical stack, or client milestones..."
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#F8F7F5] border border-neutral-200 text-xs"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreateProject(false)}
              className="min-h-[40px] px-4 py-2 rounded-xl border border-neutral-300 text-xs font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingProj}
              className="min-h-[40px] px-5 py-2 rounded-xl bg-[#111111] hover:bg-[#D65F24] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              {savingProj ? 'Creating...' : 'Create Project'}
            </button>
          </div>
        </form>
      )}

      {/* Projects Portfolio Grid */}
      {view === 'projects' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filteredProjects.length === 0 ? (
            <div className="lg:col-span-2 rounded-2xl bg-white border border-neutral-200 p-10 text-center text-xs text-neutral-500">
              No projects match your current filter.
            </div>
          ) : (
            filteredProjects.map((proj) => {
              const draft = projDrafts[proj.id] || {
                status: proj.status,
                progress: proj.progress_percent,
                dueDate: proj.due_date || '',
              };
              const isDirty =
                draft.status !== proj.status ||
                draft.progress !== proj.progress_percent ||
                draft.dueDate !== (proj.due_date || '');
              return (
                <div key={proj.id} className="rounded-2xl bg-white border border-neutral-200 p-5 flex flex-col justify-between gap-4">
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[11px] font-mono text-neutral-500">
                          {proj.code} · {proj.category} · {proj.department}
                        </div>
                        <h3 className="text-base font-bold text-[#111111] mt-0.5">{proj.name}</h3>
                      </div>
                      <span
                        className={`text-[11px] font-bold capitalize shrink-0 ${
                          proj.status === 'completed'
                            ? 'text-[#00B050]'
                            : proj.status === 'on_hold'
                            ? 'text-amber-600'
                            : 'text-[#D65F24]'
                        }`}
                      >
                        {proj.status.replace('_', ' ')}
                      </span>
                    </div>
                    {proj.summary && <p className="text-xs text-neutral-600 leading-relaxed">{proj.summary}</p>}
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-neutral-500 pt-1">
                      <span>Lead: <strong className="text-neutral-800">{proj.lead_name || 'Studio'}</strong></span>
                      <span>Due: <strong className="text-neutral-800 tabular-nums">{proj.due_date || 'Open'}</strong></span>
                    </div>
                  </div>

                  <div className="space-y-3 pt-3 border-t border-neutral-100">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-neutral-600">Completion Progress</span>
                      <span className="font-mono font-bold text-[#111111] tabular-nums">{draft.progress}%</span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-neutral-100 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#D65F24] transition-all"
                        style={{ width: `${draft.progress}%` }}
                      />
                    </div>

                    {canManageProjects && (
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-1 items-center">
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={draft.progress}
                          onChange={(e) =>
                            setProjDrafts((prev) => ({
                              ...prev,
                              [proj.id]: { ...draft, progress: Number(e.target.value) },
                            }))
                          }
                          className="sm:col-span-5 accent-[#D65F24]"
                        />
                        <select
                          value={draft.status}
                          onChange={(e) =>
                            setProjDrafts((prev) => ({
                              ...prev,
                              [proj.id]: { ...draft, status: e.target.value },
                            }))
                          }
                          className="sm:col-span-3 min-h-[38px] px-2.5 py-1.5 rounded-lg bg-[#F8F7F5] border border-neutral-200 text-xs font-semibold"
                        >
                          <option value="planning">Planning</option>
                          <option value="active">Active</option>
                          <option value="on_hold">On Hold</option>
                          <option value="completed">Completed</option>
                        </select>
                        <div className="sm:col-span-4 flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            disabled={updatingProjId === proj.id}
                            onClick={() => handleSaveProject(proj)}
                            className={`min-h-[38px] flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                              isDirty
                                ? 'bg-[#D65F24] hover:bg-[#b84c18] text-white'
                                : 'bg-[#111111] hover:bg-neutral-800 text-white'
                            }`}
                          >
                            <Save className="w-3.5 h-3.5" />
                            <span>{updatingProjId === proj.id ? 'Saving...' : 'Update'}</span>
                          </button>
                          <button
                            type="button"
                            disabled={updatingProjId === proj.id}
                            onClick={() => handleDeleteProject(proj)}
                            title="Delete project"
                            className="min-h-[38px] w-9 inline-flex items-center justify-center rounded-lg border border-neutral-200 hover:bg-red-50 hover:text-red-600 text-neutral-500 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Create Task Form */}
      {view === 'tasks' && showCreateTask && canManageTasks && (
        <form onSubmit={handleCreateTask} className="rounded-2xl bg-white border border-neutral-200 p-5 space-y-4">
          <div className="text-sm font-bold text-[#111111]">Assign New Task</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <input
              required
              value={tTitle}
              onChange={(e) => setTTitle(e.target.value)}
              placeholder="Task Title"
              className="px-3.5 py-2.5 rounded-xl bg-[#F8F7F5] border border-neutral-200 text-xs"
            />
            <select
              value={tProjectId}
              onChange={(e) => setTProjectId(e.target.value)}
              className="px-3.5 py-2.5 rounded-xl bg-[#F8F7F5] border border-neutral-200 text-xs"
            >
              <option value="">General Studio</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <select
              value={tAssigneeId}
              onChange={(e) => setTAssigneeId(e.target.value)}
              className="px-3.5 py-2.5 rounded-xl bg-[#F8F7F5] border border-neutral-200 text-xs"
            >
              <option value="">Unassigned</option>
              {staff
                .filter((m) => session.user.roleCode === 'CEO' || m.roleCode !== 'CEO')
                .map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.fullName} ({m.roleCode})
                  </option>
                ))}
            </select>
            <select
              value={tType}
              onChange={(e) => setTType(e.target.value)}
              className="px-3.5 py-2.5 rounded-xl bg-[#F8F7F5] border border-neutral-200 text-xs"
            >
              <option value="Engineering">Engineering</option>
              <option value="Design">Design</option>
              <option value="Operations">Operations</option>
              <option value="Marketing">Marketing</option>
              <option value="Finance">Finance</option>
              <option value="HR">HR &amp; Hiring</option>
            </select>
            <select
              value={tPriority}
              onChange={(e) => setTPriority(e.target.value)}
              className="px-3.5 py-2.5 rounded-xl bg-[#F8F7F5] border border-neutral-200 text-xs"
            >
              <option value="low">Low Priority</option>
              <option value="normal">Normal Priority</option>
              <option value="high">High Priority</option>
              <option value="urgent">Urgent</option>
            </select>
            <input
              type="date"
              value={tDue}
              onChange={(e) => setTDue(e.target.value)}
              className="px-3.5 py-2.5 rounded-xl bg-[#F8F7F5] border border-neutral-200 text-xs"
            />
          </div>
          <textarea
            rows={2}
            value={tDesc}
            onChange={(e) => setTDesc(e.target.value)}
            placeholder="Task acceptance criteria or implementation notes..."
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#F8F7F5] border border-neutral-200 text-xs"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreateTask(false)}
              className="min-h-[40px] px-4 py-2 rounded-xl border border-neutral-300 text-xs font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingTask}
              className="min-h-[40px] px-5 py-2 rounded-xl bg-[#111111] hover:bg-[#D65F24] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              {savingTask ? 'Assigning...' : 'Create & Notify Assignee'}
            </button>
          </div>
        </form>
      )}

      {/* 4-Column Kanban Task Board */}
      {view === 'tasks' && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {KANBAN_COLS.map((col) => {
            const colTasks = filteredTasks.filter((t) => t.status === col.id);
            return (
              <div key={col.id} className="rounded-2xl bg-white border border-neutral-200 p-4 flex flex-col gap-3">
                <div className="flex items-center justify-between border-b border-neutral-100 pb-2.5">
                  <span className={`text-xs font-bold ${col.accent}`}>{col.label}</span>
                  <span className="font-mono text-xs font-bold text-neutral-500 tabular-nums">{colTasks.length}</span>
                </div>
                {colTasks.length === 0 ? (
                  <div className="text-[11px] text-neutral-400 py-6 text-center">No tasks in {col.label}</div>
                ) : (
                  <div className="space-y-2.5">
                    {colTasks.map((task) => {
                      const canEditThis = canManageTasks || task.assignee_id === session.user.id;
                      return (
                        <div
                          key={task.id}
                          className="rounded-xl bg-[#F8F7F5] border border-neutral-200/80 p-3 space-y-2"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="text-xs font-bold text-[#111111] leading-snug">{task.title}</div>
                            {canManageTasks && (
                              <button
                                type="button"
                                disabled={updatingTaskId === task.id}
                                onClick={() => handleDeleteTask(task)}
                                className="text-neutral-400 hover:text-red-600 cursor-pointer shrink-0"
                                title="Delete task"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                          {task.description && (
                            <p className="text-[11px] text-neutral-600 line-clamp-2">{task.description}</p>
                          )}
                          <div className="text-[11px] text-neutral-500">
                            {task.project_name} · {task.task_type} ·{' '}
                            <span
                              className={`font-semibold capitalize ${
                                task.priority === 'urgent'
                                  ? 'text-red-600'
                                  : task.priority === 'high'
                                  ? 'text-[#D65F24]'
                                  : 'text-neutral-600'
                              }`}
                            >
                              {task.priority}
                            </span>
                          </div>
                          <div className="flex items-center justify-between text-[11px] text-neutral-500 pt-1">
                            <span className="truncate font-medium text-neutral-700">
                              {task.assignee_name || 'Unassigned'}
                            </span>
                            {task.due_date && <span className="font-mono shrink-0">{task.due_date}</span>}
                          </div>
                          {canEditThis && (
                            <select
                              disabled={updatingTaskId === task.id}
                              value={task.status}
                              onChange={(e) => handleMoveTask(task, e.target.value as TaskRecord['status'])}
                              className="w-full min-h-[34px] px-2 py-1 rounded-lg bg-white border border-neutral-200 text-[11px] font-semibold"
                            >
                              <option value="todo">Move to: To Do</option>
                              <option value="in_progress">Move to: In Progress</option>
                              <option value="review">Move to: In Review</option>
                              <option value="done">Move to: Completed</option>
                            </select>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

/* ============================================================================
 * 3. DECISIONS & DEPARTMENTS MODULE (ALL LEADERSHIP + CEO FINAL SIGN-OFF)
 * ============================================================================ */
export const DecisionsDepartmentsModule: React.FC<{
  session: ExecutiveSession;
  decisions: CompanyDecisionRecord[];
  departments: DepartmentRecord[];
  onDecisionUpsert: (d: CompanyDecisionRecord) => void;
  onDepartmentUpsert: (dept: DepartmentRecord) => void;
  onToast: (msg: string, tone?: 'success' | 'error') => void;
}> = ({ session, decisions, departments, onDecisionUpsert, onDepartmentUpsert, onToast }) => {
  const isLeadership = LEADERSHIP_ROLES.includes(session.user.roleCode);
  const canApproveDecisions = hasPerm(session.permissions, 'decisions.approve_major');
  const canManageDepts = hasPerm(session.permissions, 'departments.manage');

  const [tab, setTab] = useState<'decisions' | 'departments'>('decisions');
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all');

  // Proposal form
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Strategy');
  const [summary, setSummary] = useState('');
  const [submittingProp, setSubmittingProp] = useState(false);

  // CEO remarks per decision
  const [remarks, setRemarks] = useState<Record<string, string>>({});
  const [decidingId, setDecidingId] = useState<string | null>(null);

  // Department forms & edits
  const [showNewDept, setShowNewDept] = useState(false);
  const [dName, setDName] = useState('');
  const [dHead, setDHead] = useState('');
  const [dHeadRole, setDHeadRole] = useState('COO');
  const [dBudget, setDBudget] = useState('50000');
  const [dGoals, setDGoals] = useState('');
  const [dDesc, setDDesc] = useState('');
  const [savingDept, setSavingDept] = useState(false);
  const [deptDrafts, setDeptDrafts] = useState<
    Record<string, { headName: string; budgetInr: number; goals: string; description: string }>
  >({});
  const [updatingDeptId, setUpdatingDeptId] = useState<string | null>(null);

  const filteredDecisions = useMemo(
    () => decisions.filter((d) => statusFilter === 'all' || d.status === statusFilter),
    [decisions, statusFilter]
  );

  const handleSubmitProposal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (title.trim().length < 3 || summary.trim().length < 10) return;
    setSubmittingProp(true);
    try {
      const res = await adminApi.createDecision(session.token, {
        title: title.trim(),
        category,
        summary: summary.trim(),
      });
      onDecisionUpsert(res.decision);
      setTitle('');
      setSummary('');
      onToast('Decision proposal submitted to CEO approval queue.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to submit proposal.', 'error');
    } finally {
      setSubmittingProp(false);
    }
  };

  const handleCeoDecision = async (id: string, status: 'approved' | 'rejected') => {
    setDecidingId(id);
    try {
      const res = await adminApi.decideMajorDecision(session.token, id, {
        status,
        ceoRemark: remarks[id] || '',
      });
      onDecisionUpsert(res.decision);
      onToast(`Decision marked ${status.toUpperCase()}.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not update decision.', 'error');
    } finally {
      setDecidingId(null);
    }
  };

  const handleCreateDept = async (e: React.FormEvent) => {
    e.preventDefault();
    if (dName.trim().length < 2) return;
    setSavingDept(true);
    try {
      const res = await adminApi.createDepartment(session.token, {
        name: dName.trim(),
        headName: dHead.trim(),
        headRole: dHeadRole,
        budgetInr: Number(dBudget) || 0,
        goals: dGoals.trim(),
        description: dDesc.trim(),
      });
      onDepartmentUpsert(res.department);
      setDName('');
      setDHead('');
      setDGoals('');
      setDDesc('');
      setShowNewDept(false);
      onToast(`Department "${res.department.name}" created.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not create department.', 'error');
    } finally {
      setSavingDept(false);
    }
  };

  const handleUpdateDept = async (dept: DepartmentRecord) => {
    const draft = deptDrafts[dept.id] || {
      headName: dept.head_name,
      budgetInr: dept.budget_inr,
      goals: dept.goals,
      description: dept.description,
    };
    setUpdatingDeptId(dept.id);
    try {
      const res = await adminApi.updateDepartment(session.token, dept.id, draft);
      onDepartmentUpsert(res.department);
      onToast(`Updated "${res.department.name}".`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to update department.', 'error');
    } finally {
      setUpdatingDeptId(null);
    }
  };

  const totalDeptBudget = departments.reduce((sum, d) => sum + (Number(d.budget_inr) || 0), 0);

  return (
    <div className="space-y-5">
      {/* Sub-navigation */}
      <div className="rounded-2xl bg-white border border-neutral-200 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-[#F4F3F0] rounded-xl">
          <button
            type="button"
            onClick={() => setTab('decisions')}
            className={`min-h-[38px] px-4 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
              tab === 'decisions' ? 'bg-[#111111] text-white' : 'text-neutral-600 hover:text-[#111111]'
            }`}
          >
            Major Decisions ({decisions.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('departments')}
            className={`min-h-[38px] px-4 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
              tab === 'departments' ? 'bg-[#111111] text-white' : 'text-neutral-600 hover:text-[#111111]'
            }`}
          >
            Departments ({departments.length})
          </button>
        </div>

        {tab === 'decisions' ? (
          <div className="flex items-center gap-1.5">
            {(['all', 'pending', 'approved', 'rejected'] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setStatusFilter(s)}
                className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-semibold capitalize cursor-pointer ${
                  statusFilter === s
                    ? 'bg-[#D65F24] text-white'
                    : 'bg-[#F8F7F5] text-neutral-600 hover:text-[#111111]'
                }`}
              >
                {s}
              </button>
            ))}
          </div>
        ) : (
          <div className="flex items-center gap-3">
            <span className="text-xs text-neutral-500">
              Combined Allocation: <strong className="font-mono text-[#111111]">{formatInr(totalDeptBudget)}</strong>
            </span>
            {canManageDepts && (
              <button
                type="button"
                onClick={() => setShowNewDept((v) => !v)}
                className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#D65F24] text-white text-xs font-bold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Department</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* DECISIONS TAB */}
      {tab === 'decisions' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          {isLeadership && (
            <form
              onSubmit={handleSubmitProposal}
              className="xl:col-span-4 rounded-2xl bg-white border border-neutral-200 p-5 space-y-3 h-fit"
            >
              <div className="flex items-center gap-2 text-sm font-bold text-[#111111]">
                <Gavel className="w-4 h-4 text-[#D65F24]" />
                <span>Submit Executive Proposal</span>
              </div>
              <p className="text-xs text-neutral-500">
                Leadership proposals go directly into the CEO decision queue for formal sign-off.
              </p>
              <input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Proposal Title"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F8F7F5] border border-neutral-200 text-xs"
              />
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F8F7F5] border border-neutral-200 text-xs"
              >
                <option value="Strategy">Strategy &amp; Expansion</option>
                <option value="Hiring & Budget">Hiring &amp; Budget</option>
                <option value="Engineering">Engineering Architecture</option>
                <option value="Operations">Operations &amp; Delivery</option>
                <option value="Marketing">Marketing &amp; Partnerships</option>
                <option value="Policy">Company Policy</option>
              </select>
              <textarea
                required
                rows={4}
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                placeholder="Explain scope, expected impact, timeline, and budget impact..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F8F7F5] border border-neutral-200 text-xs"
              />
              <button
                type="submit"
                disabled={submittingProp}
                className="w-full min-h-[42px] rounded-xl bg-[#111111] hover:bg-[#D65F24] text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
              >
                {submittingProp ? 'Submitting...' : 'Submit for CEO Approval'}
              </button>
            </form>
          )}

          <div className={`${isLeadership ? 'xl:col-span-8' : 'xl:col-span-12'} space-y-3`}>
            {filteredDecisions.length === 0 ? (
              <div className="rounded-2xl bg-white border border-neutral-200 p-10 text-center text-xs text-neutral-500">
                No decisions match this filter.
              </div>
            ) : (
              filteredDecisions.map((d) => (
                <div key={d.id} className="rounded-2xl bg-white border border-neutral-200 p-5 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="text-[11px] text-neutral-500">
                        {d.category} · Proposed by {d.requested_by_name} ({d.requested_by_role}) ·{' '}
                        {formatDateLabel(d.created_at)}
                      </div>
                      <h3 className="text-base font-bold text-[#111111] mt-0.5">{d.title}</h3>
                    </div>
                    <span
                      className={`text-xs font-bold uppercase tracking-wide ${
                        d.status === 'approved'
                          ? 'text-[#00B050]'
                          : d.status === 'rejected'
                          ? 'text-red-600'
                          : 'text-amber-600'
                      }`}
                    >
                      {d.status}
                    </span>
                  </div>
                  <p className="text-xs text-neutral-600 leading-relaxed">{d.summary}</p>
                  {d.ceo_remark && (
                    <div className="rounded-xl bg-[#F8F7F5] border border-neutral-200 px-3.5 py-2.5 text-xs text-neutral-700">
                      <span className="font-bold text-[#111111]">CEO Remark:</span> {d.ceo_remark}
                    </div>
                  )}

                  {canApproveDecisions && (
                    <div className="pt-2 border-t border-neutral-100 flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        value={remarks[d.id] ?? d.ceo_remark ?? ''}
                        onChange={(e) => setRemarks((prev) => ({ ...prev, [d.id]: e.target.value }))}
                        placeholder="CEO remark / guidance (optional)"
                        className="flex-1 min-h-[40px] px-3 py-1.5 rounded-xl bg-[#F8F7F5] border border-neutral-200 text-xs"
                      />
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={decidingId === d.id}
                          onClick={() => handleCeoDecision(d.id, 'approved')}
                          className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-[#00B050] hover:bg-[#009945] text-white text-xs font-bold cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Approve</span>
                        </button>
                        <button
                          type="button"
                          disabled={decidingId === d.id}
                          onClick={() => handleCeoDecision(d.id, 'rejected')}
                          className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>Reject</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* DEPARTMENTS TAB */}
      {tab === 'departments' && (
        <div className="space-y-4">
          {showNewDept && canManageDepts && (
            <form onSubmit={handleCreateDept} className="rounded-2xl bg-white border border-neutral-200 p-5 space-y-3">
              <div className="text-sm font-bold text-[#111111]">Create Studio Department</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <input
                  required
                  value={dName}
                  onChange={(e) => setDName(e.target.value)}
                  placeholder="Department Name"
                  className="px-3.5 py-2.5 rounded-xl bg-[#F8F7F5] border border-neutral-200 text-xs"
                />
                <input
                  value={dHead}
                  onChange={(e) => setDHead(e.target.value)}
                  placeholder="Department Head Name"
                  className="px-3.5 py-2.5 rounded-xl bg-[#F8F7F5] border border-neutral-200 text-xs"
                />
                <input
                  value={dHeadRole}
                  onChange={(e) => setDHeadRole(e.target.value)}
                  placeholder="Head Role (e.g. CTO, COO)"
                  className="px-3.5 py-2.5 rounded-xl bg-[#F8F7F5] border border-neutral-200 text-xs"
                />
                <input
                  type="number"
                  min={0}
                  value={dBudget}
                  onChange={(e) => setDBudget(e.target.value)}
                  placeholder="Budget (INR)"
                  className="px-3.5 py-2.5 rounded-xl bg-[#F8F7F5] border border-neutral-200 text-xs font-mono"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  value={dDesc}
                  onChange={(e) => setDDesc(e.target.value)}
                  placeholder="Mandate / Description"
                  className="px-3.5 py-2.5 rounded-xl bg-[#F8F7F5] border border-neutral-200 text-xs"
                />
                <input
                  value={dGoals}
                  onChange={(e) => setDGoals(e.target.value)}
                  placeholder="Quarterly Objectives"
                  className="px-3.5 py-2.5 rounded-xl bg-[#F8F7F5] border border-neutral-200 text-xs"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowNewDept(false)}
                  className="min-h-[38px] px-4 py-1.5 rounded-xl border border-neutral-300 text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingDept}
                  className="min-h-[38px] px-5 py-1.5 rounded-xl bg-[#111111] hover:bg-[#D65F24] text-white text-xs font-bold cursor-pointer"
                >
                  {savingDept ? 'Saving...' : 'Create Department'}
                </button>
              </div>
            </form>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {departments.map((dept) => {
              const draft = deptDrafts[dept.id] || {
                headName: dept.head_name,
                budgetInr: dept.budget_inr,
                goals: dept.goals,
                description: dept.description,
              };
              return (
                <div key={dept.id} className="rounded-2xl bg-white border border-neutral-200 p-5 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <Building2 className="w-4 h-4 text-[#D65F24]" />
                        <h3 className="text-sm font-bold text-[#111111]">{dept.name}</h3>
                      </div>
                      <div className="text-[11px] text-neutral-500 mt-0.5">
                        Lead: {dept.head_name || 'Unassigned'} ({dept.head_role || 'Team'})
                      </div>
                    </div>
                    <div className="font-mono text-sm font-bold text-[#111111] tabular-nums">
                      {formatInr(dept.budget_inr)}
                    </div>
                  </div>
                  <p className="text-xs text-neutral-600">{dept.description}</p>
                  <div className="text-xs text-neutral-700 bg-[#F8F7F5] rounded-xl px-3 py-2 border border-neutral-200/70">
                    <span className="font-semibold text-[#111111]">Goal:</span> {dept.goals || '—'}
                  </div>

                  {canManageDepts && (
                    <div className="pt-2 border-t border-neutral-100 grid grid-cols-1 sm:grid-cols-12 gap-2">
                      <input
                        value={draft.headName}
                        onChange={(e) =>
                          setDeptDrafts((prev) => ({ ...prev, [dept.id]: { ...draft, headName: e.target.value } }))
                        }
                        placeholder="Dept Head"
                        className="sm:col-span-4 px-2.5 py-1.5 rounded-lg bg-[#F8F7F5] border border-neutral-200 text-xs"
                      />
                      <input
                        type="number"
                        min={0}
                        value={draft.budgetInr}
                        onChange={(e) =>
                          setDeptDrafts((prev) => ({
                            ...prev,
                            [dept.id]: { ...draft, budgetInr: Number(e.target.value) || 0 },
                          }))
                        }
                        placeholder="Budget INR"
                        className="sm:col-span-3 px-2.5 py-1.5 rounded-lg bg-[#F8F7F5] border border-neutral-200 text-xs font-mono"
                      />
                      <input
                        value={draft.goals}
                        onChange={(e) =>
                          setDeptDrafts((prev) => ({ ...prev, [dept.id]: { ...draft, goals: e.target.value } }))
                        }
                        placeholder="Goal"
                        className="sm:col-span-3 px-2.5 py-1.5 rounded-lg bg-[#F8F7F5] border border-neutral-200 text-xs"
                      />
                      <button
                        type="button"
                        disabled={updatingDeptId === dept.id}
                        onClick={() => handleUpdateDept(dept)}
                        className="sm:col-span-2 min-h-[36px] inline-flex items-center justify-center gap-1 rounded-lg bg-[#111111] hover:bg-[#D65F24] text-white text-xs font-bold cursor-pointer"
                      >
                        <Save className="w-3.5 h-3.5" />
                        <span>{updatingDeptId === dept.id ? '...' : 'Update'}</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

/* ============================================================================
 * 4. MARKETING & GROWTH ANALYTICS MODULE (CMO, CEO, PERMITTED ROLES)
 * ============================================================================ */
export const MarketingGrowthModule: React.FC<{
  session: ExecutiveSession;
  campaigns: MarketingCampaignRecord[];
  onCampaignUpsert: (c: MarketingCampaignRecord) => void;
  onCampaignDelete: (id: string) => void;
  onToast: (msg: string, tone?: 'success' | 'error') => void;
}> = ({ session, campaigns, onCampaignUpsert, onCampaignDelete, onToast }) => {
  const canManage = hasPerm(session.permissions, 'marketing.manage');
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState('');
  const [channel, setChannel] = useState('Instagram & YouTube Shorts');
  const [budgetInr, setBudgetInr] = useState('15000');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const [drafts, setDrafts] = useState<
    Record<string, { status: string; spentInr: number; impressions: number; leadsGenerated: number; conversions: number }>
  >({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const totals = useMemo(() => {
    const budget = campaigns.reduce((s, c) => s + Number(c.budget_inr || 0), 0);
    const spent = campaigns.reduce((s, c) => s + Number(c.spent_inr || 0), 0);
    const impressions = campaigns.reduce((s, c) => s + Number(c.impressions || 0), 0);
    const leads = campaigns.reduce((s, c) => s + Number(c.leads_generated || 0), 0);
    const conversions = campaigns.reduce((s, c) => s + Number(c.conversions || 0), 0);
    const cpl = leads > 0 ? spent / leads : 0;
    const convRate = leads > 0 ? (conversions / leads) * 100 : 0;
    return { budget, spent, impressions, leads, conversions, cpl, convRate };
  }, [campaigns]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) return;
    setSaving(true);
    try {
      const res = await adminApi.createMarketing(session.token, {
        name: name.trim(),
        channel: channel.trim(),
        budgetInr: Number(budgetInr) || 0,
        notes: notes.trim(),
      });
      onCampaignUpsert(res.campaign);
      setName('');
      setNotes('');
      setShowCreate(false);
      onToast(`Campaign "${res.campaign.name}" launched.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to create campaign.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdate = async (c: MarketingCampaignRecord) => {
    const d = drafts[c.id] || {
      status: c.status,
      spentInr: c.spent_inr,
      impressions: c.impressions,
      leadsGenerated: c.leads_generated,
      conversions: c.conversions,
    };
    setBusyId(c.id);
    try {
      const res = await adminApi.updateMarketing(session.token, c.id, d);
      onCampaignUpsert(res.campaign);
      onToast(`Updated "${res.campaign.name}" metrics.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not update campaign.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (c: MarketingCampaignRecord) => {
    setBusyId(c.id);
    try {
      await adminApi.deleteMarketing(session.token, c.id);
      onCampaignDelete(c.id);
      onToast(`Deleted campaign "${c.name}".`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not delete campaign.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
        <div className="rounded-2xl bg-white border border-neutral-200 p-4">
          <div className="text-xs text-neutral-500 font-semibold">Total Spend / Budget</div>
          <div className="font-mono text-lg font-bold text-[#111111] mt-1 tabular-nums">{formatInr(totals.spent)}</div>
          <div className="text-[11px] text-neutral-500 tabular-nums">of {formatInr(totals.budget)} budget</div>
        </div>
        <div className="rounded-2xl bg-white border border-neutral-200 p-4">
          <div className="text-xs text-neutral-500 font-semibold">Impressions</div>
          <div className="font-mono text-lg font-bold text-[#111111] mt-1 tabular-nums">
            {totals.impressions.toLocaleString('en-IN')}
          </div>
          <div className="text-[11px] text-neutral-500">{campaigns.length} tracked campaigns</div>
        </div>
        <div className="rounded-2xl bg-white border border-neutral-200 p-4">
          <div className="text-xs text-neutral-500 font-semibold">Leads Generated</div>
          <div className="font-mono text-lg font-bold text-[#D65F24] mt-1 tabular-nums">
            {totals.leads.toLocaleString('en-IN')}
          </div>
          <div className="text-[11px] text-neutral-500 tabular-nums">Avg CPL: {formatInr(totals.cpl)}</div>
        </div>
        <div className="rounded-2xl bg-white border border-neutral-200 p-4">
          <div className="text-xs text-neutral-500 font-semibold">Conversions</div>
          <div className="font-mono text-lg font-bold text-[#00B050] mt-1 tabular-nums">
            {totals.conversions.toLocaleString('en-IN')}
          </div>
          <div className="text-[11px] text-neutral-500 tabular-nums">
            {totals.convRate.toFixed(1)}% lead-to-win
          </div>
        </div>
        <div className="col-span-2 lg:col-span-1 rounded-2xl bg-white border border-neutral-200 p-4 flex flex-col justify-center">
          {canManage ? (
            <button
              type="button"
              onClick={() => setShowCreate((s) => !s)}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#D65F24] hover:bg-[#b84c18] text-white text-xs font-bold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>New Campaign</span>
            </button>
          ) : (
            <div className="text-xs text-neutral-500 text-center">Read-Only Analytics</div>
          )}
        </div>
      </div>

      {/* Create Campaign Form */}
      {showCreate && canManage && (
        <form onSubmit={handleCreate} className="rounded-2xl bg-white border border-neutral-200 p-5 space-y-3">
          <div className="text-sm font-bold text-[#111111]">Create Marketing Campaign</div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Campaign Name"
              className="px-3.5 py-2.5 rounded-xl bg-[#F8F7F5] border border-neutral-200 text-xs"
            />
            <input
              required
              value={channel}
              onChange={(e) => setChannel(e.target.value)}
              placeholder="Channel (Instagram, Google Ads, SEO...)"
              className="px-3.5 py-2.5 rounded-xl bg-[#F8F7F5] border border-neutral-200 text-xs"
            />
            <input
              type="number"
              min={0}
              value={budgetInr}
              onChange={(e) => setBudgetInr(e.target.value)}
              placeholder="Budget (INR)"
              className="px-3.5 py-2.5 rounded-xl bg-[#F8F7F5] border border-neutral-200 text-xs font-mono"
            />
          </div>
          <input
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Campaign objective, target audience, or creative links..."
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#F8F7F5] border border-neutral-200 text-xs"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="min-h-[38px] px-4 py-1.5 rounded-xl border border-neutral-300 text-xs font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[38px] px-5 py-1.5 rounded-xl bg-[#111111] hover:bg-[#D65F24] text-white text-xs font-bold cursor-pointer"
            >
              {saving ? 'Launching...' : 'Launch Campaign'}
            </button>
          </div>
        </form>
      )}

      {/* Campaign Cards */}
      <div className="space-y-4">
        {campaigns.length === 0 ? (
          <div className="rounded-2xl bg-white border border-neutral-200 p-10 text-center text-xs text-neutral-500">
            No marketing campaigns recorded yet.
          </div>
        ) : (
          campaigns.map((c) => {
            const d = drafts[c.id] || {
              status: c.status,
              spentInr: c.spent_inr,
              impressions: c.impressions,
              leadsGenerated: c.leads_generated,
              conversions: c.conversions,
            };
            const utilPct = c.budget_inr > 0 ? Math.min(100, Math.round((d.spentInr / c.budget_inr) * 100)) : 0;
            const convPct = d.leadsGenerated > 0 ? ((d.conversions / d.leadsGenerated) * 100).toFixed(1) : '0.0';
            return (
              <div key={c.id} className="rounded-2xl bg-white border border-neutral-200 p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="text-[11px] text-neutral-500">
                      {c.channel} · Started {c.start_date || formatDateLabel(c.created_at)} · Updated by {c.updated_by || 'Studio'}
                    </div>
                    <h3 className="text-base font-bold text-[#111111] mt-0.5">{c.name}</h3>
                    {c.notes && <p className="text-xs text-neutral-600 mt-1">{c.notes}</p>}
                  </div>
                  <div className="text-right">
                    <div className="font-mono text-sm font-bold text-[#111111] tabular-nums">
                      {formatInr(d.spentInr)} / {formatInr(c.budget_inr)}
                    </div>
                    <div className="text-[11px] text-neutral-500 tabular-nums">
                      {utilPct}% budget used · {convPct}% conv rate
                    </div>
                  </div>
                </div>

                <div className="h-1.5 w-full rounded-full bg-neutral-100 overflow-hidden">
                  <div className="h-full bg-[#D65F24]" style={{ width: `${utilPct}%` }} />
                </div>

                {canManage ? (
                  <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5 items-end pt-1">
                    <div>
                      <label className="text-[10px] font-semibold text-neutral-500 block mb-1">Status</label>
                      <select
                        value={d.status}
                        onChange={(e) => setDrafts((p) => ({ ...p, [c.id]: { ...d, status: e.target.value } }))}
                        className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg bg-[#F8F7F5] border border-neutral-200 text-xs font-semibold"
                      >
                        <option value="active">Active</option>
                        <option value="paused">Paused</option>
                        <option value="completed">Completed</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-[10px] font-semibold text-neutral-500 block mb-1">Spent (₹)</label>
                      <input
                        type="number"
                        min={0}
                        value={d.spentInr}
                        onChange={(e) =>
                          setDrafts((p) => ({ ...p, [c.id]: { ...d, spentInr: Number(e.target.value) || 0 } }))
                        }
                        className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg bg-[#F8F7F5] border border-neutral-200 text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-semibold text-neutral-500 block mb-1">Impressions</label>
                      <input
                        type="number"
                        min={0}
                        value={d.impressions}
                        onChange={(e) =>
                          setDrafts((p) => ({ ...p, [c.id]: { ...d, impressions: Number(e.target.value) || 0 } }))
                        }
                        className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg bg-[#F8F7F5] border border-neutral-200 text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-semibold text-neutral-500 block mb-1">Leads</label>
                      <input
                        type="number"
                        min={0}
                        value={d.leadsGenerated}
                        onChange={(e) =>
                          setDrafts((p) => ({ ...p, [c.id]: { ...d, leadsGenerated: Number(e.target.value) || 0 } }))
                        }
                        className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg bg-[#F8F7F5] border border-neutral-200 text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-semibold text-neutral-500 block mb-1">Conversions</label>
                      <input
                        type="number"
                        min={0}
                        value={d.conversions}
                        onChange={(e) =>
                          setDrafts((p) => ({ ...p, [c.id]: { ...d, conversions: Number(e.target.value) || 0 } }))
                        }
                        className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg bg-[#F8F7F5] border border-neutral-200 text-xs font-mono"
                      />
                    </div>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        disabled={busyId === c.id}
                        onClick={() => handleUpdate(c)}
                        className="flex-1 min-h-[38px] inline-flex items-center justify-center gap-1 rounded-lg bg-[#111111] hover:bg-[#D65F24] text-white text-xs font-bold cursor-pointer"
                      >
                        <Save className="w-3.5 h-3.5" />
                        <span>Update</span>
                      </button>
                      <button
                        type="button"
                        disabled={busyId === c.id}
                        onClick={() => handleDelete(c)}
                        className="min-h-[38px] w-9 inline-flex items-center justify-center rounded-lg border border-neutral-200 hover:bg-red-50 hover:text-red-600 text-neutral-500 cursor-pointer"
                        title="Delete campaign"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-3 gap-3 text-xs pt-1">
                    <div>Impressions: <strong className="font-mono">{c.impressions.toLocaleString('en-IN')}</strong></div>
                    <div>Leads: <strong className="font-mono">{c.leads_generated.toLocaleString('en-IN')}</strong></div>
                    <div>Conversions: <strong className="font-mono">{c.conversions.toLocaleString('en-IN')}</strong></div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};

/* ============================================================================
 * 5. DAILY ATTENDANCE & OPERATIONS MODULE (ALL 9 ROLES)
 * ============================================================================ */
export const AttendanceOperationsModule: React.FC<{
  session: ExecutiveSession;
  logs: AttendanceRecord[];
  staff: SafeStaffAccount[];
  onRecordUpsert: (rec: AttendanceRecord) => void;
  onToast: (msg: string, tone?: 'success' | 'error') => void;
}> = ({ session, logs, staff, onRecordUpsert, onToast }) => {
  const today = new Date().toISOString().slice(0, 10);
  const canViewAll = hasPerm(session.permissions, 'attendance.view_all');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [dateFilter, setDateFilter] = useState('');
  const [search, setSearch] = useState('');
  const [chartDays, setChartDays] = useState<14 | 30>(14);
  const [selectedDay, setSelectedDay] = useState<string>(today);

  const activeStaff = useMemo(() => {
    const active = staff.filter((s) => s.status === 'active');
    if (active.length > 0) return active;
    return [session.user];
  }, [staff, session.user]);

  const myToday = useMemo(
    () => logs.find((l) => l.staff_id === session.user.id && l.work_date === today),
    [logs, session.user.id, today]
  );

  // Build lookup: work_date -> staff_id -> AttendanceRecord
  const logsByDateAndStaff = useMemo(() => {
    const map = new Map<string, Map<string, AttendanceRecord>>();
    for (const l of logs) {
      if (!map.has(l.work_date)) map.set(l.work_date, new Map());
      map.get(l.work_date)!.set(l.staff_id, l);
    }
    return map;
  }, [logs]);

  // Daily chart points for the last 14 or 30 calendar days
  const dailySeries = useMemo(() => {
    const denominator = canViewAll ? Math.max(1, activeStaff.length) : 1;
    const points: Array<{
      date: string;
      shortLabel: string;
      weekday: string;
      presentCount: number;
      totalCount: number;
      percent: number;
      dayLogs: AttendanceRecord[];
    }> = [];

    const base = new Date(`${today}T00:00:00.000Z`);
    for (let offset = chartDays - 1; offset >= 0; offset--) {
      const d = new Date(base.getTime() - offset * 86400000);
      const iso = d.toISOString().slice(0, 10);
      const dayMap = logsByDateAndStaff.get(iso);
      const dayLogs = dayMap ? Array.from(dayMap.values()) : [];
      const presentCount = canViewAll
        ? dayLogs.filter((l) => l.status !== 'absent').length
        : dayMap?.has(session.user.id)
        ? 1
        : 0;
      const percent = Math.min(100, Math.round((presentCount / denominator) * 100));
      points.push({
        date: iso,
        shortLabel: d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', timeZone: 'UTC' }),
        weekday: d.toLocaleDateString('en-IN', { weekday: 'short', timeZone: 'UTC' }),
        presentCount,
        totalCount: denominator,
        percent,
        dayLogs,
      });
    }
    return points;
  }, [today, chartDays, logsByDateAndStaff, activeStaff.length, canViewAll, session.user.id]);

  // Active tracked working days within the chart window (days with any check-in + today)
  const trackedDaysInWindow = useMemo(() => {
    const days = dailySeries.filter((p) => p.presentCount > 0 || p.date === today);
    return Math.max(1, days.length);
  }, [dailySeries, today]);

  // Today's live breakdown
  const todayStats = useMemo(() => {
    const todayMap = logsByDateAndStaff.get(today) || new Map<string, AttendanceRecord>();
    const roster = (canViewAll ? activeStaff : [session.user]).map((member) => {
      const rec = todayMap.get(member.id) || null;
      let state: 'working' | 'checked_out' | 'absent' = 'absent';
      if (rec && rec.check_in_at) {
        state = rec.check_out_at ? 'checked_out' : 'working';
      }
      return { member, record: rec, state };
    });

    roster.sort((a, b) => {
      const order = { working: 0, checked_out: 1, absent: 2 };
      if (order[a.state] !== order[b.state]) return order[a.state] - order[b.state];
      return a.member.seniorityRank - b.member.seniorityRank;
    });

    const workingCount = roster.filter((r) => r.state === 'working').length;
    const checkedOutCount = roster.filter((r) => r.state === 'checked_out').length;
    const presentCount = workingCount + checkedOutCount;
    const absentCount = roster.filter((r) => r.state === 'absent').length;
    const total = Math.max(1, roster.length);
    const percent = Math.round((presentCount / total) * 100);

    return { roster, workingCount, checkedOutCount, presentCount, absentCount, total, percent };
  }, [logsByDateAndStaff, today, activeStaff, canViewAll, session.user]);

  // Selected day inspector breakdown (defaults to today)
  const selectedDayDetail = useMemo(() => {
    const found = dailySeries.find((p) => p.date === selectedDay) || dailySeries[dailySeries.length - 1];
    const dayMap = logsByDateAndStaff.get(found.date) || new Map<string, AttendanceRecord>();
    const roster = (canViewAll ? activeStaff : [session.user]).map((member) => ({
      member,
      record: dayMap.get(member.id) || null,
    }));
    const presentList = roster.filter((r) => Boolean(r.record));
    const absentList = roster.filter((r) => !r.record);
    return { ...found, presentList, absentList };
  }, [dailySeries, selectedDay, logsByDateAndStaff, activeStaff, canViewAll, session.user]);

  // Per-employee attendance percentage & total hours scorecard across selected window
  const employeeScorecard = useMemo(() => {
    const windowDateSet = new Set(dailySeries.map((p) => p.date));
    const members = canViewAll ? activeStaff : [session.user];

    return members
      .map((member) => {
        const memberLogs = logs.filter((l) => l.staff_id === member.id && windowDateSet.has(l.work_date));
        const uniqueDates = new Set(memberLogs.map((l) => l.work_date));
        const daysPresent = uniqueDates.size;
        const pct = Math.min(100, Math.round((daysPresent / trackedDaysInWindow) * 100));

        let totalMinutes = 0;
        for (const l of memberLogs) {
          if (!l.check_in_at) continue;
          const start = new Date(l.check_in_at).getTime();
          const end = l.check_out_at
            ? new Date(l.check_out_at).getTime()
            : l.work_date === today
            ? Date.now()
            : start;
          if (!Number.isNaN(start) && !Number.isNaN(end) && end >= start) {
            totalMinutes += Math.floor((end - start) / 60000);
          }
        }
        const totalHours = (totalMinutes / 60).toFixed(1);
        const avgHours = daysPresent > 0 ? (totalMinutes / 60 / daysPresent).toFixed(1) : '0.0';
        const todayRec = logsByDateAndStaff.get(today)?.get(member.id) || null;

        return {
          member,
          daysPresent,
          trackedDays: trackedDaysInWindow,
          percent: pct,
          totalHours,
          avgHours,
          todayRec,
        };
      })
      .sort((a, b) => b.percent - a.percent || b.daysPresent - a.daysPresent);
  }, [dailySeries, canViewAll, activeStaff, session.user, logs, trackedDaysInWindow, today, logsByDateAndStaff]);

  const periodAveragePercent = useMemo(() => {
    const activeDays = dailySeries.filter((p) => p.presentCount > 0 || p.date === today);
    if (activeDays.length === 0) return 0;
    const sum = activeDays.reduce((acc, p) => acc + p.percent, 0);
    return Math.round(sum / activeDays.length);
  }, [dailySeries, today]);

  const filteredLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((l) => {
      if (dateFilter && l.work_date !== dateFilter) return false;
      if (!q) return true;
      return (
        l.staff_name.toLowerCase().includes(q) ||
        l.staff_role.toLowerCase().includes(q) ||
        l.note.toLowerCase().includes(q)
      );
    });
  }, [logs, dateFilter, search]);

  const handleCheck = async (action: 'checkin' | 'checkout') => {
    setBusy(true);
    try {
      const res = await adminApi.checkAttendance(session.token, action, note.trim() || undefined);
      onRecordUpsert(res.record);
      setNote('');
      onToast(action === 'checkin' ? 'Checked in & shift resumed!' : 'Checked out for today!');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Attendance update failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleExport = () => {
    const rows: string[][] = [
      ['Date', 'Team Member', 'Role', 'Check In', 'Check Out', 'Duration', 'Status', 'Shift Note'],
      ...filteredLogs.map((l) => [
        l.work_date,
        l.staff_name,
        l.staff_role,
        formatShortTime(l.check_in_at),
        formatShortTime(l.check_out_at),
        computeDuration(l.check_in_at, l.check_out_at),
        l.status,
        l.note || '',
      ]),
    ];
    downloadCsv(`developers-studio-attendance-${today}.csv`, rows);
    onToast('Attendance CSV exported.');
  };

  return (
    <div className="space-y-5">
      {/* Auto Check-In / Check-Out Live Shift Panel */}
      <div className="rounded-2xl bg-white border border-neutral-200 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#00B050] mb-1">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Automatic Attendance Enabled · Login = Auto Check-In · Logout = Auto Check-Out</span>
            </div>
            <h2 className="text-base font-bold text-[#111111]">
              Your Shift Today · {formatDateLabel(today)}
            </h2>
            <p className="text-xs text-neutral-600 mt-0.5">
              {myToday
                ? `Checked in at ${formatShortTime(myToday.check_in_at)}${
                    myToday.check_out_at
                      ? ` · Checked out at ${formatShortTime(myToday.check_out_at)}`
                      : ' · Shift active now'
                  } · Worked ${computeDuration(myToday.check_in_at, myToday.check_out_at)}`
                : 'Your check-in starts automatically on sign-in.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => handleCheck('checkin')}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#00B050] hover:bg-[#009945] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              <UserCheck className="w-4 h-4" />
              <span>{myToday?.check_out_at ? 'Resume Shift' : myToday ? 'Save Shift Note' : 'Check In Now'}</span>
            </button>
            <button
              type="button"
              disabled={busy || !myToday}
              onClick={() => handleCheck('checkout')}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#111111] hover:bg-[#D65F24] text-white text-xs font-bold cursor-pointer disabled:opacity-40"
            >
              <Clock className="w-4 h-4" />
              <span>Check Out Early</span>
            </button>
          </div>
        </div>
        <input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Optional shift note (e.g. Office · Targeto sprint, Remote · Client call)..."
          className="w-full px-3.5 py-2.5 rounded-xl bg-[#F8F7F5] border border-neutral-200 text-xs"
        />
      </div>

      {/* Live Attendance KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="rounded-2xl bg-white border border-neutral-200 p-4">
          <div className="flex items-center justify-between text-xs font-medium text-neutral-500">
            <span>Today&apos;s Attendance</span>
            <Activity className="w-4 h-4 text-[#D65F24]" />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold text-[#111111] tabular-nums">
            {todayStats.percent}%
          </div>
          <div className="w-full h-1.5 rounded-full bg-neutral-100 mt-2 overflow-hidden">
            <div
              className={`h-full rounded-full ${
                todayStats.percent >= 80
                  ? 'bg-[#00B050]'
                  : todayStats.percent >= 50
                  ? 'bg-[#D65F24]'
                  : 'bg-red-500'
              }`}
              style={{ width: `${todayStats.percent}%` }}
            />
          </div>
          <div className="text-[11px] text-neutral-500 mt-1.5">
            {todayStats.presentCount} of {todayStats.total} {canViewAll ? 'employees came today' : 'logged today'}
          </div>
        </div>

        <div className="rounded-2xl bg-white border border-neutral-200 p-4">
          <div className="flex items-center justify-between text-xs font-medium text-neutral-500">
            <span>Working Now</span>
            <UserCheck className="w-4 h-4 text-[#00B050]" />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold text-[#00B050] tabular-nums">
            {todayStats.workingCount}
          </div>
          <div className="text-[11px] text-neutral-500 mt-1">
            Logged in &amp; shift currently active
          </div>
        </div>

        <div className="rounded-2xl bg-white border border-neutral-200 p-4">
          <div className="flex items-center justify-between text-xs font-medium text-neutral-500">
            <span>Checked Out Today</span>
            <Clock className="w-4 h-4 text-[#111111]" />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold text-[#111111] tabular-nums">
            {todayStats.checkedOutCount}
          </div>
          <div className="text-[11px] text-neutral-500 mt-1">
            Logged out &amp; shift completed
          </div>
        </div>

        <div className="rounded-2xl bg-white border border-neutral-200 p-4">
          <div className="flex items-center justify-between text-xs font-medium text-neutral-500">
            <span>{canViewAll ? 'Not Logged In Today' : `${chartDays}-Day Avg`}</span>
            <TrendingUp className="w-4 h-4 text-[#D65F24]" />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold text-[#111111] tabular-nums">
            {canViewAll ? todayStats.absentCount : `${periodAveragePercent}%`}
          </div>
          <div className="text-[11px] text-neutral-500 mt-1">
            {canViewAll ? `${chartDays}-day avg attendance: ${periodAveragePercent}%` : `Across ${trackedDaysInWindow} active day(s)`}
          </div>
        </div>
      </div>

      {/* Daily Attendance Percentage Chart (14-Day / 30-Day) */}
      <div className="rounded-2xl bg-white border border-neutral-200 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-[#111111]">
              Daily Attendance Chart &amp; Percentage ({chartDays} Days)
            </h3>
            <p className="text-xs text-neutral-500 mt-0.5">
              Click any day bar to see exactly who came and who was absent on that date.
            </p>
          </div>
          <div className="flex items-center gap-1 bg-[#F8F7F5] border border-neutral-200 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setChartDays(14)}
              className={`px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                chartDays === 14 ? 'bg-[#111111] text-white' : 'text-neutral-600 hover:bg-neutral-200/70'
              }`}
            >
              14 Days
            </button>
            <button
              type="button"
              onClick={() => setChartDays(30)}
              className={`px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                chartDays === 30 ? 'bg-[#111111] text-white' : 'text-neutral-600 hover:bg-neutral-200/70'
              }`}
            >
              30 Days
            </button>
          </div>
        </div>

        {/* Bar Chart Area */}
        <div className="overflow-x-auto pb-1">
          <div
            className={`grid gap-1.5 sm:gap-2 items-end h-48 pt-6 px-2 rounded-xl bg-[#FAF9F7] border border-neutral-100 ${
              chartDays === 14 ? 'min-w-[540px] grid-cols-14' : 'min-w-[820px]'
            }`}
            style={{
              gridTemplateColumns: `repeat(${dailySeries.length}, minmax(0, 1fr))`,
            }}
          >
            {dailySeries.map((pt) => {
              const isSelected = pt.date === selectedDayDetail.date;
              const isToday = pt.date === today;
              const barColor =
                pt.percent >= 80
                  ? 'bg-[#00B050]'
                  : pt.percent >= 50
                  ? 'bg-[#D65F24]'
                  : pt.percent > 0
                  ? 'bg-red-500'
                  : 'bg-neutral-200';
              const heightPct = pt.percent > 0 ? Math.max(12, pt.percent) : 6;

              return (
                <button
                  key={pt.date}
                  type="button"
                  onClick={() => setSelectedDay(pt.date)}
                  title={`${pt.shortLabel} (${pt.weekday}): ${pt.percent}% (${pt.presentCount}/${pt.totalCount} present)`}
                  className={`group flex flex-col items-center justify-end h-full rounded-lg px-0.5 py-1 transition-colors cursor-pointer ${
                    isSelected ? 'bg-orange-50/90 ring-1 ring-[#D65F24]' : 'hover:bg-neutral-100/80'
                  }`}
                >
                  <span
                    className={`font-mono text-[10px] font-bold tabular-nums mb-1 ${
                      pt.percent > 0 ? 'text-[#111111]' : 'text-neutral-400'
                    }`}
                  >
                    {chartDays === 14 || isSelected || pt.percent > 0 ? `${pt.percent}%` : ''}
                  </span>
                  <div className="w-full flex-1 flex items-end justify-center px-0.5">
                    <div
                      className={`w-full max-w-[26px] rounded-t-md transition-all ${barColor}`}
                      style={{ height: `${heightPct}%` }}
                    />
                  </div>
                  <span
                    className={`mt-1.5 font-mono text-[10px] leading-none truncate ${
                      isToday ? 'font-bold text-[#D65F24]' : 'text-neutral-500'
                    }`}
                  >
                    {pt.shortLabel.slice(0, 2)}
                  </span>
                  <span className="text-[9px] text-neutral-400 leading-tight">
                    {chartDays === 14 ? pt.weekday : pt.shortLabel.slice(3, 6)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Selected Date Attendance Breakdown ("Who Came on This Day") */}
        <div className="rounded-xl bg-[#F8F7F5] border border-neutral-200 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-bold text-[#111111]">
              {formatDateLabel(selectedDayDetail.date)} ({selectedDayDetail.weekday}) ·{' '}
              <span className="font-mono text-[#D65F24]">{selectedDayDetail.percent}% Attendance</span>
            </div>
            <div className="font-mono text-xs text-neutral-600 tabular-nums">
              Came: <strong className="text-[#00B050]">{selectedDayDetail.presentList.length}</strong> · Absent:{' '}
              <strong className="text-red-600">{selectedDayDetail.absentList.length}</strong>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="bg-white rounded-xl border border-neutral-200 p-3">
              <div className="text-[11px] font-bold text-[#00B050] mb-2">
                Present ({selectedDayDetail.presentList.length})
              </div>
              {selectedDayDetail.presentList.length === 0 ? (
                <p className="text-xs text-neutral-500">No check-ins recorded on this date.</p>
              ) : (
                <div className="space-y-1.5">
                  {selectedDayDetail.presentList.map(({ member, record }) => (
                    <div
                      key={member.id}
                      className="flex items-center justify-between gap-2 text-xs py-1 border-b border-neutral-100 last:border-0"
                    >
                      <span className="font-semibold text-[#111111] truncate">
                        {member.fullName}{' '}
                        <span className="font-mono text-[10px] text-neutral-500">({member.roleCode})</span>
                      </span>
                      <span className="font-mono text-[11px] text-neutral-600 shrink-0 tabular-nums">
                        {formatShortTime(record?.check_in_at)} → {record?.check_out_at ? formatShortTime(record.check_out_at) : 'Active'}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white rounded-xl border border-neutral-200 p-3">
              <div className="text-[11px] font-bold text-neutral-600 mb-2">
                Absent / Not Logged In ({selectedDayDetail.absentList.length})
              </div>
              {selectedDayDetail.absentList.length === 0 ? (
                <p className="text-xs text-[#00B050] font-medium">100% attendance on this date!</p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {selectedDayDetail.absentList.map(({ member }) => (
                    <span
                      key={member.id}
                      className="px-2.5 py-1 rounded-lg bg-[#F8F7F5] border border-neutral-200 text-xs text-neutral-700"
                    >
                      {member.fullName} <span className="font-mono text-[10px] text-neutral-400">({member.roleCode})</span>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Who Came Today + Per-Employee Attendance Percentage Scorecard */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Live Today Presence Roster */}
        <div className="xl:col-span-5 rounded-2xl bg-white border border-neutral-200 p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[#111111]">Who Came Today (Live)</h3>
              <p className="text-xs text-neutral-500">Real-time check-in &amp; check-out status</p>
            </div>
            <span className="font-mono text-xs font-bold text-[#D65F24] tabular-nums">
              {todayStats.presentCount}/{todayStats.total}
            </span>
          </div>

          <div className="divide-y divide-neutral-100">
            {todayStats.roster.map(({ member, record, state }) => (
              <div key={member.id} className="py-2.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[#111111] truncate">{member.fullName}</div>
                  <div className="text-[11px] text-neutral-500 font-mono truncate">
                    {member.roleCode}
                    {record?.check_in_at &&
                      ` · In ${formatShortTime(record.check_in_at)}${
                        record.check_out_at ? ` · Out ${formatShortTime(record.check_out_at)}` : ''
                      }`}
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <span
                    className={`inline-block px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                      state === 'working'
                        ? 'bg-emerald-100 text-emerald-800'
                        : state === 'checked_out'
                        ? 'bg-neutral-200 text-neutral-800'
                        : 'bg-red-50 text-red-700'
                    }`}
                  >
                    {state === 'working' ? 'Working Now' : state === 'checked_out' ? 'Checked Out' : 'Not In'}
                  </span>
                  {record?.check_in_at && (
                    <div className="font-mono text-[11px] text-neutral-600 mt-0.5 tabular-nums">
                      {computeDuration(record.check_in_at, record.check_out_at)}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Employee Attendance Percentage Scorecard */}
        <div className="xl:col-span-7 rounded-2xl bg-white border border-neutral-200 p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[#111111]">
                Employee Attendance Percentage ({chartDays}-Day Window)
              </h3>
              <p className="text-xs text-neutral-500">
                Presence rate &amp; logged work hours across {trackedDaysInWindow} active office day(s)
              </p>
            </div>
          </div>

          <div className="space-y-3">
            {employeeScorecard.map((row) => (
              <div
                key={row.member.id}
                className="p-3 rounded-xl bg-[#FAF9F7] border border-neutral-100 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <span className="text-xs font-bold text-[#111111]">{row.member.fullName}</span>
                    <span className="ml-2 font-mono text-[10px] text-neutral-500">{row.member.roleCode}</span>
                  </div>
                  <div className="flex items-center gap-3 font-mono text-xs tabular-nums">
                    <span className="text-neutral-600">
                      {row.daysPresent}/{row.trackedDays} days
                    </span>
                    <span className="text-neutral-600">{row.totalHours}h total</span>
                    <span
                      className={`font-bold ${
                        row.percent >= 80
                          ? 'text-[#00B050]'
                          : row.percent >= 50
                          ? 'text-[#D65F24]'
                          : 'text-red-600'
                      }`}
                    >
                      {row.percent}%
                    </span>
                  </div>
                </div>
                <div className="w-full h-2 rounded-full bg-neutral-200 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${
                      row.percent >= 80
                        ? 'bg-[#00B050]'
                        : row.percent >= 50
                        ? 'bg-[#D65F24]'
                        : 'bg-red-500'
                    }`}
                    style={{ width: `${row.percent}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Filter + Export Bar */}
      <div className="rounded-2xl bg-white border border-neutral-200 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative flex-1 min-w-[180px] max-w-xs">
            <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search member or note..."
              className="w-full min-h-[38px] pl-8 pr-3 py-1.5 rounded-xl bg-[#F8F7F5] border border-neutral-200 text-xs"
            />
          </div>
          <input
            type="date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#F8F7F5] border border-neutral-200 text-xs font-mono"
          />
          {dateFilter && (
            <button
              type="button"
              onClick={() => setDateFilter('')}
              className="text-xs font-semibold text-[#D65F24] hover:underline cursor-pointer"
            >
              Clear Date
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={handleExport}
          className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border border-neutral-300 bg-white hover:bg-[#F8F7F5] text-xs font-bold cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Export CSV</span>
        </button>
      </div>

      {/* Mobile Cards */}
      <div className="md:hidden space-y-2.5">
        {filteredLogs.length === 0 ? (
          <div className="rounded-2xl bg-white border border-neutral-200 p-8 text-center text-xs text-neutral-500">
            No attendance entries recorded yet.
          </div>
        ) : (
          filteredLogs.map((l) => (
            <div key={l.id} className="rounded-2xl bg-white border border-neutral-200 p-4 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <div className="font-bold text-xs text-[#111111]">
                  {l.staff_name} <span className="font-mono text-neutral-500">({l.staff_role})</span>
                </div>
                <span className="font-mono text-[11px] text-neutral-500">{l.work_date}</span>
              </div>
              <div className="flex items-center justify-between text-xs font-mono text-neutral-700 tabular-nums">
                <span>In: {formatShortTime(l.check_in_at)}</span>
                <span>Out: {l.check_out_at ? formatShortTime(l.check_out_at) : 'Active'}</span>
                <span className="font-bold text-[#00B050]">{computeDuration(l.check_in_at, l.check_out_at)}</span>
              </div>
              {l.note && <div className="text-[11px] text-neutral-500">{l.note}</div>}
            </div>
          ))
        )}
      </div>

      {/* Desktop High-Density Table */}
      <div className="hidden md:block rounded-2xl bg-white border border-neutral-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-neutral-200 bg-[#F8F7F5] text-[11px] font-semibold text-neutral-500">
                <th className="py-3 px-4">Date</th>
                <th className="py-3 px-4">Team Member</th>
                <th className="py-3 px-4">Role</th>
                <th className="py-3 px-4">Check In</th>
                <th className="py-3 px-4">Check Out</th>
                <th className="py-3 px-4 text-right">Duration</th>
                <th className="py-3 px-4">Shift Note</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 text-xs">
              {filteredLogs.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-neutral-500">
                    No attendance logs found.
                  </td>
                </tr>
              ) : (
                filteredLogs.map((l) => (
                  <tr key={l.id} className="hover:bg-[#FAF9F7]">
                    <td className="py-2.5 px-4 font-mono text-neutral-700 tabular-nums">{l.work_date}</td>
                    <td className="py-2.5 px-4 font-semibold text-[#111111]">{l.staff_name}</td>
                    <td className="py-2.5 px-4 font-mono text-neutral-600">{l.staff_role}</td>
                    <td className="py-2.5 px-4 font-mono text-neutral-700 tabular-nums">
                      {formatShortTime(l.check_in_at)}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-neutral-700 tabular-nums">
                      {l.check_out_at ? formatShortTime(l.check_out_at) : <span className="text-[#00B050] font-semibold">Active</span>}
                    </td>
                    <td className="py-2.5 px-4 font-mono font-semibold text-[#00B050] text-right tabular-nums">
                      {computeDuration(l.check_in_at, l.check_out_at)}
                    </td>
                    <td className="py-2.5 px-4 text-neutral-600 max-w-xs truncate">{l.note || '—'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
 * 6. STUDIO ANNOUNCEMENTS & BROADCAST HUB (ALL 9 ROLES)
 * ============================================================================ */
export const AnnouncementsHubModule: React.FC<{
  session: ExecutiveSession;
  notifications: NotificationRecord[];
  onRefresh: () => Promise<void>;
  onMarkAllReadLocal: () => void;
  onToast: (msg: string, tone?: 'success' | 'error') => void;
}> = ({ session, notifications, onRefresh, onMarkAllReadLocal, onToast }) => {
  const canBroadcast = hasPerm(session.permissions, 'notifications.broadcast');
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [targetRole, setTargetRole] = useState('ALL');
  const [severity, setSeverity] = useState<'info' | 'warning'>('info');
  const [sending, setSending] = useState(false);
  const [filter, setFilter] = useState<'all' | 'unread'>('all');

  const visible = useMemo(
    () => notifications.filter((n) => (filter === 'unread' ? n.is_read === 0 : true)),
    [notifications, filter]
  );

  const handleBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    if (title.trim().length < 2 || message.trim().length < 5) return;
    setSending(true);
    try {
      await adminApi.broadcastNotification(session.token, {
        title: title.trim(),
        message: message.trim(),
        targetRole,
        severity,
      });
      setTitle('');
      setMessage('');
      onToast(`Announcement sent to ${targetRole === 'ALL' ? 'all staff' : targetRole}.`);
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to send announcement.', 'error');
    } finally {
      setSending(false);
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await adminApi.markAllNotificationsRead(session.token);
      onMarkAllReadLocal();
      onToast('All notifications marked as read.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not mark read.', 'error');
    }
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
      {canBroadcast && (
        <form
          onSubmit={handleBroadcast}
          className="xl:col-span-4 rounded-2xl bg-white border border-neutral-200 p-5 space-y-3 h-fit"
        >
          <div className="flex items-center gap-2 text-sm font-bold text-[#111111]">
            <Megaphone className="w-4 h-4 text-[#D65F24]" />
            <span>Broadcast Announcement</span>
          </div>
          <p className="text-xs text-neutral-500">
            Deliver live real-time alerts to the entire organization or a specific executive/team role.
          </p>
          <input
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Announcement Headline"
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#F8F7F5] border border-neutral-200 text-xs"
          />
          <div className="grid grid-cols-2 gap-2.5">
            <select
              value={targetRole}
              onChange={(e) => setTargetRole(e.target.value)}
              className="px-3 py-2.5 rounded-xl bg-[#F8F7F5] border border-neutral-200 text-xs font-semibold"
            >
              <option value="ALL">All Team Members</option>
              {ALL_ROLES.map((r) => (
                <option key={r.code} value={r.code}>
                  {r.code} Only
                </option>
              ))}
            </select>
            <select
              value={severity}
              onChange={(e) => setSeverity(e.target.value as 'info' | 'warning')}
              className="px-3 py-2.5 rounded-xl bg-[#F8F7F5] border border-neutral-200 text-xs font-semibold"
            >
              <option value="info">Standard Notice</option>
              <option value="warning">Priority Alert</option>
            </select>
          </div>
          <textarea
            required
            rows={4}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Write announcement details, deadlines, or instructions..."
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#F8F7F5] border border-neutral-200 text-xs"
          />
          <button
            type="submit"
            disabled={sending}
            className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#111111] hover:bg-[#D65F24] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            <Send className="w-3.5 h-3.5" />
            <span>{sending ? 'Sending...' : 'Send Live Broadcast'}</span>
          </button>
        </form>
      )}

      <div className={`${canBroadcast ? 'xl:col-span-8' : 'xl:col-span-12'} space-y-3`}>
        <div className="rounded-2xl bg-white border border-neutral-200 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setFilter('all')}
              className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                filter === 'all' ? 'bg-[#111111] text-white' : 'bg-[#F8F7F5] text-neutral-600'
              }`}
            >
              All ({notifications.length})
            </button>
            <button
              type="button"
              onClick={() => setFilter('unread')}
              className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                filter === 'unread' ? 'bg-[#D65F24] text-white' : 'bg-[#F8F7F5] text-neutral-600'
              }`}
            >
              Unread ({notifications.filter((n) => n.is_read === 0).length})
            </button>
          </div>
          <button
            type="button"
            onClick={handleMarkAllRead}
            className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border border-neutral-300 text-xs font-semibold hover:bg-[#F8F7F5] cursor-pointer"
          >
            <Check className="w-3.5 h-3.5" />
            <span>Mark All Read</span>
          </button>
        </div>

        <div className="space-y-2.5">
          {visible.length === 0 ? (
            <div className="rounded-2xl bg-white border border-neutral-200 p-10 text-center text-xs text-neutral-500">
              Your inbox is clear.
            </div>
          ) : (
            visible.map((n) => (
              <div
                key={n.id}
                className={`rounded-2xl border p-4 space-y-1.5 ${
                  n.is_read === 0 ? 'bg-white border-neutral-300' : 'bg-[#FAF9F7] border-neutral-200'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className={`text-[11px] font-bold uppercase ${
                        n.severity === 'warning'
                          ? 'text-amber-600'
                          : n.severity === 'success'
                          ? 'text-[#00B050]'
                          : 'text-[#D65F24]'
                      }`}
                    >
                      {n.severity}
                    </span>
                    <span className="text-neutral-300">·</span>
                    <h3 className="text-sm font-bold text-[#111111]">{n.title}</h3>
                  </div>
                  <span className="font-mono text-[11px] text-neutral-500">
                    {formatDateLabel(n.created_at)} · {formatShortTime(n.created_at)}
                  </span>
                </div>
                <p className="text-xs text-neutral-600 leading-relaxed">{n.message}</p>
                <div className="text-[11px] text-neutral-500">
                  From {n.created_by} · Audience: {n.target_role === 'USER_ONLY' ? 'Direct to you' : n.target_role}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
 * 7. CEO ORGANIZATION ROLE & PERMISSIONS MATRIX (CEO EXCLUSIVE)
 * ============================================================================ */
export const GovernancePermissionsModule: React.FC<{
  session: ExecutiveSession;
  onToast: (msg: string, tone?: 'success' | 'error') => void;
}> = ({ session, onToast }) => {
  const [settings, setSettings] = useState<OrgPermissionSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedRole, setSelectedRole] = useState<ExecutiveRoleCode>('CTO');
  const [busyKey, setBusyKey] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    adminApi
      .getOrgPermissions(session.token)
      .then((res) => {
        if (active) setSettings(res);
      })
      .catch((err) => {
        if (active) onToast(err instanceof Error ? err.message : 'Could not load RBAC settings.', 'error');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [session.token, onToast]);

  const editableRoles = useMemo(
    () => (settings?.roles || []).filter((r) => r.code !== 'CEO'),
    [settings]
  );

  const groupedPerms = useMemo(() => {
    const groups = new Map<string, Array<{ key: PermissionKey; label: string }>>();
    for (const item of settings?.configurablePermissions || []) {
      const list = groups.get(item.group) || [];
      list.push({ key: item.key, label: item.label });
      groups.set(item.group, list);
    }
    return Array.from(groups.entries());
  }, [settings]);

  const handleToggle = async (roleCode: ExecutiveRoleCode, permissionKey: PermissionKey, enabled: boolean) => {
    const k = `${roleCode}:${permissionKey}`;
    setBusyKey(k);
    try {
      await adminApi.updateOrgPermission(session.token, { roleCode, permissionKey, enabled });
      setSettings((prev) => {
        if (!prev) return prev;
        const curr = new Set(prev.matrix[roleCode] || []);
        if (enabled) curr.add(permissionKey);
        else curr.delete(permissionKey);
        return {
          ...prev,
          matrix: {
            ...prev.matrix,
            [roleCode]: Array.from(curr),
          },
        };
      });
      onToast(`${roleCode} permission "${permissionKey}" ${enabled ? 'enabled' : 'disabled'}.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Permission update failed.', 'error');
    } finally {
      setBusyKey(null);
    }
  };

  if (loading || !settings) {
    return (
      <div className="rounded-2xl bg-white border border-neutral-200 p-8 text-center text-xs text-neutral-500">
        Loading organization RBAC matrix...
      </div>
    );
  }

  const activeRoleMeta = editableRoles.find((r) => r.code === selectedRole) || editableRoles[0];
  const rolePerms = new Set(settings.matrix[selectedRole] || []);

  return (
    <div className="space-y-5">
      {/* Hard-Locked Security Notice */}
      <div className="rounded-2xl bg-white border border-neutral-200 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-sm font-bold text-[#111111]">
            <SlidersHorizontal className="w-4 h-4 text-[#D65F24]" />
            <span>CEO Organization-Wide Role &amp; Permission Governance</span>
          </div>
          <p className="text-xs text-neutral-600">
            Customize operational capabilities for HR Manager and other non-CEO roles in real time (including &ldquo;Add &amp; Manage Team Members&rdquo; under Organization). Hard-locked guardrails stay permanently enforced: CEO permissions can never be changed or restricted; Finance &amp; Notes remain strictly CFO &amp; CEO only; Security Audit remains CEO, CTO, CFO, COO only; Leadership Appointments &amp; Final Hiring Approvals remain CEO only.
          </p>
        </div>
      </div>

      {/* Role Selector Strip */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
        {editableRoles.map((r) => {
          const active = r.code === selectedRole;
          return (
            <button
              key={r.code}
              type="button"
              onClick={() => setSelectedRole(r.code)}
              className={`min-h-[42px] px-4 py-2 rounded-xl border text-xs font-bold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                active
                  ? 'bg-[#111111] text-white border-[#111111]'
                  : 'bg-white text-neutral-700 border-neutral-200 hover:border-[#D65F24]'
              }`}
            >
              {r.code.replace('_', ' ')}
            </button>
          );
        })}
      </div>

      {/* Selected Role Permissions */}
      {activeRoleMeta && (
        <div className="rounded-2xl bg-white border border-neutral-200 p-5 space-y-5">
          <div className="border-b border-neutral-100 pb-4">
            <div className="text-base font-bold text-[#111111]">{activeRoleMeta.label}</div>
            <div className="text-xs text-neutral-500 mt-0.5">
              {activeRoleMeta.department} · {activeRoleMeta.summary}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {groupedPerms.map(([groupName, perms]) => (
              <div key={groupName} className="rounded-xl bg-[#F8F7F5] border border-neutral-200/80 p-4 space-y-2.5">
                <div className="text-xs font-bold text-[#111111]">{groupName}</div>
                <div className="space-y-2">
                  {perms.map((perm) => {
                    const enabled = rolePerms.has(perm.key);
                    const isBusy = busyKey === `${selectedRole}:${perm.key}`;
                    return (
                      <label
                        key={perm.key}
                        className="flex items-center justify-between gap-3 py-1.5 px-2.5 rounded-lg bg-white border border-neutral-200/70 cursor-pointer"
                      >
                        <span className="text-xs text-neutral-700 font-medium">{perm.label}</span>
                        <input
                          type="checkbox"
                          disabled={isBusy}
                          checked={enabled}
                          onChange={(e) => handleToggle(selectedRole, perm.key, e.target.checked)}
                          className="w-4 h-4 accent-[#D65F24] cursor-pointer"
                        />
                      </label>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
