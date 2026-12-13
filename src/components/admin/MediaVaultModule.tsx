import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ArchiveRestore,
  ArrowRightLeft,
  Building2,
  Check,
  Database,
  Download,
  Eye,
  FileArchive,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  HardDrive,
  Image as ImageIcon,
  Loader2,
  Lock,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  UserLock,
  X,
} from 'lucide-react';
import type { ExecutiveSession } from '../../lib/adminApi';
import {
  formatFileSize,
  mediaApi,
  type MediaAsset,
  type MediaFolder,
  type MediaStorageSummary,
} from '../../lib/mediaApi';

interface MediaVaultModuleProps {
  session: ExecutiveSession;
  firebaseUser: User | null;
  onToast: (msg: string, tone?: 'success' | 'error') => void;
}

const PERSONAL_FOLDERS: Array<{ value: MediaFolder; label: string }> = [
  { value: 'personal_docs', label: 'Personal Documents & IDs' },
  { value: 'personal_photos', label: 'Personal Photos' },
  { value: 'drafts', label: 'Private Work Drafts' },
  { value: 'general', label: 'General Private Files' },
];

const COMPANY_FOLDERS: Array<{ value: MediaFolder; label: string }> = [
  { value: 'projects', label: 'Company Projects' },
  { value: 'finance', label: 'Finance & Receipts' },
  { value: 'team', label: 'Team & HR Files' },
  { value: 'client_files', label: 'Client Deliverables' },
  { value: 'documents', label: 'Company Documents' },
  { value: 'general', label: 'General Office' },
];

const ACCEPTED_FILE_EXTENSIONS =
  '.png,.jpg,.jpeg,.webp,.gif,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.zip,.txt,.csv,.json,.md';

const ProtectedPhotoThumb: React.FC<{
  asset: MediaAsset;
  execToken: string;
  firebaseUser: User | null;
  className?: string;
}> = ({ asset, execToken, firebaseUser, className }) => {
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let createdUrl: string | null = null;
    setFailed(false);

    mediaApi
      .fetchProtectedBlobUrl(asset.url, { execToken, firebaseUser })
      .then((blobUrl) => {
        if (cancelled) {
          URL.revokeObjectURL(blobUrl);
          return;
        }
        createdUrl = blobUrl;
        setSrc(blobUrl);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });

    return () => {
      cancelled = true;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [asset.id, asset.url, execToken, firebaseUser]);

  if (failed) {
    return (
      <div className="w-full h-full flex items-center justify-center bg-neutral-100 text-neutral-400">
        <ImageIcon className="w-7 h-7" />
      </div>
    );
  }

  if (!src) {
    return (
      <div className="w-full h-full flex items-center justify-center bg-neutral-100 text-neutral-400">
        <Loader2 className="w-5 h-5 animate-spin" />
      </div>
    );
  }

  return <img src={src} alt={asset.title} className={className || 'w-full h-full object-cover'} />;
};

function renderDocIcon(mimeType: string) {
  if (mimeType.includes('zip')) return <FileArchive className="w-8 h-8 text-amber-600" />;
  if (mimeType.includes('sheet') || mimeType.includes('excel') || mimeType.includes('csv')) {
    return <FileSpreadsheet className="w-8 h-8 text-emerald-600" />;
  }
  return <FileText className="w-8 h-8 text-[#D65F24]" />;
}

function formatFolderLabel(folder: string): string {
  const all = [...PERSONAL_FOLDERS, ...COMPANY_FOLDERS];
  return all.find((f) => f.value === folder)?.label || folder.replace(/_/g, ' ');
}

