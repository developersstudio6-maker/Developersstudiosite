import crypto from 'crypto';
import express, { type Request, type Response } from 'express';
import {
  authenticateExecutiveBearer,
  bumpVaultRevision,
  getPublicLeadershipRoster,
  pushExecutiveNotification,
  vaultDb,
  verifyFirebaseStudioAdminToken,
  verifyFirebaseUserToken,
  writeExecutiveAudit,
} from './adminVault.ts';
import {
  broadcastAdminEvent,
  broadcastSiteEvent,
  registerPublicSiteSseClient,
} from './realtimeHub.ts';

// =============================================================================
// SITE TABLES (Unified SQLite Store for Public Website + Live CMS + Arcade)
// =============================================================================
vaultDb.exec(`
  CREATE TABLE IF NOT EXISTS site_stats (
    id TEXT PRIMARY KEY,
    websites_delivered INTEGER NOT NULL DEFAULT 0,
    games_developed INTEGER NOT NULL DEFAULT 0,
    iot_projects INTEGER NOT NULL DEFAULT 0,
    apps_developed INTEGER NOT NULL DEFAULT 0,
    note TEXT NOT NULL DEFAULT '',
    updated_by TEXT NOT NULL DEFAULT 'system',
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS site_projects (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'Web',
    summary TEXT NOT NULL,
    highlights_json TEXT NOT NULL DEFAULT '[]',
    technologies_json TEXT NOT NULL DEFAULT '[]',
    live_url TEXT NOT NULL DEFAULT '',
    image_url TEXT NOT NULL DEFAULT '',
    featured INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS site_testimonials (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL DEFAULT '',
    client_name TEXT NOT NULL,
    client_role TEXT NOT NULL,
    project_category TEXT NOT NULL DEFAULT 'Targeto',
    feedback TEXT NOT NULL,
    rating INTEGER NOT NULL DEFAULT 5,
    verified INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS arcade_leaderboard (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    player_name TEXT NOT NULL,
    game_id TEXT NOT NULL,
    score INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE(user_id, game_id)
  );
`);

// Ensure default counters row exists (strictly 0 until verified by Studio Admin / CEO)
const existingCounters = vaultDb.prepare("SELECT id FROM site_stats WHERE id = 'counters'").get();
if (!existingCounters) {
  vaultDb
    .prepare(
      `INSERT INTO site_stats (
        id, websites_delivered, games_developed, iot_projects, apps_developed, note, updated_by, updated_at
      ) VALUES ('counters', 0, 0, 0, 0, '', 'system', ?)`
    )
    .run(new Date().toISOString());
}

// =============================================================================
// VALIDATION, SANITIZATION & RATE LIMITING HELPERS
// =============================================================================
const VALID_GAME_IDS = new Set(['velocity-drift', 'starforge-interceptor', 'cyber-runner']);
const VALID_PROJECT_CATEGORIES = new Set(['Web', 'Games', 'IoT', 'Mobile', 'AI']);
const VALID_REVIEW_CATEGORIES = new Set(['Web', 'Games', 'IoT', 'Mobile', 'AI', 'Targeto']);
const VALID_SERVICE_TYPES = new Set([
  'Website Development',
  'Game Development',
  'App Development',
  'IoT Systems',
  'AI & Voice Solutions',
  'Full Digital Product',
]);
const VALID_BUDGETS = new Set([
  'Under ₹25,000',
  '₹25,000 – ₹75,000',
  '₹75,000 – ₹2,00,000',
  '₹2,00,000+',
  'Flexible / Discuss',
]);

const SITE_RATE_WINDOW_MS = 10 * 60 * 1000;
const SITE_RATE_MAX = 25;
const siteRateBucket = new Map<string, { count: number; resetAt: number }>();

function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) return fwd.split(',')[0].trim().slice(0, 64);
  return String(req.socket.remoteAddress || 'unknown').slice(0, 64);
}

function checkSiteRateLimit(key: string, max = SITE_RATE_MAX): boolean {
  const now = Date.now();
  const entry = siteRateBucket.get(key);
  if (!entry || now > entry.resetAt) {
    siteRateBucket.set(key, { count: 1, resetAt: now + SITE_RATE_WINDOW_MS });
    return true;
  }
  if (entry.count >= max) return false;
  entry.count += 1;
  return true;
}

function cleanStr(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, maxLen);
}

