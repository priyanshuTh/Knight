import { HttpRequest, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import {
  CatalogueName,
  CatalogueNames,
  canMatch,
  mapEntryForProduct,
  namesFor,
  rowsFor,
} from './catalogue-names';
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

  it('should find the program a row of My software belongs to', () => {
    expect(mapEntryForProduct({ vendor: 'Google', product: 'Chromium V8' })?.id).toBe('chrome');
    expect(mapEntryForProduct({ vendor: 'Microsoft', product: 'Win32k' })?.id).toBe('windows');
    expect(mapEntryForProduct({ vendor: 'Microsoft', product: 'Exchange Server' })).toBeUndefined();
    expect(mapEntryForProduct({ vendor: 'Apache', product: 'Log4j2' })).toBeUndefined();
  });

  it("should give Opera only Chrome's engine names", () => {
    const rows = rowsFor(entry('opera'), '114.0.5282.102', names);

    expect(rows.map((row) => `${row.product}: ${row.version}`)).toEqual([
      'Chromium: ',
      'Chromium V8: ',
    ]);
  });
});

describe('CatalogueNames', () => {
  let http: HttpTestingController;
  const isList = (req: HttpRequest<unknown>) => req.url === '/api/v1/vulnerabilities';
  const page = (pages: number, results: { vendor: string; product: string }[]) => ({
    page: 1,
    page_size: 100,
    pages,
    total: 5,
    results,
  });

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('should read the first page, then the rest together, and count each name', async () => {
    const { names } = TestBed.inject(CatalogueNames);
    TestBed.tick();
    const first = http.expectOne(isList);
    expect(first.request.params.get('page')).toBe('1');
    expect(first.request.params.get('page_size')).toBe('100');
    first.flush(
      page(3, [
        { vendor: 'Microsoft', product: 'Windows' },
        { vendor: 'Google', product: 'Chromium V8' },
      ]),
    );

    const rest = await vi.waitFor(() => {
      const requests = http.match(isList);
      expect(requests.length).toBe(2);
      return requests;
    });
    expect(rest.map((req) => req.request.params.get('page'))).toEqual(['2', '3']);
    rest[0].flush(
      page(3, [
        { vendor: 'Microsoft', product: 'Windows' },
        { vendor: 'Apache', product: 'Log4j2' },
      ]),
    );
    rest[1].flush(page(3, [{ vendor: 'Microsoft', product: 'Windows ' }]));
    await vi.waitFor(() => expect(names.hasValue()).toBe(true));

    expect(names.value()).toEqual([
      { vendor: 'Apache', product: 'Log4j2', flaws: 1 },
      { vendor: 'Google', product: 'Chromium V8', flaws: 1 },
      { vendor: 'Microsoft', product: 'Windows', flaws: 2 },
      { vendor: 'Microsoft', product: 'Windows ', flaws: 1 },
    ]);
  });

  it('should give no names at all when one page fails', async () => {
    const { names } = TestBed.inject(CatalogueNames);
    TestBed.tick();
    http.expectOne(isList).flush(page(2, [{ vendor: 'Microsoft', product: 'Windows' }]));

    const second = await vi.waitFor(() => http.expectOne(isList));
    second.flush(null, { status: 502, statusText: 'Bad Gateway' });
    await vi.waitFor(() => expect(names.error()).toBeTruthy());

    expect(names.hasValue()).toBe(false);
  });
});
