// Shared BC (money transfer) rules: Aadhaar checksum and the simulator fee schedule.
const d = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 2, 3, 4, 0, 6, 7, 8, 9, 5],
  [2, 3, 4, 0, 1, 7, 8, 9, 5, 6],
  [3, 4, 0, 1, 2, 8, 9, 5, 6, 7],
  [4, 0, 1, 2, 3, 9, 5, 6, 7, 8],
  [5, 9, 8, 7, 6, 0, 4, 3, 2, 1],
  [6, 5, 9, 8, 7, 1, 0, 4, 3, 2],
  [7, 6, 5, 9, 8, 2, 1, 0, 4, 3],
  [8, 7, 6, 5, 9, 3, 2, 1, 0, 4],
  [9, 8, 7, 6, 5, 4, 3, 2, 1, 0],
] as const;
const p = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 5, 7, 6, 2, 8, 3, 0, 9, 4],
  [5, 8, 0, 3, 7, 9, 6, 1, 4, 2],
  [8, 9, 1, 6, 0, 4, 3, 5, 2, 7],
  [9, 4, 5, 3, 1, 2, 6, 8, 7, 0],
  [4, 2, 8, 6, 5, 7, 3, 9, 0, 1],
  [2, 7, 9, 3, 8, 0, 6, 4, 1, 5],
  [7, 0, 4, 6, 9, 1, 3, 2, 5, 8],
] as const;

// True when the digit string passes the Verhoeff checksum (the last digit is the check digit).
export function verhoeffValid(digits: string): boolean {
  let c = 0;
  const reversed = [...digits].reverse();
  for (let i = 0; i < reversed.length; i++) c = d[c]![p[i % 8]![Number(reversed[i])]!]!;
  return c === 0;
}

export const aadhaarValid = (value: string) => /^[0-9]{12}$/.test(value) && verhoeffValid(value);

export const maskAadhaar = (aadhaar: string) => `XXXXXXXX${aadhaar.slice(-4)}`;

// Fees in paise (simulator values; the Java team decides the real schedule).
export const bcVerifyFee = 300;
export const bcTransferFee = (amount: number) =>
  Math.min(5000, Math.max(1000, 1000 + Math.round(amount / 100)));
