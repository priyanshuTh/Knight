import {
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterLinkActive } from '@angular/router';
import { AlertCount } from '../core/alerts/alert-count';
import { Auth } from '../core/auth/auth';
import { OverdueCount } from '../core/exposure/overdue-count';

@Component({
  imports: [RouterLink, RouterLinkActive],
  selector: 'app-header',
  templateUrl: './header.html',
  host: { '(document:click)': 'closeMenuOutside($event)' },
})
export class Header {
  protected auth = inject(Auth);
  protected alertCount = inject(AlertCount);
  protected overdueCount = inject(OverdueCount);
  private router = inject(Router);

  // the links on a phone, and the My Knight menu; Bootstrap's script isn't loaded, so a
  // signal and Bootstrap's show class open them
  protected navOpen = signal(false);
  protected menuOpen = signal(false);

  // the member's own pages; two carry a count
  protected myPages = computed(() => [
    {
      link: '/my/exposure',
      label: 'Am I affected?',
      count: this.overdueCount.total(),
      counts: 'overdue',
      badge: 'text-bg-danger',
    },
    { link: '/my/software', label: 'My software' },
    { link: '/find-my-software', label: 'Find my software' },
    { link: '/my/fixed', label: 'Fixed' },
    {
      link: '/my/alerts',
      label: 'Alerts',
      count: this.alertCount.total(),
      counts: 'new',
      badge: 'text-bg-light',
    },
  ]);
  private toggler = viewChild<ElementRef<HTMLButtonElement>>('toggler');
  private menuButton = viewChild<ElementRef<HTMLButtonElement>>('menuButton');
  private menu = viewChild<ElementRef<HTMLElement>>('menu');

  constructor() {
    const navigated = this.router.events.subscribe((event) => {
      if (event instanceof NavigationEnd) {
        this.closeAll();
      }
    });
    inject(DestroyRef).onDestroy(() => navigated.unsubscribe());
  }

  private closeAll(): void {
    this.navOpen.set(false);
    this.menuOpen.set(false);
  }

  // a link to the page already open doesn't navigate, so a click on any link closes them
  protected closeAfterLink(event: Event): void {
    if ((event.target as HTMLElement).closest('a')) {
      this.closeAll();
    }
  }

  // Escape closes the innermost one and puts focus on the button that opened it
  protected closeOnEscape(): void {
    if (this.menuOpen()) {
      this.menuOpen.set(false);
      this.menuButton()?.nativeElement.focus();
    } else if (this.navOpen()) {
      this.navOpen.set(false);
      this.toggler()?.nativeElement.focus();
    }
  }

  protected closeMenuOutside(event: Event): void {
    if (this.menuOpen() && !this.menu()?.nativeElement.contains(event.target as Node)) {
      this.menuOpen.set(false);
    }
  }

  // Tab past the last link closes it; a click elsewhere gives no new focus and is handled
  // above, so a link still gets its click in browsers that don't focus links on click
  protected leaveMenu(event: FocusEvent): void {
    const next = event.relatedTarget as Node | null;
    if (next && !this.menu()?.nativeElement.contains(next)) {
      this.menuOpen.set(false);
    }
  }

  protected logout(): void {
    this.closeAll();
    this.auth.logout();
    this.router.navigateByUrl('/');
  }
}
