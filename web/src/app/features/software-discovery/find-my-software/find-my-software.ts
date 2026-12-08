import { DOCUMENT } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import {
  afterNextRender,
  Component,
  computed,
  inject,
  Injector,
  linkedSignal,
  resource,
  signal,
} from '@angular/core';
import { applyEach, form, FormField, FormRoot, maxLength } from '@angular/forms/signals';
import { RouterLink } from '@angular/router';
import { Auth } from '../../../core/auth/auth';
import { ErrorMessage } from '../../../core/errors/error-message';
import { OverdueCount } from '../../../core/exposure/overdue-count';
import { Loader } from '../../../shared/loader/loader';
import { addToMySoftware } from '../add-to-my-software';
import { CatalogueNames, NameRow, rowsFor } from '../catalogue-names';
import { DetectedProgram, detectDevice } from '../device';
import { ImportList } from '../import-list/import-list';
import { SOFTWARE_MAP, SoftwareMapEntry } from '../software-map';

// what the user can change about a program before adding it
interface Draft {
  add: boolean;
  version: string;
  importance: string;
  internet_facing: boolean;
}

interface Program {
  found: DetectedProgram;
  entry: SoftwareMapEntry;
  rows: NameRow[];
  flaws: number;
}

function mapEntryById(id: string): SoftwareMapEntry {
  return SOFTWARE_MAP.find((entry) => entry.id === id)!;
}

@Component({
  imports: [FormField, FormRoot, ImportList, Loader, RouterLink],
  selector: 'app-find-my-software',
  templateUrl: './find-my-software.html',
})
export class FindMySoftware {
  protected auth = inject(Auth);
  private http = inject(HttpClient);
  private injector = inject(Injector);
  private document = inject(DOCUMENT);
  private overdueCount = inject(OverdueCount);
  private errorMessage = inject(ErrorMessage);

  protected names = inject(CatalogueNames).names;
  protected device = resource({
    loader: () => detectDevice(this.document.defaultView!.navigator),
  });

  protected programs = computed<Program[]>(() => {
    const names = this.names.hasValue() ? this.names.value() : [];
    return (this.device.value() ?? []).map((found) => {
      const entry = mapEntryById(found.id);
      const rows = rowsFor(entry, found.version, names);
      return { found, entry, rows, flaws: rows.reduce((total, row) => total + row.flaws, 0) };
    });
  });

  protected problem = signal('');
  protected progress = signal('');
  protected summary = signal('');

  // what was found fills the boxes, and the user can change any of it
  private drafts = linkedSignal<Draft[]>(() =>
    (this.device.value() ?? []).map((found) => ({
      add: true,
      version: found.version,
      importance: '2',
      internet_facing: mapEntryById(found.id).internetFacing,
    })),
  );
  protected findForm = form(
    this.drafts,
    (drafts) => applyEach(drafts, (draft) => maxLength(draft.version, 50)),
    { submission: { action: async (fields) => this.add(fields().value()) } },
  );

  protected retry(): void {
    this.errorMessage.clear();
    this.names.reload();
  }

  private async add(drafts: Draft[]): Promise<void> {
    this.problem.set('');
    this.summary.set('');
    const names = this.names.value() ?? [];
    const adding = this.programs().flatMap(({ entry }, i) => {
      const { add, version, importance, internet_facing } = drafts[i];
      return add
        ? rowsFor(entry, version.trim(), names).map((row) => ({ row, importance, internet_facing }))
        : [];
    });
    if (!adding.length) {
      this.problem.set('Tick a program to add first');
      return;
    }
    const added = await addToMySoftware(this.http, adding, (text) => this.progress.set(text));
    this.progress.set('');
    this.problem.set(added.problem);
    this.summary.set(added.summary);
    this.overdueCount.recount();
    // the button that had focus was disabled while adding, so focus moves to the result
    afterNextRender(() => this.document.getElementById('find-summary')?.focus(), {
      injector: this.injector,
    });
  }
}
