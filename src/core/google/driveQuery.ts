/**
 * Helpers for building Google Drive `q` parameters safely.
 *
 * Drive query literals are single-quoted and backslash-escaped. A value must
 * therefore have its backslashes escaped *before* its quotes: escaping quotes
 * alone lets a value ending in `\` consume the closing quote, which terminates
 * the literal early and injects the remainder as query syntax (CWE-116,
 * js/incomplete-sanitization).
 */

/** Escapes a value for use inside a single-quoted Drive query literal. */
export function escapeDriveQueryValue(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

/** `'<folderId>' in parents` clause shared by every app-folder listing. */
export function driveParentsClause(folderId: string): string {
  return `'${escapeDriveQueryValue(folderId)}' in parents`;
}

/** `appProperties has { key='...' and value='...' }` clause builder. */
export function appPropertyClause(key: string, value: string): string {
  return `appProperties has { key='${escapeDriveQueryValue(key)}' and value='${escapeDriveQueryValue(value)}' }`;
}
