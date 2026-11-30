/**
 * Tiny, safe markdown: everything is HTML-escaped first, then a handful of patterns are turned into tags.
 * Supported: ```code blocks```, `inline code`, **bold**, bare http(s) links, "- " lists, paragraphs.
 */
export function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export function renderMarkdown(source: string): string {
  const parts = source.replace(/\r\n?/g, "\n").split("```");
  return parts
    .map((part, i) => {
      if (i % 2 === 1) {
        const code = part.replace(/^[A-Za-z0-9_+-]*\n/, "").replace(/\n$/, "");
        return `<pre><code>${escapeHtml(code)}</code></pre>`;
      }
      return renderInline(part);
    })
    .join("");
}

function renderInline(text: string): string {
  const blocks = text.split(/\n{2,}/).filter((b) => b.trim().length > 0);
  return blocks
    .map((block) => {
      const lines = block.split("\n");
      const isList = lines.every((l) => /^\s*[-*]\s+/.test(l));
      if (isList) {
        return `<ul>${lines.map((l) => `<li>${spans(l.replace(/^\s*[-*]\s+/, ""))}</li>`).join("")}</ul>`;
      }
      const isNumbered = lines.every((l) => /^\s*\d+[.)]\s+/.test(l));
      if (isNumbered) {
        return `<ol>${lines.map((l) => `<li>${spans(l.replace(/^\s*\d+[.)]\s+/, ""))}</li>`).join("")}</ol>`;
      }
      return `<p>${lines.map(spans).join("<br>")}</p>`;
    })
    .join("");
}

function spans(line: string): string {
  let html = escapeHtml(line);
  html = html.replace(/`([^`]+)`/g, "<code>$1</code>");
  html = html.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  html = html.replace(
    /(^|[\s(])(https?:\/\/[^\s<)]+)/g,
    (_m, pre: string, url: string) => `${pre}<a href="${url}" target="_blank" rel="noopener noreferrer">${url}</a>`,
  );
  return html;
}
