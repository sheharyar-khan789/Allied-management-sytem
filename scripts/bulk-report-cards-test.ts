import { NextRequest } from "next/server";
import { GET as bulkReportCardsHandler } from "../src/app/api/print/report-cards/route";
import { GET as singleReportCardHandler } from "../src/app/api/print/report-card/[studentId]/route";
import { createSessionCookieServer } from "../src/lib/firebase/server-auth";
import {
  createUserServer,
  saveClassServer,
  saveExamResultServer,
  saveExamScheduleServer,
  saveExamServer,
  saveStudentServer,
  saveSubjectServer,
} from "../src/lib/firebase/server-db";
import type { ClassDoc, ExamDoc, ExamResultDoc, ExamScheduleDoc, StudentDoc, SubjectDoc, UserProfile } from "../src/lib/firebase/types";

async function run() {
  console.log("==================================================");
  console.log("BULK REPORT CARDS VERIFICATION");
  console.log("==================================================");

  let passed = 0;
  let failed = 0;

  function assert(condition: boolean, name: string) {
    if (condition) {
      console.log(`[PASS] ${name}`);
      passed++;
    } else {
      console.error(`[FAIL] ${name}`);
      failed++;
    }
  }

  const schoolA = "school-bulk-rc-a";
  const schoolB = "school-bulk-rc-b";
  const now = new Date().toISOString();

  const adminA: UserProfile = {
    uid: "usr-bulk-admin-a",
    email: "admin-a@bulk-rc.edu",
    name: "Admin A",
    role: "ADMIN",
    schoolId: schoolA,
    status: "ACTIVE",
    createdAt: now,
    updatedAt: now,
  };
  const adminB: UserProfile = {
    uid: "usr-bulk-admin-b",
    email: "admin-b@bulk-rc.edu",
    name: "Admin B",
    role: "ADMIN",
    schoolId: schoolB,
    status: "ACTIVE",
    createdAt: now,
    updatedAt: now,
  };
  const teacherA: UserProfile = {
    uid: "usr-bulk-teacher-a",
    email: "teacher-a@bulk-rc.edu",
    name: "Teacher A",
    role: "TEACHER",
    schoolId: schoolA,
    teacherId: "tch-bulk-a",
    status: "ACTIVE",
    createdAt: now,
    updatedAt: now,
  };

  await Promise.all([createUserServer(adminA), createUserServer(adminB), createUserServer(teacherA)]);

  const [adminAToken, adminBToken, teacherAToken] = await Promise.all([
    createSessionCookieServer(adminA),
    createSessionCookieServer(adminB),
    createSessionCookieServer(teacherA),
  ]);

  const cls5A: ClassDoc = {
    id: "cls-bulk-5a",
    schoolId: schoolA,
    name: "5",
    section: "A",
    numericLevel: 5,
    classTeacherId: "tch-bulk-a",
    classTeacherName: "Ms. Ayesha Khan",
    academicYear: "2026-2027",
    createdAt: now,
    updatedAt: now,
  };
  const cls5B: ClassDoc = {
    id: "cls-bulk-5b",
    schoolId: schoolA,
    name: "5",
    section: "B",
    numericLevel: 5,
    academicYear: "2026-2027",
    createdAt: now,
    updatedAt: now,
  };
  await Promise.all([saveClassServer(cls5A), saveClassServer(cls5B)]);

  const subEng: SubjectDoc = {
    id: "sub-bulk-eng",
    schoolId: schoolA,
    name: "English",
    code: "ENG",
    classId: cls5A.id,
    academicYear: "2026-2027",
    createdAt: now,
    updatedAt: now,
  };
  const subMath: SubjectDoc = {
    id: "sub-bulk-math",
    schoolId: schoolA,
    name: "Mathematics",
    code: "MATH",
    classId: cls5A.id,
    academicYear: "2026-2027",
    createdAt: now,
    updatedAt: now,
  };
  await Promise.all([saveSubjectServer(subEng), saveSubjectServer(subMath)]);

  const exam1: ExamDoc = {
    id: "exam-bulk-t1",
    schoolId: schoolA,
    name: "1st Term Examination",
    term: "Term 1",
    session: "2026-2027",
    academicYear: "2026-2027",
    startDate: "2026-06-01",
    endDate: "2026-06-10",
    status: "PUBLISHED",
    createdAt: now,
    updatedAt: now,
  };
  await saveExamServer(exam1);

  const schEng: ExamScheduleDoc = {
    id: "sch-bulk-eng",
    schoolId: schoolA,
    examId: exam1.id,
    classId: cls5A.id,
    subjectId: subEng.id,
    subjectName: "English",
    examDate: "2026-06-01",
    startTime: "09:00",
    endTime: "11:00",
    totalMarks: 100,
    passingMarks: 33,
    createdAt: now,
    updatedAt: now,
  };
  const schMath: ExamScheduleDoc = {
    id: "sch-bulk-math",
    schoolId: schoolA,
    examId: exam1.id,
    classId: cls5A.id,
    subjectId: subMath.id,
    subjectName: "Mathematics",
    examDate: "2026-06-02",
    startTime: "09:00",
    endTime: "11:00",
    totalMarks: 100,
    passingMarks: 33,
    createdAt: now,
    updatedAt: now,
  };
  await Promise.all([saveExamScheduleServer(schEng), saveExamScheduleServer(schMath)]);

  const std1: StudentDoc = {
    id: "std-bulk-1",
    schoolId: schoolA,
    admissionNo: "ADM-B1",
    fullName: "Ayesha Fatima",
    fatherName: "Tariq Mahmood",
    gender: "FEMALE",
    classId: cls5A.id,
    className: "5",
    section: "A",
    rollNo: "1",
    status: "ACTIVE",
    guardianName: "Tariq Mahmood",
    guardianPhone: "03001111111",
    guardianRelation: "Father",
    monthlyFee: 5000,
    discount: 0,
    academicYear: "2026-2027",
    createdAt: now,
    updatedAt: now,
  };
  const std2: StudentDoc = {
    id: "std-bulk-2",
    schoolId: schoolA,
    admissionNo: "ADM-B2",
    fullName: "Hassan Raza",
    fatherName: "Raza Ali",
    gender: "MALE",
    classId: cls5A.id,
    className: "5",
    section: "A",
    rollNo: "2",
    status: "ACTIVE",
    guardianName: "Raza Ali",
    guardianPhone: "03002222222",
    guardianRelation: "Father",
    monthlyFee: 5000,
    discount: 0,
    academicYear: "2026-2027",
    createdAt: now,
    updatedAt: now,
  };
  const stdInactive: StudentDoc = {
    ...std2,
    id: "std-bulk-inactive",
    admissionNo: "ADM-B3",
    fullName: "Left Student",
    rollNo: "3",
    status: "INACTIVE",
  };
  const stdOtherClass: StudentDoc = {
    ...std2,
    id: "std-bulk-5b",
    admissionNo: "ADM-B4",
    fullName: "Class 5B Student",
    classId: cls5B.id,
    section: "B",
    rollNo: "1",
  };
  const stdSchoolB: StudentDoc = {
    ...std2,
    id: "std-bulk-schoolb",
    schoolId: schoolB,
    admissionNo: "ADM-SB1",
    fullName: "School B Student",
  };
  await Promise.all([
    saveStudentServer(std1),
    saveStudentServer(std2),
    saveStudentServer(stdInactive),
    saveStudentServer(stdOtherClass),
    saveStudentServer(stdSchoolB),
  ]);

  const res1Eng: ExamResultDoc = {
    id: `${schoolA}_${exam1.id}_${std1.id}_${subEng.id}`,
    schoolId: schoolA,
    examId: exam1.id,
    scheduleId: schEng.id,
    studentId: std1.id,
    classId: cls5A.id,
    subjectId: subEng.id,
    subjectName: "English",
    obtainedMarks: 88,
    totalMarks: 100,
    percentage: 88,
    grade: "A+",
    status: "PASS",
    createdAt: now,
    updatedAt: now,
  };
  const res1Math: ExamResultDoc = {
    id: `${schoolA}_${exam1.id}_${std1.id}_${subMath.id}`,
    schoolId: schoolA,
    examId: exam1.id,
    scheduleId: schMath.id,
    studentId: std1.id,
    classId: cls5A.id,
    subjectId: subMath.id,
    subjectName: "Mathematics",
    obtainedMarks: 92,
    totalMarks: 100,
    percentage: 92,
    grade: "A+",
    status: "PASS",
    createdAt: now,
    updatedAt: now,
  };
  // Student 2 only has English recorded (Math is missing -> should be flagged incomplete, not fabricated)
  const res2Eng: ExamResultDoc = {
    id: `${schoolA}_${exam1.id}_${std2.id}_${subEng.id}`,
    schoolId: schoolA,
    examId: exam1.id,
    scheduleId: schEng.id,
    studentId: std2.id,
    classId: cls5A.id,
    subjectId: subEng.id,
    subjectName: "English",
    obtainedMarks: 76,
    totalMarks: 100,
    percentage: 76,
    grade: "A",
    status: "PASS",
    createdAt: now,
    updatedAt: now,
  };
  await Promise.all([saveExamResultServer(res1Eng), saveExamResultServer(res1Math), saveExamResultServer(res2Eng)]);

  // 1. Authorization checks
  {
    const res = await bulkReportCardsHandler(new NextRequest("http://localhost:3000/api/print/report-cards?meta=1"));
    assert(res.status === 401, "Unauthenticated request rejected (401)");
  }
  {
    const req = new NextRequest(`http://localhost:3000/api/print/report-cards?classId=${cls5A.id}`, {
      headers: { cookie: `allied_session=${teacherAToken}` },
    });
    const res = await bulkReportCardsHandler(req);
    assert(res.status === 403, "Teacher cannot access Admin bulk report cards (403)");
  }
  {
    const req = new NextRequest(`http://localhost:3000/api/print/report-cards?classId=${cls5A.id}`, {
      headers: { cookie: `allied_session=${adminBToken}` },
    });
    const res = await bulkReportCardsHandler(req);
    assert(res.status === 404, "Cross-school admin cannot load another school's class (404)");
  }

  // 2. Meta endpoint
  {
    const req = new NextRequest("http://localhost:3000/api/print/report-cards?meta=1&academicYear=2026-2027", {
      headers: { cookie: `allied_session=${adminAToken}` },
    });
    const res = await bulkReportCardsHandler(req);
    const data = await res.json();
    assert(
      res.status === 200 &&
        data.success &&
        data.classes.some((c: any) => c.id === cls5A.id) &&
        data.exams.some((e: any) => e.id === exam1.id),
      "Admin meta endpoint returns session classes and exams"
    );
  }

  // 3. Bulk generation + parity with single report card endpoint
  {
    const bulkReq = new NextRequest(
      `http://localhost:3000/api/print/report-cards?classId=${cls5A.id}&academicYear=2026-2027&examId=${exam1.id}`,
      { headers: { cookie: `allied_session=${adminAToken}` } }
    );
    const bulkRes = await bulkReportCardsHandler(bulkReq);
    const bulk = await bulkRes.json();

    assert(bulkRes.status === 200 && bulk.success, "Admin generates class-wise bulk report cards");
    assert(bulk.totalStudents === 2 && bulk.cards.length === 2, "Only ACTIVE students of selected class returned (2)");
    assert(
      bulk.cards.every((c: any) => c.student.classId === cls5A.id && c.student.id !== stdOtherClass.id && c.student.id !== stdSchoolB.id && c.student.id !== stdInactive.id),
      "No inactive, other-class, or other-school students included"
    );

    const card1 = bulk.cards.find((c: any) => c.student.id === std1.id);
    const card2 = bulk.cards.find((c: any) => c.student.id === std2.id);

    assert(
      card1 &&
        card1.exams[0]?.summary?.totalMarks === 200 &&
        card1.exams[0]?.summary?.obtainedMarks === 180 &&
        card1.exams[0]?.summary?.percentage === 90,
      "Student 1 totals and percentage calculated accurately (180/200 = 90%)"
    );
    assert(
      card2 &&
        card2.exams[0]?.results?.length === 1 &&
        card2.exams[0]?.notRecorded?.length === 1 &&
        card2.exams[0]?.notRecorded[0]?.subjectName === "Mathematics" &&
        bulk.incomplete.some((s: any) => s.studentId === std2.id),
      "Student 2 missing subject marks flagged in incomplete/notRecorded without fabrication"
    );

    // Parity check against existing individual report card endpoint
    const singleReq = new NextRequest(
      `http://localhost:3000/api/print/report-card/${std1.id}?examId=${exam1.id}`,
      { headers: { cookie: `allied_session=${adminAToken}` } }
    );
    const singleRes = await singleReportCardHandler(singleReq, { params: Promise.resolve({ studentId: std1.id }) });
    const single = await singleRes.json();
    assert(
      singleRes.status === 200 &&
        single.academics.obtainedMarks === card1.academics.obtainedMarks &&
        single.academics.totalMarks === card1.academics.totalMarks &&
        single.academics.percentage === card1.academics.percentage &&
        single.academics.grade === card1.academics.grade,
      "Bulk report card arithmetic matches individual report card endpoint"
    );
  }

  console.log("\n==================================================");
  console.log(`BULK REPORT CARDS SUMMARY: ${passed} PASSED, ${failed} FAILED`);
  console.log("==================================================\n");
  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error("Bulk report cards verification failed:", err);
  process.exit(1);
});
