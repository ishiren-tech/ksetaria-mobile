'use dom';

// The website's rich note editor (ksetaria-web NoteRichEditor and
// NoteFormatToolbar), run in a web view: bold, italic, lists and checklists
// show as themselves while writing, with no markdown marks in the way. The
// note is still stored as markdown; this reads it in and writes it back out.

import { Outfit_400Regular, Outfit_700Bold, useFonts } from '@expo-google-fonts/outfit';
import { useDOMImperativeHandle, type DOMImperativeFactory, type DOMProps } from 'expo/dom';
import { useEffect, useRef, type Ref } from 'react';

import type { FormatAction } from '@/lib/notes';

import { htmlToMarkdown, markdownToHtml } from './noteHtml';

export type NoteEditorLook = {
  text: string;
  placeholder: string;
  accent: string;
  /** An unticked box's edge. */
  check: string;
  /** A ticked box, and its tick. */
  checkDone: string;
  checkTick: string;
  /** The keyboard and scrollbars follow it. */
  scheme: 'dark' | 'light';
  fontSize: number;
  lineHeight: number;
  /** Space around the text, inside the scrolling area. */
  padding: { top: number; right: number; bottom: number; left: number };
};

export type FormatState = Record<FormatAction, boolean>;

export interface NoteRichEditorHandle extends DOMImperativeFactory {
  focus(): void;
  blur(): void;
  format(...args: Parameters<DOMImperativeFactory[string]>): void;
}

const EMPTY_STATE: FormatState = {
  bold: false,
  italic: false,
  bullet: false,
  numbered: false,
  checklist: false,
};

// A little forgiveness round the checkbox, so a slightly-off tap still counts.
const CHECKBOX_HIT_SLOP_PX = 6;
// How many of its own changes the editor remembers while the app catches up.
const ECHO_MEMORY = 50;

/** An empty note still holds an empty paragraph for the caret to sit in, so
 *  CSS can't see it as :empty; the placeholder reads this mark instead. */
function markEmpty(element: HTMLElement, markdown: string) {
  element.dataset.empty = String(!markdown.trim());
}

/** Whether a tap at (x, y) lands on a checklist item's box, which is the
 *  item's ::before, so its place is read from that style. */
function isOnCheckbox(item: HTMLElement, x: number, y: number) {
  const rect = item.getBoundingClientRect();
  const box = window.getComputedStyle(item, '::before');
  const left = rect.left + (parseFloat(box.left) || 0);
  const top = rect.top + (parseFloat(box.top) || 0);
  const width = parseFloat(box.width) || 0;
  const height = parseFloat(box.height) || 0;
  return (
    x >= left - CHECKBOX_HIT_SLOP_PX &&
    x <= left + width + CHECKBOX_HIT_SLOP_PX &&
    y >= top - CHECKBOX_HIT_SLOP_PX &&
    y <= top + height + CHECKBOX_HIT_SLOP_PX
  );
}

/** The list the caret sits in, if any. */
function currentList(editor: HTMLElement) {
  const anchor = window.getSelection()?.anchorNode;
  if (!anchor || !editor.contains(anchor)) return null;
  const element =
    anchor.nodeType === Node.ELEMENT_NODE ? (anchor as Element) : anchor.parentElement;
  return (element?.closest('ul, ol') as HTMLElement | null) ?? null;
}

/** Checklists have no editing command, so the list is made with the browser's
 *  own and then relabelled, which keeps the selection handling native. */
function toggleChecklist(editor: HTMLElement) {
  const existing = currentList(editor);
  if (!existing) document.execCommand('insertUnorderedList');
  const list = existing ?? currentList(editor);
  if (!list) return;

  const isChecklist = list.classList.contains('note-rich__list--checklist');
  list.classList.toggle('note-rich__list--checklist', !isChecklist);
  list.classList.toggle('note-rich__list--bullet', isChecklist);
  list.classList.add('note-rich__list');

  for (const item of Array.from(list.children) as HTMLElement[]) {
    item.classList.toggle('note-rich__check', !isChecklist);
    if (isChecklist) {
      item.classList.remove('is-checked');
      delete item.dataset.checked;
    } else if (!item.dataset.checked) {
      item.dataset.checked = 'false';
    }
  }
}

/** A bare <ul>/<ol> from an editing command, or one Enter continued, gets the
 *  classes the styles and the markdown read. */
