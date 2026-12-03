import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { ErrorMessage } from './error-message';

describe('ErrorMessage', () => {
  let errorMessage: ErrorMessage;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideRouter([{ path: 'vulnerabilities', children: [] }])],
    });
    errorMessage = TestBed.inject(ErrorMessage);
  });

  it('should clear the message when a new page starts', async () => {
    errorMessage.show('Knight is not answering, so try again in a moment');
    await TestBed.inject(Router).navigateByUrl('/vulnerabilities');
    expect(errorMessage.text()).toBe('');
  });
});
