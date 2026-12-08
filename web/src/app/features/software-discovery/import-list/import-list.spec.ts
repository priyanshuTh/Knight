import { HttpParams, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { OverdueCount } from '../../../core/exposure/overdue-count';
import { CatalogueName } from '../catalogue-names';
import { ImportList } from './import-list';

describe('ImportList', () => {
  let fixture: ComponentFixture<ImportList>;
  let http: HttpTestingController;
  let page: HTMLElement;

  const names: CatalogueName[] = [
    { vendor: 'Apache', product: 'Tomcat', flaws: 6 },
    { vendor: 'Google', product: 'Chrome', flaws: 1 },
    { vendor: 'Google', product: 'Chromium V8', flaws: 41 },
    { vendor: 'RARLAB', product: 'UnRAR', flaws: 1 },
    { vendor: 'RARLAB', product: 'WinRAR', flaws: 4 },
  ];

  // the header's count of overdue rows
  const recount = vi.fn();

  beforeEach(async () => {
    recount.mockClear();
    await TestBed.configureTestingModule({
      imports: [ImportList],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: OverdueCount, useValue: { recount } },
      ],
    }).compileComponents();

    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ImportList);
    fixture.componentRef.setInput('names', names);
    await fixture.whenStable();
    page = fixture.nativeElement as HTMLElement;
  });

  afterEach(() => {
    http.verify();
    delete (navigator as { clipboard?: unknown }).clipboard;
  });

  async function paste(text: string): Promise<void> {
    const box = page.querySelector<HTMLTextAreaElement>('#import-text')!;
    box.value = text;
    box.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    click('Check the list');
    await fixture.whenStable();
  }

  async function choose(file: File): Promise<void> {
    const input = page.querySelector<HTMLInputElement>('#import-file')!;
    Object.defineProperty(input, 'files', { configurable: true, value: [file] });
    input.dispatchEvent(new Event('change'));
    // the file is read outside Angular, so wait for what it shows
    await vi.waitFor(() =>
      expect(page.querySelector('#import-found, [role="alert"]')).not.toBeNull(),
    );
    await fixture.whenStable();
  }

  function click(label: string): void {
    const buttons = [...page.querySelectorAll('button')];
    buttons.find((button) => button.textContent?.trim().startsWith(label))!.click();
  }

  function ticks(): boolean[] {
    return [...page.querySelectorAll<HTMLInputElement>('tbody input')].map((box) => box.checked);
  }

  async function answer(): Promise<HttpParams> {
    const request = await vi.waitFor(() =>
      http.expectOne({ method: 'POST', url: '/api/v1/users/me/assets' }),
    );
    request.flush({}, { status: 201, statusText: 'Created' });
    return request.request.body as HttpParams;
  }

  it('should tick what it knows and leave a possible match to the user', async () => {
    await paste('Google Chrome\t131.0.6778.86\nApache Tomcat 9.0.80\nVLC media player');

    const found = page.querySelector<HTMLElement>('#import-found')!;
    expect(found.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      'Checked 3 programs: 1 found, 1 possible match, 1 with no known exploited flaws.',
    );
    expect(document.activeElement).toBe(found);
    const rows = [...page.querySelectorAll('tbody tr')].map((row) =>
      [...row.querySelectorAll('td')].map((cell) => cell.textContent?.replace(/\s+/g, ' ').trim()),
    );
    expect(rows).toEqual([
      ['Add Google Chrome', 'Google Chrome', '131.0.6778.86', 'Google Chrome', '42'],
      [
        'Add Apache Tomcat',
        'Apache Tomcat',
        '9.0.80',
        'Possible match, check it: Apache Tomcat',
        '6',
      ],
    ]);
    expect(ticks()).toEqual([true, false]);
    expect(page.querySelector('details:last-of-type')!.textContent).toContain('VLC media player');
  });

  it('should add the ticked rows one at a time', async () => {
    await paste('Google Chrome\t131.0.6778.86\nApache Tomcat 9.0.80');
    page.querySelectorAll<HTMLInputElement>('tbody input')[1].click();
    await fixture.whenStable();

    click('Add the ticked rows');
    const chrome = await answer();
    const engine = await answer();
    const tomcat = await answer();
    await fixture.whenStable();

    expect(chrome.get('product')).toBe('Chrome');
    expect(chrome.get('version')).toBe('131.0.6778.86');
    expect(chrome.get('internet_facing')).toBe('true');
    expect(engine.get('product')).toBe('Chromium V8');
    expect(tomcat.toString()).toBe(
      'vendor=Apache&product=Tomcat&importance=2&internet_facing=false&version=9.0.80',
    );
    const summary = page.querySelector<HTMLElement>('#import-summary')!;
    expect(summary.textContent).toContain('Added 3 to My software.');
    expect(document.activeElement).toBe(summary);
    expect(recount).toHaveBeenCalledTimes(1);
  });

  it('should ask for a tick before adding', async () => {
    await paste('Google Chrome');
    page.querySelector<HTMLInputElement>('tbody input')!.click();
    await fixture.whenStable();

    click('Add the ticked rows');
    await fixture.whenStable();

    expect(page.querySelector('[role="alert"]')!.textContent).toContain('Tick a row to add first');
  });

  it('should read a chosen file in the browser', async () => {
    await choose(new File(['WinRAR 6.24 (64-bit), 6.24.0'], 'my_software.txt'));

    expect(page.querySelector('tbody tr')!.textContent).toContain('WinRAR');
    expect(page.querySelector('tbody tr')!.textContent).toContain('6.24.0');
    expect(page.querySelector('tbody tr')!.textContent).toContain('5');
  });

  it("should read the UTF-16 list that PowerShell's > writes", async () => {
    const text = 'WinRAR\t6.24.0';
    const bytes = new Uint8Array(2 + text.length * 2);
    bytes.set([0xff, 0xfe]);
    [...text].forEach((char, i) => bytes.set([char.charCodeAt(0), 0], 2 + i * 2));

    await choose(new File([bytes], 'my_software.txt'));

    expect(page.querySelector('#import-found')!.textContent).toContain('1 found');
  });

  it('should refuse a file over 1 MB without reading it', async () => {
    await choose(new File([new Uint8Array(1_000_001)], 'my_software.txt'));

    expect(page.querySelector('[role="alert"]')!.textContent).toContain('over 1 MB');
    expect(page.querySelector('table')).toBeNull();
  });

  it('should refuse a list of more than 2,000 lines', async () => {
    await paste(Array.from({ length: 2001 }, (_, i) => `Program ${i}`).join('\n'));

    expect(page.querySelector('[role="alert"]')!.textContent).toContain('more than 2,000 lines');
  });

  it('should say when a package.json is not valid', async () => {
    await choose(new File(['{ "dependencies": '], 'package.json'));

    expect(page.querySelector('[role="alert"]')!.textContent).toContain(
      'This is not a valid package.json.',
    );
  });

  it('should say when the list names no programs', async () => {
    await paste('# nothing here yet');

    expect(page.querySelector('[role="alert"]')!.textContent).toContain(
      'Knight found no programs in that list.',
    );
  });

  it('should copy a command, or say to copy it by hand', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });

    click('Copy');
    await vi.waitFor(() => expect(writeText).toHaveBeenCalled());
    await fixture.whenStable();

    expect(writeText.mock.calls[0][0]).toContain('Get-ItemProperty');
    expect(page.querySelector('details [role="status"]')!.textContent).toContain(
      'Copied the Windows command.',
    );

    writeText.mockRejectedValue(new Error('NotAllowedError'));
    click('Copy');
    await vi.waitFor(() =>
      expect(page.querySelector('details [role="status"]')!.textContent).toContain(
        'copy it yourself',
      ),
    );
  });
});
