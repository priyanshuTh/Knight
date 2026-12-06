import { Injector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { rememberFocus } from './remember-focus';

describe('rememberFocus', () => {
  let button: HTMLButtonElement;
  let box: HTMLInputElement;

  beforeEach(() => {
    button = document.createElement('button');
    box = document.createElement('input');
    document.body.append(button, box);
  });

  afterEach(() => {
    button.remove();
    box.remove();
  });

  it('should put focus back once it has fallen to the page', () => {
    button.focus();
    const giveBack = rememberFocus(TestBed.inject(Injector));
    // what a browser does when the button is disabled
    button.blur();

    giveBack();
    TestBed.tick();
    expect(document.activeElement).toBe(button);
  });

  it('should leave focus where the user moved it', () => {
    button.focus();
    const giveBack = rememberFocus(TestBed.inject(Injector));
    box.focus();

    giveBack();
    TestBed.tick();
    expect(document.activeElement).toBe(box);
  });
});
