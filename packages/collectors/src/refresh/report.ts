import type { Status } from "./status.ts";

/** Shows text from a supplier as code, so that it cannot add links or mention people. */
const asCode = (text: string) => `\`${text.replace(/[`\r\n]+/g, " ")}\``;
const toDate = (instant: string) => `${instant.slice(0, 16).replace("T", " ")} UTC`;

/** Describes everything that needs a person, in Markdown. Empty if there is nothing. */
export function createReport({ sources }: Status): string {
  const sections = Object.values(sources)
    .filter(({ attention }) => attention.length > 0)
    .map(({ name, isStale, lastSuccessAt, attention }) => {
      const state = isStale
        ? "**Not refreshed.** The last good data is still published."
        : "Refreshed, except for the products below. Any older data for them is still published.";
      const success = lastSuccessAt ? toDate(lastSuccessAt) : "never";
      const items = attention.map(({ product, since, messages }) => {
        const title = product ? asCode(product) : "Everything";
        const lines = messages.map((message) => `  - ${asCode(message)}`);
        return [`- ${title}, since ${toDate(since)}`, ...lines].join("\n");
      });
      return `## ${name}\n\n${state} Last success: ${success}.\n\n${items.join("\n")}\n`;
    });
  return sections.join("\n");
}
