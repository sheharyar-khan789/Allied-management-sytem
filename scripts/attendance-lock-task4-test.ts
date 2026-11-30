/**
 * Attendance Lock System Tests — Task 4/5
 *
 * Tests:
 * 1.  Teacher can submit attendance for an authorized (incharge) class.
 * 2.  Attendance locks immediately after first save (no editing window).
 * 3.  Teacher cannot edit a locked (submitted) record.
 * 4.  Teacher cannot change status of a locked record.
 * 5.  Teacher cannot backfill an old date.
 * 6.  Admin can correct locked attendance.
 * 7.  Admin correction requires a reason (rejected without it).
 * 8.  Admin correction writes audit log / correctionHistory.
 * 9.  Admin can override without editing window restriction.
 * 10. Cross-school attendance access is rejected.
 * 11. Unauthorized teacher (not incharge) cannot access attendance.
 * 12. Duplicate no-change submission is a no-op (not an error).
 */

import { NextRequest } from "next/server";
import { GET as attendanceGet, POST as attendancePost } from "../src/app/api/attendance/route";
import { POST as correctionPost } from "../src/app/api/admin/attendance-correction/route";
import { createSessionCookieServer } from "../src/lib/firebase/server-auth";
import {
  createUserServer,
  getAttendanceServer,
  saveClassServer,
  saveStudentServer,
  saveTeacherServer,
  updateSchoolSettingsServer,
  saveAttendanceRecordServer,
} from "../src/lib/firebase/server-db";
import {
  isAttendanceLockedForTeacher,
  isAttendanceDateOpenForTeacher,
  attendanceLockTime,
  ATTENDANCE_TEACHER_EDIT_WINDOW_MS,
} from "../src/lib/attendance-lock";
import { ClassDoc, SchoolSettingsDoc, StudentDoc, TeacherDoc } from "../src/lib/firebase/types";

