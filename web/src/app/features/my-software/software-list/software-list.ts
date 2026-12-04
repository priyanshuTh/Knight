import { DOCUMENT } from '@angular/common';
import { HttpClient, HttpErrorResponse, HttpParams, httpResource } from '@angular/common/http';
import { afterNextRender, Component, inject, Injector, signal } from '@angular/core';
import {
  FieldTree,
  form,
  FormField,
  FormRoot,
  maxLength,
  pattern,
  required,
} from '@angular/forms/signals';
import { firstValueFrom } from 'rxjs';
import { formError } from '../../../core/errors/error-interceptor';
import { Asset, IMPORTANCE_WORDS } from '../../../shared/models/asset';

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
  imports: [FormField, FormRoot],
  selector: 'app-software-list',
  templateUrl: './software-list.html',
})
export class SoftwareList {
  private http = inject(HttpClient);
  private injector = inject(Injector);
  private document = inject(DOCUMENT);

  protected importanceWords = IMPORTANCE_WORDS;
  protected software = httpResource<Asset[]>(() => `${API}/users/me/assets`);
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
          this.problem.set('');
          this.message.set('');
          const { version, ...rest } = fields().value();
          let body = new HttpParams({ fromObject: { ...rest } });
          // the API refuses an empty version, so leave it out
          if (version.trim()) {
            body = body.set('version', version);
          }
          let added: Added;
          try {
            added = await firstValueFrom(this.http.post<Added>(`${API}/users/me/assets`, body));
          } catch (err) {
            this.problem.set(formError(err as HttpErrorResponse));
            return;
          }
          fields().reset(BLANK);
          this.message.set(
            `Added ${added.vendor} ${added.product}. It matches ${matches(added.known_vulnerabilities)}.`,
          );
          this.software.reload();
        },
      },
    },
  );

  private changes = signal<Changes>({ version: '', importance: '2', internet_facing: false });
  protected editForm = form(this.changes, (field) => maxLength(field.version, 50), {
    submission: {
      action: async (fields) => {
        const asset = this.editing()!;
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
          return;
        }
        this.editing.set(null);
        this.listMessage.set(`Saved ${asset.vendor} ${asset.product}.`);
        this.software.reload();
        this.focusSoon(`edit-${asset._id}`);
      },
    },
  });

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
    this.deleting.set(true);
    this.changeProblem.set('');
    try {
      await firstValueFrom(this.http.delete(this.assetUrl(asset)));
    } catch (err) {
      this.changeProblem.set(formError(err as HttpErrorResponse));
      return;
    } finally {
      this.deleting.set(false);
    }
    this.confirming.set(null);
    this.listMessage.set(`Deleted ${asset.vendor} ${asset.product}.`);
    this.software.reload();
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
