import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/firebase/server-auth";
import {
  getExamsServer,
  getExamSchedulesServer,
  getExamResultsServer,
  getClassesServer,
  getClassByIdServer,
  getSubjectsServer,
  getStudentsServer,
  getTeacherByIdServer,
  getSchoolSettingsServer,
} from "@/lib/firebase/server-db";
import { serviceBusyResponseFor } from "@/lib/firebase/firestore-errors";
import { resolveGradingScale, gradeFor, summarizeResults } from "@/lib/exam-results";

/**
 * GET /api/marksheets
 *
 * Returns the class-wise complete mark sheet for a selected class + exam.
 *
 * Access rules:
 *  - ADMIN: may access any class in their school.
 *  - TEACHER: may access ONLY the class they are officially assigned as Class Incharge
 *    (ClassDoc.classTeacherId === their teacherId). No other class access.
 *
 * Query params:
 *  ?meta=1                            → returns sessions, classes, exams for selectors
 *  ?classId=&examId=&academicYear=    → returns the full mark sheet
 *  ?pdf=1&classId=&examId=&academicYear= → ADMIN-only; same data with isPdf=true flag for client
 */
export async function GET(req: NextRequest) {
  try {
    const authUser = await requireAuth(req, ["ADMIN", "TEACHER"]);
    const { searchParams } = new URL(req.url);
    const isMeta = searchParams.get("meta") === "1";
    const isPdfRequest = searchParams.get("pdf") === "1";

    // PDF download is ADMIN-only
    if (isPdfRequest && authUser.role !== "ADMIN") {
      return NextResponse.json(
        { error: "Only administrators may download the mark sheet PDF." },
        { status: 403 }
      );
    }

    const [allClasses, allExams, settings] = await Promise.all([
      getClassesServer(authUser.schoolId),
      getExamsServer(authUser.schoolId),
      getSchoolSettingsServer(authUser.schoolId),
    ]);

    // Resolve this teacher's incharge class (if TEACHER role)
    let inchargeClassId: string | null = null;
    let teacherDoc: any = null;
    if (authUser.role === "TEACHER") {
      const tid = authUser.teacherId;
      if (tid) {
        teacherDoc = await getTeacherByIdServer(authUser.schoolId, tid);
      }
      // Find which class has this teacher as classTeacherId
      const inchargeClass = allClasses.find((c) => c.classTeacherId === (teacherDoc?.id || ""));
      inchargeClassId = inchargeClass?.id || null;
    }

    if (isMeta) {
      // Return selectors — teachers only see their incharge class
      const visibleClasses = authUser.role === "ADMIN"
        ? allClasses
        : allClasses.filter((c) => c.id === inchargeClassId);

      return NextResponse.json({
        success: true,
        classes: visibleClasses.map((c) => ({
          id: c.id,
          displayName: c.name + (c.section ? ` ${c.section}` : ""),
          academicYear: c.academicYear,
          classTeacherId: c.classTeacherId || null,
          classTeacherName: c.classTeacherName || null,
        })),
        exams: allExams.map((e) => ({
          id: e.id,
          name: e.name,
          term: e.term,
          session: e.session,
          status: e.status,
        })),
        isClassIncharge: inchargeClassId !== null,
        inchargeClassId,
      });
    }

    // --- Full mark sheet ---
    const classId = searchParams.get("classId");
    const examId = searchParams.get("examId");

    if (!classId || !examId) {
      return NextResponse.json({ error: "classId and examId are required." }, { status: 400 });
    }

    // Authorization check
    if (authUser.role === "TEACHER") {
      if (classId !== inchargeClassId) {
        return NextResponse.json(
          { error: "Forbidden: you may only view the mark sheet for your assigned class." },
          { status: 403 }
        );
      }
    }

    // Verify class belongs to this school
    const classDoc = await getClassByIdServer(authUser.schoolId, classId);
    if (!classDoc || classDoc.schoolId !== authUser.schoolId) {
      return NextResponse.json({ error: "Class not found for this school." }, { status: 404 });
    }

    // Verify exam belongs to this school
    const examDoc = allExams.find((e) => e.id === examId);
    if (!examDoc) {
      return NextResponse.json({ error: "Exam not found for this school." }, { status: 404 });
    }

    // Fetch data in parallel
    const [students, subjects, examSchedules, allResults] = await Promise.all([
      getStudentsServer(authUser.schoolId, classId),
      getSubjectsServer(authUser.schoolId, classId),
      getExamSchedulesServer(authUser.schoolId, examId),
      getExamResultsServer(authUser.schoolId, examId),
    ]);

    // Filter active students
    const activeStudents = students
      .filter((s) => s.status === "ACTIVE")
      .sort((a, b) => {
        const ra = Number(a.rollNo) || 0;
        const rb = Number(b.rollNo) || 0;
        return ra !== rb ? ra - rb : (a.fullName || "").localeCompare(b.fullName || "");
      });

    // Schedules for this class (determines which subjects appear in this exam)
    const classSchedules = examSchedules.filter((sch) => sch.classId === classId);

    // Build subject list from schedules (or fall back to all class subjects if no schedules exist)
    const scheduledSubjectIds = new Set(classSchedules.map((s) => s.subjectId));
    const subjectsForExam = subjects
      .filter((s) => scheduledSubjectIds.has(s.id))
      .sort((a, b) => (a.name || "").localeCompare(b.name || ""));

    // If no schedules, fall back to all class subjects
    const displaySubjects = subjectsForExam.length > 0 ? subjectsForExam : subjects;

    // Map: subjectId → schedule (for totalMarks, passingMarks)
    const scheduleBySubject = new Map(classSchedules.map((sch) => [sch.subjectId, sch]));

    // Map: `studentId_subjectId` → result
    const classResults = allResults.filter((r) => r.classId === classId);
    const resultKey = (studentId: string, subjectId: string) => `${studentId}_${subjectId}`;
    const resultMap = new Map(classResults.map((r) => [resultKey(r.studentId, r.subjectId), r]));

    const scale = resolveGradingScale(settings);

    // Resolve class incharge teacher name
    let classInchargeName: string | null = classDoc.classTeacherName || null;
    if (classDoc.classTeacherId && !classInchargeName) {
      const inchargeTeacher = await getTeacherByIdServer(authUser.schoolId, classDoc.classTeacherId);
      classInchargeName = inchargeTeacher?.fullName || null;
    }

    // Build rows
    const rows = activeStudents.map((student) => {
      const subjectMarks = displaySubjects.map((subject) => {
        const result = resultMap.get(resultKey(student.id, subject.id));
        const schedule = scheduleBySubject.get(subject.id);
        return {
          subjectId: subject.id,
          subjectName: subject.name,
          subjectCode: subject.code || "",
          totalMarks: schedule?.totalMarks ?? result?.totalMarks ?? null,
          passingMarks: schedule?.passingMarks ?? null,
          obtainedMarks: result ? result.obtainedMarks : null,
          grade: result?.grade || null,
          status: result?.status || null,
          recorded: result !== undefined,
        };
      });

      // Summary over recorded subjects only
      const recordedResults = subjectMarks
        .filter((s) => s.recorded && s.obtainedMarks !== null && s.totalMarks !== null)
        .map((s) => ({
          obtainedMarks: s.obtainedMarks!,
          totalMarks: s.totalMarks!,
          gpa: null,
          status: s.status as "PASS" | "FAIL" | undefined,
        }));

      const summary = recordedResults.length > 0 ? summarizeResults(recordedResults, scale) : null;

      return {
        studentId: student.id,
        rollNumber: student.rollNo,
        name: student.fullName,
        admissionNo: student.admissionNo,
        subjectMarks,
        totalObtained: summary?.obtainedMarks ?? null,
        totalMax: summary?.totalMarks ?? null,
        percentage: summary?.percentage ?? null,
        grade: summary && summary.percentage !== null
          ? gradeFor(summary.percentage, scale).grade
          : null,
        passed: summary?.passed ?? null,
        failed: summary?.failed ?? null,
      };
    });

    return NextResponse.json({
      success: true,
      isPdf: isPdfRequest,
      school: {
        name: settings?.schoolName || "Allied School",
        logoUrl: settings?.logoUrl || null,
        academicYear: examDoc.session,
        principalName: settings?.principalName || null,
      },
      class: {
        id: classDoc.id,
        name: classDoc.name + (classDoc.section ? ` ${classDoc.section}` : ""),
        academicYear: classDoc.academicYear,
      },
      exam: {
        id: examDoc.id,
        name: examDoc.name,
        term: examDoc.term,
        session: examDoc.session,
        status: examDoc.status,
      },
      classInchargeName,
      subjects: displaySubjects.map((s) => ({
        id: s.id,
        name: s.name,
        code: s.code || "",
        totalMarks: scheduleBySubject.get(s.id)?.totalMarks ?? null,
        passingMarks: scheduleBySubject.get(s.id)?.passingMarks ?? null,
      })),
      rows,
      studentCount: activeStudents.length,
      subjectCount: displaySubjects.length,
      canDownloadPdf: authUser.role === "ADMIN",
    });
  } catch (error: any) {
    if (error instanceof Response) return error;
    const busy = serviceBusyResponseFor(error, "/api/marksheets");
    if (busy) return busy;
    console.error("Marksheets GET error:", error);
    return NextResponse.json({ error: "Failed to generate mark sheet." }, { status: 500 });
  }
}