function normalizeLists(editor: HTMLElement) {
  for (const list of Array.from(editor.querySelectorAll<HTMLElement>('ul, ol'))) {
    list.classList.add('note-rich__list');
    if (list.classList.contains('note-rich__list--checklist')) {
      for (const item of Array.from(list.children) as HTMLElement[]) {
        item.classList.add('note-rich__check');
        if (!item.dataset.checked) item.dataset.checked = 'false';
      }
      continue;
    }
    list.classList.add(
      list.tagName === 'OL' ? 'note-rich__list--numbered' : 'note-rich__list--bullet'
    );
  }
}

/** The caret at the very end of the note, inside its last line. */
function caretToEnd(editor: HTMLElement) {
  let node: Node = editor;
  while (node.lastChild && node.lastChild.nodeName !== 'BR') node = node.lastChild;
  const range = document.createRange();
  if (node.nodeType === Node.TEXT_NODE) {
    range.setStart(node, node.nodeValue?.length ?? 0);
  } else {
    range.selectNodeContents(node);
    range.collapse(false);
  }
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}

const TICK = (color: string) =>
  `url("data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'><path d='M4 8.4l2.6 2.6L12 5.6' fill='none' stroke='${color}' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'/></svg>`
  )}")`;

function css(look: NoteEditorLook) {
  const { padding } = look;
  const box = 15;
  return `
html, body { margin: 0; padding: 0; height: 100%; background: transparent; overflow: hidden;
  color-scheme: ${look.scheme}; -webkit-text-size-adjust: 100%; -webkit-tap-highlight-color: transparent; }
.editor { position: fixed; top: 0; right: 0; bottom: 0; left: 0; box-sizing: border-box;
  overflow-y: auto; outline: none;
  padding: ${padding.top}px ${padding.right}px ${padding.bottom}px ${padding.left}px;
  color: ${look.text}; caret-color: ${look.accent};
  font-family: Outfit_400Regular, -apple-system, system-ui, sans-serif;
  font-size: ${look.fontSize}px; line-height: ${look.lineHeight}px;
  overflow-wrap: anywhere; -webkit-user-select: text; user-select: text; }
.editor::selection, .editor *::selection { background: ${look.accent}55; }
.editor p, .editor div { margin: 0; }
.editor strong, .editor b { font-family: Outfit_700Bold, -apple-system, system-ui, sans-serif; font-weight: 700; }
.editor em, .editor i { font-style: italic; }
.editor ul, .editor ol { margin: 0; padding-left: 1.3em; }
.editor ul { list-style: disc; }
.editor ol { list-style: decimal; }
.editor li + li { margin-top: 2px; }
.editor .note-rich__list--checklist { list-style: none; padding-left: 0; }
.editor .note-rich__check { position: relative; padding-left: ${box + 8}px; }
.editor .note-rich__check::before { content: ''; position: absolute; left: 1px;
  top: ${(look.lineHeight - box) / 2}px; width: ${box}px; height: ${box}px; box-sizing: border-box;
  border-radius: 4px; border: 1.5px solid ${look.check}; }
.editor .note-rich__check.is-checked { color: ${look.placeholder}; text-decoration: line-through; }
.editor .note-rich__check.is-checked::before { border-color: ${look.checkDone};
  background: ${look.checkDone} ${TICK(look.checkTick)} center / 13px no-repeat; }
.editor[data-empty='true']::before { content: attr(data-placeholder); position: absolute;
  top: ${padding.top}px; left: ${padding.left}px; color: ${look.placeholder}; pointer-events: none; }
`;
}

