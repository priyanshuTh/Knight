import { AffectedProduct, Vulnerability } from '../../shared/models/vulnerability';
import { simplify } from '../software-discovery/program-names';

// compares versions number by number, so 131.0.10 is newer than 131.0.9; below 0
// when a is older than b
export function compareVersions(a: string, b: string): number {
  const left = a.split(/\D+/).filter(Boolean).map(Number);
  const right = b.split(/\D+/).filter(Boolean).map(Number);
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    const difference = (left[i] ?? 0) - (right[i] ?? 0);
    if (difference) {
      return difference;
    }
  }
  return 0;
}

export interface FixInfo {
  text: string;
  // set when the record names one fixed version, so a member's version can be compared
  fixedIn?: string;
  // the fixed version depends on the line of the product, which the flaw's page lists
  seePage: boolean;
}

// the ends of the API's version texts that hold a number as a word of its own, once
// each; Log4j's "2.0-beta9 to before log4j-core*" and git commit hashes have none
function endsOf(texts: string[], pattern: RegExp): string[] {
  const ends = texts.map((text) => text.match(pattern)?.[1] ?? '');
  return [...new Set(ends.filter((end) => /(^|[^a-z0-9])\d/i.test(end)))];
}

// what a CVE record says about the fix; most records name no fixed version
export function fixInfo(affected: AffectedProduct[]): FixInfo {
  const texts = affected.flatMap((item) => item.versions);
  const fixedIn = endsOf(texts, / to before (.+)$/);
  const upTo = endsOf(texts, / to (?!before )(.+)$/);
  if (fixedIn.length === 1) {
    return { text: `Fixed in ${fixedIn[0]}.`, fixedIn: fixedIn[0], seePage: false };
  }
  if (fixedIn.length || upTo.length > 1) {
    return { text: 'The fixed version depends on the line of the product.', seePage: true };
  }
  if (upTo.length) {
    return { text: `Affected up to ${upTo[0]}, so you need a later version.`, seePage: false };
  }
  return {
    text: "The record doesn't name a fixed version: follow the vendor's advice.",
    seePage: false,
  };
}

// a hint from the member's version; the API's verdict on the row stays the answer.
// Only a fixed version that starts with its number compares: Vancouver Patch 6 isn't 6.0
export function versionHint(version: string | null, fixedIn?: string): string {
  if (!version || !fixedIn || !/^v?\d/i.test(fixedIn)) {
    return '';
  }
  return compareVersions(version, fixedIn) < 0
    ? `Your version ${version} is older than the fix, so update to ${fixedIn} or later.`
    : `Your version ${version} is the fixed one or newer, so the fix is probably in it. Check, then mark it as fixed.`;
}

export interface Link {
  url: string;
  host: string;
}

const NVD = 'nvd.nist.gov';

// the host of a web link, or '' for anything else, as the links come from records
function hostOf(url: string): string {
  try {
    const { protocol, hostname } = new URL(url);
    return protocol === 'https:' || protocol === 'http:' ? hostname : '';
  } catch {
    return '';
  }
}

// the vendor's own advice: CISA's notes first, then a reference on the vendor's site,
// then the first reference, then NVD
export function vendorLink(
  vulnerability: Pick<Vulnerability, 'cve_id' | 'vendor' | 'sources' | 'references'>,
): Link {
  const links = (urls: string[]) =>
    urls.map((url) => ({ url, host: hostOf(url) })).filter((link) => link.host);
  const notes = links(vulnerability.sources).filter((link) => link.host !== NVD);
  const references = links(vulnerability.references.map((reference) => reference.url));
  // the first word of the vendor's name, as in logging.apache.org for Apache
  const word = simplify(vulnerability.vendor.split(' ')[0]);
  const own = references.find((link) => word.length >= 3 && simplify(link.host).includes(word));
  return (
    notes[0] ??
    own ??
    references[0] ?? { url: `https://${NVD}/vuln/detail/${vulnerability.cve_id}`, host: NVD }
  );
}