export const MediaVaultModule: React.FC<MediaVaultModuleProps> = ({
  session,
  firebaseUser,
  onToast,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const restoreInputRef = useRef<HTMLInputElement | null>(null);

  const [activeVault, setActiveVault] = useState<'personal' | 'company'>('personal');
  const [assets, setAssets] = useState<MediaAsset[]>([]);
  const [summary, setSummary] = useState<MediaStorageSummary>({
    totalFiles: 0,
    totalBytes: 0,
    photoCount: 0,
    documentCount: 0,
    personalCount: 0,
    personalBytes: 0,
    companyCount: 0,
    companyBytes: 0,
    maxFileSizeBytes: 8 * 1024 * 1024,
  });
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [dragActive, setDragActive] = useState(false);

  // Upload form state
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadTitle, setUploadTitle] = useState('');
  const [uploadFolder, setUploadFolder] = useState<MediaFolder>('personal_docs');
  const [uploadNotes, setUploadNotes] = useState('');

  // Filters
  const [kindFilter, setKindFilter] = useState<'all' | 'photo' | 'document'>('all');
  const [folderFilter, setFolderFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Preview / action busy state
  const [previewAsset, setPreviewAsset] = useState<MediaAsset | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const authCtx = useMemo(
    () => ({ execToken: session.token, firebaseUser }),
    [session.token, firebaseUser]
  );

  const folderOptions = activeVault === 'personal' ? PERSONAL_FOLDERS : COMPANY_FOLDERS;

  // Reset folder selection when switching vaults
  useEffect(() => {
    setUploadFolder(activeVault === 'personal' ? 'personal_docs' : 'projects');
    setFolderFilter('all');
    setSearchQuery('');
  }, [activeVault]);

  const loadAssets = useCallback(async () => {
    setLoading(true);
    try {
      const res = await mediaApi.list(authCtx, { scope: activeVault });
      setAssets(res.assets);
      setSummary(res.summary);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to load vault files.', 'error');
    } finally {
      setLoading(false);
    }
  }, [authCtx, activeVault, onToast]);

  useEffect(() => {
    void loadAssets();
  }, [loadAssets]);

  const handleFileChosen = (file: File | null) => {
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) {
      onToast('File is larger than the 8 MB upload limit.', 'error');
      return;
    }
    setSelectedFile(file);
    if (!uploadTitle.trim()) {
      setUploadTitle(file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim());
    }
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) {
      onToast('Choose a photo or file to save into this vault.', 'error');
      return;
    }
    setUploading(true);
    try {
      const created = await mediaApi.uploadFile(
        selectedFile,
        {
          title: uploadTitle.trim() || undefined,
          vaultScope: activeVault,
          folder: uploadFolder,
          notes: uploadNotes.trim(),
        },
        authCtx
      );
      setSelectedFile(null);
      setUploadTitle('');
      setUploadNotes('');
      if (fileInputRef.current) fileInputRef.current.value = '';
      onToast(
        `Saved "${created.title}" permanently in ${
          activeVault === 'personal' ? 'My Personal Vault' : 'Company Vault'
        } (${formatFileSize(created.sizeBytes)}).`
      );
      await loadAssets();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Upload failed.', 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleMoveVault = async (asset: MediaAsset) => {
    const targetScope: 'personal' | 'company' = asset.vaultScope === 'personal' ? 'company' : 'personal';
    const targetFolder: MediaFolder = targetScope === 'company' ? 'general' : 'personal_docs';
    setBusyId(asset.id);
    try {
      await mediaApi.updateMeta(asset.id, { vaultScope: targetScope, folder: targetFolder }, authCtx);
      onToast(
        targetScope === 'company'
          ? `Moved "${asset.title}" to the shared Company Vault.`
          : `Moved "${asset.title}" back to your Personal Vault.`
      );
      await loadAssets();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not move file.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (asset: MediaAsset) => {
    setBusyId(asset.id);
    try {
      await mediaApi.remove(asset.id, authCtx);
      if (previewAsset?.id === asset.id) setPreviewAsset(null);
      onToast(`Deleted "${asset.title}" from server vault.`);
      await loadAssets();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not delete file.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleDownload = async (asset: MediaAsset) => {
    setBusyId(asset.id);
    try {
      await mediaApi.downloadFile(asset, authCtx);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Download failed.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleExportArchive = async () => {
    setExporting(true);
    try {
      await mediaApi.exportArchive(activeVault, authCtx);
      onToast(
        `Downloaded permanent ${activeVault === 'personal' ? 'Personal' : 'Company'} Vault backup archive.`
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not export vault archive.', 'error');
    } finally {
      setExporting(false);
    }
  };

  const handleRestoreArchive = async (file: File | null) => {
    if (!file) return;
    setRestoring(true);
    try {
      const res = await mediaApi.restoreArchive(file, activeVault, authCtx);
      onToast(
        `Restored ${res.restoredCount} file(s) into ${
          activeVault === 'personal' ? 'Personal Vault' : 'Company Vault'
        }${res.skippedCount > 0 ? ` (${res.skippedCount} already present or skipped)` : ''}.`
      );
      await loadAssets();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Restore failed.', 'error');
    } finally {
      setRestoring(false);
      if (restoreInputRef.current) restoreInputRef.current.value = '';
    }
  };

  const filteredAssets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return assets.filter((a) => {
      if (kindFilter !== 'all' && a.kind !== kindFilter) return false;
      if (folderFilter !== 'all' && a.folder !== folderFilter) return false;
      if (q) {
        const hay = `${a.title} ${a.originalName} ${a.folder} ${a.notes} ${a.uploadedByName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [assets, kindFilter, folderFilter, searchQuery]);

  const canExportOrRestoreActive = activeVault === 'personal' || session.user.isLeadership;

  return (
    <div className="space-y-6">
      {/* Header + Employees-Only Security Status + Backup Actions */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#D65F24] mb-1">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Strictly Employees-Only · Dual Server Disk + SQLite Persistence</span>
          </div>
          <h2 className="font-serif text-2xl font-bold text-[#111111]">
            Office File Vaults
          </h2>
          <p className="text-sm text-neutral-600 mt-0.5">
            Save personal photos &amp; documents privately in your own locker, or store shared files inside the Company Vault for the office team.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canExportOrRestoreActive && (
            <>
              <button
                type="button"
                disabled={exporting}
                onClick={() => void handleExportArchive()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-neutral-200 hover:bg-neutral-100 text-xs font-semibold text-[#111111] cursor-pointer disabled:opacity-50"
              >
                {exporting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5 text-[#D65F24]" />}
                <span>Export {activeVault === 'personal' ? 'Personal' : 'Company'} Backup</span>
              </button>

              <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-neutral-200 hover:bg-neutral-100 text-xs font-semibold text-[#111111] cursor-pointer">
                {restoring ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ArchiveRestore className="w-3.5 h-3.5 text-[#D65F24]" />}
                <span>{restoring ? 'Restoring...' : 'Restore Backup'}</span>
                <input
                  ref={restoreInputRef}
                  type="file"
                  accept=".json,application/json"
                  className="hidden"
                  disabled={restoring}
                  onChange={(e) => void handleRestoreArchive(e.target.files?.[0] || null)}
                />
              </label>
            </>
          )}

          <button
            type="button"
            onClick={() => void loadAssets()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-neutral-200 hover:bg-neutral-100 text-xs font-semibold text-[#111111] cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-[#D65F24]' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Primary Two-Vault Switcher: Personal Vault vs Company Vault */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <button
          type="button"
          onClick={() => setActiveVault('personal')}
          className={`text-left p-5 rounded-2xl border-2 transition-all cursor-pointer ${
            activeVault === 'personal'
              ? 'bg-[#111111] text-white border-[#D65F24] shadow-lg'
              : 'bg-white text-[#111111] border-neutral-200 hover:border-neutral-400'
          }`}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div
                className={`w-11 h-11 rounded-xl flex items-center justify-center ${
                  activeVault === 'personal'
                    ? 'bg-[#D65F24] text-white'
                    : 'bg-orange-50 text-[#D65F24]'
                }`}
              >
                <UserLock className="w-5 h-5" />
              </div>
              <div>
                <div className="text-base font-bold">My Personal Vault</div>
                <div
                  className={`text-xs mt-0.5 ${
                    activeVault === 'personal' ? 'text-neutral-300' : 'text-neutral-500'
                  }`}
                >
                  Private to {session.user.fullName} ({session.user.roleCode}) only
                </div>
              </div>
            </div>
            <div className="text-right shrink-0">
              <div className="font-mono text-lg font-bold tabular-nums">{summary.personalCount}</div>
              <div
                className={`font-mono text-[11px] ${
                  activeVault === 'personal' ? 'text-neutral-400' : 'text-neutral-500'
                }`}
              >
                {formatFileSize(summary.personalBytes)}
              </div>
            </div>
          </div>
          <p
            className={`text-xs mt-3 leading-relaxed ${
              activeVault === 'personal' ? 'text-neutral-300' : 'text-neutral-600'
            }`}
          >
            Zero other employees or public visitors can see or open files saved here. Ideal for your personal documents, IDs, photos, and private drafts.
          </p>
        </button>

        <button
          type="button"
          onClick={() => setActiveVault('company')}
          className={`text-left p-5 rounded-2xl border-2 transition-all cursor-pointer ${
            activeVault === 'company'
              ? 'bg-[#111111] text-white border-[#D65F24] shadow-lg'
              : 'bg-white text-[#111111] border-neutral-200 hover:border-neutral-400'
          }`}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div
                className={`w-11 h-11 rounded-xl flex items-center justify-center ${
                  activeVault === 'company'
                    ? 'bg-[#D65F24] text-white'
                    : 'bg-orange-50 text-[#D65F24]'
                }`}
              >
                <Building2 className="w-5 h-5" />
              </div>
              <div>
                <div className="text-base font-bold">Company Vault</div>
                <div
                  className={`text-xs mt-0.5 ${
                    activeVault === 'company' ? 'text-neutral-300' : 'text-neutral-500'
                  }`}
                >
                  Shared securely across all office employees
                </div>
              </div>
            </div>
            <div className="text-right shrink-0">
              <div className="font-mono text-lg font-bold tabular-nums">{summary.companyCount}</div>
              <div
                className={`font-mono text-[11px] ${
                  activeVault === 'company' ? 'text-neutral-400' : 'text-neutral-500'
                }`}
              >
                {formatFileSize(summary.companyBytes)}
              </div>
            </div>
          </div>
          <p
            className={`text-xs mt-3 leading-relaxed ${
              activeVault === 'company' ? 'text-neutral-300' : 'text-neutral-600'
            }`}
          >
            Shared company drive for project assets, invoices, team files, and client deliverables. Strictly locked to authenticated employees—never public.
          </p>
        </button>
      </div>

      {/* Active Vault Stats Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white border border-neutral-200 rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs font-medium text-neutral-500">
            <span>{activeVault === 'personal' ? 'My Personal Files' : 'Company Vault Files'}</span>
            <HardDrive className="w-4 h-4 text-[#D65F24]" />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold text-[#111111] tabular-nums">
            {summary.totalFiles}
          </div>
          <div className="text-[11px] text-neutral-500 mt-0.5">
            {formatFileSize(summary.totalBytes)} stored permanently
          </div>
        </div>

        <div className="bg-white border border-neutral-200 rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs font-medium text-neutral-500">
            <span>Photos &amp; Images</span>
            <ImageIcon className="w-4 h-4 text-[#D65F24]" />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold text-[#111111] tabular-nums">
            {summary.photoCount}
          </div>
          <div className="text-[11px] text-neutral-500 mt-0.5">PNG, JPG, WEBP, GIF</div>
        </div>

        <div className="bg-white border border-neutral-200 rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs font-medium text-neutral-500">
            <span>Documents &amp; Files</span>
            <FileText className="w-4 h-4 text-[#D65F24]" />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold text-[#111111] tabular-nums">
            {summary.documentCount}
          </div>
          <div className="text-[11px] text-neutral-500 mt-0.5">PDF, Office, ZIP, CSV, JSON</div>
        </div>

        <div className="bg-white border border-neutral-200 rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs font-medium text-neutral-500">
            <span>Persistence Mode</span>
            <Database className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="mt-2 text-sm font-bold text-[#111111]">
            Disk + SQLite Mirror
          </div>
          <div className="text-[11px] text-emerald-700 mt-0.5">
            Self-healing · SHA-256 verified
          </div>
        </div>
      </div>

      {/* Upload Form Card (bound directly to activeVault) */}
      <form
        onSubmit={handleUploadSubmit}
        className="bg-white border border-neutral-200 rounded-2xl p-5 sm:p-6 space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <h3 className="text-base font-bold text-[#111111] flex items-center gap-2">
            <Upload className="w-4 h-4 text-[#D65F24]" />
            <span>
              Upload to {activeVault === 'personal' ? 'My Personal Vault (Private)' : 'Company Vault (Office Shared)'}
            </span>
          </h3>
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-neutral-600">
            <Lock className="w-3.5 h-3.5 text-[#D65F24]" />
            {activeVault === 'personal'
              ? `Locked exclusively to ${session.user.fullName}`
              : 'Accessible to logged-in employees only'}
          </span>
        </div>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragActive(false);
            const dropped = e.dataTransfer.files?.[0];
            if (dropped) handleFileChosen(dropped);
          }}
          onClick={() => fileInputRef.current?.click()}
          className={`border-2 border-dashed rounded-2xl p-5 text-center transition-colors cursor-pointer ${
            dragActive
              ? 'border-[#D65F24] bg-orange-50/70'
              : selectedFile
              ? 'border-emerald-400 bg-emerald-50/40'
              : 'border-neutral-300 bg-[#F6F6F4] hover:border-[#D65F24]'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept={ACCEPTED_FILE_EXTENSIONS}
            onChange={(e) => handleFileChosen(e.target.files?.[0] || null)}
            className="hidden"
          />
          {selectedFile ? (
            <div className="flex flex-col sm:flex-row items-center justify-center gap-2 text-sm">
              <Check className="w-5 h-5 text-emerald-600 shrink-0" />
              <span className="font-semibold text-[#111111] truncate max-w-md">{selectedFile.name}</span>
              <span className="font-mono text-xs text-neutral-500">({formatFileSize(selectedFile.size)})</span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedFile(null);
                  if (fileInputRef.current) fileInputRef.current.value = '';
                }}
                className="text-xs font-semibold text-red-600 hover:underline ml-1 cursor-pointer"
              >
                Remove
              </button>
            </div>
          ) : (
            <div>
              <p className="text-sm font-semibold text-[#111111]">
                Drop a photo or file here, or click to select from device
              </p>
              <p className="text-xs text-neutral-500 mt-1">
                PNG, JPG, WEBP, GIF, PDF, DOC/DOCX, XLS/XLSX, PPT/PPTX, ZIP, TXT, CSV, JSON (up to 8 MB)
              </p>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-semibold text-neutral-700 mb-1">Title / Label</label>
            <input
              type="text"
              value={uploadTitle}
              onChange={(e) => setUploadTitle(e.target.value)}
              placeholder={
                activeVault === 'personal'
                  ? 'e.g. My ID Card, Personal Notes'
                  : 'e.g. Client Proposal, Targeto Receipt'
              }
              maxLength={120}
              className="w-full px-3 py-2 rounded-xl border border-neutral-200 bg-[#F6F6F4] text-sm text-[#111111] focus:outline-none focus:border-[#D65F24]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-neutral-700 mb-1">Folder</label>
            <select
              value={uploadFolder}
              onChange={(e) => setUploadFolder(e.target.value as MediaFolder)}
              className="w-full px-3 py-2 rounded-xl border border-neutral-200 bg-[#F6F6F4] text-sm text-[#111111] focus:outline-none focus:border-[#D65F24]"
            >
              {folderOptions.map((f) => (
                <option key={f.value} value={f.value}>
                  {f.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-neutral-700 mb-1">Notes (optional)</label>
            <input
              type="text"
              value={uploadNotes}
              onChange={(e) => setUploadNotes(e.target.value)}
              placeholder="Reference or details"
              maxLength={300}
              className="w-full px-3 py-2 rounded-xl border border-neutral-200 bg-[#F6F6F4] text-sm text-[#111111] focus:outline-none focus:border-[#D65F24]"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={!selectedFile || uploading}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#D65F24] hover:bg-[#B94E1A] text-white text-sm font-semibold transition-colors disabled:opacity-50 cursor-pointer"
          >
            {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
            <span>
              {uploading
                ? 'Saving Permanently...'
                : activeVault === 'personal'
                ? 'Save to My Personal Vault'
                : 'Save to Company Vault'}
            </span>
          </button>
        </div>
      </form>

      {/* Filter & Search Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5 bg-white border border-neutral-200 p-1 rounded-xl">
          {(['all', 'photo', 'document'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setKindFilter(tab)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                kindFilter === tab ? 'bg-[#111111] text-white' : 'text-neutral-600 hover:bg-neutral-100'
              }`}
            >
              {tab === 'all' ? 'All Files' : tab === 'photo' ? 'Photos' : 'Documents'}
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <select
            value={folderFilter}
            onChange={(e) => setFolderFilter(e.target.value)}
            className="px-3 py-2 rounded-xl border border-neutral-200 bg-white text-xs font-semibold text-[#111111]"
          >
            <option value="all">All Folders</option>
            {folderOptions.map((f) => (
              <option key={f.value} value={f.value}>
                {f.label}
              </option>
            ))}
          </select>

          <div className="relative">
            <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={`Search ${activeVault === 'personal' ? 'Personal' : 'Company'} Vault...`}
              className="w-full sm:w-60 pl-9 pr-3 py-2 rounded-xl border border-neutral-200 bg-white text-xs text-[#111111] focus:outline-none focus:border-[#D65F24]"
            />
          </div>
        </div>
      </div>

      {/* Stored Files Grid */}
      {loading ? (
        <div className="bg-white border border-neutral-200 rounded-2xl p-10 text-center text-sm text-neutral-500">
          Loading {activeVault === 'personal' ? 'My Personal Vault' : 'Company Vault'}...
        </div>
      ) : filteredAssets.length === 0 ? (
        <div className="bg-white border border-neutral-200 rounded-2xl p-10 text-center">
          <FolderOpen className="w-8 h-8 text-neutral-400 mx-auto mb-2" />
          <p className="text-sm font-semibold text-[#111111]">
            {activeVault === 'personal'
              ? 'Your Personal Vault is empty'
              : 'No files in the Company Vault yet'}
          </p>
          <p className="text-xs text-neutral-500 mt-1">
            {activeVault === 'personal'
              ? 'Upload private photos, IDs, or drafts above—only you can view or access them.'
              : 'Upload shared company documents, receipts, or project assets for the office team.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {filteredAssets.map((asset) => {
            const isBusy = busyId === asset.id;
            const isOwner = asset.uploadedById === session.user.id;
            const canDelete =
              asset.vaultScope === 'personal'
                ? isOwner
                : session.user.isLeadership || isOwner;

            return (
              <div
                key={asset.id}
                className="bg-white border border-neutral-200 rounded-2xl overflow-hidden flex flex-col justify-between"
              >
                {/* Visual Preview Area (authenticated blob fetch only) */}
                <div className="relative h-40 bg-[#F6F6F4] border-b border-neutral-200 overflow-hidden">
                  {asset.kind === 'photo' ? (
                    <ProtectedPhotoThumb
                      asset={asset}
                      execToken={session.token}
                      firebaseUser={firebaseUser}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center gap-2 p-4 text-center">
                      {renderDocIcon(asset.mimeType)}
                      <span className="font-mono text-[11px] font-semibold text-neutral-600 truncate max-w-full">
                        {asset.originalName}
                      </span>
                    </div>
                  )}

                  <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5">
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                        asset.vaultScope === 'personal'
                          ? 'bg-[#111111] text-white'
                          : 'bg-[#D65F24] text-white'
                      }`}
                    >
                      {asset.vaultScope === 'personal' ? (
                        <UserLock className="w-3 h-3" />
                      ) : (
                        <Building2 className="w-3 h-3" />
                      )}
                      {asset.vaultScope === 'personal' ? 'Personal Only' : 'Company Vault'}
                    </span>
                  </div>

                  {asset.kind === 'photo' && (
                    <button
                      type="button"
                      onClick={() => setPreviewAsset(asset)}
                      title="Preview full photo"
                      className="absolute top-2.5 right-2.5 w-8 h-8 rounded-lg bg-[rgba(17,17,17,0.84)] hover:bg-[#D65F24] text-white flex items-center justify-center cursor-pointer"
                    >
                      <Eye className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {/* Details */}
                <div className="p-3.5 flex-1 flex flex-col justify-between gap-3">
                  <div className="min-w-0">
                    <h4 className="text-sm font-bold text-[#111111] truncate" title={asset.title}>
                      {asset.title}
                    </h4>
                    <p className="text-[11px] text-neutral-500 truncate mt-0.5">
                      {formatFolderLabel(asset.folder)} · {formatFileSize(asset.sizeBytes)}
                    </p>
                    <p className="text-[11px] text-neutral-500 truncate mt-0.5">
                      Saved by {asset.uploadedByName} ({asset.uploadedByRole})
                    </p>
                    {asset.notes && (
                      <p className="text-xs text-neutral-600 mt-1.5 line-clamp-2">{asset.notes}</p>
                    )}
                  </div>

                  {/* Action Controls */}
                  <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-neutral-100">
                    {isOwner && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleMoveVault(asset)}
                        title={
                          asset.vaultScope === 'personal'
                            ? 'Share this file into the Company Vault'
                            : 'Move your file back to your Personal Vault'
                        }
                        className="flex-1 min-w-[100px] inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#F6F6F4] hover:bg-neutral-200 text-[11px] font-semibold text-[#111111] cursor-pointer disabled:opacity-50"
                      >
                        <ArrowRightLeft className="w-3.5 h-3.5 text-[#D65F24]" />
                        <span>{asset.vaultScope === 'personal' ? 'To Company' : 'To Personal'}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleDownload(asset)}
                      title="Download file"
                      className="h-8 px-2.5 rounded-lg bg-[#F6F6F4] hover:bg-neutral-200 text-[#111111] inline-flex items-center justify-center gap-1 text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                    >
                      <Download className="w-3.5 h-3.5" />
                      {!isOwner && <span>Download</span>}
                    </button>

                    {canDelete && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleDelete(asset)}
                        title="Delete file permanently"
                        className="w-8 h-8 rounded-lg bg-red-50 hover:bg-red-100 text-red-600 flex items-center justify-center cursor-pointer disabled:opacity-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Full-Resolution Authenticated Photo Preview Modal */}
      {previewAsset && (
        <div
          onClick={() => setPreviewAsset(null)}
          className="fixed inset-0 z-[70] bg-black/80 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-3xl w-full overflow-hidden border border-neutral-200 shadow-2xl"
          >
            <div className="px-5 py-3.5 border-b border-neutral-200 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h4 className="text-sm font-bold text-[#111111] truncate">{previewAsset.title}</h4>
                <p className="text-xs text-neutral-500 truncate">
                  {previewAsset.vaultScope === 'personal' ? 'My Personal Vault' : 'Company Vault'} ·{' '}
                  {previewAsset.originalName} · {formatFileSize(previewAsset.sizeBytes)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewAsset(null)}
                className="w-8 h-8 rounded-lg bg-neutral-100 hover:bg-neutral-200 flex items-center justify-center text-[#111111] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="bg-[#111111] max-h-[70vh] flex items-center justify-center overflow-auto p-4">
              <ProtectedPhotoThumb
                asset={previewAsset}
                execToken={session.token}
                firebaseUser={firebaseUser}
                className="max-h-[64vh] w-auto object-contain rounded-lg"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
