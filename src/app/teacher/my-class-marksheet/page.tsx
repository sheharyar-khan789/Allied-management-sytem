"use client";

import React, { useEffect, useState } from "react";

const OFFICIAL_LOGO = "/images/allied-schools-logo.jpeg";

export default function TeacherMyClassMarksheetPage() {
  const [meta, setMeta] = useState<any | null>(null);
  const [exams, setExams] = useState<any[]>([]);
  const [selectedExamId, setSelectedExamId] = useState("");
  const [marksheet, setMarksheet] = useState<any | null>(null);
  const [loading, setLoading] = useState(false);
  const [metaLoading, setMetaLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    setMetaLoading(true);
    fetch("/api/marksheets?meta=1")
      .then((r) => r.json())
      .then((json) => {
        if (json.success) {
          setMeta(json);
          setExams(json.exams || []);
          if (json.exams?.length) setSelectedExamId(json.exams[0].id);
        }
      })
      .catch(console.error)
      .finally(() => setMetaLoading(false));
  }, []);

  const handleGenerate = async () => {
    if (!meta?.inchargeClassId || !selectedExamId) return;
    setLoading(true);
    setError("");
    setMarksheet(null);
    try {
      const res = await fetch(
        `/api/marksheets?classId=${encodeURIComponent(meta.inchargeClassId)}&examId=${encodeURIComponent(selectedExamId)}`
      );
      const json = await res.json();
      if (res.ok && json.success) {
        setMarksheet(json);
      } else {
        setError(json.error || "Failed to load mark sheet.");
      }
    } catch {
      setError("Failed to load mark sheet. Please check your connection.");
    } finally {
      setLoading(false);
    }
  };

  if (metaLoading) {
    return (
      <div className="flex flex-col items-center justify-center p-16 gap-3">
        <div className="w-8 h-8 border-3 border-secondary border-t-transparent rounded-full animate-spin" />
        <p className="text-xs text-on-surface-variant">Loading your class information...</p>
      </div>
    );
  }

  // Not a class incharge
  if (!meta?.isClassIncharge) {
    return (
      <div className="flex flex-col w-full gap-6">
        <div>
          <h1 className="font-headline-lg text-2xl font-bold text-on-surface">My Class Mark Sheet</h1>
          <p className="text-xs text-on-surface-variant mt-0.5">
            Class mark sheet for the class you are assigned as Class Incharge.
          </p>
        </div>
        <div className="p-10 rounded-xl bg-surface-container-lowest border border-surface-container-high/40 text-center">
          <span className="material-symbols-outlined text-5xl text-outline-variant">person_off</span>
          <h2 className="font-bold text-on-surface mt-3">You are not currently assigned as a Class Incharge.</h2>
          <p className="text-xs text-on-surface-variant mt-1">
            Only teachers who are officially designated as the Class Incharge (assigned by an Administrator)
            can view their class&apos;s mark sheet here.
          </p>
        </div>
      </div>
    );
  }

  const inchargeClass = meta.classes?.[0];

  return (
    <div className="flex flex-col w-full gap-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="font-headline-lg text-2xl font-bold text-on-surface">My Class Mark Sheet</h1>
            <span className="px-2.5 py-0.5 rounded-full bg-secondary/10 text-secondary text-xs font-bold">
              Read Only
            </span>
          </div>
          <p className="text-xs text-on-surface-variant mt-0.5">
            View all students&apos; marks for your assigned class. No editing or PDF download available.
          </p>
        </div>
      </div>

      {/* Class Info + Exam Selector */}
      <div className="p-4 rounded-xl bg-surface-container-lowest shadow-sm border border-surface-container-high/40 flex flex-wrap items-end gap-4">
        <div>
          <div className="text-[11px] font-bold text-on-surface-variant uppercase tracking-wider mb-1">
            Your Class
          </div>
          <div className="h-9 px-3 rounded-lg bg-surface-container text-xs font-bold text-on-surface border border-outline-variant/40 flex items-center">
            {inchargeClass?.displayName || "—"} &nbsp;
            <span className="text-on-surface-variant font-normal">({inchargeClass?.academicYear})</span>
          </div>
        </div>

        <div>
          <label className="block text-[11px] font-bold text-on-surface-variant uppercase tracking-wider mb-1">
            Examination / Term
          </label>
          <select
            value={selectedExamId}
            onChange={(e) => setSelectedExamId(e.target.value)}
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
          disabled={loading || !selectedExamId}
          className="h-9 px-5 rounded-lg bg-secondary text-on-secondary text-xs font-semibold hover:bg-secondary/90 shadow-sm disabled:opacity-50 flex items-center gap-1.5"
        >
          <span className="material-symbols-outlined text-[16px]">table_view</span>
          {loading ? "Loading..." : "View Mark Sheet"}
        </button>
      </div>

      {/* Read-only notice */}
      <div className="p-3 rounded-lg bg-surface-container border border-outline-variant/40 text-on-surface text-xs flex items-center gap-2">
        <span className="material-symbols-outlined text-[18px]">visibility</span>
        <span>
          This is a <strong>read-only</strong> view. Marks are entered by teachers through the Gradebook.
          PDF download and printing are available to Administrators only.
        </span>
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
          <p className="text-sm font-semibold text-on-surface mt-2">Select an examination and click &quot;View Mark Sheet&quot;</p>
        </div>
      )}

      {/* Mark sheet table (read-only, no print) */}
      {marksheet && (
        <div className="bg-white rounded-xl shadow-sm border border-surface-container-high/40 overflow-hidden">
          <div className="p-4 border-b border-surface-container-high/40 flex items-center gap-3">
            <img
              src={marksheet.school.logoUrl || OFFICIAL_LOGO}
              alt="Allied School Logo"
              className="w-10 h-10 object-contain"
              onError={(e) => { (e.target as HTMLImageElement).src = OFFICIAL_LOGO; }}
            />
            <div>
              <div className="font-bold text-[#1b365d] text-sm">Allied School (ASD)</div>
              <div className="text-xs text-on-surface-variant">
                {marksheet.exam.name} — {marksheet.class.name} &nbsp;|&nbsp; {marksheet.exam.session}
              </div>
            </div>
            <div className="ml-auto text-xs text-on-surface-variant">
              <span className="font-semibold">{marksheet.studentCount}</span> students &nbsp;|&nbsp;
              <span className="font-semibold">{marksheet.subjectCount}</span> subjects
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#1b365d] text-white">
                  <th className="py-2 px-3 font-bold border border-[#2a4a7f] whitespace-nowrap">Roll No.</th>
                  <th className="py-2 px-3 font-bold border border-[#2a4a7f] min-w-[140px]">Student Name</th>
                  {marksheet.subjects.map((s: any) => (
                    <th key={s.id} className="py-2 px-3 font-bold border border-[#2a4a7f] text-center whitespace-nowrap">
                      <div>{s.name}</div>
                      {s.totalMarks !== null && (
                        <div className="text-[9px] opacity-80">/{s.totalMarks}</div>
                      )}
                    </th>
                  ))}
                  <th className="py-2 px-3 font-bold border border-[#2a4a7f] text-center whitespace-nowrap">Total</th>
                  <th className="py-2 px-3 font-bold border border-[#2a4a7f] text-center whitespace-nowrap">%</th>
                  <th className="py-2 px-3 font-bold border border-[#2a4a7f] text-center whitespace-nowrap">Grade</th>
                </tr>
              </thead>
              <tbody>
                {marksheet.rows.map((row: any, idx: number) => (
                  <tr key={row.studentId} className={idx % 2 === 0 ? "bg-[#f4f7fb]" : "bg-white"}>
                    <td className="py-2 px-3 border border-gray-200 font-mono font-bold text-center">{row.rollNumber}</td>
                    <td className="py-2 px-3 border border-gray-200 font-semibold">{row.name}</td>
                    {row.subjectMarks.map((sm: any) => (
                      <td key={sm.subjectId} className="py-2 px-3 border border-gray-200 text-center">
                        {sm.recorded && sm.obtainedMarks !== null
                          ? <span className="font-semibold">{sm.obtainedMarks}</span>
                          : <span className="text-gray-300">—</span>
                        }
                      </td>
                    ))}
                    <td className="py-2 px-3 border border-gray-200 text-center font-bold">
                      {row.totalObtained !== null ? `${row.totalObtained}/${row.totalMax}` : "—"}
                    </td>
                    <td className="py-2 px-3 border border-gray-200 text-center font-bold">
                      {row.percentage !== null ? `${row.percentage}%` : "—"}
                    </td>
                    <td className={`py-2 px-3 border border-gray-200 text-center font-bold ${
                      row.grade === "F" ? "text-red-600" : row.grade?.startsWith("A") ? "text-green-700" : "text-[#1b365d]"
                    }`}>
                      {row.grade || "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Class Incharge info footer */}
          <div className="p-4 border-t border-surface-container-high/40 text-xs text-on-surface-variant flex items-center gap-2">
            <span className="material-symbols-outlined text-[16px]">person</span>
            Class Incharge: <strong className="text-on-surface">{marksheet.classInchargeName || "—"}</strong>
          </div>
        </div>
      )}
    </div>
  );
}
