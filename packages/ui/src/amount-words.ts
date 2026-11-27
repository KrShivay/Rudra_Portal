const units = [
  "zero",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
  "eleven",
  "twelve",
  "thirteen",
  "fourteen",
  "fifteen",
  "sixteen",
  "seventeen",
  "eighteen",
  "nineteen",
];
const tens = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
const scales = [
  [10_000_000, "crore"],
  [100_000, "lakh"],
  [1_000, "thousand"],
  [100, "hundred"],
] as const;

function numberWords(value: number): string {
  if (value < 20) return units[value]!;
  if (value < 100) {
    const tail = value % 10;
    return tens[Math.floor(value / 10)]! + (tail ? `-${units[tail]}` : "");
  }
  const [size, name] = scales.find(([size]) => value >= size)!;
  const remainder = value % size;
  return `${numberWords(Math.floor(value / size))} ${name}${remainder ? ` ${numberWords(remainder)}` : ""}`;
}

/** Spell an amount in Indian English from integer paise. */
export function amountInWords(paise: number) {
  if (!Number.isSafeInteger(paise) || paise < 0) return undefined;
  const whole = Math.floor(paise / 100);
  const fraction = paise % 100;
  const rupees = `${numberWords(whole)} ${whole === 1 ? "rupee" : "rupees"}`;
  const change = fraction
    ? ` and ${numberWords(fraction)} ${fraction === 1 ? "paisa" : "paise"}`
    : "";
  return rupees[0]!.toUpperCase() + rupees.slice(1) + change;
}
