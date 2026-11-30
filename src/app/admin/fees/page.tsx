"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { formatCurrency, formatDate } from "@/lib/utils";
import FileUpload from "@/components/FileUpload";
import StudentFeeAccount from "@/components/StudentFeeAccount";
import FeeImportModal from "@/components/FeeImportModal";
import TransactionImportModal from "@/components/TransactionImportModal";
import YearlyFeeLedgerManager from "@/components/YearlyFeeLedgerManager";
import { useDebouncedValue } from "@/lib/use-debounced-value";

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

export default function FeeManagementPage() {
  const [view, setView] = useState<"ledger" | "student" | "yearlyLedger">("ledger");
  const [initialStudentId, setInitialStudentId] = useState("");
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [selectedClass, setSelectedClass] = useState("all");
  const [selectedStatus, setSelectedStatus] = useState("all");
  const [selectedMonth, setSelectedMonth] = useState("all");

  // Payment modal state
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [selectedChallan, setSelectedChallan] = useState<any>(null);
  const [payAmount, setPayAmount] = useState("");
  const [payMethod, setPayMethod] = useState("Bank Deposit");
  const [payReceiptUrl, setPayReceiptUrl] = useState("");
  const [payLoading, setPayLoading] = useState(false);
  const [payError, setPayError] = useState("");
  const [loadError, setLoadError] = useState("");
  // The ledger is paged on the server (50 rows per request); "Load more" appends the next page.
  const [loadingMore, setLoadingMore] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [transactionImportOpen, setTransactionImportOpen] = useState(false);

  // Challan edit/void modal state
  const [editChallan, setEditChallan] = useState<any>(null);
  const [editChallanForm, setEditChallanForm] = useState({ tuitionFee: "", admissionFee: "", examFee: "", otherFee: "", discount: "", dueDate: "" });
  const [editChallanError, setEditChallanError] = useState("");
  const [editChallanSaving, setEditChallanSaving] = useState(false);
  const [voidChallan, setVoidChallan] = useState<any>(null);
  const [voidChallanReason, setVoidChallanReason] = useState("");
  const [voidChallanError, setVoidChallanError] = useState("");
  const [voidChallanSaving, setVoidChallanSaving] = useState(false);

  // Safe Delete & Bulk Delete state
  const [deleteChallan, setDeleteChallan] = useState<any>(null);
  const [deleteChallanReason, setDeleteChallanReason] = useState("");
  const [deleteChallanError, setDeleteChallanError] = useState("");
  const [deleteChallanSaving, setDeleteChallanSaving] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [bulkDeleteReason, setBulkDeleteReason] = useState("");
  const [bulkDeleteError, setBulkDeleteError] = useState("");
  const [bulkDeleteSaving, setBulkDeleteSaving] = useState(false);
  const [deleteSuccessMessage, setDeleteSuccessMessage] = useState("");
  // One request per typed query, not one per keystroke.
  const debouncedSearch = useDebouncedValue(search.trim(), 400);

  // Deep link from a student's dossier: /admin/fees?studentId=... opens that student's account.
  useEffect(() => {
    const sid = new URLSearchParams(window.location.search).get("studentId");
    if (sid) {
      setInitialStudentId(sid);
      setView("student");
    }
  }, []);

  const fetchFees = async (cursor?: string) => {
    try {
      const params = new URLSearchParams();
      if (debouncedSearch) params.append("search", debouncedSearch);
      if (selectedClass !== "all") params.append("classId", selectedClass);
      if (selectedStatus !== "all") params.append("status", selectedStatus);
      if (selectedMonth !== "all") params.append("month", selectedMonth);
      if (cursor) params.append("cursor", cursor);

      const res = await fetch(`/api/fees?${params.toString()}`, { cache: "no-store" });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.success) {
        setData((prev: any) =>
          cursor && prev ? { ...json, challans: [...(prev.challans || []), ...(json.challans || [])] } : json
        );
        setLoadError("");
      } else {
        setLoadError(json.error || "Failed to load fee records.");
      }
    } catch (err) {
      console.error(err);
      setLoadError("Failed to load fee records. Please check your connection.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchFees();
  }, [debouncedSearch, selectedClass, selectedStatus, selectedMonth]);

  const loadMore = async () => {
    if (!data?.nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      await fetchFees(data.nextCursor);
    } finally {
      setLoadingMore(false);
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedChallan || !payAmount) return;
    setPayLoading(true);
    setPayError("");

    try {
      const res = await fetch("/api/fees", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          challanId: selectedChallan.id,
          amount: Number(payAmount),
          paymentMethod: payMethod,
          receiptUrl: payReceiptUrl || undefined,
        }),
      });

      if (res.ok) {
        setPaymentModalOpen(false);
        setPayReceiptUrl("");
        fetchFees();
      } else {
        // Failures (re-authentication required, amount over balance, ...) were silently ignored,
        // so the modal closed nothing and the ledger looked like the payment had been recorded.
        const json = await res.json().catch(() => ({}));
        setPayError(json.error || "Failed to record the payment.");
      }
    } catch (err) {
      console.error(err);
      setPayError("Failed to record the payment. Please check your connection.");
    } finally {
      setPayLoading(false);
    }
  };

  const openEditChallan = (ch: any) => {
    setEditChallan(ch);
    setEditChallanForm({
      tuitionFee: String(ch.tuitionFee ?? 0),
      admissionFee: String(ch.admissionFee ?? 0),
      examFee: String(ch.examFee ?? 0),
      otherFee: String(ch.otherFee ?? 0),
      discount: String(ch.discount ?? 0),
      dueDate: ch.dueDate,
    });
    setEditChallanError("");
  };

  const saveEditChallan = async () => {
    if (!editChallan) return;
    setEditChallanError("");
    const nums = {
      tuitionFee: Number(editChallanForm.tuitionFee),
      admissionFee: Number(editChallanForm.admissionFee),
      examFee: Number(editChallanForm.examFee),
      otherFee: Number(editChallanForm.otherFee),
      discount: Number(editChallanForm.discount),
    };
    if (Object.values(nums).some((n) => !Number.isFinite(n) || n < 0)) {
      setEditChallanError("Every fee field must be a non-negative number.");
      return;
    }
    const newTotal = Math.max(0, nums.tuitionFee + nums.admissionFee + nums.examFee + nums.otherFee - nums.discount);
    if (newTotal < editChallan.paidAmount) {
      setEditChallanError(`This would set the billed total (Rs. ${newTotal}) below the amount already paid (Rs. ${editChallan.paidAmount}).`);
      return;
    }
    setEditChallanSaving(true);
    try {
      const res = await fetch(`/api/fees/challans/${editChallan.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...nums, dueDate: editChallanForm.dueDate }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        setEditChallanError(json.error || "Could not save the change.");
        return;
      }
      setEditChallan(null);
      await fetchFees();
    } catch {
      setEditChallanError("Could not save the change. Check your connection and try again.");
    } finally {
      setEditChallanSaving(false);
    }
  };

  const confirmVoidChallan = async () => {
    if (!voidChallan) return;
    setVoidChallanError("");
    if (!voidChallanReason.trim()) {
      setVoidChallanError("A reason is required.");
      return;
    }
    setVoidChallanSaving(true);
    try {
      const res = await fetch(`/api/fees/challans/${voidChallan.id}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: voidChallanReason.trim() }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        setVoidChallanError(json.error || "Could not void the challan.");
        return;
      }
      setVoidChallan(null);
      setVoidChallanReason("");
      await fetchFees();
    } catch {
      setVoidChallanError("Could not void the challan. Check your connection and try again.");
    } finally {
      setVoidChallanSaving(false);
    }
  };

  const toggleSelectRow = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (challans.length === 0) return;
    const allSelected = challans.every((ch: any) => selectedIds.has(ch.id));
    if (allSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(challans.map((ch: any) => ch.id)));
    }
  };

  const confirmDeleteChallan = async () => {
    if (!deleteChallan) return;
    setDeleteChallanError("");
    setDeleteChallanSaving(true);
    try {
      const res = await fetch("/api/fees/challans/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          challanIds: [deleteChallan.id],
          reason: deleteChallanReason.trim() || undefined,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        setDeleteChallanError(json.error || "Could not delete the fee entry.");
        return;
      }
      setDeleteChallan(null);
      setDeleteChallanReason("");
      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.delete(deleteChallan.id);
        return next;
      });
      setDeleteSuccessMessage(`Deleted fee entry ${deleteChallan.challanNumber} for ${deleteChallan.studentName}.`);
      setTimeout(() => setDeleteSuccessMessage(""), 5000);
      await fetchFees();
    } catch {
      setDeleteChallanError("Could not delete the fee entry. Check your connection and try again.");
    } finally {
      setDeleteChallanSaving(false);
    }
  };

  const confirmBulkDeleteChallans = async () => {
    if (selectedIds.size === 0) return;
    setBulkDeleteError("");
    setBulkDeleteSaving(true);
    try {
      const res = await fetch("/api/fees/challans/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          challanIds: Array.from(selectedIds),
          reason: bulkDeleteReason.trim() || undefined,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        setBulkDeleteError(json.error || "Could not delete the selected fee entries.");
        return;
      }
      setBulkDeleteOpen(false);
      setBulkDeleteReason("");
      setSelectedIds(new Set());
      const blockedCount = Array.isArray(json.blocked) ? json.blocked.length : 0;
      setDeleteSuccessMessage(
        `Deleted ${json.deletedCount} fee ${json.deletedCount === 1 ? "entry" : "entries"} (Rs. ${(json.totalExpectedRemoved || 0).toLocaleString()}).` +
          (blockedCount > 0 ? ` ${blockedCount} entry/entries with active payments were skipped.` : "")
      );
      setTimeout(() => setDeleteSuccessMessage(""), 6000);
      await fetchFees();
    } catch {
      setBulkDeleteError("Could not delete the selected fee entries. Check your connection and try again.");
    } finally {
      setBulkDeleteSaving(false);
    }
  };

  const stats = data?.stats || {
    totalExpected: 0,
    totalCollected: 0,
    totalOutstanding: 0,
    paidCount: 0,
    unpaidCount: 0,
    partialCount: 0,
    totalChallans: 0,
  };

  const challans = data?.challans || [];
  const classes = data?.classes || [];

  return (
    <div className="flex flex-col w-full gap-space-lg">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="font-headline-lg text-2xl font-bold text-on-surface">
              Fee Challans & Collection Ledger
            </h1>
            <span className="px-2.5 py-0.5 rounded-full bg-secondary/10 text-secondary font-label-sm text-xs font-bold">
              {stats.totalChallans} Records
            </span>
          </div>
          <p className="font-body-md text-xs text-on-surface-variant mt-0.5">
            Process bank challans, record counter collections, and monitor class-wise receivables.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <Link
            href="/admin/fees/dashboard"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-surface-container hover:bg-surface-container-high text-on-surface font-label-md text-xs font-semibold shadow-sm transition-all"
          >
            <span className="material-symbols-outlined text-[18px]">monitoring</span>
            <span>Dashboard</span>
          </Link>
          <Link
            href="/admin/fees/vouchers"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-surface-container hover:bg-surface-container-high text-on-surface font-label-md text-xs font-semibold shadow-sm transition-all"
          >
            <span className="material-symbols-outlined text-[18px]">receipt</span>
            <span>Voucher Management</span>
          </Link>
          <Link
            href="/print/challans"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-surface-container hover:bg-surface-container-high text-on-surface font-label-md text-xs font-semibold shadow-sm transition-all"
          >
            <span className="material-symbols-outlined text-[18px]">print</span>
            <span>Print Vouchers</span>
          </Link>
          <button
            onClick={() => setTransactionImportOpen(true)}
            title="Upload daily transactions (fees received, annual amounts, other expenses) — updates existing student accounts, never defines a student's yearly fee structure."
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-primary text-on-primary hover:bg-primary/90 font-label-md text-xs font-semibold shadow-sm transition-all"
          >
            <span className="material-symbols-outlined text-[18px]">upload_file</span>
            <span>Daily Import</span>
          </button>
          <button
            onClick={() => setImportOpen(true)}
            title="Legacy: import specific month-by-month fee challans one row per student per month. For defining a student's whole-year fee structure in one step, use the Yearly Import tab instead."
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-surface-container hover:bg-surface-container-high text-on-surface font-label-md text-xs font-semibold shadow-sm transition-all"
          >
            <span className="material-symbols-outlined text-[18px]">upload_file</span>
            <span>Import Fees (Legacy, per-month)</span>
          </button>
          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-surface-container hover:bg-surface-container-high text-on-surface font-label-md text-xs font-semibold shadow-sm transition-all"
          >
            <span className="material-symbols-outlined text-[18px]">print</span>
            <span>Print Fee Ledger</span>
          </button>
        </div>
      </div>

      {importOpen && (
        <FeeImportModal onClose={() => setImportOpen(false)} onImported={() => fetchFees()} />
      )}
      {transactionImportOpen && (
        <TransactionImportModal onClose={() => setTransactionImportOpen(false)} onImported={() => fetchFees()} />
      )}

      <div className="border-b border-surface-container-high/60 flex space-x-2 sm:space-x-4 overflow-x-auto no-print">
        {[
          { key: "ledger", label: "Challan Ledger", icon: "receipt_long" },
          { key: "student", label: "Student Fee Account (12 Months)", icon: "calendar_month" },
          { key: "yearlyLedger", label: "Yearly Import", icon: "table_chart" },
        ].map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setView(tab.key as "ledger" | "student" | "yearlyLedger")}
            className={`flex items-center gap-1.5 py-3 px-3 text-xs sm:text-sm font-semibold border-b-2 transition-all whitespace-nowrap ${
              view === tab.key ? "border-secondary text-secondary font-bold" : "border-transparent text-on-surface-variant hover:text-on-surface"
            }`}
          >
            <span className="material-symbols-outlined text-[18px]">{tab.icon}</span>
            <span>{tab.label}</span>
          </button>
        ))}
      </div>

      {view === "student" && <StudentFeeAccount classes={classes} initialStudentId={initialStudentId} />}
      {view === "yearlyLedger" && <YearlyFeeLedgerManager classes={classes} />}

      {view === "ledger" && loadError && (
        <div role="alert" className="p-3 rounded-lg bg-error-container text-on-error-container text-xs font-bold flex items-center gap-2">
          <span className="material-symbols-outlined text-[18px]">error</span>
          <span>{loadError}</span>
        </div>
      )}

      {view === "ledger" && (<>
      {/* 3 Metric Overview Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-4 rounded-xl bg-surface-container-lowest shadow-sm border border-surface-container-high/40 flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">
              Total Expected
            </span>
            <div className="text-xl sm:text-2xl font-bold text-on-surface mt-0.5">
              {formatCurrency(stats.totalExpected)}
            </div>
            <span className="text-[10px] text-on-surface-variant">Active Challans</span>
          </div>
          <div className="w-10 h-10 rounded-lg bg-surface-container text-secondary flex items-center justify-center">
            <span className="material-symbols-outlined text-[22px]">account_balance_wallet</span>
          </div>
        </div>

        <div className="p-4 rounded-xl bg-surface-container-lowest shadow-sm border border-surface-container-high/40 flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">
              Total Collected
            </span>
            <div className="text-xl sm:text-2xl font-bold text-on-tertiary-container mt-0.5">
              {formatCurrency(stats.totalCollected)}
            </div>
            <span className="text-[10px] text-on-tertiary-container font-semibold">
              {stats.paidCount} Fully Paid • {stats.partialCount} Partial
            </span>
          </div>
          <div className="w-10 h-10 rounded-lg bg-tertiary-container/10 text-on-tertiary-container flex items-center justify-center">
            <span className="material-symbols-outlined text-[22px]">paid</span>
          </div>
        </div>

        <div className="p-4 rounded-xl bg-surface-container-lowest shadow-sm border border-surface-container-high/40 flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">
              Outstanding Dues
            </span>
            <div className="text-xl sm:text-2xl font-bold text-error mt-0.5">
              {formatCurrency(stats.totalOutstanding)}
            </div>
            <span className="text-[10px] text-error font-semibold">{stats.unpaidCount} Pending Challans</span>
          </div>
          <div className="w-10 h-10 rounded-lg bg-error-container/40 text-error flex items-center justify-center">
            <span className="material-symbols-outlined text-[22px]">pending_actions</span>
          </div>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="p-4 rounded-xl bg-surface-container-lowest shadow-sm border border-surface-container-high/40 flex flex-col md:flex-row md:items-center justify-between gap-3 no-print">
        <div className="relative flex-1 max-w-md">
          <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant text-[18px]">
            search
          </span>
          <input
            type="search"
            aria-label="Search fee challans"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by student, admission #, challan #..."
            className="w-full h-9 pl-9 pr-4 rounded-lg bg-surface-container-low font-body-md text-xs text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:bg-surface-container-lowest focus:ring-2 focus:ring-secondary/20 transition-all border border-transparent focus:border-outline-variant/50"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedClass}
            onChange={(e) => setSelectedClass(e.target.value)}
            className="h-9 px-3 rounded-lg bg-surface-container-low text-xs font-medium text-on-surface border border-outline-variant/40"
          >
            <option value="all">All Classes</option>
            {classes.map((c: any) => (
              <option key={c.id} value={c.id}>
                {c.name}-{c.section}
              </option>
            ))}
          </select>

          <select
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            className="h-9 px-3 rounded-lg bg-surface-container-low text-xs font-medium text-on-surface border border-outline-variant/40"
          >
            <option value="all">All Months</option>
            {MONTHS.map((m) => (
              <option key={m} value={m}>{m}</option>
            ))}
          </select>

          <select
            value={selectedStatus}
            onChange={(e) => setSelectedStatus(e.target.value)}
            className="h-9 px-3 rounded-lg bg-surface-container-low text-xs font-medium text-on-surface border border-outline-variant/40"
          >
            <option value="all">All Statuses</option>
            <option value="PAID">Paid</option>
            <option value="PARTIAL">Partial</option>
            <option value="UNPAID">Unpaid</option>
          </select>
        </div>
      </div>

      {/* Bulk Selection / Delete Feedback Bar */}
      {deleteSuccessMessage && (
        <div className="p-3 rounded-lg bg-tertiary-container/10 border border-on-tertiary-container/30 text-on-tertiary-container text-xs font-bold flex items-center gap-2 no-print">
          <span className="material-symbols-outlined text-[18px]">check_circle</span>
          <span>{deleteSuccessMessage}</span>
        </div>
      )}

      {selectedIds.size > 0 && (
        <div className="p-3 rounded-xl bg-error-container/20 border border-error/30 flex flex-wrap items-center justify-between gap-3 no-print">
          <div className="text-xs font-semibold text-on-surface">
            <strong>{selectedIds.size}</strong> fee {selectedIds.size === 1 ? "entry" : "entries"} selected &nbsp;|&nbsp;
            Total Expected:{" "}
            <strong>
              {formatCurrency(
                challans
                  .filter((c: any) => selectedIds.has(c.id))
                  .reduce((sum: number, c: any) => sum + (Number(c.totalExpected) || 0), 0)
              )}
            </strong>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSelectedIds(new Set())}
              className="px-3 py-1.5 rounded-lg bg-surface-container text-on-surface text-xs font-semibold hover:bg-surface-container-high"
            >
              Clear Selection
            </button>
            <button
              type="button"
              onClick={() => { setBulkDeleteError(""); setBulkDeleteReason(""); setBulkDeleteOpen(true); }}
              className="px-4 py-1.5 rounded-lg bg-error text-on-error text-xs font-semibold hover:bg-error/90 flex items-center gap-1"
            >
              <span className="material-symbols-outlined text-[16px]">delete</span>
              Delete Selected ({selectedIds.size})
            </button>
          </div>
        </div>
      )}

      {/* Challans Table */}
      <div className="bg-surface-container-lowest rounded-xl shadow-sm border border-surface-container-high/40 overflow-hidden">
        {loading ? (
          <div className="p-12 flex flex-col items-center justify-center space-y-3">
            <div className="w-8 h-8 border-3 border-secondary border-t-transparent rounded-full animate-spin"></div>
            <p className="text-xs text-on-surface-variant">Loading fee ledger...</p>
          </div>
        ) : challans.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <span className="material-symbols-outlined text-4xl text-outline-variant">receipt_long</span>
            <p className="text-sm font-semibold text-on-surface">No fee records found</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-surface-container-low text-on-surface-variant font-label-sm text-[11px] uppercase tracking-wider border-b border-surface-container-high/40">
                  <th className="py-3 px-3 no-print w-8">
                    <input
                      type="checkbox"
                      aria-label="Select all fee entries on this page"
                      checked={challans.length > 0 && challans.every((ch: any) => selectedIds.has(ch.id))}
                      onChange={toggleSelectAll}
                      className="rounded border-outline-variant"
                    />
                  </th>
                  <th className="py-3 px-4 font-bold">Challan #</th>
                  <th className="py-3 px-4 font-bold">Student</th>
                  <th className="py-3 px-4 font-bold">Class</th>
                  <th className="py-3 px-4 font-bold">Month / Term</th>
                  <th className="py-3 px-4 font-bold">Due Date</th>
                  <th className="py-3 px-4 font-bold">Expected</th>
                  <th className="py-3 px-4 font-bold">Paid</th>
                  <th className="py-3 px-4 font-bold">Balance</th>
                  <th className="py-3 px-4 font-bold">Status</th>
                  <th className="py-3 px-4 font-bold text-right no-print">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-container-low">
                {challans.map((ch: any) => (
                  <tr key={ch.id} className="hover:bg-surface-container-low/40 transition-colors">
                    <td className="py-3 px-3 no-print">
                      <input
                        type="checkbox"
                        aria-label={`Select challan ${ch.challanNumber}`}
                        checked={selectedIds.has(ch.id)}
                        onChange={() => toggleSelectRow(ch.id)}
                        className="rounded border-outline-variant"
                      />
                    </td>
                    <td className="py-3 px-4 font-mono font-bold text-on-surface">{ch.challanNumber}</td>
                    <td className="py-3 px-4 font-bold text-on-surface">
                      <div>{ch.studentName}</div>
                      <span className="text-[10px] text-on-surface-variant font-mono font-normal">
                        {ch.admissionNumber}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <span className="px-2 py-0.5 rounded bg-surface-container font-semibold text-on-surface">
                        {ch.className}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-medium">{ch.month} {ch.year}</td>
                    <td className="py-3 px-4 text-on-surface-variant">{formatDate(ch.dueDate)}</td>
                    <td className="py-3 px-4 font-semibold">{formatCurrency(ch.totalExpected)}</td>
                    <td className="py-3 px-4 font-bold text-on-tertiary-container">{formatCurrency(ch.paidAmount)}</td>
                    <td className="py-3 px-4 font-bold text-error">
                      {ch.balance > 0 ? formatCurrency(ch.balance) : "—"}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          ch.status === "PAID"
                            ? "bg-tertiary-container/10 text-on-tertiary-container"
                            : ch.status === "PARTIAL"
                            ? "bg-amber-100 text-amber-800"
                            : ch.status === "VOID"
                            ? "bg-surface-container-high text-on-surface-variant"
                            : "bg-error-container text-on-error-container"
                        }`}
                      >
                        {ch.status}
                      </span>
                      {ch.status === "VOID" && ch.voidReason && (
                        <p className="text-[10px] text-on-surface-variant mt-0.5">{ch.voidReason}</p>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right no-print whitespace-nowrap space-x-2">
                      {ch.receiptUrl && (
                        <a
                          href={ch.receiptUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-primary font-semibold text-[11px] inline-flex items-center gap-0.5 hover:underline mr-1"
                          title="View Uploaded Receipt / Slip"
                        >
                          <span className="material-symbols-outlined text-[14px]">receipt_long</span>
                          Slip
                        </a>
                      )}
                      <a href={`/print/challan/${ch.id}`} className="text-secondary font-semibold text-[11px]">
                        Print
                      </a>
                      {ch.status !== "PAID" && ch.status !== "VOID" ? (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedChallan(ch);
                            setPayAmount(ch.balance.toString());
                            setPayReceiptUrl(ch.receiptUrl || "");
                            setPayError("");
                            setPaymentModalOpen(true);
                          }}
                          className="px-2.5 py-1 rounded bg-secondary text-on-secondary font-semibold text-[11px] hover:bg-secondary/90 shadow-sm transition-all"
                        >
                          Collect
                        </button>
                      ) : ch.status === "PAID" ? (
                        <span className="text-[10px] text-on-tertiary-container font-semibold">Settled</span>
                      ) : null}
                      {ch.status !== "VOID" && (
                        <button type="button" onClick={() => openEditChallan(ch)} className="text-secondary font-semibold text-[11px] hover:underline">
                          Edit
                        </button>
                      )}
                      {ch.status !== "VOID" && ch.paidAmount === 0 && (
                        <button type="button" onClick={() => { setVoidChallan(ch); setVoidChallanReason(""); setVoidChallanError(""); }} className="text-amber-700 font-semibold text-[11px] hover:underline">
                          Void
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => { setDeleteChallan(ch); setDeleteChallanReason(""); setDeleteChallanError(""); }}
                        className="text-error font-semibold text-[11px] hover:underline"
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data?.searchTruncated && (
          <p className="px-4 py-3 text-xs text-on-surface-variant border-t border-outline-variant">
            Many students match this search — showing challans of the first 50. Type more of the name or admission number to narrow it down.
          </p>
        )}
        {data?.hasMore && (
          <div className="flex justify-center px-4 py-3 border-t border-outline-variant">
            <button
              type="button"
              onClick={loadMore}
              disabled={loadingMore}
              className="px-4 py-2 rounded-lg bg-surface-container text-xs font-semibold disabled:opacity-60"
            >
              {loadingMore ? "Loading..." : `Load more (showing ${challans.length} of ${stats.totalChallans})`}
            </button>
          </div>
        )}
      </div>

      </>)}

      {/* Payment Recording Modal */}
      {paymentModalOpen && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4 overflow-y-auto">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="record-fee-collection-heading"
            className="bg-surface-container-lowest rounded-xl max-w-md w-full p-5 shadow-2xl border border-surface-container-high space-y-4 max-h-[90vh] overflow-y-auto my-8"
          >
            <div className="flex items-center justify-between border-b border-surface-container-low pb-2">
              <h3 id="record-fee-collection-heading" className="font-headline-md text-sm font-bold text-on-surface">Record Fee Collection</h3>
              <button
                onClick={() => setPaymentModalOpen(false)}
                className="text-on-surface-variant hover:text-on-surface"
              >
                <span className="material-symbols-outlined text-[20px]">close</span>
              </button>
            </div>

            <form onSubmit={handleRecordPayment} className="space-y-3 text-xs">
              {payError && (
                <div role="alert" className="p-2.5 rounded bg-error-container text-on-error-container">{payError}</div>
              )}
              <div>
                <label htmlFor="fees-student-1" className="block font-semibold text-on-surface mb-1">Student</label>
                <input id="fees-student-1"
                  type="text"
                  disabled
                  value={`${selectedChallan?.studentName} (${selectedChallan?.admissionNumber})`}
                  className="w-full h-8 px-3 rounded bg-surface-container-low text-on-surface font-semibold"
                />
              </div>

              <div>
                <label htmlFor="fees-challan-reference-2" className="block font-semibold text-on-surface mb-1">Challan Reference</label>
                <input id="fees-challan-reference-2"
                  type="text"
                  disabled
                  value={selectedChallan?.challanNumber}
                  className="w-full h-8 px-3 rounded bg-surface-container-low text-on-surface font-mono"
                />
              </div>

              <div>
                <label htmlFor="fees-amount-to-collect-pkr-3" className="block font-semibold text-on-surface mb-1">Amount to Collect (PKR) *</label>
                <input id="fees-amount-to-collect-pkr-3"
                  type="number"
                  required
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  className="w-full h-8 px-3 rounded bg-surface-container-low text-on-surface border border-outline-variant/40 font-bold"
                />
              </div>

              <div>
                <label htmlFor="fees-payment-method-4" className="block font-semibold text-on-surface mb-1">Payment Method</label>
                <select id="fees-payment-method-4"
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value)}
                  className="w-full h-8 px-3 rounded bg-surface-container-low text-on-surface border border-outline-variant/40"
                >
                  <option value="Bank Deposit">Bank Deposit / ABL Challan</option>
                  <option value="Cash Counter">Cash Collection Counter</option>
                  <option value="Online Raast">Online / Raast Transfer</option>
                </select>
              </div>

              <div>
                <label className="block font-semibold text-on-surface mb-1">Payment Slip / Receipt (Optional)</label>
                <FileUpload
                  folder="fee-receipts"
                  value={payReceiptUrl}
                  onChange={(url) => setPayReceiptUrl(url)}
                  accept="image/*,application/pdf"
                  previewType="file"
                  helperText="Upload paid bank receipt, Raast screenshot, or slip (Max 10MB)"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-surface-container-low">
                <button
                  type="button"
                  onClick={() => setPaymentModalOpen(false)}
                  className="px-3 py-1.5 rounded bg-surface-container text-on-surface font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={payLoading}
                  className="px-4 py-1.5 rounded bg-secondary text-on-secondary font-semibold hover:bg-secondary/90 disabled:opacity-50"
                >
                  {payLoading ? "Processing..." : "Confirm & Issue Receipt"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {editChallan && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4 overflow-y-auto">
          <div role="dialog" aria-modal="true" aria-labelledby="edit-challan-heading" className="bg-surface-container-lowest rounded-xl max-w-md w-full p-5 shadow-2xl border border-surface-container-high space-y-4 max-h-[90vh] overflow-y-auto my-8">
            <div className="flex items-center justify-between border-b border-surface-container-low pb-2">
              <h3 id="edit-challan-heading" className="font-headline-md text-sm font-bold text-on-surface">Edit Challan {editChallan.challanNumber}</h3>
              <button onClick={() => setEditChallan(null)} className="text-on-surface-variant hover:text-on-surface">
                <span className="material-symbols-outlined text-[20px]">close</span>
              </button>
            </div>
            <div className="p-2.5 rounded bg-amber-100 text-amber-900 text-[11px] leading-relaxed">
              Editing fee composition retroactively changes how already-recorded payments on the dashboard are split between Fee Collected and Other Collections.
            </div>
            {editChallanError && (
              <div role="alert" className="p-2.5 rounded bg-error-container text-on-error-container text-xs">{editChallanError}</div>
            )}
            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold text-on-surface mb-1">Tuition Fee</label>
                  <input type="number" min={0} step="any" value={editChallanForm.tuitionFee} onChange={(e) => setEditChallanForm({ ...editChallanForm, tuitionFee: e.target.value })} className="w-full h-8 px-3 rounded bg-surface-container-low text-on-surface border border-outline-variant/40" />
                </div>
                <div>
                  <label className="block font-semibold text-on-surface mb-1">Admission Fee</label>
                  <input type="number" min={0} step="any" value={editChallanForm.admissionFee} onChange={(e) => setEditChallanForm({ ...editChallanForm, admissionFee: e.target.value })} className="w-full h-8 px-3 rounded bg-surface-container-low text-on-surface border border-outline-variant/40" />
                </div>
                <div>
                  <label className="block font-semibold text-on-surface mb-1">Exam Fee</label>
                  <input type="number" min={0} step="any" value={editChallanForm.examFee} onChange={(e) => setEditChallanForm({ ...editChallanForm, examFee: e.target.value })} className="w-full h-8 px-3 rounded bg-surface-container-low text-on-surface border border-outline-variant/40" />
                </div>
                <div>
                  <label className="block font-semibold text-on-surface mb-1">Other Fee</label>
                  <input type="number" min={0} step="any" value={editChallanForm.otherFee} onChange={(e) => setEditChallanForm({ ...editChallanForm, otherFee: e.target.value })} className="w-full h-8 px-3 rounded bg-surface-container-low text-on-surface border border-outline-variant/40" />
                </div>
                <div>
                  <label className="block font-semibold text-on-surface mb-1">Discount</label>
                  <input type="number" min={0} step="any" value={editChallanForm.discount} onChange={(e) => setEditChallanForm({ ...editChallanForm, discount: e.target.value })} className="w-full h-8 px-3 rounded bg-surface-container-low text-on-surface border border-outline-variant/40" />
                </div>
                <div>
                  <label className="block font-semibold text-on-surface mb-1">Due Date</label>
                  <input type="date" value={editChallanForm.dueDate} onChange={(e) => setEditChallanForm({ ...editChallanForm, dueDate: e.target.value })} className="w-full h-8 px-3 rounded bg-surface-container-low text-on-surface border border-outline-variant/40" />
                </div>
              </div>
              <p className="text-[11px] text-on-surface-variant">Already paid: {formatCurrency(editChallan.paidAmount)} — the billed total cannot be set below this.</p>
              <div className="flex justify-end gap-2 pt-3 border-t border-surface-container-low">
                <button type="button" onClick={() => setEditChallan(null)} className="px-3 py-1.5 rounded bg-surface-container text-on-surface font-semibold">Cancel</button>
                <button type="button" onClick={saveEditChallan} disabled={editChallanSaving} className="px-4 py-1.5 rounded bg-secondary text-on-secondary font-semibold hover:bg-secondary/90 disabled:opacity-50">
                  {editChallanSaving ? "Saving..." : "Save Changes"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {voidChallan && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4 overflow-y-auto">
          <div role="dialog" aria-modal="true" aria-labelledby="void-challan-heading" className="bg-surface-container-lowest rounded-xl max-w-md w-full p-5 shadow-2xl border border-surface-container-high space-y-4 my-8">
            <div className="flex items-center justify-between border-b border-surface-container-low pb-2">
              <h3 id="void-challan-heading" className="font-headline-md text-sm font-bold text-on-surface">Void Challan {voidChallan.challanNumber}</h3>
              <button onClick={() => setVoidChallan(null)} className="text-on-surface-variant hover:text-on-surface">
                <span className="material-symbols-outlined text-[20px]">close</span>
              </button>
            </div>
            <p className="text-xs text-on-surface">This challan has no payments recorded. It will be kept for the record, marked VOID, and excluded from totals — never deleted.</p>
            {voidChallanError && (
              <div role="alert" className="p-2.5 rounded bg-error-container text-on-error-container text-xs">{voidChallanError}</div>
            )}
            <div>
              <label className="block font-semibold text-on-surface text-xs mb-1">Reason *</label>
              <input type="text" value={voidChallanReason} onChange={(e) => setVoidChallanReason(e.target.value)} placeholder="Reason for voiding this challan" className="w-full h-8 px-3 rounded bg-surface-container-low text-on-surface border border-outline-variant/40 text-xs" />
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-surface-container-low">
              <button type="button" onClick={() => setVoidChallan(null)} className="px-3 py-1.5 rounded bg-surface-container text-on-surface font-semibold text-xs">Cancel</button>
              <button type="button" onClick={confirmVoidChallan} disabled={voidChallanSaving} className="px-4 py-1.5 rounded bg-error text-on-error font-semibold hover:bg-error/90 disabled:opacity-50 text-xs">
                {voidChallanSaving ? "Voiding..." : "Confirm Void"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Safe Single Delete Confirmation Modal */}
      {deleteChallan && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4 overflow-y-auto">
          <div role="dialog" aria-modal="true" aria-labelledby="delete-challan-heading" className="bg-surface-container-lowest rounded-xl max-w-md w-full p-5 shadow-2xl border border-surface-container-high space-y-4 my-8">
            <div className="flex items-center justify-between border-b border-surface-container-low pb-2">
              <h3 id="delete-challan-heading" className="font-headline-md text-sm font-bold text-error flex items-center gap-1.5">
                <span className="material-symbols-outlined text-[18px]">delete_forever</span>
                Delete Fee Entry
              </h3>
              <button onClick={() => setDeleteChallan(null)} className="text-on-surface-variant hover:text-on-surface">
                <span className="material-symbols-outlined text-[20px]">close</span>
              </button>
            </div>

            <div className="p-3 rounded-lg bg-surface-container-low border border-outline-variant/30 text-xs space-y-1">
              <div><strong>Student:</strong> {deleteChallan.studentName} ({deleteChallan.admissionNumber || "N/A"})</div>
              <div><strong>Challan #:</strong> <span className="font-mono">{deleteChallan.challanNumber}</span></div>
              <div><strong>Fee Month:</strong> {deleteChallan.month} {deleteChallan.year}</div>
              <div><strong>Expected Amount:</strong> {formatCurrency(deleteChallan.totalExpected)}</div>
              <div><strong>Paid Amount:</strong> {formatCurrency(deleteChallan.paidAmount)} &nbsp;|&nbsp; <strong>Status:</strong> {deleteChallan.status}</div>
            </div>

            {deleteChallan.paidAmount > 0 ? (
              <div role="alert" className="p-3 rounded-lg bg-error-container text-on-error-container text-xs font-semibold">
                This entry has {formatCurrency(deleteChallan.paidAmount)} in recorded payments. To protect financial integrity, reverse the payment voucher(s) in Voucher Management before deleting this entry.
              </div>
            ) : (
              <p className="text-xs text-on-surface-variant">
                No active payments are recorded against this entry. Deleting it will permanently remove it from Firestore, recalculate all fee summaries and balances, and log this action in the audit log.
              </p>
            )}

            {deleteChallanError && (
              <div role="alert" className="p-2.5 rounded bg-error-container text-on-error-container text-xs">{deleteChallanError}</div>
            )}

            <div>
              <label className="block font-semibold text-on-surface text-xs mb-1">Reason (optional)</label>
              <input
                type="text"
                value={deleteChallanReason}
                onChange={(e) => setDeleteChallanReason(e.target.value)}
                placeholder="e.g. Test/initial setup entry cleanup"
                className="w-full h-8 px-3 rounded bg-surface-container-low text-on-surface border border-outline-variant/40 text-xs"
              />
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-surface-container-low">
              <button type="button" onClick={() => setDeleteChallan(null)} className="px-3 py-1.5 rounded bg-surface-container text-on-surface font-semibold text-xs">Cancel</button>
              <button
                type="button"
                onClick={confirmDeleteChallan}
                disabled={deleteChallanSaving || deleteChallan.paidAmount > 0}
                className="px-4 py-1.5 rounded bg-error text-on-error font-semibold hover:bg-error/90 disabled:opacity-50 text-xs"
              >
                {deleteChallanSaving ? "Deleting..." : "Confirm Permanent Delete"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bulk Delete Confirmation Modal */}
      {bulkDeleteOpen && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4 overflow-y-auto">
          <div role="dialog" aria-modal="true" aria-labelledby="bulk-delete-heading" className="bg-surface-container-lowest rounded-xl max-w-md w-full p-5 shadow-2xl border border-surface-container-high space-y-4 my-8">
            <div className="flex items-center justify-between border-b border-surface-container-low pb-2">
              <h3 id="bulk-delete-heading" className="font-headline-md text-sm font-bold text-error flex items-center gap-1.5">
                <span className="material-symbols-outlined text-[18px]">delete_sweep</span>
                Confirm Bulk Fee Deletion
              </h3>
              <button onClick={() => setBulkDeleteOpen(false)} className="text-on-surface-variant hover:text-on-surface">
                <span className="material-symbols-outlined text-[20px]">close</span>
              </button>
            </div>

            {(() => {
              const selectedRows = challans.filter((c: any) => selectedIds.has(c.id));
              const totalAffected = selectedRows.reduce((s: number, c: any) => s + (Number(c.totalExpected) || 0), 0);
              const withPayments = selectedRows.filter((c: any) => (Number(c.paidAmount) || 0) > 0).length;
              return (
                <>
                  <div className="p-3 rounded-lg bg-surface-container-low border border-outline-variant/30 text-xs space-y-1">
                    <div><strong>Total Selected Entries:</strong> {selectedRows.length}</div>
                    <div><strong>Total Expected Amount Affected:</strong> {formatCurrency(totalAffected)}</div>
                    {withPayments > 0 && (
                      <div className="text-error font-semibold pt-1">
                        {withPayments} selected {withPayments === 1 ? "entry has" : "entries have"} active payments and will be safely skipped.
                      </div>
                    )}
                  </div>
                  <p className="text-xs text-on-surface-variant">
                    Eligible unpaid/reversed entries will be permanently deleted from Firestore and logged in the audit log. Student records, fee structures, and unrelated data will not be affected.
                  </p>
                </>
              );
            })()}

            {bulkDeleteError && (
              <div role="alert" className="p-2.5 rounded bg-error-container text-on-error-container text-xs">{bulkDeleteError}</div>
            )}

            <div>
              <label className="block font-semibold text-on-surface text-xs mb-1">Reason (optional)</label>
              <input
                type="text"
                value={bulkDeleteReason}
                onChange={(e) => setBulkDeleteReason(e.target.value)}
                placeholder="e.g. Cleanup of old test fee entries"
                className="w-full h-8 px-3 rounded bg-surface-container-low text-on-surface border border-outline-variant/40 text-xs"
              />
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-surface-container-low">
              <button type="button" onClick={() => setBulkDeleteOpen(false)} className="px-3 py-1.5 rounded bg-surface-container text-on-surface font-semibold text-xs">Cancel</button>
              <button
                type="button"
                onClick={confirmBulkDeleteChallans}
                disabled={bulkDeleteSaving}
                className="px-4 py-1.5 rounded bg-error text-on-error font-semibold hover:bg-error/90 disabled:opacity-50 text-xs"
              >
                {bulkDeleteSaving ? "Deleting..." : `Delete ${selectedIds.size} Selected`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
