import { DecimalPipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { Page } from '../../shared/models/page';
import { byStrength, SEVERITY_COLOURS, SeverityCount } from '../../shared/models/stats';
import { UserSummary } from '../../shared/models/user';

const API = '/api/v1';

interface Summary {
  total: number;
  ransomware: number;
}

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

  protected colours = SEVERITY_COLOURS;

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
