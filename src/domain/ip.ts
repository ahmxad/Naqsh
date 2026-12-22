/** The part of an address that identifies one connection for rate limits: IPv4 whole, IPv6 its /64 (one subscriber owns all of it). */
export function rateLimitAddress(ip: string): string {
  // IPv4, or IPv4 mapped into IPv6 (::ffff:192.0.2.1).
  if (ip.includes('.')) return ip.slice(ip.lastIndexOf(':') + 1);
  if (!ip.includes(':')) return ip;
  const [left, right] = ip.split('::').map((half) => half.split(':').filter(Boolean));
  const groups = right ? [...left, ...Array<string>(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right] : left;
  return groups
    .slice(0, 4)
    .map((group) => parseInt(group, 16).toString(16))
    .join(':');
}
