import { DecimalPipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { Page } from '../../shared/models/page';
import { UserSummary } from '../../shared/models/user';

const API = '/api/v1';

// strongest first, the API sends the bands lowest first
const SEVERITIES = ['critical', 'high', 'medium', 'low', 'none', 'no score'];

interface Summary {
  total: number;
  ransomware: number;
}

interface SeverityCount {
  severity: string;
  count: number;
}

const byStrength = (a: SeverityCount, b: SeverityCount) =>
  SEVERITIES.indexOf(a.severity) - SEVERITIES.indexOf(b.severity);

@Component({
  imports: [DecimalPipe],
  selector: 'app-dashboard',
  templateUrl: './dashboard.html',
})
export class Dashboard {
  private http = inject(HttpClient);
  protected summary = signal<Summary | null>(null);
  protected severity = signal<SeverityCount[]>([]);
  protected users = signal<number | null>(null);
  // the biggest band gets a full-width bar
  protected most = computed(() => Math.max(1, ...this.severity().map((row) => row.count)));

  protected colours: Record<string, string> = {
    critical: '#ff6b6b',
    high: '#f0a24a',
    medium: '#c4c8cf',
    low: '#7d838c',
    none: '#4a4e56',
    'no score': '#4a4e56',
  };

  constructor() {
    this.http.get<Summary>(`${API}/stats/summary`).subscribe((s) => this.summary.set(s));
    this.http
      .get<SeverityCount[]>(`${API}/stats/severity`)
      .subscribe((rows) => this.severity.set(rows.sort(byStrength)));
    // only the total is wanted, so ask for the smallest page
    this.http
      .get<Page<UserSummary>>(`${API}/users`, { params: { page_size: 1 } })
      .subscribe((page) => this.users.set(page.total));
  }
}
