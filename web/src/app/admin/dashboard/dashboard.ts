import { DecimalPipe } from '@angular/common';
import { httpResource } from '@angular/common/http';
import { Component, computed } from '@angular/core';
import { CountUp } from '../../shared/count-up/count-up';
import { ErrorState } from '../../shared/error-state/error-state';
import { Loader } from '../../shared/loader/loader';
import { Page } from '../../shared/models/page';
import { byStrength, SEVERITY_COLOURS, SeverityCount } from '../../shared/models/stats';
import { UserSummary } from '../../shared/models/user';

const API = '/api/v1';

interface Summary {
  total: number;
  ransomware: number;
}

@Component({
  imports: [CountUp, DecimalPipe, ErrorState, Loader],
  selector: 'app-dashboard',
  templateUrl: './dashboard.html',
})
export class Dashboard {
  protected summary = httpResource<Summary>(() => `${API}/stats/summary`);
  protected severity = httpResource<SeverityCount[]>(() => `${API}/stats/severity`, {
    parse: (rows) => (rows as SeverityCount[]).sort(byStrength),
  });
  // only the total is wanted, so ask for the smallest page
  protected users = httpResource<Page<UserSummary>>(() => ({
    url: `${API}/users`,
    params: { page_size: 1 },
  }));

  protected loading = computed(
    () => this.summary.isLoading() || this.severity.isLoading() || this.users.isLoading(),
  );
  // the biggest band gets a full-width bar
  protected most = computed(() =>
    Math.max(1, ...(this.severity.hasValue() ? this.severity.value() : []).map((row) => row.count)),
  );

  protected colours = SEVERITY_COLOURS;
}
