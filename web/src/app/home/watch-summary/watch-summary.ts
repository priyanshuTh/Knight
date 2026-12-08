import { DecimalPipe } from '@angular/common';
import { httpResource } from '@angular/common/http';
import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Auth } from '../../core/auth/auth';
import { OverdueCount } from '../../core/exposure/overdue-count';
import { mapEntryForProduct } from '../../features/software-discovery/catalogue-names';
import { ErrorState } from '../../shared/error-state/error-state';
import { Asset } from '../../shared/models/asset';
import { ExposureRow } from '../../shared/models/exposure';
import { Page } from '../../shared/models/page';

const API = '/api/v1';

// what a member's software needs, at a glance on the home page; a guest is shown where to start
@Component({
  imports: [DecimalPipe, ErrorState, RouterLink],
  selector: 'app-watch-summary',
  templateUrl: './watch-summary.html',
})
export class WatchSummary {
  protected auth = inject(Auth);
  protected overdue = inject(OverdueCount);

  protected assets = httpResource<Asset[]>(() =>
    this.auth.user() ? `${API}/users/me/assets` : undefined,
  );
  // the API puts open matches most urgent first
  protected top = httpResource<Page<ExposureRow>>(() =>
    this.auth.user()
      ? { url: `${API}/users/me/exposure`, params: { fixed: 'false', page_size: 1 } }
      : undefined,
  );

  // a match whose version is past the fix comes last, so then nothing open affects the member
  protected topRow = computed(() => {
    const row = this.top.hasValue() ? this.top.value().results[0] : undefined;
    return row?.version_status === 'unaffected' ? undefined : row;
  });

  // My software has a row for each of a program's CISA names, so Chrome counts once
  protected programs = computed(() => {
    const assets = this.assets.hasValue() ? this.assets.value() : [];
    const keys = assets.map(
      (asset) => mapEntryForProduct(asset)?.id ?? `${asset.vendor}\n${asset.product}`,
    );
    return new Set(keys).size;
  });
}