function cleanSafeHttpUrl(val: unknown): string {
  const raw = cleanStr(val, 300);
  if (!raw) return '';
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

function cleanSafeImageUrl(val: unknown): string {
  const raw = cleanStr(val, 300);
  if (!raw) return '';
  if (/^\/api\/media\/[a-zA-Z0-9_-]{4,64}\/file$/.test(raw)) {
    return raw;
  }
  if (/^\/assets\/[a-zA-Z0-9_./-]{2,200}$/.test(raw) && !raw.includes('..')) {
    return raw;
  }
  return cleanSafeHttpUrl(raw);
}

function cleanStringList(val: unknown, maxItems: number, maxItemLen: number): string[] {
  if (!Array.isArray(val)) return [];
  const out: string[] = [];
  for (const entry of val) {
    const cleaned = cleanStr(entry, maxItemLen);
    if (cleaned) out.push(cleaned);
    if (out.length >= maxItems) break;
  }
  return out;
}

function parseJsonStrArray(raw: string | undefined | null): string[] {
  try {
    const parsed = JSON.parse(raw || '[]');
    if (Array.isArray(parsed)) {
      return parsed.filter((x): x is string => typeof x === 'string');
    }
    return [];
  } catch {
    return [];
  }
}

function mapExecStatusToClientStatus(
  status: string
): 'new' | 'reviewing' | 'proposal_sent' | 'in_progress' | 'completed' {
  switch (status) {
    case 'in_review':
    case 'reviewing':
      return 'reviewing';
    case 'proposal_sent':
      return 'proposal_sent';
    case 'in_progress':
    case 'approved':
      return 'in_progress';
    case 'completed':
    case 'closed':
      return 'completed';
    default:
      return 'new';
  }
}

function mapClientStatusToExecStatus(status: string): string {
  switch (status) {
    case 'reviewing':
      return 'in_review';
    case 'proposal_sent':
      return 'proposal_sent';
    case 'in_progress':
      return 'in_progress';
    case 'completed':
      return 'completed';
    default:
      return 'new';
  }
}

// =============================================================================
// SERIALIZERS & READ HELPERS (Also imported by server.ts for /api/smart-match)
// =============================================================================
export interface SiteStatsDto {
  websitesDelivered: number;
  gamesDeveloped: number;
  iotProjects: number;
  appsDeveloped: number;
  note: string;
  updatedBy: string;
  updatedAt: string;
}

export interface SiteProjectDto {
  id: string;
  title: string;
  category: 'Web' | 'Games' | 'IoT' | 'Mobile' | 'AI';
  summary: string;
  highlights: string[];
  technologies: string[];
  liveUrl?: string;
  imageUrl?: string;
  featured: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SiteTestimonialDto {
  id: string;
  userId: string;
  clientName: string;
  clientRole: string;
  projectCategory: 'Web' | 'Games' | 'IoT' | 'Mobile' | 'AI' | 'Targeto';
  feedback: string;
  rating: number;
  verified: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SiteLeaderboardDto {
  id: string;
  userId: string;
  playerName: string;
  gameId: 'velocity-drift' | 'starforge-interceptor' | 'cyber-runner';
  score: number;
  createdAt: string;
  updatedAt: string;
}

export function getSiteStats(): SiteStatsDto {
  const row = vaultDb.prepare("SELECT * FROM site_stats WHERE id = 'counters'").get() as
    | Record<string, unknown>
    | undefined;
  return {
    websitesDelivered: Math.max(0, Number(row?.websites_delivered) || 0),
    gamesDeveloped: Math.max(0, Number(row?.games_developed) || 0),
    iotProjects: Math.max(0, Number(row?.iot_projects) || 0),
    appsDeveloped: Math.max(0, Number(row?.apps_developed) || 0),
    note: String(row?.note || ''),
    updatedBy: String(row?.updated_by || 'system'),
    updatedAt: String(row?.updated_at || new Date().toISOString()),
  };
}

export function listSiteProjects(): SiteProjectDto[] {
  const rows = vaultDb
    .prepare('SELECT * FROM site_projects ORDER BY created_at DESC LIMIT 80')
    .all() as Array<Record<string, unknown>>;
  return rows.map((r) => {
    const rawCat = String(r.category || 'Web');
    const category = (VALID_PROJECT_CATEGORIES.has(rawCat) ? rawCat : 'Web') as SiteProjectDto['category'];
    return {
      id: String(r.id),
      title: String(r.title || ''),
      category,
      summary: String(r.summary || ''),
      highlights: parseJsonStrArray(String(r.highlights_json || '[]')),
      technologies: parseJsonStrArray(String(r.technologies_json || '[]')),
      liveUrl: String(r.live_url || '') || undefined,
      imageUrl: String(r.image_url || '') || undefined,
      featured: Boolean(r.featured),
      createdAt: String(r.created_at || ''),
      updatedAt: String(r.updated_at || ''),
    };
  });
}

export function listSiteTestimonials(verifiedOnly = true): SiteTestimonialDto[] {
  const sql = verifiedOnly
    ? 'SELECT * FROM site_testimonials WHERE verified = 1 ORDER BY created_at DESC LIMIT 60'
    : 'SELECT * FROM site_testimonials ORDER BY created_at DESC LIMIT 120';
  const rows = vaultDb.prepare(sql).all() as Array<Record<string, unknown>>;
  return rows.map((r) => {
    const rawCat = String(r.project_category || 'Targeto');
    const projectCategory = (
      VALID_REVIEW_CATEGORIES.has(rawCat) ? rawCat : 'Targeto'
    ) as SiteTestimonialDto['projectCategory'];
    return {
      id: String(r.id),
      userId: String(r.user_id || ''),
      clientName: String(r.client_name || ''),
      clientRole: String(r.client_role || ''),
      projectCategory,
      feedback: String(r.feedback || ''),
      rating: Math.max(1, Math.min(5, Number(r.rating) || 5)),
      verified: Boolean(r.verified),
      createdAt: String(r.created_at || ''),
      updatedAt: String(r.updated_at || ''),
    };
  });
}

export function listLeaderboardForGame(gameId: string): SiteLeaderboardDto[] {
  if (!VALID_GAME_IDS.has(gameId)) return [];
  const rows = vaultDb
    .prepare('SELECT * FROM arcade_leaderboard WHERE game_id = ? ORDER BY score DESC, updated_at ASC LIMIT 10')
    .all(gameId) as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: String(r.id),
    userId: String(r.user_id || ''),
    playerName: String(r.player_name || 'Player'),
    gameId: gameId as SiteLeaderboardDto['gameId'],
    score: Math.max(0, Math.round(Number(r.score) || 0)),
    createdAt: String(r.created_at || ''),
    updatedAt: String(r.updated_at || ''),
  }));
}

