import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  FileText,
  Search,
  RefreshCw,
  LogOut,
  Eye,
  Trash2,
  Download,
  Mail,
  Phone,
  MapPin,
  Building,
  Calendar,
  Clock,
  CheckCircle2,
  XCircle,
  X,
  ExternalLink,
  AlertCircle,
  Package,
  DollarSign
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { SubmittedQuote } from '../types';
import { downloadQuotationPDF } from '../utils/pdfGenerator';
import { getStorefrontOrigin, isQuoteSubdomainHost } from '../utils/portalRouting';

interface QuoteDashboardProps {
  onNavigateHome?: () => void;
}

const STATUS_OPTIONS = ['Under Review', 'Quoted', 'Approved', 'Declined'] as const;

function getSafeImageUrl(raw?: string): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('/') ||
    trimmed.startsWith('data:image/')
  ) {
    return trimmed;
  }
  return null;
}

function getSafeEmailHref(email?: string): string | undefined {
  if (!email) return undefined;
  const clean = email.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) return undefined;
  return `mailto:${clean}`;
}

function getSafePhoneHref(phone?: string): string | undefined {
  if (!phone) return undefined;
  const clean = phone.replace(/[^\d+()-]/g, '');
  if (!clean) return undefined;
  return `tel:${clean}`;
}

