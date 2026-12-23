export type Slot = [scope: number, group: number];

export interface MergeTable {
  names: string[];
  slots: (Slot | null)[];
  removes: number[][];
  combined: Record<string, number[]>;
}

type Merge = (...inputs: any[]) => string;

// Inlined into the app's bundle with toString(), so it can't reference anything outside itself.
export function createMerge({ names, slots, removes, combined }: MergeTable) {
  const members = new Map(Object.entries(combined));
  names.forEach((name, i) => members.set(name, [i]));

  function resolve(classes: string): string {
    const tokens = classes.split(" ");
    const removed = new Set<string>();
    for (let i = tokens.length - 1; i >= 0; i--) {
      const all = members.get(tokens[i]!);
      if (!all) continue;
      const kept = all.filter((index) => !slots[index] || !removed.has(slots[index].join(":")));
      if (kept.length < all.length) tokens[i] = kept.map((index) => names[index]).join(" ");
      for (const index of kept) {
        if (!slots[index]) continue;
        const [scope, group] = slots[index];
        for (const other of removes[group]!) removed.add(`${scope}:${other}`);
      }
    }
    return tokens.filter(Boolean).join(" ");
  }

  return (merge: Merge): Merge =>
    (...inputs) =>
      resolve(merge(...inputs));
}
