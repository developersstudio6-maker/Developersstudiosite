import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import express, { type Request, type Response } from 'express';
import {
  authenticateExecutiveBearer,
  bumpVaultRevision,
  vaultDb,
  verifyFirebaseStudioAdminToken,
  writeExecutiveAudit,
} from './adminVault.ts';
import { LEADERSHIP_ROLES } from './rbac.ts';
import { broadcastAdminEvent } from './realtimeHub.ts';

// Strictly confined server-only upload directory (never exposed via express.static)
const DATA_DIR = path.resolve(process.cwd(), 'server-data');
const MEDIA_DIR = path.resolve(DATA_DIR, 'media');
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
if (!fs.existsSync(MEDIA_DIR)) fs.mkdirSync(MEDIA_DIR, { recursive: true, mode: 0o700 });

const MAX_FILE_BYTES = 8 * 1024 * 1024; // 8 MB per uploaded photo or file
const VALID_SCOPES = new Set(['personal', 'company', 'website']);
const VALID_FOLDERS = new Set([
  'general',
  'website',
  'projects',
  'team',
  'finance',
  'documents',
  'personal_photos',
  'personal_docs',
  'drafts',
  'client_files',
]);

// Ensure SQLite tables exist inside studio_vault.db (metadata + dual-mirror binary blobs)
vaultDb.exec(`
  CREATE TABLE IF NOT EXISTS media_assets (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    original_name TEXT NOT NULL,
    stored_name TEXT NOT NULL UNIQUE,
    mime_type TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT 'document',
    size_bytes INTEGER NOT NULL DEFAULT 0,
    vault_scope TEXT NOT NULL DEFAULT 'company',
    folder TEXT NOT NULL DEFAULT 'general',
    visibility TEXT NOT NULL DEFAULT 'private',
    sha256 TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    uploaded_by_id TEXT NOT NULL DEFAULT '',
    uploaded_by_name TEXT NOT NULL DEFAULT '',
    uploaded_by_role TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS media_blobs (
    asset_id TEXT PRIMARY KEY,
    data BLOB NOT NULL,
    sha256 TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (asset_id) REFERENCES media_assets(id) ON DELETE CASCADE
  );
`);

// Safe idempotent schema migrations for existing media_assets tables
const mediaColumns = (
  vaultDb.prepare('PRAGMA table_info(media_assets)').all() as Array<{ name: string }>
).map((c) => c.name);

if (!mediaColumns.includes('vault_scope')) {
  vaultDb.exec("ALTER TABLE media_assets ADD COLUMN vault_scope TEXT NOT NULL DEFAULT 'company';");
}
if (!mediaColumns.includes('sha256')) {
  vaultDb.exec("ALTER TABLE media_assets ADD COLUMN sha256 TEXT NOT NULL DEFAULT '';");
}

vaultDb.exec(`
  CREATE INDEX IF NOT EXISTS idx_media_assets_scope ON media_assets(vault_scope, uploaded_by_id);
  CREATE INDEX IF NOT EXISTS idx_media_assets_folder ON media_assets(folder);
  CREATE INDEX IF NOT EXISTS idx_media_assets_created ON media_assets(created_at DESC);
`);

export type VaultScope = 'personal' | 'company' | 'website';

export interface MediaAssetRecord {
  id: string;
  title: string;
  originalName: string;
  mimeType: string;
  kind: 'photo' | 'document';
  sizeBytes: number;
  vaultScope: VaultScope;
  folder: string;
  visibility: 'public' | 'private';
  sha256: string;
  notes: string;
  uploadedById: string;
  uploadedByName: string;
  uploadedByRole: string;
  createdAt: string;
  updatedAt: string;
  url: string;
  downloadUrl: string;
  fileExists: boolean;
  dbBackedUp: boolean;
}

interface MediaCaller {
  id: string;
  name: string;
  role: string;
  isLeadership: boolean;
  isCeoOrAdmin: boolean;
}

function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) return fwd.split(',')[0].trim().slice(0, 64);
  return String(req.socket.remoteAddress || 'unknown').slice(0, 64);
}

function cleanStr(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, maxLen);
}

function sanitizeDownloadFilename(name: string): string {
  const cleaned = name.replace(/[^a-zA-Z0-9._ -]/g, '_').replace(/\s+/g, ' ').trim();
  return (cleaned || 'file').slice(0, 120);
}

