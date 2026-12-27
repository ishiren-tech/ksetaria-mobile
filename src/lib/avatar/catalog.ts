import type { AvatarCatalog, PaletteEntry } from './model';

/*
 * Ksetaria's avatar catalog, from ksetaria-web's data/avatarCatalog.js (keep
 * the two in step): every part, option and colour an avatar can have, the
 * order they are drawn in, and the creator's stages. Option ids are permanent,
 * as saved avatars point at them.
 *
 * The sprites are in assets/avatar/free, all on one square canvas so they
 * stack without positioning; the app ships them at 640px (the web's are
 * 1024px). Positions are in the 120-unit canvas the figure is drawn on.
 *
 * Left out: the web's gaze (layers turning toward a nearby cursor), as there
 * is no cursor on a phone; without one the web draws the figure the same way.
 */

const CANVAS_SIZE = 120;

const SKIN_BASE = '#ffe0cd';
const HAIR_BASE = '#646464';
const EYEBROW_BASE = '#616161';
const IRIS_BASE = '#818181';
// The eye lines fade from near-black to this grey; the chosen colour lands
// here and the top is drawn a deep shade of it rather than black.
const EYE_LINE_BASE = '#818181';
const EYE_LINE_DARKEST = 0.45;
const MOUTH_BASE = '#dda380';

const HAIR_COLORS: PaletteEntry[] = [
  { value: '#3a3633', label: 'Black' },
  { value: '#4a2f1f', label: 'Dark Brown' },
  { value: '#9a5b2c', label: 'Brown' },
  { value: '#f0cf52', label: 'Blond' },
  { value: '#e8e2d6', label: 'White' },
  { value: '#c0392b', label: 'Red' },
  { value: '#ea92b7', label: 'Pink' },
  { value: '#9b80cf', label: 'Purple' },
  { value: '#6390cb', label: 'Blue' },
  { value: '#62a374', label: 'Green' },
];

// Lashes are thin, so they get a lighter black, and no Dark Brown.
const EYELASH_COLORS: PaletteEntry[] = HAIR_COLORS.filter(
  (color) => typeof color !== 'string' && color.label !== 'Dark Brown'
).map((color) =>
  typeof color !== 'string' && color.label === 'Black' ? { ...color, value: '#5a5660' } : color
);

/** The middle of the eyes, for the blink. */
const EYES_CENTRE = [60, 76.5] as const;

const PUPILS = require('../../../assets/avatar/free/eyes/pupils_1.png');

