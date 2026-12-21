export const PASSWORD_MIN_LENGTH = 8;
export const NAME_MIN_LENGTH = 3;

export function validateName(label: string, value: string): string | undefined {
  if (value.trim().length < NAME_MIN_LENGTH) {
    return `${label} must be at least ${NAME_MIN_LENGTH} characters.`;
  }
  return undefined;
}

export function validatePassword(value: string, required: boolean): string | undefined {
  if (!value) return required ? "Password is required." : undefined;
  if (value.length < PASSWORD_MIN_LENGTH) {
    return `Password must be at least ${PASSWORD_MIN_LENGTH} characters.`;
  }
  return undefined;
}
