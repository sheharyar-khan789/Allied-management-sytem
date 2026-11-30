import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/firebase/server-auth";
import {
  getAttendanceServer,
  getClassesServer,
  getStudentsServer,
  saveAttendanceBulkServer,
  createAuditLogServer,
} from "@/lib/firebase/server-db";
import { AttendanceDoc } from "@/lib/firebase/types";
import { validateDateString } from "@/lib/date-utils";
import { serviceBusyResponseFor } from "@/lib/firebase/firestore-errors";
import { z } from "zod";
import { parseJsonBody } from "@/lib/input-validation";

const correctionSchema = z.object({
  classId: z.string().trim().min(1, "classId is required").max(256),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "date must be YYYY-MM-DD"),
  reason: z.string().trim().min(3, "A correction reason of at least 3 characters is required.").max(500),
  records: z.array(z.object({
    studentId: z.string().trim().min(1).max(256),
    status: z.enum(["PRESENT", "LATE", "ABSENT", "LEAVE"]),
    remarks: z.string().max(500).optional().default(""),
  })).min(1, "At least one record is required."),
  subjectId: z.string().trim().max(256).optional(),
});

/**
 * POST /api/admin/attendance-correction
 *
 * ADMIN-only endpoint that allows an authorized administrator to correct locked (submitted)
 * student attendance. Every correction:
 *  - Requires a written reason (min 3 chars).
 *  - Preserves the original createdAt / recordedBy fields.
 *  - Writes a correctionHistory entry to each modified attendance record.
 *  - Creates an audit log entry with previous and updated values.
 *  - Enforces schoolId tenant isolation.
 *  - Verifies class ownership within this school.
 *  - Is never accessible to TEACHER role.
 */
export async function POST(req: NextRequest) {
  try {
    const authUser = await requireAuth(req, ["ADMIN"]);

    const parsed = await parseJsonBody(req, correctionSchema);
    if (!parsed.ok) return parsed.response;
    const { classId, date, reason, records, subjectId } = parsed.data;

    // Strict date validation
    const dateStr = validateDateString(date);
    if (!dateStr) {
      return NextResponse.json({ error: "date is not a valid calendar date." }, { status: 400 });
    }

    // Verify class belongs to this school
    const [classes, studentsInClass] = await Promise.all([
      getClassesServer(authUser.schoolId),
      getStudentsServer(authUser.schoolId, classId),
    ]);
    const classBelongsToSchool = classes.some((c) => c.id === classId);
    if (!classBelongsToSchool) {
      return NextResponse.json({ error: "Class not found for this school." }, { status: 404 });
    }

    // Verify every studentId belongs to this class
    const validStudentIds = new Set(studentsInClass.map((s) => s.id));
    const invalidRecord = records.find((r) => !validStudentIds.has(r.studentId));
    if (invalidRecord) {
      return NextResponse.json(
        { error: "One or more students in the roster do not belong to this class." },
        { status: 403 }
      );
    }

    const resolvedSubjectId = typeof subjectId === "string" && subjectId.trim() ? subjectId.trim() : null;

    // Load existing records
    const existingRecords = await getAttendanceServer(
      authUser.schoolId, dateStr, classId, undefined, undefined, undefined,
      { subjectId: resolvedSubjectId }
    );
    const existingByStudent = new Map(existingRecords.map((r) => [r.studentId, r]));

    const nowIso = new Date().toISOString();
    const attendanceDocs: AttendanceDoc[] = [];

    // Track changes for audit log
    const auditChanges: { studentId: string; previous: string | null; updated: string }[] = [];

    for (const r of records) {
      const remarks = r.remarks || "";
      const existing = existingByStudent.get(r.studentId);

      if (existing) {
        const changed = existing.status !== r.status || (existing.remarks || "") !== remarks;
        if (!changed) continue;

        // Append to correctionHistory (never overwrite)
        const correctionHistory = [
          ...(existing as any).correctionHistory || [],
          {
            at: nowIso,
            by: authUser.uid,
            byName: authUser.name || authUser.email,
            reason,
            previousStatus: existing.status,
            newStatus: r.status,
            previousRemarks: existing.remarks || "",
            newRemarks: remarks,
          },
        ];

        auditChanges.push({
          studentId: r.studentId,
          previous: existing.status,
          updated: r.status,
        });

        attendanceDocs.push({
          ...existing,
          status: r.status,
          remarks,
          updatedBy: authUser.uid,
          updatedAt: nowIso,
          correctionHistory,
        } as AttendanceDoc & { correctionHistory: any[] });
      } else {
        // Admin can backfill a record that was never submitted
        const newId = resolvedSubjectId
          ? `${authUser.schoolId}_${classId}_${resolvedSubjectId}_${r.studentId}_${dateStr}`
          : `${authUser.schoolId}_${classId}_${r.studentId}_${dateStr}`;

        auditChanges.push({
          studentId: r.studentId,
          previous: null,
          updated: r.status,
        });

        attendanceDocs.push({
          id: newId,
          schoolId: authUser.schoolId,
          classId,
          ...(resolvedSubjectId ? { subjectId: resolvedSubjectId } : {}),
          studentId: r.studentId,
          date: dateStr,
          status: r.status,
          remarks,
          recordedBy: authUser.uid,
          createdAt: nowIso,
          updatedAt: nowIso,
          correctionHistory: [{
            at: nowIso,
            by: authUser.uid,
            byName: authUser.name || authUser.email,
            reason,
            previousStatus: null,
            newStatus: r.status,
          }],
        } as AttendanceDoc & { correctionHistory: any[] });
      }
    }

    if (attendanceDocs.length === 0) {
      return NextResponse.json({ success: true, message: "No attendance changes to apply." });
    }

    await saveAttendanceBulkServer(attendanceDocs, existingRecords);

    // Audit log with full before/after detail
    const changesSummary = auditChanges
      .map((c) => `${c.studentId}: ${c.previous ?? "NEW"} → ${c.updated}`)
      .join("; ");

    await createAuditLogServer(
      authUser.schoolId,
      authUser.uid,
      authUser.email,
      authUser.role,
      "ADMIN_ATTENDANCE_CORRECTION",
      "ATTENDANCE",
      classId,
      `Admin correction on ${dateStr}${resolvedSubjectId ? ` (subject ${resolvedSubjectId})` : ""}. ` +
        `Reason: "${reason}". ` +
        `Changes (${attendanceDocs.length}): ${changesSummary}`
    );

    return NextResponse.json({
      success: true,
      corrected: attendanceDocs.length,
      message: `Attendance corrected successfully. ${attendanceDocs.length} record(s) updated.`,
    });
  } catch (error: any) {
    if (error instanceof Response) return error;
    const busy = serviceBusyResponseFor(error, "/api/admin/attendance-correction");
    if (busy) return busy;
    console.error("Admin attendance correction error:", error);
    return NextResponse.json({ error: "Failed to apply attendance correction." }, { status: 500 });
  }
}
