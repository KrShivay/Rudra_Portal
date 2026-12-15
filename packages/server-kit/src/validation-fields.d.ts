type Language = "en" | "hi";
type Message = Record<Language, string>;
type Issue = {
  code: string;
  path: readonly PropertyKey[];
  message?: string;
};
type FastifyIssue = {
  keyword: string;
  instancePath: string;
  message?: string;
  params: Record<string, unknown>;
};

export const validationMessages: Record<
  | "FIELD_REQUIRED"
  | "FIELD_MIN_LENGTH"
  | "FIELD_MAX_LENGTH"
  | "FIELD_EXACT_LENGTH"
  | "FIELD_FORMAT"
  | "FIELD_EMAIL_FORMAT"
  | "FIELD_DATE_FORMAT"
  | "FIELD_OPTION"
  | "FIELD_INVALID"
  | "FIELD_WRONG_TYPE"
  | "FIELD_WHOLE_NUMBER"
  | "FIELD_NUMBER"
  | "FIELD_TEXT"
  | "FIELD_NUMBER_MIN"
  | "FIELD_NUMBER_MAX"
  | "FIELD_NUMBER_ABOVE"
  | "FIELD_NUMBER_BELOW",
  Message
>;
export const paiseBound: string;
export function validationLanguage(header: string | undefined): Language;
export function withMissingFields<T, Result>(
  compiler: (options: T) => (input: unknown) => Result,
): (options: T) => (input: unknown) => Result;
export function fastifyIssues(issues: readonly FastifyIssue[]): Issue[];
export function validationFields(
  issues: readonly Issue[],
  language: Language,
  catalogue?: typeof validationMessages,
): Record<string, string>;
