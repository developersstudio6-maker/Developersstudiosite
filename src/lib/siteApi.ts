import type { User } from 'firebase/auth';
import {
  addCustomProject as addProjectFirestore,
  createInquiry as createInquiryFirestore,
  createTestimonial as createTestimonialFirestore,
  fetchAllTestimonialsAdmin,
  fetchCustomProjects,
  fetchLeaderboard,
  fetchSiteStats,
  fetchUserInquiries,
  fetchVerifiedTestimonials,
  isStudioAdmin,
  removeCustomProject as removeProjectFirestore,
  removeTestimonialByAdmin as removeTestimonialFirestore,
  saveSiteStats as saveSiteStatsFirestore,
  submitLeaderboardScore as submitLeaderboardFirestore,
  updateInquiryByAdmin as updateInquiryFirestore,
  verifyTestimonialByAdmin as verifyTestimonialFirestore,
  type BudgetRange,
  type CustomProjectRecord,
  type GameId,
  type InquiryRecord,
  type InquiryStatus,
  type LeaderboardRecord,
  type ServiceType,
  type SiteStatsRecord,
  type TestimonialRecord,
} from './firebase';

export interface PublicTeamMemberRecord {
  id: string;
  fullName: string;
  roleCode: string;
  title: string;
  department: string;
  bio: string;
  skills: string[];
  seniorityRank: number;
}

export interface SiteBootstrapPayload {
  stats: SiteStatsRecord;
  projects: CustomProjectRecord[];
  testimonials: TestimonialRecord[];
  team: PublicTeamMemberRecord[];
  leaderboards: Record<GameId, LeaderboardRecord[]>;
  serverTime: string;
}

export interface SiteCmsOverviewPayload {
  stats: SiteStatsRecord;
  projects: CustomProjectRecord[];
  testimonials: TestimonialRecord[];
  inquiries: InquiryRecord[];
  leaderboards: Record<GameId, LeaderboardRecord[]>;
  team: PublicTeamMemberRecord[];
}

export interface SiteStreamEvent {
  type:
    | 'site:connected'
    | 'site:stats_updated'
    | 'site:projects_updated'
    | 'site:testimonial_updated'
    | 'site:leaderboard_updated'
    | 'site:team_updated';
  payload?: Record<string, unknown>;
  timestamp?: string;
}

interface AdminAuthContext {
  firebaseUser?: User | null;
  execToken?: string | null;
}

async function buildAuthHeaders(ctx?: AdminAuthContext): Promise<Record<string, string>> {
  const headers: Record<string, string> = {};
  if (ctx?.execToken) {
    headers.Authorization = `Bearer ${ctx.execToken}`;
  }
  if (ctx?.firebaseUser) {
    try {
      const token = await ctx.firebaseUser.getIdToken();
      if (token) headers['X-Firebase-Id-Token'] = token;
    } catch {
      // ignore token fetch error; server enforces auth
    }
  }
  return headers;
}

async function siteRequest<T>(
  path: string,
  options: {
    method?: string;
    body?: unknown;
    auth?: AdminAuthContext;
  } = {}
): Promise<T> {
  const authHeaders = await buildAuthHeaders(options.auth);
  const headers: Record<string, string> = {
    ...authHeaders,
  };
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(`/api/site${path}`, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    cache: 'no-store',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(typeof data?.error === 'string' ? data.error : `Server error (${res.status})`);
  }
  return data as T;
}

function mergeById<T extends { id: string }>(primary: T[], secondary: T[]): T[] {
  const seen = new Set<string>();
  const merged: T[] = [];
  for (const item of primary) {
    if (!seen.has(item.id)) {
      seen.add(item.id);
      merged.push(item);
    }
  }
  for (const item of secondary) {
    if (!seen.has(item.id)) {
      seen.add(item.id);
      merged.push(item);
    }
  }
  return merged;
}

