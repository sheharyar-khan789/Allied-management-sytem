"use client";

import React, { useEffect, useState } from "react";
import { todayLocalISO } from "@/lib/date-utils";

export default function AttendanceManagementPage() {
  const [classes, setClasses] = useState<any[]>([]);
  const [selectedClassId, setSelectedClassId] = useState("");
  const [selectedSubjectId, setSelectedSubjectId] = useState("");
  const [selectedDate, setSelectedDate] = useState(todayLocalISO());
  const [roster, setRoster] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [loadError, setLoadError] = useState("");
  const [savedCount, setSavedCount] = useState(0);
  const [lockedForTeachers, setLockedForTeachers] = useState(false);

  // Admin correction modal state
  const [showCorrectionModal, setShowCorrectionModal] = useState(false);
  const [correctionReason, setCorrectionReason] = useState("");
  const [correcting, setCorrecting] = useState(false);
  const [correctionError, setCorrectionError] = useState("");
  const [correctionSuccess, setCorrectionSuccess] = useState("");

  useEffect(() => {
    fetch("/api/classes")
      .then((res) => res.json())
      .then((json) => {
        if (json.success && json.classes.length > 0) {
          setClasses(json.classes);
          const class5A = json.classes.find((c: any) => c.displayName === "Class 5-A");
          setSelectedClassId(class5A ? class5A.id : json.classes[0].id);
        }
      })
      .catch(console.error);
  }, []);

  const fetchAttendance = async (keepMessages = false) => {
    if (!selectedClassId) return;
    setLoading(true);
    if (!keepMessages) {
      setSaveSuccess(false);
      setSaveError("");
    }
    setLoadError("");

    try {
      const res = await fetch(
        `/api/attendance?classId=${encodeURIComponent(selectedClassId)}&date=${selectedDate}` +
          (selectedSubjectId ? `&subjectId=${encodeURIComponent(selectedSubjectId)}` : "")
      );
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.success) {
        setRoster(json.roster);
        setSavedCount(Number(json.savedCount) || 0);
        setLockedForTeachers(Boolean(json.lockedForTeachers));
      } else {
        setRoster([]);
        setSavedCount(0);
        setLoadError(json.error || "Failed to load the attendance register.");
      }
    } catch (err) {
      console.error(err);
      setRoster([]);
      setLoadError("Failed to load the attendance register. Please check your connection.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (selectedClassId) {
      fetchAttendance();
    }
  }, [selectedClassId, selectedSubjectId, selectedDate]);

  const handleStatusChange = (studentId: string, status: string) => {
    setRoster((prev) =>
      prev.map((item) => (item.studentId === studentId ? { ...item, status } : item))
    );
    setSaveSuccess(false);
  };

  const handleRemarksChange = (studentId: string, remarks: string) => {
    setRoster((prev) =>
      prev.map((item) => (item.studentId === studentId ? { ...item, remarks } : item))
    );
  };

  const handleMarkAllPresent = () => {
    setRoster((prev) => prev.map((item) => ({ ...item, status: "PRESENT" })));
  };

  // Admin direct save (for un-submitted records or same-session new records)
  const handleSave = async () => {
    setSaving(true);
    setSaveError("");
    try {
      const res = await fetch("/api/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          classId: selectedClassId,
          ...(selectedSubjectId ? { subjectId: selectedSubjectId } : {}),
          date: selectedDate,
          records: roster.map((r) => ({
            studentId: r.studentId,
            status: r.status,
            remarks: r.remarks,
          })),
        }),
      });

      if (res.ok) {
        setSaveSuccess(true);
        setTimeout(() => setSaveSuccess(false), 4000);
        await fetchAttendance(true);
      } else {
        const json = await res.json().catch(() => ({}));
        setSaveError(json.error || "Failed to save attendance.");
      }
    } catch (err) {
      console.error(err);
      setSaveError("Failed to save attendance.");
    } finally {
      setSaving(false);
    }
  };

  // Admin correction for already-locked records
  const handleCorrection = async () => {
    if (!correctionReason.trim() || correctionReason.trim().length < 3) {
      setCorrectionError("Please enter a correction reason (at least 3 characters).");
      return;
    }
    setCorrecting(true);
    setCorrectionError("");
    setCorrectionSuccess("");
    try {
      const res = await fetch("/api/admin/attendance-correction", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          classId: selectedClassId,
          ...(selectedSubjectId ? { subjectId: selectedSubjectId } : {}),
          date: selectedDate,
          reason: correctionReason.trim(),
          records: roster.map((r) => ({
            studentId: r.studentId,
            status: r.status,
            remarks: r.remarks || "",
          })),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.success) {
        setCorrectionSuccess(json.message || "Correction applied and audit log created.");
        setCorrectionReason("");
        setShowCorrectionModal(false);
        await fetchAttendance(true);
      } else {
        setCorrectionError(json.error || "Failed to apply correction.");
      }
    } catch (err) {
      console.error(err);
      setCorrectionError("Failed to apply correction. Please check your connection.");
    } finally {
      setCorrecting(false);
    }
  };

  const presentCount = roster.filter((r) => r.status === "PRESENT").length;
  const absentCount = roster.filter((r) => r.status === "ABSENT").length;
  const lateCount = roster.filter((r) => r.status === "LATE").length;
  const leaveCount = roster.filter((r) => r.status === "LEAVE").length;
  const totalCount = roster.length;
  const percentage = totalCount > 0 ? Math.round((presentCount / totalCount) * 100) : 100;

  return (
    <div className="flex flex-col w-full gap-space-lg">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="font-headline-lg text-2xl font-bold text-on-surface">
              Daily Attendance Register
            </h1>
            <span className="px-2.5 py-0.5 rounded-full bg-secondary/10 text-secondary font-label-sm text-xs font-bold">
              Admin View
            </span>
          </div>
          <p className="font-body-md text-xs text-on-surface-variant mt-0.5">
            View, mark, and correct student attendance. All corrections are audit-logged.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleMarkAllPresent}
            className="px-3 py-2 rounded-lg bg-surface-container hover:bg-surface-container-high text-on-surface text-xs font-semibold transition-all"
          >
            Mark All Present
          </button>
          {lockedForTeachers ? (
            <button
              type="button"
              onClick={() => { setShowCorrectionModal(true); setCorrectionError(""); setCorrectionSuccess(""); }}
              className="px-4 py-2 rounded-lg bg-error text-white text-xs font-semibold hover:bg-error/90 shadow-sm transition-all flex items-center gap-1.5"
            >
              <span className="material-symbols-outlined text-[18px]">edit_note</span>
              <span>Admin Correction</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="px-4 py-2 rounded-lg bg-secondary text-on-secondary text-xs font-semibold hover:bg-secondary/90 shadow-sm transition-all flex items-center gap-1.5 disabled:opacity-50"
            >
              <span className="material-symbols-outlined text-[18px]">save</span>
              <span>{saving ? "Saving Register..." : "Save Attendance"}</span>
            </button>
          )}
        </div>
      </div>

      {saveSuccess && (
        <div className="p-3 rounded-lg bg-tertiary-container/10 border border-on-tertiary-container/30 text-on-tertiary-container text-xs font-bold flex items-center gap-2">
          <span className="material-symbols-outlined text-[18px]">check_circle</span>
          <span>Attendance register saved and locked into database successfully.</span>
        </div>
      )}

      {correctionSuccess && (
        <div className="p-3 rounded-lg bg-tertiary-container/10 border border-on-tertiary-container/30 text-on-tertiary-container text-xs font-bold flex items-center gap-2">
          <span className="material-symbols-outlined text-[18px]">verified</span>
          <span>{correctionSuccess}</span>
        </div>
      )}

      {loadError && (
        <div role="alert" className="p-3 rounded-lg bg-error-container text-on-error-container text-xs font-bold flex items-center gap-2">
          <span className="material-symbols-outlined text-[18px]">error</span>
          <span>{loadError}</span>
        </div>
      )}

      {!loading && !loadError && roster.length > 0 && savedCount < roster.length && (
        <div className="p-3 rounded-lg bg-amber-50 border border-amber-300 text-amber-900 text-xs font-semibold flex items-center gap-2">
          <span className="material-symbols-outlined text-[18px]">pending_actions</span>
          <span>
            {savedCount === 0
              ? "Attendance for this date has not been saved yet. The statuses below are defaults until you save."
              : `${savedCount} of ${roster.length} students have saved attendance for this date. Save to record the rest.`}
          </span>
        </div>
      )}

      {!loading && !loadError && roster.length > 0 && savedCount === roster.length && (
        <div className="p-3 rounded-lg bg-surface-container border border-outline-variant/40 text-on-surface text-xs font-semibold flex items-center gap-2">
          <span className="material-symbols-outlined text-[18px]">cloud_done</span>
          <span>Attendance for this date is saved.</span>
        </div>
      )}

      {saveError && (
        <div role="alert" className="p-3 rounded-lg bg-error-container text-on-error-container text-xs font-bold flex items-center gap-2">
          <span className="material-symbols-outlined text-[18px]">error</span>
          <span>{saveError}</span>
        </div>
      )}

      {!loading && lockedForTeachers && (
        <div className="p-3 rounded-lg bg-amber-50 border border-amber-300 text-amber-900 text-xs font-semibold flex items-center gap-2">
          <span className="material-symbols-outlined text-[18px]">lock</span>
          <span>
            Attendance Submitted — Locked for teachers. Use <strong>Admin Correction</strong> to make changes. Every correction requires a reason and is audit-logged.
          </span>
        </div>
      )}

      {/* Control Bar */}
      <div className="p-4 rounded-xl bg-surface-container-lowest shadow-sm border border-surface-container-high/40 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <label htmlFor="attendance-select-class-cohort-1" className="block text-[11px] font-bold text-on-surface-variant uppercase tracking-wider mb-1">
              Select Class Cohort
            </label>
            <select id="attendance-select-class-cohort-1"
              value={selectedClassId}
              onChange={(e) => {
                setSelectedClassId(e.target.value);
                setSelectedSubjectId("");
              }}
              className="h-9 px-3 rounded-lg bg-surface-container-low text-xs font-bold text-on-surface border border-outline-variant/40 focus:outline-none focus:ring-2 focus:ring-secondary/20"
            >
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.displayName} ({c.studentCount} students)
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="attendance-select-register" className="block text-[11px] font-bold text-on-surface-variant uppercase tracking-wider mb-1">
              Register
            </label>
            <select id="attendance-select-register"
              value={selectedSubjectId}
              onChange={(e) => setSelectedSubjectId(e.target.value)}
              className="h-9 px-3 rounded-lg bg-surface-container-low text-xs font-bold text-on-surface border border-outline-variant/40 focus:outline-none focus:ring-2 focus:ring-secondary/20"
            >
              <option value="">Daily Register</option>
              {(classes.find((c) => c.id === selectedClassId)?.subjects || []).map((s: any) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.teacherName})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="attendance-attendance-date-2" className="block text-[11px] font-bold text-on-surface-variant uppercase tracking-wider mb-1">
              Attendance Date
            </label>
            <input id="attendance-attendance-date-2"
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="h-9 px-3 rounded-lg bg-surface-container-low text-xs font-semibold text-on-surface border border-outline-variant/40 focus:outline-none focus:ring-2 focus:ring-secondary/20"
            >
            </input>
          </div>
        </div>

        {/* Live Attendance Pills */}
        <div className="flex items-center gap-2">
          <div className="px-3 py-1.5 rounded-lg bg-tertiary-container/10 text-on-tertiary-container text-xs font-bold flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-on-tertiary-container"></span>
            <span>{presentCount} Present</span>
          </div>
          <div className="px-3 py-1.5 rounded-lg bg-error-container text-on-error-container text-xs font-bold flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-error"></span>
            <span>{absentCount} Absent</span>
          </div>
          <div className="px-3 py-1.5 rounded-lg bg-amber-100 text-amber-800 text-xs font-bold flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-amber-600"></span>
            <span>{lateCount} Late</span>
          </div>
          <div className="px-3 py-1.5 rounded-lg bg-secondary/10 text-secondary text-xs font-bold flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-secondary"></span>
            <span>{leaveCount} Leave</span>
          </div>
          <div className="px-3 py-1.5 rounded-lg bg-surface-container text-on-surface text-xs font-bold">
            Rate: {percentage}%
          </div>
        </div>
      </div>

      {/* Student Roll Call Register Table */}
      <div className="bg-surface-container-lowest rounded-xl shadow-sm border border-surface-container-high/40 overflow-hidden">
        {loading ? (
          <div className="p-12 flex flex-col items-center justify-center space-y-3">
            <div className="w-8 h-8 border-3 border-secondary border-t-transparent rounded-full animate-spin"></div>
            <p className="text-xs text-on-surface-variant">Loading class roster...</p>
          </div>
        ) : roster.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <span className="material-symbols-outlined text-4xl text-outline-variant">how_to_reg</span>
            <p className="text-sm font-semibold text-on-surface">No students enrolled in this cohort</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-surface-container-low text-on-surface-variant font-label-sm text-[11px] uppercase tracking-wider border-b border-surface-container-high/40">
                  <th className="py-3 px-4 font-bold">Roll #</th>
                  <th className="py-3 px-4 font-bold">Student Name</th>
                  <th className="py-3 px-4 font-bold">Admission #</th>
                  <th className="py-3 px-4 font-bold text-center">Status Selection</th>
                  <th className="py-3 px-4 font-bold">Remarks / Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-container-low">
                {roster.map((item) => (
                  <tr key={item.studentId} className="hover:bg-surface-container-low/40 transition-colors">
                    <td className="py-3 px-4 font-mono font-bold text-on-surface">{item.rollNumber}</td>
                    <td className="py-3 px-4 font-bold text-on-surface">
                      <span className="inline-flex items-center gap-1">
                        {item.name}
                        {item.lockedForTeachers && (
                          <span className="material-symbols-outlined text-[14px] text-on-surface-variant" title="Locked for teachers (submitted — admin correction required)" aria-label="Locked for teachers">
                            lock
                          </span>
                        )}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-mono text-on-surface-variant">{item.admissionNumber}</td>

                    {/* Interactive Status Buttons — Admin can always edit */}
                    <td className="py-3 px-4">
                      <div className="flex items-center justify-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleStatusChange(item.studentId, "PRESENT")}
                          className={`px-2.5 py-1 rounded text-xs font-bold transition-all ${
                            item.status === "PRESENT"
                              ? "bg-on-tertiary-container text-white shadow-sm"
                              : "bg-surface-container hover:bg-surface-container-high text-on-surface-variant"
                          }`}
                        >
                          P
                        </button>
                        <button
                          type="button"
                          onClick={() => handleStatusChange(item.studentId, "LATE")}
                          className={`px-2.5 py-1 rounded text-xs font-bold transition-all ${
                            item.status === "LATE"
                              ? "bg-amber-600 text-white shadow-sm"
                              : "bg-surface-container hover:bg-surface-container-high text-on-surface-variant"
                          }`}
                        >
                          L
                        </button>
                        <button
                          type="button"
                          onClick={() => handleStatusChange(item.studentId, "ABSENT")}
                          className={`px-2.5 py-1 rounded text-xs font-bold transition-all ${
                            item.status === "ABSENT"
                              ? "bg-error text-white shadow-sm"
                              : "bg-surface-container hover:bg-surface-container-high text-on-surface-variant"
                          }`}
                        >
                          A
                        </button>
                        <button
                          type="button"
                          onClick={() => handleStatusChange(item.studentId, "LEAVE")}
                          className={`px-2.5 py-1 rounded text-xs font-bold transition-all ${
                            item.status === "LEAVE"
                              ? "bg-secondary text-white shadow-sm"
                              : "bg-surface-container hover:bg-surface-container-high text-on-surface-variant"
                          }`}
                        >
                          LV
                        </button>
                      </div>
                    </td>

                    {/* Remarks input */}
                    <td className="py-3 px-4">
                      <input
                        type="text"
                        value={item.remarks}
                        onChange={(e) => handleRemarksChange(item.studentId, e.target.value)}
                        placeholder="Add remark..."
                        className="w-full h-8 px-2.5 rounded bg-surface-container-low text-xs text-on-surface border border-outline-variant/30 focus:outline-none focus:border-secondary"
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Admin Correction Modal */}
      {showCorrectionModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-surface rounded-2xl shadow-xl w-full max-w-md p-6 flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-headline-sm text-lg font-bold text-on-surface flex items-center gap-2">
                  <span className="material-symbols-outlined text-error text-[22px]">edit_note</span>
                  Admin Attendance Correction
                </h2>
                <p className="text-xs text-on-surface-variant mt-0.5">
                  Corrections to locked (submitted) attendance require a written reason. This action is audit-logged.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCorrectionModal(false)}
                className="p-1 rounded-lg hover:bg-surface-container text-on-surface-variant"
                aria-label="Close"
              >
                <span className="material-symbols-outlined text-[20px]">close</span>
              </button>
            </div>

            <div className="p-3 rounded-lg bg-error-container/20 border border-error/30 text-on-error-container text-xs">
              <strong>Class:</strong> {classes.find((c) => c.id === selectedClassId)?.displayName || selectedClassId} &nbsp;|&nbsp;
              <strong>Date:</strong> {selectedDate} &nbsp;|&nbsp;
              <strong>Records:</strong> {roster.length} students
            </div>

            <div>
              <label className="block text-xs font-bold text-on-surface mb-1" htmlFor="correction-reason">
                Correction Reason <span className="text-error">*</span>
              </label>
              <textarea
                id="correction-reason"
                value={correctionReason}
                onChange={(e) => setCorrectionReason(e.target.value)}
                placeholder="Explain why this attendance needs to be corrected (e.g. 'Student was present but marked absent in error')..."
                rows={3}
                className="w-full px-3 py-2 rounded-lg bg-surface-container-low text-xs text-on-surface border border-outline-variant/40 focus:outline-none focus:ring-2 focus:ring-error/30 resize-none"
              />
              <p className="text-[10px] text-on-surface-variant mt-1">
                Minimum 3 characters. This reason will be stored in the audit log.
              </p>
            </div>

            {correctionError && (
              <div className="p-2 rounded-lg bg-error-container text-on-error-container text-xs font-semibold flex items-center gap-1">
                <span className="material-symbols-outlined text-[16px]">error</span>
                {correctionError}
              </div>
            )}

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCorrectionModal(false)}
                className="px-4 py-2 rounded-lg bg-surface-container text-on-surface text-xs font-semibold hover:bg-surface-container-high"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleCorrection}
                disabled={correcting || correctionReason.trim().length < 3}
                className="px-4 py-2 rounded-lg bg-error text-white text-xs font-semibold hover:bg-error/90 disabled:opacity-50 flex items-center gap-1.5"
              >
                <span className="material-symbols-outlined text-[16px]">verified_user</span>
                <span>{correcting ? "Applying Correction..." : "Apply Correction & Audit Log"}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
