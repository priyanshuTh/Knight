import { HttpParams, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Asset } from '../../../shared/models/asset';
import { ExposureRow } from '../../../shared/models/exposure';
import { Vulnerability } from '../../../shared/models/vulnerability';
import { FixPanel } from './fix-panel';

describe('FixPanel', () => {
  let fixture: ComponentFixture<FixPanel>;
  let http: HttpTestingController;
  let panel: HTMLElement;

  const chrome: ExposureRow = {
    cve_id: 'CVE-2024-7971',
    name: 'Google Chromium V8 Type Confusion Vulnerability',
    vendor: 'Google',
    product: 'Chromium V8',
    version: '128.0.6613.50',
    asset_id: 'a2',
    matched_by: 'name',
    version_status: 'unknown',
    priority: 14.2,
    fixed: false,
    overdue: true,
    days_open: 30,
    cvss: 8.8,
    epss: 0.4,
    ransomware_use: false,
    internet_facing: true,
    importance: 2,
    date_added: '2024-08-26',
    required_action: 'Apply mitigations per vendor instructions.',
  };

  const record: Vulnerability = {
    cve_id: 'CVE-2024-7971',
    vendor: 'Google',
    product: 'Chromium V8',
    name: 'Google Chromium V8 Type Confusion Vulnerability',
    description: 'Google Chromium V8 contains a type confusion vulnerability.',
    required_action: 'Apply mitigations per vendor instructions.',
    date_added: '2024-08-26',
    due_date: '2024-09-16',
    date_published: '2024-08-21',
    ransomware_use: false,
    cwes: ['CWE-843'],
    cvss: { base_score: 8.8, severity: 'HIGH', vector: null, version: '3.1' },
    epss: null,
    affected: [
      { vendor: 'Google', product: 'Chrome', versions: ['128.0.6613.84 to before 128.0.6613.84'] },
    ],
    references: [{ url: 'https://issues.chromium.org/issues/360700873', tags: [] }],
    sources: [
      'https://chromereleases.googleblog.com/2024/08/stable-channel-update-for-desktop_21.html',
      'https://nvd.nist.gov/vuln/detail/CVE-2024-7971',
    ],
    notes: [],
  };

  function asset(_id: string, vendor: string, product: string, version: string | null): Asset {
    return {
      _id,
      vendor,
      product,
      version,
      importance: 2,
      internet_facing: true,
      added_on: '2026-12-08',
    };
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [FixPanel],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(FixPanel);
    panel = fixture.nativeElement as HTMLElement;
  });

  afterEach(() => http.verify());

  async function show(row: ExposureRow, vulnerability?: Vulnerability, failed = false) {
    fixture.componentRef.setInput('row', row);
    fixture.componentRef.setInput('vulnerability', vulnerability);
    fixture.componentRef.setInput('failed', failed);
    await fixture.whenStable();
  }

  const text = () => panel.textContent!.replace(/\s+/g, ' ');

  function button(label: string): HTMLButtonElement {
    const buttons = [...panel.querySelectorAll('button')];
    return buttons.find((item) => item.textContent?.trim().startsWith(label))!;
  }

  async function changeTo(version: string): Promise<void> {
    const box = panel.querySelector<HTMLInputElement>('#fix-version')!;
    box.value = version;
    box.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    button('Change my version').click();
  }

  function answerAssets(assets: Asset[]): void {
    http.expectOne({ method: 'GET', url: '/api/v1/users/me/assets' }).flush(assets);
  }

  // the reply is handled a few steps after it lands, so let those run, then wait
  async function settle(): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
  }

  async function answerChange(id: string): Promise<HttpParams> {
    const request = await vi.waitFor(() =>
      http.expectOne({ method: 'PUT', url: `/api/v1/users/me/assets/${id}` }),
    );
    request.flush({ url: `/api/v1/users/me/assets/${id}` });
    return request.request.body as HttpParams;
  }

  it("should show CISA's action at once, and the fix once it has loaded", async () => {
    await show(chrome);

    expect(text()).toContain('What CISA says: Apply mitigations per vendor instructions.');
    expect(panel.querySelector('[role="status"]')).not.toBeNull();

    await show(chrome, record);

    expect(text()).toContain('The fix: Fixed in 128.0.6613.84.');
    expect(text()).toContain(
      'Your version 128.0.6613.50 is older than the fix, so update to 128.0.6613.84 or later.',
    );
    expect(text()).toContain('How to update Google Chrome: Chrome menu > Help');
    const link = panel.querySelector<HTMLAnchorElement>('a[target="_blank"]')!;
    expect(link.href).toBe(record.sources[0]);
    expect(link.rel).toBe('noopener noreferrer');
    expect(link.textContent).toBe('chromereleases.googleblog.com (opens in a new tab)');
    expect(text()).toContain("The vendor's advice: chromereleases.googleblog.com");
  });

  it('should offer to load it again when it could not be loaded', async () => {
    const retry = vi.fn();
    fixture.componentInstance.retry.subscribe(retry);
    await show(chrome, undefined, true);

    expect(text()).toContain("Knight couldn't load the fix for CVE-2024-7971.");
    button('Try again').click();

    expect(retry).toHaveBeenCalled();
  });

  it('should point to the affected products when the fix depends on the line', async () => {
    const lines = [
      { vendor: 'Google', product: 'Chrome', versions: ['127.0 to before 127.0.6533.119'] },
      { vendor: 'Google', product: 'Chrome', versions: ['128.0 to before 128.0.6613.84'] },
    ];
    await show(chrome, { ...record, affected: lines });

    const link = panel.querySelector('a[href="/vulnerabilities/CVE-2024-7971"]');
    expect(link?.textContent).toBe('See the affected products');
    expect(text()).not.toContain('Your version');
  });

  it('should mark it as fixed, unless it already is', async () => {
    const markFixed = vi.fn();
    fixture.componentInstance.markFixed.subscribe(markFixed);
    await show(chrome, record);

    button("I've installed the fix").click();
    expect(markFixed).toHaveBeenCalled();

    await show({ ...chrome, fixed: true, overdue: false }, record);
    expect(button("I've installed the fix")).toBeUndefined();
  });

  it('should change the version of each row of the program, one at a time', async () => {
    const changed = vi.fn();
    fixture.componentInstance.changed.subscribe(changed);
    await show(chrome, record);

    await changeTo(' 132.0.6834.83 ');
    answerAssets([
      asset('a1', 'Google', 'Chrome', '128.0.6613.50'),
      asset('a2', 'Google', 'Chromium V8', '128.0.6613.50'),
      // added for Edge, so it has no version
      asset('a3', 'Google', 'Chromium Mojo', null),
      asset('a4', 'Microsoft', 'Edge', '128.0.2739.42'),
      asset('a5', 'Apache', 'Log4j2', '128.0.6613.50'),
    ]);
    const first = await answerChange('a1');
    await answerChange('a2');
    await settle();

    expect(first.toString()).toBe('version=132.0.6834.83');
    expect(changed).toHaveBeenCalledWith(
      'Changed 2 rows of Google Chrome to version 132.0.6834.83.',
    );
  });

  it("should change only the row's own software when Knight doesn't know the program", async () => {
    const changed = vi.fn();
    fixture.componentInstance.changed.subscribe(changed);
    const log4j = {
      ...chrome,
      vendor: 'Apache',
      product: 'Log4j2',
      version: '2.14.1',
      asset_id: 'a5',
    };
    await show(log4j);

    await changeTo('2.17.1');
    answerAssets([
      asset('a5', 'Apache', 'Log4j2', '2.14.1'),
      asset('a6', 'Apache', 'Tomcat', '2.14.1'),
    ]);
    await answerChange('a5');
    await settle();

    expect(changed).toHaveBeenCalledWith('Changed 1 row of Apache Log4j2 to version 2.17.1.');
  });

  it('should ask for the new version before changing anything', async () => {
    await show(chrome, record);

    await changeTo('   ');
    await fixture.whenStable();
    http.expectNone('/api/v1/users/me/assets');

    expect(panel.querySelector('#fix-version-error')?.textContent).toContain(
      'Enter your new version',
    );
    // the API keeps 50 characters of a version
    expect(panel.querySelector<HTMLInputElement>('#fix-version')!.maxLength).toBe(50);
  });

  it('should show why the API refused the change', async () => {
    const changed = vi.fn();
    fixture.componentInstance.changed.subscribe(changed);
    await show(chrome, record);

    await changeTo('132.0.6834.83');
    answerAssets([asset('a2', 'Google', 'Chromium V8', '128.0.6613.50')]);
    const message = 'version is too long';
    const request = await vi.waitFor(() =>
      http.expectOne({ method: 'PUT', url: '/api/v1/users/me/assets/a2' }),
    );
    request.flush({ error: message }, { status: 400, statusText: 'Bad Request' });
    await settle();

    expect(panel.querySelector('[role="alert"]')?.textContent).toContain(message);
    expect(changed).not.toHaveBeenCalled();
  });

  it('should send a member with no version to My software', async () => {
    await show({ ...chrome, version: null }, record);

    expect(panel.querySelector('form')).toBeNull();
    expect(text()).not.toContain('Your version');
    expect(panel.querySelector('a[href="/my/software"]')?.textContent).toBe(
      'Add your version on My software',
    );
  });
});
