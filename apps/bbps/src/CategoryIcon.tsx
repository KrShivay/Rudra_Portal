import ElectricBoltOutlined from "@mui/icons-material/ElectricBoltOutlined";
import WaterDropOutlined from "@mui/icons-material/WaterDropOutlined";
import LocalFireDepartmentOutlined from "@mui/icons-material/LocalFireDepartmentOutlined";
import RouterOutlined from "@mui/icons-material/RouterOutlined";
import PhoneOutlined from "@mui/icons-material/PhoneOutlined";
import SatelliteAltOutlined from "@mui/icons-material/SatelliteAltOutlined";
import HealthAndSafetyOutlined from "@mui/icons-material/HealthAndSafetyOutlined";
import AccountBalanceOutlined from "@mui/icons-material/AccountBalanceOutlined";
import DirectionsCarOutlined from "@mui/icons-material/DirectionsCarOutlined";
import SchoolOutlined from "@mui/icons-material/SchoolOutlined";
import CreditCardOutlined from "@mui/icons-material/CreditCardOutlined";
import ReceiptLongOutlined from "@mui/icons-material/ReceiptLongOutlined";

const icons = new Map([
  ["electricity", ElectricBoltOutlined],
  ["water", WaterDropOutlined],
  ["gas", LocalFireDepartmentOutlined],
  ["broadband", RouterOutlined],
  ["landline", PhoneOutlined],
  ["dth", SatelliteAltOutlined],
  ["insurance", HealthAndSafetyOutlined],
  ["loan_emi", AccountBalanceOutlined],
  ["fastag", DirectionsCarOutlined],
  ["education", SchoolOutlined],
  ["credit_card", CreditCardOutlined],
]);

export function CategoryIcon({ code }: { code: string }) {
  const Icon = icons.get(code) ?? ReceiptLongOutlined;
  return (
    <Icon
      aria-hidden="true"
      sx={{ fontSize: "var(--rd-font-size-xl)", color: "var(--rd-primary)" }}
    />
  );
}
