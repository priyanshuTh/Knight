import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Asset } from '../../../shared/models/asset';
import { SoftwareList } from './software-list';

describe('SoftwareList', () => {
  let fixture: ComponentFixture<SoftwareList>;
  let http: HttpTestingController;

  const log4j: Asset = {
    _id: '6ae0e5fce82f7e034228eb01',
    vendor: 'Apache',
    product: 'Log4j2',
    version: '2.14.1',
    importance: 3,
    internet_facing: true,
    added_on: '2026-10-25',
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [SoftwareList],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(SoftwareList);
  });

  afterEach(() => http.verify());

  // answers the page's request for the member's software
  async function load(assets: Asset[]): Promise<HTMLElement> {
    TestBed.tick();
    http.expectOne('/api/v1/users/me/assets').flush(assets);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  it('should say it is loading until the software arrives', async () => {
    TestBed.tick();
    // whenStable would wait for the reply, so render the loading page now
    fixture.detectChanges();
    const page = fixture.nativeElement as HTMLElement;
    expect(page.querySelector('[role="status"]')?.textContent).toContain('Loading…');

    http.expectOne('/api/v1/users/me/assets').flush([]);
    await fixture.whenStable();
    expect(page.querySelector('[role="status"]')?.textContent).not.toContain('Loading…');
  });

  it("should list the member's software", async () => {
    const page = await load([log4j]);

    const cells = [...page.querySelectorAll('tbody td')].map((td) => td.textContent?.trim());
    expect(cells).toEqual(['Apache', 'Log4j2', '2.14.1', 'High', 'Yes', '2026-10-25']);
  });

  it('should fill the gaps when no version was given', async () => {
    const page = await load([{ ...log4j, version: null, importance: 1, internet_facing: false }]);

    const cells = [...page.querySelectorAll('tbody td')].map((td) => td.textContent?.trim());
    expect(cells.slice(2, 5)).toEqual(['Not given', 'Low', 'No']);
  });

  it('should say so when there is no software yet', async () => {
    const page = await load([]);

    expect(page.querySelector('table')).toBeNull();
    expect(page.textContent).toContain("You haven't added any software yet.");
  });
});
