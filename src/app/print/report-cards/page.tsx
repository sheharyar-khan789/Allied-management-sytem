"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import ReportCardView from "@/components/ReportCardView";

interface Meta {
  activeSession: string;
  sessions: string[];
  academicYear: string;
  classes: { id: string; name: string; section: string; classTeacherName?: string }[];
  exams: { id: string; name: string; term: string; status: string }[];
}

interface IncompleteStudent {
  studentId: string;
  fullName: string;
  rollNo: string;
  reason: string;
}

interface Batch {
  classId: string;
  className: string;
  academicYear: string;
  examId: string;
  examName: string;
  totalStudents: number;
  excludedInactiveCount: number;
  truncated: boolean;
  incomplete: IncompleteStudent[];
  cards: any[];
}

const selectCls =
  "h-9 px-3 rounded-lg bg-surface-container-low text-xs font-medium text-on-surface border border-outline-variant/40";

async function waitForImages(container: HTMLElement | null): Promise<void> {
  if (typeof document !== "undefined" && "fonts" in document) {
    await document.fonts.ready.catch(() => {});
  }
  if (!container) return;
  const imgs = Array.from(container.querySelectorAll("img"));
  await Promise.all(
    imgs.map((img) => {
      if (img.complete) return Promise.resolve();
      return new Promise<void>((resolve) => {
        const done = () => resolve();
        img.addEventListener("load", done, { once: true });
        img.addEventListener("error", done, { once: true });
        setTimeout(done, 4000);
      });
    })
  );
}

