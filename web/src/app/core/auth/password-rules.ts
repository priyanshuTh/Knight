import { PathKind, required, SchemaPath, SchemaPathRules, validate } from '@angular/forms/signals';

type TextPath<K extends PathKind> = SchemaPath<string, SchemaPathRules.Supported, K>;

const SHORTEST = 16;
// bcrypt ignores anything past 72 bytes, so the API counts bytes, not characters
const MOST_BYTES = 72;

// the API's rule for any new password
export function newPassword<K extends PathKind>(path: TextPath<K>): void {
  required(path, { message: 'Enter a new password' });
  validate(path, ({ value }) => {
    // spread, so an emoji counts as one character, as it does in the API
    if (value() && [...value()].length < SHORTEST) {
      return { kind: 'short', message: `Use at least ${SHORTEST} characters` };
    }
    if (new TextEncoder().encode(value()).length > MOST_BYTES) {
      return { kind: 'long', message: 'That password is too long' };
    }
    return undefined;
  });
}

// typed twice, so a slip of the finger can't lock the user out
export function sameAs<K extends PathKind>(path: TextPath<K>, first: TextPath<K>): void {
  required(path, { message: 'Enter the new password again' });
  validate(path, ({ value, valueOf }) =>
    value() && value() !== valueOf(first)
      ? { kind: 'different', message: "That isn't the same as the new password" }
      : undefined,
  );
}
