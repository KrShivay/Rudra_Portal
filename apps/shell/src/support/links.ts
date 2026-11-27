export const supportPage = { path: "/support", label: "Help & support" } as const;

export const legalPages = {
  terms: { path: "/legal/terms", label: "Terms of use" },
  privacy: { path: "/legal/privacy", label: "Privacy policy" },
  grievance: { path: "/legal/grievance", label: "Grievance officer" },
} as const;

export type LegalDocument = keyof typeof legalPages;
