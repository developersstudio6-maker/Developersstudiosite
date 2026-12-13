import React, { useEffect, useMemo, useState } from 'react';
import {
  Landmark,
  Loader2,
  PieChart,
  Save,
  ShieldCheck,
  X,
} from 'lucide-react';
import { adminApi, type ExecutiveSession, type FinanceEntry } from '../../lib/adminApi';

const ROUND_STAGES = [
  'Founder / Bootstrap Capital',
  'Friends & Family',
  'Angel Round',
  'Pre-Seed',
  'Seed Round',
  'Series A',
  'Strategic Partner',
  'Grant / Non-Dilutive',
  'Convertible Note / SAFE',
];

const INVESTMENT_METHODS = [
  'Bank Transfer (NEFT/IMPS)',
  'RTGS',
  'Wire Transfer / SWIFT',
  'UPI',
  'Cheque',
  'Razorpay / Online',
];

interface AllocationBucket {
  key: string;
  label: string;
  pct: number;
}

const DEFAULT_ALLOCATIONS: AllocationBucket[] = [
  { key: 'engineering', label: 'Engineering & R&D', pct: 40 },
  { key: 'growth', label: 'Marketing & Growth', pct: 25 },
  { key: 'operations', label: 'Hiring & Operations', pct: 20 },
  { key: 'infra', label: 'Cloud & Infrastructure', pct: 10 },
  { key: 'reserve', label: 'Working Capital Reserve', pct: 5 },
];

function parseAllocationString(raw: string): AllocationBucket[] {
  if (!raw || !raw.trim()) return DEFAULT_ALLOCATIONS.map((b) => ({ ...b }));
  const map = new Map<string, number>();
  for (const part of raw.split(',')) {
    const match = /(.+?)\s+(\d+(?:\.\d+)?)%/.exec(part.trim());
    if (match) {
      map.set(match[1].trim().toLowerCase(), Number(match[2]) || 0);
    }
  }
  if (map.size === 0) return DEFAULT_ALLOCATIONS.map((b) => ({ ...b }));
  return DEFAULT_ALLOCATIONS.map((b) => ({
    ...b,
    pct: map.get(b.label.toLowerCase()) ?? 0,
  }));
}

function formatAllocationSummary(buckets: AllocationBucket[]): string {
  return buckets
    .filter((b) => b.pct > 0)
    .map((b) => `${b.label} ${b.pct}%`)
    .join(', ');
}

function formatInr(amount: number): string {
  return `₹${Math.round(Number(amount) || 0).toLocaleString('en-IN')}`;
}

interface InvestmentTrackingModalProps {
  open: boolean;
  session: ExecutiveSession;
  editingEntry?: FinanceEntry | null;
  onClose: () => void;
  onSaved: (entry: FinanceEntry) => void;
  onToast: (msg: string, tone?: 'success' | 'error') => void;
}

