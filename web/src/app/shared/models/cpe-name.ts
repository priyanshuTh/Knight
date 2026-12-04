// CISA's name for software that a CPE name writes another way, as
// fortinet:fortios is Fortinet FortiOS; only used to suggest names
export interface CpeName {
  cpe: string;
  vendor: string;
  product: string;
  // records: the import learned it; admin: an admin added it
  source: 'records' | 'admin';
  added_by?: string;
  added_on?: string;
}