export default function NoteRichEditor({
  ref,
  encodedValue,
  placeholder,
  look,
  editable = true,
  autoFocus = false,
  startWith,
  onChange,
  onReady,
  onFormatState,
}: {
  ref?: Ref<NoteRichEditorHandle>;
  /** The note's markdown, URL-encoded (see NoteEditor). */
  encodedValue: string;
  placeholder?: string;
  look: NoteEditorLook;
  editable?: boolean;
  /** Focused (keyboard and all) as soon as it is up. */
  autoFocus?: boolean;
  /** A tool tapped before the editor was open, applied at the end once it is. */
  startWith?: FormatAction | null;
  onChange: (markdown: string) => void;
  /** The note is in and, with autoFocus, the caret placed. */
  onReady?: () => void;
  /** Which tools apply where the caret is, for the toolbar to show. */
  onFormatState?: (state: FormatState) => void;
  dom?: DOMProps;
}) {
  useFonts({ Outfit_400Regular, Outfit_700Bold });
  const value = decodeURIComponent(encodedValue);
  const root = useRef<HTMLDivElement>(null);
  // The values this editor sent out, so the app passing one back (which
  // arrives late, after more typing) is not taken as a new note to show.
  const sent = useRef<string[]>([]);
  const state = useRef(JSON.stringify(EMPTY_STATE));

  function seed(markdown: string) {
    const element = root.current;
    if (!element) return;
    element.innerHTML = markdownToHtml(markdown);
    markEmpty(element, markdown);
    sent.current = [markdown];
  }

  function emit() {
    const element = root.current;
    if (!element) return;
    normalizeLists(element);
    const markdown = htmlToMarkdown(element);
    markEmpty(element, markdown);
    sent.current = [...sent.current.slice(-ECHO_MEMORY), markdown];
    onChange(markdown);
  }

  function readState() {
    const element = root.current;
    const anchor = window.getSelection()?.anchorNode;
    let next = EMPTY_STATE;
    if (element && anchor && element.contains(anchor)) {
      const list = currentList(element);
      const isChecklist = Boolean(list?.classList.contains('note-rich__list--checklist'));
      next = {
        bold: document.queryCommandState('bold'),
        italic: document.queryCommandState('italic'),
        bullet: list?.tagName === 'UL' && !isChecklist,
        numbered: list?.tagName === 'OL',
        checklist: isChecklist,
      };
    }
    const key = JSON.stringify(next);
    if (key === state.current) return;
    state.current = key;
    onFormatState?.(next);
  }

  function focus() {
    const element = root.current;
    if (!element) return;
    const anchor = window.getSelection()?.anchorNode;
    element.focus();
    if (!anchor || !element.contains(anchor)) caretToEnd(element);
  }

  function format(action: FormatAction) {
    const element = root.current;
    if (!element || !editable) return;
    focus();
    if (action === 'bold') document.execCommand('bold');
    else if (action === 'italic') document.execCommand('italic');
    else if (action === 'bullet') document.execCommand('insertUnorderedList');
    else if (action === 'numbered') document.execCommand('insertOrderedList');
    else toggleChecklist(element);
    emit();
    readState();
  }

  useDOMImperativeHandle(
    ref ?? null,
    () => ({
      focus,
      blur: () => root.current?.blur(),
      format: (action) => format(action as FormatAction),
    }),
    [editable]
  );

  // Seeded once; after that the DOM leads and reports out, since writing
  // innerHTML while someone types would throw the caret away.
  useEffect(() => {
    document.execCommand('defaultParagraphSeparator', false, 'p');
    seed(value);
    if (autoFocus) {
      focus();
      if (startWith) format(startWith);
    }
    document.addEventListener('selectionchange', readState);
    onReady?.();
    return () => document.removeEventListener('selectionchange', readState);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A value from outside (the note saved and cleared) still has to show.
  useEffect(() => {
    const at = sent.current.lastIndexOf(value);
    if (at >= 0) {
      sent.current = sent.current.slice(at);
      return;
    }
    seed(value);
  }, [value]);

  /** Pasted content comes as whatever the source used; as plain text it stays
   *  within the shapes the markdown can carry. */
  function paste(event: React.ClipboardEvent) {
    event.preventDefault();
    document.execCommand('insertText', false, event.clipboardData.getData('text/plain'));
  }

  /** Only a tap on the box ticks it; a tap on the words just places the caret. */
  function click(event: React.MouseEvent) {
    const item = (event.target as Element).closest?.('.note-rich__check') as HTMLElement | null;
    if (!item || !isOnCheckbox(item, event.clientX, event.clientY)) return;
    const checked = item.dataset.checked !== 'true';
    item.dataset.checked = String(checked);
    item.classList.toggle('is-checked', checked);
    emit();
  }

  return (
    <>
      <style>{css(look)}</style>
      <div
        ref={root}
        className="editor"
        contentEditable={editable}
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-label={placeholder}
        data-placeholder={placeholder}
        autoCorrect="on"
        autoCapitalize="sentences"
        spellCheck
        onInput={emit}
        onPaste={paste}
        onClick={click}
      />
    </>
  );
}