async function resolveMediaCaller(req: Request): Promise<MediaCaller | null> {
  const execAuth = authenticateExecutiveBearer(req.headers.authorization);
  if (execAuth) {
    return {
      id: execAuth.user.id,
      name: execAuth.user.full_name,
      role: execAuth.role,
      isLeadership: LEADERSHIP_ROLES.includes(execAuth.role),
      isCeoOrAdmin: execAuth.role === 'CEO' || execAuth.role === 'CTO',
    };
  }

  const fbHeader = req.headers['x-firebase-id-token'];
  const fbToken = typeof fbHeader === 'string' ? fbHeader.trim() : '';
  if (fbToken) {
    const admin = await verifyFirebaseStudioAdminToken(fbToken);
    if (admin) {
      return {
        id: admin.uid,
        name: admin.email,
        role: 'STUDIO_ADMIN',
        isLeadership: true,
        isCeoOrAdmin: true,
      };
    }
  }
  return null;
}

interface VerifiedFileType {
  mimeType: string;
  ext: string;
  kind: 'photo' | 'document';
}

function isSafeUtf8Text(buf: Buffer): boolean {
  const sampleLen = Math.min(buf.length, 8192);
  for (let i = 0; i < sampleLen; i++) {
    if (buf[i] === 0x00) return false;
  }
  return true;
}

/**
 * Verifies uploaded file content via magic bytes (strict allowlist; blocks HTML, SVG, JS, executables).
 */
function detectVerifiedFileType(buf: Buffer, originalName: string): VerifiedFileType | null {
  if (buf.length < 4) return null;
  const lower = originalName.toLowerCase();

  // PNG
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return { mimeType: 'image/png', ext: 'png', kind: 'photo' };
  }

  // JPEG
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { mimeType: 'image/jpeg', ext: 'jpg', kind: 'photo' };
  }

  // WEBP
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { mimeType: 'image/webp', ext: 'webp', kind: 'photo' };
  }

  // GIF
  const gifSig = buf.subarray(0, 6).toString('ascii');
  if (gifSig === 'GIF87a' || gifSig === 'GIF89a') {
    return { mimeType: 'image/gif', ext: 'gif', kind: 'photo' };
  }

  // PDF
  if (buf.length >= 5 && buf.subarray(0, 5).toString('ascii') === '%PDF-') {
    return { mimeType: 'application/pdf', ext: 'pdf', kind: 'document' };
  }

  // ZIP / OOXML (DOCX, XLSX, PPTX)
  if (buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04) {
    if (lower.endsWith('.docx')) {
      return {
        mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        ext: 'docx',
        kind: 'document',
      };
    }
    if (lower.endsWith('.xlsx')) {
      return {
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        ext: 'xlsx',
        kind: 'document',
      };
    }
    if (lower.endsWith('.pptx')) {
      return {
        mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        ext: 'pptx',
        kind: 'document',
      };
    }
    return { mimeType: 'application/zip', ext: 'zip', kind: 'document' };
  }

  // Legacy MS Office (OLE2)
  if (buf[0] === 0xd0 && buf[1] === 0xcf && buf[2] === 0x11 && buf[3] === 0xe0) {
    if (lower.endsWith('.xls')) {
      return { mimeType: 'application/vnd.ms-excel', ext: 'xls', kind: 'document' };
    }
    if (lower.endsWith('.ppt')) {
      return { mimeType: 'application/vnd.ms-powerpoint', ext: 'ppt', kind: 'document' };
    }
    return { mimeType: 'application/msword', ext: 'doc', kind: 'document' };
  }

  // Safe text documents (.txt, .csv, .json, .md)
  if (isSafeUtf8Text(buf)) {
    if (lower.endsWith('.csv')) {
      return { mimeType: 'text/csv', ext: 'csv', kind: 'document' };
    }
    if (lower.endsWith('.json')) {
      try {
        JSON.parse(buf.toString('utf8'));
        return { mimeType: 'application/json', ext: 'json', kind: 'document' };
      } catch {
        return null;
      }
    }
    if (lower.endsWith('.txt') || lower.endsWith('.md')) {
      return { mimeType: 'text/plain', ext: lower.endsWith('.md') ? 'md' : 'txt', kind: 'document' };
    }
  }

  return null;
}

