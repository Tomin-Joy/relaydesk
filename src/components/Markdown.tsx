import { renderMarkdown } from "@/lib/client/markdown";

/** Renders the agent's light markdown. The renderer escapes everything first, so this is safe. */
export default function Markdown({ text, className = "" }: { text: string; className?: string }) {
  return <div className={`md ${className}`} dangerouslySetInnerHTML={{ __html: renderMarkdown(text) }} />;
}
