import { statusLabel } from "@rd/ui";

export const messages = {
  app: "KYC",
  loading: "Loading…",
  retry: "Try again",
  cancel: "Cancel",
  signIn: "Sign in",
  signOut: "Sign out",
  email: "Staff email",
  password: "Password",
  config: "The KYC portal configuration is unavailable.",
  expired: "Your session expired. Sign in to continue.",
  denied: "Access denied",
  unavailable: "The request could not be completed. Try again.",
  forbidden: "You do not have access to this record or action.",
  missing: "This record could not be found.",
  conflict: "This case has changed. Reload the case to continue.",
  credentials: "The email or password is incorrect.",
  badDocument: "The document could not be verified or opened.",
  invalidCorrection: "Check the fields, reason and replacement documents and try again.",
  syncPending: "More reviews are syncing. Refresh to check for updates.",
  noCases: "No cases match these filters.",
  termsRequired: "Accept the terms and conditions to submit a decision.",
  quickUploadSuccess: "Replacement image submitted for KYC review.",
};

export const statuses = {
  PENDING: statusLabel("pending"),
  ASSIGNED: "Assigned",
  APPROVED: "Approved",
  REJECTED: "Rejected",
} as const;
