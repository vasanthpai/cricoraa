/** Where people write to us. Set per environment (docs/environments.md); unset, no link shows. */
export const contactEmail = (import.meta.env.VITE_CONTACT_EMAIL as string | undefined) || null;

/** An email about one page, with its link filled in. */
export function pageEmail(email: string, subject: string, pageUrl: string, question: string) {
  // Only the address: what follows it can hold a sign-in token or a theme, never needed here.
  const { origin, pathname } = new URL(pageUrl);
  const body = `Page: ${origin}${pathname}\n\n${question}\n`;
  return `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
