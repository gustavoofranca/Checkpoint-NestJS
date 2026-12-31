// PostgreSQL text cannot hold the NUL character: a string carrying one would only fail once it
// reached the database, as a 500.
export function hasNul(value: unknown): boolean {
  return typeof value === 'string' && value.includes('\0');
}
