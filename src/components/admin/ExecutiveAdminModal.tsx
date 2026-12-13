import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ArrowLeft,
  Bell,
  Clock,
  Cloud,
  CloudOff,
  FolderKanban,
  Gavel,
  Globe,
  GraduationCap,
  HardDrive,
  Inbox,
  IndianRupee,
  LayoutDashboard,
  LogOut,
  Menu,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import {
  adminApi,
  formatRoleLabel,
  hasAnyPerm,
  hasPerm,
  type AttendanceRecord,
  type AuditLogEntry,
  type CompanyDecisionRecord,
  type DashboardSummary,
  type DepartmentRecord,
  type ExecutiveRoleCode,
  type ExecutiveSession,
  type FinanceEntry,
  type FinanceNote,
  type FxRatesPayload,
  type JobApplicationRecord,
  type MarketingCampaignRecord,
  type NotificationRecord,
  type OnlineExecutive,
  type ProjectRecord,
  type SafeStaffAccount,
  type StudentRecord,
  type StudioInquiry,
  type TaskRecord,
  type VaultStatus,
} from '../../lib/adminApi';
import { STUDIO_CONTACT } from '../../data/studioData';
import { isStudioAdmin } from '../../lib/firebase';
import { backupVaultToFirestore } from '../../lib/vaultCloudSync';
import { ExecutiveAuthScreen } from './ExecutiveAuthScreen';
import {
  FinanceVaultModule,
  InquiriesDeskModule,
  SecurityAuditModule,
  StudentsModule,
  TeamSkillsModule,
} from './ExecutiveModules';
import {
  AnnouncementsHubModule,
  AttendanceOperationsModule,
  DecisionsDepartmentsModule,
  ExecutiveOverviewModule,
  GovernancePermissionsModule,
  MarketingGrowthModule,
  ProjectsTasksModule,
  type WorkspaceNavId,
} from './ExecutiveWorkspaceModules';
import { WebsiteCmsModule } from './WebsiteCmsModule';
import { MediaVaultModule } from './MediaVaultModule';

const SECURITY_AUDIT_ROLES: ReadonlySet<ExecutiveRoleCode> = new Set(['CEO', 'CTO', 'CFO', 'COO']);
const FINANCE_AUTHORIZED_ROLES: ReadonlySet<ExecutiveRoleCode> = new Set(['CEO', 'CFO']);

interface ExecutiveAdminModalProps {
  open: boolean;
  session: ExecutiveSession | null;
  firebaseUser: User | null;
  onConnectCloudAdmin: () => Promise<User | null>;
  onSessionChange: (session: ExecutiveSession | null) => void;
  onClose: () => void;
  onOpenGoogleCms: () => void;
  onToast: (msg: string, tone?: 'success' | 'error') => void;
}

function upsertById<T extends { id: string }>(prev: T[], item: T): T[] {
  const idx = prev.findIndex((x) => x.id === item.id);
  if (idx === -1) return [item, ...prev];
  const copy = [...prev];
  copy[idx] = item;
  return copy;
}

interface SidebarNavItem {
  id: WorkspaceNavId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  group: 'Workspace' | 'Operations' | 'Growth & Finance' | 'Governance';
  show: boolean;
  badge: number;
}

