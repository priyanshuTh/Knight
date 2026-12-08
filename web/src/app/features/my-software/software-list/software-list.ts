import { DOCUMENT } from '@angular/common';
import { HttpClient, HttpErrorResponse, HttpParams, httpResource } from '@angular/common/http';
import { afterNextRender, Component, computed, inject, Injector, signal } from '@angular/core';
import {
  FieldTree,
  form,
  FormField,
  FormRoot,
  maxLength,
  pattern,
  required,
} from '@angular/forms/signals';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { formError } from '../../../core/errors/error-interceptor';
import { OverdueCount } from '../../../core/exposure/overdue-count';
import { rememberFocus } from '../../../core/focus/remember-focus';
import { EmptyState } from '../../../shared/empty-state/empty-state';
import { ErrorState } from '../../../shared/error-state/error-state';
import { ListFilter, matchesEveryWord } from '../../../shared/list-filter/list-filter';
import { Loader } from '../../../shared/loader/loader';
import { Asset, IMPORTANCE_WORDS } from '../../../shared/models/asset';
import { CpeName } from '../../../shared/models/cpe-name';
import { Page } from '../../../shared/models/page';

const API = '/api/v1';

interface NewSoftware {
  vendor: string;
  product: string;
  version: string;
  importance: string;
  internet_facing: boolean;
}

interface Changes {
  version: string;
  importance: string;
  internet_facing: boolean;
}

const BLANK: NewSoftware = {
  vendor: '',
  product: '',
  version: '',
  importance: '2',
  internet_facing: false,
};

// the names come back in the catalogue's spelling, e.g. log4j2 as Log4j2
interface Added {
  url: string;
  vendor: string;
  product: string;
  known_vulnerabilities: number;
}

function matches(count: number): string {
  if (count === 0) {
    return 'no known exploited vulnerabilities';
  }
  return count === 1
    ? '1 known exploited vulnerability'
    : `${count} known exploited vulnerabilities`;
}

@Component({
  imports: [EmptyState, ErrorState, FormField, FormRoot, ListFilter, Loader, RouterLink],
  selector: 'app-software-list',
  templateUrl: './software-list.html',
})
export class SoftwareList {
  private http = inject(HttpClient);
  private injector = inject(Injector);
  private document = inject(DOCUMENT);
  private overdueCount = inject(OverdueCount);

  protected importanceWords = IMPORTANCE_WORDS;
  protected software = httpResource<Asset[]>(() => `${API}/users/me/assets`);
  // the rows the filter box leaves
  protected filter = signal('');
  protected filtered = computed(() =>
    (this.software.hasValue() ? this.software.value() : []).filter((asset) =>
      matchesEveryWord(`${asset.vendor} ${asset.product} ${asset.version ?? ''}`, this.filter()),
    ),
  );
  protected problem = signal('');
  protected message = signal('');
  protected listMessage = signal('');
  protected changeProblem = signal('');
  protected editing = signal<Asset | null>(null);
  protected confirming = signal<Asset | null>(null);
  protected deleting = signal(false);

  private draft = signal<NewSoftware>(BLANK);
  protected addForm = form(
    this.draft,
    (field) => {
      // the API trims names, so spaces alone count as empty
      required(field.vendor, { message: 'Enter the vendor' });
      pattern(field.vendor, /\S/, { message: 'Enter the vendor' });
      maxLength(field.vendor, 200);
      required(field.product, { message: 'Enter the product' });
      pattern(field.product, /\S/, { message: 'Enter the product' });
      maxLength(field.product, 200);
      maxLength(field.version, 50);
    },
    {
      submission: {
        action: async (fields) => {
          const giveFocusBack = rememberFocus(this.injector);
          this.problem.set('');
          this.message.set('');
          const { version, ...rest } = fields().value();
          let body = new HttpParams({ fromObject: { ...rest } });
          // the API refuses an empty version, so leave it out
          if (version.trim()) {
            body = body.set('version', version);
          }
          // so records that list the CPE name match as well
          const chosen = this.chosen();
          if (chosen) {
            body = body.set('cpe', chosen.cpe);
          }
          let added: Added;
          try {
            added = await firstValueFrom(this.http.post<Added>(`${API}/users/me/assets`, body));
          } catch (err) {
            this.problem.set(formError(err as HttpErrorResponse));
            giveFocusBack();
            return;
          }
          fields().reset(BLANK);
          this.picked.set(null);
          this.lookFor.set('');
          this.suggestHint.set('');
          this.message.set(
            `Added ${added.vendor} ${added.product}. It matches ${matches(added.known_vulnerabilities)}.`,
          );
          this.software.reload();
          this.overdueCount.recount();
        },
      },
    },
  );

