import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/firebase/server-auth";
import {
  getAcademicSessionContextServer,
  getAllObservationsServer,
  getClassesServer,
  getExamResultsServer,
  getExamSchedulesServer,
  getExamsServer,
  getSchoolServer,
  getSchoolSettingsServer,
  getStudentsServer,
  getSubjectsServer,
} from "@/lib/firebase/server-db";
import type { ExamResultDoc, ExamScheduleDoc, StudentObservationDoc } from "@/lib/firebase/types";
import { schoolPrintIdentity } from "@/lib/school-display";
import {
  resolveGradingScale,
  resultSubjectName,
  sortObservationsNewestFirst,
  summarizeResults,
  toObservationView,
} from "@/lib/exam-results";
import { serviceBusyResponseFor } from "@/lib/firebase/firestore-errors";

/** Upper bound for a single bulk-print response (fits any normal class size). */
const MAX_REPORT_CARDS = 300;
const SESSION_RE = /^[\w ./-]{3,20}$/;

/**
 * GET /api/print/report-cards
 *
 * ADMIN only.
 *  - ?meta=1&academicYear=... -> sessions, classes for that session, and exams for that session.
 *  - ?classId=...&academicYear=...&examId=...&studentIds=a,b -> batched class-wise report card payloads.
 *
 * Uses O(1) batched Firestore reads for the entire class (students, examResults, examSchedules,
 * observations, subjects, school, settings) instead of per-student queries, and reuses the exact
 * calculation helpers from src/lib/exam-results.ts and src/lib/school-display.ts.
 */
