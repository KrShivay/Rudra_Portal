/** AUTH-2 rule for a password being set; mirrors `newPasswordSchema` in `@rd/server-kit`. */
export function isValidNewPassword(value: string) {
  const length = [...value].length;
  return (
    length >= 8 &&
    length <= 20 &&
    /[A-Za-z]/.test(value) &&
    /\d/.test(value) &&
    !/[\p{Cc}\p{Cs}]/u.test(value)
  );
}
