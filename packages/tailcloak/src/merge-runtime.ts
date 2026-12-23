export type Slot = [scope: number, group: number];

export interface MergeTable {
  names: string[];
  slots: (Slot | null)[];
  removes: number[][];
  combined: Record<string, number[]>;
}

type Merge = (...inputs: any[]) => string;

// Inlined into the app's bundle with toString(), so it can't reference anything outside itself.
// Next 15 compiles this to ES5, where spread and array destructuring call outside helpers.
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
      kept.forEach((index) => {
        const slot = slots[index];
        if (slot) removes[slot[1]]!.forEach((other) => removed.add(`${slot[0]}:${other}`));
      });
    }
    return tokens.filter(Boolean).join(" ");
  }

  return (merge: Merge): Merge =>
    (...inputs) =>
      resolve(merge.apply(null, inputs));
}