async function run() {
  console.log("================================================");
  console.log("TASK 4/5 — ATTENDANCE LOCK SYSTEM TESTS");
  console.log("================================================");

  let passed = 0;
  let failed = 0;
  function assert(condition: boolean, name: string) {
    if (condition) {
      console.log(`  [PASS] ${name}`);
      passed++;
    } else {
      console.error(`  [FAIL] ${name}`);
      failed++;
    }
  }

  const schoolId = "school-att-lock-task4";
  const schoolId2 = "school-att-lock-task4-b"; // Cross-school
  const now = new Date().toISOString();
  const today = now.split("T")[0];
  const HOUR = 60 * 60 * 1000;

  // ---------------------------------------------------------------------------
  // Setup
  // ---------------------------------------------------------------------------
  const settings: SchoolSettingsDoc = {
    id: schoolId, schoolId, schoolName: "Lock Test School", campusName: "Main Campus",
    motto: "", address: "", phone: "", email: "admin@locktest.school", principalName: "Principal",
    academicYear: "2026-2027", gradingScale: [], updatedAt: now,
  };
  await updateSchoolSettingsServer(settings);
  await updateSchoolSettingsServer({ ...settings, id: schoolId2, schoolId: schoolId2, email: "admin@locktest2.school" });

  const cls: ClassDoc = {
    id: "cls-att-lock-1", schoolId, name: "Grade 5", section: "A", numericLevel: 5, capacity: 30,
    classTeacherId: "tch-att-lock-1",
    academicYear: "2026-2027", createdAt: now, updatedAt: now,
  };
  await saveClassServer(cls);

  const teacher: TeacherDoc = {
    id: "tch-att-lock-1", schoolId, employeeId: "EMP-ATL-1", fullName: "Lock Teacher",
    email: "teacher@locktest.school", phone: "0300", designation: "Teacher", department: "Science",
    qualification: "B.Ed", status: "ACTIVE", assignedClassIds: [cls.id], assignedSubjectIds: [],
    weeklyLoad: 10, createdAt: now, updatedAt: now,
  };
  await saveTeacherServer(teacher);
  await createUserServer({
    uid: "uid-att-lock-teacher", email: teacher.email, role: "TEACHER", schoolId,
    teacherId: teacher.id, name: teacher.fullName, status: "ACTIVE", createdAt: now, updatedAt: now,
  });

  // Teacher NOT incharge of any class (unauthorized)
  const otherTeacher: TeacherDoc = {
    id: "tch-att-lock-2", schoolId, employeeId: "EMP-ATL-2", fullName: "Other Teacher",
    email: "other@locktest.school", phone: "0301", designation: "Teacher", department: "Math",
    qualification: "M.Sc", status: "ACTIVE", assignedClassIds: [], assignedSubjectIds: [],
    weeklyLoad: 5, createdAt: now, updatedAt: now,
  };
  await saveTeacherServer(otherTeacher);
  await createUserServer({
    uid: "uid-att-lock-other", email: otherTeacher.email, role: "TEACHER", schoolId,
    teacherId: otherTeacher.id, name: otherTeacher.fullName, status: "ACTIVE", createdAt: now, updatedAt: now,
  });

  const student: StudentDoc = {
    id: "std-att-lock-1", schoolId, classId: cls.id, admissionNo: "ATL-001", rollNo: "1",
    fullName: "Lock Student", fatherName: "Father", gender: "MALE", status: "ACTIVE",
    guardianName: "Guardian", guardianRelation: "Father", guardianPhone: "0300",
    section: "A", monthlyFee: 1000, discount: 0, createdAt: now, updatedAt: now,
  } as StudentDoc;
  await saveStudentServer(student);

  const teacherToken = await createSessionCookieServer({
    uid: "uid-att-lock-teacher", email: teacher.email, role: "TEACHER", schoolId,
    teacherId: teacher.id, name: teacher.fullName,
  });
  const otherTeacherToken = await createSessionCookieServer({
    uid: "uid-att-lock-other", email: otherTeacher.email, role: "TEACHER", schoolId,
    teacherId: otherTeacher.id, name: otherTeacher.fullName,
  });
  const adminToken = await createSessionCookieServer({
    uid: "uid-att-lock-admin", email: "admin@locktest.school", role: "ADMIN", schoolId, name: "Admin",
  });
  const crossSchoolAdminToken = await createSessionCookieServer({
    uid: "uid-att-lock-admin2", email: "admin@locktest2.school", role: "ADMIN", schoolId: schoolId2, name: "Admin2",
  });

  function req(token: string, url: string, body?: unknown) {
    const headers = new Headers({ cookie: `allied_session=${token}` });
    if (body) headers.set("content-type", "application/json");
    return new NextRequest(url, {
      method: body ? "POST" : "GET",
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
  }

  const markAttendance = (token: string, date: string, status: string) =>
    attendancePost(req(token, "http://x/api/attendance", {
      classId: cls.id, date, records: [{ studentId: student.id, status, remarks: "" }],
    }));

  const correctAttendance = (token: string, date: string, status: string, reason: string) =>
    correctionPost(req(token, "http://x/api/admin/attendance-correction", {
      classId: cls.id, date,
      records: [{ studentId: student.id, status, remarks: "" }],
      reason,
    }));

  // ---------------------------------------------------------------------------
  // Unit tests: lock functions
  // ---------------------------------------------------------------------------
  console.log("\n[UNIT] Lock function behavior:");
  const t0 = Date.now();
  const rec = { createdAt: new Date(t0).toISOString(), updatedAt: new Date(t0).toISOString() };
  assert(
    isAttendanceLockedForTeacher(rec, t0 + 1),
    "Immediate-lock: record is locked 1ms after creation"
  );
  assert(
    isAttendanceLockedForTeacher(rec, t0),
    "Immediate-lock: record is locked at creation time (now === createdAt)"
  );
  assert(
    attendanceLockTime(rec) === rec.createdAt,
    "Immediate-lock: lockTime equals createdAt (no offset)"
  );
  assert(
    isAttendanceLockedForTeacher({ createdAt: "", updatedAt: "" }, t0),
    "Lock rule: record with no timestamp fails closed (locked)"
  );
  assert(
    isAttendanceDateOpenForTeacher(today, t0),
    "Date-open: today's date is open for a new record"
  );
  const oldDate = new Date(t0 - 48 * HOUR).toISOString().split("T")[0];
  assert(
    !isAttendanceDateOpenForTeacher(oldDate, t0),
    "Date-open: a date >24h ago is not open for new creation"
  );

  // ---------------------------------------------------------------------------
  // Integration tests
  // ---------------------------------------------------------------------------
  console.log("\n[INTEGRATION] End-to-end lock & correction:");

  // Test 1: Teacher can submit attendance for authorized class
  const submitRes = await markAttendance(teacherToken, today, "PRESENT");
  assert(submitRes.status === 200, "1. Teacher can submit attendance for incharge class");

  // Test 2: Record is immediately locked after save
  const getRes = await attendanceGet(req(teacherToken, `http://x/api/attendance?classId=${cls.id}&date=${today}`)).then((r) => r.json());
  assert(getRes.locked === true && getRes.roster[0].editable === false, "2. Register is immediately locked for teacher after submission");

  // Test 3: Teacher cannot edit a locked record (status change)
  const editRes = await markAttendance(teacherToken, today, "ABSENT");
  assert(editRes.status === 403, "3. Teacher cannot change status of a locked/submitted record");

  // Test 4: Locked record is unchanged after rejected edit
  const afterEdit = (await getAttendanceServer(schoolId, today, cls.id))[0];
  assert(afterEdit?.status === "PRESENT", "4. Locked record is unchanged after rejected teacher edit");

  // Test 5: Teacher cannot backfill old date
  const oldMarkRes = await markAttendance(teacherToken, oldDate, "PRESENT");
  assert(oldMarkRes.status === 403, "5. Teacher cannot backfill attendance for a date older than 24h");

  // Test 6: Admin correction requires a reason
  const corrNoReasonRes = await correctionPost(req(adminToken, "http://x/api/admin/attendance-correction", {
    classId: cls.id, date: today,
    records: [{ studentId: student.id, status: "ABSENT", remarks: "" }],
    reason: "ab", // too short (< 3 chars)
  }));
  assert(corrNoReasonRes.status === 400, "6. Admin correction rejected without valid reason (< 3 chars)");

  // Test 7: Admin can correct locked attendance with valid reason
  const corrRes = await correctAttendance(adminToken, today, "ABSENT", "Student was recorded incorrectly by teacher");
  assert(corrRes.status === 200, "7. Admin can correct locked attendance with a valid reason");

  // Test 8: Corrected record reflects new status and has correctionHistory
  const corrected = (await getAttendanceServer(schoolId, today, cls.id))[0] as any;
  assert(
    corrected?.status === "ABSENT" &&
    Array.isArray(corrected?.correctionHistory) &&
    corrected.correctionHistory.length >= 1 &&
    corrected.correctionHistory[0].reason === "Student was recorded incorrectly by teacher",
    "8. Corrected record has new status and correctionHistory with reason"
  );

  // Test 9: Admin can backfill an old date
  const adminOldMarkRes = await correctAttendance(adminToken, oldDate, "PRESENT", "Missed attendance from last week");
  assert(adminOldMarkRes.status === 200, "9. Admin can apply correction for an old date");

  // Test 10: Cross-school admin cannot correct this school's records
  const crossSchoolCorrRes = await correctionPost(req(crossSchoolAdminToken, "http://x/api/admin/attendance-correction", {
    classId: cls.id, date: today,
    records: [{ studentId: student.id, status: "PRESENT", remarks: "" }],
    reason: "Cross school tampering attempt",
  }));
  assert(crossSchoolCorrRes.status === 404, "10. Cross-school admin cannot correct another school's attendance");

  // Test 11: Unauthorized teacher (not incharge) cannot access attendance
  const unauthorizedGet = await attendanceGet(req(otherTeacherToken, `http://x/api/attendance?classId=${cls.id}&date=${today}`));
  assert(unauthorizedGet.status === 403, "11. Non-incharge teacher cannot read this class's attendance");

  const unauthorizedMark = await markAttendance(otherTeacherToken, today, "PRESENT");
  assert(unauthorizedMark.status === 403, "11b. Non-incharge teacher cannot mark this class's attendance");

  // Test 12: Duplicate no-change submission is a no-op
  const noopRes = await markAttendance(adminToken, today, "ABSENT"); // same as corrected status
  const noopJson = await noopRes.json();
  assert(noopRes.status === 200 && noopJson.saved === 0, "12. Re-submitting same values is a no-op (0 changes)");

  // Test 13: Direct POST /api/attendance by Admin on locked record also requires reason
  const directNoReason = await attendancePost(req(adminToken, "http://x/api/attendance", {
    classId: cls.id, date: today, records: [{ studentId: student.id, status: "LATE", remarks: "" }],
  }));
  assert(directNoReason.status === 400, "13. Direct POST /api/attendance by Admin on locked record requires reason (400)");

  const directWithReason = await attendancePost(req(adminToken, "http://x/api/attendance", {
    classId: cls.id, date: today, reason: "Direct API admin correction",
    records: [{ studentId: student.id, status: "LATE", remarks: "" }],
  }));
  assert(directWithReason.status === 200, "13b. Direct POST /api/attendance by Admin succeeds with valid reason");

  console.log("\n================================================");
  console.log(`ATTENDANCE LOCK TESTS: ${passed} PASSED, ${failed} FAILED`);
  console.log("================================================");
  if (failed > 0) process.exitCode = 1;
}

run().catch((e) => {
  console.error("Test run crashed:", e);
  process.exitCode = 1;
});