export const ExecutiveAdminModal: React.FC<ExecutiveAdminModalProps> = ({
  open,
  session,
  firebaseUser,
  onConnectCloudAdmin,
  onSessionChange,
  onClose,
  onOpenGoogleCms,
  onToast,
}) => {
  const [vaultStatus, setVaultStatus] = useState<VaultStatus | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(false);
  const [activeTab, setActiveTab] = useState<WorkspaceNavId>('overview');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [checkingAttendance, setCheckingAttendance] = useState(false);
  const [cloudSyncing, setCloudSyncing] = useState(false);
  const [lastCloudSyncedAt, setLastCloudSyncedAt] = useState<string | null>(null);
  const cloudSyncTimerRef = useRef<number | null>(null);
  const firebaseUserRef = useRef<User | null>(firebaseUser);
  firebaseUserRef.current = firebaseUser;
  const isCloudAdminConnected = isStudioAdmin(firebaseUser);

  const [dashboard, setDashboard] = useState<DashboardSummary | null>(null);
  const [staff, setStaff] = useState<SafeStaffAccount[]>([]);
  const [inquiries, setInquiries] = useState<StudioInquiry[]>([]);
  const [applications, setApplications] = useState<JobApplicationRecord[]>([]);
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [tasks, setTasks] = useState<TaskRecord[]>([]);
  const [departments, setDepartments] = useState<DepartmentRecord[]>([]);
  const [decisions, setDecisions] = useState<CompanyDecisionRecord[]>([]);
  const [marketing, setMarketing] = useState<MarketingCampaignRecord[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [finance, setFinance] = useState<FinanceEntry[]>([]);
  const [financeNotes, setFinanceNotes] = useState<FinanceNote[]>([]);
  const [financeLoaded, setFinanceLoaded] = useState(false);
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [fxRates, setFxRates] = useState<FxRatesPayload | null>(null);
  const [onlineExecutives, setOnlineExecutives] = useState<OnlineExecutive[]>([]);

  // Lock background page scroll while full-screen admin dashboard is active
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [open]);

  const loadStatus = useCallback(async () => {
    setLoadingStatus(true);
    try {
      const s = await adminApi.getStatus();
      setVaultStatus(s);
    } catch {
      setVaultStatus({
        initialized: false,
        envOverrides: { CEO: false, CFO: false, CTO: false, COO: false },
        activeExecutiveCount: 0,
      });
    } finally {
      setLoadingStatus(false);
    }
  }, []);

  useEffect(() => {
    if (open && !session) loadStatus();
  }, [open, session, loadStatus]);

  const loadData = useCallback(
    async (activeSession: ExecutiveSession) => {
      setRefreshing(true);
      const token = activeSession.token;
      const p = activeSession.permissions;
      const canSeeAudit = SECURITY_AUDIT_ROLES.has(activeSession.user.roleCode);
      const canSeeFinance = FINANCE_AUTHORIZED_ROLES.has(activeSession.user.roleCode);

      try {
        const tasksList: Array<Promise<void>> = [
          adminApi.getDashboard(token).then((d) => {
            setDashboard(d);
            if (Array.isArray(d.decisions)) setDecisions(d.decisions);
          }),
          adminApi.getStaff(token).then((r) => setStaff(r.staff)),
          adminApi.getInquiries(token).then((r) => setInquiries(r.inquiries)),
        ];

        if (hasAnyPerm(p, ['projects.view_all', 'projects.view_assigned'])) {
          tasksList.push(adminApi.getProjects(token).then((r) => setProjects(r.projects)));
        } else {
          setProjects([]);
        }

        if (hasAnyPerm(p, ['tasks.view_all', 'tasks.view_assigned'])) {
          tasksList.push(adminApi.getTasks(token).then((r) => setTasks(r.tasks)));
        } else {
          setTasks([]);
        }

        if (hasPerm(p, 'departments.view')) {
          tasksList.push(adminApi.getDepartments(token).then((r) => setDepartments(r.departments)));
        } else {
          setDepartments([]);
        }

        if (hasPerm(p, 'marketing.view')) {
          tasksList.push(adminApi.getMarketing(token).then((r) => setMarketing(r.campaigns)));
        } else {
          setMarketing([]);
        }

        if (hasAnyPerm(p, ['attendance.view_all', 'attendance.self'])) {
          tasksList.push(adminApi.getAttendance(token).then((r) => setAttendance(r.logs)));
        } else {
          setAttendance([]);
        }

        if (hasPerm(p, 'notifications.view')) {
          tasksList.push(adminApi.getNotifications(token).then((r) => setNotifications(r.notifications)));
        } else {
          setNotifications([]);
        }

        if (canSeeFinance) {
          tasksList.push(
            adminApi.getFinance(token).then((r) => {
              setFinance(r.entries);
              setFinanceLoaded(true);
            })
          );
          tasksList.push(adminApi.getFinanceNotes(token).then((r) => setFinanceNotes(r.notes)));
          tasksList.push(adminApi.getFxRates(token).then(setFxRates).catch(() => {}));
        } else {
          setFinance([]);
          setFinanceNotes([]);
          setFinanceLoaded(false);
          setFxRates(null);
        }

        if (hasPerm(p, 'students.view')) {
          tasksList.push(adminApi.getStudents(token).then((r) => setStudents(r.students)));
        } else {
          setStudents([]);
        }

        if (hasPerm(p, 'recruitment.view') || canSeeAudit) {
          tasksList.push(adminApi.getRecruitment(token).then((r) => setApplications(r.applications)));
        } else {
          setApplications([]);
        }

        if (canSeeAudit) {
          tasksList.push(adminApi.getAuditLogs(token).then((r) => setAuditLogs(r.logs)));
        } else {
          setAuditLogs([]);
        }

        const results = await Promise.allSettled(tasksList);
        const firstRejection = results.find((r): r is PromiseRejectedResult => r.status === 'rejected');
        if (firstRejection) {
          const msg = firstRejection.reason instanceof Error ? firstRejection.reason.message : '';
          if (msg.toLowerCase().includes('session expired') || msg.toLowerCase().includes('authentication required')) {
            onSessionChange(null);
            onToast('Session expired. Please sign in again.', 'error');
          }
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Session expired.';
        if (msg.toLowerCase().includes('session expired')) onSessionChange(null);
        onToast(msg, 'error');
      } finally {
        setRefreshing(false);
      }
    },
    [onSessionChange, onToast]
  );

  useEffect(() => {
    if (open && session) loadData(session);
  }, [open, session, loadData]);

  // Unified real-time event handler (SSE + WebSocket)
  const sessionRef = useRef<ExecutiveSession | null>(session);
  sessionRef.current = session;

  const scheduleCloudBackup = useCallback((immediate = false) => {
    const fbUser = firebaseUserRef.current;
    const activeSess = sessionRef.current;
    if (!fbUser || !isStudioAdmin(fbUser) || !activeSess) return;

    if (cloudSyncTimerRef.current !== null) {
      window.clearTimeout(cloudSyncTimerRef.current);
      cloudSyncTimerRef.current = null;
    }

    const run = async () => {
      const currentFb = firebaseUserRef.current;
      const currentSess = sessionRef.current;
      if (!currentFb || !isStudioAdmin(currentFb) || !currentSess) return;
      setCloudSyncing(true);
      try {
        const res = await backupVaultToFirestore({
          user: currentFb,
          execToken: currentSess.token,
        });
        if (res.action === 'backed_up') {
          setLastCloudSyncedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
        }
      } catch {
        // Silent retry on next mutation or manual sync
      } finally {
        setCloudSyncing(false);
      }
    };

    if (immediate) {
      void run();
    } else {
      cloudSyncTimerRef.current = window.setTimeout(() => {
        cloudSyncTimerRef.current = null;
        void run();
      }, 1200);
    }
  }, []);

  useEffect(() => {
    return () => {
      if (cloudSyncTimerRef.current !== null) {
        window.clearTimeout(cloudSyncTimerRef.current);
      }
    };
  }, []);

  // Automatically back up once when an admin session is active and Google Studio Admin is connected
  useEffect(() => {
    if (open && session && isCloudAdminConnected) {
      scheduleCloudBackup(false);
    }
  }, [open, session, isCloudAdminConnected, scheduleCloudBackup]);

  const handleRealtimeEvent = useCallback(
    (msg: { type?: string; payload?: unknown; online?: OnlineExecutive[] }) => {
      if (!msg || typeof msg.type !== 'string') return;
      switch (msg.type) {
        case 'auth:ok':
        case 'presence:update': {
          if (Array.isArray(msg.online)) setOnlineExecutives(msg.online);
          break;
        }
        case 'session:revoked': {
          onSessionChange(null);
          onToast('Your Executive Vault session expired. Please sign in again.', 'error');
          break;
        }
        case 'finance:created':
        case 'finance:updated': {
          const entry = msg.payload as FinanceEntry | undefined;
          if (entry?.id && sessionRef.current && FINANCE_AUTHORIZED_ROLES.has(sessionRef.current.user.roleCode)) {
            setFinance((prev) => upsertById(prev, entry));
            setFinanceLoaded(true);
          }
          break;
        }
        case 'finance:deleted': {
          const payload = msg.payload as { id?: string } | undefined;
          if (payload?.id && sessionRef.current && FINANCE_AUTHORIZED_ROLES.has(sessionRef.current.user.roleCode)) {
            setFinance((prev) => prev.filter((item) => item.id !== payload.id));
            setFinanceLoaded(true);
          }
          break;
        }
        case 'finance_note:created':
        case 'finance_note:updated': {
          const note = msg.payload as FinanceNote | undefined;
          if (note?.id && sessionRef.current && FINANCE_AUTHORIZED_ROLES.has(sessionRef.current.user.roleCode)) {
            setFinanceNotes((prev) => upsertById(prev, note));
          }
          break;
        }
        case 'finance_note:deleted': {
          const payload = msg.payload as { id?: string } | undefined;
          if (payload?.id && sessionRef.current && FINANCE_AUTHORIZED_ROLES.has(sessionRef.current.user.roleCode)) {
            setFinanceNotes((prev) => prev.filter((item) => item.id !== payload.id));
          }
          break;
        }
        case 'inquiry:created': {
          const inquiry = msg.payload as StudioInquiry | undefined;
          if (inquiry?.id) {
            let isNew = false;
            setInquiries((prev) => {
              isNew = !prev.some((x) => x.id === inquiry.id);
              return upsertById(prev, inquiry);
            });
            if (isNew) {
              onToast(`New client inquiry from ${inquiry.full_name} (${inquiry.service_type}).`);
            }
          }
          break;
        }
        case 'inquiry:updated': {
          const inquiry = msg.payload as StudioInquiry | undefined;
          if (inquiry?.id) setInquiries((prev) => upsertById(prev, inquiry));
          break;
        }
        case 'application:created': {
          const app = msg.payload as JobApplicationRecord | undefined;
          if (app?.id) {
            let isNew = false;
            setApplications((prev) => {
              isNew = !prev.some((x) => x.id === app.id);
              return upsertById(prev, app);
            });
            if (isNew) {
              onToast(`New Join Team application from ${app.full_name} (${app.applying_position}).`);
            }
          }
          break;
        }
        case 'application:updated': {
          const app = msg.payload as JobApplicationRecord | undefined;
          if (app?.id) setApplications((prev) => upsertById(prev, app));
          break;
        }
        case 'project:created':
        case 'project:updated': {
          const proj = msg.payload as ProjectRecord | undefined;
          if (proj?.id) setProjects((prev) => upsertById(prev, proj));
          break;
        }
        case 'project:deleted': {
          const payload = msg.payload as { id?: string } | undefined;
          if (payload?.id) setProjects((prev) => prev.filter((p) => p.id !== payload.id));
          break;
        }
        case 'task:created':
        case 'task:updated': {
          const task = msg.payload as TaskRecord | undefined;
          if (task?.id) setTasks((prev) => upsertById(prev, task));
          break;
        }
        case 'task:deleted': {
          const payload = msg.payload as { id?: string } | undefined;
          if (payload?.id) setTasks((prev) => prev.filter((t) => t.id !== payload.id));
          break;
        }
        case 'department:created':
        case 'department:updated': {
          const dept = msg.payload as DepartmentRecord | undefined;
          if (dept?.id) setDepartments((prev) => upsertById(prev, dept));
          break;
        }
        case 'decision:created':
        case 'decision:updated': {
          const dec = msg.payload as CompanyDecisionRecord | undefined;
          if (dec?.id) setDecisions((prev) => upsertById(prev, dec));
          break;
        }
        case 'marketing:created':
        case 'marketing:updated': {
          const camp = msg.payload as MarketingCampaignRecord | undefined;
          if (camp?.id) setMarketing((prev) => upsertById(prev, camp));
          break;
        }
        case 'marketing:deleted': {
          const payload = msg.payload as { id?: string } | undefined;
          if (payload?.id) setMarketing((prev) => prev.filter((c) => c.id !== payload.id));
          break;
        }
        case 'attendance:updated': {
          const rec = msg.payload as AttendanceRecord | undefined;
          if (rec?.id) setAttendance((prev) => upsertById(prev, rec));
          break;
        }
        case 'notification:created': {
          const ntf = msg.payload as NotificationRecord | undefined;
          if (ntf?.id) {
            setNotifications((prev) => upsertById(prev, ntf));
          }
          break;
        }
        case 'student:created':
        case 'student:updated': {
          const student = msg.payload as StudentRecord | undefined;
          if (student?.id) setStudents((prev) => upsertById(prev, student));
          break;
        }
        case 'student:deleted': {
          const payload = msg.payload as { id?: string } | undefined;
          if (payload?.id) setStudents((prev) => prev.filter((s) => s.id !== payload.id));
          break;
        }
        case 'staff:created':
        case 'staff:updated': {
          const member = msg.payload as SafeStaffAccount | undefined;
          if (member?.id) {
            setStaff((prev) => {
              const existing = prev.find((x) => x.id === member.id);
              const merged =
                existing && !member.compensationNote && existing.compensationNote
                  ? { ...member, compensationNote: existing.compensationNote }
                  : member;
              return upsertById(prev, merged);
            });
          }
          break;
        }
        case 'staff:deleted': {
          const payload = msg.payload as { id?: string } | undefined;
          if (payload?.id) setStaff((prev) => prev.filter((m) => m.id !== payload.id));
          break;
        }
        case 'audit:created': {
          const log = msg.payload as AuditLogEntry | undefined;
          if (log?.id && sessionRef.current && SECURITY_AUDIT_ROLES.has(sessionRef.current.user.roleCode)) {
            setAuditLogs((prev) => upsertById(prev, log).slice(0, 150));
          }
          break;
        }
        case 'vault:changed': {
          scheduleCloudBackup(false);
          break;
        }
        default:
          break;
      }
    },
    [onSessionChange, onToast, scheduleCloudBackup]
  );

  // Dual Real-Time Engine (SSE + Companion WebSocket)
  useEffect(() => {
    if (!open || !session?.token) {
      setOnlineExecutives([]);
      return;
    }

    let disposed = false;
    let sseAbort: AbortController | null = null;
    let sseReconnectTimer: number | null = null;
    let sseAttempt = 0;
    let sseHasConnectedOnce = false;

    const connectSse = async () => {
      if (disposed || !sessionRef.current?.token) return;
      sseAbort = new AbortController();
      try {
        const res = await fetch('/api/admin/stream', {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${sessionRef.current.token}`,
            Accept: 'text/event-stream',
          },
          cache: 'no-store',
          signal: sseAbort.signal,
        });

        if (res.status === 401) {
          onSessionChange(null);
          onToast('Your Executive Vault session expired. Please sign in again.', 'error');
          return;
        }
        if (!res.ok || !res.body) throw new Error(`Stream unavailable (${res.status})`);

        const wasReconnect = sseHasConnectedOnce;
        sseHasConnectedOnce = true;
        sseAttempt = 0;
        if (wasReconnect && sessionRef.current) {
          void loadData(sessionRef.current);
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder('utf-8');
        let buffer = '';

        while (!disposed) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split('\n\n');
          buffer = frames.pop() || '';
          for (const frame of frames) {
            for (const line of frame.split('\n')) {
              if (!line.startsWith('data:')) continue;
              const jsonText = line.slice(5).trim();
              if (!jsonText) continue;
              try {
                handleRealtimeEvent(JSON.parse(jsonText));
              } catch {
                // ignore malformed frame
              }
            }
          }
        }
      } catch {
        // reconnect below
      }

      if (!disposed) {
        const delays = [1500, 3000, 5000];
        const delay = delays[Math.min(sseAttempt, delays.length - 1)];
        sseAttempt += 1;
        sseReconnectTimer = window.setTimeout(() => {
          sseReconnectTimer = null;
          void connectSse();
        }, delay);
      }
    };

    void connectSse();

    let ws: WebSocket | null = null;
    try {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      ws = new WebSocket(`${protocol}//${window.location.host}/ws/admin`);
      ws.onopen = () => {
        if (ws && !disposed && sessionRef.current?.token) {
          ws.send(JSON.stringify({ type: 'auth', token: sessionRef.current.token }));
        }
      };
      ws.onmessage = (event) => {
        if (disposed) return;
        try {
          handleRealtimeEvent(JSON.parse(String(event.data || '{}')));
        } catch {
          // ignore
        }
      };
    } catch {
      // SSE handles real-time
    }

    return () => {
      disposed = true;
      if (sseReconnectTimer !== null) window.clearTimeout(sseReconnectTimer);
      try {
        sseAbort?.abort();
      } catch {
        // ignore
      }
      try {
        ws?.close();
      } catch {
        // ignore
      }
    };
  }, [open, session?.token, loadData, handleRealtimeEvent, onSessionChange, onToast]);

  const canSeeSecurityAudit = session ? SECURITY_AUDIT_ROLES.has(session.user.roleCode) : false;
  const canSeeFinance = session ? FINANCE_AUTHORIZED_ROLES.has(session.user.roleCode) : false;
  const canSeeMarketing = session ? hasPerm(session.permissions, 'marketing.view') : false;
  const canManagePermissions = session ? hasPerm(session.permissions, 'org.manage_permissions') : false;
  const canSeeProjects = session
    ? hasAnyPerm(session.permissions, ['projects.view_all', 'projects.view_assigned', 'tasks.view_all', 'tasks.view_assigned'])
    : false;
  const canSeeAttendance = session
    ? hasAnyPerm(session.permissions, ['attendance.self', 'attendance.view_all'])
    : false;

  const liveNetBalanceInr = useMemo(() => {
    if (!session || !canSeeFinance) return null;
    if (!financeLoaded) return dashboard?.kpis.finance?.netBalanceInr ?? 0;
    let totalIn = 0;
    let totalOut = 0;
    for (const e of finance) {
      const settled = e.payment_status === 'paid' || e.payment_status === 'approved';
      if (!settled) continue;
      if (
        e.entry_type === 'income' ||
        e.entry_type === 'invoice' ||
        e.entry_type === 'targeto_revenue' ||
        e.entry_type === 'investment'
      ) {
        totalIn += Number(e.amount_inr) || 0;
      } else if (e.entry_type === 'expense' || e.entry_type === 'payroll' || e.entry_type === 'paid_for_others') {
        totalOut += Number(e.amount_inr) || 0;
      }
    }
    return totalIn - totalOut;
  }, [session, canSeeFinance, financeLoaded, finance, dashboard]);

  const livePendingInquiriesCount = useMemo(
    () =>
      inquiries.filter((i) => i.status === 'new' || i.status === 'in_review').length +
      applications.filter((a) => a.status === 'pending' || a.status === 'under_review').length,
    [inquiries, applications]
  );

  const unreadNotificationsCount = useMemo(
    () => notifications.filter((n) => n.is_read === 0).length,
    [notifications]
  );

  const pendingDecisionsCount = useMemo(
    () => decisions.filter((d) => d.status === 'pending').length,
    [decisions]
  );

  const navItems = useMemo<SidebarNavItem[]>(() => {
    if (!session) return [];
    const p = session.permissions;
    const items: SidebarNavItem[] = [
      {
        id: 'overview',
        label: 'Overview',
        icon: LayoutDashboard,
        group: 'Workspace',
        show: true,
        badge: 0,
      },
      {
        id: 'projects',
        label: 'Projects & Tasks',
        icon: FolderKanban,
        group: 'Workspace',
        show: canSeeProjects,
        badge: tasks.filter((t) => t.status !== 'done').length,
      },
      {
        id: 'announcements',
        label: 'Announcements',
        icon: Bell,
        group: 'Workspace',
        show: hasPerm(p, 'notifications.view'),
        badge: unreadNotificationsCount,
      },
      {
        id: 'inquiries',
        label: 'Inquiries & Hiring',
        icon: Inbox,
        group: 'Operations',
        show: true,
        badge: livePendingInquiriesCount,
      },
      {
        id: 'students',
        label: 'Students',
        icon: GraduationCap,
        group: 'Operations',
        show: hasPerm(p, 'students.view'),
        badge: 0,
      },
      {
        id: 'attendance',
        label: 'Attendance',
        icon: Clock,
        group: 'Operations',
        show: canSeeAttendance,
        badge: 0,
      },
      {
        id: 'media',
        label: 'Office File Vaults',
        icon: HardDrive,
        group: 'Operations',
        show: true,
        badge: 0,
      },
      {
        id: 'finance',
        label: 'Finance Vault',
        icon: IndianRupee,
        group: 'Growth & Finance',
        show: canSeeFinance,
        badge: 0,
      },
      {
        id: 'marketing',
        label: 'Marketing & Growth',
        icon: TrendingUp,
        group: 'Growth & Finance',
        show: canSeeMarketing,
        badge: 0,
      },
      {
        id: 'decisions',
        label: 'Decisions & Depts',
        icon: Gavel,
        group: 'Governance',
        show: hasPerm(p, 'departments.view'),
        badge: pendingDecisionsCount,
      },
      {
        id: 'team',
        label: 'Team & Skills',
        icon: Users,
        group: 'Governance',
        show: hasPerm(p, 'staff.view'),
        badge: 0,
      },
      {
        id: 'website',
        label: 'Live Website CMS',
        icon: Globe,
        group: 'Governance',
        show: session.user.roleCode === 'CEO' || session.user.roleCode === 'CTO',
        badge: 0,
      },
      {
        id: 'permissions',
        label: 'Role Permissions',
        icon: SlidersHorizontal,
        group: 'Governance',
        show: canManagePermissions,
        badge: 0,
      },
      {
        id: 'security',
        label: 'Security & Audit',
        icon: ShieldCheck,
        group: 'Governance',
        show: canSeeSecurityAudit,
        badge: 0,
      },
    ];
    return items.filter((item) => item.show);
  }, [
    session,
    canSeeProjects,
    canSeeAttendance,
    canSeeFinance,
    canSeeMarketing,
    canManagePermissions,
    canSeeSecurityAudit,
    tasks,
    unreadNotificationsCount,
    livePendingInquiriesCount,
    pendingDecisionsCount,
  ]);

  const groupedNav = useMemo(() => {
    const order: Array<SidebarNavItem['group']> = ['Workspace', 'Operations', 'Growth & Finance', 'Governance'];
    return order
      .map((group) => ({ group, items: navItems.filter((i) => i.group === group) }))
      .filter((g) => g.items.length > 0);
  }, [navItems]);

  // Reset tab if active tab is no longer permitted after role switch
  useEffect(() => {
    if (session && !navItems.some((item) => item.id === activeTab)) {
      setActiveTab('overview');
    }
  }, [session, navItems, activeTab]);

  if (!open) return null;

  if (!session) {
    if (loadingStatus || !vaultStatus) {
      return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#111111] text-white text-sm">
          Loading Executive Dashboard...
        </div>
      );
    }
    return (
      <ExecutiveAuthScreen
        status={vaultStatus}
        firebaseUser={firebaseUser}
        onConnectCloudAdmin={onConnectCloudAdmin}
        onAuthenticated={(next) => {
          onSessionChange(next);
          setActiveTab('overview');
          onToast(`Signed in as ${next.user.fullName} (${next.user.roleCode}) — Check-in recorded automatically.`);
        }}
        onVaultBootstrapped={async () => {
          await loadStatus();
          onToast('Executive accounts ready! Sign in with your username and password.');
        }}
        onClose={onClose}
      />
    );
  }

  const handleManualCloudSync = async () => {
    setCloudSyncing(true);
    try {
      let fbUser = firebaseUser;
      if (!fbUser || !isStudioAdmin(fbUser)) {
        fbUser = await onConnectCloudAdmin();
      }
      if (!fbUser || !isStudioAdmin(fbUser)) {
        onToast('Cloud Save requires Google Sign-in with developersstudios6@gmail.com.', 'error');
        return;
      }
      const res = await backupVaultToFirestore({ user: fbUser, execToken: session.token });
      if (res.action === 'backed_up') {
        setLastCloudSyncedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
        onToast(
          `Saved to Cloud (${res.staffCount || 0} accounts, ${res.financeCount || 0} finance entries). Persists across server restarts.`
        );
      } else {
        onToast('Cloud Vault is up to date.');
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Cloud Sync failed.', 'error');
    } finally {
      setCloudSyncing(false);
    }
  };

  const refreshNow = async () => loadData(session);

  const handleLogout = async () => {
    try {
      await adminApi.logout(session.token);
    } catch {
      // ignore
    }
    onSessionChange(null);
    onToast('Signed out — Check-out time recorded automatically.');
  };

  const handleQuickCheckIn = async (action: 'checkin' | 'checkout') => {
    setCheckingAttendance(true);
    try {
      const res = await adminApi.checkAttendance(session.token, action);
      setAttendance((prev) => upsertById(prev, res.record));
      onToast(action === 'checkin' ? 'Checked in for today.' : 'Checked out for today.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Attendance update failed.', 'error');
    } finally {
      setCheckingAttendance(false);
    }
  };

  const activeNavMeta = navItems.find((i) => i.id === activeTab) || navItems[0];
  const userInitials = session.user.fullName
    .split(' ')
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const renderSidebarContent = (isMobileDrawer = false) => (
    <div className="flex flex-col h-full bg-[#111111] text-white">
      {/* Sidebar Brand Header */}
      <div className="h-16 px-4 border-b border-neutral-800 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <img
            src={STUDIO_CONTACT.logoUrl}
            alt="DEVELOPERS STUDIO"
            referrerPolicy="no-referrer"
            className="w-8 h-8 rounded-full border border-neutral-700 shrink-0"
          />
          <div className="min-w-0">
            <div className="font-serif text-sm font-bold text-white truncate">DEVELOPERS STUDIO</div>
            <div className="text-[11px] text-neutral-400 truncate">Admin Workspace · {session.user.roleCode}</div>
          </div>
        </div>
        {isMobileDrawer && (
          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            aria-label="Close navigation menu"
            className="w-9 h-9 rounded-lg bg-neutral-900 border border-neutral-800 flex items-center justify-center text-neutral-300 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Grouped Navigation */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        {groupedNav.map((section) => (
          <div key={section.group} className="space-y-1">
            <div className="px-2.5 text-[11px] font-semibold text-neutral-500">{section.group}</div>
            {section.items.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    if (isMobileDrawer) setMobileNavOpen(false);
                  }}
                  className={`w-full min-h-[40px] flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#D65F24] text-white'
                      : 'text-neutral-300 hover:bg-neutral-900 hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.badge > 0 && (
                    <span
                      className={`font-mono text-[10px] font-bold px-1.5 py-0.5 rounded-md tabular-nums ${
                        active ? 'bg-black/25 text-white' : 'bg-neutral-800 text-neutral-200'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        ))}
      </nav>

      {/* Sidebar Executive Profile & Live Presence Footer */}
      <div className="p-3.5 border-t border-neutral-800 space-y-3 shrink-0 pb-[max(0.875rem,env(safe-area-inset-bottom))]">
        {onlineExecutives.length > 0 && (
          <div className="px-2.5 py-2 rounded-xl bg-neutral-900/90 border border-neutral-800 text-[11px] text-neutral-300">
            <div className="font-semibold text-emerald-400">
              {onlineExecutives.length} Online Now
            </div>
            <div className="text-neutral-400 truncate mt-0.5">
              {onlineExecutives.map((o) => `${o.fullName.split(' ')[0]} (${o.roleCode})`).join(', ')}
            </div>
          </div>
        )}
        <div className="flex items-center gap-2.5 px-1">
          <div className="w-9 h-9 rounded-xl bg-[#D65F24] text-white font-mono text-xs font-bold flex items-center justify-center shrink-0">
            {userInitials}
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-xs font-bold text-white truncate">{session.user.fullName}</div>
            <div className="text-[11px] text-neutral-400 truncate">{formatRoleLabel(session.user.roleCode)}</div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            title="Sign Out"
            className="w-9 h-9 rounded-lg bg-red-600/15 hover:bg-red-600 text-red-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 w-screen h-[100dvh] bg-[#F6F6F4] text-[#141414] flex overflow-hidden">
      {/* Desktop Persistent Full-Height Sidebar */}
      <aside className="hidden lg:flex w-64 shrink-0 border-r border-neutral-800 flex-col">
        {renderSidebarContent(false)}
      </aside>

      {/* Mobile Slide-Over Sidebar Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/60"
            onClick={() => setMobileNavOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative w-72 max-w-[85vw] h-[100dvh] z-10 shadow-2xl">
            {renderSidebarContent(true)}
          </aside>
        </div>
      )}

      {/* Main Full-Screen Workspace Area */}
      <div className="flex-1 min-w-0 flex flex-col h-full overflow-hidden">
        {/* Top Workspace Bar */}
        <header className="h-14 sm:h-16 bg-white border-b border-neutral-200 px-3.5 sm:px-6 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open admin navigation"
              className="lg:hidden w-10 h-10 rounded-xl bg-[#F6F6F4] border border-neutral-200 flex items-center justify-center text-[#111111] cursor-pointer shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-xs sm:text-sm min-w-0">
              <span className="hidden sm:inline text-neutral-400 font-medium whitespace-nowrap">
                Executive Dashboard
              </span>
              <span className="hidden sm:inline text-neutral-300">/</span>
              <span className="font-bold text-[#111111] truncate">{activeNavMeta?.label || 'Overview'}</span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={handleManualCloudSync}
              disabled={cloudSyncing}
              title={
                isCloudAdminConnected
                  ? lastCloudSyncedAt
                    ? `Cloud Vault synced at ${lastCloudSyncedAt}. Click to back up now.`
                    : 'Connected to Firestore Cloud Vault. Click to sync now.'
                  : 'Connect developersstudios6@gmail.com so passwords, balances, and records survive server restarts.'
              }
              className={`min-h-[38px] inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer whitespace-nowrap transition-colors disabled:opacity-60 ${
                isCloudAdminConnected
                  ? 'bg-emerald-50 hover:bg-emerald-100 border-emerald-200 text-emerald-800'
                  : 'bg-amber-50 hover:bg-amber-100 border-amber-300 text-amber-900'
              }`}
            >
              {isCloudAdminConnected ? (
                <Cloud className={`w-3.5 h-3.5 ${cloudSyncing ? 'animate-pulse' : ''}`} />
              ) : (
                <CloudOff className="w-3.5 h-3.5" />
              )}
              <span className="hidden sm:inline">
                {cloudSyncing
                  ? 'Saving...'
                  : isCloudAdminConnected
                  ? lastCloudSyncedAt
                    ? `Cloud Saved · ${lastCloudSyncedAt}`
                    : 'Cloud Sync'
                  : 'Enable Cloud Save'}
              </span>
            </button>

            {(session.user.roleCode === 'CEO' || session.user.roleCode === 'CTO') && (
              <button
                type="button"
                onClick={() => setActiveTab('website')}
                onDoubleClick={onOpenGoogleCms}
                className={`hidden md:inline-flex min-h-[38px] items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer whitespace-nowrap ${
                  activeTab === 'website'
                    ? 'bg-[#D65F24] border-[#D65F24] text-white'
                    : 'bg-[#F6F6F4] hover:bg-neutral-200/70 border-neutral-200 text-[#111111]'
                }`}
              >
                <Globe className={`w-3.5 h-3.5 ${activeTab === 'website' ? 'text-white' : 'text-[#D65F24]'}`} />
                <span>Website CMS</span>
              </button>
            )}

            {hasPerm(session.permissions, 'notifications.view') && (
              <button
                type="button"
                onClick={() => setActiveTab('announcements')}
                title="Announcements"
                className="relative w-10 h-10 rounded-xl bg-[#F6F6F4] hover:bg-neutral-200/70 border border-neutral-200 flex items-center justify-center text-neutral-700 cursor-pointer"
              >
                <Bell className="w-4 h-4" />
                {unreadNotificationsCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#D65F24] text-white font-mono text-[10px] font-bold flex items-center justify-center tabular-nums">
                    {unreadNotificationsCount > 9 ? '9+' : unreadNotificationsCount}
                  </span>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={refreshNow}
              title="Refresh Data"
              className="w-10 h-10 rounded-xl bg-[#F6F6F4] hover:bg-neutral-200/70 border border-neutral-200 flex items-center justify-center text-neutral-700 cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin text-[#D65F24]' : ''}`} />
            </button>

            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-xl bg-[#111111] hover:bg-[#D65F24] text-white text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Back to Website</span>
              <span className="sm:hidden">Exit</span>
            </button>
          </div>
        </header>

        {/* Full-Width Scrollable Main Content Canvas */}
        <main className="flex-1 overflow-y-auto px-3.5 py-4 sm:px-7 sm:py-6 pb-[calc(2rem+env(safe-area-inset-bottom))]">
          <div className="max-w-[1440px] mx-auto">
            {activeTab === 'overview' && (
              <ExecutiveOverviewModule
                session={session}
                staff={staff}
                projects={projects}
                tasks={tasks}
                inquiries={inquiries}
                applications={applications}
                students={students}
                decisions={decisions}
                marketing={marketing}
                attendance={attendance}
                notifications={notifications}
                financeEntries={finance}
                liveNetBalanceInr={liveNetBalanceInr}
                onlineExecutives={onlineExecutives}
                onNavigate={setActiveTab}
                onQuickCheckIn={handleQuickCheckIn}
                checkingAttendance={checkingAttendance}
              />
            )}

            {activeTab === 'projects' && canSeeProjects && (
              <ProjectsTasksModule
                session={session}
                projects={projects}
                tasks={tasks}
                staff={staff}
                departments={departments}
                onProjectUpsert={(proj) => setProjects((prev) => upsertById(prev, proj))}
                onProjectDelete={(id) => setProjects((prev) => prev.filter((p) => p.id !== id))}
                onTaskUpsert={(task) => setTasks((prev) => upsertById(prev, task))}
                onTaskDelete={(id) => setTasks((prev) => prev.filter((t) => t.id !== id))}
                onToast={onToast}
              />
            )}

            {activeTab === 'inquiries' && (
              <InquiriesDeskModule
                session={session}
                inquiries={inquiries}
                applications={applications}
                staff={staff}
                seniorMost={dashboard?.seniorMost ?? null}
                onInquiryUpsert={(inq) => setInquiries((prev) => upsertById(prev, inq))}
                onApplicationUpsert={(app) => setApplications((prev) => upsertById(prev, app))}
                onRefresh={refreshNow}
                onToast={onToast}
              />
            )}

            {activeTab === 'finance' && canSeeFinance && (
              <FinanceVaultModule
                session={session}
                entries={finance}
                financeNotes={financeNotes}
                fxRates={fxRates}
                onEntryUpsert={(entry) => {
                  setFinance((prev) => upsertById(prev, entry));
                  setFinanceLoaded(true);
                }}
                onEntryDelete={(id) => {
                  setFinance((prev) => prev.filter((item) => item.id !== id));
                  setFinanceLoaded(true);
                }}
                onNoteUpsert={(note) => setFinanceNotes((prev) => upsertById(prev, note))}
                onNoteDelete={(id) => setFinanceNotes((prev) => prev.filter((item) => item.id !== id))}
                onRefresh={refreshNow}
                onToast={onToast}
              />
            )}

            {activeTab === 'marketing' && canSeeMarketing && (
              <MarketingGrowthModule
                session={session}
                campaigns={marketing}
                onCampaignUpsert={(c) => setMarketing((prev) => upsertById(prev, c))}
                onCampaignDelete={(id) => setMarketing((prev) => prev.filter((c) => c.id !== id))}
                onToast={onToast}
              />
            )}

            {activeTab === 'students' && (
              <StudentsModule
                session={session}
                students={students}
                onStudentUpsert={(student) => setStudents((prev) => upsertById(prev, student))}
                onStudentDelete={(id) => setStudents((prev) => prev.filter((item) => item.id !== id))}
                onRefresh={refreshNow}
                onToast={onToast}
              />
            )}

            {activeTab === 'attendance' && canSeeAttendance && (
              <AttendanceOperationsModule
                session={session}
                logs={attendance}
                staff={staff}
                onRecordUpsert={(rec) => setAttendance((prev) => upsertById(prev, rec))}
                onToast={onToast}
              />
            )}

            {activeTab === 'decisions' && (
              <DecisionsDepartmentsModule
                session={session}
                decisions={decisions}
                departments={departments}
                onDecisionUpsert={(d) => setDecisions((prev) => upsertById(prev, d))}
                onDepartmentUpsert={(dept) => setDepartments((prev) => upsertById(prev, dept))}
                onToast={onToast}
              />
            )}

            {activeTab === 'team' && (
              <TeamSkillsModule
                session={session}
                staff={staff}
                onStaffUpsert={(member) => setStaff((prev) => upsertById(prev, member))}
                onRefresh={refreshNow}
                onToast={onToast}
              />
            )}

            {activeTab === 'announcements' && (
              <AnnouncementsHubModule
                session={session}
                notifications={notifications}
                onRefresh={refreshNow}
                onMarkAllReadLocal={() =>
                  setNotifications((prev) => prev.map((n) => ({ ...n, is_read: 1 })))
                }
                onToast={onToast}
              />
            )}

            {activeTab === 'media' && (
              <MediaVaultModule
                session={session}
                firebaseUser={firebaseUser}
                onToast={onToast}
              />
            )}

            {activeTab === 'website' && (session.user.roleCode === 'CEO' || session.user.roleCode === 'CTO') && (
              <WebsiteCmsModule
                session={session}
                firebaseUser={firebaseUser}
                onToast={onToast}
              />
            )}

            {activeTab === 'permissions' && canManagePermissions && (
              <GovernancePermissionsModule session={session} onToast={onToast} />
            )}

            {activeTab === 'security' && canSeeSecurityAudit && (
              <SecurityAuditModule
                session={session}
                staff={staff}
                auditLogs={auditLogs}
                onTokenRotated={(token, expiresAt) => onSessionChange({ ...session, token, expiresAt })}
                onToast={onToast}
              />
            )}
          </div>
        </main>
      </div>
    </div>
  );
};
