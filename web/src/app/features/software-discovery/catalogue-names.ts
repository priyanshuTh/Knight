import { HttpClient } from '@angular/common/http';
import { inject, Injectable, resource } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { Page } from '../../shared/models/page';
import { Vulnerability } from '../../shared/models/vulnerability';
import { CHROMIUM, Search, SOFTWARE_MAP, SoftwareMapEntry } from './software-map';

const API = '/api/v1';
// the most the API sends in one page
const PAGE_SIZE = 100;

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

// every name CISA uses and its number of flaws, read once a visit from every page of the
// API's list: the first page says how many there are, then the rest are asked for together
@Injectable({ providedIn: 'root' })
export class CatalogueNames {
  private http = inject(HttpClient);

  readonly names = resource({ loader: () => this.readAll() });

  private async readAll(): Promise<CatalogueName[]> {
    const first = await this.page(1);
    const rest = await Promise.all(
      Array.from({ length: first.pages - 1 }, (_, i) => this.page(i + 2)),
    );
    const names = new Map<string, CatalogueName>();
    for (const { vendor, product } of [first, ...rest].flatMap((page) => page.results)) {
      const key = `${vendor}\n${product}`;
      const name = names.get(key) ?? { vendor, product, flaws: 0 };
      name.flaws++;
      names.set(key, name);
    }
    return [...names.values()].sort(
      (a, b) => a.vendor.localeCompare(b.vendor) || a.product.localeCompare(b.product),
    );
  }

  private page(page: number): Promise<Page<Vulnerability>> {
    return firstValueFrom(
      this.http.get<Page<Vulnerability>>(`${API}/vulnerabilities`, {
        params: { page, page_size: PAGE_SIZE },
      }),
    );
  }
}
