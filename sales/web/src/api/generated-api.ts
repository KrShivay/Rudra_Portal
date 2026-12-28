// Generated from contracts/bff-api/openapi.json. Do not edit.
import { emptyApi as api } from "./base-api";
const injectedRtkApi = api.injectEndpoints({
  endpoints: (build) => ({
    salesAuthCaptcha: build.query<SalesAuthCaptchaApiResponse, SalesAuthCaptchaApiArg>({
      query: () => ({ url: `/sales/auth/v1/captcha` }),
    }),
    salesAuthLogin: build.mutation<SalesAuthLoginApiResponse, SalesAuthLoginApiArg>({
      query: (queryArg) => ({
        url: `/sales/auth/v1/login`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    salesAuthOtpResend: build.mutation<SalesAuthOtpResendApiResponse, SalesAuthOtpResendApiArg>({
      query: (queryArg) => ({
        url: `/sales/auth/v1/challenge/${encodeURIComponent(String(queryArg.challengeId))}/otp/resend`,
        method: "POST",
      }),
    }),
    salesAuthOtpVerify: build.mutation<SalesAuthOtpVerifyApiResponse, SalesAuthOtpVerifyApiArg>({
      query: (queryArg) => ({
        url: `/sales/auth/v1/challenge/${encodeURIComponent(String(queryArg.challengeId))}/otp/verify`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    salesAuthLogout: build.mutation<SalesAuthLogoutApiResponse, SalesAuthLogoutApiArg>({
      query: () => ({ url: `/sales/auth/v1/logout`, method: "POST" }),
    }),
    salesMe: build.query<SalesMeApiResponse, SalesMeApiArg>({
      query: () => ({ url: `/sales/me/v1/` }),
    }),
  }),
  overrideExisting: false,
});
export { injectedRtkApi as api };
export type SalesAuthCaptchaApiResponse = /** status 200 Default Response */ {
  id: string;
  image: string;
  length: number;
  expiresIn: number;
};
export type SalesAuthCaptchaApiArg = void;
export type SalesAuthLoginApiResponse = /** status 200 Default Response */ {
  expiresIn: number;
  resendIn: number | null;
  sendsLeft: number;
  challengeId: string;
  maskedMobile: string;
};
export type SalesAuthLoginApiArg = {
  body: {
    mobile: string;
    captcha: {
      id: string;
      answer: string;
    };
  };
};
export type SalesAuthOtpResendApiResponse = /** status 200 Default Response */ {
  expiresIn: number;
  resendIn: number | null;
  sendsLeft: number;
};
export type SalesAuthOtpResendApiArg = {
  challengeId: string;
};
export type SalesAuthOtpVerifyApiResponse = /** status 200 Default Response */ {
  status: "ok";
};
export type SalesAuthOtpVerifyApiArg = {
  challengeId: string;
  body: {
    code: string;
  };
};
export type SalesAuthLogoutApiResponse = /** status 200 Default Response */ {
  status: "ok";
};
export type SalesAuthLogoutApiArg = void;
export type SalesMeApiResponse = /** status 200 Default Response */ {
  employeeId: string;
  employeeCode: string;
  name: string;
  levelLabel: string;
  permissions: string[];
  maskedMobile: string;
};
export type SalesMeApiArg = void;
export type FieldErrors = {
  [key: string]: string;
};
export type Problem = {
  type: string;
  title: string;
  status: number;
  code: string;
  reason?: string;
  detail: string;
  requestId: string;
  moneyBlockedUntil?: string;
  attemptsLeft?: number;
  required?: string[];
  fieldErrors?: FieldErrors;
};
