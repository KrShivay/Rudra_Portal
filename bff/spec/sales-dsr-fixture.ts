import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { attendanceEvents, SALES_CLIENT_ID, sdkFiles } from "../src/modules/sdk/schema.js";
import type { Database } from "../src/platform/db.js";
import {
  salesEmployees,
  salesLeadEvents,
  salesLeads,
  salesVisits,
  salesOverdueLoans,
  salesOverdueUploadBatches,
  backofficeRoles,
  backofficeResponsibilities,
  backofficeRoleResponsibilities,
  backofficeResponsibilityPermissions,
} from "../src/platform/db-schema.js";

export async function seedDsr(
  db: Database["db"],
  employeeId: string,
  other: string,
  inactive: string,
  peer: string,
  adminOnly: string,
) {
  const start = new Date("2026-05-04T00:00:00+05:30");
  const end = new Date("2026-05-04T23:59:59.999+05:30");
  const next = new Date("2026-05-05T00:00:00+05:30");
  const sent = new Date("2026-05-06T10:00:00+05:30");
  const punch = {
    clientId: SALES_CLIENT_ID,
    subject: employeeId,
    eventDate: "2026-05-04",
    lat: 19,
    lon: 72,
    accuracy: 10,
  };
  await db.insert(attendanceEvents).values([
    { ...punch, eventType: "check_in", createdAt: start, status: "corrected" },
    { ...punch, eventType: "check_out", createdAt: new Date(start.getTime() + 3600000) },
    { ...punch, eventType: "check_out", createdAt: end, status: "voided" },
    { ...punch, eventType: "check_in", createdAt: start, subject: inactive },
  ]);
  await db
    .update(salesEmployees)
    .set({ fullName: "Beta Exec" })
    .where(eq(salesEmployees.id, other));
  const [role] = await db
    .insert(backofficeRoles)
    .values({ portal: "sales", name: "dsr_admin_only" })
    .returning();
  const [resp] = await db
    .insert(backofficeResponsibilities)
    .values({ name: "dsr_admin_permissions" })
    .returning();
  await db
    .insert(backofficeResponsibilityPermissions)
    .values({ responsibilityId: resp!.id, permission: "admin.employees.manage" });
  await db
    .insert(backofficeRoleResponsibilities)
    .values({ roleId: role!.id, responsibilityId: resp!.id });
  await db.update(salesEmployees).set({ roleId: role!.id }).where(eq(salesEmployees.id, adminOnly));

  const photo = randomUUID();
  await db.insert(sdkFiles).values({
    id: photo,
    clientId: SALES_CLIENT_ID,
    subject: employeeId,
    mime: "image/jpeg",
    size: 1,
    sha256: "0".repeat(64),
    storageRef: "inline:" + photo,
    status: "uploaded",
  });
  const leadId = randomUUID(),
    agentId = randomUUID(),
    loanId = randomUUID();
  const lead = {
    customerType: "agent" as const,
    outcome: "onboarding" as const,
    customerName: "Test buyer",
    shopName: "Hidden shop",
    rmn: "9876543211",
    shopPhotoFileId: photo,
    latitude: 19,
    longitude: 72,
    accuracyM: 10,
    locationFixAt: start,
    shopAddress: "Private lane",
    pincode: "400001",
    city: "Mumbai",
    district: "Mumbai",
    state: "Maharashtra",
    businessType: "shop",
    businessPotential: "high",
    ownerEmployeeId: peer,
    createdByEmployeeId: employeeId,
    idempotencyKey: randomUUID(),
    requestHash: "hash",
    formSubmittedAt: sent,
    createdAt: sent,
  };
  await db.insert(salesLeads).values([
    { ...lead, id: leadId, status: "new" },
    {
      ...lead,
      agentId,
      status: "approved",
      ownerEmployeeId: peer,
      rmn: "9876543212",
      idempotencyKey: randomUUID(),
      shopName: "Agent shop",
      locationFixAt: new Date("2026-04-01"),
    },
  ]);
  const event = { leadId, remark: "Private note" };
  const actor = { ...event, actorType: "employee" as const, actorEmployeeId: employeeId };
  const system = { ...event, eventType: "status_changed" as const, actorType: "system" as const };
  // Offline creation is sent Wednesday. A separate lead progresses on Monday.
  const [progress] = await db.select().from(salesLeads).where(eq(salesLeads.agentId, agentId));
  const progressId = progress!.id;
  await db.insert(salesLeadEvents).values([
    { ...actor, eventType: "created", toOwnerId: employeeId, toStatus: "new", createdAt: sent },
    {
      ...actor,
      eventType: "remapped",
      fromOwnerId: other,
      toOwnerId: peer,
      createdAt: new Date(sent.getTime() + 4),
    },
    {
      ...actor,
      eventType: "status_changed",
      toStatus: "not_interested",
      createdAt: new Date(sent.getTime() + 2),
    },
    {
      ...actor,
      eventType: "reopened",
      toStatus: "new",
      fromOwnerId: employeeId,
      toOwnerId: other,
      createdAt: new Date(sent.getTime() + 3),
    },
    {
      ...actor,
      eventType: "created",
      leadId: progressId,
      toOwnerId: employeeId,
      toStatus: "new",
      createdAt: new Date("2026-04-01"),
    },
    ...["onboarding_in_progress", "kyc_submitted", "rejected"].map((toStatus) => ({
      ...system,
      leadId: progressId,
      toStatus,
      createdAt: end,
    })),
    {
      ...actor,
      eventType: "remapped",
      leadId: progressId,
      fromOwnerId: employeeId,
      toOwnerId: peer,
      createdAt: sent,
    },
    ...["onboarding_in_progress", "kyc_submitted", "approved"].map((toStatus) => ({
      ...system,
      leadId: progressId,
      toStatus,
      createdAt: next,
    })),
  ]);
  const [batch] = await db
    .insert(salesOverdueUploadBatches)
    .values({
      fileDigest: "a".repeat(64),
      asOfDate: "2026-05-04",
      reason: "test",
      totalRows: 1,
      addedCount: 1,
      updatedCount: 0,
      unchangedCount: 0,
      removedCount: 0,
    })
    .returning();
  await db.insert(salesOverdueLoans).values({
    id: loanId,
    loanId: "test-loan",
    customerName: "Test debtor",
    customerMobile: "9876543213",
    customerType: "agent",
    overdueAmountPaise: 1234567,
    dpd: 3,
    assignedEmployeeId: employeeId,
    asOfDate: "2026-05-04",
    shopAddress: "Private lane",
    pincode: "400001",
    firstSeenBatchId: batch!.id,
    lastSeenBatchId: batch!.id,
  });
  const visit = {
    employeeId,
    shopPhotoFileId: photo,
    locationFixAt: end,
    createdAt: sent,
    distanceM: 42,
    outcome: "interested",
    remarks: "Private note",
    requestHash: "test",
  };
  const due = {
    ...visit,
    subjectType: "overdue_loan" as const,
    subjectId: loanId,
    outcome: "paid",
    paymentMade: true,
    paymentProofFileId: photo,
    paymentAmountPaise: 345678,
  };
  await db.insert(salesVisits).values([
    { ...visit, subjectType: "lead", subjectId: leadId, clientKey: randomUUID() },
    { ...visit, subjectType: "joiner", subjectId: agentId, clientKey: randomUUID() },
    { ...due, clientKey: randomUUID() },
    {
      ...due,
      interactionType: "call",
      clientKey: randomUUID(),
      shopPhotoFileId: null,
      distanceM: null,
    },
    {
      ...visit,
      locationFixAt: next,
      subjectType: "lead",
      subjectId: leadId,
      clientKey: randomUUID(),
    },
  ]);
  return { leadId, agentId, loanId, progressId };
}
