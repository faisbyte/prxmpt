// The short code `prxmpt login` shows: eight consonants, shown as XXXX-XXXX.

/** Consonants only, so a code never spells a word or mixes up 0 and O. */
export const USER_CODE_ALPHABET = "BCDFGHJKLMNPQRSTVWXZ";

const CODE = new RegExp(`^[${USER_CODE_ALPHABET}]{8}$`);

/** A code as typed or linked, in any case and with or without the hyphen. */
export function parseUserCode(input: string): string | null {
  const code = input.toUpperCase().replace(/[\s-]/g, "");
  return CODE.test(code) ? code : null;
}

export const formatUserCode = (code: string) =>
  `${code.slice(0, 4)}-${code.slice(4)}`;

/**
 * Where onboarding may send a new user back to: the device page and nothing
 * else, so the parameter can't be used to redirect off the site.
 */
export function deviceReturnPath(next: string | undefined): string | null {
  return next && /^\/device\?code=[A-Za-z-]{1,16}$/.test(next) ? next : null;
}
