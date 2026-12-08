import { DOCUMENT } from '@angular/common';
import { HttpClient, HttpErrorResponse, httpResource } from '@angular/common/http';
import { afterNextRender, Component, computed, inject, Injector, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { formError } from '../../../core/errors/error-interceptor';
import { OverdueCount } from '../../../core/exposure/overdue-count';
import { rememberFocus } from '../../../core/focus/remember-focus';
import { EmptyState } from '../../../shared/empty-state/empty-state';
import { ErrorState } from '../../../shared/error-state/error-state';
import { ListFilter, matchesEveryWord } from '../../../shared/list-filter/list-filter';
import { Loader } from '../../../shared/loader/loader';
import { Fix } from '../../../shared/models/exposure';

const API = '/api/v1';

@Component({
  imports: [EmptyState, ErrorState, ListFilter, Loader, RouterLink],
  selector: 'app-fixed-list',
  templateUrl: './fixed-list.html',
})
export class FixedList {
  private http = inject(HttpClient);
  private injector = inject(Injector);
  private document = inject(DOCUMENT);
  private overdueCount = inject(OverdueCount);

  protected fixes = httpResource<Fix[]>(() => `${API}/users/me/fixed`);

  // the API keeps them in the order they were marked; the dates sort as text
  protected newestFirst = computed(() =>
    this.fixes.hasValue()
      ? [...this.fixes.value()].sort((a, b) => b.fixed_on.localeCompare(a.fixed_on))
      : undefined,
  );
  // the fixes the filter box leaves
  protected filter = signal('');
  protected filtered = computed(() =>
    (this.newestFirst() ?? []).filter((fix) =>
      matchesEveryWord(`${fix.cve_id} ${fix.fixed_on}`, this.filter()),
    ),
  );

  protected message = signal('');
  protected changeProblem = signal('');
  protected changing = signal<string | null>(null);

  protected async unmark(fix: Fix): Promise<void> {
    const giveFocusBack = rememberFocus(this.injector);
    this.changing.set(fix.cve_id);
    this.changeProblem.set('');
    this.message.set('');
    try {
      await firstValueFrom(
        this.http.delete(`${API}/users/me/fixed/${encodeURIComponent(fix.cve_id)}`),
      );
    } catch (err) {
      this.changeProblem.set(formError(err as HttpErrorResponse));
      giveFocusBack();
      return;
    } finally {
      this.changing.set(null);
    }
    this.message.set(`${fix.cve_id} is no longer marked as fixed.`);
    this.fixes.reload();
    this.overdueCount.recount();
    // the row is gone, so its button can't keep focus
    afterNextRender(() => this.document.getElementById('fixed-heading')?.focus(), {
      injector: this.injector,
    });
  }
}
