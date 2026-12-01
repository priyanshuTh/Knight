import { HttpClient } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';

const API = '/api/v1';

// The parts of knight reply that page shows
interface Vulnerability {
  cve_id: string;
  vendor: string;
  product: string;
  name: string;
  date_added: string;
  ransomware_use: boolean;
}

interface Page {
  page: number;
  pages: number;
  total: number;
  results: Vulnerability[];
}

@Component({
  imports: [],
  selector: 'app-vulnerabilities',
  styleUrl: './vulnerabilities.css',
  templateUrl: './vulnerabilities.html',
})
export class Vulnerabilities {
  private http = inject(HttpClient);
  protected data = signal<Page | null>(null);
  protected error = signal('');

  constructor() {
    this.load(1);
  }

  protected load(page: number): void {
    this.error.set('');
    this.http.get<Page>(`${API}/vulnerabilities?page=${page}`).subscribe({
      next: (data) => this.data.set(data),
      error: (error) => this.error.set(error.message || 'Unable to load vulnerabilities'),
    });
  }
}