function BulkPrintReportCardsInner() {
  const searchParams = useSearchParams();
  const initialClassId = searchParams.get("classId") || "";
  const initialExamId = searchParams.get("examId") || "";

  const [meta, setMeta] = useState<Meta | null>(null);
  const [session, setSession] = useState("");
  const [classId, setClassId] = useState(initialClassId);
  const [examId, setExamId] = useState(initialExamId);
  const [batch, setBatch] = useState<Batch | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [error, setError] = useState("");
  const [loadingMeta, setLoadingMeta] = useState(true);
  const [loadingBatch, setLoadingBatch] = useState(false);
  const [printing, setPrinting] = useState(false);
  const printAreaRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setLoadingMeta(true);
    fetch(`/api/print/report-cards?meta=1${session ? `&academicYear=${encodeURIComponent(session)}` : ""}`, {
      cache: "no-store",
    })
      .then(async (res) => {
        const d = await res.json().catch(() => ({}));
        if (!res.ok || !d.success) {
          setError(d.error || "Unable to load sessions, classes, and exams.");
          return;
        }
        setError("");
        setMeta(d);
        if (!session) setSession(d.academicYear || "");
        setClassId((cur) => (d.classes.some((c: any) => c.id === cur) ? cur : ""));
        setExamId((cur) => (cur && d.exams.some((e: any) => e.id === cur) ? cur : ""));
      })
      .catch(() => setError("Unable to load sessions, classes, and exams."))
      .finally(() => setLoadingMeta(false));
  }, [session]);

  const generateReportCards = useCallback(async () => {
    if (!classId || !session) {
      setError("Please select an academic session and a class first.");
      return;
    }
    setLoadingBatch(true);
    setError("");
    setBatch(null);
    setSelected(new Set());
    try {
      const q = new URLSearchParams({ classId, academicYear: session });
      if (examId) q.set("examId", examId);
      const res = await fetch(`/api/print/report-cards?${q.toString()}`, { cache: "no-store" });
      const d = await res.json().catch(() => ({}));
      if (!res.ok || !d.success) {
        setError(d.error || "Unable to generate class report cards.");
        return;
      }
      setBatch(d);
      setSelected(new Set((d.cards || []).map((c: any) => c.student.id)));
    } catch {
      setError("Unable to generate class report cards.");
    } finally {
      setLoadingBatch(false);
    }
  }, [classId, session, examId]);

  const toPrint = useMemo(
    () => (batch ? batch.cards.filter((c) => selected.has(c.student.id)) : []),
    [batch, selected]
  );

  const toggleStudent = (id: string) => {
    setSelected((cur) => {
      const next = new Set(cur);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handlePrintAll = async () => {
    if (toPrint.length === 0) return;
    setPrinting(true);
    try {
      await waitForImages(printAreaRef.current);
      window.print();
    } finally {
      setPrinting(false);
    }
  };

  const selectedClassObj = meta?.classes.find((c) => c.id === classId);
  const selectedClassLabel = selectedClassObj
    ? `${selectedClassObj.name}${selectedClassObj.section ? `-${selectedClassObj.section}` : ""}`
    : "";

  return (
    <div>
      <style>{`
        @media print {
          .bulk-report-card-item {
            margin: 0 !important;
            padding: 0 !important;
          }
          .bulk-report-card-item:not(:last-child) {
            break-after: page;
            page-break-after: always;
          }
        }
      `}</style>

      <div className="no-print space-y-4 mb-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Link
                href="/admin/exams"
                className="text-xs font-semibold text-secondary hover:underline"
              >
                ← Exams &amp; Results
              </Link>
            </div>
            <h1 className="font-headline-lg text-xl font-bold text-on-surface mt-1">
              Class-Wise Report Card Printing
            </h1>
            <p className="text-xs text-on-surface-variant">
              Select a session, class, and examination to generate and print all students&apos; report cards together (one student per page).
            </p>
          </div>

          <div className="flex items-center gap-2 self-start">
            <button
              type="button"
              disabled={!classId || !session || loadingBatch}
              onClick={generateReportCards}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-primary text-on-primary font-semibold text-xs hover:bg-primary/90 shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <span className="material-symbols-outlined text-[18px]">assignment</span>
              {loadingBatch ? "Generating…" : "Generate Report Cards"}
            </button>
            <button
              type="button"
              disabled={toPrint.length === 0 || printing}
              onClick={handlePrintAll}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-secondary text-on-secondary font-semibold text-xs hover:bg-secondary/90 shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <span className="material-symbols-outlined text-[18px]">print</span>
              {printing
                ? "Preparing…"
                : `Print All Report Cards${toPrint.length > 0 ? ` (${toPrint.length})` : ""}`}
            </button>
          </div>
        </div>

        {/* Selectors */}
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Academic session"
            value={session}
            onChange={(e) => {
              setSession(e.target.value);
              setBatch(null);
            }}
            className={selectCls}
            disabled={loadingMeta}
          >
            {(meta?.sessions || []).map((s) => (
              <option key={s} value={s}>
                {s}
                {s === meta?.activeSession ? " (active)" : ""}
              </option>
            ))}
          </select>

          <select
            aria-label="Class"
            value={classId}
            onChange={(e) => {
              setClassId(e.target.value);
              setBatch(null);
            }}
            className={selectCls}
            disabled={loadingMeta}
          >
            <option value="">Select class…</option>
            {(meta?.classes || []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
                {c.section ? `-${c.section}` : ""}
              </option>
            ))}
          </select>

          <select
            aria-label="Examination"
            value={examId}
            onChange={(e) => {
              setExamId(e.target.value);
              setBatch(null);
            }}
            className={selectCls}
            disabled={loadingMeta}
          >
            <option value="">All exams of this session</option>
            {(meta?.exams || []).map((e) => (
              <option key={e.id} value={e.id}>
                {e.name}
                {e.term ? ` (${e.term})` : ""}
                {e.status !== "PUBLISHED" ? " — not published" : ""}
              </option>
            ))}
          </select>
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-error-container/10 border border-error/30 text-error text-xs font-bold" role="alert">
            {error}
          </div>
        )}

        {!classId && !error && (
          <p className="text-xs text-on-surface-variant">
            Choose a class and click <strong>Generate Report Cards</strong> to preview and print.
          </p>
        )}

        {classId && !batch && !loadingBatch && !error && (
          <div className="rounded-xl border border-surface-container-high bg-surface-container-lowest p-3 text-xs text-on-surface-variant">
            Selected Class: <strong className="text-on-surface">{selectedClassLabel}</strong> — click{" "}
            <strong className="text-on-surface">Generate Report Cards</strong> to fetch eligible students and marks.
          </div>
        )}

        {batch && (
          <div className="rounded-xl border border-surface-container-high bg-surface-container-lowest p-3 space-y-3">
            <div className="flex flex-wrap items-center gap-4 text-xs">
              <span>
                Selected Class: <strong>{batch.className}</strong>
              </span>
              <span>
                Total Students: <strong>{batch.totalStudents}</strong>
              </span>
              <span>
                Report Cards Generated: <strong>{toPrint.length}</strong>
              </span>
              <span className="text-on-surface-variant">({batch.examName})</span>
              <button
                type="button"
                className="text-secondary font-semibold"
                onClick={() => setSelected(new Set(batch.cards.map((c: any) => c.student.id)))}
              >
                Select all
              </button>
              <button
                type="button"
                className="text-secondary font-semibold"
                onClick={() => setSelected(new Set())}
              >
                Clear
              </button>
            </div>

            {batch.truncated && (
              <p className="text-xs text-amber-700 font-semibold">
                Showing the first {batch.cards.length} students of this class.
              </p>
            )}

            {batch.totalStudents === 0 && (
              <p className="text-xs text-on-surface-variant">
                No active students found in {batch.className} for session {batch.academicYear}.
              </p>
            )}

            {batch.incomplete.length > 0 && (
              <div className="rounded-lg bg-amber-50 border border-amber-200 p-2.5 text-xs text-amber-900">
                <p className="font-bold mb-1">
                  Incomplete / unrecorded marks ({batch.incomplete.length} student{batch.incomplete.length === 1 ? "" : "s"}):
                </p>
                <p className="text-[11px]">
                  {batch.incomplete.map((s) => `${s.fullName}${s.rollNo ? ` (#${s.rollNo})` : ""} — ${s.reason}`).join(" • ")}
                </p>
              </div>
            )}

            {batch.cards.length > 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-1.5 max-h-48 overflow-y-auto pt-1">
                {batch.cards.map((c: any) => (
                  <label
                    key={c.student.id}
                    className="flex items-center gap-2 text-xs px-2 py-1 rounded hover:bg-surface-container-low cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={selected.has(c.student.id)}
                      onChange={() => toggleStudent(c.student.id)}
                    />
                    <span className="truncate">
                      {c.student.rollNo ? `${c.student.rollNo}. ` : ""}
                      {c.student.fullName}
                    </span>
                  </label>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Print Preview / Actual Print Document */}
      <div ref={printAreaRef}>
        {toPrint.map((card: any) => (
          <div key={card.student.id} className="bulk-report-card-item">
            <ReportCardView data={card} />
          </div>
        ))}
      </div>
    </div>
  );
}

export default function BulkPrintReportCardsPage() {
  return (
    <Suspense fallback={<p className="text-xs text-on-surface-variant p-8">Loading bulk report card printer…</p>}>
      <BulkPrintReportCardsInner />
    </Suspense>
  );
}
