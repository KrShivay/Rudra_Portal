import { Box } from "@mui/material";
import { cssVar } from "@rd/tokens";
import { tabularNumerals } from "./theme";

const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });
export const formatInr = (rupees: number) => inr.format(rupees);

export type AmountProps = {
  /** Amount in rupees, including any fractional rupees. */
  value: number;
  variant?: "default" | "hero";
  sign?: "in" | "out";
};

export function Amount({ value, variant = "default", sign }: AmountProps) {
  const hero = variant === "hero";
  const direction = sign ?? (value < 0 ? "out" : undefined);
  const prefix = direction === "out" ? "−" : direction === "in" ? "+" : "";
  const color =
    direction === "out"
      ? `var(--rd-kpi-out, ${cssVar("fx-status-failed-fg")})`
      : direction === "in"
        ? `var(--rd-kpi-in, ${cssVar("fx-status-success-fg")})`
        : undefined;
  const formatted = prefix + formatInr(Math.abs(value));
  const currencyEnd = formatted.indexOf("₹") + 1;
  const decimalStart = formatted.indexOf(".");
  const secondary = `var(--rd-kpi-muted, ${cssVar("fx-text-tertiary")})`;

  return (
    <Box
      component="span"
      sx={{
        ...tabularNumerals,
        display: "inline-block",
        whiteSpace: "nowrap",
        textAlign: "right",
        "td > &, th > &": { display: "block" },
        fontWeight: 600,
        color,
      }}
    >
      {hero ? (
        <>
          <Box
            component="span"
            sx={{
              fontSize: `max(${cssVar("fx-type-caption")}, .6em)`,
              color: color ?? secondary,
              fontWeight: 500,
              mr: "3px",
              position: "relative",
              top: "-.42em",
            }}
          >
            {formatted.slice(0, currencyEnd)}
          </Box>
          {formatted.slice(currencyEnd, decimalStart === -1 ? undefined : decimalStart)}
          {decimalStart !== -1 && (
            <Box
              component="span"
              sx={{
                fontSize: `max(${cssVar("fx-type-caption")}, .7em)`,
                color: color ?? secondary,
                fontWeight: 500,
              }}
            >
              {formatted.slice(decimalStart)}
            </Box>
          )}
        </>
      ) : (
        formatted
      )}
    </Box>
  );
}
