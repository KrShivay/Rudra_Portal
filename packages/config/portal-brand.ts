import brand from "../tokens/brand.json";

export const portalBrand = {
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
