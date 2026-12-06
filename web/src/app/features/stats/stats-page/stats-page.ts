import { DecimalPipe } from '@angular/common';
import { httpResource } from '@angular/common/http';
import { Component, computed } from '@angular/core';
import { CweCount, VendorCount } from '../../../shared/models/stats';

const API = '/api/v1';
const TOP = 10;

@Component({
  imports: [DecimalPipe],
  selector: 'app-stats-page',
  templateUrl: './stats-page.html',
})
export class StatsPage {
  protected top = TOP;
  protected vendors = httpResource<VendorCount[]>(() => ({
    url: `${API}/stats/vendors`,
    params: { top: TOP },
  }));
  protected cwes = httpResource<CweCount[]>(() => ({
    url: `${API}/stats/cwes`,
    params: { top: TOP },
  }));

  protected loading = computed(() => this.vendors.isLoading() || this.cwes.isLoading());

  // the longest bar fills the row, the rest are a share of it
  protected longest(rows: { count: number }[]): number {
    return Math.max(...rows.map((row) => row.count));
  }

  protected width(count: number, longest: number): string {
    return `${(count / longest) * 100}%`;
  }

  // MITRE describes each weakness; the catalogue also has entries like NVD-CWE-Other
  protected cweLink(cwe: string): string | null {
    const id = /^CWE-(\d+)$/.exec(cwe)?.[1];
    return id ? `https://cwe.mitre.org/data/definitions/${id}.html` : null;
  }
}
