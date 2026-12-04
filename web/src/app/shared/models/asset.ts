export type Importance = 1 | 2 | 3;

export const IMPORTANCE_WORDS: Record<Importance, string> = { 1: 'Low', 2: 'Medium', 3: 'High' };

// a piece of software a member runs; the API calls it an asset
export interface Asset {
  _id: string;
  vendor: string;
  product: string;
  version: string | null;
  // missing on seeded software, null when none was given
  cpe?: string | null;
  importance: Importance;
  internet_facing: boolean;
  added_on: string;
}
