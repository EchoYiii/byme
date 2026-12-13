import DOMPurify from 'dompurify';
import { marked } from 'marked';

export function renderMarkdown(content: string): { __html: string } {
  try {
    const html = marked(content) as string;
    return { __html: DOMPurify.sanitize(html) };
  } catch {
    return { __html: DOMPurify.sanitize(content) };
  }
}
