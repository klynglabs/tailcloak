const list = new Intl.ListFormat("en", { type: "conjunction" });

export function formatMessage(message: string): string {
  return `[tailcloak] ${message}`;
}

export function formatList(items: string[]): string {
  return list.format(items);
}
