import ElectricBoltOutlined from "@mui/icons-material/ElectricBoltOutlined";
import LocalFireDepartmentOutlined from "@mui/icons-material/LocalFireDepartmentOutlined";
import RouterOutlined from "@mui/icons-material/RouterOutlined";
import WaterDropOutlined from "@mui/icons-material/WaterDropOutlined";
import { Box, ServiceIcon } from "@rd/ui";
import type { ComponentProps } from "react";

const utilityIcons = new Map([
  ["electricity", ElectricBoltOutlined],
  ["water", WaterDropOutlined],
  ["gas", LocalFireDepartmentOutlined],
  ["broadband", RouterOutlined],
]);
const serviceIcons = new Map<string, ComponentProps<typeof ServiceIcon>["name"]>([
  ["landline", "smartphone"],
  ["dth", "device"],
  ["insurance", "shield"],
  ["loan_emi", "settlement"],
  ["fastag", "card"],
  ["credit_card", "card"],
]);

export function CategoryIcon({ code }: { code: string }) {
  const Icon = utilityIcons.get(code);
  return (
    <Box
      aria-hidden="true"
      data-testid="bbps-category-icon"
      sx={{ color: "var(--rd-primary)", "& > svg": { fontSize: "var(--rd-font-size-xl)" } }}
    >
      {Icon ? <Icon /> : <ServiceIcon name={serviceIcons.get(code) ?? "receipt"} />}
    </Box>
  );
}
