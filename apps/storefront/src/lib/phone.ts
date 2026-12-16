// Ghana numbers (0XXXXXXXXX or 233XXXXXXXXX) or any +international number.
export function isValidPhone(value: string): boolean {
  return /^(0\d{9}|233\d{9}|\+\d{8,15})$/.test(value.replace(/[\s\-().]/g, ""));
}
