import { DecimalPipe, DOCUMENT } from '@angular/common';
import { HttpClient, HttpErrorResponse, HttpParams, httpResource } from '@angular/common/http';
import {
  afterNextRender,
  Component,
  computed,
  inject,
  Injector,
  linkedSignal,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { Auth } from '../../../core/auth/auth';
import { formError } from '../../../core/errors/error-interceptor';
import { ErrorState } from '../../../shared/error-state/error-state';
import { Loader } from '../../../shared/loader/loader';
import { Page } from '../../../shared/models/page';
import { UserSummary } from '../../../shared/models/user';

const API = '/api/v1';

@Component({
  imports: [DecimalPipe, ErrorState, Loader, RouterLink],
  selector: 'app-user-list',
  templateUrl: './user-list.html',
})
export class UserList {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private http = inject(HttpClient);
  private injector = inject(Injector);
  private document = inject(DOCUMENT);
  private auth = inject(Auth);

  private query = toSignal(this.route.queryParamMap, { requireSync: true });
  private page = computed(() => Number(this.query().get('page')) || 1);

  protected users = httpResource<Page<UserSummary>>(() => ({
    url: `${API}/users`,
    params: { page: this.page() },
  }));

  // keep the last page on screen while the next loads, as the other lists do
  protected shown = linkedSignal({
    source: this.users.snapshot,
    computation: (snapshot, previous): Page<UserSummary> | undefined => {
      if (snapshot.status === 'loading') {
        return previous?.value;
      }
      return snapshot.status === 'error' ? undefined : snapshot.value;
    },
  });

  protected problem = computed(() => {
    const err = this.users.error();
    return err instanceof HttpErrorResponse ? formError(err) : '';
  });

  protected me = computed(() => this.auth.user()?.username);
  protected message = signal('');
  protected changeProblem = signal('');
  protected changing = signal<string | null>(null);
  protected confirming = signal<UserSummary | null>(null);
  protected deleting = signal(false);

  protected async setAdmin(user: UserSummary, admin: boolean): Promise<void> {
    this.closeAll();
    this.changing.set(user._id);
    try {
      await firstValueFrom(
        this.http.patch(this.userUrl(user), new HttpParams().set('admin', admin)),
      );
    } catch (err) {
      this.changeProblem.set(formError(err as HttpErrorResponse));
      return;
    } finally {
      this.changing.set(null);
      // a disabled button loses focus, so give it back once it works again
      this.focusSoon(`role-${user._id}`);
    }
    this.message.set(
      admin ? `${user.username} is now an admin.` : `${user.username} is no longer an admin.`,
    );
    this.users.reload();
  }

  protected askToDelete(user: UserSummary): void {
    this.closeAll();
    this.confirming.set(user);
    this.focusSoon('confirm-delete');
  }

  protected keep(user: UserSummary): void {
    this.confirming.set(null);
    this.focusSoon(`delete-${user._id}`);
  }

  protected async remove(user: UserSummary): Promise<void> {
    this.deleting.set(true);
    this.changeProblem.set('');
    try {
      await firstValueFrom(this.http.delete(this.userUrl(user)));
    } catch (err) {
      this.changeProblem.set(formError(err as HttpErrorResponse));
      this.focusSoon('confirm-delete');
      return;
    } finally {
      this.deleting.set(false);
    }
    this.confirming.set(null);
    this.message.set(`Deleted ${user.username}.`);
    this.users.reload();
    this.focusSoon('users-heading');
  }

  protected goTo(page: number): void {
    this.router.navigate([], { relativeTo: this.route, queryParams: { page } });
  }

  private closeAll(): void {
    this.confirming.set(null);
    this.changeProblem.set('');
    this.message.set('');
  }

  private userUrl(user: UserSummary): string {
    return `${API}/users/${encodeURIComponent(user._id)}`;
  }

  private focusSoon(id: string): void {
    afterNextRender(() => this.document.getElementById(id)?.focus(), {
      injector: this.injector,
    });
  }
}
