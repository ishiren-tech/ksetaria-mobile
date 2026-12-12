// Ported from ksetaria-web/src/utils/notes/noteHtml.js. Bridges the stored
// markdown and the rich editor's editable DOM. Only the editor's web view
// imports this: it needs a DOM.
//
// A note is still stored as markdown, so nothing here changes what is written
// to the account: the editor renders that text as HTML to work on, and turns
// the result back into the same markdown when it changes.

import { parseInline, parseNote } from '@/lib/notes';

function escapeHtml(value: string) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

function inlineToHtml(text: string) {
  return parseInline(text)
    .map((part) => {
      if (part.type === 'bold') return `<strong>${escapeHtml(part.text)}</strong>`;
      if (part.type === 'italic') return `<em>${escapeHtml(part.text)}</em>`;
      return escapeHtml(part.text);
    })
    .join('');
}

/** Markdown to the HTML the editable surface starts from. Every line becomes
 *  its own block so the caret has somewhere to sit on each. */
export function markdownToHtml(value: string) {
  const blocks = parseNote(value);

  if (blocks.length === 0) {
    return '<p><br></p>';
  }

  return blocks
    .map((block) => {
      if (block.kind === 'blank') {
        return '<p><br></p>';
      }

      if (block.kind === 'checklist') {
        const items = block.items
          .map(
            (item) =>
              `<li class="note-rich__check${item.checked ? ' is-checked' : ''}" data-checked="${Boolean(
                item.checked
              )}">${inlineToHtml(item.text) || '<br>'}</li>`
          )
          .join('');
        return `<ul class="note-rich__list note-rich__list--checklist">${items}</ul>`;
      }

      if (block.kind === 'bullet' || block.kind === 'numbered') {
        const tag = block.kind === 'numbered' ? 'ol' : 'ul';
        const items = block.items
          .map((item) => `<li>${inlineToHtml(item.text) || '<br>'}</li>`)
          .join('');
        return `<${tag} class="note-rich__list note-rich__list--${block.kind}">${items}</${tag}>`;
      }

      return block.items.map((item) => `<p>${inlineToHtml(item.text) || '<br>'}</p>`).join('');
    })
    .join('');
}

/** Inline DOM back to markdown. Anything unrecognised contributes its text, so
 *  pasted or browser-generated markup degrades to plain text rather than being
 *  dropped. */
function inlineToMarkdown(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) {
    return node.nodeValue ?? '';
  }

  if (node.nodeType !== Node.ELEMENT_NODE) {
    return '';
  }

  const element = node as HTMLElement;
  const inner = Array.from(element.childNodes).map(inlineToMarkdown).join('');
  const tag = element.tagName;

  if (tag === 'BR') return '\n';
  if (!inner.trim()) return inner;
  if (tag === 'STRONG' || tag === 'B') return `**${inner}**`;
  if (tag === 'EM' || tag === 'I') return `*${inner}*`;

  return inner;
}

function listToMarkdown(list: HTMLElement) {
  const isChecklist = list.classList.contains('note-rich__list--checklist');
  const isNumbered = list.tagName === 'OL';

  return Array.from(list.children)
    .filter((child): child is HTMLElement => child.tagName === 'LI')
    .map((item, index) => {
      const text = inlineToMarkdown(item).replace(/\n+$/, '');

      if (isChecklist) {
        const checked = item.dataset.checked === 'true';
        return `- [${checked ? 'x' : ' '}] ${text}`;
      }

      return isNumbered ? `${index + 1}. ${text}` : `- ${text}`;
    })
    .join('\n');
}

const BLOCK_TAGS = new Set(['P', 'DIV', 'UL', 'OL', 'LI', 'SECTION', 'ARTICLE']);

/** Collect one markdown line per block, wherever the block sits: editing
 *  surfaces nest freely, so a list can end up inside a div or an em. */
function collectLines(node: Node, lines: string[]) {
  if (node.nodeType === Node.TEXT_NODE) {
    const text = node.nodeValue ?? '';
    if (text.trim()) lines.push(text);
    return;
  }

  if (node.nodeType !== Node.ELEMENT_NODE) {
    return;
  }

  const element = node as HTMLElement;
  if (element.tagName === 'UL' || element.tagName === 'OL') {
    lines.push(listToMarkdown(element));
    return;
  }

  if (!element.textContent?.trim() && !element.querySelector('ul, ol')) {
    lines.push('');
    return;
  }

  const wrapsBlocks = Array.from(element.children).some((child) => BLOCK_TAGS.has(child.tagName));
  if (wrapsBlocks) {
    for (const child of Array.from(element.childNodes)) {
      collectLines(child, lines);
    }
    return;
  }

  lines.push(inlineToMarkdown(element));
}

export function htmlToMarkdown(root: HTMLElement | null) {
  if (!root) {
    return '';
  }

  const lines: string[] = [];
  for (const node of Array.from(root.childNodes)) {
    collectLines(node, lines);
  }

  return lines.join('\n').trimEnd();
}
