import { portalBrand } from "@rd/config/portal-brand";
import { useAppConfig } from "@rd/platform";

export function useSupportBrand() {
  const { brand } = useAppConfig();
  return {
    name: brand?.name ?? portalBrand.name,
    legalName: brand?.legalName ?? portalBrand.legalName,
    address: brand?.address ?? portalBrand.address,
    support: { ...portalBrand.support, ...brand?.support },
  };
}
