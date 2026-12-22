/**
 * Headers for responses the Worker renders. Static pages get the same ones from public/_headers (a test keeps
 * the two equal). Astro adds the script and style hashes as a second policy (astro.config.mjs); browsers enforce
 * both, and frame-ancestors has to be here because it doesn't work from a <meta> tag.
 */
export const securityHeaders: Record<string, string> = {
  'Content-Security-Policy': "frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), geolocation=(), microphone=(), payment=(), usb=()',
  'Strict-Transport-Security': 'max-age=31536000',
};

export function addSecurityHeaders(headers: Headers): void {
  // Append: Astro may already have set its own Content-Security-Policy.
  for (const [name, value] of Object.entries(securityHeaders)) headers.append(name, value);
}
