import { DecimalPipe, DOCUMENT } from '@angular/common';
import { HttpClient, HttpErrorResponse, HttpParams, httpResource } from '@angular/common/http';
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
import {
  FieldTree,
  form,
  FormField,
  FormRoot,
  maxLength,
  pattern,
  required,
} from '@angular/forms/signals';
import { ActivatedRoute, Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { formError } from '../../../core/errors/error-interceptor';
import { EmptyState } from '../../../shared/empty-state/empty-state';
import { ErrorState } from '../../../shared/error-state/error-state';
import { Loader } from '../../../shared/loader/loader';
import { CpeName } from '../../../shared/models/cpe-name';
import { Page } from '../../../shared/models/page';

const API = '/api/v1';

interface NewLink {
  cpe: string;
  vendor: string;
  product: string;
}

const BLANK: NewLink = { cpe: '', vendor: '', product: '' };

@Component({
  imports: [DecimalPipe, EmptyState, ErrorState, FormField, FormRoot, Loader],
  selector: 'app-cpe-name-list',
  templateUrl: './cpe-name-list.html',
})
export class CpeNameList {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private http = inject(HttpClient);
  private injector = inject(Injector);
  private document = inject(DOCUMENT);

  // the page and the search live in the address, as on the other lists
  private query = toSignal(this.route.queryParamMap, { requireSync: true });
  private page = computed(() => Number(this.query().get('page')) || 1);
  protected search = computed(() => this.query().get('search')?.trim() ?? '');

  protected links = httpResource<Page<CpeName>>(() => ({
    url: `${API}/cpe-names`,
    // the API refuses an empty search, so leave it out
    params: { page: this.page(), ...(this.search() ? { search: this.search() } : {}) },
  }));

  // keep the last page on screen while the next loads
  protected shown = linkedSignal({
    source: this.links.snapshot,
    computation: (snapshot, previous): Page<CpeName> | undefined => {
      if (snapshot.status === 'loading') {
        return previous?.value;
      }
      return snapshot.status === 'error' ? undefined : snapshot.value;
    },
  });

  protected problem = computed(() => {
    const err = this.links.error();
    return err instanceof HttpErrorResponse ? formError(err) : '';
  });

  // the box starts from the address and resets when the address changes
  private searchModel = linkedSignal(() => ({ search: this.search() }));
  protected searchForm = form(
    this.searchModel,
    (field) => maxLength(field.search, 100, { message: 'Keep it to 100 characters' }),
    {
      submission: {
        // leaving out page starts the new search at page 1
        action: async (fields) => {
          const search = fields.search().value().trim();
          await this.router.navigate([], {
            relativeTo: this.route,
            queryParams: search ? { search } : {},
          });
        },
      },
    },
  );

  protected message = signal('');
  protected changeProblem = signal('');
  protected confirming = signal<CpeName | null>(null);
  protected deleting = signal(false);
  protected addProblem = signal('');
  protected addMessage = signal('');

  private draft = signal<NewLink>(BLANK);
  protected addForm = form(
    this.draft,
    (field) => {
      required(field.cpe, { message: 'Enter the CPE name' });
      pattern(field.cpe, /^\s*\S+:\S+\s*$/, {
        message:
          'A CPE name looks like cpe:2.3:a:apache:log4j:2.14.1:*:*:*:*:*:*:* or apache:log4j',
      });
      required(field.vendor, { message: "Enter CISA's vendor" });
      pattern(field.vendor, /\S/, { message: "Enter CISA's vendor" });
      maxLength(field.vendor, 200, { message: 'Keep it to 200 characters' });
      required(field.product, { message: "Enter CISA's product" });
      pattern(field.product, /\S/, { message: "Enter CISA's product" });
      maxLength(field.product, 200, { message: 'Keep it to 200 characters' });
    },
    {
      submission: {
        action: async (fields) => {
          this.addProblem.set('');
          this.addMessage.set('');
          const { cpe, vendor, product } = fields().value();
          const body = new HttpParams({ fromObject: { cpe, vendor, product } });
          let added: { url: string };
          try {
            added = await firstValueFrom(this.http.post<{ url: string }>(`${API}/cpe-names`, body));
          } catch (err) {
            this.addProblem.set(formError(err as HttpErrorResponse));
            return;
          } finally {
            // the button was disabled while sending, which takes focus off it
            this.focusSoon('add-link');
          }
          fields().reset(BLANK);
          // the address ends with the CPE name as saved, such as apache:log4j
          const saved = decodeURIComponent(added.url.split('/cpe-names/').pop() ?? cpe);
          this.addMessage.set(`Added ${saved}.`);
          this.links.reload();
        },
      },
    },
  );

  protected invalid<T>(field: FieldTree<T>): boolean {
    const state = field();
    return state.touched() && state.invalid();
  }

  // Clear only shows during a search, so the address changes and the box resets
  protected clear(): void {
    this.router.navigate([], { relativeTo: this.route });
  }

  protected goTo(page: number): void {
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { page },
      queryParamsHandling: 'merge',
    });
  }

  protected askToDelete(link: CpeName): void {
    this.closeAll();
    this.confirming.set(link);
    this.focusSoon('confirm-delete');
  }

  protected keep(row: number): void {
    this.confirming.set(null);
    this.focusSoon(`delete-${row}`);
  }

  protected async remove(link: CpeName): Promise<void> {
    this.deleting.set(true);
    this.changeProblem.set('');
    try {
      await firstValueFrom(this.http.delete(`${API}/cpe-names/${encodeURIComponent(link.cpe)}`));
    } catch (err) {
      this.changeProblem.set(formError(err as HttpErrorResponse));
      this.focusSoon('confirm-delete');
      return;
    } finally {
      this.deleting.set(false);
    }
    this.confirming.set(null);
    this.message.set(
      link.source === 'records'
        ? `Deleted ${link.cpe}. The next import learns it again.`
        : `Deleted ${link.cpe}.`,
    );
    this.links.reload();
    this.focusSoon('cpe-names-heading');
  }

  private closeAll(): void {
    this.confirming.set(null);
    this.changeProblem.set('');
    this.message.set('');
  }

  private focusSoon(id: string): void {
    afterNextRender(() => this.document.getElementById(id)?.focus(), {
      injector: this.injector,
    });
  }
}
