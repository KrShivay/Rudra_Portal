import AccountBalanceOutlined from "@mui/icons-material/AccountBalanceOutlined";
import AccountBalanceWalletOutlined from "@mui/icons-material/AccountBalanceWalletOutlined";
import CreditCard from "@mui/icons-material/CreditCard";
import DevicesOtherOutlined from "@mui/icons-material/DevicesOtherOutlined";
import FingerprintOutlined from "@mui/icons-material/FingerprintOutlined";
import QrCode2Outlined from "@mui/icons-material/QrCode2Outlined";
import ReceiptLongOutlined from "@mui/icons-material/ReceiptLongOutlined";
import Hub from "@mui/icons-material/Hub";
import Payments from "@mui/icons-material/Payments";
import Shield from "@mui/icons-material/Shield";
import SmartphoneOutlined from "@mui/icons-material/SmartphoneOutlined";
import SwapHorizOutlined from "@mui/icons-material/SwapHorizOutlined";

const icons = {
  smartphone: SmartphoneOutlined,
  receipt: ReceiptLongOutlined,
  transfer: SwapHorizOutlined,
  fingerprint: FingerprintOutlined,
  wallet: AccountBalanceWalletOutlined,
  settlement: AccountBalanceOutlined,
  device: DevicesOtherOutlined,
  qr: QrCode2Outlined,
  card: CreditCard,
  shield: Shield,
  payments: Payments,
  hub: Hub,
};

export function ServiceIcon({ name }: { name: keyof typeof icons }) {
  const Icon = icons[name];
  return <Icon fontSize="small" />;
}
