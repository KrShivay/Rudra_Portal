type Change = { path: string; before?: unknown; after?: unknown };

function keys(value: unknown) {
  return value !== null && typeof value === "object" ? Object.keys(value) : [];
}

function child(value: unknown, key: string): unknown {
  return value !== null && typeof value === "object" && Object.hasOwn(value, key)
    ? (value as Record<string, unknown>)[key]
    : undefined;
}

export function diffConfig(before: unknown, after: unknown): Change[] {
  const changes: Change[] = [];
  function visit(left: unknown, right: unknown, path: string) {
    if (left === right) return;
    const sameContainer =
      left !== null &&
      right !== null &&
      typeof left === "object" &&
      typeof right === "object" &&
      Array.isArray(left) === Array.isArray(right);
    if (!sameContainer && left !== undefined && right !== undefined) {
      changes.push({ path, before: left, after: right });
      return;
    }
    if (sameContainer && keys(left).length === 0 && keys(right).length === 0) return;
    const children = new Set([...keys(left), ...keys(right)]);
    if (children.size) {
      for (const key of [...children].sort()) {
        const segment = key.replaceAll("~", "~0").replaceAll("/", "~1");
        visit(child(left, key), child(right, key), `${path}/${segment}`);
      }
    } else {
      changes.push({ path, before: left, after: right });
    }
  }
  visit(before, after, "");
  return changes;
}
