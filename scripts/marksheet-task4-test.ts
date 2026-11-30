/**
 * Class-Wise Mark Sheet Tests — Task 4/5
 *
 * Tests:
 * 1.  Admin can access all school classes via meta endpoint.
 * 2.  Admin can generate mark sheet for any class.
 * 3.  All active students appear in the mark sheet.
 * 4.  All applicable subjects appear dynamically.
 * 5.  Marks are correctly matched to student+subject.
 * 6.  Missing marks show as null (not fabricated as 0).
 * 7.  Totals and percentages match existing calculation logic.
 * 8.  Class Incharge teacher can view their own class.
 * 9.  Non-incharge teacher gets 403 accessing mark sheet data.
 * 10. Teacher cannot access another class by changing classId.
 * 11. PDF flag is ADMIN-only (teacher gets 403).
 * 12. Cross-school class access is rejected.
 * 13. Mark sheet respects active student filter.
 * 14. Meta endpoint shows correct incharge class for teacher.
 */

import { NextRequest } from "next/server";
import { GET as marksheetGet } from "../src/app/api/marksheets/route";
import { createSessionCookieServer } from "../src/lib/firebase/server-auth";
import {
  createUserServer,
  saveClassServer,
  saveStudentServer,
  saveTeacherServer,
  saveExamServer,
  saveExamScheduleServer,
  saveExamResultServer,
  getSubjectsServer,
  saveSubjectServer,
  updateSchoolSettingsServer,
} from "../src/lib/firebase/server-db";
import { ClassDoc, ExamDoc, SchoolSettingsDoc, StudentDoc, SubjectDoc, TeacherDoc } from "../src/lib/firebase/types";
import { summarizeResults, resolveGradingScale } from "../src/lib/exam-results";