  private changes = signal<Changes>({ version: '', importance: '2', internet_facing: false });
  protected editForm = form(this.changes, (field) => maxLength(field.version, 50), {
    submission: {
      action: async (fields) => {
        const asset = this.editing()!;
        const giveFocusBack = rememberFocus(this.injector);
        this.changeProblem.set('');
        const { version, ...rest } = fields().value();
        let body = new HttpParams({ fromObject: { ...rest } });
        // the API can't clear a version, so a blank box keeps the current one
        if (version.trim()) {
          body = body.set('version', version);
        }
        try {
          await firstValueFrom(this.http.put(this.assetUrl(asset), body));
        } catch (err) {
          this.changeProblem.set(formError(err as HttpErrorResponse));
          giveFocusBack();
          return;
        }
        this.editing.set(null);
        this.listMessage.set(`Saved ${asset.vendor} ${asset.product}.`);
        this.software.reload();
        this.overdueCount.recount();
        this.focusSoon(`edit-${asset._id}`);
      },
    },
  });

  // CISA's names for what is typed, from the CPE names the API knows; only on
  // request, so typing doesn't send a search for every letter
  protected lookFor = signal('');
  protected suggestions = httpResource<Page<CpeName>>(() =>
    this.lookFor()
      ? { url: `${API}/cpe-names`, params: { search: this.lookFor(), page_size: 8 } }
      : undefined,
  );
  protected suggestHint = signal('');
  private picked = signal<CpeName | null>(null);

  // a picked name counts only while the boxes still hold CISA's spelling of it
  protected chosen = computed(() => {
    const link = this.picked();
    const { vendor, product } = this.draft();
    return link && link.vendor === vendor && link.product === product ? link : null;
  });

  protected suggest(): void {
    const { vendor, product } = this.draft();
    // the API takes a search of up to 100 characters
    const text = (product.trim() || vendor.trim()).slice(0, 100);
    this.suggestHint.set(text.length < 2 ? 'Type part of the vendor or product first.' : '');
    this.lookFor.set(text.length < 2 ? '' : text);
  }

  protected pick(link: CpeName): void {
    this.draft.update((draft) => ({ ...draft, vendor: link.vendor, product: link.product }));
    this.picked.set(link);
    this.lookFor.set('');
    // the list has gone, so move on to the next box
    this.focusSoon('version');
  }

  protected invalid(field: FieldTree<string>): boolean {
    const state = field();
    return state.touched() && state.invalid();
  }

  protected edit(asset: Asset): void {
    this.closeAll();
    this.editForm().reset({
      version: asset.version ?? '',
      importance: String(asset.importance),
      internet_facing: asset.internet_facing,
    });
    this.editing.set(asset);
    this.focusSoon('edit-version');
  }

  protected cancelEdit(asset: Asset): void {
    this.editing.set(null);
    this.focusSoon(`edit-${asset._id}`);
  }

  protected askToDelete(asset: Asset): void {
    this.closeAll();
    this.confirming.set(asset);
    this.focusSoon('confirm-delete');
  }

  protected keep(asset: Asset): void {
    this.confirming.set(null);
    this.focusSoon(`delete-${asset._id}`);
  }

  protected async remove(asset: Asset): Promise<void> {
    const giveFocusBack = rememberFocus(this.injector);
    this.deleting.set(true);
    this.changeProblem.set('');
    try {
      await firstValueFrom(this.http.delete(this.assetUrl(asset)));
    } catch (err) {
      this.changeProblem.set(formError(err as HttpErrorResponse));
      giveFocusBack();
      return;
    } finally {
      this.deleting.set(false);
    }
    this.confirming.set(null);
    this.listMessage.set(`Deleted ${asset.vendor} ${asset.product}.`);
    this.software.reload();
    this.overdueCount.recount();
    this.focusSoon('my-software-heading');
  }

  private closeAll(): void {
    this.editing.set(null);
    this.confirming.set(null);
    this.changeProblem.set('');
    this.listMessage.set('');
  }

  private assetUrl(asset: Asset): string {
    return `${API}/users/me/assets/${encodeURIComponent(asset._id)}`;
  }

  // the button that had focus is gone, so move focus once the page updates
  private focusSoon(id: string): void {
    afterNextRender(() => this.document.getElementById(id)?.focus(), {
      injector: this.injector,
    });
  }
}
