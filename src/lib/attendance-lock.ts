import type { AttendanceDoc, UserRole } from "@/lib/firebase/types";

/**
 * Attendance locking.
 *
 * IMMEDIATE LOCK POLICY: Once a teacher submits attendance, it is permanently locked for
 * teachers immediately. Only an ADMIN can correct it afterward (via the Admin Correction API
 * at /api/admin/attendance-correction), which requires a correction reason and writes an audit
 * log entry. Enforced server-side in /api/attendance; pages only mirror this state.
 *
 * A teacher MAY create a new attendance record for today's date or yesterday's (within 24h PKT
 * window) if no record yet exists — this prevents backfilling old dates while still allowing
 * the class incharge to submit after-school if needed.
 *
 * The ATTENDANCE_TEACHER_EDIT_WINDOW_MS constant is preserved for the academic-session test
 * compatibility and for the "can teacher create for this date" check.
 */
export const ATTENDANCE_TEACHER_EDIT_WINDOW_MS = 24 * 60 * 60 * 1000;

/** Roles allowed to edit attendance after it has been submitted/locked. */
export function canOverrideAttendanceLock(role: UserRole): boolean {
  return role === "ADMIN";
}

/**
 * ISO timestamp at which the record locks for teachers.
 * Under the immediate-lock policy, a saved record locks at the moment it is created
 * (i.e. lockTime === createdAt), so teachers cannot re-edit after a successful save.
 * Returns null only if the record has no usable timestamp (treated as locked, fail-closed).
 */
export function attendanceLockTime(record: Pick<AttendanceDoc, "createdAt" | "updatedAt">): string | null {
  const markedAt = Date.parse(record.createdAt || record.updatedAt || "");
  if (Number.isNaN(markedAt)) return null;
  // Immediate lock: the record locks the instant it is created (offset = 0).
  return new Date(markedAt).toISOString();
}

/**
 * Whether an attendance record is locked for a teacher.
 * Under the immediate-lock policy every saved record is locked — teachers cannot edit after save.
 * A record with no usable timestamp is treated as locked (fail closed).
 */
export function isAttendanceLockedForTeacher(
  record: Pick<AttendanceDoc, "createdAt" | "updatedAt">,
  now: number = Date.now()
): boolean {
  const lockTime = attendanceLockTime(record);
  if (!lockTime) return true;
  // now >= lockTime is always true because lockTime === createdAt (past).
  return now >= Date.parse(lockTime);
}

/**
 * Whether a teacher may create a NEW attendance record for this YYYY-MM-DD date.
 * The date must not be earlier than the PKT (Asia/Karachi, UTC+5) calendar date 24 hours ago.
 * This prevents backfilling: a teacher cannot submit attendance for dates more than 24 hours ago.
 * Once submitted, the record locks immediately — this function only guards the CREATION step.
 */
export function isAttendanceDateOpenForTeacher(date: string, now: number = Date.now()): boolean {
  const earliest = new Date(now - ATTENDANCE_TEACHER_EDIT_WINDOW_MS)
    .toLocaleDateString("en-CA", { timeZone: "Asia/Karachi" }); // en-CA gives YYYY-MM-DD
  return date >= earliest;
}
