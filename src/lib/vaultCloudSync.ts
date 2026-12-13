import type { User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import { db, isStudioAdmin } from './firebase';

export interface CloudVaultExportPayload {
  meta: {
    claimed: boolean;
    vaultRevision: number;
    staffCount: number;
    financeCount: number;
  };
  staff: Array<Record<string, unknown> & { id: string }>;
  finance: Array<Record<string, unknown> & { id: string }>;
  financeNotes: Array<Record<string, unknown> & { id: string }>;
  records: Array<{ id: string; table: string; record: Record<string, unknown> }>;
}

export interface CloudSyncResult {
  action: 'backed_up' | 'restored' | 'up_to_date' | 'skipped';
  staffCount?: number;
  financeCount?: number;
  vaultRevision?: number;
  syncedAt?: string;
}

const VAULT_COLLECTIONS = {
  meta: 'vaultMeta',
  staff: 'vaultStaff',
  finance: 'vaultFinance',
  financeNotes: 'vaultFinanceNotes',
  records: 'vaultRecords',
} as const;

async function commitBatchedOps(
  ops: Array<(batch: ReturnType<typeof writeBatch>) => void>
): Promise<void> {
  const CHUNK_SIZE = 380;
  for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
    const chunk = ops.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);
    for (const apply of chunk) {
      apply(batch);
    }
    await batch.commit();
  }
}

export async function fetchCloudVaultMeta(user: User | null): Promise<{
  exists: boolean;
  claimed: boolean;
  vaultRevision: number;
  staffCount: number;
  financeCount: number;
} | null> {
  if (!user || !isStudioAdmin(user)) return null;
  try {
    const snap = await getDoc(doc(db, VAULT_COLLECTIONS.meta, 'state'));
    if (!snap.exists()) {
      return { exists: false, claimed: false, vaultRevision: 0, staffCount: 0, financeCount: 0 };
    }
    const d = snap.data() as Record<string, unknown>;
    return {
      exists: true,
      claimed: Boolean(d.claimed),
      vaultRevision: Number(d.vaultRevision) || 0,
      staffCount: Number(d.staffCount) || 0,
      financeCount: Number(d.financeCount) || 0,
    };
  } catch {
    return null;
  }
}

export async function backupVaultToFirestore(params: {
  user: User;
  execToken?: string;
}): Promise<CloudSyncResult> {
  const { user, execToken } = params;
  if (!isStudioAdmin(user)) {
    throw new Error('Cloud Vault sync requires Google Sign-in with developersstudios6@gmail.com.');
  }

  const fbIdToken = await user.getIdToken();
  const headers: Record<string, string> = {
    'X-Firebase-Id-Token': fbIdToken,
  };
  if (execToken) {
    headers.Authorization = `Bearer ${execToken}`;
  }

  const res = await fetch('/api/admin/vault/export', {
    method: 'GET',
    headers,
    cache: 'no-store',
  });
  const payload = (await res.json().catch(() => ({}))) as CloudVaultExportPayload & { error?: string };
  if (!res.ok) {
    throw new Error(payload.error || 'Could not export Executive Vault for cloud backup.');
  }

  if (!payload.meta?.claimed || !Array.isArray(payload.staff) || payload.staff.length === 0) {
    return { action: 'skipped' };
  }

  // Gather existing Firestore doc IDs so deleted items are pruned cleanly
  const [existingStaff, existingFinance, existingNotes, existingRecords] = await Promise.all([
    getDocs(collection(db, VAULT_COLLECTIONS.staff)),
    getDocs(collection(db, VAULT_COLLECTIONS.finance)),
    getDocs(collection(db, VAULT_COLLECTIONS.financeNotes)),
    getDocs(collection(db, VAULT_COLLECTIONS.records)),
  ]);

  const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];

  const nextStaffIds = new Set(payload.staff.map((s) => s.id));
  for (const s of payload.staff) {
    const ref = doc(db, VAULT_COLLECTIONS.staff, s.id);
    ops.push((b) =>
      b.set(ref, {
        ...s,
        syncedAt: serverTimestamp(),
      })
    );
  }
  existingStaff.forEach((d) => {
    if (!nextStaffIds.has(d.id)) {
      ops.push((b) => b.delete(d.ref));
    }
  });

  const nextFinanceIds = new Set(payload.finance.map((f) => f.id));
  for (const f of payload.finance) {
    const ref = doc(db, VAULT_COLLECTIONS.finance, f.id);
    ops.push((b) =>
      b.set(ref, {
        ...f,
        syncedAt: serverTimestamp(),
      })
    );
  }
  existingFinance.forEach((d) => {
    if (!nextFinanceIds.has(d.id)) {
      ops.push((b) => b.delete(d.ref));
    }
  });

  const nextNoteIds = new Set(payload.financeNotes.map((n) => n.id));
  for (const n of payload.financeNotes) {
    const ref = doc(db, VAULT_COLLECTIONS.financeNotes, n.id);
    ops.push((b) =>
      b.set(ref, {
        ...n,
        syncedAt: serverTimestamp(),
      })
    );
  }
  existingNotes.forEach((d) => {
    if (!nextNoteIds.has(d.id)) {
      ops.push((b) => b.delete(d.ref));
    }
  });

  const nextRecordIds = new Set(payload.records.map((r) => r.id));
  for (const r of payload.records) {
    const ref = doc(db, VAULT_COLLECTIONS.records, r.id);
    ops.push((b) =>
      b.set(ref, {
        id: r.id,
        table: r.table,
        record: r.record,
        syncedAt: serverTimestamp(),
      })
    );
  }
  existingRecords.forEach((d) => {
    if (!nextRecordIds.has(d.id)) {
      ops.push((b) => b.delete(d.ref));
    }
  });

  const metaRef = doc(db, VAULT_COLLECTIONS.meta, 'state');
  ops.push((b) =>
    b.set(metaRef, {
      claimed: Boolean(payload.meta.claimed),
      vaultRevision: Math.max(1, Number(payload.meta.vaultRevision) || 1),
      syncedBy: user.uid,
      staffCount: payload.staff.length,
      financeCount: payload.finance.length,
      updatedAt: serverTimestamp(),
    })
  );

  await commitBatchedOps(ops);

  return {
    action: 'backed_up',
    staffCount: payload.staff.length,
    financeCount: payload.finance.length,
    vaultRevision: payload.meta.vaultRevision,
    syncedAt: new Date().toISOString(),
  };
}

