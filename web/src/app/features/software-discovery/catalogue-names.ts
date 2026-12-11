import { httpResource } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { CHROMIUM, Search, SOFTWARE_MAP, SoftwareMapEntry } from './software-map';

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

function inSearch(search: Search, name: { vendor: string; product: string }): boolean {
  return (
    search.vendor === name.vendor &&
    name.product.toLowerCase().includes(search.product.toLowerCase())
  );
}

export function namesFor(searches: Search[], names: CatalogueName[]): CatalogueName[] {
  return names.filter(
    (name) => canMatch(name) && searches.some((search) => inSearch(search, name)),
  );
}

// the program a row of My software belongs to, as Knight adds one row per CISA name
export function mapEntryForProduct(name: {
  vendor: string;
  product: string;
}): SoftwareMapEntry | undefined {
  return SOFTWARE_MAP.find((entry) => entry.searches.some((search) => inSearch(search, name)));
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

// every name CISA uses and its number of flaws, sorted as people read them, from the
// catalogue service once a visit
@Injectable({ providedIn: 'root' })
export class CatalogueNames {
  readonly names = httpResource<CatalogueName[]>(() => '/api/v1/catalogue/names');
}
