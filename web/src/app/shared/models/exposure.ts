import { Importance } from './asset';

export type VersionStatus = 'affected' | 'unaffected' | 'unknown';

// one of the member's software and a vulnerability it matches
export interface ExposureRow {
  cve_id: string;
  name: string;
  vendor: string;
  product: string;
  version: string | null;
  asset_id: string;
  matched_by: 'name' | 'cpe';
  version_status: VersionStatus;
  priority: number;
  fixed: boolean;
  overdue: boolean;
  days_open: number;
  // left out when the vulnerability has no score
  cvss?: number;
  epss?: number;
  ransomware_use: boolean;
  internet_facing: boolean;
  importance: Importance;
  date_added: string;
  required_action: string;
}

// a vulnerability the member has marked as fixed
export interface Fix {
  cve_id: string;
  fixed_on: string;
}
