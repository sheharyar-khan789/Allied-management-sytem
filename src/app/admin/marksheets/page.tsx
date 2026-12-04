"use client";

import React, { useEffect, useRef, useState } from "react";
import Image from "next/image";

const OFFICIAL_LOGO = "/images/allied-schools-logo.jpeg";

export default function AdminMarksheetsPage() {
  const [classes, setClasses] = useState<any[]>([]);
  const [exams, setExams] = useState<any[]>([]);
  const [selectedClassId, setSelectedClassId] = useState("");
  const [selectedExamId, setSelectedExamId] = useState("");
  const [marksheet, setMarksheet] = useState<any | null>(null);
  const [loading, setLoading] = useState(false);
  const [metaLoading, setMetaLoading] = useState(true);
  const [error, setError] = useState("");
  const printRef = useRef<HTMLDivElement>(null);
  // Guards against a slower, earlier fetch (e.g. from a quick class/exam switch) resolving after
  // a newer one and overwriting its result — only the response matching the latest request is applied.
  const requestIdRef = useRef(0);

  useEffect(() => {
    setMetaLoading(true);
    fetch("/api/marksheets?meta=1")
      .then((r) => r.json())
      .then((json) => {
        if (json.success) {
          setClasses(json.classes || []);
          setExams(json.exams || []);
          if (json.classes?.length) setSelectedClassId(json.classes[0].id);
          if (json.exams?.length) setSelectedExamId(json.exams[0].id);
        }
      })
      .catch(console.error)
      .finally(() => setMetaLoading(false));
  }, []);

  const handleGenerate = async () => {
    if (!selectedClassId || !selectedExamId) return;
    const requestId = ++requestIdRef.current;
    setLoading(true);
    setError("");
    setMarksheet(null);
    try {
      const res = await fetch(
        `/api/marksheets?classId=${encodeURIComponent(selectedClassId)}&examId=${encodeURIComponent(selectedExamId)}`
      );
      const json = await res.json();
      if (requestId !== requestIdRef.current) return; // a newer request has since superseded this one
      if (res.ok && json.success) {
        setMarksheet(json);
      } else {
        setError(json.error || "Failed to generate mark sheet.");
      }
    } catch {
      if (requestId !== requestIdRef.current) return;
      setError("Failed to generate mark sheet. Please check your connection.");
    } finally {
      if (requestId === requestIdRef.current) setLoading(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  const selectedClass = classes.find((c) => c.id === selectedClassId);
  const selectedExam = exams.find((e) => e.id === selectedExamId);

  return (
    <>
      <style>{`
        @media print {
          .no-print { display: none !important; }
          body * { visibility: hidden; }
          #marksheet-print-root, #marksheet-print-root * { visibility: visible; }
          #marksheet-print-root { position: absolute; top: 0; left: 0; width: 100%; }
          @page { size: A3 landscape; margin: 10mm; }
          table { font-size: 9px !important; }
          th, td { padding: 3px 4px !important; }
        }
      `}</style>

      <div className="flex flex-col w-full gap-6 no-print">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="font-headline-lg text-2xl font-bold text-on-surface">
                Class-Wise Complete Mark Sheet
              </h1>
              <span className="px-2.5 py-0.5 rounded-full bg-secondary/10 text-secondary text-xs font-bold">
                Admin
              </span>
            </div>
            <p className="text-xs text-on-surface-variant mt-0.5">
              View all students&apos; marks for a class and examination in one consolidated table.
            </p>
          </div>
        </div>

        {/* Selectors */}
        <div className="p-4 rounded-xl bg-surface-container-lowest shadow-sm border border-surface-container-high/40 flex flex-wrap items-end gap-4">
          <div>
            <label className="block text-[11px] font-bold text-on-surface-variant uppercase tracking-wider mb-1">
              Class
            </label>
            <select
              value={selectedClassId}
              onChange={(e) => setSelectedClassId(e.target.value)}
              disabled={metaLoading}
              className="h-9 px-3 rounded-lg bg-surface-container-low text-xs font-bold text-on-surface border border-outline-variant/40 focus:outline-none focus:ring-2 focus:ring-secondary/20"
            >
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.displayName} ({c.academicYear})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-on-surface-variant uppercase tracking-wider mb-1">
              Examination / Term
            </label>
            <select
              value={selectedExamId}
              onChange={(e) => setSelectedExamId(e.target.value)}
              disabled={metaLoading}
              className="h-9 px-3 rounded-lg bg-surface-container-low text-xs font-bold text-on-surface border border-outline-variant/40 focus:outline-none focus:ring-2 focus:ring-secondary/20"
            >
              {exams.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name} — {e.term} ({e.session})
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={handleGenerate}
            disabled={loading || !selectedClassId || !selectedExamId}
            className="h-9 px-5 rounded-lg bg-secondary text-on-secondary text-xs font-semibold hover:bg-secondary/90 shadow-sm disabled:opacity-50 flex items-center gap-1.5"
          >
            <span className="material-symbols-outlined text-[16px]">table_view</span>
            {loading ? "Generating..." : "View Mark Sheet"}
          </button>

          {marksheet && (
            <>
              <button
                type="button"
                onClick={handlePrint}
                className="h-9 px-4 rounded-lg bg-primary text-on-primary text-xs font-semibold hover:bg-primary/90 shadow-sm flex items-center gap-1.5"
              >
                <span className="material-symbols-outlined text-[16px]">print</span>
                Print / Save PDF
              </button>
            </>
          )}
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-error-container text-on-error-container text-xs font-bold flex items-center gap-2">
            <span className="material-symbols-outlined text-[18px]">error</span>
            {error}
          </div>
        )}

        {!marksheet && !loading && !error && (
          <div className="p-12 text-center bg-surface-container-lowest rounded-xl border border-surface-container-high/40">
            <span className="material-symbols-outlined text-4xl text-outline-variant">table_chart</span>
            <p className="text-sm font-semibold text-on-surface mt-2">Select a class and examination, then click &quot;View Mark Sheet&quot;</p>
          </div>
        )}
      </div>

      {/* Printable Mark Sheet */}
      {marksheet && (
        <div id="marksheet-print-root" ref={printRef} className="mt-6">
          <MarkSheetTable marksheet={marksheet} />
        </div>
      )}
    </>
  );
}

