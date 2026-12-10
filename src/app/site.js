// Site-level constants.
//
// Things that are neither codec parameters nor formatting: the handful of
// values that appear in more than one place on the site and must not be
// allowed to disagree with each other.

export const SITE_NAME = 'File Alchemy';

/**
 * Contact address. Written once here and referenced everywhere, so it cannot
 * end up correct on one page and stale on another.
 */
export const CONTACT_EMAIL = 'darkmode.pty.official@gmail.com';

/** A mailto with a prefilled subject, so replies arrive already labelled. */
export const contactMailto = (subject = SITE_NAME) =>
  `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(subject)}`;
