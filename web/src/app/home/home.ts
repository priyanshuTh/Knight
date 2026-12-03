import { HttpClient } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

const API = '/api/v1';

interface Summary {
  total: number;
  ransomware: number;
  average_cvss: number | null;
}

@Component({
  imports: [RouterLink],
  selector: 'app-home',
  templateUrl: './home.html',
})
export class Home {
  private http = inject(HttpClient);
  protected summary = signal<Summary | null>(null);

  constructor() {
    this.http.get<Summary>(`${API}/stats/summary`).subscribe((s) => this.summary.set(s));
  }
}
