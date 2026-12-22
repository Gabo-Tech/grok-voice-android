/** True when `available` is a higher dotted version than `installed`, such as 0.1.77 over 0.1.76. */
export function isNewerVersion(available: string, installed: string): boolean {
  const parse = (value: string) =>
    value
      .trim()
      .replace(/^v/i, "")
      .split(/[-+]/)[0]
      .split(".")
      .map((part) => Number(part));
  const next = parse(available);
  const current = parse(installed);
  if (!available.trim() || !installed.trim()) return false;
  if (!next.length || !current.length || next.some((n) => !Number.isFinite(n)) || current.some((n) => !Number.isFinite(n))) return false;
  const length = Math.max(next.length, current.length);
  for (let i = 0; i < length; i += 1) {
    const a = next[i] ?? 0;
    const b = current[i] ?? 0;
    if (a !== b) return a > b;
  }
  return false;
}