export function listAllLeaderboards(): Record<string, SiteLeaderboardDto[]> {
  return {
    'velocity-drift': listLeaderboardForGame('velocity-drift'),
    'starforge-interceptor': listLeaderboardForGame('starforge-interceptor'),
    'cyber-runner': listLeaderboardForGame('cyber-runner'),
  };
}

// Authorize either verified Firebase Studio Admin (developersstudios6@gmail.com) OR CEO Executive Bearer token
async function authorizeSiteCmsAdmin(req: Request): Promise<{
  actorId: string;
  actorName: string;
  actorRole: string;
  via: 'firebase_admin' | 'ceo_vault';
} | null> {
  const fbHeader = typeof req.headers['x-firebase-id-token'] === 'string' ? req.headers['x-firebase-id-token'] : undefined;
  const fbAdmin = await verifyFirebaseStudioAdminToken(fbHeader);
  if (fbAdmin) {
    return {
      actorId: fbAdmin.uid,
      actorName: fbAdmin.email,
      actorRole: 'CEO',
      via: 'firebase_admin',
    };
  }

  const authHeader = typeof req.headers.authorization === 'string' ? req.headers.authorization : undefined;
  const exec = authenticateExecutiveBearer(authHeader);
  if (exec && (exec.role === 'CEO' || exec.role === 'CTO')) {
    return {
      actorId: exec.user.id,
      actorName: exec.user.full_name,
      actorRole: exec.role,
      via: 'ceo_vault',
    };
  }
  return null;
}

