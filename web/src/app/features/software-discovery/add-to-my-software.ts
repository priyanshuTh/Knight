import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { formError } from '../../core/errors/error-interceptor';
import { NameRow } from './catalogue-names';

const API = '/api/v1';

// one CISA name for My software, with the user's choices for its program
export interface SoftwareToAdd {
  row: NameRow;
  importance: string;
  internet_facing: boolean;
}

export interface AddResult {
  summary: string;
  // the API's reason, when it refused a name
  problem: string;
}

function bodyFor({ row, importance, internet_facing }: SoftwareToAdd): HttpParams {
  const { vendor, product } = row;
  const body = new HttpParams({ fromObject: { vendor, product, importance, internet_facing } });
  // the API refuses an empty version, so leave it out
  return row.version ? body.set('version', row.version) : body;
}

function summaryOf(added: number, already: number): string {
  if (!already) {
    return `Added ${added} to My software.`;
  }
  return `Added ${added} to My software. ${already} ${already === 1 ? 'was' : 'were'} already there.`;
}

// one at a time, so the API isn't flooded and the count is true
export async function addToMySoftware(
  http: HttpClient,
  adding: SoftwareToAdd[],
  progress: (text: string) => void,
): Promise<AddResult> {
  let added = 0;
  let already = 0;
  for (const [i, item] of adding.entries()) {
    progress(`Adding ${i + 1} of ${adding.length}…`);
    try {
      await firstValueFrom(http.post(`${API}/users/me/assets`, bodyFor(item)));
      added++;
    } catch (err) {
      // a name added before is already doing its job
      if ((err as HttpErrorResponse).status === 409) {
        already++;
        continue;
      }
      return {
        summary: `Stopped at ${i + 1} of ${adding.length}. ${summaryOf(added, already)}`,
        problem: formError(err as HttpErrorResponse),
      };
    }
  }
  return { summary: summaryOf(added, already), problem: '' };
}
