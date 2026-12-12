// Ported from ksetaria-web/src/utils/notes/noteMarkdown.js, noteMappers.js,
// noteSearch.js and data/notesData.js. A note is stored as a small markdown
// subset (bold, italic, bullets, numbers, checkboxes); anything else stays
// literal text, so parsing can never lose content.

import type { Note } from '@/lib/types';

export const NOTE_ACCENTS = ['violet', 'blue', 'emerald', 'amber', 'rose', 'slate'] as const;
export type NoteAccent = (typeof NOTE_ACCENTS)[number];

/** themes/noir/notes.css --note-accent */
export const NOTE_ACCENT_COLOR: Record<NoteAccent, string> = {
  violet: '#c4b5fd',
  blue: '#93c5fd',
  emerald: '#6ee7b7',
  amber: '#fcd34d',
  rose: '#fda4af',
  slate: '#cbd5e1',
};

export const NOTE_TITLE_MAX_LENGTH = 50;
export const NOTE_BODY_MAX_LENGTH = 8000;

function isAccent(value: unknown): value is NoteAccent {
  return NOTE_ACCENTS.includes(value as NoteAccent);
}

/** A colour for a note that has none, taken from its id so it never changes. */
function accentForNoteId(id: string): NoteAccent {
  let hash = 0;
  for (let index = 0; index < id.length; index += 1)
    hash = (hash * 31 + id.charCodeAt(index)) >>> 0;
  return NOTE_ACCENTS[hash % NOTE_ACCENTS.length];
}

export function pickRandomAccent(): NoteAccent {
  return NOTE_ACCENTS[Math.floor(Math.random() * NOTE_ACCENTS.length)];
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "03 Dec 2026" from the API's DD-MM-YYYY HH:mm. */
function formatNoteDate(value: string): string {
  const match = String(value ?? '').match(/^(\d{2})-(\d{2})-(\d{4})/);
  if (!match) return String(value ?? '');
  return `${match[1]} ${MONTHS[Number(match[2]) - 1] ?? match[2]} ${match[3]}`;
}

export type NoteCard = {
  id: string;
  title: string;
  body: string;
  accent: NoteAccent;
  updatedOn: string;
  /** When it was created, in ms, for the newest-first order; 0 if unknown. */
  createdAt: number;
  isDraft: boolean;
};

export function toNoteCard(note: Note): NoteCard {
  return {
    id: note.id,
    title: note.title ?? '',
    body: note.body ?? '',
    accent: isAccent(note.accent) ? note.accent : accentForNoteId(note.id),
    updatedOn: formatNoteDate(note.updatedOn),
    createdAt: parseNoteTime(note.createdOn),
    isDraft: Boolean(note.isDraft),
  };
}

/** The API's "dd-MM-yyyy HH:mm" (UTC) as ms, or 0 when it can't be read. */
function parseNoteTime(value: string): number {
  const match = String(value ?? '').match(/^(\d{2})-(\d{2})-(\d{4})(?:\s+(\d{2}):(\d{2}))?/);
  if (!match) return 0;
  const [, day, month, year, hours = '0', minutes = '0'] = match;
  return Date.UTC(Number(year), Number(month) - 1, Number(day), Number(hours), Number(minutes));
}

const newestFirst = (a: NoteCard, b: NoteCard) => b.createdAt - a.createdAt;

/** The Home widget's draft leads the list; the rest follow, newest created first. */
export function orderNotes(notes: NoteCard[]): NoteCard[] {
  return [
    ...notes.filter((note) => note.isDraft).sort(newestFirst),
    ...notes.filter((note) => !note.isDraft).sort(newestFirst),
  ];
}

export function noteMatchesSearch(note: NoteCard, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  return note.title.toLowerCase().includes(needle) || note.body.toLowerCase().includes(needle);
}

// --- Markdown ---------------------------------------------------------------

const BULLET = /^\s*[-*]\s+(.*)$/;
const NUMBERED = /^\s*(\d+)\.\s+(.*)$/;
const CHECKBOX = /^\s*-\s\[( |x|X)\]\s+(.*)$/;
/** Bold is tested before italic, so `**a**` is not read as an empty italic. */
const INLINE = /(\*\*[^*]+\*\*|\*[^*\n]+\*)/g;

export type InlinePart = { type: 'text' | 'bold' | 'italic'; text: string };

export function parseInline(text: string): InlinePart[] {
  return text
    .split(INLINE)
    .filter((part) => part !== '')
    .map((part) => {
      if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
        return { type: 'bold', text: part.slice(2, -2) };
      }
      if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
        return { type: 'italic', text: part.slice(1, -1) };
      }
      return { type: 'text', text: part };
    });
}

