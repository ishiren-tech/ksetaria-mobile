/*
 * The avatar's data model and palettes, from ksetaria-web's
 * engines/avatar/avatarModel.js and palette.js: pure functions that read and
 * change an avatar against a catalog.
 *
 * An avatar:
 *   { version: 1, parts: { faceShape: 'face-1', makeup: ['blush'] }, colors: { skin: '#ffe0cd' } }
 * A part holds one option id, or a list of them when the part is `multiple`.
 */

export const AVATAR_FORMAT_VERSION = 1;

export type Avatar = {
  version: number;
  parts: Record<string, string | string[] | null>;
  colors: Record<string, string>;
};

export type PaletteEntry = string | { value: string; label: string };
export type PaletteColor = { label: string; palette: readonly PaletteEntry[]; default?: string };

export type AvatarOption = { id: string; label: string; sprites: Record<string, number> };
export type AvatarPart = {
  label: string;
  color?: string;
  spriteBase?: string;
  shade?: number | readonly [number, number, number];
  multiple?: boolean;
  max?: number;
  default?: string | string[];
  options: readonly AvatarOption[];
};

export type AvatarLayer = {
  part: string;
  slot?: string;
  group?: string;
  color?: string;
  spriteBase?: string;
  shade?: number | readonly [number, number, number];
  darkest?: number;
  tint?: boolean;
  motion?: 'blink';
  motionOrigin?: readonly [number, number];
};

export type AvatarStage = {
  id: string;
  label: string;
  part?: string;
  parts?: readonly string[];
  color?: string;
  colors?: readonly string[];
  thumbnailFraming?: string;
};

export type AvatarCatalog = {
  canvas: { size: number; framings: Record<string, readonly [number, number, number, number]> };
  colors: Record<string, PaletteColor>;
  parts: Record<string, AvatarPart>;
  groups: readonly { id: string; motion?: 'breathe'; motionOrigin?: readonly [number, number] }[];
  layers: readonly AvatarLayer[];
  stages: readonly AvatarStage[];
  editor: { thumbnailFraming: string };
};

const HEX_COLOR = /^#[0-9a-f]{6}$/i;

export function toPaletteEntry(entry: PaletteEntry) {
  if (typeof entry === 'string') return { value: entry.toLowerCase(), label: entry.toLowerCase() };
  return { value: entry.value.toLowerCase(), label: entry.label };
}

export function getPalette(catalog: AvatarCatalog, colorKey: string) {
  return (catalog.colors[colorKey]?.palette ?? []).map(toPaletteEntry);
}

/** The palette entry a stored colour names, or a plain one for any other hex. */
export function getColorEntry(catalog: AvatarCatalog, colorKey: string, value: unknown) {
  const wanted = String(value ?? '').toLowerCase();
  const entry = getPalette(catalog, colorKey).find((item) => item.value === wanted);
  if (entry) return entry;
  return HEX_COLOR.test(wanted) ? { value: wanted, label: wanted } : null;
}

export function getPart(catalog: AvatarCatalog, partId: string) {
  return catalog.parts[partId] ?? null;
}

export function getOption(catalog: AvatarCatalog, partId: string, optionId: unknown) {
  return getPart(catalog, partId)?.options.find((option) => option.id === optionId) ?? null;
}

function partDefault(part: AvatarPart) {
  if (part.multiple) return Array.isArray(part.default) ? [...part.default] : [];
  return (part.default as string | undefined) ?? part.options[0]?.id ?? null;
}

export function createDefaultAvatar(catalog: AvatarCatalog): Avatar {
  return {
    version: AVATAR_FORMAT_VERSION,
    parts: Object.fromEntries(
      Object.entries(catalog.parts).map(([partId, part]) => [partId, partDefault(part)])
    ),
    colors: Object.fromEntries(
      Object.entries(catalog.colors).map(([key, color]) => [
        key,
        color.default ?? toPaletteEntry(color.palette[0]).value,
      ])
    ),
  };
}

