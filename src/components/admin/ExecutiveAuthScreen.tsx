import React, { useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ShieldCheck,
  Lock,
  Eye,
  EyeOff,
  Loader2,
  AlertCircle,
  KeyRound,
  UserCheck,
  X,
  CloudDownload,
} from 'lucide-react';
import {
  adminApi,
  type ExecutiveSession,
  type VaultStatus,
} from '../../lib/adminApi';
import { STUDIO_CONTACT } from '../../data/studioData';
import { isStudioAdmin } from '../../lib/firebase';
import { backupVaultToFirestore, restoreVaultFromFirestore } from '../../lib/vaultCloudSync';

interface ExecutiveAuthScreenProps {
  status: VaultStatus;
  firebaseUser: User | null;
  onConnectCloudAdmin: () => Promise<User | null>;
  onAuthenticated: (session: ExecutiveSession) => void;
  onVaultBootstrapped: () => Promise<void>;
  onClose: () => void;
}

export const ExecutiveAuthScreen: React.FC<ExecutiveAuthScreenProps> = ({
  status,
  firebaseUser,
  onConnectCloudAdmin,
  onAuthenticated,
  onVaultBootstrapped,
  onClose,
}) => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // First-Time Setup State (only shown if vault not yet initialized)
  const [ceoUser, setCeoUser] = useState('ceo');
  const [cfoUser, setCfoUser] = useState('cfo');
  const [ctoUser, setCtoUser] = useState('cto');
  const [cooUser, setCooUser] = useState('coo');
  const [ceoPass, setCeoPass] = useState('');
  const [cfoPass, setCfoPass] = useState('');
  const [ctoPass, setCtoPass] = useState('');
  const [cooPass, setCooPass] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [restoringCloud, setRestoringCloud] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const handleRestoreFromCloud = async () => {
    setError(null);
    setInfoMsg(null);
    setRestoringCloud(true);
    try {
      let adminUser = firebaseUser;
      if (!adminUser || !isStudioAdmin(adminUser)) {
        adminUser = await onConnectCloudAdmin();
      }
      if (!adminUser || !isStudioAdmin(adminUser)) {
        setError('Sign in with Google using developersstudios6@gmail.com to restore your Cloud Vault.');
        return;
      }
      const res = await restoreVaultFromFirestore({ user: adminUser, force: false });
      if (res.action === 'restored') {
        setInfoMsg(
          `Restored ${res.staffCount || 0} saved executive accounts and ${res.financeCount || 0} finance records from Cloud.`
        );
        await onVaultBootstrapped();
      } else {
        setError('No saved Cloud Vault backup was found yet. Complete first-time setup below and connect Cloud Save.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to restore vault from Cloud.');
    } finally {
      setRestoringCloud(false);
    }
  };

  const handleBootstrap = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMsg(null);
    setSubmitting(true);
    try {
      await adminApi.bootstrap({
        ceoUsername: ceoUser,
        cfoUsername: cfoUser,
        ctoUsername: ctoUser,
        cooUsername: cooUser,
        ceoPassword: ceoPass,
        cfoPassword: cfoPass,
        ctoPassword: ctoPass,
        cooPassword: cooPass,
      });
      if (firebaseUser && isStudioAdmin(firebaseUser)) {
        await backupVaultToFirestore({ user: firebaseUser }).catch(() => {});
      }
      await onVaultBootstrapped();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to initialize admin accounts.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!username.trim() || !password) {
      setError('Enter both your username and password.');
      return;
    }
    setSubmitting(true);
    try {
      const session = await adminApi.login(username.trim(), password);
      onAuthenticated(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid username or password.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4 overflow-y-auto">
      <div className="relative w-full max-w-md max-h-[92dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-[#111111] text-white border-t sm:border border-neutral-800 shadow-2xl sm:my-auto">
        <div className="sm:hidden w-10 h-1 rounded-full bg-neutral-700 mx-auto mt-3" aria-hidden="true" />
        <button
          type="button"
          onClick={onClose}
          aria-label="Close admin login"
          className="absolute top-3.5 right-3.5 w-10 h-10 rounded-xl bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 flex items-center justify-center text-neutral-400 hover:text-white cursor-pointer z-10"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Minimal Brand Header */}
        <div className="px-5 sm:px-7 pt-5 sm:pt-8 pb-4 sm:pb-5 border-b border-neutral-800/80 text-center">
          <div className="w-12 h-12 rounded-2xl bg-[#D65F24]/15 border border-[#D65F24]/40 flex items-center justify-center mx-auto mb-3">
            <img
              src={STUDIO_CONTACT.logoUrl}
              alt="DEVELOPERS STUDIO"
              referrerPolicy="no-referrer"
              className="w-8 h-8 rounded-full"
            />
          </div>
          <h2 className="font-serif text-xl sm:text-2xl font-bold text-white">
            {status.initialized ? 'Admin Sign In' : 'Setup Executive Credentials'}
          </h2>
          <p className="text-xs text-neutral-400 mt-1">
            {status.initialized
              ? 'DEVELOPERS STUDIO · Executive Vault'
              : 'Create a unique username and password for each founding role.'}
          </p>
        </div>

        <div className="p-5 sm:p-7 pb-[calc(1.5rem+env(safe-area-inset-bottom))] sm:pb-7">
          {!status.initialized ? (
            <form onSubmit={handleBootstrap} className="space-y-4">
              <div className="p-3.5 rounded-2xl bg-[#D65F24]/10 border border-[#D65F24]/30 space-y-2">
                <div className="text-xs font-bold text-white">Already set up passwords before?</div>
                <p className="text-[11px] text-neutral-300 leading-relaxed">
                  Restore your saved passwords, finance balances, investments, and team accounts from Firestore Cloud.
                </p>
                <button
                  type="button"
                  disabled={restoringCloud}
                  onClick={handleRestoreFromCloud}
                  className="w-full h-10 rounded-xl bg-white hover:bg-neutral-100 text-[#111111] text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
                >
                  {restoringCloud ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <CloudDownload className="w-4 h-4 text-[#D65F24]" />
                  )}
                  <span>{restoringCloud ? 'Restoring Cloud Vault...' : 'Restore Saved Vault from Cloud'}</span>
                </button>
              </div>

              {infoMsg && (
                <div className="p-3 rounded-xl bg-emerald-950/70 border border-emerald-700 text-emerald-200 text-xs">
                  {infoMsg}
                </div>
              )}

              {(
                [
                  { role: 'CEO', label: 'CEO — Anikat', user: ceoUser, setUser: setCeoUser, pass: ceoPass, setPass: setCeoPass },
                  { role: 'CFO', label: 'CFO — Akhil', user: cfoUser, setUser: setCfoUser, pass: cfoPass, setPass: setCfoPass },
                  { role: 'CTO', label: 'CTO — Obaid Awan', user: ctoUser, setUser: setCtoUser, pass: ctoPass, setPass: setCtoPass },
                  { role: 'COO', label: 'COO — Suhaib Awan', user: cooUser, setUser: setCooUser, pass: cooPass, setPass: setCooPass },
                ] as const
              ).map((item) => {
                const envManaged = status.envOverrides[item.role];
                return (
                  <div key={item.role} className="p-3.5 rounded-2xl bg-neutral-900 border border-neutral-800 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-white">{item.label}</span>
                      <span className="text-[10px] font-mono text-[#D65F24]">{item.role}</span>
                    </div>
                    <div className="grid grid-cols-5 gap-2">
                      <input
                        type="text"
                        value={item.user}
                        onChange={(e) => item.setUser(e.target.value)}
                        placeholder="username"
                        required
                        className="col-span-2 h-10 px-3 rounded-xl bg-black border border-neutral-700 focus:border-[#D65F24] focus:outline-none text-xs text-white font-mono"
                      />
                      {envManaged ? (
                        <div className="col-span-3 h-10 px-3 rounded-xl bg-emerald-950/50 border border-emerald-800/70 text-[11px] text-emerald-300 flex items-center gap-1.5">
                          <KeyRound className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">Secured via Secret</span>
                        </div>
                      ) : (
                        <input
                          type="password"
                          value={item.pass}
                          onChange={(e) => item.setPass(e.target.value)}
                          placeholder="Unique password (8+)"
                          required
                          minLength={8}
                          className="col-span-3 h-10 px-3 rounded-xl bg-black border border-neutral-700 focus:border-[#D65F24] focus:outline-none text-xs text-white"
                        />
                      )}
                    </div>
                  </div>
                );
              })}

              {error && (
                <div className="p-3 rounded-xl bg-red-950/70 border border-red-800 text-red-200 text-xs flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full h-11 rounded-xl bg-[#D65F24] hover:bg-[#B94E1A] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
              >
                {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
                <span>Initialize Executive Accounts</span>
              </button>
            </form>
          ) : (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label htmlFor="exec-username" className="block text-xs font-semibold text-neutral-300 mb-1.5">
                  Username or Post
                </label>
                <div className="relative">
                  <UserCheck className="w-4 h-4 text-neutral-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="exec-username"
                    type="text"
                    autoComplete="username"
                    spellCheck={false}
                    autoFocus
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="e.g. CEO, ceo, CFO, CTO, HR"
                    required
                    className="w-full h-11 pl-10 pr-4 rounded-xl bg-neutral-900 border border-neutral-700 focus:border-[#D65F24] focus:outline-none text-sm text-white"
                  />
                </div>
                <p className="mt-1 text-[11px] text-neutral-500">
                  Capital or small letters both work for username/post (password is case-sensitive).
                </p>
              </div>

              <div>
                <label htmlFor="exec-password" className="block text-xs font-semibold text-neutral-300 mb-1.5">
                  Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-neutral-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="exec-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password"
                    required
                    className="w-full h-11 pl-10 pr-11 rounded-xl bg-neutral-900 border border-neutral-700 focus:border-[#D65F24] focus:outline-none text-sm text-white"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-white cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {error && (
                <div className="p-3 rounded-xl bg-red-950/70 border border-red-800 text-red-200 text-xs flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full h-11 rounded-xl bg-[#D65F24] hover:bg-[#B94E1A] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
              >
                {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Lock className="w-4 h-4" />}
                <span>Sign In</span>
              </button>

              <p className="text-[11px] text-neutral-500 text-center pt-1">
                Role permissions and rate limiting are enforced server-side.
              </p>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