export const siteApi = {
  // Hydrate entire website from Express server (merged safely with Firestore fallback)
  async getBootstrap(): Promise<SiteBootstrapPayload> {
    const serverData = await siteRequest<SiteBootstrapPayload>('/bootstrap');

    // Also blend public Firestore collections in parallel if server is freshly booted
    const [fbStats, fbProjects, fbReviews] = await Promise.all([
      fetchSiteStats().catch(() => null),
      fetchCustomProjects().catch(() => []),
      fetchVerifiedTestimonials().catch(() => []),
    ]);

    const serverStatsEmpty =
      (serverData.stats?.websitesDelivered || 0) === 0 &&
      (serverData.stats?.gamesDeveloped || 0) === 0 &&
      (serverData.stats?.iotProjects || 0) === 0 &&
      (serverData.stats?.appsDeveloped || 0) === 0 &&
      !serverData.stats?.note;

    const mergedStats: SiteStatsRecord =
      serverStatsEmpty && fbStats
        ? fbStats
        : serverData.stats ||
          fbStats || {
            websitesDelivered: 0,
            gamesDeveloped: 0,
            iotProjects: 0,
            appsDeveloped: 0,
            note: '',
            updatedBy: 'system',
          };

    return {
      stats: mergedStats,
      projects: mergeById(serverData.projects || [], fbProjects),
      testimonials: mergeById(serverData.testimonials || [], fbReviews),
      team: Array.isArray(serverData.team) ? serverData.team : [],
      leaderboards: serverData.leaderboards || {
        'velocity-drift': [],
        'starforge-interceptor': [],
        'cyber-runner': [],
      },
      serverTime: serverData.serverTime || new Date().toISOString(),
    };
  },

  // Subscribe to real-time live website SSE stream
  subscribeStream(onEvent: (event: SiteStreamEvent) => void): () => void {
    let closed = false;
    let source: EventSource | null = null;
    let reconnectTimer: number | null = null;

    const connect = () => {
      if (closed) return;
      try {
        source = new EventSource('/api/site/stream');
        source.onmessage = (evt) => {
          if (closed || !evt.data) return;
          try {
            const parsed = JSON.parse(evt.data) as SiteStreamEvent;
            if (parsed && typeof parsed.type === 'string') {
              onEvent(parsed);
            }
          } catch {
            // ignore malformed SSE frame
          }
        };
        source.onerror = () => {
          try {
            source?.close();
          } catch {
            // ignore
          }
          source = null;
          if (!closed) {
            reconnectTimer = window.setTimeout(connect, 3500);
          }
        };
      } catch {
        if (!closed) {
          reconnectTimer = window.setTimeout(connect, 4000);
        }
      }
    };

    connect();

    return () => {
      closed = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      try {
        source?.close();
      } catch {
        // ignore
      }
    };
  },

  // Unified Project Inquiry (Server SQLite + Real-time Executive Alert + Firestore mirror if signed in)
  async submitInquiry(
    payload: {
      fullName: string;
      email: string;
      phone: string;
      serviceType: ServiceType;
      budget: BudgetRange;
      description: string;
    },
    firebaseUser?: User | null
  ): Promise<{ id: string; escalatedToSenior: boolean }> {
    const res = await siteRequest<{ id: string; escalatedToSenior: boolean }>('/inquiries', {
      method: 'POST',
      body: payload,
      auth: firebaseUser ? { firebaseUser } : undefined,
    });

    if (firebaseUser) {
      createInquiryFirestore({
        userId: firebaseUser.uid,
        fullName: payload.fullName,
        email: payload.email,
        phone: payload.phone,
        serviceType: payload.serviceType,
        budget: payload.budget,
        description: payload.description,
      }).catch(() => {
        // Non-fatal mirror: already persisted in Express Server DB
      });
    }

    return res;
  },

  // Fetch client's tracked inquiries from Express server (merged with Firestore history)
  async getMyInquiries(firebaseUser: User): Promise<InquiryRecord[]> {
    const [serverRes, fbRows] = await Promise.all([
      siteRequest<{ inquiries: InquiryRecord[] }>('/my-inquiries', {
        auth: { firebaseUser },
      }).catch(() => ({ inquiries: [] as InquiryRecord[] })),
      fetchUserInquiries(firebaseUser.uid).catch(() => [] as InquiryRecord[]),
    ]);
    return mergeById(serverRes.inquiries || [], fbRows);
  },

  // Arcade Leaderboard (Server + Firestore merge & dual-write)
  async getLeaderboard(gameId: GameId): Promise<LeaderboardRecord[]> {
    const [serverRes, fbRows] = await Promise.all([
      siteRequest<{ entries: LeaderboardRecord[] }>(`/leaderboard?gameId=${encodeURIComponent(gameId)}`).catch(() => ({
        entries: [] as LeaderboardRecord[],
      })),
      fetchLeaderboard(gameId).catch(() => [] as LeaderboardRecord[]),
    ]);
    const byUser = new Map<string, LeaderboardRecord>();
    for (const row of [...(serverRes.entries || []), ...fbRows]) {
      const key = row.userId || row.id;
      const existing = byUser.get(key);
      if (!existing || row.score > existing.score) {
        byUser.set(key, row);
      }
    }
    return Array.from(byUser.values())
      .sort((a, b) => b.score - a.score)
      .slice(0, 10);
  },

  async submitArcadeScore(
    payload: { gameId: GameId; score: number; playerName: string },
    firebaseUser: User
  ): Promise<{ saved: boolean; bestScore: number; entries: LeaderboardRecord[] }> {
    const res = await siteRequest<{ saved: boolean; bestScore: number; entries: LeaderboardRecord[] }>('/leaderboard', {
      method: 'POST',
      body: payload,
      auth: { firebaseUser },
    });

    submitLeaderboardFirestore({
      userId: firebaseUser.uid,
      playerName: payload.playerName,
      gameId: payload.gameId,
      score: payload.score,
    }).catch(() => {
      // Non-fatal mirror
    });

    return res;
  },

  // Client Testimonial Submission (Server + Firestore mirror)
  async submitTestimonial(
    payload: {
      clientName: string;
      clientRole: string;
      projectCategory: TestimonialRecord['projectCategory'];
      feedback: string;
      rating: number;
    },
    firebaseUser: User
  ): Promise<{ id: string; verified: boolean; testimonials: TestimonialRecord[] }> {
    const res = await siteRequest<{ id: string; verified: boolean; testimonials: TestimonialRecord[] }>(
      '/testimonials',
      {
        method: 'POST',
        body: payload,
        auth: { firebaseUser },
      }
    );

    createTestimonialFirestore({
      userId: firebaseUser.uid,
      clientName: payload.clientName,
      clientRole: payload.clientRole,
      projectCategory: payload.projectCategory,
      feedback: payload.feedback,
      rating: payload.rating,
      verified: isStudioAdmin(firebaseUser),
    }).catch(() => {
      // Non-fatal mirror
    });

    return res;
  },

  // Live CMS Admin API (Works with EITHER Studio Admin Google Token OR CEO Executive Vault Token)
  async getCmsOverview(auth: AdminAuthContext): Promise<SiteCmsOverviewPayload> {
    return siteRequest<SiteCmsOverviewPayload>('/cms/overview', { auth });
  },

  async updateSiteStats(
    payload: {
      websitesDelivered: number;
      gamesDeveloped: number;
      iotProjects: number;
      appsDeveloped: number;
      note: string;
    },
    auth: AdminAuthContext
  ): Promise<{ stats: SiteStatsRecord }> {
    const res = await siteRequest<{ stats: SiteStatsRecord }>('/stats', {
      method: 'PUT',
      body: payload,
      auth,
    });

    if (auth.firebaseUser && isStudioAdmin(auth.firebaseUser)) {
      saveSiteStatsFirestore(auth.firebaseUser.uid, payload).catch(() => {});
    }
    return res;
  },

  async publishProject(
    payload: {
      title: string;
      category: CustomProjectRecord['category'];
      summary: string;
      highlights: string[];
      technologies: string[];
      liveUrl?: string;
      imageUrl?: string;
      featured?: boolean;
    },
    auth: AdminAuthContext
  ): Promise<{ project: CustomProjectRecord | null; projects: CustomProjectRecord[] }> {
    let firestoreId: string | undefined;
    if (auth.firebaseUser && isStudioAdmin(auth.firebaseUser)) {
      try {
        firestoreId = await addProjectFirestore({
          ...payload,
          featured: payload.featured ?? true,
        });
      } catch {
        // continue with server ID
      }
    }
    return siteRequest<{ project: CustomProjectRecord | null; projects: CustomProjectRecord[] }>('/projects', {
      method: 'POST',
      body: { ...payload, id: firestoreId },
      auth,
    });
  },

  async deleteProject(projectId: string, auth: AdminAuthContext): Promise<{ ok: boolean; projects: CustomProjectRecord[] }> {
    const res = await siteRequest<{ ok: boolean; projects: CustomProjectRecord[] }>(
      `/projects/${encodeURIComponent(projectId)}`,
      {
        method: 'DELETE',
        auth,
      }
    );
    if (auth.firebaseUser && isStudioAdmin(auth.firebaseUser)) {
      removeProjectFirestore(projectId).catch(() => {});
    }
    return res;
  },

  async moderateTestimonial(
    testimonialId: string,
    verified: boolean,
    auth: AdminAuthContext
  ): Promise<{ ok: boolean; testimonials: TestimonialRecord[]; allTestimonials: TestimonialRecord[] }> {
    const res = await siteRequest<{
      ok: boolean;
      testimonials: TestimonialRecord[];
      allTestimonials: TestimonialRecord[];
    }>(`/testimonials/${encodeURIComponent(testimonialId)}`, {
      method: 'PATCH',
      body: { verified },
      auth,
    });
    if (auth.firebaseUser && isStudioAdmin(auth.firebaseUser)) {
      verifyTestimonialFirestore(testimonialId, verified).catch(() => {});
    }
    return res;
  },

  async deleteTestimonial(
    testimonialId: string,
    auth: AdminAuthContext
  ): Promise<{ ok: boolean; testimonials: TestimonialRecord[]; allTestimonials: TestimonialRecord[] }> {
    const res = await siteRequest<{
      ok: boolean;
      testimonials: TestimonialRecord[];
      allTestimonials: TestimonialRecord[];
    }>(`/testimonials/${encodeURIComponent(testimonialId)}`, {
      method: 'DELETE',
      auth,
    });
    if (auth.firebaseUser && isStudioAdmin(auth.firebaseUser)) {
      removeTestimonialFirestore(testimonialId).catch(() => {});
    }
    return res;
  },

  async updateInquiryStatus(
    inquiryId: string,
    status: InquiryStatus,
    adminNote: string,
    auth: AdminAuthContext
  ): Promise<{ ok: boolean }> {
    const res = await siteRequest<{ ok: boolean }>(`/inquiries/${encodeURIComponent(inquiryId)}`, {
      method: 'PATCH',
      body: { status, adminNote },
      auth,
    });
    if (auth.firebaseUser && isStudioAdmin(auth.firebaseUser)) {
      updateInquiryFirestore(inquiryId, status, adminNote).catch(() => {});
    }
    return res;
  },

  // Reconcile Firestore public collections -> Express server when Studio Admin connects
  async syncFirestorePublicCollectionsToServer(firebaseUser: User): Promise<void> {
    if (!isStudioAdmin(firebaseUser)) return;
    const [stats, projects, allReviews, driftBoard, starBoard, runnerBoard] = await Promise.all([
      fetchSiteStats().catch(() => null),
      fetchCustomProjects().catch(() => []),
      fetchAllTestimonialsAdmin().catch(() => []),
      fetchLeaderboard('velocity-drift').catch(() => []),
      fetchLeaderboard('starforge-interceptor').catch(() => []),
      fetchLeaderboard('cyber-runner').catch(() => []),
    ]);

    await siteRequest('/sync-from-firestore', {
      method: 'POST',
      body: {
        stats,
        projects,
        testimonials: allReviews,
        leaderboard: [...driftBoard, ...starBoard, ...runnerBoard],
      },
      auth: { firebaseUser },
    });
  },
};
