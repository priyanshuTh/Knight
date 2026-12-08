import { DecimalPipe } from '@angular/common';
import { httpResource } from '@angular/common/http';
import { Component, computed } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ErrorState } from '../../../shared/error-state/error-state';
import { Loader } from '../../../shared/loader/loader';
import {
  byStrength,
  CweCount,
  SEVERITY_COLOURS,
  SeverityCount,
  VendorCount,
  YearCount,
} from '../../../shared/models/stats';

const API = '/api/v1';
const TOP = 10;

// the bands the vulnerabilities list can filter by
const LISTED = ['critical', 'high', 'medium', 'low'];

@Component({
  imports: [DecimalPipe, ErrorState, Loader, RouterLink],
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

  protected severity = httpResource<SeverityCount[]>(() => `${API}/stats/severity`, {
    parse: (rows) => (rows as SeverityCount[]).sort(byStrength),
  });
  protected colours = SEVERITY_COLOURS;
  protected listed = LISTED;
  protected timeline = httpResource<YearCount[]>(() => `${API}/stats/timeline`);

  protected loading = computed(
    () =>
      this.vendors.isLoading() ||
      this.cwes.isLoading() ||
      this.severity.isLoading() ||
      this.timeline.isLoading(),
  );

  // the longest bar fills the row, the rest are a share of it
  protected longest(rows: { count: number }[]): number {
    return Math.max(...rows.map((row) => row.count));
  }

  protected mostAdded(rows: YearCount[]): number {
    return Math.max(...rows.map((row) => row.added));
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
