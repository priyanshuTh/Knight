// replies from the API's /stats reports
export interface VendorCount {
  vendor: string;
  count: number;
}

export interface CweCount {
  cwe: string;
  count: number;
}

export interface YearCount {
  year: number;
  added: number;
  ransomware: number;
}

export interface SeverityCount {
  severity: string;
  count: number;
}

// strongest first, the API sends the bands lowest first
const SEVERITIES = ['critical', 'high', 'medium', 'low', 'none', 'no score'];

export const byStrength = (a: SeverityCount, b: SeverityCount) =>
  SEVERITIES.indexOf(a.severity) - SEVERITIES.indexOf(b.severity);

export const SEVERITY_COLOURS: Record<string, string> = {
  critical: '#ff6b6b',
  high: '#f0a24a',
  medium: '#c4c8cf',
  low: '#7d838c',
  none: '#4a4e56',
  'no score': '#4a4e56',
};
