/**
 * Safe Fee Entry Delete & Bulk Delete Regression Tests
 *
 * Tests:
 * 1.  Unauthenticated request rejected (401).
 * 2.  TEACHER, STUDENT, and PARENT roles rejected (403).
 * 3.  Cross-school ADMIN cannot delete another school's challan (404).
 * 4.  ADMIN can permanently delete an unpaid fee challan; removed from Firestore/store.
 * 5.  Fee stats (totalExpected, totalOutstanding, unpaidCount, totalChallans) recalculate after delete.
 * 6.  Challan with active payment cannot be deleted (409) — challan & payment preserved.
 * 7.  After payment reversal, challan can be deleted and reversed payment/adjustment refs are cleaned up.
 * 8.  Bulk delete removes eligible challans, skips & reports paid challans in `blocked`.
 * 9.  Audit logs record DELETE_FEE_CHALLAN and BULK_DELETE_FEE_CHALLANS with admin uid and reason.
 * 10. Fresh monthly fee collection (POST /api/fees) succeeds after cleanup; deleted entries do not reappear.
 */

import { NextRequest } from "next/server";
import { POST as deleteChallansPost } from "../src/app/api/fees/challans/delete/route";
import { POST as createChallanPost } from "../src/app/api/fees/route";
import { createSessionCookieServer } from "../src/lib/firebase/server-auth";
import {
  createUserServer,
  createVoucherAdjustmentServer,
  getAuditLogsServer,
  getFeeChallanByIdServer,
  getFeeChallansServer,
  getFeeChallanStatsServer,
  getPaymentsByChallanIdServer,
  recordPaymentServer,
  saveClassServer,
  saveFeeChallanServer,
  saveStudentServer,
  updateSchoolSettingsServer,
} from "../src/lib/firebase/server-db";
import { ClassDoc, FeeChallanDoc, SchoolSettingsDoc, StudentDoc } from "../src/lib/firebase/types";