function MarkSheetTable({ marksheet }: { marksheet: any }) {
  const { school, class: cls, exam, classInchargeName, subjects, rows, studentCount } = marksheet;

  return (
    <div className="bg-white text-black" style={{ fontFamily: "Arial, sans-serif", fontSize: "11px" }}>
      {/* Header */}
      <div style={{ borderBottom: "3px solid #1b365d", paddingBottom: "10px", marginBottom: "10px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "16px" }}>
          <div style={{ flexShrink: 0 }}>
            <img
              src={school.logoUrl || OFFICIAL_LOGO}
              alt="Allied School Logo"
              style={{ width: "72px", height: "72px", objectFit: "contain" }}
              onError={(e) => { (e.target as HTMLImageElement).src = OFFICIAL_LOGO; }}
            />
          </div>
          <div style={{ flex: 1, textAlign: "center" }}>
            <div style={{ color: "#1b365d", fontSize: "22px", fontWeight: "bold", letterSpacing: "0.5px" }}>
              Allied School (ASD)
            </div>
            <div style={{
              display: "inline-block", background: "#1b365d", color: "white",
              padding: "3px 20px", borderRadius: "4px", fontSize: "13px", fontWeight: "bold", marginTop: "4px"
            }}>
              Class Mark Sheet
            </div>
            <div style={{ color: "#1b365d", fontSize: "11px", marginTop: "4px" }}>
              {exam.name} — {exam.term} &nbsp;|&nbsp; Session: {exam.session}
            </div>
          </div>
          <div style={{ flexShrink: 0, textAlign: "right", fontSize: "11px" }}>
            <div><strong>Class:</strong> {cls.name}</div>
            <div><strong>Session:</strong> {exam.session}</div>
            <div><strong>Class Incharge:</strong> {classInchargeName || "—"}</div>
            <div><strong>Total Students:</strong> {studentCount}</div>
          </div>
        </div>
      </div>

      {/* Table */}
      <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "10px" }}>
          <thead>
            <tr style={{ background: "#1b365d", color: "white" }}>
              <th style={{ padding: "6px 8px", border: "1px solid #ccc", whiteSpace: "nowrap" }}>Roll No.</th>
              <th style={{ padding: "6px 8px", border: "1px solid #ccc", minWidth: "140px" }}>Student Name</th>
              {subjects.map((s: any) => (
                <th key={s.id} style={{ padding: "6px 8px", border: "1px solid #ccc", whiteSpace: "nowrap", textAlign: "center" }}>
                  <div>{s.name}</div>
                  {s.totalMarks !== null && (
                    <div style={{ fontSize: "9px", opacity: 0.85 }}>/{s.totalMarks}</div>
                  )}
                </th>
              ))}
              <th style={{ padding: "6px 8px", border: "1px solid #ccc", whiteSpace: "nowrap", textAlign: "center" }}>Total</th>
              <th style={{ padding: "6px 8px", border: "1px solid #ccc", whiteSpace: "nowrap", textAlign: "center" }}>%</th>
              <th style={{ padding: "6px 8px", border: "1px solid #ccc", whiteSpace: "nowrap", textAlign: "center" }}>Grade</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row: any, idx: number) => (
              <tr key={row.studentId} style={{ background: idx % 2 === 0 ? "#f4f7fb" : "white" }}>
                <td style={{ padding: "5px 8px", border: "1px solid #ddd", fontFamily: "monospace", fontWeight: "bold", textAlign: "center" }}>
                  {row.rollNumber}
                </td>
                <td style={{ padding: "5px 8px", border: "1px solid #ddd", fontWeight: "600" }}>
                  {row.name}
                </td>
                {row.subjectMarks.map((sm: any) => (
                  <td key={sm.subjectId} style={{ padding: "5px 8px", border: "1px solid #ddd", textAlign: "center" }}>
                    {sm.recorded && sm.obtainedMarks !== null
                      ? <span style={{ fontWeight: "600" }}>{sm.obtainedMarks}</span>
                      : <span style={{ color: "#aaa" }}>—</span>
                    }
                  </td>
                ))}
                <td style={{ padding: "5px 8px", border: "1px solid #ddd", textAlign: "center", fontWeight: "bold" }}>
                  {row.totalObtained !== null ? `${row.totalObtained}/${row.totalMax}` : "—"}
                </td>
                <td style={{ padding: "5px 8px", border: "1px solid #ddd", textAlign: "center", fontWeight: "bold" }}>
                  {row.percentage !== null ? `${row.percentage}%` : "—"}
                </td>
                <td style={{ padding: "5px 8px", border: "1px solid #ddd", textAlign: "center", fontWeight: "bold",
                  color: row.grade === "F" ? "#c0392b" : (row.grade?.startsWith("A") ? "#1b6b1b" : "#1b365d") }}>
                  {row.grade || "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Footer / Signatures */}
      <div style={{
        display: "flex", justifyContent: "space-between", marginTop: "32px",
        borderTop: "2px solid #1b365d", paddingTop: "16px"
      }}>
        <div style={{ textAlign: "center" }}>
          <div style={{ borderTop: "1px solid #333", width: "180px", paddingTop: "4px" }}>
            <strong>Class Incharge Signature</strong>
          </div>
          <div style={{ color: "#555", fontSize: "10px", marginTop: "2px" }}>
            {classInchargeName || "___________________"}
          </div>
        </div>
        <div style={{ textAlign: "center" }}>
          <div style={{ borderTop: "1px solid #333", width: "140px", paddingTop: "4px" }}>
            Date: _______________
          </div>
        </div>
        <div style={{ textAlign: "center" }}>
          <div style={{ borderTop: "1px solid #333", width: "180px", paddingTop: "4px" }}>
            <strong>Principal Signature</strong>
          </div>
        </div>
      </div>

      <div className="no-print" style={{ marginTop: "8px", fontSize: "10px", color: "#888" }}>
        Generated by Allied School Management System
      </div>
    </div>
  );
}