function csvSafeCell(value: unknown): string {
  const str = String(value ?? '');
  const trimmed = str.replace(/\r?\n/g, ' ');
  const neutralized = /^[=+\-@\t\r]/.test(trimmed) ? `'${trimmed}` : trimmed;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

function getStatusBadgeClasses(status: string): string {
  if (status === 'Approved') return 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40';
  if (status === 'Quoted') return 'bg-sky-500/20 text-sky-300 border-sky-500/40';
  if (status === 'Declined') return 'bg-red-500/20 text-red-300 border-red-500/40';
  return 'bg-amber-500/20 text-amber-300 border-amber-500/40';
}

export const QuoteDashboard: React.FC<QuoteDashboardProps> = () => {
  const { quoteToken, getQuoteApiUrl, quoteLogout } = useAuth();
  const [quotes, setQuotes] = useState<SubmittedQuote[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('All');
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest' | 'qty'>('newest');
  const [selectedQuote, setSelectedQuote] = useState<SubmittedQuote | null>(null);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const onQuoteSubdomain = isQuoteSubdomainHost();

  const showToast = useCallback((type: 'success' | 'error', message: string) => {
    setToast({ type, message });
    setTimeout(() => {
      setToast(prev => (prev?.message === message ? null : prev));
    }, 3500);
  }, []);

  const quoteFetch = useCallback(
    async (endpoint: string, init: RequestInit = {}) => {
      const headers = new Headers(init.headers || {});
      headers.set('X-Requested-With', 'SpinelQuotePortal');
      if (quoteToken && !headers.has('Authorization')) {
        headers.set('Authorization', `Bearer ${quoteToken}`);
      }
      const res = await fetch(getQuoteApiUrl(endpoint), {
        ...init,
        credentials: 'include',
        headers
      });
      if (res.status === 401) {
        await quoteLogout();
      }
      return res;
    },
    [getQuoteApiUrl, quoteToken, quoteLogout]
  );

  const loadQuotes = useCallback(
    async (isManual = false) => {
      if (isManual) setRefreshing(true);
      else setLoading(true);

      try {
        const res = await quoteFetch('/api/quote-portal/quotes');
        if (!res.ok) {
          throw new Error(`Failed to fetch RFQs (HTTP ${res.status})`);
        }
        const data = await res.json();
        const serverQuotes: SubmittedQuote[] = Array.isArray(data?.quotes) ? data.quotes : [];
        setQuotes(serverQuotes);
        if (isManual) {
          showToast('success', `Synced ${serverQuotes.length} RFQ record${serverQuotes.length === 1 ? '' : 's'}.`);
        }
      } catch (err: any) {
        showToast('error', err?.message || 'Unable to load RFQ submissions.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [quoteFetch, showToast]
  );

  useEffect(() => {
    loadQuotes(false);
  }, [loadQuotes]);

  const handleUpdateStatus = async (quoteId: string, newStatus: string) => {
    setUpdatingId(quoteId);
    try {
      const res = await quoteFetch(`/api/quote-portal/quotes/${encodeURIComponent(quoteId)}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: newStatus })
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || 'Failed to update status.');
      }
      setQuotes(prev => prev.map(q => (q.quoteId === quoteId ? { ...q, status: newStatus } : q)));
      setSelectedQuote(prev => (prev && prev.quoteId === quoteId ? { ...prev, status: newStatus } : prev));
      showToast('success', `${quoteId} updated to "${newStatus}".`);
    } catch (err: any) {
      showToast('error', err?.message || 'Failed to update quote status.');
    } finally {
      setUpdatingId(null);
    }
  };

  const handleConfirmDelete = async (quoteId: string) => {
    setDeletingId(quoteId);
    try {
      const res = await quoteFetch(`/api/quote-portal/quotes/${encodeURIComponent(quoteId)}`, {
        method: 'DELETE'
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || 'Failed to delete quote.');
      }
      setQuotes(prev => prev.filter(q => q.quoteId !== quoteId));
      setSelectedQuote(prev => (prev && prev.quoteId === quoteId ? null : prev));
      setPendingDeleteId(null);
      showToast('success', `${quoteId} deleted permanently.`);
    } catch (err: any) {
      showToast('error', err?.message || 'Failed to delete quote request.');
    } finally {
      setDeletingId(null);
    }
  };

  const filteredQuotes = useMemo(() => {
    const qLower = searchQuery.trim().toLowerCase();
    const list = quotes.filter(q => {
      if (statusFilter !== 'All' && q.status !== statusFilter) return false;
      if (!qLower) return true;
      return (
        (q.quoteId || '').toLowerCase().includes(qLower) ||
        (q.companyName || '').toLowerCase().includes(qLower) ||
        (q.contactName || '').toLowerCase().includes(qLower) ||
        (q.email || '').toLowerCase().includes(qLower) ||
        (q.phone || '').toLowerCase().includes(qLower) ||
        (q.location || '').toLowerCase().includes(qLower) ||
        (q.product?.name || '').toLowerCase().includes(qLower) ||
        (q.product?.sku || '').toLowerCase().includes(qLower) ||
        (q.notes || '').toLowerCase().includes(qLower)
      );
    });

    if (sortOrder === 'oldest') {
      return [...list].reverse();
    }
    if (sortOrder === 'qty') {
      return [...list].sort((a, b) => (Number(b.quantity) || 0) - (Number(a.quantity) || 0));
    }
    return list;
  }, [quotes, searchQuery, statusFilter, sortOrder]);

  const counts = useMemo(() => {
    let underReview = 0;
    let quoted = 0;
    let approved = 0;
    let declined = 0;
    for (const q of quotes) {
      if (q.status === 'Quoted') quoted += 1;
      else if (q.status === 'Approved') approved += 1;
      else if (q.status === 'Declined') declined += 1;
      else underReview += 1;
    }
    return { total: quotes.length, underReview, quoted, approved, declined };
  }, [quotes]);

  const handleExportCsv = () => {
    const headers = [
      'RFQ ID',
      'Date',
      'Company Name',
      'Contact Person',
      'Email',
      'Phone',
      'Location',
      'Product SKU',
      'Product Name',
      'Quantity',
      'Currency',
      'Status',
      'Notes'
    ];
    const rows = filteredQuotes.map(q => [
      q.quoteId,
      q.date,
      q.companyName,
      q.contactName,
      q.email,
      q.phone,
      q.location || '',
      q.product?.sku || '',
      q.product?.name || '',
      q.quantity,
      q.currency || 'USD',
      q.status,
      q.notes || ''
    ]);
    const csvContent = [
      headers.map(csvSafeCell).join(','),
      ...rows.map(r => r.map(csvSafeCell).join(','))
    ].join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `spinel-rfqs-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast('success', `Exported ${filteredQuotes.length} RFQ record${filteredQuotes.length === 1 ? '' : 's'} to CSV.`);
  };

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip bg-[#0f172a] text-slate-100 font-sans flex flex-col">
      {/* Top Portal Bar */}
      <header className="sticky top-0 z-30 bg-[#1e293b]/95 backdrop-blur border-b border-slate-700/80 px-3 sm:px-6 lg:px-8 xl:px-12 py-2 sm:py-2.5">
        <div className="w-full max-w-[1600px] mx-auto flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between lg:gap-4">
          {/* Desktop / Tablet / Mobile Primary Row */}
          <div className="flex items-center justify-between gap-2 sm:gap-4 w-full lg:w-auto min-w-0">
            <div className="flex items-center gap-3 sm:gap-4 min-w-0">
              <img
                src="https://res.cloudinary.com/bmv4hvtk/image/upload/v1798470219/Spinel_Season_Logo.png"
                alt="SPINEL DISTRIBUTION"
                width={260}
                height={96}
                fetchPriority="high"
                decoding="async"
                className="h-13 min-[380px]:h-15 sm:h-18 md:h-20 lg:h-22 xl:h-24 w-auto max-w-[160px] min-[380px]:max-w-[205px] sm:max-w-[280px] md:max-w-[330px] lg:max-w-none object-contain shrink-0 -mt-2.5 -mb-1 sm:-mt-3 sm:-mb-1.5 lg:-mt-3.5 lg:-mb-1.5 xl:-mt-4 xl:-mb-2"
                referrerPolicy="no-referrer"
              />
              <div className="hidden sm:block h-8 w-px bg-slate-700 shrink-0" />
              <div className="hidden sm:flex items-center gap-2 min-w-0">
                <h1 className="text-sm sm:text-base lg:text-lg font-bold text-white truncate">
                  Quote Management
                </h1>
                <span className="hidden xl:inline-block text-[10px] font-mono uppercase tracking-wider px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30 shrink-0">
                  RFQ Desk
                </span>
              </div>
            </div>

            {/* Action buttons inline on mobile & tablet */}
            <div className="flex lg:hidden items-center gap-1.5 sm:gap-2 shrink-0">
              <button
                type="button"
                onClick={() => loadQuotes(true)}
                disabled={refreshing}
                aria-label="Refresh RFQs"
                title="Refresh RFQs"
                className="p-2 sm:px-3 sm:py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw size={15} className={refreshing ? 'animate-spin text-amber-400' : ''} />
                <span className="hidden md:inline">Refresh</span>
              </button>

              <button
                type="button"
                onClick={handleExportCsv}
                disabled={filteredQuotes.length === 0}
                aria-label="Export CSV"
                title="Export CSV"
                className="p-2 sm:px-3 sm:py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Download size={15} />
                <span className="hidden md:inline">Export CSV</span>
              </button>

              <a
                href={onQuoteSubdomain ? getStorefrontOrigin() : '/'}
                aria-label="Return to Storefront"
                title="Return to Storefront"
                className="p-2 sm:px-3 sm:py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-1.5"
              >
                <ExternalLink size={15} />
                <span className="hidden md:inline">Storefront</span>
              </a>

              <button
                type="button"
                onClick={quoteLogout}
                aria-label="Sign Out"
                title="Sign Out"
                className="p-2 sm:px-3 sm:py-1.5 rounded-lg bg-red-500/15 hover:bg-red-500/25 border border-red-500/40 text-red-300 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <LogOut size={15} />
                <span className="hidden sm:inline">Sign Out</span>
              </button>
            </div>
          </div>

          {/* Mobile Title Row (< sm) */}
          <div className="flex sm:hidden items-center justify-between pt-1.5 border-t border-slate-700/60">
            <h1 className="text-sm font-bold text-white truncate">
              Quote Management
            </h1>
            <span className="text-[10px] font-mono uppercase tracking-wider px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30 shrink-0">
              RFQ Desk
            </span>
          </div>

          {/* Desktop Action Buttons (lg+) */}
          <div className="hidden lg:flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => loadQuotes(true)}
              disabled={refreshing}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw size={14} className={refreshing ? 'animate-spin text-amber-400' : ''} />
              <span>Refresh</span>
            </button>

            <button
              type="button"
              onClick={handleExportCsv}
              disabled={filteredQuotes.length === 0}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Download size={14} />
              <span>Export CSV</span>
            </button>

            <a
              href={onQuoteSubdomain ? getStorefrontOrigin() : '/'}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-1.5"
            >
              <ExternalLink size={14} />
              <span>Storefront</span>
            </a>

            <button
              type="button"
              onClick={quoteLogout}
              className="px-3 py-1.5 rounded-lg bg-red-500/15 hover:bg-red-500/25 border border-red-500/40 text-red-300 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <LogOut size={14} />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-[1600px] mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-6 space-y-4 sm:space-y-5">
        {toast && (
          <div
            role="status"
            className={`px-3.5 sm:px-4 py-3 rounded-xl border text-xs font-medium flex items-center justify-between gap-3 ${
              toast.type === 'success'
                ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-200'
                : 'bg-red-950/60 border-red-500/40 text-red-200'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              {toast.type === 'success' ? (
                <CheckCircle2 size={16} className="text-emerald-400 shrink-0" />
              ) : (
                <AlertCircle size={16} className="text-red-400 shrink-0" />
              )}
              <span className="break-words">{toast.message}</span>
            </div>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="text-slate-400 hover:text-white cursor-pointer shrink-0"
              aria-label="Dismiss notification"
            >
              <X size={15} />
            </button>
          </div>
        )}

        {/* KPI Summary Cards */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
          <div className="bg-[#1e293b] border border-slate-700/80 rounded-xl p-3.5 sm:p-4 min-w-0">
            <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
              <span className="truncate">Total RFQs</span>
              <FileText size={16} className="text-amber-400 shrink-0" />
            </div>
            <div className="text-xl sm:text-2xl font-extrabold text-white mt-1.5">{counts.total}</div>
          </div>

          <div className="bg-[#1e293b] border border-slate-700/80 rounded-xl p-3.5 sm:p-4 min-w-0">
            <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
              <span className="truncate">Under Review</span>
              <Clock size={16} className="text-amber-400 shrink-0" />
            </div>
            <div className="text-xl sm:text-2xl font-extrabold text-amber-300 mt-1.5">{counts.underReview}</div>
          </div>

          <div className="bg-[#1e293b] border border-slate-700/80 rounded-xl p-3.5 sm:p-4 min-w-0">
            <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
              <span className="truncate">Quoted</span>
              <Mail size={16} className="text-sky-400 shrink-0" />
            </div>
            <div className="text-xl sm:text-2xl font-extrabold text-sky-300 mt-1.5">{counts.quoted}</div>
          </div>

          <div className="bg-[#1e293b] border border-slate-700/80 rounded-xl p-3.5 sm:p-4 min-w-0">
            <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
              <span className="truncate">Approved</span>
              <CheckCircle2 size={16} className="text-emerald-400 shrink-0" />
            </div>
            <div className="text-xl sm:text-2xl font-extrabold text-emerald-300 mt-1.5">{counts.approved}</div>
          </div>
        </section>

        {/* Search, Status Filter, Sort */}
        <section className="bg-[#1e293b] border border-slate-700/80 rounded-xl p-3 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 flex-1 min-w-0">
            <div className="relative flex-1 min-w-0">
              <input
                type="search"
                placeholder="Search RFQ ID, company, contact, email, SKU..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full bg-[#0f172a] border border-slate-700 rounded-lg py-2 pl-9 pr-3 text-slate-100 placeholder-slate-500 focus:outline-none focus:border-amber-500"
              />
              <Search size={15} className="absolute left-3 top-2.5 text-slate-500" />
            </div>

            <div className="grid grid-cols-1 min-[420px]:grid-cols-2 sm:flex sm:items-center gap-2.5 shrink-0">
              <select
                aria-label="Filter RFQs by status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="w-full sm:w-auto bg-[#0f172a] border border-slate-700 rounded-lg py-2 px-3 text-slate-200 outline-none focus:border-amber-500 cursor-pointer"
              >
                <option value="All">All Statuses ({counts.total})</option>
                <option value="Under Review">Under Review ({counts.underReview})</option>
                <option value="Quoted">Quoted ({counts.quoted})</option>
                <option value="Approved">Approved ({counts.approved})</option>
                <option value="Declined">Declined ({counts.declined})</option>
              </select>

              <select
                aria-label="Sort RFQs"
                value={sortOrder}
                onChange={(e) => setSortOrder(e.target.value as 'newest' | 'oldest' | 'qty')}
                className="w-full sm:w-auto bg-[#0f172a] border border-slate-700 rounded-lg py-2 px-3 text-slate-200 outline-none focus:border-amber-500 cursor-pointer"
              >
                <option value="newest">Newest First</option>
                <option value="oldest">Oldest First</option>
                <option value="qty">Highest Quantity</option>
              </select>
            </div>
          </div>

          <div className="text-slate-400 shrink-0 text-right sm:text-left">
            Showing <strong className="text-white">{filteredQuotes.length}</strong> of{' '}
            <strong className="text-white">{quotes.length}</strong> RFQs
          </div>
        </section>

        {/* RFQs List (Card view on Mobile/Tablet, Full Table on Desktop) */}
        <section className="bg-[#1e293b] border border-slate-700/80 rounded-xl overflow-hidden">
          <div className="p-3.5 sm:p-4 border-b border-slate-700/80 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 text-xs">
            <h2 className="font-bold text-white text-sm">Submitted Request for Quotations (RFQs)</h2>
            <span className="text-slate-400">Synced live with Request_Quote database &amp; Admin Dashboard</span>
          </div>

          {loading ? (
            <div className="p-12 text-center text-slate-400 text-xs flex flex-col items-center gap-2">
              <RefreshCw size={24} className="animate-spin text-amber-400" />
              <span>Loading submitted RFQs…</span>
            </div>
          ) : filteredQuotes.length === 0 ? (
            <div className="p-10 sm:p-14 text-center text-slate-400 text-xs space-y-1.5">
              <FileText size={36} className="mx-auto text-slate-600 mb-2" />
              <p className="font-semibold text-slate-200 text-sm">No matching quote requests found</p>
              <p className="text-slate-400">
                {quotes.length === 0
                  ? 'Every RFQ submitted from the storefront Request a Quote page will appear here automatically.'
                  : 'Try clearing your search or changing the status filter.'}
              </p>
            </div>
          ) : (
            <>
              {/* Mobile & Tablet Card Layout (< lg) */}
              <div className="lg:hidden divide-y divide-slate-800">
                {filteredQuotes.map((quote, idx) => {
                  const safeThumb = getSafeImageUrl(quote.product?.image);
                  const safeMail = getSafeEmailHref(quote.email);
                  const safeTel = getSafePhoneHref(quote.phone);
                  return (
                    <article key={quote.quoteId || `rfq-card-${idx}`} className="p-3.5 sm:p-4 space-y-3 text-xs">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-mono font-bold text-amber-400 text-sm break-all">{quote.quoteId}</div>
                          <div className="text-[11px] text-slate-400 mt-0.5">{quote.date}</div>
                        </div>
                        <select
                          aria-label={`Status for ${quote.quoteId}`}
                          value={quote.status}
                          disabled={updatingId === quote.quoteId}
                          onChange={(e) => handleUpdateStatus(quote.quoteId, e.target.value)}
                          className={`rounded-md px-2.5 py-1 text-xs font-bold outline-none border cursor-pointer disabled:opacity-60 shrink-0 ${getStatusBadgeClasses(quote.status)}`}
                        >
                          {STATUS_OPTIONS.map(opt => (
                            <option key={opt} value={opt} className="bg-[#0f172a] text-slate-200">
                              {opt}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-[#0f172a]/70 border border-slate-800 rounded-lg p-3">
                        <div className="space-y-1 min-w-0">
                          <div className="font-bold text-white break-words">{quote.companyName || 'Private Enterprise'}</div>
                          <div className="text-slate-300 break-words">{quote.contactName}</div>
                          <div className="text-[11px] text-slate-400 flex items-center gap-1.5">
                            <Mail size={12} className="shrink-0" />
                            {safeMail ? (
                              <a href={safeMail} className="hover:text-amber-300 break-all">{quote.email}</a>
                            ) : (
                              <span className="break-all">{quote.email}</span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-400 flex items-center gap-1.5">
                            <Phone size={12} className="shrink-0" />
                            {safeTel ? (
                              <a href={safeTel} className="hover:text-amber-300 break-all">{quote.phone}</a>
                            ) : (
                              <span className="break-all">{quote.phone}</span>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-col justify-between gap-2 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-800 min-w-0">
                          <div className="flex items-start gap-2.5 min-w-0">
                            {safeThumb ? (
                              <img
                                src={safeThumb}
                                alt=""
                                className="w-11 h-11 object-contain rounded bg-slate-900 border border-slate-700 p-0.5 shrink-0"
                              />
                            ) : (
                              <div className="w-11 h-11 rounded bg-slate-900 border border-slate-700 flex items-center justify-center text-slate-500 shrink-0">
                                <Package size={16} />
                              </div>
                            )}
                            <div className="min-w-0">
                              <div className="font-semibold text-slate-200 line-clamp-2 break-words">
                                {quote.product?.name || 'General Hardware Request'}
                              </div>
                              <div className="text-[10px] text-slate-400 font-mono mt-0.5 break-all">
                                SKU: {quote.product?.sku || 'N/A'}
                              </div>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-300">
                            <span className="inline-flex items-center gap-1 min-w-0">
                              <MapPin size={12} className="text-slate-500 shrink-0" />
                              <span className="truncate">{quote.location || 'Not specified'}</span>
                            </span>
                            <span className="font-bold text-white shrink-0">
                              {quote.quantity} unit{Number(quote.quantity) === 1 ? '' : 's'}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setSelectedQuote(quote)}
                          className="flex-1 min-w-[110px] justify-center bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 px-3 py-2 rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer font-semibold"
                        >
                          <Eye size={14} /> View Details
                        </button>
                        <button
                          type="button"
                          onClick={() => downloadQuotationPDF(quote)}
                          className="bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 px-3 py-2 rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer font-semibold"
                          title="Download Quotation PDF"
                          aria-label={`Download PDF for ${quote.quoteId}`}
                        >
                          <Download size={14} />
                          <span>PDF</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setPendingDeleteId(quote.quoteId)}
                          className="bg-red-500/10 hover:bg-red-500/25 text-red-400 border border-red-500/30 px-3 py-2 rounded-lg flex items-center justify-center transition-colors cursor-pointer"
                          title="Delete RFQ"
                          aria-label={`Delete ${quote.quoteId}`}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>

              {/* Desktop Full Table Layout (lg+) */}
              <div className="hidden lg:block overflow-x-auto">
                <table className="w-full min-w-[920px] text-left text-xs text-slate-300">
                  <thead className="bg-[#0f172a] text-slate-400 font-semibold border-b border-slate-700">
                    <tr>
                      <th className="py-3 px-4">RFQ Ref #</th>
                      <th className="py-3 px-4">Client / Organization</th>
                      <th className="py-3 px-4">Requested Hardware</th>
                      <th className="py-3 px-4">Destination</th>
                      <th className="py-3 px-4">Quantity</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    {filteredQuotes.map((quote, idx) => {
                      const safeThumb = getSafeImageUrl(quote.product?.image);
                      const safeMail = getSafeEmailHref(quote.email);
                      const safeTel = getSafePhoneHref(quote.phone);
                      return (
                        <tr key={quote.quoteId || `rfq-${idx}`} className="hover:bg-slate-800/50 transition-colors align-top">
                          <td className="py-3 px-4 whitespace-nowrap">
                            <div className="font-mono font-bold text-amber-400">{quote.quoteId}</div>
                            <div className="text-[11px] text-slate-400 mt-0.5">{quote.date}</div>
                          </td>

                          <td className="py-3 px-4 min-w-[200px]">
                            <div className="font-bold text-white">{quote.companyName || 'Private Enterprise'}</div>
                            <div className="text-slate-300">{quote.contactName}</div>
                            <div className="text-[11px] text-slate-400 flex items-center gap-1 mt-0.5">
                              <Mail size={12} className="shrink-0" />
                              {safeMail ? (
                                <a href={safeMail} className="hover:text-amber-300 break-all">{quote.email}</a>
                              ) : (
                                <span className="break-all">{quote.email}</span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-400 flex items-center gap-1 mt-0.5">
                              <Phone size={12} className="shrink-0" />
                              {safeTel ? (
                                <a href={safeTel} className="hover:text-amber-300">{quote.phone}</a>
                              ) : (
                                <span>{quote.phone}</span>
                              )}
                            </div>
                          </td>

                          <td className="py-3 px-4 max-w-xs">
                            <div className="flex items-start gap-2.5">
                              {safeThumb ? (
                                <img
                                  src={safeThumb}
                                  alt=""
                                  className="w-10 h-10 object-contain rounded bg-slate-900 border border-slate-700 p-0.5 shrink-0"
                                />
                              ) : (
                                <div className="w-10 h-10 rounded bg-slate-900 border border-slate-700 flex items-center justify-center text-slate-500 shrink-0">
                                  <Package size={16} />
                                </div>
                              )}
                              <div className="min-w-0">
                                <div className="font-semibold text-slate-200 line-clamp-2">
                                  {quote.product?.name || 'General Hardware Request'}
                                </div>
                                <div className="text-[10px] text-slate-400 font-mono mt-0.5">
                                  SKU: {quote.product?.sku || 'N/A'}
                                </div>
                              </div>
                            </div>
                          </td>

                          <td className="py-3 px-4 text-slate-300 max-w-[160px]">
                            <div className="flex items-start gap-1">
                              <MapPin size={13} className="text-slate-500 shrink-0 mt-0.5" />
                              <span className="break-words">{quote.location || 'Not specified'}</span>
                            </div>
                          </td>

                          <td className="py-3 px-4 font-bold text-white whitespace-nowrap">
                            {quote.quantity} unit{Number(quote.quantity) === 1 ? '' : 's'}
                          </td>

                          <td className="py-3 px-4 whitespace-nowrap">
                            <select
                              aria-label={`Status for ${quote.quoteId}`}
                              value={quote.status}
                              disabled={updatingId === quote.quoteId}
                              onChange={(e) => handleUpdateStatus(quote.quoteId, e.target.value)}
                              className={`rounded-md px-2.5 py-1 text-xs font-bold outline-none border cursor-pointer disabled:opacity-60 ${getStatusBadgeClasses(quote.status)}`}
                            >
                              {STATUS_OPTIONS.map(opt => (
                                <option key={opt} value={opt} className="bg-[#0f172a] text-slate-200">
                                  {opt}
                                </option>
                              ))}
                            </select>
                          </td>

                          <td className="py-3 px-4 whitespace-nowrap">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => setSelectedQuote(quote)}
                                className="bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 px-2.5 py-1.5 rounded-lg flex items-center gap-1 transition-colors cursor-pointer font-semibold"
                                title="View full quote details"
                              >
                                <Eye size={13} /> Details
                              </button>
                              <button
                                type="button"
                                onClick={() => downloadQuotationPDF(quote)}
                                className="bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 p-1.5 rounded-lg flex items-center transition-colors cursor-pointer"
                                title="Download Quotation PDF"
                                aria-label={`Download PDF for ${quote.quoteId}`}
                              >
                                <Download size={14} />
                              </button>
                              <button
                                type="button"
                                onClick={() => setPendingDeleteId(quote.quoteId)}
                                className="bg-red-500/10 hover:bg-red-500/25 text-red-400 border border-red-500/30 p-1.5 rounded-lg flex items-center transition-colors cursor-pointer"
                                title="Delete RFQ"
                                aria-label={`Delete ${quote.quoteId}`}
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>
      </main>

      {/* Quote Details Modal */}
      {selectedQuote && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4 overflow-y-auto">
          <div className="bg-[#1e293b] border border-slate-700 rounded-2xl max-w-2xl w-full p-4 sm:p-6 text-slate-200 text-xs shadow-2xl my-auto max-h-[92vh] flex flex-col">
            <div className="flex items-start justify-between border-b border-slate-700 pb-3 gap-3 shrink-0">
              <div className="min-w-0">
                <span className="text-amber-400 font-mono font-bold text-xs sm:text-sm break-all">
                  {selectedQuote.quoteId}
                </span>
                <h3 className="text-base sm:text-lg font-bold text-white mt-0.5">
                  RFQ Quotation Details
                </h3>
                <span className="text-slate-400 text-[11px] block mt-0.5">
                  Submitted on {selectedQuote.date || 'Recent'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSelectedQuote(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer shrink-0"
                aria-label="Close modal"
              >
                <X size={20} />
              </button>
            </div>

            <div className="overflow-y-auto py-4 space-y-4 pr-1">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-[#0f172a] p-4 rounded-xl border border-slate-800">
                <div className="space-y-1.5 min-w-0">
                  <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">
                    Client Contact
                  </span>
                  <div className="font-bold text-white text-sm flex items-center gap-1.5">
                    <Building size={14} className="text-amber-400 shrink-0" />
                    <span className="truncate">{selectedQuote.companyName || 'Private Enterprise'}</span>
                  </div>
                  <div className="text-slate-300 font-medium">{selectedQuote.contactName}</div>
                  <div className="flex items-center gap-1.5 text-slate-300 break-all">
                    <Mail size={13} className="shrink-0 text-slate-500" />
                    {getSafeEmailHref(selectedQuote.email) ? (
                      <a href={getSafeEmailHref(selectedQuote.email)} className="hover:text-amber-300 underline">
                        {selectedQuote.email}
                      </a>
                    ) : (
                      <span>{selectedQuote.email}</span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 text-slate-300 break-all">
                    <Phone size={13} className="shrink-0 text-slate-500" />
                    {getSafePhoneHref(selectedQuote.phone) ? (
                      <a href={getSafePhoneHref(selectedQuote.phone)} className="hover:text-amber-300">
                        {selectedQuote.phone}
                      </a>
                    ) : (
                      <span>{selectedQuote.phone}</span>
                    )}
                  </div>
                </div>

                <div className="space-y-1.5 min-w-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-800">
                  <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">
                    Project Logistics
                  </span>
                  <div className="flex items-center gap-1.5 text-slate-300">
                    <MapPin size={13} className="text-amber-400 shrink-0" />
                    <span>{selectedQuote.location || 'Not specified'}</span>
                  </div>
                  {selectedQuote.projectTimeline && (
                    <div className="flex items-center gap-1.5 text-slate-300">
                      <Calendar size={13} className="text-amber-400 shrink-0" />
                      <span>Timeline: {selectedQuote.projectTimeline}</span>
                    </div>
                  )}
                  <div className="flex items-center gap-1.5 text-slate-300">
                    <DollarSign size={13} className="text-amber-400 shrink-0" />
                    <span>Preferred Currency: {selectedQuote.currency || 'USD'}</span>
                  </div>
                </div>
              </div>

              <div className="bg-[#0f172a] p-4 rounded-xl border border-slate-800 space-y-2.5">
                <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">
                  Hardware Specification
                </span>
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    {getSafeImageUrl(selectedQuote.product?.image) ? (
                      <img
                        src={getSafeImageUrl(selectedQuote.product?.image)!}
                        alt=""
                        className="w-16 h-16 object-contain rounded-lg bg-slate-900 border border-slate-700 p-1 shrink-0"
                      />
                    ) : (
                      <div className="w-16 h-16 rounded-lg bg-slate-900 border border-slate-700 flex items-center justify-center text-slate-500 shrink-0">
                        <Package size={24} />
                      </div>
                    )}
                    <div className="min-w-0">
                      <h4 className="font-bold text-white text-sm break-words">
                        {selectedQuote.product?.name || 'General Hardware Request'}
                      </h4>
                      <div className="text-slate-400 mt-0.5">
                        Brand: <strong className="text-slate-200">{selectedQuote.product?.brand || 'Enterprise Grade'}</strong>
                      </div>
                      <div className="font-mono text-amber-400 font-bold mt-0.5">
                        SKU: {selectedQuote.product?.sku || 'N/A'}
                      </div>
                    </div>
                  </div>
                  <div className="w-full sm:w-auto bg-slate-800/80 px-3 py-2 rounded-lg flex sm:flex-col justify-between sm:items-end items-center shrink-0 border border-slate-700/60">
                    <span className="text-[11px] text-slate-400 block">Requested Quantity</span>
                    <span className="text-base sm:text-lg font-extrabold text-white">
                      {selectedQuote.quantity} unit{Number(selectedQuote.quantity) === 1 ? '' : 's'}
                    </span>
                  </div>
                </div>
              </div>

              {selectedQuote.notes && (
                <div className="bg-[#0f172a] p-3.5 sm:p-4 rounded-xl border border-slate-800 space-y-1">
                  <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">
                    Client Technical Notes &amp; Scope
                  </span>
                  <p className="text-slate-200 leading-relaxed whitespace-pre-wrap break-words text-xs">
                    {selectedQuote.notes}
                  </p>
                </div>
              )}
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-3 border-t border-slate-700 shrink-0">
              <div className="flex items-center justify-between sm:justify-start gap-2">
                <span className="text-slate-400 text-xs shrink-0">Status:</span>
                <select
                  value={selectedQuote.status}
                  disabled={updatingId === selectedQuote.quoteId}
                  onChange={(e) => handleUpdateStatus(selectedQuote.quoteId, e.target.value)}
                  className={`flex-1 sm:flex-initial rounded-lg px-2.5 py-1.5 text-xs font-bold outline-none border cursor-pointer ${getStatusBadgeClasses(selectedQuote.status)}`}
                >
                  {STATUS_OPTIONS.map(opt => (
                    <option key={opt} value={opt} className="bg-[#0f172a] text-slate-200">
                      {opt}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-2 justify-end">
                <button
                  type="button"
                  onClick={() => setPendingDeleteId(selectedQuote.quoteId)}
                  className="bg-red-500/10 hover:bg-red-500/25 text-red-400 border border-red-500/30 px-3 py-1.5 rounded-lg flex items-center justify-center gap-1.5 cursor-pointer text-xs"
                >
                  <Trash2 size={14} /> Delete
                </button>
                <button
                  type="button"
                  onClick={() => downloadQuotationPDF(selectedQuote)}
                  className="bg-slate-800 hover:bg-slate-700 text-slate-200 px-3 py-1.5 rounded-lg border border-slate-700 flex items-center justify-center gap-1.5 cursor-pointer text-xs font-semibold"
                >
                  <Download size={14} /> Download PDF
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedQuote(null)}
                  className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold px-4 py-1.5 rounded-lg cursor-pointer text-xs"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* In-App Delete Confirmation Modal */}
      {pendingDeleteId && (
        <div className="fixed inset-0 z-[60] bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[#1e293b] border border-slate-700 rounded-xl max-w-sm w-full p-4 sm:p-5 space-y-4 shadow-2xl text-xs">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-red-500/15 border border-red-500/30 flex items-center justify-center text-red-400 shrink-0">
                <XCircle size={20} />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-white">Delete RFQ Request?</h3>
                <p className="text-slate-400 mt-1 leading-relaxed break-words">
                  Are you sure you want to permanently remove <strong className="text-amber-400 font-mono">{pendingDeleteId}</strong> from the database, Admin Dashboard, and Quote Portal?
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPendingDeleteId(null)}
                disabled={Boolean(deletingId)}
                className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleConfirmDelete(pendingDeleteId)}
                disabled={Boolean(deletingId)}
                className="px-3.5 py-2 rounded-lg bg-red-600 hover:bg-red-500 text-white font-bold cursor-pointer disabled:opacity-60"
              >
                {deletingId ? 'Deleting...' : 'Delete Permanently'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
