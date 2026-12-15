/** Standard max-width sizes (px) so form fields match their expected content length. */
export const fieldWidth = {
  otp: 180,
  pinCode: 160,
  ifsc: 200,
  mobile: 240,
  amount: 240,
  search: 320,
  name: 360,
  email: 360,
} as const;

export type FieldWidthKey = keyof typeof fieldWidth;
