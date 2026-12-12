import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Timestamp,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const ADMIN_EMAIL = 'developersstudios6@gmail.com';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
testConnection();

export function isStudioAdmin(user: User | null): boolean {
  return Boolean(
    user &&
      user.emailVerified &&
      user.email &&
      user.email.toLowerCase() === ADMIN_EMAIL.toLowerCase()
  );
}

export async function signInWithGoogle(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  await syncUserProfile(result.user);
  return result.user;
}

export async function logOut(): Promise<void> {
  await signOut(auth);
}

export async function syncUserProfile(user: User): Promise<void> {
  const userRef = doc(db, 'users', user.uid);
  const path = `users/${user.uid}`;
  try {
    const snap = await getDoc(userRef);
    const displayName = (user.displayName || user.email?.split('@')[0] || 'Studio Guest').slice(0, 100);
    const photoURL = (user.photoURL || '').slice(0, 500);
    const email = (user.email || '').slice(0, 160);

    if (!snap.exists()) {
      await setDoc(userRef, {
        uid: user.uid,
        displayName,
        email,
        photoURL,
        role: isStudioAdmin(user) ? 'admin' : 'client',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(userRef, {
        displayName,
        photoURL,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    // Non-fatal if profile sync hits transient issue, still log structured context
    console.warn('User profile sync notice:', error instanceof Error ? error.message : String(error), path);
  }
}

export type ServiceType =
  | 'Website Development'
  | 'Game Development'
  | 'App Development'
  | 'IoT Systems'
  | 'AI & Voice Solutions'
  | 'Full Digital Product';

export type BudgetRange =
  | 'Under ₹25,000'
  | '₹25,000 – ₹75,000'
  | '₹75,000 – ₹2,00,000'
  | '₹2,00,000+'
  | 'Flexible / Discuss';

export type InquiryStatus = 'new' | 'reviewing' | 'proposal_sent' | 'in_progress' | 'completed';

export interface InquiryRecord {
  id: string;
  userId: string;
  fullName: string;
  email: string;
  phone: string;
  serviceType: ServiceType;
  budget: BudgetRange;
  description: string;
  status: InquiryStatus;
  adminNote?: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export type GameId = 'velocity-drift' | 'starforge-interceptor' | 'cyber-runner';

export interface LeaderboardRecord {
  id: string;
  userId: string;
  playerName: string;
  gameId: GameId;
  score: number;
  updatedAt?: Timestamp | null;
}

export interface SiteStatsRecord {
  websitesDelivered: number;
  gamesDeveloped: number;
  iotProjects: number;
  appsDeveloped: number;
  note?: string;
  updatedBy?: string;
  updatedAt?: Timestamp | null;
}

export interface CustomProjectRecord {
  id: string;
  title: string;
  category: 'Web' | 'Games' | 'IoT' | 'Mobile' | 'AI';
  summary: string;
  highlights: string[];
  technologies: string[];
  liveUrl?: string;
  imageUrl?: string;
  featured: boolean;
  createdAt?: Timestamp | null;
}

export interface TestimonialRecord {
  id: string;
  userId: string;
  clientName: string;
  clientRole: string;
  projectCategory: 'Web' | 'Games' | 'IoT' | 'Mobile' | 'AI' | 'Targeto';
  feedback: string;
  rating: number;
  verified: boolean;
  createdAt?: Timestamp | null;
}

function generateSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now()}_${rand}`;
}

export async function createInquiry(input: {
  userId: string;
  fullName: string;
  email: string;
  phone: string;
  serviceType: ServiceType;
  budget: BudgetRange;
  description: string;
}): Promise<string> {
  const currentUser = auth.currentUser;
  if (!currentUser || !currentUser.emailVerified || currentUser.uid !== input.userId) {
    throw new Error('Please sign in with a verified Google account to track inquiries in Firestore.');
  }
  const id = generateSafeId('inq');
  const path = `inquiries/${id}`;
  try {
    await setDoc(doc(db, 'inquiries', id), {
      userId: currentUser.uid,
      fullName: input.fullName.trim().slice(0, 100),
      email: input.email.trim().slice(0, 160),
      phone: input.phone.trim().slice(0, 25),
      serviceType: input.serviceType,
      budget: input.budget,
      description: input.description.trim().slice(0, 2000),
      status: 'new',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchUserInquiries(userId: string): Promise<InquiryRecord[]> {
  const currentUser = auth.currentUser;
  if (!currentUser || !currentUser.emailVerified || currentUser.uid !== userId) {
    return [];
  }
  const path = 'inquiries';
  try {
    const q = query(
      collection(db, path),
      where('userId', '==', currentUser.uid),
      limit(25)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<InquiryRecord, 'id'>) }))
      .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
  } catch (error) {
    if (!auth.currentUser) return [];
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchAllInquiries(): Promise<InquiryRecord[]> {
  const currentUser = auth.currentUser;
  if (!currentUser || !isStudioAdmin(currentUser)) {
    return [];
  }
  const path = 'inquiries';
  try {
    const q = query(collection(db, path), limit(50));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<InquiryRecord, 'id'>) }))
      .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
  } catch (error) {
    if (!auth.currentUser) return [];
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function updateInquiryByAdmin(
  inquiryId: string,
  status: InquiryStatus,
  adminNote: string
): Promise<void> {
  if (!isStudioAdmin(auth.currentUser)) {
    throw new Error('Studio admin Google session is required to update client leads.');
  }
  const path = `inquiries/${inquiryId}`;
  try {
    await updateDoc(doc(db, 'inquiries', inquiryId), {
      status,
      adminNote: adminNote.trim().slice(0, 500),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchLeaderboard(gameId: GameId): Promise<LeaderboardRecord[]> {
  const path = 'leaderboard';
  try {
    const q = query(
      collection(db, path),
      where('gameId', '==', gameId),
      orderBy('score', 'desc'),
      limit(10)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<LeaderboardRecord, 'id'>) }));
  } catch (error) {
    // Fallback without composite index if needed (filter client-side from bounded list)
    try {
      const qFallback = query(collection(db, path), limit(50));
      const snap = await getDocs(qFallback);
      return snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<LeaderboardRecord, 'id'>) }))
        .filter((item) => item.gameId === gameId)
        .sort((a, b) => b.score - a.score)
        .slice(0, 10);
    } catch (fallbackErr) {
      handleFirestoreError(fallbackErr, OperationType.LIST, path);
    }
  }
}

export async function submitLeaderboardScore(input: {
  userId: string;
  playerName: string;
  gameId: GameId;
  score: number;
}): Promise<{ saved: boolean; bestScore: number }> {
  const currentUser = auth.currentUser;
  if (!currentUser || !currentUser.emailVerified || currentUser.uid !== input.userId) {
    throw new Error('Sign in with a verified Google account to submit leaderboard scores.');
  }
  const docId = `${currentUser.uid}_${input.gameId}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  const path = `leaderboard/${docId}`;
  const clampedScore = Math.max(0, Math.min(10000000, Math.round(input.score)));
  const cleanName = (input.playerName || 'Player').trim().slice(0, 60) || 'Player';

  try {
    const ref = doc(db, 'leaderboard', docId);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        userId: currentUser.uid,
        playerName: cleanName,
        gameId: input.gameId,
        score: clampedScore,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return { saved: true, bestScore: clampedScore };
    }

    const prevScore = Number(snap.data().score ?? 0);
    if (clampedScore <= prevScore) {
      return { saved: false, bestScore: prevScore };
    }

    await updateDoc(ref, {
      playerName: cleanName,
      score: clampedScore,
      updatedAt: serverTimestamp(),
    });
    return { saved: true, bestScore: clampedScore };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchSiteStats(): Promise<SiteStatsRecord | null> {
  const path = 'siteStats/counters';
  try {
    const snap = await getDoc(doc(db, 'siteStats', 'counters'));
    if (!snap.exists()) return null;
    return snap.data() as SiteStatsRecord;
  } catch (error) {
    console.warn('Site stats read fallback:', error instanceof Error ? error.message : String(error), path);
    return null;
  }
}

export async function saveSiteStats(
  adminUid: string,
  stats: {
    websitesDelivered: number;
    gamesDeveloped: number;
    iotProjects: number;
    appsDeveloped: number;
    note?: string;
  }
): Promise<void> {
  const currentUser = auth.currentUser;
  if (!currentUser || !isStudioAdmin(currentUser) || currentUser.uid !== adminUid) {
    throw new Error('Studio admin Google session is required to update verified counters.');
  }
  const path = 'siteStats/counters';
  try {
    await setDoc(doc(db, 'siteStats', 'counters'), {
      websitesDelivered: Math.max(0, Math.min(100000, Math.round(stats.websitesDelivered))),
      gamesDeveloped: Math.max(0, Math.min(100000, Math.round(stats.gamesDeveloped))),
      iotProjects: Math.max(0, Math.min(100000, Math.round(stats.iotProjects))),
      appsDeveloped: Math.max(0, Math.min(100000, Math.round(stats.appsDeveloped))),
      note: (stats.note || '').trim().slice(0, 200),
      updatedBy: currentUser.uid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchCustomProjects(): Promise<CustomProjectRecord[]> {
  const path = 'projects';
  try {
    const q = query(collection(db, path), limit(25));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<CustomProjectRecord, 'id'>),
    }));
  } catch (error) {
    console.warn('Custom projects read fallback:', error instanceof Error ? error.message : String(error));
    return [];
  }
}

export async function addCustomProject(input: {
  title: string;
  category: 'Web' | 'Games' | 'IoT' | 'Mobile' | 'AI';
  summary: string;
  highlights: string[];
  technologies: string[];
  liveUrl?: string;
  imageUrl?: string;
  featured: boolean;
}): Promise<string> {
  if (!isStudioAdmin(auth.currentUser)) {
    throw new Error('Studio admin Google session is required to publish portfolio projects.');
  }
  const id = generateSafeId('proj');
  const path = `projects/${id}`;
  const cleanHighlights = input.highlights
    .map((h) => h.trim())
    .filter(Boolean)
    .slice(0, 8);
  const cleanTech = input.technologies
    .map((t) => t.trim())
    .filter(Boolean)
    .slice(0, 10);

  try {
    await setDoc(doc(db, 'projects', id), {
      title: input.title.trim().slice(0, 100),
      category: input.category,
      summary: input.summary.trim().slice(0, 800),
      highlights: cleanHighlights.length > 0 ? cleanHighlights : ['Custom engineered by DEVELOPERS STUDIO'],
      technologies: cleanTech.length > 0 ? cleanTech : ['React', 'TypeScript'],
      liveUrl: (input.liveUrl || '').trim().slice(0, 300),
      imageUrl: (input.imageUrl || '').trim().slice(0, 300),
      featured: Boolean(input.featured),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function removeCustomProject(projectId: string): Promise<void> {
  if (!isStudioAdmin(auth.currentUser)) {
    throw new Error('Studio admin Google session is required to remove portfolio projects.');
  }
  const path = `projects/${projectId}`;
  try {
    await deleteDoc(doc(db, 'projects', projectId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchVerifiedTestimonials(): Promise<TestimonialRecord[]> {
  const path = 'testimonials';
  try {
    const q = query(collection(db, path), where('verified', '==', true), limit(20));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<TestimonialRecord, 'id'>),
    }));
  } catch (error) {
    console.warn('Testimonials read fallback:', error instanceof Error ? error.message : String(error));
    return [];
  }
}

export async function fetchAllTestimonialsAdmin(): Promise<TestimonialRecord[]> {
  const currentUser = auth.currentUser;
  if (!currentUser || !isStudioAdmin(currentUser)) {
    return [];
  }
  const path = 'testimonials';
  try {
    const q = query(collection(db, path), limit(30));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<TestimonialRecord, 'id'>),
    }));
  } catch (error) {
    if (!auth.currentUser) return [];
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createTestimonial(input: {
  userId: string;
  clientName: string;
  clientRole: string;
  projectCategory: 'Web' | 'Games' | 'IoT' | 'Mobile' | 'AI' | 'Targeto';
  feedback: string;
  rating: number;
  verified: boolean;
}): Promise<string> {
  const currentUser = auth.currentUser;
  if (!currentUser || !currentUser.emailVerified || currentUser.uid !== input.userId) {
    throw new Error('Sign in with a verified Google account to submit feedback.');
  }
  const id = generateSafeId('rev');
  const path = `testimonials/${id}`;
  try {
    await setDoc(doc(db, 'testimonials', id), {
      userId: currentUser.uid,
      clientName: input.clientName.trim().slice(0, 80),
      clientRole: input.clientRole.trim().slice(0, 100),
      projectCategory: input.projectCategory,
      feedback: input.feedback.trim().slice(0, 600),
      rating: Math.max(1, Math.min(5, Math.round(input.rating))),
      verified: isStudioAdmin(currentUser) ? input.verified : false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function verifyTestimonialByAdmin(testimonialId: string, verified: boolean): Promise<void> {
  if (!isStudioAdmin(auth.currentUser)) {
    throw new Error('Studio admin Google session is required to moderate reviews.');
  }
  const path = `testimonials/${testimonialId}`;
  try {
    await updateDoc(doc(db, 'testimonials', testimonialId), {
      verified,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function removeTestimonialByAdmin(testimonialId: string): Promise<void> {
  if (!isStudioAdmin(auth.currentUser)) {
    throw new Error('Studio admin Google session is required to delete reviews.');
  }
  const path = `testimonials/${testimonialId}`;
  try {
    await deleteDoc(doc(db, 'testimonials', testimonialId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