export async function GET(req: NextRequest) {
  try {
    const authUser = await requireAuth(req, ["ADMIN"]);
    const schoolId = authUser.schoolId;
    const sp = new URL(req.url).searchParams;

    if (sp.get("meta") === "1") {
      const metaCtx = await getAcademicSessionContextServer(schoolId);
      const wantedSession = (sp.get("academicYear") || "").trim();
      if (wantedSession && !SESSION_RE.test(wantedSession)) {
        return NextResponse.json({ error: "Invalid academic session." }, { status: 400 });
      }
      const chosen = wantedSession || metaCtx.academicYear || "";
      const scope = chosen ? { academicYear: chosen } : undefined;
      const [allClasses, exams] = await Promise.all([
        getClassesServer(schoolId, { allSessions: true }),
        getExamsServer(schoolId, scope),
      ]);
      const sessions = Array.from(
        new Set(
          [metaCtx.academicYear, ...allClasses.map((c) => c.academicYear)].filter((v): v is string => Boolean(v))
        )
      )
        .sort()
        .reverse();
      const classesOfSession = allClasses
        .filter((c) => !chosen || (c.academicYear || metaCtx.academicYear) === chosen)
        .map((c) => ({
          id: c.id,
          name: c.name,
          section: c.section || "",
          numericLevel: c.numericLevel,
          classTeacherName: c.classTeacherName || "",
        }))
        .sort((a, b) => (a.numericLevel ?? 0) - (b.numericLevel ?? 0) || a.section.localeCompare(b.section));
      const examOptions = exams
        .slice()
        .sort((a, b) => (b.startDate || "").localeCompare(a.startDate || "") || a.name.localeCompare(b.name))
        .map((e) => ({ id: e.id, name: e.name, term: e.term, status: e.status }));

      return NextResponse.json({
        success: true,
        activeSession: metaCtx.academicYear || "",
        sessions,
        academicYear: chosen,
        classes: classesOfSession,
        exams: examOptions,
      });
    }

    const classId = (sp.get("classId") || "").trim();
    const sessionRaw = (sp.get("academicYear") || "").trim();
    const examIdRaw = (sp.get("examId") || "").trim();
    const studentIdsParam = (sp.get("studentIds") || "")
      .split(",")
      .map((v) => v.trim())
      .filter(Boolean)
      .slice(0, 500);

    if (!classId) return NextResponse.json({ error: "Select a class." }, { status: 400 });
    if (sessionRaw && !SESSION_RE.test(sessionRaw)) {
      return NextResponse.json({ error: "Invalid academic session." }, { status: 400 });
    }

    const ctx = await getAcademicSessionContextServer(schoolId);
    const academicYear = sessionRaw || ctx.academicYear || undefined;
    const scope = academicYear ? { academicYear } : undefined;

    const classes = await getClassesServer(schoolId, scope);
    const targetClass = classes.find((c) => c.id === classId && c.schoolId === schoolId);
    if (!targetClass) {
      return NextResponse.json({ error: "Class not found for this school and session." }, { status: 404 });
    }

    const [studentsRaw, exams, examResultsRaw, subjects, observationsRaw, school, settings] = await Promise.all([
      getStudentsServer(schoolId, classId, undefined, undefined, undefined, scope),
      getExamsServer(schoolId, scope),
      getExamResultsServer(schoolId, examIdRaw || undefined, classId, undefined, scope),
      getSubjectsServer(schoolId, classId),
      getAllObservationsServer(schoolId, { classId }),
      getSchoolServer(schoolId),
      getSchoolSettingsServer(schoolId),
    ]);

    const selectedExam = examIdRaw ? exams.find((e) => e.id === examIdRaw) : undefined;
    if (examIdRaw && !selectedExam) {
      return NextResponse.json({ error: "Selected examination was not found for this school and session." }, { status: 404 });
    }

    const reportExams = selectedExam ? [selectedExam] : exams;
    const schedulesPerExam = await Promise.all(reportExams.map((e) => getExamSchedulesServer(schoolId, e.id)));

    const subjectsById = new Map(subjects.map((sub) => [sub.id, sub]));
    const examNameById = new Map(exams.map((e) => [e.id, e.name]));
    const scheduleById = new Map<string, ExamScheduleDoc>();
    const classSchedulesByExam = new Map<string, ExamScheduleDoc[]>();
    reportExams.forEach((e, i) => {
      const classSch = schedulesPerExam[i].filter((sch) => sch.schoolId === schoolId && sch.classId === classId);
      classSchedulesByExam.set(e.id, classSch);
      for (const sch of schedulesPerExam[i]) {
        if (sch.schoolId === schoolId) scheduleById.set(sch.id, sch);
      }
    });

    const gradingScale = resolveGradingScale(settings);
    const schoolIdentity = schoolPrintIdentity(school, settings);

    // Deduplicate and enforce strict tenant + class + active-student isolation.
    const seenIds = new Set<string>();
    const wantedIds = studentIdsParam.length > 0 ? new Set(studentIdsParam) : null;
    const allClassStudents = studentsRaw.filter((s) => {
      if (s.schoolId !== schoolId || s.classId !== classId) return false;
      if (seenIds.has(s.id)) return false;
      seenIds.add(s.id);
      return true;
    });
    const activeStudents = allClassStudents
      .filter((s) => s.status === "ACTIVE" && (!wantedIds || wantedIds.has(s.id)))
      .sort((a, b) => (Number(a.rollNo) || 0) - (Number(b.rollNo) || 0) || a.fullName.localeCompare(b.fullName));

    const excludedInactiveCount = allClassStudents.filter((s) => s.status !== "ACTIVE").length;
    const truncated = activeStudents.length > MAX_REPORT_CARDS;
    const boundedStudents = activeStudents.slice(0, MAX_REPORT_CARDS);

    // Group results & observations by studentId in memory (O(N)).
    const resultsByStudent = new Map<string, ExamResultDoc[]>();
    for (const r of examResultsRaw) {
      if (r.schoolId !== schoolId || r.classId !== classId) continue;
      if (selectedExam && r.examId !== selectedExam.id) continue;
      const list = resultsByStudent.get(r.studentId);
      if (list) list.push(r);
      else resultsByStudent.set(r.studentId, [r]);
    }

    const observationsByStudent = new Map<string, StudentObservationDoc[]>();
    for (const o of observationsRaw) {
      if (o.schoolId !== schoolId || o.deletedAt) continue;
      if (academicYear && o.academicYear && o.academicYear !== academicYear) continue;
      const list = observationsByStudent.get(o.studentId);
      if (list) list.push(o);
      else observationsByStudent.set(o.studentId, [o]);
    }

    const examOptions = exams.map((e) => ({ id: e.id, name: e.name, term: e.term, status: e.status }));
    const incomplete: { studentId: string; fullName: string; rollNo: string; reason: string }[] = [];

    const cards = boundedStudents.map((student) => {
      const studentResultsRaw = resultsByStudent.get(student.id) || [];
      const formattedResults = studentResultsRaw
        .map((r) => {
          const subject = resultSubjectName(r, subjectsById);
          const schedule =
            (r.scheduleId && scheduleById.get(r.scheduleId)) ||
            (classSchedulesByExam.get(r.examId) || []).find((sch) => sch.subjectId === r.subjectId);
          return {
            id: r.id,
            examId: r.examId,
            examName: examNameById.get(r.examId) || "",
            subjectId: r.subjectId,
            subjectName: subject.name,
            subjectCode: subject.code,
            examDate: schedule?.examDate || "",
            obtainedMarks: r.obtainedMarks,
            totalMarks: r.totalMarks,
            passingMarks: typeof schedule?.passingMarks === "number" ? schedule.passingMarks : null,
            percentage: r.percentage,
            grade: r.grade,
            gpa: typeof r.gpa === "number" ? r.gpa : null,
            status: r.status,
            remarks: r.remarks || "",
          };
        })
        .sort(
          (a, b) =>
            a.examName.localeCompare(b.examName) ||
            (a.examDate || "").localeCompare(b.examDate || "") ||
            a.subjectName.localeCompare(b.subjectName)
        );

      const studentObservations = sortObservationsNewestFirst(
        (observationsByStudent.get(student.id) || [])
          .filter((o) => !selectedExam || !o.examId || o.examId === selectedExam.id)
          .map((o) => toObservationView(o, examNameById))
      );

      const examSections = reportExams
        .map((e) => {
          const rows = formattedResults.filter((r) => r.examId === e.id);
          const recordedSubjectIds = new Set(rows.map((r) => r.subjectId));
          const notRecorded = (classSchedulesByExam.get(e.id) || [])
            .filter((sch) => !recordedSubjectIds.has(sch.subjectId))
            .map((sch) => ({
              subjectId: sch.subjectId,
              subjectName: subjectsById.get(sch.subjectId)?.name || sch.subjectName || "",
              totalMarks: sch.totalMarks,
              examDate: sch.examDate,
            }));
          return {
            examId: e.id,
            examName: e.name,
            term: e.term,
            session: e.session,
            startDate: e.startDate,
            endDate: e.endDate,
            status: e.status,
            results: rows,
            notRecorded,
            summary: summarizeResults(rows, gradingScale),
            observations: studentObservations.filter((o) => o.examId === e.id),
          };
        })
        .filter((sec) => sec.results.length > 0 || sec.notRecorded.length > 0 || (selectedExam && selectedExam.id === sec.examId));

      const missingCount = examSections.reduce((sum, sec) => sum + sec.notRecorded.length, 0);
      if (formattedResults.length === 0) {
        incomplete.push({
          studentId: student.id,
          fullName: student.fullName,
          rollNo: student.rollNo || "",
          reason: "No marks recorded",
        });
      } else if (missingCount > 0) {
        incomplete.push({
          studentId: student.id,
          fullName: student.fullName,
          rollNo: student.rollNo || "",
          reason: `${missingCount} subject${missingCount === 1 ? "" : "s"} not recorded`,
        });
      }

      const overall = summarizeResults(formattedResults, gradingScale);

      return {
        student: {
          id: student.id,
          fullName: student.fullName,
          admissionNo: student.admissionNo,
          rollNo: student.rollNo,
          classId: student.classId,
          className: targetClass.name || student.className || "",
          section: targetClass.section || student.section || "",
          status: student.status,
          guardianName: student.guardianName,
        },
        school: schoolIdentity,
        exams: examSections,
        observations: studentObservations,
        selectedExamId: selectedExam?.id || null,
        examOptions,
        gradingScale,
        classTeacherName: targetClass.classTeacherName || "",
        academics: {
          percentage: overall.percentage,
          gpa: overall.gpa,
          totalMarks: overall.totalMarks,
          obtainedMarks: overall.obtainedMarks,
          grade: overall.grade,
          passed: overall.passed,
          failed: overall.failed,
          subjects: overall.subjects,
        },
        canConfigure: true,
      };
    });

    const classLabel = `${targetClass.name}${targetClass.section ? `-${targetClass.section}` : ""}`;

    return NextResponse.json({
      success: true,
      classId: targetClass.id,
      className: classLabel,
      academicYear: academicYear || "",
      examId: selectedExam?.id || "",
      examName: selectedExam ? `${selectedExam.name}${selectedExam.term ? ` (${selectedExam.term})` : ""}` : "All exams",
      totalStudents: activeStudents.length,
      excludedInactiveCount,
      truncated,
      incomplete,
      cards,
    });
  } catch (error: unknown) {
    if (error instanceof Response) return error;
    const busy = serviceBusyResponseFor(error, "/api/print/report-cards");
    if (busy) return busy;
    console.error("Bulk print report cards error:", error);
    return NextResponse.json({ error: "Failed to load class report cards." }, { status: 500 });
  }
}
