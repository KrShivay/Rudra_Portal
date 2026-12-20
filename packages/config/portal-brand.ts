import brand from "../tokens/brand.json";

export type BrandSupportHours = string | { en: string; hi?: string };

export const portalBrand: {
  name: string;
  legalName: string;
  address: string;
  support: {
    phone: string;
    email: string;
    whatsApp?: string;
    hours?: BrandSupportHours;
    paymentsEmail: string;
    paymentsEscalationEmail: string;
    walletEmail: string;
    grievanceEmail: string;
  };
} = {
  name: brand.name,
  legalName: brand.legalName,
  address: brand.address,
  support: {
    phone: "+911244010100",
    email: brand.email.support,
    paymentsEmail: brand.email.care,
    paymentsEscalationEmail: brand.email.serviceHead,
    walletEmail: brand.email.queries,
    grievanceEmail: brand.email.grievance,
  },
};
