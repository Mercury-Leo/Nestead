import type { ImportError } from './types';

/**
 * The SSRF guard: only http(s), and no private, loopback or link-local
 * addresses, whether written literally or resolved from a name.
 */

function ipv4Private(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return false;
  const [a, b] = parts as [number, number, number, number];
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0) ||
    (a === 198 && (b === 18 || b === 19)) ||
    a >= 224
  );
}

/**
 * An IPv6 address as its eight 16-bit groups, whichever way it is written:
 * shortened with "::", ending in a dotted IPv4 address, in brackets, or with a
 * zone ("fe80::1%eth0"). Null when it is not one.
 */
function ipv6Groups(ip: string): number[] | null {
  let text = ip.toLowerCase().replace(/^\[|\]$/g, '').replace(/%.*$/, '');
  const dotted = /^(.*:)(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(text);
  if (dotted !== null) {
    const [a, b, c, d] = dotted.slice(2).map(Number) as [number, number, number, number];
    if ([a, b, c, d].some((part) => part > 255)) return null;
    text = `${dotted[1]}${(a * 256 + b).toString(16)}:${(c * 256 + d).toString(16)}`;
  }
  const halves = text.split('::');
  if (halves.length > 2) return null;
  const [head, tail] = halves.map((half) => (half === '' ? [] : half.split(':'))) as [string[], string[] | undefined];
  const zeros = 8 - head.length - (tail?.length ?? 0);
  if (tail === undefined ? zeros !== 0 : zeros < 1) return null;
  const groups = [...head, ...(tail === undefined ? [] : [...Array<string>(zeros).fill('0'), ...tail])];
  return groups.every((group) => /^[0-9a-f]{1,4}$/.test(group)) ? groups.map((group) => parseInt(group, 16)) : null;
}

function ipv6Private(ip: string): boolean {
  const groups = ipv6Groups(ip);
  // Not an address we can read, so not one we can clear.
  if (groups === null) return true;
  const [a, b, c, d, e, f, g, h] = groups as [number, number, number, number, number, number, number, number];
  const ipv4 = (high: number, low: number): boolean => ipv4Private(`${high >> 8}.${high & 255}.${low >> 8}.${low & 255}`);
  // An IPv4 address inside an IPv6 one reaches the same machine, so it is judged as IPv4:
  // ::a.b.c.d (with :: and ::1 among them), ::ffff:a.b.c.d and ::ffff:0:a.b.c.d, NAT64 and 6to4.
  if (a === 0 && b === 0 && c === 0 && d === 0 && ((e === 0 && (f === 0 || f === 0xffff)) || (e === 0xffff && f === 0))) return ipv4(g, h);
  if (a === 0x64 && b === 0xff9b) return c !== 0 || d !== 0 || e !== 0 || f !== 0 || ipv4(g, h);
  if (a === 0x2002) return ipv4(b, c);
  // Teredo hides an IPv4 address too, and is long out of use.
  if (a === 0x2001 && b === 0) return true;
  // Unique local, link-local, site-local and multicast.
  return (a & 0xfe00) === 0xfc00 || (a & 0xffc0) === 0xfe80 || (a & 0xffc0) === 0xfec0 || (a & 0xff00) === 0xff00;
}

export function isPrivateAddress(address: string): boolean {
  return address.includes(':') ? ipv6Private(address) : ipv4Private(address);
}

function isIpLiteral(host: string): boolean {
  return /^\d+\.\d+\.\d+\.\d+$/.test(host) || host.startsWith('[') || host.includes(':');
}

/** Why a URL may not be fetched, or null when it may. */
export async function checkUrl(raw: string, resolveHost?: (host: string) => Promise<string[]>): Promise<ImportError | null> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return 'invalid-url';
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return 'invalid-url';
  if (url.username !== '' || url.password !== '') return 'blocked';
  // A name may end in a dot ("localhost."): the same name, so judged without it.
  const host = url.hostname.toLowerCase().replace(/\.+$/, '');
  if (host === '' || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) {
    return 'blocked';
  }
  if (isIpLiteral(host)) return isPrivateAddress(host) ? 'blocked' : null;
  if (!host.includes('.')) return 'blocked';
  if (resolveHost !== undefined) {
    try {
      const addresses = await resolveHost(host);
      if (addresses.length === 0 || addresses.some(isPrivateAddress)) return 'blocked';
    } catch {
      return 'fetch-failed';
    }
  }
  return null;
}