function resolveConfinedMediaPath(storedName: string): string | null {
  if (!/^[a-zA-Z0-9._-]{4,120}$/.test(storedName)) return null;
  const fullPath = path.resolve(MEDIA_DIR, storedName);
  if (!fullPath.startsWith(MEDIA_DIR + path.sep)) return null;
  return fullPath;
}

function readAssetBinaryWithSelfHeal(assetId: string, storedName: string): Buffer | null {
  const fullPath = resolveConfinedMediaPath(storedName);
  if (fullPath && fs.existsSync(fullPath)) {
    try {
      return fs.readFileSync(fullPath);
    } catch {
      // fall through to SQLite blob mirror
    }
  }

  // Self-heal from SQLite media_blobs if disk copy is missing
  const blobRow = vaultDb
    .prepare('SELECT data FROM media_blobs WHERE asset_id = ?')
    .get(assetId) as { data: Uint8Array } | undefined;
  if (!blobRow?.data) return null;

  const buf = Buffer.from(blobRow.data);
  if (fullPath) {
    try {
      fs.writeFileSync(fullPath, buf, { mode: 0o600 });
    } catch {
      // serve from SQLite buffer even if disk write fails
    }
  }
  return buf;
}

function serializeAssetRow(row: Record<string, unknown>, blobIdSet?: Set<string>): MediaAssetRecord {
  const id = String(row.id || '');
  const storedName = String(row.stored_name || '');
  const resolved = resolveConfinedMediaPath(storedName);
  const diskExists = resolved ? fs.existsSync(resolved) : false;
  const dbBackedUp = blobIdSet
    ? blobIdSet.has(id)
    : Boolean(vaultDb.prepare('SELECT 1 FROM media_blobs WHERE asset_id = ?').get(id));

  const scopeRaw = String(row.vault_scope || 'company');
  const vaultScope = (VALID_SCOPES.has(scopeRaw) ? scopeRaw : 'company') as VaultScope;
  const folderRaw = String(row.folder || 'general');
  const folder = VALID_FOLDERS.has(folderRaw) ? folderRaw : 'general';
  // Enforce: Personal & Company Vault files are ALWAYS private (employees-only)
  const visibility: 'public' | 'private' = vaultScope === 'website' ? 'public' : 'private';
  const kind = String(row.kind || 'document') === 'photo' ? 'photo' : 'document';

  return {
    id,
    title: String(row.title || ''),
    originalName: String(row.original_name || ''),
    mimeType: String(row.mime_type || 'application/octet-stream'),
    kind,
    sizeBytes: Number(row.size_bytes) || 0,
    vaultScope,
    folder,
    visibility,
    sha256: String(row.sha256 || ''),
    notes: String(row.notes || ''),
    uploadedById: String(row.uploaded_by_id || ''),
    uploadedByName: String(row.uploaded_by_name || ''),
    uploadedByRole: String(row.uploaded_by_role || ''),
    createdAt: String(row.created_at || ''),
    updatedAt: String(row.updated_at || ''),
    url: `/api/media/${encodeURIComponent(id)}/file`,
    downloadUrl: `/api/media/${encodeURIComponent(id)}/file?download=1`,
    fileExists: diskExists || dbBackedUp,
    dbBackedUp,
  };
}

