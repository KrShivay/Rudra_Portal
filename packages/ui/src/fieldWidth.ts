/** Max widths (px) for fields that sit inline in a row; stacked form fields use formColumnSx instead. */
export const fieldWidth = {
  otp: 180,
  pinCode: 160,
  ifsc: 200,
  mobile: 240,
  search: 320,
} as const;

export type FieldWidthKey = keyof typeof fieldWidth;