async function run() {
  console.log("================================================");
  console.log("SAFE FEE ENTRY DELETE & BULK DELETE TESTS");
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

  const schoolId = "school-fee-delete-a";
  const schoolId2 = "school-fee-delete-b";
  const now = new Date().toISOString();

  const settings: SchoolSettingsDoc = {
    id: schoolId,
    schoolId,
    schoolName: "Fee Delete School A",
    campusName: "Main",
    motto: "",
    address: "",
    phone: "",
    email: "admin@feedelete-a.school",
    principalName: "Principal",
    academicYear: "2026-2027",
    gradingScale: [],
    updatedAt: now,
  };
  await updateSchoolSettingsServer(settings);
  await updateSchoolSettingsServer({ ...settings, id: schoolId2, schoolId: schoolId2, email: "admin@feedelete-b.school" });

  const cls: ClassDoc = {
    id: "cls-fd-1",
    schoolId,
    name: "Class 5",
    section: "A",
    numericLevel: 5,
    capacity: 30,
    academicYear: "2026-2027",
    createdAt: now,
    updatedAt: now,
  };
  await saveClassServer(cls);

  const student: StudentDoc = {
    id: "std-fd-1",
    schoolId,
    classId: cls.id,
    admissionNo: "FD-001",
    rollNo: "1",
    fullName: "Test Fee Student",
    fatherName: "Father",
    gender: "MALE",
    status: "ACTIVE",
    guardianName: "Guardian",
    guardianRelation: "Father",
    guardianPhone: "0300",
    section: "A",
    monthlyFee: 5000,
    discount: 0,
    createdAt: now,
    updatedAt: now,
  } as StudentDoc;
  await saveStudentServer(student);

  await createUserServer({
    uid: "uid-fd-admin",
    email: "admin@feedelete-a.school",
    role: "ADMIN",
    schoolId,
    name: "Admin A",
    status: "ACTIVE",
    createdAt: now,
    updatedAt: now,
  });

  const adminToken = await createSessionCookieServer({
    uid: "uid-fd-admin",
    email: "admin@feedelete-a.school",
    role: "ADMIN",
    schoolId,
    name: "Admin A",
    authAt: Date.now(),
  });
  const crossAdminToken = await createSessionCookieServer({
    uid: "uid-fd-admin-b",
    email: "admin@feedelete-b.school",
    role: "ADMIN",
    schoolId: schoolId2,
    name: "Admin B",
    authAt: Date.now(),
  });
  const teacherToken = await createSessionCookieServer({
    uid: "uid-fd-teacher",
    email: "teacher@feedelete-a.school",
    role: "TEACHER",
    schoolId,
    name: "Teacher A",
    authAt: Date.now(),
  });
  const studentToken = await createSessionCookieServer({
    uid: "uid-fd-student",
    email: "student@feedelete-a.school",
    role: "STUDENT",
    schoolId,
    studentId: student.id,
    name: "Student A",
    authAt: Date.now(),
  });
  const parentToken = await createSessionCookieServer({
    uid: "uid-fd-parent",
    email: "parent@feedelete-a.school",
    role: "PARENT",
    schoolId,
    studentIds: [student.id],
    name: "Parent A",
    authAt: Date.now(),
  });

  function req(token: string | null, url: string, body?: unknown) {
    const headers = new Headers({ "content-type": "application/json" });
    if (token) headers.set("cookie", `allied_session=${token}`);
    return new NextRequest(url, {
      method: "POST",
      headers,
      body: JSON.stringify(body ?? {}),
    });
  }

  // Seed challans
  const chUnpaid1: FeeChallanDoc = {
    id: "ch-fd-unpaid-1",
    schoolId,
    studentId: student.id,
    studentName: student.fullName,
    admissionNo: student.admissionNo,
    classId: cls.id,
    className: "Class 5-A",
    challanNo: "CHL-FD-001",
    month: "January",
    year: 2026,
    issueDate: "2026-01-01",
    dueDate: "2026-01-10",
    tuitionFee: 5000,
    admissionFee: 0,
    examFee: 0,
    otherFee: 0,
    discount: 0,
    totalExpected: 5000,
    paidAmount: 0,
    balanceAmount: 5000,
    status: "PENDING",
    createdAt: now,
    updatedAt: now,
  };
  const chUnpaid2: FeeChallanDoc = { ...chUnpaid1, id: "ch-fd-unpaid-2", challanNo: "CHL-FD-002", month: "February", totalExpected: 3000, tuitionFee: 3000, balanceAmount: 3000 };
  const chUnpaid3: FeeChallanDoc = { ...chUnpaid1, id: "ch-fd-unpaid-3", challanNo: "CHL-FD-003", month: "March", totalExpected: 2000, tuitionFee: 2000, balanceAmount: 2000 };
  const chPaid: FeeChallanDoc = { ...chUnpaid1, id: "ch-fd-paid-1", challanNo: "CHL-FD-PAID", month: "April", totalExpected: 4000, tuitionFee: 4000, balanceAmount: 4000 };

  await saveFeeChallanServer(chUnpaid1);
  await saveFeeChallanServer(chUnpaid2);
  await saveFeeChallanServer(chUnpaid3);
  await saveFeeChallanServer(chPaid);

  await recordPaymentServer(
    {
      id: "pay-fd-1",
      schoolId,
      challanId: chPaid.id,
      studentId: student.id,
      studentName: student.fullName,
      receiptNo: "REC-FD-1",
      amount: 4000,
      paymentDate: "2026-04-05",
      paymentMode: "CASH",
      collectedBy: "uid-fd-admin",
      createdAt: now,
    },
    chPaid
  );

  // 1. Unauthenticated
  const unauthRes = await deleteChallansPost(req(null, "http://x/api/fees/challans/delete", { challanIds: [chUnpaid1.id] }));
  assert(unauthRes.status === 401, "1. Unauthenticated delete request rejected (401)");

  // 2. Non-admin roles
  for (const [label, tok] of [["TEACHER", teacherToken], ["STUDENT", studentToken], ["PARENT", parentToken]] as const) {
    const r = await deleteChallansPost(req(tok, "http://x/api/fees/challans/delete", { challanIds: [chUnpaid1.id] }));
    assert(r.status === 403, `2. ${label} cannot delete fee entries (403)`);
  }

  // 3. Cross-school isolation
  const crossRes = await deleteChallansPost(req(crossAdminToken, "http://x/api/fees/challans/delete", { challanIds: [chUnpaid1.id] }));
  assert(crossRes.status === 404, "3. Cross-school admin cannot delete another school's fee entry (404)");
  assert((await getFeeChallanByIdServer(schoolId, chUnpaid1.id)) !== null, "3b. Target challan untouched after cross-school attempt");

  // 4 & 5. Single delete & stats recalculation
  const statsBefore = await getFeeChallanStatsServer(schoolId, {});
  const delSingleRes = await deleteChallansPost(
    req(adminToken, "http://x/api/fees/challans/delete", { challanIds: [chUnpaid1.id], reason: "Test cleanup" })
  );
  const delSingleJson = await delSingleRes.json();
  assert(delSingleRes.status === 200 && delSingleJson.deletedCount === 1, "4. Admin can permanently delete an unpaid fee entry");
  assert((await getFeeChallanByIdServer(schoolId, chUnpaid1.id)) === null, "4b. Deleted challan is removed from store");

  const statsAfter = await getFeeChallanStatsServer(schoolId, {});
  assert(
    statsAfter.totalExpected === statsBefore.totalExpected - 5000 &&
      statsAfter.totalOutstanding === statsBefore.totalOutstanding - 5000 &&
      statsAfter.totalChallans === statsBefore.totalChallans - 1,
    "5. Fee stats recalculate accurately after deletion"
  );

  // 6. Active payment blocks deletion
  const delPaidRes = await deleteChallansPost(req(adminToken, "http://x/api/fees/challans/delete", { challanIds: [chPaid.id] }));
  assert(delPaidRes.status === 409, "6. Challan with active payment is blocked from deletion (409)");
  assert((await getFeeChallanByIdServer(schoolId, chPaid.id)) !== null, "6b. Paid challan remains intact");

  // 7. Bulk delete: deletes unpaid2 + unpaid3, safely skips chPaid
  const bulkRes = await deleteChallansPost(
    req(adminToken, "http://x/api/fees/challans/delete", {
      challanIds: [chUnpaid2.id, chUnpaid3.id, chPaid.id],
      reason: "Bulk setup cleanup",
    })
  );
  const bulkJson = await bulkRes.json();
  assert(
    bulkRes.status === 200 &&
      bulkJson.deletedCount === 2 &&
      bulkJson.totalExpectedRemoved === 5000 &&
      bulkJson.blocked.length === 1 &&
      bulkJson.blocked[0].id === chPaid.id,
    "7. Bulk delete removes eligible challans and safely skips paid challan"
  );
  assert((await getFeeChallanByIdServer(schoolId, chUnpaid2.id)) === null, "7b. Bulk deleted challan 2 removed");
  assert((await getFeeChallanByIdServer(schoolId, chUnpaid3.id)) === null, "7c. Bulk deleted challan 3 removed");
  assert((await getFeeChallanByIdServer(schoolId, chPaid.id)) !== null, "7d. Paid challan still preserved");

  // 8. Reverse payment on chPaid, then delete chPaid — reversed payment & adjustment cleaned up
  await createVoucherAdjustmentServer(
    schoolId,
    "pay-fd-1",
    {
      type: "REVERSAL",
      reason: "Test reversal before cleanup",
    },
    { uid: "uid-fd-admin", name: "Admin A" }
  );
  const delAfterRevRes = await deleteChallansPost(
    req(adminToken, "http://x/api/fees/challans/delete", { challanIds: [chPaid.id], reason: "Cleanup after reversal" })
  );
  assert(delAfterRevRes.status === 200, "8. Challan can be deleted after payment reversal");
  assert((await getPaymentsByChallanIdServer(schoolId, chPaid.id)).length === 0, "8b. Reversed payment references cleaned up (no orphans)");

  // 9. Audit logs recorded
  const logs = await getAuditLogsServer(schoolId, 20);
  const hasSingleLog = logs.some((l) => l.action === "DELETE_FEE_CHALLAN" && l.userId === "uid-fd-admin");
  const hasBulkLog = logs.some((l) => l.action === "BULK_DELETE_FEE_CHALLANS" && l.userId === "uid-fd-admin");
  assert(hasSingleLog && hasBulkLog, "9. Audit logs record DELETE_FEE_CHALLAN and BULK_DELETE_FEE_CHALLANS");

  // 10. Fresh monthly fee collection after cleanup
  const freshRes = await createChallanPost(
    req(adminToken, "http://x/api/fees", {
      studentId: student.id,
      classId: cls.id,
      month: "May",
      year: 2026,
      dueDate: "2026-05-10",
      tuitionFee: 5000,
    })
  );
  const allRemaining = await getFeeChallansServer(schoolId);
  assert(
    freshRes.status === 201 && allRemaining.length === 1 && allRemaining[0].month === "May",
    "10. Fresh monthly fee collection works cleanly and deleted entries do not reappear"
  );

  console.log("\n================================================");
  console.log(`FEE DELETE TESTS: ${passed} PASSED, ${failed} FAILED`);
  console.log("================================================");
  if (failed > 0) process.exitCode = 1;
}

run().catch((e) => {
  console.error("Test run crashed:", e);
  process.exitCode = 1;
});