/** Every part and colour valid: anything missing, retired or malformed takes its default. */
export function normalizeAvatar(catalog: AvatarCatalog, avatar: unknown): Avatar {
  const source = (avatar && typeof avatar === 'object' ? avatar : {}) as Partial<Avatar>;
  const parts = source.parts && typeof source.parts === 'object' ? source.parts : {};
  const colors = source.colors && typeof source.colors === 'object' ? source.colors : {};
  const normalized = createDefaultAvatar(catalog);

  for (const [partId, part] of Object.entries(catalog.parts)) {
    const value = parts[partId];
    if (part.multiple) {
      if (Array.isArray(value)) {
        normalized.parts[partId] = [...new Set(value)]
          .filter((id) => getOption(catalog, partId, id))
          .slice(0, part.max ?? Infinity);
      }
    } else if (getOption(catalog, partId, value)) {
      normalized.parts[partId] = value as string;
    }
  }
  for (const colorKey of Object.keys(catalog.colors)) {
    const entry = getColorEntry(catalog, colorKey, colors[colorKey]);
    if (entry) normalized.colors[colorKey] = entry.value;
  }
  return normalized;
}

/** Whether a profile has a saved avatar: the API sends null until there is one. */
export function hasAvatar(avatar: unknown): avatar is Avatar {
  return Boolean(avatar && typeof avatar === 'object' && (avatar as Partial<Avatar>).parts);
}

export function getSelectedIds(avatar: Avatar, partId: string): string[] {
  const value = avatar.parts[partId];
  if (Array.isArray(value)) return value;
  return value == null ? [] : [value];
}

export function isOptionSelected(avatar: Avatar, partId: string, optionId: string) {
  return getSelectedIds(avatar, partId).includes(optionId);
}

/** A `multiple` part with `max: 1` holds one option or none: another swaps in. */
function swapsChoice(part: AvatarPart | null) {
  return Boolean(part?.multiple && part.max === 1);
}

export function isPartFull(catalog: AvatarCatalog, avatar: Avatar, partId: string) {
  const part = getPart(catalog, partId);
  return Boolean(
    part?.multiple &&
    !swapsChoice(part) &&
    part.max != null &&
    getSelectedIds(avatar, partId).length >= part.max
  );
}

/** Chooses an option; on a `multiple` part it puts it on, or takes it off if it is on. */
export function selectOption(
  catalog: AvatarCatalog,
  avatar: Avatar,
  partId: string,
  optionId: string
): Avatar {
  const part = getPart(catalog, partId);
  if (!part || !getOption(catalog, partId, optionId)) return avatar;
  if (!part.multiple) {
    return avatar.parts[partId] === optionId
      ? avatar
      : { ...avatar, parts: { ...avatar.parts, [partId]: optionId } };
  }
  const current = getSelectedIds(avatar, partId);
  if (current.includes(optionId)) {
    return {
      ...avatar,
      parts: { ...avatar.parts, [partId]: current.filter((id) => id !== optionId) },
    };
  }
  if (swapsChoice(part)) return { ...avatar, parts: { ...avatar.parts, [partId]: [optionId] } };
  if (isPartFull(catalog, avatar, partId)) return avatar;
  return { ...avatar, parts: { ...avatar.parts, [partId]: [...current, optionId] } };
}

/** Takes every option of a `multiple` part off (the editor's None card). */
export function clearPart(catalog: AvatarCatalog, avatar: Avatar, partId: string): Avatar {
  const part = getPart(catalog, partId);
  if (!part?.multiple || !getSelectedIds(avatar, partId).length) return avatar;
  return { ...avatar, parts: { ...avatar.parts, [partId]: [] } };
}

/** The avatar as it would look with the option on, for its thumbnail. */
export function previewOption(
  catalog: AvatarCatalog,
  avatar: Avatar,
  partId: string,
  optionId: string
): Avatar {
  const part = getPart(catalog, partId);
  if (swapsChoice(part)) return { ...avatar, parts: { ...avatar.parts, [partId]: [optionId] } };
  if (part?.multiple) {
    return isOptionSelected(avatar, partId, optionId)
      ? avatar
      : {
          ...avatar,
          parts: { ...avatar.parts, [partId]: [...getSelectedIds(avatar, partId), optionId] },
        };
  }
  return selectOption(catalog, avatar, partId, optionId);
}

export function setColor(avatar: Avatar, colorKey: string, value: string): Avatar {
  return avatar.colors[colorKey] === value
    ? avatar
    : { ...avatar, colors: { ...avatar.colors, [colorKey]: value } };
}
