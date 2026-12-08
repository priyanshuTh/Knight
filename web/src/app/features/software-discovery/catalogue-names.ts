import { CHROMIUM, Search, SoftwareMapEntry } from './software-map';

// one of the vendor and product names CISA uses
export interface CatalogueName {
  vendor: string;
  product: string;
  flaws: number;
}

// one row for My software, which the API matches by exact name
export interface NameRow extends CatalogueName {
  version: string;
}

// the API trims what it saves, so a name with a space at either end never matches
export function canMatch(name: CatalogueName): boolean {
  return name.vendor === name.vendor.trim() && name.product === name.product.trim();
}

export function namesFor(searches: Search[], names: CatalogueName[]): CatalogueName[] {
  return names.filter(
    (name) =>
      canMatch(name) &&
      searches.some(
        (search) =>
          search.vendor === name.vendor &&
          name.product.toLowerCase().includes(search.product.toLowerCase()),
      ),
  );
}

// a program's own names at its version; a browser built on Chromium also gets
// Chrome's engine names, with no version, as its numbers aren't Chrome's
export function rowsFor(
  entry: SoftwareMapEntry,
  version: string,
  names: CatalogueName[],
): NameRow[] {
  const own = namesFor(entry.searches, names).map((name) => ({ ...name, version }));
  const engine = entry.chromium
    ? namesFor([CHROMIUM], names).map((name) => ({ ...name, version: '' }))
    : [];
  return [...own, ...engine];
}
