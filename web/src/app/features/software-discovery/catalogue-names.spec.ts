import { CatalogueName, canMatch, namesFor, rowsFor } from './catalogue-names';
import { SOFTWARE_MAP } from './software-map';

describe('catalogue names', () => {
  // a few of CISA's real names, stray spaces included
  const names: CatalogueName[] = [
    { vendor: 'Google', product: 'Chrome', flaws: 1 },
    { vendor: 'Google', product: 'Chromium', flaws: 6 },
    { vendor: 'Google', product: 'Chromium V8', flaws: 41 },
    { vendor: 'Microsoft', product: 'Edge', flaws: 2 },
    { vendor: 'Microsoft', product: 'Internet Explorer and Edge', flaws: 1 },
    { vendor: 'Microsoft', product: 'Office', flaws: 13 },
    { vendor: 'Microsoft', product: 'Win32k', flaws: 25 },
    { vendor: 'Microsoft', product: 'Windows', flaws: 173 },
    { vendor: 'Microsoft', product: 'Windows ', flaws: 2 },
    { vendor: 'Mozilla', product: 'Firefox and Thunderbird', flaws: 6 },
    { vendor: 'SimpleHelp ', product: 'SimpleHelp', flaws: 4 },
  ];
  const entry = (id: string) => SOFTWARE_MAP.find((item) => item.id === id)!;

  it('should only match names without a space at either end', () => {
    expect(canMatch({ vendor: 'Microsoft', product: 'Windows', flaws: 173 })).toBe(true);
    expect(canMatch({ vendor: 'Microsoft', product: 'Windows ', flaws: 2 })).toBe(false);
    expect(canMatch({ vendor: 'Oracle', product: ' PeopleSoft', flaws: 1 })).toBe(false);
    expect(canMatch({ vendor: 'SimpleHelp ', product: 'SimpleHelp', flaws: 4 })).toBe(false);
  });

  it("should find a program's names by the vendor and part of the product", () => {
    const products = namesFor(entry('windows').searches, names).map((name) => name.product);

    expect(products).toEqual(['Win32k', 'Windows']);
  });

  it('should ignore capitals in the product but not in the vendor', () => {
    const lower = [{ vendor: 'mozilla', product: 'firefox', flaws: 1 }, ...names];

    const found = namesFor([{ vendor: 'Mozilla', product: 'FIREFOX' }], lower);

    expect(found).toEqual([{ vendor: 'Mozilla', product: 'Firefox and Thunderbird', flaws: 6 }]);
  });

  it("should give every one of a program's names its version", () => {
    const rows = rowsFor(entry('chrome'), '131.0.6778.86', names);

    expect(rows.map((row) => `${row.product} ${row.version}`)).toEqual([
      'Chrome 131.0.6778.86',
      'Chromium 131.0.6778.86',
      'Chromium V8 131.0.6778.86',
    ]);
    expect(rows.map((row) => row.flaws)).toEqual([1, 6, 41]);
  });

  it("should add Chrome's engine names to Edge without a version", () => {
    const rows = rowsFor(entry('edge'), '131.0.2903.86', names);

    expect(rows.map((row) => `${row.vendor} ${row.product}: ${row.version}`)).toEqual([
      'Microsoft Edge: 131.0.2903.86',
      'Microsoft Internet Explorer and Edge: 131.0.2903.86',
      'Google Chromium: ',
      'Google Chromium V8: ',
    ]);
  });

  it("should give Opera only Chrome's engine names", () => {
    const rows = rowsFor(entry('opera'), '114.0.5282.102', names);

    expect(rows.map((row) => `${row.product}: ${row.version}`)).toEqual([
      'Chromium: ',
      'Chromium V8: ',
    ]);
  });
});