export function createMediaRouter(): express.Router {
  const router = express.Router();

  // List employees-only vault files strictly scoped to Personal Vault (owner-only) or Company Vault (all employees)
  router.get('/', async (req: Request, res: Response) => {
    const caller = await resolveMediaCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Employee or Executive sign-in required to access Office Vaults.' });
      return;
    }

    const scopeParam = cleanStr(req.query?.scope, 20).toLowerCase();
    const activeScope: 'personal' | 'company' = scopeParam === 'personal' ? 'personal' : 'company';
    const folderFilter = cleanStr(req.query?.folder, 30).toLowerCase();
    const kindFilter = cleanStr(req.query?.kind, 20).toLowerCase();
    const search = cleanStr(req.query?.q, 80).toLowerCase();

    const blobIds = new Set(
      (vaultDb.prepare('SELECT asset_id FROM media_blobs').all() as Array<{ asset_id: string }>).map(
        (b) => String(b.asset_id)
      )
    );

    // Strictly isolate Personal Vault to caller.id; Company Vault shared across all authenticated employees
    const personalRows = vaultDb
      .prepare(
        `SELECT * FROM media_assets
         WHERE vault_scope = 'personal' AND uploaded_by_id = ?
         ORDER BY created_at DESC LIMIT 300`
      )
      .all(caller.id) as Array<Record<string, unknown>>;

    const companyRows = vaultDb
      .prepare(
        `SELECT * FROM media_assets
         WHERE vault_scope = 'company'
         ORDER BY created_at DESC LIMIT 300`
      )
      .all() as Array<Record<string, unknown>>;

    const personalAssets = personalRows.map((r) => serializeAssetRow(r, blobIds));
    const companyAssets = companyRows.map((r) => serializeAssetRow(r, blobIds));
    const scopeAssets = activeScope === 'personal' ? personalAssets : companyAssets;

    const calcStats = (list: MediaAssetRecord[]) => {
      let totalBytes = 0;
      let photoCount = 0;
      let documentCount = 0;
      for (const a of list) {
        totalBytes += a.sizeBytes;
        if (a.kind === 'photo') photoCount += 1;
        else documentCount += 1;
      }
      return {
        totalFiles: list.length,
        totalBytes,
        photoCount,
        documentCount,
      };
    };

    const filtered = scopeAssets.filter((a) => {
      if (folderFilter && folderFilter !== 'all' && a.folder !== folderFilter) return false;
      if (kindFilter && kindFilter !== 'all' && a.kind !== kindFilter) return false;
      if (search) {
        const hay = `${a.title} ${a.originalName} ${a.folder} ${a.notes} ${a.uploadedByName}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    });

    const activeStats = calcStats(scopeAssets);
    const personalStats = calcStats(personalAssets);
    const companyStats = calcStats(companyAssets);

    res.json({
      scope: activeScope,
      assets: filtered,
      summary: {
        ...activeStats,
        personalCount: personalStats.totalFiles,
        personalBytes: personalStats.totalBytes,
        companyCount: companyStats.totalFiles,
        companyBytes: companyStats.totalBytes,
        maxFileSizeBytes: MAX_FILE_BYTES,
      },
    });
  });

  // Upload a photo or file into Personal Vault (private to employee), Company Vault (employees-only), or Website CMS (CEO/Admin only)
  router.post('/upload', async (req: Request, res: Response) => {
    const caller = await resolveMediaCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Employee or Executive sign-in required to upload files.' });
      return;
    }

    const rawOriginalName = cleanStr(req.body?.fileName, 140);
    const rawDataBase64 = typeof req.body?.dataBase64 === 'string' ? req.body.dataBase64.trim() : '';
    const titleInput = cleanStr(req.body?.title, 120);
    const scopeInput = cleanStr(req.body?.vaultScope, 20).toLowerCase();
    const folderInput = cleanStr(req.body?.folder, 30).toLowerCase();
    const notes = cleanStr(req.body?.notes, 500);

    if (!rawOriginalName || !rawDataBase64) {
      res.status(400).json({ error: 'File name and file contents are required.' });
      return;
    }

    let vaultScope: VaultScope = 'personal';
    if (scopeInput === 'company') {
      vaultScope = 'company';
    } else if (scopeInput === 'website') {
      if (!caller.isCeoOrAdmin) {
        res.status(403).json({ error: 'Only the CEO, CTO, or Studio Admin can publish public Website CMS photos.' });
        return;
      }
      vaultScope = 'website';
    }

    const commaIdx = rawDataBase64.indexOf(',');
    const pureBase64 =
      rawDataBase64.startsWith('data:') && commaIdx !== -1
        ? rawDataBase64.slice(commaIdx + 1).trim()
        : rawDataBase64;

    if (!pureBase64 || pureBase64.length > Math.ceil(MAX_FILE_BYTES * 1.4)) {
      res.status(413).json({ error: 'File exceeds the 8 MB server upload limit.' });
      return;
    }

    const buf = Buffer.from(pureBase64, 'base64');
    if (buf.length === 0 || buf.length > MAX_FILE_BYTES) {
      res.status(413).json({ error: 'File is empty or exceeds the 8 MB server upload limit.' });
      return;
    }

    const safeOriginalName = sanitizeDownloadFilename(rawOriginalName);
    const verified = detectVerifiedFileType(buf, safeOriginalName);
    if (!verified) {
      res.status(400).json({
        error:
          'Unsupported or invalid file format. Allowed: PNG, JPG, WEBP, GIF, PDF, DOC/DOCX, XLS/XLSX, PPT/PPTX, ZIP, TXT, CSV, JSON.',
      });
      return;
    }

    if (vaultScope === 'website' && verified.kind !== 'photo') {
      res.status(400).json({ error: 'Website CMS public uploads only allow verified image photos.' });
      return;
    }

    const folder = VALID_FOLDERS.has(folderInput)
      ? folderInput
      : vaultScope === 'personal'
      ? 'personal_docs'
      : vaultScope === 'website'
      ? 'projects'
      : 'general';
    // Employees-only enforcement: Personal & Company vaults are NEVER public
    const visibility: 'public' | 'private' = vaultScope === 'website' ? 'public' : 'private';

    const id = `med_${crypto.randomBytes(8).toString('hex')}`;
    const storedName = `${id}.${verified.ext}`;
    const targetPath = resolveConfinedMediaPath(storedName);
    if (!targetPath) {
      res.status(500).json({ error: 'Unable to resolve secure server storage path.' });
      return;
    }

    const sha256 = crypto.createHash('sha256').update(buf).digest('hex');

    try {
      fs.writeFileSync(targetPath, buf, { mode: 0o600 });
    } catch (err) {
      console.error('Media disk write error:', err instanceof Error ? err.message : err);
      res.status(500).json({ error: 'Could not save file to server disk.' });
      return;
    }

    const now = new Date().toISOString();
    const displayTitle =
      titleInput ||
      safeOriginalName.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim().slice(0, 120) ||
      safeOriginalName;

    try {
      vaultDb.exec('BEGIN IMMEDIATE');
      vaultDb
        .prepare(
          `INSERT INTO media_assets (
            id, title, original_name, stored_name, mime_type, kind, size_bytes,
            vault_scope, folder, visibility, sha256, notes,
            uploaded_by_id, uploaded_by_name, uploaded_by_role, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          id,
          displayTitle,
          safeOriginalName,
          storedName,
          verified.mimeType,
          verified.kind,
          buf.length,
          vaultScope,
          folder,
          visibility,
          sha256,
          notes,
          caller.id,
          caller.name,
          caller.role,
          now,
          now
        );

      // Dual-mirror binary payload in SQLite media_blobs for permanent self-healing persistence
      vaultDb
        .prepare(
          `INSERT OR REPLACE INTO media_blobs (asset_id, data, sha256, updated_at)
           VALUES (?, ?, ?, ?)`
        )
        .run(id, buf, sha256, now);

      vaultDb.exec('COMMIT');
    } catch (err) {
      try {
        vaultDb.exec('ROLLBACK');
      } catch {
        // ignore
      }
      try {
        if (fs.existsSync(targetPath)) fs.unlinkSync(targetPath);
      } catch {
        // ignore
      }
      console.error('Media SQLite write error:', err instanceof Error ? err.message : err);
      res.status(500).json({ error: 'Could not persist file in server database.' });
      return;
    }

    const savedRow = vaultDb.prepare('SELECT * FROM media_assets WHERE id = ?').get(id) as Record<string, unknown>;
    const asset = serializeAssetRow(savedRow);

    bumpVaultRevision();
    writeExecutiveAudit(
      { id: caller.id, name: caller.name, role: caller.role },
      'media.upload',
      'media_asset',
      `[${vaultScope.toUpperCase()} VAULT] ${asset.title} (${asset.kind}, ${(asset.sizeBytes / 1024).toFixed(1)} KB)`,
      getClientIp(req)
    );

    if (vaultScope === 'company') {
      broadcastAdminEvent('media:created', asset);
    }

    res.status(201).json({ asset });
  });

  // Export permanent portable vault archive (Personal Vault for caller, or Company Vault for leadership)
  router.get('/backup/export', async (req: Request, res: Response) => {
    const caller = await resolveMediaCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Employee or Executive sign-in required.' });
      return;
    }

    const scopeParam = cleanStr(req.query?.scope, 20).toLowerCase();
    const targetScope: 'personal' | 'company' = scopeParam === 'company' ? 'company' : 'personal';

    if (targetScope === 'company' && !caller.isLeadership) {
      res.status(403).json({ error: 'Only leadership can export the full Company Vault archive.' });
      return;
    }

    const rows = (
      targetScope === 'personal'
        ? vaultDb
            .prepare(
              `SELECT * FROM media_assets
               WHERE vault_scope = 'personal' AND uploaded_by_id = ?
               ORDER BY created_at DESC LIMIT 100`
            )
            .all(caller.id)
        : vaultDb
            .prepare(
              `SELECT * FROM media_assets
               WHERE vault_scope = 'company'
               ORDER BY created_at DESC LIMIT 100`
            )
            .all()
    ) as Array<Record<string, unknown>>;

    const items: Array<Record<string, unknown>> = [];
    for (const r of rows) {
      const id = String(r.id || '');
      const storedName = String(r.stored_name || '');
      const bin = readAssetBinaryWithSelfHeal(id, storedName);
      if (!bin) continue;
      items.push({
        id,
        title: String(r.title || ''),
        originalName: String(r.original_name || ''),
        folder: String(r.folder || 'general'),
        vaultScope: targetScope,
        notes: String(r.notes || ''),
        createdAt: String(r.created_at || ''),
        dataBase64: bin.toString('base64'),
      });
    }

    const stamp = new Date().toISOString().slice(0, 10);
    const filename = `developers-studio-${targetScope}-vault-${stamp}.json`;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.json({
      format: 'developers-studio-vault-archive-v1',
      scope: targetScope,
      exportedBy: caller.name,
      exportedAt: new Date().toISOString(),
      fileCount: items.length,
      files: items,
    });
  });

  // Restore files from a previously exported Vault Archive (strictly re-validates magic bytes & scope ownership)
  router.post('/backup/restore', async (req: Request, res: Response) => {
    const caller = await resolveMediaCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Employee or Executive sign-in required.' });
      return;
    }

    const rawScope = cleanStr(req.body?.scope, 20).toLowerCase();
    const targetScope: 'personal' | 'company' = rawScope === 'company' ? 'company' : 'personal';
    if (targetScope === 'company' && !caller.isLeadership) {
      res.status(403).json({ error: 'Only leadership can restore archives into the Company Vault.' });
      return;
    }

    const incomingFiles = Array.isArray(req.body?.files) ? (req.body.files as Array<Record<string, unknown>>) : [];
    if (incomingFiles.length === 0 || incomingFiles.length > 50) {
      res.status(400).json({ error: 'Archive must contain between 1 and 50 files.' });
      return;
    }

    let restoredCount = 0;
    let skippedCount = 0;
    const now = new Date().toISOString();

    for (const item of incomingFiles) {
      const rawName = cleanStr(item?.originalName, 140);
      const rawB64 = typeof item?.dataBase64 === 'string' ? item.dataBase64.trim() : '';
      if (!rawName || !rawB64) {
        skippedCount += 1;
        continue;
      }

      const buf = Buffer.from(rawB64, 'base64');
      if (buf.length === 0 || buf.length > MAX_FILE_BYTES) {
        skippedCount += 1;
        continue;
      }

      const safeName = sanitizeDownloadFilename(rawName);
      const verified = detectVerifiedFileType(buf, safeName);
      if (!verified) {
        skippedCount += 1;
        continue;
      }

      const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
      // Avoid duplicates by SHA-256 within same scope + owner (for personal)
      const duplicate =
        targetScope === 'personal'
          ? vaultDb
              .prepare(
                "SELECT id FROM media_assets WHERE vault_scope = 'personal' AND uploaded_by_id = ? AND sha256 = ?"
              )
              .get(caller.id, sha256)
          : vaultDb
              .prepare("SELECT id FROM media_assets WHERE vault_scope = 'company' AND sha256 = ?")
              .get(sha256);

      if (duplicate) {
        skippedCount += 1;
        continue;
      }

      const id = `med_${crypto.randomBytes(8).toString('hex')}`;
      const storedName = `${id}.${verified.ext}`;
      const targetPath = resolveConfinedMediaPath(storedName);
      if (!targetPath) {
        skippedCount += 1;
        continue;
      }

      const folderRaw = cleanStr(item?.folder, 30).toLowerCase();
      const folder = VALID_FOLDERS.has(folderRaw) ? folderRaw : targetScope === 'personal' ? 'personal_docs' : 'general';
      const title = cleanStr(item?.title, 120) || safeName;
      const notes = cleanStr(item?.notes, 500);

      try {
        fs.writeFileSync(targetPath, buf, { mode: 0o600 });
        vaultDb
          .prepare(
            `INSERT INTO media_assets (
              id, title, original_name, stored_name, mime_type, kind, size_bytes,
              vault_scope, folder, visibility, sha256, notes,
              uploaded_by_id, uploaded_by_name, uploaded_by_role, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'private', ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            id,
            title,
            safeName,
            storedName,
            verified.mimeType,
            verified.kind,
            buf.length,
            targetScope,
            folder,
            sha256,
            notes,
            caller.id,
            caller.name,
            caller.role,
            now,
            now
          );
        vaultDb
          .prepare('INSERT OR REPLACE INTO media_blobs (asset_id, data, sha256, updated_at) VALUES (?, ?, ?, ?)')
          .run(id, buf, sha256, now);
        restoredCount += 1;
      } catch {
        skippedCount += 1;
      }
    }

    if (restoredCount > 0) {
      bumpVaultRevision();
      writeExecutiveAudit(
        { id: caller.id, name: caller.name, role: caller.role },
        'media.restore_archive',
        'media_asset',
        `Restored ${restoredCount} file(s) to ${targetScope.toUpperCase()} Vault (${skippedCount} skipped).`,
        getClientIp(req)
      );
    }

    res.json({ ok: true, restoredCount, skippedCount });
  });

  // Update file metadata or move Personal Vault file -> Company Vault
  router.patch('/:id', async (req: Request, res: Response) => {
    const caller = await resolveMediaCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Employee or Executive sign-in required.' });
      return;
    }

    const id = cleanStr(req.params.id, 64);
    if (!/^[a-zA-Z0-9_-]{4,64}$/.test(id)) {
      res.status(400).json({ error: 'Invalid media ID.' });
      return;
    }

    const existing = vaultDb.prepare('SELECT * FROM media_assets WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'File not found.' });
      return;
    }

    const existingScope = String(existing.vault_scope || 'company');
    const ownerId = String(existing.uploaded_by_id || '');
    const ownerRole = String(existing.uploaded_by_role || '').toUpperCase();

    // Strict owner isolation for Personal Vault
    if (existingScope === 'personal' && ownerId !== caller.id) {
      res.status(403).json({ error: 'Personal Vault files are strictly private to their owner.' });
      return;
    }

    // Strict CEO Protection Shield: no non-CEO can modify files uploaded by the CEO
    if (ownerRole === 'CEO' && caller.role !== 'CEO') {
      res.status(403).json({ error: 'Protected CEO file: Only the CEO can edit files uploaded by the CEO.' });
      return;
    }

    if (existingScope === 'company' && !caller.isLeadership && ownerId !== caller.id) {
      res.status(403).json({ error: 'Only leadership or the original uploader can modify this Company Vault file.' });
      return;
    }

    const nextTitle = cleanStr(req.body?.title, 120) || String(existing.title || '');
    const folderRaw = cleanStr(req.body?.folder, 30).toLowerCase();
    const nextFolder = VALID_FOLDERS.has(folderRaw) ? folderRaw : String(existing.folder || 'general');
    const nextNotes =
      typeof req.body?.notes === 'string' ? cleanStr(req.body.notes, 500) : String(existing.notes || '');

    // Allow owner to move Personal -> Company (sharing to office), or move own Company file back to Personal
    let nextScope = existingScope;
    const requestedScope = cleanStr(req.body?.vaultScope, 20).toLowerCase();
    if (requestedScope === 'company' && existingScope === 'personal' && ownerId === caller.id) {
      nextScope = 'company';
    } else if (requestedScope === 'personal' && existingScope === 'company' && ownerId === caller.id) {
      nextScope = 'personal';
    }

    const nextVisibility = nextScope === 'website' ? 'public' : 'private';
    const now = new Date().toISOString();

    vaultDb
      .prepare(
        `UPDATE media_assets
         SET title = ?, folder = ?, vault_scope = ?, visibility = ?, notes = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(nextTitle, nextFolder, nextScope, nextVisibility, nextNotes, now, id);

    const updatedRow = vaultDb.prepare('SELECT * FROM media_assets WHERE id = ?').get(id) as Record<string, unknown>;
    const asset = serializeAssetRow(updatedRow);

    bumpVaultRevision();
    writeExecutiveAudit(
      { id: caller.id, name: caller.name, role: caller.role },
      'media.update',
      'media_asset',
      `[${nextScope.toUpperCase()} VAULT] ${asset.title} (${asset.folder})`,
      getClientIp(req)
    );
    if (nextScope === 'company') {
      broadcastAdminEvent('media:updated', asset);
    }

    res.json({ asset });
  });

  // Delete file from server disk + SQLite blob mirror + metadata
  router.delete('/:id', async (req: Request, res: Response) => {
    const caller = await resolveMediaCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Employee or Executive sign-in required.' });
      return;
    }

    const id = cleanStr(req.params.id, 64);
    if (!/^[a-zA-Z0-9_-]{4,64}$/.test(id)) {
      res.status(400).json({ error: 'Invalid media ID.' });
      return;
    }

    const existing = vaultDb.prepare('SELECT * FROM media_assets WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'File not found.' });
      return;
    }

    const existingScope = String(existing.vault_scope || 'company');
    const ownerId = String(existing.uploaded_by_id || '');
    const ownerRole = String(existing.uploaded_by_role || '').toUpperCase();

    // Strict owner isolation for Personal Vault
    if (existingScope === 'personal' && ownerId !== caller.id) {
      res.status(403).json({ error: 'Personal Vault files can only be deleted by their owner.' });
      return;
    }

    // Strict CEO Protection Shield: no non-CEO can delete files uploaded by the CEO
    if (ownerRole === 'CEO' && caller.role !== 'CEO') {
      res.status(403).json({ error: 'Protected CEO file: Only the CEO can delete files uploaded by the CEO.' });
      return;
    }

    if (existingScope === 'company' && !caller.isLeadership && ownerId !== caller.id) {
      res.status(403).json({ error: 'Only leadership or the original uploader can delete this Company Vault file.' });
      return;
    }

    const storedName = String(existing.stored_name || '');
    const filePath = resolveConfinedMediaPath(storedName);
    if (filePath && fs.existsSync(filePath)) {
      try {
        fs.unlinkSync(filePath);
      } catch {
        // Proceed with SQLite cleanup
      }
    }

    vaultDb.prepare('DELETE FROM media_blobs WHERE asset_id = ?').run(id);
    vaultDb.prepare('DELETE FROM media_assets WHERE id = ?').run(id);

    bumpVaultRevision();
    writeExecutiveAudit(
      { id: caller.id, name: caller.name, role: caller.role },
      'media.delete',
      'media_asset',
      `[${existingScope.toUpperCase()} VAULT] ${String(existing.title || storedName)}`,
      getClientIp(req)
    );
    if (existingScope === 'company') {
      broadcastAdminEvent('media:deleted', { id });
    }

    res.json({ ok: true, id });
  });

  // Serve raw photo or download file safely (Personal = owner-only, Company = employees-only, Website = public photo)
  router.get('/:id/file', async (req: Request, res: Response) => {
    const id = cleanStr(req.params.id, 64);
    if (!/^[a-zA-Z0-9_-]{4,64}$/.test(id)) {
      res.status(400).json({ error: 'Invalid file ID.' });
      return;
    }

    const row = vaultDb.prepare('SELECT * FROM media_assets WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    if (!row) {
      res.status(404).json({ error: 'File not found.' });
      return;
    }

    const vaultScope = String(row.vault_scope || 'company');
    const ownerId = String(row.uploaded_by_id || '');

    // Strict employees-only enforcement for Personal Vault & Company Vault
    if (vaultScope !== 'website') {
      const caller = await resolveMediaCaller(req);
      if (!caller) {
        res.status(401).json({ error: 'Office Vault files are strictly for signed-in employees.' });
        return;
      }
      if (vaultScope === 'personal' && ownerId !== caller.id) {
        res.status(403).json({ error: 'Access denied. This file belongs to another employee\'s Personal Vault.' });
        return;
      }
    }

    const storedName = String(row.stored_name || '');
    const binary = readAssetBinaryWithSelfHeal(id, storedName);
    if (!binary) {
      res.status(404).json({ error: 'Stored file not found on server.' });
      return;
    }

    const mimeType = String(row.mime_type || 'application/octet-stream');
    const kind = String(row.kind || 'document');
    const originalName = sanitizeDownloadFilename(String(row.original_name || storedName));
    const forceDownload = req.query?.download === '1' || kind !== 'photo';

    res.setHeader('Content-Type', mimeType);
    res.setHeader('Content-Length', String(binary.length));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.setHeader(
      'Content-Disposition',
      `${forceDownload ? 'attachment' : 'inline'}; filename="${originalName}"`
    );
    res.setHeader(
      'Cache-Control',
      vaultScope === 'website' ? 'public, max-age=3600' : 'private, no-store'
    );

    res.send(binary);
  });

  return router;
}
