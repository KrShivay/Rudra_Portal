// PIN/TPIN strength: six digits, not all equal, not a consecutive ascending/descending run.
export function isWeakPin(value: string) {
  const digits = [...value].map(Number);
  const steps = digits.slice(1).map((digit, index) => digit - digits[index]!);
  return (
    steps.every((step) => step === 0) ||
    steps.every((step) => step === 1) ||
    steps.every((step) => step === -1)
  );
}