export const InvestmentTrackingModal: React.FC<InvestmentTrackingModalProps> = ({
  open,
  session,
  editingEntry,
  onClose,
  onSaved,
  onToast,
}) => {
  const [title, setTitle] = useState('');
  const [investorName, setInvestorName] = useState('');
  const [investorContact, setInvestorContact] = useState('');
  const [roundStage, setRoundStage] = useState('Angel Round');
  const [amountInr, setAmountInr] = useState('');
  const [equityPercent, setEquityPercent] = useState('');
  const [valuationInr, setValuationInr] = useState('');
  const [equityOrTerms, setEquityOrTerms] = useState('');
  const [paymentStatus, setPaymentStatus] = useState<FinanceEntry['payment_status']>('paid');
  const [paymentMethod, setPaymentMethod] = useState('Bank Transfer (NEFT/IMPS)');
  const [bankAccount, setBankAccount] = useState('Studio Primary Bank / Current Account');
  const [referenceCode, setReferenceCode] = useState('');
  const [entryDate, setEntryDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [projectName, setProjectName] = useState('DEVELOPERS STUDIO & Targeto.in');
  const [notes, setNotes] = useState('');
  const [allocations, setAllocations] = useState<AllocationBucket[]>(() =>
    DEFAULT_ALLOCATIONS.map((b) => ({ ...b }))
  );
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editingEntry) {
      setTitle(editingEntry.title || '');
      setInvestorName(editingEntry.party_name || '');
      setInvestorContact(editingEntry.party_contact || '');
      setRoundStage(editingEntry.round_stage || editingEntry.funding_source || 'Angel Round');
      setAmountInr(String(editingEntry.subtotal_inr || editingEntry.amount_inr || ''));
      setEquityPercent(editingEntry.equity_percent ? String(editingEntry.equity_percent) : '');
      setValuationInr(editingEntry.valuation_inr ? String(editingEntry.valuation_inr) : '');
      setEquityOrTerms(editingEntry.equity_or_terms || '');
      setPaymentStatus(editingEntry.payment_status || 'paid');
      setPaymentMethod(editingEntry.payment_method || 'Bank Transfer (NEFT/IMPS)');
      setBankAccount(editingEntry.bank_account || 'Studio Primary Bank / Current Account');
      setReferenceCode(editingEntry.reference_code || '');
      setEntryDate(editingEntry.entry_date || new Date().toISOString().slice(0, 10));
      setProjectName(editingEntry.project_name || 'DEVELOPERS STUDIO & Targeto.in');
      setNotes(editingEntry.notes || '');
      setAllocations(parseAllocationString(editingEntry.capital_allocation || ''));
    } else {
      setTitle('');
      setInvestorName('');
      setInvestorContact('');
      setRoundStage('Angel Round');
      setAmountInr('');
      setEquityPercent('');
      setValuationInr('');
      setEquityOrTerms('');
      setPaymentStatus('paid');
      setPaymentMethod('Bank Transfer (NEFT/IMPS)');
      setBankAccount('Studio Primary Bank / Current Account');
      setReferenceCode('');
      setEntryDate(new Date().toISOString().slice(0, 10));
      setProjectName('DEVELOPERS STUDIO & Targeto.in');
      setNotes('');
      setAllocations(DEFAULT_ALLOCATIONS.map((b) => ({ ...b })));
    }
  }, [open, editingEntry]);

  const numericAmount = Number(amountInr) || 0;
  const numericEquity = Number(equityPercent) || 0;
  const numericValuation = Number(valuationInr) || 0;

  const impliedValuation = useMemo(() => {
    if (numericValuation > 0) return numericValuation;
    if (numericAmount > 0 && numericEquity > 0 && numericEquity <= 100) {
      return Math.round((numericAmount / numericEquity) * 100);
    }
    return 0;
  }, [numericAmount, numericEquity, numericValuation]);

  const totalAllocationPct = useMemo(
    () => allocations.reduce((sum, b) => sum + (Number(b.pct) || 0), 0),
    [allocations]
  );

  if (!open) return null;

  const handleAllocationChange = (key: string, value: string) => {
    const parsed = Math.max(0, Math.min(100, Number(value) || 0));
    setAllocations((prev) => prev.map((b) => (b.key === key ? { ...b, pct: parsed } : b)));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (title.trim().length < 2 || investorName.trim().length < 2 || numericAmount <= 0) {
      onToast('Enter a round title, investor/fund name, and positive INR investment amount.', 'error');
      return;
    }
    if (numericEquity < 0 || numericEquity > 100) {
      onToast('Equity percentage must be between 0% and 100%.', 'error');
      return;
    }

    const allocationSummary = formatAllocationSummary(allocations);
    const termsText =
      equityOrTerms.trim() ||
      [
        roundStage,
        numericEquity > 0 ? `${numericEquity}% Equity` : 'Non-Dilutive',
        impliedValuation > 0 ? `Val ${formatInr(impliedValuation)}` : '',
      ]
        .filter(Boolean)
        .join(' · ');

    setSaving(true);
    try {
      const payload = {
        entryType: 'investment' as const,
        paidFor: 'Investor / Founder Capital',
        category: `Capital Investment · ${roundStage}`,
        title: title.trim(),
        partyName: investorName.trim(),
        partyContact: investorContact.trim(),
        subtotalInr: numericAmount,
        gstRate: 0,
        paymentStatus,
        paymentMethod,
        bankAccount: bankAccount.trim() || 'Studio Primary Bank / Current Account',
        fundingSource: roundStage,
        projectName: projectName.trim(),
        equityOrTerms: termsText,
        paidByName: investorName.trim(),
        roundStage,
        equityPercent: numericEquity,
        valuationInr: impliedValuation,
        capitalAllocation: allocationSummary,
        referenceCode: referenceCode.trim(),
        entryDate,
        notes: notes.trim(),
      };

      const res = editingEntry
        ? await adminApi.updateFinance(session.token, editingEntry.id, payload)
        : await adminApi.createFinance(session.token, payload);

      if (res.entry) {
        onSaved(res.entry);
      }
      onToast(
        editingEntry
          ? `Investment round "${title.trim()}" updated & logged to Security Audit.`
          : `Investment round "${title.trim()}" (${formatInr(numericAmount)}) logged & audited live.`
      );
      onClose();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to save investment record.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-xs p-0 sm:p-4">
      <div className="relative w-full max-w-3xl max-h-[92dvh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-white border border-neutral-200 shadow-2xl overflow-hidden">
        <div className="sm:hidden w-10 h-1 rounded-full bg-neutral-300 mx-auto mt-2.5 shrink-0" aria-hidden="true" />

        {/* Modal Header */}
        <div className="px-5 sm:px-6 py-4 border-b border-neutral-200 flex items-center justify-between gap-3 bg-[#111111] text-white shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#D65F24]/20 border border-[#D65F24]/40 flex items-center justify-center shrink-0">
              <Landmark className="w-5 h-5 text-[#D65F24]" />
            </div>
            <div className="min-w-0">
              <h3 className="font-serif text-base sm:text-lg font-bold truncate">
                {editingEntry ? 'Edit Investment & Equity Round' : 'Log Investment & Equity Round'}
              </h3>
              <p className="text-[11px] text-neutral-400 truncate">
                CFO / CEO Capital Tracker · Real-time ledger update + permanent Security Audit entry
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close investment modal"
            className="w-9 h-9 rounded-xl bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 flex items-center justify-center text-neutral-300 hover:text-white cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
          {/* Core Investment Details */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-[11px] font-bold text-neutral-700 mb-1">
                Round / Funding Title *
              </label>
              <input
                type="text"
                required
                placeholder="e.g. Pre-Seed Tranche #1 / Founder Injection"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 focus:border-[#D65F24] focus:outline-none text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-neutral-700 mb-1">
                Equity Round / Funding Stage *
              </label>
              <select
                value={roundStage}
                onChange={(e) => setRoundStage(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 focus:border-[#D65F24] focus:outline-none text-xs font-semibold"
              >
                {ROUND_STAGES.map((stage) => (
                  <option key={stage} value={stage}>
                    {stage}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-neutral-700 mb-1">
                Investor / Fund / Founder Name *
              </label>
              <input
                type="text"
                required
                placeholder="e.g. Sequoia Scout / Anikat / Angel Syndicate"
                value={investorName}
                onChange={(e) => setInvestorName(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 focus:border-[#D65F24] focus:outline-none text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-neutral-700 mb-1">
                Investor Contact / Entity Email or Phone
              </label>
              <input
                type="text"
                placeholder="investor@fund.com / +91..."
                value={investorContact}
                onChange={(e) => setInvestorContact(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 focus:border-[#D65F24] focus:outline-none text-xs"
              />
            </div>
          </div>

          {/* Capital, Equity & Valuation Row */}
          <div className="rounded-2xl bg-[#F8F7F5] border border-neutral-200 p-4 space-y-3.5">
            <div className="text-xs font-bold text-[#111111]">Capital &amp; Equity Terms</div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-neutral-600 mb-1">
                  Capital Invested (INR) *
                </label>
                <input
                  type="number"
                  required
                  min={1}
                  step="any"
                  placeholder="e.g. 500000"
                  value={amountInr}
                  onChange={(e) => setAmountInr(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-white border border-neutral-300 focus:border-[#D65F24] focus:outline-none text-xs font-mono font-bold"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-neutral-600 mb-1">
                  Equity Allocated (%)
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step="0.01"
                  placeholder="0 for non-dilutive"
                  value={equityPercent}
                  onChange={(e) => setEquityPercent(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-white border border-neutral-300 focus:border-[#D65F24] focus:outline-none text-xs font-mono font-bold"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-neutral-600 mb-1">
                  Valuation (INR · Optional)
                </label>
                <input
                  type="number"
                  min={0}
                  step="any"
                  placeholder={impliedValuation > 0 ? `Auto: ${impliedValuation}` : 'e.g. 10000000'}
                  value={valuationInr}
                  onChange={(e) => setValuationInr(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-white border border-neutral-300 focus:border-[#D65F24] focus:outline-none text-xs font-mono"
                />
              </div>
            </div>

            {numericAmount > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-neutral-200/80 text-[11px]">
                <span className="text-neutral-600">
                  Net Cash Inflow:{' '}
                  <strong className="font-mono text-emerald-700 tabular-nums">{formatInr(numericAmount)}</strong>
                </span>
                {numericEquity > 0 && (
                  <span className="text-neutral-600">
                    Equity Issued:{' '}
                    <strong className="font-mono text-[#D65F24] tabular-nums">{numericEquity}%</strong>
                  </span>
                )}
                {impliedValuation > 0 && (
                  <span className="text-neutral-600">
                    Post-Money Valuation:{' '}
                    <strong className="font-mono text-[#111111] tabular-nums">{formatInr(impliedValuation)}</strong>
                  </span>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-neutral-600 mb-1">
                  Deal Terms / Instrument Summary
                </label>
                <input
                  type="text"
                  placeholder="e.g. SAFE Cap ₹2Cr, 12-month cliff, board observer"
                  value={equityOrTerms}
                  onChange={(e) => setEquityOrTerms(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-white border border-neutral-300 focus:border-[#D65F24] focus:outline-none text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-neutral-600 mb-1">
                  Target Product / Entity
                </label>
                <input
                  type="text"
                  placeholder="DEVELOPERS STUDIO / Targeto.in"
                  value={projectName}
                  onChange={(e) => setProjectName(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-white border border-neutral-300 focus:border-[#D65F24] focus:outline-none text-xs"
                />
              </div>
            </div>
          </div>

          {/* Interactive Capital Allocation Builder */}
          <div className="rounded-2xl bg-white border border-neutral-200 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-[#111111]">
                <PieChart className="w-4 h-4 text-[#D65F24]" />
                <span>Capital Allocation Plan</span>
              </div>
              <span
                className={`font-mono text-[11px] font-bold tabular-nums ${
                  totalAllocationPct === 100
                    ? 'text-emerald-700'
                    : totalAllocationPct > 100
                    ? 'text-red-600'
                    : 'text-amber-700'
                }`}
              >
                Allocated: {totalAllocationPct}%
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {allocations.map((bucket) => {
                const rupeeShare = numericAmount > 0 ? Math.round((numericAmount * bucket.pct) / 100) : 0;
                return (
                  <div
                    key={bucket.key}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#F8F7F5] border border-neutral-200/80"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#111111] truncate">{bucket.label}</div>
                      <div className="font-mono text-[10px] text-neutral-500 tabular-nums">
                        {formatInr(rupeeShare)}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={bucket.pct}
                        onChange={(e) => handleAllocationChange(bucket.key, e.target.value)}
                        className="w-16 h-8 px-2 rounded-lg bg-white border border-neutral-300 text-xs font-mono font-bold text-right"
                      />
                      <span className="text-xs font-mono text-neutral-500">%</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Settlement, Bank & Reference Details */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-neutral-600 mb-1">Settlement Status</label>
              <select
                value={paymentStatus}
                onChange={(e) => setPaymentStatus(e.target.value as FinanceEntry['payment_status'])}
                className="w-full h-10 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 text-xs font-semibold"
              >
                <option value="paid">Received / Credited (Paid)</option>
                <option value="approved">Approved / Committed</option>
                <option value="pending">Pending Wire</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-neutral-600 mb-1">Transfer Method</label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 text-xs font-semibold"
              >
                {INVESTMENT_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-neutral-600 mb-1">Closing / Credit Date</label>
              <input
                type="date"
                value={entryDate}
                onChange={(e) => setEntryDate(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-neutral-600 mb-1">Receiving Bank Account</label>
              <input
                type="text"
                placeholder="Studio Current Account"
                value={bankAccount}
                onChange={(e) => setBankAccount(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 text-xs"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold text-neutral-600 mb-1">
                Agreement / SHA / UTR Reference
              </label>
              <input
                type="text"
                placeholder="UTR number, SAFE ID, or Board Resolution ref"
                value={referenceCode}
                onChange={(e) => setReferenceCode(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-[#F8F7F5] border border-neutral-300 text-xs font-mono"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-neutral-600 mb-1">
              Board / Audit Notes
            </label>
            <textarea
              rows={2}
              placeholder="Tranche conditions, milestones, or investor remarks..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-[#F8F7F5] border border-neutral-300 text-xs"
            />
          </div>

          <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 flex items-center gap-2 text-[11px] text-emerald-900">
            <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>
              Submitting immediately updates the Studio Net Balance and logs an immutable{' '}
              <strong className="font-mono">{editingEntry ? 'INVESTMENT_UPDATED' : 'INVESTMENT_LOGGED'}</strong>{' '}
              audit event visible to CEO, CFO, CTO, and COO in real time.
            </span>
          </div>

          {/* Sticky Footer Actions */}
          <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-neutral-200 pb-[env(safe-area-inset-bottom)]">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[42px] px-4 py-2 rounded-xl border border-neutral-300 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[42px] inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-[#D65F24] hover:bg-[#B94E1A] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              <span>
                {saving
                  ? 'Saving Investment...'
                  : editingEntry
                  ? 'Update Investment Round'
                  : 'Log Investment & Audit'}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
