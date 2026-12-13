import type { User } from 'firebase/auth';

export type VaultScope = 'personal' | 'company' | 'website';

export type MediaFolder =
  | 'general'
  | 'website'
  | 'projects'
  | 'team'
  | 'finance'
  | 'documents'
  | 'personal_photos'
  | 'personal_docs'
  | 'drafts'
  | 'client_files';

export interface MediaAsset {
  id: string;
  title: string;
  originalName: string;
  mimeType: string;
  kind: 'photo' | 'document';
  sizeBytes: number;
  vaultScope: VaultScope;
  folder: MediaFolder;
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

export interface MediaStorageSummary {
  totalFiles: number;
  totalBytes: number;
  photoCount: number;
  documentCount: number;
  personalCount: number;
  personalBytes: number;
  companyCount: number;
  companyBytes: number;
  maxFileSizeBytes: number;
}

export interface MediaAuthCtx {
  execToken?: string;
  firebaseUser?: User | null;
}

async function buildHeaders(auth?: MediaAuthCtx, includeJson = false): Promise<Record<string, string>> {
  const headers: Record<string, string> = {};
  if (includeJson) headers['Content-Type'] = 'application/json';
  if (auth?.execToken) {
    headers.Authorization = `Bearer ${auth.execToken}`;
  }
  if (auth?.firebaseUser) {
    try {
      const idToken = await auth.firebaseUser.getIdToken();
      if (idToken) headers['X-Firebase-Id-Token'] = idToken;
    } catch {
      // ignore if token unavailable
    }
  }
  return headers;
}

export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error('Could not read file from your device.'));
    reader.readAsDataURL(file);
  });
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const mediaApi = {
  async list(
    auth: MediaAuthCtx,
    filters?: { scope?: 'personal' | 'company'; folder?: string; kind?: string; q?: string }
  ): Promise<{ scope: 'personal' | 'company'; assets: MediaAsset[]; summary: MediaStorageSummary }> {
    const params = new URLSearchParams();
    params.set('scope', filters?.scope === 'personal' ? 'personal' : 'company');
    if (filters?.folder && filters.folder !== 'all') params.set('folder', filters.folder);
    if (filters?.kind && filters?.kind !== 'all') params.set('kind', filters.kind);
    if (filters?.q?.trim()) params.set('q', filters.q.trim());

    const headers = await buildHeaders(auth);
    const res = await fetch(`/api/media?${params.toString()}`, {
      method: 'GET',
      headers,
      cache: 'no-store',
    });
    const data = (await res.json().catch(() => ({}))) as {
      scope?: 'personal' | 'company';
      assets?: MediaAsset[];
      summary?: MediaStorageSummary;
      error?: string;
    };
    if (!res.ok) throw new Error(data.error || 'Could not load Office Vault files.');
    return {
      scope: data.scope === 'personal' ? 'personal' : 'company',
      assets: data.assets || [],
      summary: data.summary || {
        totalFiles: 0,
        totalBytes: 0,
        photoCount: 0,
        documentCount: 0,
        personalCount: 0,
        personalBytes: 0,
        companyCount: 0,
        companyBytes: 0,
        maxFileSizeBytes: 8 * 1024 * 1024,
      },
    };
  },

  async uploadFile(
    file: File,
    options: {
      title?: string;
      vaultScope: VaultScope;
      folder?: MediaFolder;
      notes?: string;
    },
    auth: MediaAuthCtx
  ): Promise<MediaAsset> {
    if (file.size > 8 * 1024 * 1024) {
      throw new Error('File exceeds the 8 MB server upload limit.');
    }
    const dataBase64 = await readFileAsDataUrl(file);
    const headers = await buildHeaders(auth, true);
    const res = await fetch('/api/media/upload', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        fileName: file.name,
        dataBase64,
        title: options.title?.trim() || undefined,
        vaultScope: options.vaultScope,
        folder: options.folder || (options.vaultScope === 'personal' ? 'personal_docs' : 'general'),
        notes: options.notes?.trim() || '',
      }),
    });
    const data = (await res.json().catch(() => ({}))) as { asset?: MediaAsset; error?: string };
    if (!res.ok || !data.asset) {
      throw new Error(data.error || 'Failed to save file on server.');
    }
    return data.asset;
  },

  async updateMeta(
    id: string,
    patch: { title?: string; folder?: MediaFolder; vaultScope?: 'personal' | 'company'; notes?: string },
    auth: MediaAuthCtx
  ): Promise<MediaAsset> {
    const headers = await buildHeaders(auth, true);
    const res = await fetch(`/api/media/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify(patch),
    });
    const data = (await res.json().catch(() => ({}))) as { asset?: MediaAsset; error?: string };
    if (!res.ok || !data.asset) {
      throw new Error(data.error || 'Could not update file details.');
    }
    return data.asset;
  },

  async remove(id: string, auth: MediaAuthCtx): Promise<void> {
    const headers = await buildHeaders(auth);
    const res = await fetch(`/api/media/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers,
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) {
      throw new Error(data.error || 'Could not delete file from server.');
    }
  },

  async fetchProtectedBlobUrl(url: string, auth: MediaAuthCtx): Promise<string> {
    const headers = await buildHeaders(auth);
    const res = await fetch(url, { method: 'GET', headers });
    if (!res.ok) {
      throw new Error('Unable to load protected file.');
    }
    const blob = await res.blob();
    return URL.createObjectURL(blob);
  },

  async downloadFile(asset: MediaAsset, auth: MediaAuthCtx): Promise<void> {
    const headers = await buildHeaders(auth);
    const res = await fetch(asset.downloadUrl, { method: 'GET', headers });
    if (!res.ok) {
      throw new Error('Could not download file from server.');
    }
    const blob = await res.blob();
    const objUrl = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = objUrl;
    anchor.download = asset.originalName || asset.title || 'download';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(objUrl), 2500);
  },

  async exportArchive(scope: 'personal' | 'company', auth: MediaAuthCtx): Promise<void> {
    const headers = await buildHeaders(auth);
    const res = await fetch(`/api/media/backup/export?scope=${scope}`, {
      method: 'GET',
      headers,
    });
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(data.error || 'Could not export vault archive.');
    }
    const blob = await res.blob();
    const objUrl = URL.createObjectURL(blob);
    const stamp = new Date().toISOString().slice(0, 10);
    const anchor = document.createElement('a');
    anchor.href = objUrl;
    anchor.download = `developers-studio-${scope}-vault-${stamp}.json`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(objUrl), 2500);
  },

  async restoreArchive(
    archiveFile: File,
    scope: 'personal' | 'company',
    auth: MediaAuthCtx
  ): Promise<{ restoredCount: number; skippedCount: number }> {
    const text = await archiveFile.text();
    let parsed: { files?: unknown[] };
    try {
      parsed = JSON.parse(text) as { files?: unknown[] };
    } catch {
      throw new Error('Invalid vault backup file. Please select a valid .json archive.');
    }
    if (!Array.isArray(parsed.files) || parsed.files.length === 0) {
      throw new Error('Backup archive contains no files to restore.');
    }
    const headers = await buildHeaders(auth, true);
    const res = await fetch('/api/media/backup/restore', {
      method: 'POST',
      headers,
      body: JSON.stringify({ scope, files: parsed.files }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      restoredCount?: number;
      skippedCount?: number;
      error?: string;
    };
    if (!res.ok) {
      throw new Error(data.error || 'Could not restore vault backup.');
    }
    return {
      restoredCount: Number(data.restoredCount) || 0,
      skippedCount: Number(data.skippedCount) || 0,
    };
  },
};