export type BlockKind = 'paragraph' | 'bullet' | 'numbered' | 'checklist' | 'blank';
export type NoteItem = { text: string; checked?: boolean };
export type NoteBlock = { kind: BlockKind; items: NoteItem[] };

function lineToItem(line: string): { kind: BlockKind; item: NoteItem } {
  const checkbox = line.match(CHECKBOX);
  if (checkbox)
    return {
      kind: 'checklist',
      item: { text: checkbox[2], checked: checkbox[1].toLowerCase() === 'x' },
    };
  const numbered = line.match(NUMBERED);
  if (numbered) return { kind: 'numbered', item: { text: numbered[2] } };
  const bullet = line.match(BULLET);
  if (bullet) return { kind: 'bullet', item: { text: bullet[1] } };
  return { kind: 'paragraph', item: { text: line } };
}

/** Consecutive lines of one kind become one block; a blank line is a block of its own. */
export function parseNote(value: string): NoteBlock[] {
  const blocks: NoteBlock[] = [];
  let open: NoteBlock | null = null;
  for (const line of String(value ?? '').split('\n')) {
    if (!line.trim()) {
      if (open) blocks.push(open);
      open = null;
      blocks.push({ kind: 'blank', items: [] });
      continue;
    }
    const { kind, item } = lineToItem(line);
    if (open && open.kind === kind) {
      open.items.push(item);
      continue;
    }
    if (open) blocks.push(open);
    open = { kind, items: [item] };
  }
  if (open) blocks.push(open);
  return blocks;
}

/** Flips the nth checkbox in the note's text. */
export function toggleChecklistItem(value: string, target: number): string {
  let seen = -1;
  return String(value ?? '')
    .split('\n')
    .map((line) => {
      const match = line.match(/^(\s*-\s\[)( |x|X)(\]\s+.*)$/);
      if (!match) return line;
      seen += 1;
      if (seen !== target) return line;
      return `${match[1]}${match[2].toLowerCase() === 'x' ? ' ' : 'x'}${match[3]}`;
    })
    .join('\n');
}

// --- Formatting a selection --------------------------------------------------

export type Selection = { start: number; end: number };
export type FormatAction = 'bold' | 'italic' | 'bullet' | 'numbered' | 'checklist';

const LINE_PREFIX = /^(\s*)(- \[[ xX]\] |[-*] |\d+\. )?/;

/**
 * The web's toolbar, applied to plain text: bold and italic wrap the
 * selection (or unwrap it), and the list buttons turn the selected lines into
 * that list, or back into plain lines when they already are one.
 */
export function applyFormat(
  text: string,
  selection: Selection,
  action: FormatAction
): { text: string; selection: Selection } {
  const { start, end } = selection;

  if (action === 'bold' || action === 'italic') {
    const mark = action === 'bold' ? '**' : '*';
    const before = text.slice(0, start);
    const chosen = text.slice(start, end);
    const after = text.slice(end);
    if (before.endsWith(mark) && after.startsWith(mark)) {
      return {
        text: before.slice(0, -mark.length) + chosen + after.slice(mark.length),
        selection: { start: start - mark.length, end: end - mark.length },
      };
    }
    return {
      text: before + mark + chosen + mark + after,
      selection: { start: start + mark.length, end: end + mark.length },
    };
  }

  const lineStart = text.lastIndexOf('\n', start - 1) + 1;
  const nextBreak = text.indexOf('\n', Math.max(end, start));
  const lineEnd = nextBreak === -1 ? text.length : nextBreak;
  const lines = text.slice(lineStart, lineEnd).split('\n');
  const prefixFor = (index: number) =>
    action === 'bullet' ? '- ' : action === 'numbered' ? `${index + 1}. ` : '- [ ] ';
  const isAlready = lines.every((line) =>
    action === 'checklist'
      ? CHECKBOX.test(line)
      : action === 'numbered'
        ? NUMBERED.test(line)
        : BULLET.test(line) && !CHECKBOX.test(line)
  );
  const nextLines = lines.map((line, index) => {
    const [, indent] = line.match(LINE_PREFIX) ?? ['', ''];
    const content = line.replace(LINE_PREFIX, '');
    return isAlready ? `${indent}${content}` : `${indent}${prefixFor(index)}${content}`;
  });
  const replaced = nextLines.join('\n');
  const nextText = text.slice(0, lineStart) + replaced + text.slice(lineEnd);
  const caret = lineStart + replaced.length;
  return { text: nextText, selection: { start: caret, end: caret } };
}