// =============================================================================
// EXPRESS ROUTER: /api/site/*
// =============================================================================
export function createSiteRouter(): express.Router {
  const router = express.Router();

  // 1. Single-call Website Bootstrap (Hydrates entire site from the server)
  router.get('/bootstrap', (_req: Request, res: Response) => {
    res.json({
      stats: getSiteStats(),
      projects: listSiteProjects(),
      testimonials: listSiteTestimonials(true),
      team: getPublicLeadershipRoster(),
      leaderboards: listAllLeaderboards(),
      serverTime: new Date().toISOString(),
    });
  });

  // 2. Public Real-Time Website SSE Stream
  router.get('/stream', (req: Request, res: Response) => {
    registerPublicSiteSseClient(req, res);
  });

  // 3. Unified Client Project Inquiry Submission (Works for both Guests & Signed-In Clients)
  router.post('/inquiries', async (req: Request, res: Response) => {
    const ip = getClientIp(req);
    if (!checkSiteRateLimit(`inq:${ip}`, 10)) {
      res.status(429).json({ error: 'Too many inquiries submitted recently. Please wait a few minutes.' });
      return;
    }

    const fullName = cleanStr(req.body?.fullName, 100);
    const email = cleanStr(req.body?.email, 160).toLowerCase();
    const phone = cleanStr(req.body?.phone, 25);
    const rawService = cleanStr(req.body?.serviceType, 60);
    const serviceType = VALID_SERVICE_TYPES.has(rawService) ? rawService : 'Website Development';
    const rawBudget = cleanStr(req.body?.budget, 60);
    const budget = VALID_BUDGETS.has(rawBudget) ? rawBudget : 'Flexible / Discuss';
    const description = cleanStr(req.body?.description, 2000);

    if (
      fullName.length < 2 ||
      !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) ||
      phone.length < 7 ||
      description.length < 10
    ) {
      res.status(400).json({ error: 'Please complete all required project inquiry fields.' });
      return;
    }

    // Bind verified Firebase user ID if signed in (never trust client-provided userId)
    const fbToken = typeof req.headers['x-firebase-id-token'] === 'string' ? req.headers['x-firebase-id-token'] : undefined;
    const fbUser = await verifyFirebaseUserToken(fbToken);
    const userId = fbUser ? fbUser.uid : '';

    const id = `inq_${crypto.randomUUID().slice(0, 12)}`;
    const now = new Date().toISOString();
    const isHighValue = budget === '₹2,00,000+' || serviceType === 'Full Digital Product';

    vaultDb
      .prepare(
        `INSERT INTO studio_inquiries (
          id, user_id, full_name, email, phone, service_type, budget, description, status,
          priority, escalated_to_senior, senior_status, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'new', ?, ?, 'pending', ?, ?)`
      )
      .run(
        id,
        userId,
        fullName,
        email,
        phone,
        serviceType,
        budget,
        description,
        isHighValue ? 'high' : 'normal',
        isHighValue ? 1 : 0,
        now,
        now
      );

    pushExecutiveNotification({
      targetRole: isHighValue ? 'CEO' : 'COO',
      title: isHighValue ? 'High-Value Inquiry Escalated to CEO' : 'New Client Inquiry Received',
      message: `${fullName} requested ${serviceType} (${budget}).`,
      severity: isHighValue ? 'warning' : 'info',
      createdBy: 'Website Contact Form',
    });

    const createdInquiry = vaultDb.prepare('SELECT * FROM studio_inquiries WHERE id = ?').get(id);
    broadcastAdminEvent('inquiry:created', createdInquiry, (c) => c.perms.has('inquiries.view_all'));
    bumpVaultRevision();

    res.status(201).json({
      id,
      escalatedToSenior: isHighValue,
      status: 'new',
      createdAt: now,
    });
  });

  // 4. Client's Own Tracked Inquiries (Requires verified Firebase User ID token)
  router.get('/my-inquiries', async (req: Request, res: Response) => {
    const fbToken = typeof req.headers['x-firebase-id-token'] === 'string' ? req.headers['x-firebase-id-token'] : undefined;
    const fbUser = await verifyFirebaseUserToken(fbToken);
    if (!fbUser) {
      res.status(401).json({ error: 'Please sign in with Google to view your tracked inquiries.' });
      return;
    }

    const rows = vaultDb
      .prepare(
        `SELECT * FROM studio_inquiries
         WHERE user_id = ? OR lower(email) = ?
         ORDER BY created_at DESC
         LIMIT 50`
      )
      .all(fbUser.uid, fbUser.email.toLowerCase()) as Array<Record<string, unknown>>;

    const inquiries = rows.map((r) => ({
      id: String(r.id),
      userId: String(r.user_id || fbUser.uid),
      fullName: String(r.full_name || ''),
      email: String(r.email || ''),
      phone: String(r.phone || ''),
      serviceType: String(r.service_type || 'Website Development'),
      budget: String(r.budget || 'Flexible / Discuss'),
      description: String(r.description || ''),
      status: mapExecStatusToClientStatus(String(r.status || 'new')),
      adminNote: String(r.client_note || r.senior_remark || ''),
      createdAt: String(r.created_at || ''),
      updatedAt: String(r.updated_at || ''),
    }));

    res.json({ inquiries });
  });

  // 5. Arcade Leaderboards (Public Read + Verified User High-Score Submit)
  router.get('/leaderboard', (req: Request, res: Response) => {
    const gameId = cleanStr(req.query?.gameId, 40);
    if (gameId) {
      if (!VALID_GAME_IDS.has(gameId)) {
        res.status(400).json({ error: 'Invalid game identifier.' });
        return;
      }
      res.json({ gameId, entries: listLeaderboardForGame(gameId) });
      return;
    }
    res.json({ leaderboards: listAllLeaderboards() });
  });

  router.post('/leaderboard', async (req: Request, res: Response) => {
    const ip = getClientIp(req);
    if (!checkSiteRateLimit(`lb:${ip}`, 30)) {
      res.status(429).json({ error: 'Too many score submissions recently. Please wait a moment.' });
      return;
    }

    const fbToken = typeof req.headers['x-firebase-id-token'] === 'string' ? req.headers['x-firebase-id-token'] : undefined;
    const fbUser = await verifyFirebaseUserToken(fbToken);
    if (!fbUser) {
      res.status(401).json({ error: 'Please sign in with Google to record your high score.' });
      return;
    }

    const gameId = cleanStr(req.body?.gameId, 40);
    if (!VALID_GAME_IDS.has(gameId)) {
      res.status(400).json({ error: 'Invalid arcade game ID.' });
      return;
    }
    const rawScore = Number(req.body?.score);
    if (!Number.isFinite(rawScore) || rawScore < 0 || rawScore > 10_000_000) {
      res.status(400).json({ error: 'Invalid score value.' });
      return;
    }
    const score = Math.round(rawScore);
    const playerName =
      cleanStr(req.body?.playerName, 60) || fbUser.name || fbUser.email.split('@')[0] || 'Studio Player';

    const docId = `${gameId}_${fbUser.uid}`;
    const now = new Date().toISOString();

    const existing = vaultDb
      .prepare('SELECT id, score FROM arcade_leaderboard WHERE user_id = ? AND game_id = ?')
      .get(fbUser.uid, gameId) as { id: string; score: number } | undefined;

    if (existing) {
      if (score <= existing.score) {
        res.json({
          saved: false,
          bestScore: existing.score,
          entries: listLeaderboardForGame(gameId),
        });
        return;
      }
      vaultDb
        .prepare('UPDATE arcade_leaderboard SET score = ?, player_name = ?, updated_at = ? WHERE id = ?')
        .run(score, playerName, now, existing.id);
    } else {
      vaultDb
        .prepare(
          `INSERT INTO arcade_leaderboard (id, user_id, player_name, game_id, score, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        )
        .run(docId, fbUser.uid, playerName, gameId, score, now, now);
    }

    const entries = listLeaderboardForGame(gameId);
    broadcastSiteEvent('site:leaderboard_updated', { gameId, entries });

    res.status(201).json({
      saved: true,
      bestScore: score,
      entries,
    });
  });

  // 6. Client Testimonials (Public Verified List + Verified User Submission)
  router.get('/testimonials', (_req: Request, res: Response) => {
    res.json({ testimonials: listSiteTestimonials(true) });
  });

  router.post('/testimonials', async (req: Request, res: Response) => {
    const ip = getClientIp(req);
    if (!checkSiteRateLimit(`rev:${ip}`, 8)) {
      res.status(429).json({ error: 'Too many reviews submitted recently. Please try again later.' });
      return;
    }

    const fbToken = typeof req.headers['x-firebase-id-token'] === 'string' ? req.headers['x-firebase-id-token'] : undefined;
    const fbUser = await verifyFirebaseUserToken(fbToken);
    if (!fbUser) {
      res.status(401).json({ error: 'Please sign in with Google to submit verified feedback.' });
      return;
    }

    const clientName = cleanStr(req.body?.clientName, 80);
    const clientRole = cleanStr(req.body?.clientRole, 100);
    const rawCat = cleanStr(req.body?.projectCategory, 30);
    const projectCategory = VALID_REVIEW_CATEGORIES.has(rawCat) ? rawCat : 'Targeto';
    const feedback = cleanStr(req.body?.feedback, 600);
    const rating = Math.max(1, Math.min(5, Math.round(Number(req.body?.rating) || 5)));

    if (clientName.length < 2 || clientRole.length < 2 || feedback.length < 10) {
      res.status(400).json({ error: 'Please enter your name, role, and at least 10 characters of feedback.' });
      return;
    }

    const verified = fbUser.isStudioAdmin ? 1 : 0;
    const id = `rev_${crypto.randomUUID().slice(0, 12)}`;
    const now = new Date().toISOString();

    vaultDb
      .prepare(
        `INSERT INTO site_testimonials (
          id, user_id, client_name, client_role, project_category, feedback, rating, verified, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(id, fbUser.uid, clientName, clientRole, projectCategory, feedback, rating, verified, now, now);

    pushExecutiveNotification({
      targetRole: 'CEO',
      title: verified ? 'Verified Testimonial Published' : 'New Client Review Pending Approval',
      message: `${clientName} (${clientRole}) rated ${rating}/5 for ${projectCategory}.`,
      severity: 'info',
      createdBy: 'Website Reviews',
    });

    if (verified) {
      broadcastSiteEvent('site:testimonial_updated', { testimonials: listSiteTestimonials(true) });
    }

    res.status(201).json({
      id,
      verified: Boolean(verified),
      testimonials: listSiteTestimonials(true),
    });
  });

  // 7. Admin Live CMS Endpoints (Studio Admin Google Token OR CEO Executive Bearer Token)
  router.get('/cms/overview', async (req: Request, res: Response) => {
    const admin = await authorizeSiteCmsAdmin(req);
    if (!admin) {
      res.status(403).json({ error: 'Website CMS access requires Studio Admin or CEO authentication.' });
      return;
    }

    const rawInquiries = vaultDb
      .prepare('SELECT * FROM studio_inquiries ORDER BY created_at DESC LIMIT 120')
      .all() as Array<Record<string, unknown>>;

    const inquiries = rawInquiries.map((r) => ({
      id: String(r.id),
      userId: String(r.user_id || ''),
      fullName: String(r.full_name || ''),
      email: String(r.email || ''),
      phone: String(r.phone || ''),
      serviceType: String(r.service_type || 'Website Development'),
      budget: String(r.budget || 'Flexible / Discuss'),
      description: String(r.description || ''),
      status: mapExecStatusToClientStatus(String(r.status || 'new')),
      adminNote: String(r.client_note || r.senior_remark || r.internal_notes || ''),
      createdAt: String(r.created_at || ''),
      updatedAt: String(r.updated_at || ''),
    }));

    res.json({
      stats: getSiteStats(),
      projects: listSiteProjects(),
      testimonials: listSiteTestimonials(false),
      inquiries,
      leaderboards: listAllLeaderboards(),
      team: getPublicLeadershipRoster(),
    });
  });

  router.put('/stats', async (req: Request, res: Response) => {
    const admin = await authorizeSiteCmsAdmin(req);
    if (!admin) {
      res.status(403).json({ error: 'Only Studio Admin or CEO can update live website counters.' });
      return;
    }

    const websitesDelivered = Math.max(0, Math.min(100000, Math.round(Number(req.body?.websitesDelivered) || 0)));
    const gamesDeveloped = Math.max(0, Math.min(100000, Math.round(Number(req.body?.gamesDeveloped) || 0)));
    const iotProjects = Math.max(0, Math.min(100000, Math.round(Number(req.body?.iotProjects) || 0)));
    const appsDeveloped = Math.max(0, Math.min(100000, Math.round(Number(req.body?.appsDeveloped) || 0)));
    const note = cleanStr(req.body?.note, 200);
    const now = new Date().toISOString();

    vaultDb
      .prepare(
        `INSERT OR REPLACE INTO site_stats (
          id, websites_delivered, games_developed, iot_projects, apps_developed, note, updated_by, updated_at
        ) VALUES ('counters', ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(websitesDelivered, gamesDeveloped, iotProjects, appsDeveloped, note, admin.actorId, now);

    writeExecutiveAudit(
      { id: admin.actorId, name: admin.actorName, role: admin.actorRole },
      'SITE_STATS_UPDATED',
      'website',
      `Updated live counters: Web ${websitesDelivered}, Games ${gamesDeveloped}, IoT ${iotProjects}, Apps ${appsDeveloped}.`,
      getClientIp(req)
    );

    const stats = getSiteStats();
    broadcastSiteEvent('site:stats_updated', { stats });
    res.json({ stats });
  });

  router.post('/projects', async (req: Request, res: Response) => {
    const admin = await authorizeSiteCmsAdmin(req);
    if (!admin) {
      res.status(403).json({ error: 'Only Studio Admin or CEO can publish portfolio projects.' });
      return;
    }

    const title = cleanStr(req.body?.title, 100);
    const rawCat = cleanStr(req.body?.category, 30);
    const category = VALID_PROJECT_CATEGORIES.has(rawCat) ? rawCat : 'Web';
    const summary = cleanStr(req.body?.summary, 800);
    const highlights = cleanStringList(req.body?.highlights, 8, 180);
    const technologies = cleanStringList(req.body?.technologies, 10, 50);
    const liveUrl = cleanSafeHttpUrl(req.body?.liveUrl);
    const imageUrl = cleanSafeImageUrl(req.body?.imageUrl);
    const featured = req.body?.featured === false ? 0 : 1;

    if (title.length < 2 || summary.length < 10) {
      res.status(400).json({ error: 'Project title (min 2 chars) and summary (min 10 chars) are required.' });
      return;
    }

    const safeHighlights = highlights.length > 0 ? highlights : ['Engineered by DEVELOPERS STUDIO'];
    const safeTech = technologies.length > 0 ? technologies : ['React', 'TypeScript'];
    const id = cleanStr(req.body?.id, 80) || `proj_${crypto.randomUUID().slice(0, 12)}`;
    const now = new Date().toISOString();

    vaultDb
      .prepare(
        `INSERT OR REPLACE INTO site_projects (
          id, title, category, summary, highlights_json, technologies_json,
          live_url, image_url, featured, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        title,
        category,
        summary,
        JSON.stringify(safeHighlights),
        JSON.stringify(safeTech),
        liveUrl,
        imageUrl,
        featured,
        now,
        now
      );

    writeExecutiveAudit(
      { id: admin.actorId, name: admin.actorName, role: admin.actorRole },
      'SITE_PROJECT_PUBLISHED',
      'website',
      `Published portfolio project "${title}" (${category}).`,
      getClientIp(req)
    );

    const projects = listSiteProjects();
    broadcastSiteEvent('site:projects_updated', { projects });
    res.status(201).json({
      project: projects.find((p) => p.id === id) || null,
      projects,
    });
  });

  router.delete('/projects/:id', async (req: Request, res: Response) => {
    const admin = await authorizeSiteCmsAdmin(req);
    if (!admin) {
      res.status(403).json({ error: 'Only Studio Admin or CEO can remove portfolio projects.' });
      return;
    }

    const id = cleanStr(req.params.id, 80);
    if (!id) {
      res.status(400).json({ error: 'Project ID is required.' });
      return;
    }

    vaultDb.prepare('DELETE FROM site_projects WHERE id = ?').run(id);
    writeExecutiveAudit(
      { id: admin.actorId, name: admin.actorName, role: admin.actorRole },
      'SITE_PROJECT_DELETED',
      'website',
      `Removed portfolio project ${id}.`,
      getClientIp(req)
    );

    const projects = listSiteProjects();
    broadcastSiteEvent('site:projects_updated', { projects });
    res.json({ ok: true, projects });
  });

  router.patch('/testimonials/:id', async (req: Request, res: Response) => {
    const admin = await authorizeSiteCmsAdmin(req);
    if (!admin) {
      res.status(403).json({ error: 'Only Studio Admin or CEO can moderate client testimonials.' });
      return;
    }

    const id = cleanStr(req.params.id, 80);
    const existing = vaultDb.prepare('SELECT * FROM site_testimonials WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Testimonial not found.' });
      return;
    }

    const verified = typeof req.body?.verified === 'boolean' ? (req.body.verified ? 1 : 0) : Number(existing.verified);
    const now = new Date().toISOString();

    vaultDb
      .prepare('UPDATE site_testimonials SET verified = ?, updated_at = ? WHERE id = ?')
      .run(verified, now, id);

    writeExecutiveAudit(
      { id: admin.actorId, name: admin.actorName, role: admin.actorRole },
      verified ? 'TESTIMONIAL_APPROVED' : 'TESTIMONIAL_UNPUBLISHED',
      'website',
      `${verified ? 'Verified' : 'Unpublished'} review from ${String(existing.client_name || id)}.`,
      getClientIp(req)
    );

    const publicReviews = listSiteTestimonials(true);
    broadcastSiteEvent('site:testimonial_updated', { testimonials: publicReviews });
    res.json({
      ok: true,
      testimonials: publicReviews,
      allTestimonials: listSiteTestimonials(false),
    });
  });

  router.delete('/testimonials/:id', async (req: Request, res: Response) => {
    const admin = await authorizeSiteCmsAdmin(req);
    if (!admin) {
      res.status(403).json({ error: 'Only Studio Admin or CEO can delete client testimonials.' });
      return;
    }

    const id = cleanStr(req.params.id, 80);
    vaultDb.prepare('DELETE FROM site_testimonials WHERE id = ?').run(id);

    const publicReviews = listSiteTestimonials(true);
    broadcastSiteEvent('site:testimonial_updated', { testimonials: publicReviews });
    res.json({
      ok: true,
      testimonials: publicReviews,
      allTestimonials: listSiteTestimonials(false),
    });
  });

  router.patch('/inquiries/:id', async (req: Request, res: Response) => {
    const admin = await authorizeSiteCmsAdmin(req);
    if (!admin) {
      res.status(403).json({ error: 'Only Studio Admin or CEO can update client inquiries here.' });
      return;
    }

    const id = cleanStr(req.params.id, 80);
    const existing = vaultDb.prepare('SELECT * FROM studio_inquiries WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Inquiry not found.' });
      return;
    }

    const nextStatus = mapClientStatusToExecStatus(cleanStr(req.body?.status, 30) || String(existing.status || 'new'));
    const clientNote = cleanStr(req.body?.adminNote, 500);
    const now = new Date().toISOString();

    vaultDb
      .prepare('UPDATE studio_inquiries SET status = ?, client_note = ?, updated_at = ? WHERE id = ?')
      .run(nextStatus, clientNote, now, id);

    const updated = vaultDb.prepare('SELECT * FROM studio_inquiries WHERE id = ?').get(id);
    broadcastAdminEvent('inquiry:updated', updated, (c) => c.perms.has('inquiries.view_all'));
    bumpVaultRevision();

    res.json({ ok: true, inquiry: updated });
  });

  // 8. Reconcile / Hydrate Public Firestore CMS Collections -> Express Server DB on Cold Boot
  router.post('/sync-from-firestore', async (req: Request, res: Response) => {
    const admin = await authorizeSiteCmsAdmin(req);
    if (!admin) {
      res.status(403).json({ error: 'Firestore sync requires Studio Admin or CEO authentication.' });
      return;
    }

    const now = new Date().toISOString();
    let syncedProjects = 0;
    let syncedTestimonials = 0;
    let syncedScores = 0;

    try {
      vaultDb.exec('BEGIN IMMEDIATE');

      // Merge stats if incoming has non-zero counters or note and local is still at defaults
      if (req.body?.stats && typeof req.body.stats === 'object') {
        const incoming = req.body.stats as Record<string, unknown>;
        const current = getSiteStats();
        const localEmpty =
          current.websitesDelivered === 0 &&
          current.gamesDeveloped === 0 &&
          current.iotProjects === 0 &&
          current.appsDeveloped === 0 &&
          !current.note;
        const incomingHasData =
          (Number(incoming.websitesDelivered) || 0) > 0 ||
          (Number(incoming.gamesDeveloped) || 0) > 0 ||
          (Number(incoming.iotProjects) || 0) > 0 ||
          (Number(incoming.appsDeveloped) || 0) > 0 ||
          Boolean(cleanStr(incoming.note, 200));

        if (localEmpty && incomingHasData) {
          vaultDb
            .prepare(
              `INSERT OR REPLACE INTO site_stats (
                id, websites_delivered, games_developed, iot_projects, apps_developed, note, updated_by, updated_at
              ) VALUES ('counters', ?, ?, ?, ?, ?, ?, ?)`
            )
            .run(
              Math.max(0, Math.min(100000, Math.round(Number(incoming.websitesDelivered) || 0))),
              Math.max(0, Math.min(100000, Math.round(Number(incoming.gamesDeveloped) || 0))),
              Math.max(0, Math.min(100000, Math.round(Number(incoming.iotProjects) || 0))),
              Math.max(0, Math.min(100000, Math.round(Number(incoming.appsDeveloped) || 0))),
              cleanStr(incoming.note, 200),
              cleanStr(incoming.updatedBy, 128) || admin.actorId,
              now
            );
        }
      }

      if (Array.isArray(req.body?.projects)) {
        const stmt = vaultDb.prepare(
          `INSERT OR IGNORE INTO site_projects (
            id, title, category, summary, highlights_json, technologies_json,
            live_url, image_url, featured, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        );
        for (const p of req.body.projects as Array<Record<string, unknown>>) {
          const id = cleanStr(p.id, 80);
          const title = cleanStr(p.title, 100);
          const summary = cleanStr(p.summary, 800);
          if (!id || title.length < 2 || summary.length < 10) continue;
          const cat = cleanStr(p.category, 30);
          stmt.run(
            id,
            title,
            VALID_PROJECT_CATEGORIES.has(cat) ? cat : 'Web',
            summary,
            JSON.stringify(cleanStringList(p.highlights, 8, 180)),
            JSON.stringify(cleanStringList(p.technologies, 10, 50)),
            cleanSafeHttpUrl(p.liveUrl),
            cleanSafeImageUrl(p.imageUrl),
            p.featured === false ? 0 : 1,
            now,
            now
          );
          syncedProjects += 1;
        }
      }

      if (Array.isArray(req.body?.testimonials)) {
        const stmt = vaultDb.prepare(
          `INSERT OR IGNORE INTO site_testimonials (
            id, user_id, client_name, client_role, project_category, feedback, rating, verified, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        );
        for (const t of req.body.testimonials as Array<Record<string, unknown>>) {
          const id = cleanStr(t.id, 80);
          const clientName = cleanStr(t.clientName, 80);
          const feedback = cleanStr(t.feedback, 600);
          if (!id || clientName.length < 2 || feedback.length < 10) continue;
          const cat = cleanStr(t.projectCategory, 30);
          stmt.run(
            id,
            cleanStr(t.userId, 128),
            clientName,
            cleanStr(t.clientRole, 100) || 'Client',
            VALID_REVIEW_CATEGORIES.has(cat) ? cat : 'Targeto',
            feedback,
            Math.max(1, Math.min(5, Math.round(Number(t.rating) || 5))),
            t.verified ? 1 : 0,
            now,
            now
          );
          syncedTestimonials += 1;
        }
      }

      if (Array.isArray(req.body?.leaderboard)) {
        const stmt = vaultDb.prepare(
          `INSERT OR IGNORE INTO arcade_leaderboard (
            id, user_id, player_name, game_id, score, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?)`
        );
        for (const row of req.body.leaderboard as Array<Record<string, unknown>>) {
          const id = cleanStr(row.id, 128);
          const userId = cleanStr(row.userId, 128);
          const gameId = cleanStr(row.gameId, 40);
          if (!id || !userId || !VALID_GAME_IDS.has(gameId)) continue;
          stmt.run(
            id,
            userId,
            cleanStr(row.playerName, 60) || 'Player',
            gameId,
            Math.max(0, Math.min(10_000_000, Math.round(Number(row.score) || 0))),
            now,
            now
          );
          syncedScores += 1;
        }
      }

      vaultDb.exec('COMMIT');

      const stats = getSiteStats();
      const projects = listSiteProjects();
      const testimonials = listSiteTestimonials(true);
      const leaderboards = listAllLeaderboards();

      broadcastSiteEvent('site:stats_updated', { stats });
      broadcastSiteEvent('site:projects_updated', { projects });
      broadcastSiteEvent('site:testimonial_updated', { testimonials });

      res.json({
        ok: true,
        syncedProjects,
        syncedTestimonials,
        syncedScores,
        stats,
        projects,
        testimonials,
        leaderboards,
      });
    } catch (err) {
      try {
        vaultDb.exec('ROLLBACK');
      } catch {
        // ignore
      }
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to sync public site data.' });
    }
  });

  return router;
}
