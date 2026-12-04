import { HttpClient, HttpErrorResponse, HttpParams, httpResource } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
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

  protected importanceWords = IMPORTANCE_WORDS;
  protected software = httpResource<Asset[]>(() => `${API}/users/me/assets`);
  protected problem = signal('');
  protected message = signal('');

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

  protected invalid(field: FieldTree<string>): boolean {
    const state = field();
    return state.touched() && state.invalid();
  }
}
