// made by the import when a new vulnerability matches a member's software
export interface Alert {
  _id: string;
  cve_id: string;
  name: string | null;
  vendor: string;
  product: string;
  version: string | null;
  // unknown when the record or the member gives no version to compare
  version_status: 'affected' | 'unknown';
  asset_id: string;
  created_at: string;
  emailed_at: string | null;
}
