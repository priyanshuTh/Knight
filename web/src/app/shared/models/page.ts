// one page of any list the API returns
export interface Page<T> {
  page: number;
  page_size: number;
  pages: number;
  total: number;
  results: T[];
}
