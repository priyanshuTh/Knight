import { DecimalPipe, DOCUMENT, PercentPipe } from '@angular/common';
import { HttpClient, HttpErrorResponse, httpResource } from '@angular/common/http';
import {
  afterNextRender,
  Component,
  computed,
  inject,
  Injector,
  linkedSignal,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { form, FormField, FormRoot } from '@angular/forms/signals';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { formError } from '../../../core/errors/error-interceptor';
import { rememberFocus } from '../../../core/focus/remember-focus';
import { Loader } from '../../../shared/loader/loader';
import { ExposureRow, VersionStatus } from '../../../shared/models/exposure';
import { Page } from '../../../shared/models/page';
import { Severity, SEVERITY_WORDS, severityOf } from '../../../shared/models/vulnerability';

const API = '/api/v1';

const SEVERITY_BADGES: Record<Severity, string> = {
  CRITICAL: 'text-bg-danger',
  HIGH: 'text-bg-warning',
  MEDIUM: 'text-bg-info',
  LOW: 'text-bg-secondary',
  NONE: 'text-bg-secondary',
};

interface Filters {
  min_priority: string;
  fixed: string;
  overdue: boolean;
  ransomware: boolean;
}

const NO_FILTERS: Filters = { min_priority: '', fixed: '', overdue: false, ransomware: false };

// only the filters that are set; an unticked box shows everything, not only false
function toParams({ min_priority, fixed, overdue, ransomware }: Filters): Record<string, string> {
  const params: Record<string, string> = {};
  if (min_priority) {
    params['min_priority'] = min_priority;
  }
  if (fixed) {
    params['fixed'] = fixed;
  }
  if (overdue) {
    params['overdue'] = 'true';
  }
  if (ransomware) {
    params['ransomware'] = 'true';
  }
  return params;
}

const VERSION_WORDS: Record<VersionStatus, string> = {
  affected: 'Affected',
  unaffected: 'Not affected',
  unknown: 'Unknown',
};

@Component({
  imports: [DecimalPipe, FormField, FormRoot, Loader, PercentPipe, RouterLink],
  selector: 'app-exposure-report',
  templateUrl: './exposure-report.html',
})
export class ExposureReport {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private http = inject(HttpClient);
  private injector = inject(Injector);
  private document = inject(DOCUMENT);

  protected severityOf = severityOf;
  protected severityWords = SEVERITY_WORDS;
  protected severityBadges = SEVERITY_BADGES;
  protected versionWords = VERSION_WORDS;

  private query = toSignal(this.route.queryParamMap, { requireSync: true });
  private page = computed(() => Number(this.query().get('page')) || 1);
  private filters = computed<Filters>(() => ({
    min_priority: this.query().get('min_priority') ?? '',
    fixed: this.query().get('fixed') ?? '',
    overdue: this.query().get('overdue') === 'true',
    ransomware: this.query().get('ransomware') === 'true',
  }));
  protected filtered = computed(() => Object.keys(toParams(this.filters())).length > 0);

  private model = linkedSignal(() => this.filters());
  protected filterForm = form(this.model, {
    submission: {
      // leaving out page starts the filtered report at page 1
      action: async (fields) => {
        await this.router.navigate([], {
          relativeTo: this.route,
          queryParams: toParams(fields().value()),
        });
      },
    },
  });

  protected report = httpResource<Page<ExposureRow>>(() => ({
    url: `${API}/users/me/exposure`,
    params: { page: this.page(), ...toParams(this.filters()) },
  }));

  // keep the last page on screen while the next loads, as the list does
  protected shown = linkedSignal({
    source: this.report.snapshot,
    computation: (snapshot, previous): Page<ExposureRow> | undefined => {
      if (snapshot.status === 'loading') {
        return previous?.value;
      }
      return snapshot.status === 'error' ? undefined : snapshot.value;
    },
  });

  protected problem = computed(() => {
    const err = this.report.error();
    return err instanceof HttpErrorResponse ? formError(err) : '';
  });

  protected message = signal('');
  protected changeProblem = signal('');
  protected changing = signal<string | null>(null);

  // the API keeps fixed per CVE, so this changes every row with that CVE
  protected async setFixed(row: ExposureRow, fixed: boolean): Promise<void> {
    const giveFocusBack = rememberFocus(this.injector);
    this.changing.set(row.cve_id);
    this.changeProblem.set('');
    this.message.set('');
    const url = `${API}/users/me/fixed/${encodeURIComponent(row.cve_id)}`;
    try {
      await firstValueFrom(fixed ? this.http.put(url, null) : this.http.delete(url));
    } catch (err) {
      this.changeProblem.set(formError(err as HttpErrorResponse));
      giveFocusBack();
      return;
    } finally {
      this.changing.set(null);
    }
    this.message.set(
      fixed ? `Marked ${row.cve_id} as fixed.` : `${row.cve_id} is no longer marked as fixed.`,
    );
    this.report.reload();
    // the row moves down or off the page, so its button can't keep focus
    afterNextRender(() => this.document.getElementById('exposure-heading')?.focus(), {
      injector: this.injector,
    });
  }

  protected clear(): void {
    this.model.set(NO_FILTERS);
    this.router.navigate([], { relativeTo: this.route });
  }

  protected goTo(page: number): void {
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { page },
      queryParamsHandling: 'merge',
    });
  }
}
