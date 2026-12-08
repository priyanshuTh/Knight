import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Component, computed, inject, Injector, input, output, signal } from '@angular/core';
import { form, FormField, FormRoot, maxLength, pattern, required } from '@angular/forms/signals';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { formError } from '../../../core/errors/error-interceptor';
import { rememberFocus } from '../../../core/focus/remember-focus';
import { Loader } from '../../../shared/loader/loader';
import { Asset } from '../../../shared/models/asset';
import { ExposureRow } from '../../../shared/models/exposure';
import { Vulnerability } from '../../../shared/models/vulnerability';
import { mapEntryForProduct } from '../../software-discovery/catalogue-names';
import { fixInfo, vendorLink, versionHint } from '../fix-advice';

const API = '/api/v1';

// how to fix one row of Am I affected?; the report loads the flaw and checks again
// after a change
@Component({
  imports: [FormField, FormRoot, Loader, RouterLink],
  selector: 'app-fix-panel',
  templateUrl: './fix-panel.html',
  host: { class: 'fix-panel' },
})
export class FixPanel {
  private http = inject(HttpClient);
  private injector = inject(Injector);

  readonly row = input.required<ExposureRow>();
  // missing until it has loaded
  readonly vulnerability = input<Vulnerability>();
  readonly failed = input(false);
  readonly retry = output();
  readonly markFixed = output();
  readonly changed = output<string>();

  protected entry = computed(() => mapEntryForProduct(this.row()));
  protected label = computed(
    () => this.entry()?.label ?? `${this.row().vendor} ${this.row().product}`,
  );
  protected fix = computed(() => fixInfo(this.vulnerability()?.affected ?? []));
  protected hint = computed(() => versionHint(this.row().version, this.fix().fixedIn));
  protected link = computed(() => {
    const vulnerability = this.vulnerability();
    return vulnerability ? vendorLink(vulnerability) : undefined;
  });

  protected problem = signal('');
  protected progress = signal('');
  protected versionForm = form(
    signal({ version: '' }),
    (field) => {
      required(field.version, { message: 'Enter your new version' });
      pattern(field.version, /\S/, { message: 'Enter your new version' });
      maxLength(field.version, 50, { message: 'Keep it to 50 characters' });
    },
    {
      submission: {
        action: async (fields) => this.changeVersion(fields.version().value().trim()),
      },
    },
  );

  protected invalid(): boolean {
    const state = this.versionForm.version();
    return state.touched() && state.invalid();
  }

  // Knight adds one row per CISA name, all at the program's version, so each row of
  // the program still at the old version gets the new one
  private async changeVersion(version: string): Promise<void> {
    const row = this.row();
    const entry = this.entry();
    const giveFocusBack = rememberFocus(this.injector);
    this.problem.set('');
    this.progress.set('Changing…');
    try {
      const assets = await firstValueFrom(this.http.get<Asset[]>(`${API}/users/me/assets`));
      const program = assets.filter(
        (asset) =>
          asset.version === row.version &&
          (entry ? mapEntryForProduct(asset) === entry : asset._id === row.asset_id),
      );
      for (const [i, asset] of program.entries()) {
        this.progress.set(`Changing ${i + 1} of ${program.length}…`);
        const body = new HttpParams({ fromObject: { version } });
        await firstValueFrom(this.http.put(`${API}/users/me/assets/${asset._id}`, body));
      }
      const rows = program.length === 1 ? 'row' : 'rows';
      this.changed.emit(
        `Changed ${program.length} ${rows} of ${this.label()} to version ${version}.`,
      );
    } catch (err) {
      this.problem.set(formError(err as HttpErrorResponse));
      giveFocusBack();
    }
  }
}