export const AVATAR_CATALOG: AvatarCatalog = {
  canvas: {
    size: CANVAS_SIZE,
    // [x, y, width, height] in canvas units.
    framings: {
      full: [0, 0, CANVAS_SIZE, CANVAS_SIZE],
      // A bust, hair tip to the shoulders: the creator's option cards.
      head: [-2.6, 6, 125.2, 114],
      // The same bust in a square, for the round profile picture.
      portrait: [3, 6, 114, 114],
      // A strip across the eyes, for the eye shape cards.
      eyes: [26, 61, 68, 27],
    },
  },

  colors: {
    skin: { label: 'Skin Colour', palette: [SKIN_BASE, '#f6c3a2', '#c67c58', '#9c573a'] },
    eyelash: { label: 'Eyelash Colour', palette: EYELASH_COLORS },
    pupil: {
      label: 'Pupil Colour',
      palette: [
        { value: '#56535e', label: 'Black' },
        { value: '#8a5a34', label: 'Brown' },
        { value: '#9aa3ad', label: 'Gray' },
        { value: '#c0392b', label: 'Red' },
        { value: '#e67e22', label: 'Orange' },
        { value: '#e8679f', label: 'Pink' },
        { value: '#8a7bbd', label: 'Purple' },
        { value: '#4b8ec7', label: 'Blue' },
        { value: '#3f8a5b', label: 'Green' },
      ],
    },
    eyebrow: { label: 'Eyebrow Colour', palette: HAIR_COLORS },
    hair: { label: 'Hair Colour', palette: HAIR_COLORS },
  },

  parts: {
    // Each face comes with its own head, ears, neck and shoulders (`body`).
    faceShape: {
      label: 'Face Shape',
      color: 'skin',
      spriteBase: SKIN_BASE,
      options: [
        {
          id: 'face-1',
          label: 'Soft',
          sprites: {
            body: require('../../../assets/avatar/free/faceAndBody/body_1.png'),
            main: require('../../../assets/avatar/free/faceAndBody/face_1.png'),
          },
        },
        {
          id: 'face-2',
          label: 'Round',
          sprites: {
            body: require('../../../assets/avatar/free/faceAndBody/body_2.png'),
            main: require('../../../assets/avatar/free/faceAndBody/face_2.png'),
          },
        },
        {
          id: 'face-3',
          label: 'Oval',
          sprites: {
            body: require('../../../assets/avatar/free/faceAndBody/body_3.png'),
            main: require('../../../assets/avatar/free/faceAndBody/face_3.png'),
          },
        },
      ],
    },
    // Open eyes: an iris (in the pupil colour) under lines and lashes (in the
    // eyelash colour). Closed eyes are one line, on a layer that never blinks.
    eyes: {
      label: 'Eye Shape',
      color: 'pupil',
      spriteBase: IRIS_BASE,
      options: [
        {
          id: 'eyes-1',
          label: 'Bright',
          sprites: { iris: PUPILS, main: require('../../../assets/avatar/free/eyes/eyes_1.png') },
        },
        {
          id: 'eyes-2',
          label: 'Lashy',
          sprites: { iris: PUPILS, main: require('../../../assets/avatar/free/eyes/eyes_2.png') },
        },
        {
          id: 'eyes-3',
          label: 'Round',
          sprites: { iris: PUPILS, main: require('../../../assets/avatar/free/eyes/eyes_3.png') },
        },
        {
          id: 'eyes-4',
          label: 'Wide',
          sprites: { iris: PUPILS, main: require('../../../assets/avatar/free/eyes/eyes_4.png') },
        },
        {
          id: 'eyes-5',
          label: 'Sharp',
          sprites: { iris: PUPILS, main: require('../../../assets/avatar/free/eyes/eyes_5.png') },
        },
        {
          id: 'eyes-6',
          label: 'Fierce',
          sprites: { iris: PUPILS, main: require('../../../assets/avatar/free/eyes/eyes_6.png') },
        },
        {
          id: 'eyes-7',
          label: 'Calm',
          sprites: { closed: require('../../../assets/avatar/free/eyes/eyes_7.png') },
        },
        {
          id: 'eyes-8',
          label: 'Sleepy',
          sprites: { closed: require('../../../assets/avatar/free/eyes/eyes_8.png') },
        },
      ],
    },
    eyebrows: {
      label: 'Eyebrow Shape',
      color: 'eyebrow',
      spriteBase: EYEBROW_BASE,
      // A little darker than hair of the same colour.
      shade: 0.8,
      options: [
        {
          id: 'eyebrows-1',
          label: 'Soft',
          sprites: { main: require('../../../assets/avatar/free/eyebrows/eyebrows_1.png') },
        },
        {
          id: 'eyebrows-2',
          label: 'Low',
          sprites: { main: require('../../../assets/avatar/free/eyebrows/eyebrows_2.png') },
        },
        {
          id: 'eyebrows-3',
          label: 'Arched',
          sprites: { main: require('../../../assets/avatar/free/eyebrows/eyebrows_3.png') },
        },
        {
          id: 'eyebrows-4',
          label: 'Thin',
          sprites: { main: require('../../../assets/avatar/free/eyebrows/eyebrows_4.png') },
        },
        {
          id: 'eyebrows-5',
          label: 'Bold',
          sprites: { main: require('../../../assets/avatar/free/eyebrows/eyebrows_5.png') },
        },
        {
          id: 'eyebrows-6',
          label: 'Flat',
          sprites: { main: require('../../../assets/avatar/free/eyebrows/eyebrows_6.png') },
        },
        {
          id: 'eyebrows-7',
          label: 'Raised',
          sprites: { main: require('../../../assets/avatar/free/eyebrows/eyebrows_7.png') },
        },
      ],
    },
    // The fringe and top of the head, in front of the face.
    hair: {
      label: 'Front',
      color: 'hair',
      spriteBase: HAIR_BASE,
      options: [
        {
          id: 'hair-1',
          label: 'Tousled',
          sprites: { main: require('../../../assets/avatar/free/hair/hair_1.png') },
        },
        {
          id: 'hair-2',
          label: 'Bob',
          sprites: { main: require('../../../assets/avatar/free/hair/hair_2.png') },
        },
        {
          id: 'hair-3',
          label: 'Swept',
          sprites: { main: require('../../../assets/avatar/free/hair/hair_3.png') },
        },
        {
          id: 'hair-4',
          label: 'Fringe',
          sprites: { main: require('../../../assets/avatar/free/hair/hair_4.png') },
        },
        {
          id: 'hair-5',
          label: 'Cropped',
          sprites: { main: require('../../../assets/avatar/free/hair/hair_5.png') },
        },
        { id: 'none', label: 'None', sprites: {} },
      ],
    },
    // The hair behind the head, chosen apart from the front. None to start.
    backHair: {
      label: 'Back',
      color: 'hair',
      spriteBase: HAIR_BASE,
      default: 'none',
      options: [
        {
          id: 'back-hair-1',
          label: 'Straight',
          sprites: { main: require('../../../assets/avatar/free/hair/back_hair_1.png') },
        },
        {
          id: 'back-hair-2',
          label: 'Long',
          sprites: { main: require('../../../assets/avatar/free/hair/back_hair_2.png') },
        },
        {
          id: 'back-hair-3',
          label: 'Shaggy',
          sprites: { main: require('../../../assets/avatar/free/hair/back_hair_3.png') },
        },
        {
          id: 'back-hair-4',
          label: 'Curl',
          sprites: { main: require('../../../assets/avatar/free/hair/back_hair_4.png') },
        },
        { id: 'none', label: 'None', sprites: {} },
      ],
    },
    // A darker, slightly redder tone of the chosen skin.
    mouth: {
      label: 'Mouth',
      color: 'skin',
      spriteBase: MOUTH_BASE,
      shade: [0.72, 0.52, 0.48],
      options: [
        {
          id: 'mouth-1',
          label: 'Smile',
          sprites: { main: require('../../../assets/avatar/free/mouth/mouth_1.png') },
        },
        {
          id: 'mouth-2',
          label: 'Grin',
          sprites: { main: require('../../../assets/avatar/free/mouth/mouth_2.png') },
        },
        {
          id: 'mouth-3',
          label: 'Small',
          sprites: { main: require('../../../assets/avatar/free/mouth/mouth_3.png') },
        },
        {
          id: 'mouth-4',
          label: 'Open',
          sprites: { main: require('../../../assets/avatar/free/mouth/mouth_4.png') },
        },
        {
          id: 'mouth-5',
          label: 'Wide',
          sprites: { main: require('../../../assets/avatar/free/mouth/mouth_5.png') },
        },
        {
          id: 'mouth-6',
          label: 'Line',
          sprites: { main: require('../../../assets/avatar/free/mouth/mouth_6.png') },
        },
      ],
    },
    // One at a time, or none, each in its own colours.
    makeup: {
      label: 'Makeup',
      multiple: true,
      max: 1,
      options: [
        {
          id: 'blush',
          label: 'Blush',
          sprites: { main: require('../../../assets/avatar/free/makeup/makeup_1.png') },
        },
        {
          id: 'freckles',
          label: 'Freckles',
          sprites: { main: require('../../../assets/avatar/free/makeup/makeup_2.png') },
        },
        {
          id: 'cheek-marks',
          label: 'Cheek Marks',
          sprites: { main: require('../../../assets/avatar/free/makeup/makeup_3.png') },
        },
        {
          id: 'nose-highlight',
          label: 'Nose Highlight',
          sprites: { main: require('../../../assets/avatar/free/makeup/makeup_4.png') },
        },
        {
          id: 'mole-right',
          label: 'Mole (Right)',
          sprites: { main: require('../../../assets/avatar/free/makeup/makeup_5.png') },
        },
        {
          id: 'mole-left',
          label: 'Mole (Left)',
          sprites: { main: require('../../../assets/avatar/free/makeup/makeup_6.png') },
        },
      ],
    },
    // What the avatar wears once it is made: every avatar starts in the default
    // wear, those saved before there were outfits included. It has no stage in
    // the creator, and shows only where the figure is drawn `dressed`.
    outfit: {
      label: 'Outfit',
      options: [
        {
          id: 'default-wear',
          label: 'Default Wear',
          sprites: { main: require('../../../assets/avatar/free/outfit/default_wear.png') },
        },
      ],
    },
    // One at a time, or none: glasses and the gem on the face, the headband on
    // the hair, earrings on the ears.
    accessories: {
      label: 'Accessories',
      multiple: true,
      max: 1,
      options: [
        {
          id: 'sunglasses',
          label: 'Sunglasses',
          sprites: { main: require('../../../assets/avatar/free/accessory/access_1.png') },
        },
        {
          id: 'glasses',
          label: 'Glasses',
          sprites: { main: require('../../../assets/avatar/free/accessory/access_2.png') },
        },
        {
          id: 'earrings',
          label: 'Earrings',
          sprites: { ears: require('../../../assets/avatar/free/accessory/access_3.png') },
        },
        {
          id: 'headband',
          label: 'Headband',
          sprites: { band: require('../../../assets/avatar/free/accessory/access_4.png') },
        },
        {
          id: 'forehead-gem',
          label: 'Forehead Gem',
          sprites: { main: require('../../../assets/avatar/free/accessory/access_5.png') },
        },
      ],
    },
  },

  // The whole figure breathes, rising a touch from its bottom edge.
  groups: [{ id: 'figure', motion: 'breathe', motionOrigin: [60, CANVAS_SIZE] }],

  // Back to front. `slot` picks which of an option's sprites a layer shows
  // (default `main`); a layer can take another colour than its part's.
  layers: [
    { part: 'backHair', group: 'figure' },
    { part: 'faceShape', slot: 'body', group: 'figure' },
    { part: 'outfit', group: 'figure' },
    { part: 'faceShape', group: 'figure' },
    { part: 'makeup', group: 'figure' },
    { part: 'eyes', slot: 'iris', group: 'figure', motion: 'blink', motionOrigin: EYES_CENTRE },
    {
      part: 'eyes',
      group: 'figure',
      color: 'eyelash',
      spriteBase: EYE_LINE_BASE,
      darkest: EYE_LINE_DARKEST,
      motion: 'blink',
      motionOrigin: EYES_CENTRE,
    },
    {
      part: 'eyes',
      slot: 'closed',
      group: 'figure',
      color: 'eyelash',
      spriteBase: EYE_LINE_BASE,
      darkest: EYE_LINE_DARKEST,
    },
    { part: 'mouth', group: 'figure' },
    { part: 'hair', group: 'figure' },
    { part: 'eyebrows', group: 'figure' },
    { part: 'accessories', slot: 'ears', group: 'figure' },
    { part: 'accessories', slot: 'band', group: 'figure' },
    { part: 'accessories', group: 'figure' },
  ],

  // The creator's tabs, in order.
  stages: [
    { id: 'face', label: 'Face', part: 'faceShape', color: 'skin' },
    { id: 'hair', label: 'Hair', parts: ['hair', 'backHair'], color: 'hair' },
    {
      id: 'eyes',
      label: 'Eyes',
      part: 'eyes',
      colors: ['eyelash', 'pupil'],
      thumbnailFraming: 'eyes',
    },
    { id: 'eyebrows', label: 'Eyebrows', part: 'eyebrows', color: 'eyebrow' },
    { id: 'mouth', label: 'Mouth', part: 'mouth' },
    { id: 'makeup', label: 'Makeup', part: 'makeup' },
    { id: 'accessories', label: 'Accessories', part: 'accessories' },
  ],

  editor: { thumbnailFraming: 'head' },
};

export const AVATAR_CREATOR_COPY = {
  title: 'Design Your Avatar',
  intro: 'Every adventurer in Ksetaria has a unique look.',
  back: 'Back',
  next: 'Next',
  save: 'Save',
  saving: 'Saving...',
  saveError: 'Unable to save your avatar right now. Please try again.',
  confirmTitle: 'Your avatar is ready!',
  confirmText: "Here's how you'll appear throughout Ksetaria.",
  confirmBack: 'Keep editing',
  confirmSave: 'Save',
  noneOption: 'None',
};
