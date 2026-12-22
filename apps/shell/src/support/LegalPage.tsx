import type { ReactNode } from "react";
import { Link as RouterLink } from "react-router-dom";
import {
  Box,
  Button,
  Link,
  PageHeader,
  Panel,
  Stack,
  ThemeModeSwitch,
  Typography,
  useLanguage,
} from "@rd/ui";
import { LanguageSwitch } from "../LanguageSwitch";
import { useSupportBrand } from "./brand";
import { legalPages, type LegalDocument } from "./links";
import { SupportFooter } from "./SupportFooter";

function Email({ address }: { address: string }) {
  return (
    <Link href={`mailto:${address}`} sx={{ overflowWrap: "anywhere" }}>
      {address}
    </Link>
  );
}

type Section = { title: string; content: ReactNode };

// The legacy wallet terms and grievance policy inform this copy. The legacy
// privacy page was hosted externally, so the on-portal text uses the legacy privacy clauses.
export function LegalPage({ document }: { document: LegalDocument }) {
  const brand = useSupportBrand();
  const { support } = brand;
  const { language } = useLanguage();
  const sections: Record<LegalDocument, Section[]> = {
    terms: [
      {
        title: "Using the portal",
        content: `These terms govern access to the ${brand.name} agent portal and its wallet and payment services, operated by ${brand.legalName}. Use the services only through your authorized account and for lawful transactions. Provide accurate registration information and notify support when your details change.`,
      },
      {
        title: "Account security",
        content:
          "Keep control of your account and protect your sign-in and transaction credentials. Review your transactions and tell support promptly about unauthorized activity. Keep your password, PIN, TPIN and one-time codes private.",
      },
      {
        title: "Payments, charges and refunds",
        content:
          "Check the recipient, account details, amount and applicable charges before authorizing a payment. Completed payments are generally final. If a payment remains unsuccessful 72 hours after a debit, contact support with the transaction reference, amount and date. If the investigation confirms a debit without delivery, the wallet refund is due within 21 working days of receipt of the complaint.",
      },
      {
        title: "Service availability and account access",
        content:
          "Maintenance, technical faults and payment partner outages can interrupt services. Access may be suspended or ended for prohibited activity or a violation of these terms.",
      },
      {
        title: "Dispute resolution",
        content: `The terms are governed by the laws of India. ${brand.legalName} may refer a dispute to individual arbitration in New Delhi under the Arbitration and Conciliation Act, 1996, conducted in English. The courts in New Delhi have jurisdiction subject to the arbitration provision and any agreement between the parties.`,
      },
      {
        title: "Changes to these terms",
        content:
          "Updated terms apply prospectively when they are published in the portal. If a provision is unenforceable, the remaining provisions continue to apply.",
      },
      {
        title: "Questions about these terms",
        content: (
          <>
            Contact <Email address={support.email} /> with questions about the terms. For an
            unresolved concern, follow the{" "}
            <Link component={RouterLink} to={legalPages.grievance.path}>
              grievance process
            </Link>
            .
          </>
        ),
      },
    ],
    privacy: [
      {
        title: "Information used by the portal",
        content: `${brand.legalName} uses account, contact and identity verification information to identify agents, secure their accounts and provide portal access. Transaction details and support correspondence help process payments, investigate problems and respond to complaints.`,
      },
      {
        title: "Location",
        content:
          "The portal needs your device's location to work. While you are signed in, your browser shares your current location with each request. We record it with your session, your sign-in, each transaction and each account change, and share it with the bank or payment partner that processes a transaction, for regulatory and fraud checks. We do not use it for marketing or any other purpose. If location is off or blocked, you cannot sign in or use the portal until you turn it on. These legal pages stay available without location.",
      },
      {
        title: "Sharing and confidentiality",
        content:
          "Information needed to process a transaction may be shared with the relevant payment provider. Information may also be disclosed to authorities when required by law. Account and transaction records are handled confidentially and retained as required by applicable law and regulation.",
      },
      {
        title: "Closing your account",
        content: (
          <>
            To close your agent account, contact <Email address={support.email} /> or call{" "}
            <Link href={`tel:${support.phone}`}>{support.phone}</Link> with your agent code. Support
            confirms the request and closes the account, after which you can no longer sign in.
            Account and transaction records are not erased; they are kept for the period required by
            applicable law and regulation.
          </>
        ),
      },
      {
        title: "Privacy questions",
        content: (
          <>
            Contact <Email address={support.email} /> for privacy questions or to request a
            correction to your account information. For an unresolved privacy concern, contact{" "}
            <Email address={support.grievanceEmail} />.
          </>
        ),
      },
    ],
    grievance: [
      {
        title: "Start with customer care",
        content: (
          <>
            Send your transaction reference and a description of the issue. For payments, contact{" "}
            <Email address={support.paymentsEmail} />. For wallet queries, contact{" "}
            <Email address={support.walletEmail} />. You can also call{" "}
            <Link href={`tel:${support.phone}`}>{support.phone}</Link>. Keep your complaint
            reference and keep credentials out of your correspondence.
          </>
        ),
      },
      {
        title: "Escalate an unresolved complaint",
        content: (
          <>
            Include the complaint reference and previous correspondence. Escalate payment issues to{" "}
            <Email address={support.paymentsEscalationEmail} /> and wallet issues to{" "}
            <Email address={support.email} />. If the issue remains unresolved, email the grievance
            officer at <Email address={support.grievanceEmail} />.
            <Box component="address" sx={{ mt: 1, fontStyle: "normal" }}>
              {brand.address}
            </Box>
          </>
        ),
      },
      {
        title: "Estimated response times",
        content: (
          <>
            Response times depend on the investigation. Keep your complaint reference for follow-up.
            <Box component="ul" sx={{ mb: 0, pl: 3 }}>
              <li>Initial response within 24 hours</li>
              <li>Follow-up within 48 hours</li>
              <li>Escalated cases within 7 days</li>
              <li>Grievance review within 21 days</li>
            </Box>
          </>
        ),
      },
    ],
  };

  return (
    <Stack spacing={3} sx={{ maxWidth: 880, mx: "auto", px: { xs: 2, sm: 4 }, py: 3 }}>
      <Stack
        component="header"
        direction="row"
        justifyContent="space-between"
        alignItems="center"
        gap={1}
      >
        <Typography fontWeight={700}>{brand.name}</Typography>
        <Stack direction="row" alignItems="center" spacing={1}>
          <LanguageSwitch testId="legal-language-select" />
          <ThemeModeSwitch />
        </Stack>
      </Stack>
      <Box>
        <Button component={RouterLink} to="/" variant="outlined" data-testid="legal-back">
          Back to portal
        </Button>
      </Box>
      <Stack component="main" spacing={2}>
        <PageHeader title={legalPages[document].label} description={brand.legalName} />
        {sections[document].map(({ title, content }) => (
          <Panel key={title} title={title}>
            <Typography component="div" variant="body2">
              {content}
            </Typography>
          </Panel>
        ))}
        {document === "privacy" && (
          <Panel title={language === "hi" ? "निदान" : "Diagnostics"}>
            <Typography component="div" variant="body2">
              {language === "hi"
                ? "त्रुटि ट्रैकिंग सक्षम होने पर, समस्या सुलझाने के लिए केवल त्रुटि की सीमित और संवेदनशील जानकारी हटाई गई तकनीकी जानकारी भेजी जाती है। PIN, OTP, पासवर्ड या टोकन नहीं भेजे जाते।"
                : "When error tracking is enabled, limited redacted technical information about errors is sent to help resolve problems. PINs, OTPs, passwords and tokens are not sent."}
            </Typography>
          </Panel>
        )}
      </Stack>
      <SupportFooter />
    </Stack>
  );
}