export async function restoreVaultFromFirestore(params: {
  user: User;
  force?: boolean;
  execToken?: string;
}): Promise<CloudSyncResult> {
  const { user, force = false, execToken } = params;
  if (!isStudioAdmin(user)) {
    throw new Error('Cloud Vault restore requires Google Sign-in with developersstudios6@gmail.com.');
  }

  const metaSnap = await getDoc(doc(db, VAULT_COLLECTIONS.meta, 'state'));
  if (!metaSnap.exists()) {
    return { action: 'skipped' };
  }
  const metaData = metaSnap.data() as Record<string, unknown>;
  if (!metaData.claimed) {
    return { action: 'skipped' };
  }

  const [staffSnap, financeSnap, notesSnap, recordsSnap] = await Promise.all([
    getDocs(collection(db, VAULT_COLLECTIONS.staff)),
    getDocs(collection(db, VAULT_COLLECTIONS.finance)),
    getDocs(collection(db, VAULT_COLLECTIONS.financeNotes)),
    getDocs(collection(db, VAULT_COLLECTIONS.records)),
  ]);

  const stripSyncedAt = (raw: Record<string, unknown>) => {
    const copy = { ...raw };
    delete copy.syncedAt;
    return copy;
  };

  const staff = staffSnap.docs.map((d) => stripSyncedAt(d.data() as Record<string, unknown>));
  if (staff.length === 0) {
    return { action: 'skipped' };
  }

  const finance = financeSnap.docs.map((d) => stripSyncedAt(d.data() as Record<string, unknown>));
  const financeNotes = notesSnap.docs.map((d) => stripSyncedAt(d.data() as Record<string, unknown>));
  const records = recordsSnap.docs.map((d) => {
    const data = d.data() as Record<string, unknown>;
    return {
      id: String(data.id || d.id),
      table: String(data.table || ''),
      record: (data.record && typeof data.record === 'object' ? data.record : {}) as Record<string, unknown>,
    };
  });

  const fbIdToken = await user.getIdToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Firebase-Id-Token': fbIdToken,
  };
  if (execToken) {
    headers.Authorization = `Bearer ${execToken}`;
  }

  const res = await fetch('/api/admin/vault/hydrate', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      force,
      meta: {
        claimed: true,
        vaultRevision: Number(metaData.vaultRevision) || 1,
      },
      staff,
      finance,
      financeNotes,
      records,
    }),
  });

  const result = (await res.json().catch(() => ({}))) as {
    restored?: boolean;
    staffCount?: number;
    financeCount?: number;
    vaultRevision?: number;
    error?: string;
  };

  if (!res.ok) {
    throw new Error(result.error || 'Could not restore Executive Vault from Firestore.');
  }

  if (!result.restored) {
    return { action: 'up_to_date', vaultRevision: result.vaultRevision };
  }

  return {
    action: 'restored',
    staffCount: result.staffCount,
    financeCount: result.financeCount,
    vaultRevision: result.vaultRevision,
    syncedAt: new Date().toISOString(),
  };
}

export async function autoReconcileVaultWithCloud(user: User): Promise<CloudSyncResult> {
  if (!isStudioAdmin(user)) return { action: 'skipped' };

  const statusRes = await fetch('/api/admin/status', { cache: 'no-store' });
  const status = (await statusRes.json().catch(() => ({}))) as {
    initialized?: boolean;
    vaultRevision?: number;
  };

  const cloudMeta = await fetchCloudVaultMeta(user);
  if (!status.initialized && cloudMeta?.exists && cloudMeta.claimed && cloudMeta.staffCount > 0) {
    return restoreVaultFromFirestore({ user, force: false });
  }

  if (
    status.initialized &&
    (!cloudMeta?.exists ||
      !cloudMeta.claimed ||
      (Number(status.vaultRevision) || 0) > (Number(cloudMeta.vaultRevision) || 0))
  ) {
    return backupVaultToFirestore({ user });
  }

  return { action: 'up_to_date', vaultRevision: status.vaultRevision || cloudMeta?.vaultRevision || 0 };
}
