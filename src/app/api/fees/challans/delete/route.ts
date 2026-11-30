import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth, requireRecentAuth } from "@/lib/firebase/server-auth";
import { createAuditLogServer, deleteFeeChallanServer } from "@/lib/firebase/server-db";
import { idString, parseJsonBody } from "@/lib/input-validation";
import { serviceBusyResponseFor } from "@/lib/firebase/firestore-errors";

const deleteChallansSchema = z
  .object({
    challanIds: z.array(idString).min(1, "Select at least one fee entry to delete.").max(200),
    reason: z.string().trim().max(500).optional(),
  })
  .strict();

/**
 * POST /api/fees/challans/delete
 *
 * Admin-only permanent deletion of one or more FeeChallanDoc entries.
 * Only challans with ZERO active payments (paidAmount === 0 and no non-REVERSED PaymentDoc)
 * can be deleted; any challan with active payments is blocked with 409 (single) or reported
 * in `blocked` (bulk) so financial records representing received payments are never silently
 * hard-deleted without reconciliation.
 */
export async function POST(req: NextRequest) {
  try {
    const authUser = await requireAuth(req, ["ADMIN"]);
    const parsed = await parseJsonBody(req, deleteChallansSchema);
    if (!parsed.ok) return parsed.response;
    requireRecentAuth(authUser, "delete fee challans", req);

    const uniqueIds = Array.from(new Set(parsed.data.challanIds));
    const reason = parsed.data.reason?.trim() || "Initial setup / test fee entry cleanup";

    const deleted: {
      id: string;
      challanNo: string;
      studentName: string;
      month: string;
      year: number;
      totalExpected: number;
      cleanedPayments: number;
    }[] = [];
    const blocked: { id: string; paidAmount: number; reason: string }[] = [];
    const notFound: string[] = [];

    for (const id of uniqueIds) {
      const res = await deleteFeeChallanServer(authUser.schoolId, id);
      if (res.ok) {
        deleted.push({
          id: res.challan.id,
          challanNo: res.challan.challanNo,
          studentName: res.challan.studentName || res.challan.studentId,
          month: res.challan.month,
          year: res.challan.year,
          totalExpected: res.challan.totalExpected,
          cleanedPayments: res.cleanedPayments,
        });
      } else if (res.error === "HAS_PAYMENTS") {
        blocked.push({
          id,
          paidAmount: res.paidAmount || 0,
          reason: "Active payment(s) recorded against this entry. Reverse the payment voucher(s) first.",
        });
      } else {
        notFound.push(id);
      }
    }

    // For single-entry deletion, surface exact 404 or 409 status directly.
    if (uniqueIds.length === 1 && deleted.length === 0) {
      if (blocked.length === 1) {
        return NextResponse.json(
          {
            error: `Cannot delete this fee entry because Rs. ${blocked[0].paidAmount} has already been paid. Reverse or adjust the payment voucher(s) in Voucher Management first.`,
            blocked,
          },
          { status: 409 }
        );
      }
      return NextResponse.json({ error: "Fee entry not found for this school." }, { status: 404 });
    }

    const totalExpectedRemoved = deleted.reduce((sum, d) => sum + (Number(d.totalExpected) || 0), 0);

    if (deleted.length > 0) {
      const action = deleted.length === 1 ? "DELETE_FEE_CHALLAN" : "BULK_DELETE_FEE_CHALLANS";
      const summaryItems = deleted
        .slice(0, 10)
        .map((d) => `${d.challanNo} (${d.studentName}, ${d.month} ${d.year}, Rs. ${d.totalExpected})`)
        .join("; ");
      const moreSuffix = deleted.length > 10 ? ` ...and ${deleted.length - 10} more` : "";

      await createAuditLogServer(
        authUser.schoolId,
        authUser.uid,
        authUser.email,
        authUser.role,
        action,
        "FEE_CHALLAN",
        deleted.length === 1 ? deleted[0].id : "BULK",
        `Deleted ${deleted.length} fee challan(s) totaling Rs. ${totalExpectedRemoved}. ` +
          `Reason: "${reason}". Entries: ${summaryItems}${moreSuffix}`
      );
    }

    return NextResponse.json({
      success: true,
      deletedCount: deleted.length,
      deletedIds: deleted.map((d) => d.id),
      totalExpectedRemoved,
      blocked,
      notFound,
    });
  } catch (error: any) {
    if (error instanceof Response) return error;
    const busy = serviceBusyResponseFor(error, "/api/fees/challans/delete");
    if (busy) return busy;
    console.error("Fee challan delete error:", error);
    return NextResponse.json({ error: "Failed to delete fee entry." }, { status: 500 });
  }
}
