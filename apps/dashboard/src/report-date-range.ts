function validDate(value: string) {
  const time = Date.parse(value);
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(time) &&
    new Date(time).toISOString().slice(0, 10) === value
  );
}

export function reportRangeError({ from, to }: { from: string; to: string }) {
  if (!validDate(from) || !validDate(to)) return "Enter both dates.";
  if (to < from) return "The end date must be on or after the start date.";
  if (Date.parse(to) - Date.parse(from) >= 31 * 86_400_000)
    return "Choose a range of up to 31 days.";
  return "";
}
