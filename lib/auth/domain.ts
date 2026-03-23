export const CONTENTSTACK_EMAIL_DOMAIN = "contentstack.com";

export function isContentstackEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  const part = email.split("@")[1]?.toLowerCase();
  return part === CONTENTSTACK_EMAIL_DOMAIN;
}