async function run() {
  console.log("================================================");
  console.log("TASK 4/5 — CLASS-WISE MARK SHEET TESTS");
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

  const schoolId = "school-marksheet-task4";
  const schoolId2 = "school-marksheet-task4-b";
  const now = new Date().toISOString();

  // ---------------------------------------------------------------------------
  // Setup
  // ---------------------------------------------------------------------------
  const settings: SchoolSettingsDoc = {
    id: schoolId, schoolId, schoolName: "Mark Sheet Test School", campusName: "Main Campus",
    motto: "", address: "", phone: "", email: "admin@ms.school", principalName: "Principal",
    academicYear: "2026-2027", gradingScale: [], updatedAt: now,
  };
  await updateSchoolSettingsServer(settings);
  await updateSchoolSettingsServer({ ...settings, id: schoolId2, schoolId: schoolId2, email: "admin@ms2.school" });

  // Class 1 (with incharge teacher)
  const cls1: ClassDoc = {
    id: "cls-ms-1", schoolId, name: "Class 5", section: "A", numericLevel: 5, capacity: 30,
    classTeacherId: "tch-ms-incharge", classTeacherName: "Incharge Teacher",
    academicYear: "2026-2027", createdAt: now, updatedAt: now,
  };
  // Class 2 (different class — teacher should NOT see this)
  const cls2: ClassDoc = {
    id: "cls-ms-2", schoolId, name: "Class 6", section: "A", numericLevel: 6, capacity: 30,
    classTeacherId: "tch-ms-someone-else", classTeacherName: "Someone Else",
    academicYear: "2026-2027", createdAt: now, updatedAt: now,
  };
  await saveClassServer(cls1);
  await saveClassServer(cls2);

  // Subjects for class 1
  const sub1: SubjectDoc = {
    id: "sub-ms-eng", schoolId, classId: cls1.id, name: "English", code: "ENG",
    teacherId: "tch-ms-incharge", credits: 3, createdAt: now, updatedAt: now,
  };
  const sub2: SubjectDoc = {
    id: "sub-ms-math", schoolId, classId: cls1.id, name: "Mathematics", code: "MATH",
    teacherId: "tch-ms-incharge", credits: 3, createdAt: now, updatedAt: now,
  };
  await saveSubjectServer(sub1);
  await saveSubjectServer(sub2);

  // Students (2 active, 1 inactive)
  const stu1: StudentDoc = {
    id: "stu-ms-1", schoolId, classId: cls1.id, admissionNo: "MS-001", rollNo: "1",
    fullName: "Alpha Student", fatherName: "Father", gender: "MALE", status: "ACTIVE",
    guardianName: "Guardian", guardianRelation: "Father", guardianPhone: "0300",
    section: "A", monthlyFee: 1000, discount: 0, createdAt: now, updatedAt: now,
  } as StudentDoc;
  const stu2: StudentDoc = {
    id: "stu-ms-2", schoolId, classId: cls1.id, admissionNo: "MS-002", rollNo: "2",
    fullName: "Beta Student", fatherName: "Father", gender: "FEMALE", status: "ACTIVE",
    guardianName: "Guardian", guardianRelation: "Father", guardianPhone: "0301",
    section: "A", monthlyFee: 1000, discount: 0, createdAt: now, updatedAt: now,
  } as StudentDoc;
  const stuInactive: StudentDoc = {
    id: "stu-ms-inactive", schoolId, classId: cls1.id, admissionNo: "MS-003", rollNo: "3",
    fullName: "Inactive Student", fatherName: "Father", gender: "MALE", status: "INACTIVE",
    guardianName: "Guardian", guardianRelation: "Father", guardianPhone: "0302",
    section: "A", monthlyFee: 1000, discount: 0, createdAt: now, updatedAt: now,
  } as StudentDoc;
  await saveStudentServer(stu1);
  await saveStudentServer(stu2);
  await saveStudentServer(stuInactive);

  // Exam
  const exam: ExamDoc = {
    id: "exam-ms-1", schoolId, name: "First Term 2026-27", term: "FIRST_TERM",
    session: "2026-2027", startDate: "2026-10-01", endDate: "2026-10-10",
    status: "PUBLISHED", createdAt: now, updatedAt: now,
  };
  await saveExamServer(exam);

  // Schedule (exam → class → subjects)
  await saveExamScheduleServer({
    id: `${schoolId}_${exam.id}_${cls1.id}_${sub1.id}`, schoolId, examId: exam.id,
    classId: cls1.id, subjectId: sub1.id, subjectName: "English",
    examDate: "2026-10-01", startTime: "09:00", endTime: "11:00",
    totalMarks: 100, passingMarks: 40, createdAt: now,
  });
  await saveExamScheduleServer({
    id: `${schoolId}_${exam.id}_${cls1.id}_${sub2.id}`, schoolId, examId: exam.id,
    classId: cls1.id, subjectId: sub2.id, subjectName: "Mathematics",
    examDate: "2026-10-02", startTime: "09:00", endTime: "11:00",
    totalMarks: 100, passingMarks: 40, createdAt: now,
  });

  // Results: stu1 has both subjects; stu2 has only English (Math is missing)
  await saveExamResultServer({
    id: "", schoolId, examId: exam.id, studentId: stu1.id, classId: cls1.id,
    subjectId: sub1.id, subjectName: "English", obtainedMarks: 85, totalMarks: 100,
    percentage: 85, grade: "A", gpa: 3.7, status: "PASS", evaluatedBy: "uid-ms-admin", createdAt: now, updatedAt: now,
  });
  await saveExamResultServer({
    id: "", schoolId, examId: exam.id, studentId: stu1.id, classId: cls1.id,
    subjectId: sub2.id, subjectName: "Mathematics", obtainedMarks: 72, totalMarks: 100,
    percentage: 72, grade: "B+", gpa: 3.3, status: "PASS", evaluatedBy: "uid-ms-admin", createdAt: now, updatedAt: now,
  });
  await saveExamResultServer({
    id: "", schoolId, examId: exam.id, studentId: stu2.id, classId: cls1.id,
    subjectId: sub1.id, subjectName: "English", obtainedMarks: 60, totalMarks: 100,
    percentage: 60, grade: "B", gpa: 3.0, status: "PASS", evaluatedBy: "uid-ms-admin", createdAt: now, updatedAt: now,
  });
  // stu2 has NO Math result — should show as null/—

  // Teachers
  const inchargeTeacher: TeacherDoc = {
    id: "tch-ms-incharge", schoolId, employeeId: "EMP-MS-1", fullName: "Incharge Teacher",
    email: "incharge@ms.school", phone: "0300", designation: "Teacher", department: "English",
    qualification: "B.Ed", status: "ACTIVE", assignedClassIds: [cls1.id], assignedSubjectIds: [sub1.id, sub2.id],
    weeklyLoad: 10, createdAt: now, updatedAt: now,
  };
  const otherTeacher: TeacherDoc = {
    id: "tch-ms-other", schoolId, employeeId: "EMP-MS-2", fullName: "Other Teacher",
    email: "other@ms.school", phone: "0301", designation: "Teacher", department: "Math",
    qualification: "M.Sc", status: "ACTIVE", assignedClassIds: [cls2.id], assignedSubjectIds: [],
    weeklyLoad: 5, createdAt: now, updatedAt: now,
  };
  await saveTeacherServer(inchargeTeacher);
  await saveTeacherServer(otherTeacher);
  await createUserServer({
    uid: "uid-ms-incharge", email: inchargeTeacher.email, role: "TEACHER", schoolId,
    teacherId: inchargeTeacher.id, name: inchargeTeacher.fullName, status: "ACTIVE", createdAt: now, updatedAt: now,
  });
  await createUserServer({
    uid: "uid-ms-other", email: otherTeacher.email, role: "TEACHER", schoolId,
    teacherId: otherTeacher.id, name: otherTeacher.fullName, status: "ACTIVE", createdAt: now, updatedAt: now,
  });
  await createUserServer({
    uid: "uid-ms-admin", email: "admin@ms.school", role: "ADMIN", schoolId, name: "Admin", status: "ACTIVE", createdAt: now, updatedAt: now,
  });

  const adminToken = await createSessionCookieServer({
    uid: "uid-ms-admin", email: "admin@ms.school", role: "ADMIN", schoolId, name: "Admin",
  });
  const inchargeToken = await createSessionCookieServer({
    uid: "uid-ms-incharge", email: inchargeTeacher.email, role: "TEACHER", schoolId,
    teacherId: inchargeTeacher.id, name: inchargeTeacher.fullName,
  });
  const otherTeacherToken = await createSessionCookieServer({
    uid: "uid-ms-other", email: otherTeacher.email, role: "TEACHER", schoolId,
    teacherId: otherTeacher.id, name: otherTeacher.fullName,
  });
  const crossAdminToken = await createSessionCookieServer({
    uid: "uid-ms-admin2", email: "admin@ms2.school", role: "ADMIN", schoolId: schoolId2, name: "Admin2",
  });

  function req(token: string, url: string) {
    return new NextRequest(url, { headers: new Headers({ cookie: `allied_session=${token}` }) });
  }

  // ---------------------------------------------------------------------------
  // Test 1: Admin meta endpoint returns all classes
  // ---------------------------------------------------------------------------
  const adminMeta = await marksheetGet(req(adminToken, "http://x/api/marksheets?meta=1")).then((r) => r.json());
  assert(adminMeta.success && adminMeta.classes.length >= 2, "1. Admin meta returns all school classes");

  // ---------------------------------------------------------------------------
  // Test 2: Admin can generate mark sheet for any class
  // ---------------------------------------------------------------------------
  const adminSheet = await marksheetGet(
    req(adminToken, `http://x/api/marksheets?classId=${cls1.id}&examId=${exam.id}`)
  ).then((r) => r.json());
  assert(adminSheet.success === true, "2. Admin can generate mark sheet for any class");

  // ---------------------------------------------------------------------------
  // Test 3: All active students appear; inactive student excluded
  // ---------------------------------------------------------------------------
  assert(
    adminSheet.rows.length === 2 &&
    adminSheet.rows.every((r: any) => r.studentId !== stuInactive.id),
    "3. Mark sheet contains only active students (inactive excluded)"
  );

  // ---------------------------------------------------------------------------
  // Test 4: All applicable subjects appear dynamically
  // ---------------------------------------------------------------------------
  assert(
    adminSheet.subjects.length === 2 &&
    adminSheet.subjects.some((s: any) => s.name === "English") &&
    adminSheet.subjects.some((s: any) => s.name === "Mathematics"),
    "4. All applicable subjects appear dynamically"
  );

  // ---------------------------------------------------------------------------
  // Test 5: Marks match correct student + subject
  // ---------------------------------------------------------------------------
  const stu1Row = adminSheet.rows.find((r: any) => r.studentId === stu1.id);
  const stu1Eng = stu1Row?.subjectMarks.find((s: any) => s.subjectName === "English");
  const stu1Math = stu1Row?.subjectMarks.find((s: any) => s.subjectName === "Mathematics");
  assert(stu1Eng?.obtainedMarks === 85 && stu1Math?.obtainedMarks === 72, "5. Marks match correct student + subject");

  // ---------------------------------------------------------------------------
  // Test 6: Missing marks are null, not fabricated as 0
  // ---------------------------------------------------------------------------
  const stu2Row = adminSheet.rows.find((r: any) => r.studentId === stu2.id);
  const stu2Math = stu2Row?.subjectMarks.find((s: any) => s.subjectName === "Mathematics");
  assert(stu2Math?.obtainedMarks === null && stu2Math?.recorded === false, "6. Missing marks are null (not fabricated as 0)");

  // ---------------------------------------------------------------------------
  // Test 7: Totals and percentages match calculation logic
  // ---------------------------------------------------------------------------
  const scale = resolveGradingScale(null);
  const expectedSummary = summarizeResults(
    [{ obtainedMarks: 85, totalMarks: 100, gpa: null, status: "PASS" }, { obtainedMarks: 72, totalMarks: 100, gpa: null, status: "PASS" }],
    scale
  );
  assert(
    stu1Row?.totalObtained === expectedSummary.obtainedMarks &&
    stu1Row?.totalMax === expectedSummary.totalMarks &&
    stu1Row?.percentage === expectedSummary.percentage,
    "7. Totals and percentages match existing calculation logic"
  );

  // ---------------------------------------------------------------------------
  // Test 8: Class Incharge teacher can view their own class
  // ---------------------------------------------------------------------------
  const inchargeSheet = await marksheetGet(
    req(inchargeToken, `http://x/api/marksheets?classId=${cls1.id}&examId=${exam.id}`)
  ).then((r) => r.json());
  assert(inchargeSheet.success === true, "8. Class Incharge teacher can view their assigned class's mark sheet");

  // ---------------------------------------------------------------------------
  // Test 9: Non-incharge teacher gets 403
  // ---------------------------------------------------------------------------
  const otherTeacherSheet = await marksheetGet(
    req(otherTeacherToken, `http://x/api/marksheets?classId=${cls1.id}&examId=${exam.id}`)
  );
  assert(otherTeacherSheet.status === 403, "9. Non-incharge teacher cannot access mark sheet (403)");

  // ---------------------------------------------------------------------------
  // Test 10: Incharge teacher cannot access a different class
  // ---------------------------------------------------------------------------
  const wrongClassSheet = await marksheetGet(
    req(inchargeToken, `http://x/api/marksheets?classId=${cls2.id}&examId=${exam.id}`)
  );
  assert(wrongClassSheet.status === 403, "10. Class Incharge cannot access another class's mark sheet (403)");

  // ---------------------------------------------------------------------------
  // Test 11: PDF flag is ADMIN-only
  // ---------------------------------------------------------------------------
  const teacherPdfReq = await marksheetGet(
    req(inchargeToken, `http://x/api/marksheets?classId=${cls1.id}&examId=${exam.id}&pdf=1`)
  );
  assert(teacherPdfReq.status === 403, "11. Teacher cannot request PDF download (403)");

  const adminPdfReq = await marksheetGet(
    req(adminToken, `http://x/api/marksheets?classId=${cls1.id}&examId=${exam.id}&pdf=1`)
  ).then((r) => r.json());
  assert(adminPdfReq.success && adminPdfReq.isPdf === true, "11b. Admin can request PDF mark sheet");

  // ---------------------------------------------------------------------------
  // Test 12: Cross-school class access rejected
  // ---------------------------------------------------------------------------
  const crossSheet = await marksheetGet(
    req(crossAdminToken, `http://x/api/marksheets?classId=${cls1.id}&examId=${exam.id}`)
  );
  assert(crossSheet.status === 404, "12. Cross-school class access is rejected (404)");

  // ---------------------------------------------------------------------------
  // Test 13: Active student filter confirmed
  // ---------------------------------------------------------------------------
  assert(
    adminSheet.studentCount === 2 && !adminSheet.rows.some((r: any) => r.name === "Inactive Student"),
    "13. Active student filter correctly excludes inactive students"
  );

  // ---------------------------------------------------------------------------
  // Test 14: Meta for teacher shows correct incharge class only
  // ---------------------------------------------------------------------------
  const inchargeMeta = await marksheetGet(req(inchargeToken, "http://x/api/marksheets?meta=1")).then((r) => r.json());
  assert(
    inchargeMeta.success &&
    inchargeMeta.isClassIncharge === true &&
    inchargeMeta.inchargeClassId === cls1.id &&
    inchargeMeta.classes.length === 1 &&
    inchargeMeta.classes[0].id === cls1.id,
    "14. Teacher meta shows only their incharge class"
  );

  const otherMeta = await marksheetGet(req(otherTeacherToken, "http://x/api/marksheets?meta=1")).then((r) => r.json());
  assert(
    otherMeta.success && otherMeta.isClassIncharge === false && otherMeta.classes.length === 0,
    "14b. Non-incharge teacher meta shows no class access"
  );

  console.log("\n================================================");
  console.log(`MARKSHEET TESTS: ${passed} PASSED, ${failed} FAILED`);
  console.log("================================================");
  if (failed > 0) process.exitCode = 1;
}

run().catch((e) => {
  console.error("Test run crashed:", e);
  process.exitCode = 1;
});
