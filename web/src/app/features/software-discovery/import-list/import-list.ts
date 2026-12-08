import { DOCUMENT } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import {
  afterNextRender,
  Component,
  computed,
  inject,
  Injector,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import { form, FormField, FormRoot } from '@angular/forms/signals';
import { RouterLink } from '@angular/router';
import { OverdueCount } from '../../../core/exposure/overdue-count';
import { addToMySoftware } from '../add-to-my-software';
import { CatalogueName, NameRow, rowsFor } from '../catalogue-names';
import {
  decodeText,
  ListedProgram,
  mapEntryForProgram,
  parseFile,
  possibleMatches,
} from '../program-names';
import { LIST_COMMANDS, ListCommand } from './list-commands';

const MAX_BYTES = 1_000_000;
const MAX_LINES = 2000;

// what Knight made of a line: a program it knows, or one CISA name that may be it
interface Match {
  listed: ListedProgram;
  label: string;
  rows: NameRow[];
  flaws: number;
  internetFacing: boolean;
  sure: boolean;
}

interface Review {
  matches: Match[];
  // lines with no known exploited flaws, which is good news
  clear: string[];
}

function flawCount(rows: NameRow[]): number {
  return rows.reduce((sum, row) => sum + row.flaws, 0);
}

@Component({
  imports: [FormField, FormRoot, RouterLink],
  selector: 'app-import-list',
  templateUrl: './import-list.html',
})
export class ImportList {
  readonly names = input.required<CatalogueName[]>();

  private http = inject(HttpClient);
  private injector = inject(Injector);
  private document = inject(DOCUMENT);
  private overdueCount = inject(OverdueCount);

  protected commands = LIST_COMMANDS;
  protected copied = signal('');
  protected readProblem = signal('');
  protected problem = signal('');
  protected progress = signal('');
  protected summary = signal('');
  private listed = signal<ListedProgram[] | null>(null);

  protected pasteForm = form(signal({ text: '' }), {
    submission: { action: async (fields) => this.readList('', fields.text().value()) },
  });

  // the list never leaves the browser: it's matched here, and only ticked rows are sent
  protected review = computed<Review | null>(() => {
    const listed = this.listed();
    if (!listed) {
      return null;
    }
    const names = this.names();
    const review: Review = { matches: [], clear: [] };
    for (const line of listed) {
      const entry = mapEntryForProgram(line.name);
      const rows = entry ? rowsFor(entry, line.version, names) : [];
      if (entry && rows.length) {
        const { label, internetFacing } = entry;
        review.matches.push({
          listed: line,
          label,
          rows,
          flaws: flawCount(rows),
          internetFacing,
          sure: true,
        });
        continue;
      }
      const possible = possibleMatches(line.name, names);
      for (const name of possible) {
        review.matches.push({
          listed: line,
          label: `${name.vendor} ${name.product}`,
          rows: [{ ...name, version: line.version }],
          flaws: name.flaws,
          internetFacing: false,
          sure: false,
        });
      }
      if (!possible.length) {
        review.clear.push(line.name);
      }
    }
    return review;
  });

  protected counts = computed(() => {
    const review = this.review();
    const sure = review?.matches.filter((match) => match.sure).length ?? 0;
    return {
      read: this.listed()?.length ?? 0,
      sure,
      possible: (review?.matches.length ?? 0) - sure,
      clear: review?.clear.length ?? 0,
    };
  });

  // programs Knight knows start ticked; a possible match waits for the user to decide
  private ticks = linkedSignal(() =>
    (this.review()?.matches ?? []).map((match) => ({ add: match.sure })),
  );
  protected importForm = form(this.ticks, {
    submission: {
      action: async (fields) => {
        this.problem.set('');
        this.summary.set('');
        const ticks = fields().value();
        const adding = (this.review()?.matches ?? []).flatMap((match, i) =>
          ticks[i].add
            ? match.rows.map((row) => ({
                row,
                importance: '2',
                internet_facing: match.internetFacing,
              }))
            : [],
        );
        if (!adding.length) {
          this.problem.set('Tick a row to add first');
          return;
        }
        const added = await addToMySoftware(this.http, adding, (text) => this.progress.set(text));
        this.progress.set('');
        this.problem.set(added.problem);
        this.summary.set(added.summary);
        this.overdueCount.recount();
        this.focusSoon('import-summary');
      },
    },
  });

  protected async readFile(event: Event): Promise<void> {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file) {
      return;
    }
    if (file.size > MAX_BYTES) {
      this.rejectList('That file is over 1 MB. Import a shorter list, or paste part of it.');
      return;
    }
    this.readList(file.name, decodeText(await file.arrayBuffer()));
  }

  protected async copy(command: ListCommand): Promise<void> {
    try {
      await navigator.clipboard.writeText(command.text);
      this.copied.set(`Copied the ${command.system} command.`);
    } catch {
      // a page served without HTTPS can't use the clipboard
      this.copied.set('Your browser refused, so select the command and copy it yourself.');
    }
  }

  private readList(fileName: string, text: string): void {
    this.summary.set('');
    this.problem.set('');
    if (text.split('\n').length > MAX_LINES) {
      this.rejectList('That list has more than 2,000 lines. Import it in parts.');
      return;
    }
    let listed: ListedProgram[];
    try {
      listed = parseFile(fileName, text);
    } catch {
      this.rejectList('This is not a valid package.json.');
      return;
    }
    if (!listed.length) {
      this.rejectList('Knight found no programs in that list.');
      return;
    }
    this.readProblem.set('');
    this.listed.set(listed);
    this.focusSoon('import-found');
  }

  private rejectList(problem: string): void {
    this.listed.set(null);
    this.readProblem.set(problem);
  }

  private focusSoon(id: string): void {
    afterNextRender(() => this.document.getElementById(id)?.focus(), {
      injector: this.injector,
    });
  }
}
