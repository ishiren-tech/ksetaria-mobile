// @ts-check
/*
 * Gives the Home Screen widgets (expo-widgets' ExpoWidgetsTarget) their own
 * copy of the pixel font, so their layouts can use `font({ family })`, and the
 * familiar: her pictures, the fonts that animate her, and the `familiar`
 * modifier that draws her (widgetFamiliar.swift).
 *
 * A widget extension can't use the app's fonts: each font has to be inside the
 * extension and listed under UIAppFonts in the extension's own Info.plist.
 * This copies the files next to the extension's sources, adds them to its
 * Resources build phase, and lists them in its Info.plist.
 *
 * It also fixes the size of custom fonts in the widgets. iOS scales the fonts
 * @expo/ui makes to the iPhone's text size setting, and again when it draws the
 * widget, which `dynamicTypeSize` can't stop: text outgrew the space laid out for
 * it on iPhones with larger text. So the extension replaces the `font` modifier.
 *
 * List it before "expo-widgets" in app.json: Xcode project changes from plugins
 * listed earlier run later, so the extension target exists by then.
 */
const fs = require('fs');
const path = require('path');
const { withFinalizedMod, withXcodeProject } = require('expo/config-plugins');
const plist = require('@expo/plist').default;

const TARGET = 'ExpoWidgetsTarget';

/** Font files, from node_modules or this project: the PostScript names are the families. */
const FONTS = [
  // Pixelify Sans with a clearer 2 and 5 (scripts/make-digit-fonts.js).
  './assets/fonts/KsetariaPixel-Regular.ttf',
  './assets/fonts/KsetariaPixel-Bold.ttf',
  // The Today widget's clock: Press Start 2P with a clearer 8 (scripts/make-digit-fonts.js).
  './assets/fonts/KsetariaClock.ttf',
  // What shows and hides the familiar's poses (scripts/make-mask-font.js).
  './assets/fonts/KsetariaSwitch.ttf',
  './assets/fonts/KsetariaMask.ttf',
];

/** The familiar's pictures, a pixel of her art to a pixel. */
const PICTURES = [
  './assets/familiars/qurinoa/pixel/QurinoaOpen.png',
  './assets/familiars/qurinoa/pixel/QurinoaClosed.png',
];

const RESOURCES = [...FONTS, ...PICTURES];

/** Added to the extension's entry file after the fixed font: the familiar. */
const FAMILIAR = fs.readFileSync(path.join(__dirname, 'widgetFamiliar.swift'), 'utf8');

/** Added to the extension's entry file: `font({ family, size })` at exactly that size. */
const FIXED_FONT = `
internal import ExpoModulesCore
internal import ExpoUI

private struct FixedFontModifier: ViewModifier {
  let font: Font

  func body(content: Content) -> some View {
    content.font(font)
  }
}

private func registerFixedFont() {
  ViewModifierRegistry.register("font") { params, _, _ in
    let size = (params["size"] as? NSNumber).map { CGFloat(truncating: $0) } ?? 17
    let family = params["family"] as? String
    return FixedFontModifier(font: family.map { Font.custom($0, fixedSize: size) } ?? .system(size: size))
  }
}
`;

const fileName = (file) => path.basename(file);

/** @type {import('expo/config-plugins').ConfigPlugin} */
const withWidgetFontsInProject = (config) =>
  withXcodeProject(config, (config) => {
    const project = config.modResults;
    const objects = project.hash.project.objects;

    const targetUuid = Object.keys(objects.PBXNativeTarget).find(
      (key) => objects.PBXNativeTarget[key]?.name === TARGET
    );
    const groupUuid = Object.keys(objects.PBXGroup).find(
      (key) => objects.PBXGroup[key]?.name === TARGET || objects.PBXGroup[key]?.path === TARGET
    );
    if (!targetUuid || !groupUuid) {
      throw new Error(
        `withWidgetFonts: no ${TARGET} target. List this plugin before "expo-widgets" in app.json.`
      );
    }

    const target = objects.PBXNativeTarget[targetUuid];
    let phaseUuid = target.buildPhases
      .map(({ value }) => value)
      .find((uuid) => objects.PBXResourcesBuildPhase?.[uuid]);
    if (!phaseUuid) {
      phaseUuid = project.addBuildPhase(
        [],
        'PBXResourcesBuildPhase',
        'Resources',
        targetUuid,
        'app_extension',
        '""'
      ).uuid;
    }
    const phase = objects.PBXResourcesBuildPhase[phaseUuid];
    const group = objects.PBXGroup[groupUuid];

    for (const resource of RESOURCES) {
      const name = fileName(resource);
      if (group.children.some(({ comment }) => comment === name)) continue;

      const fileRefUuid = project.generateUuid();
      objects.PBXFileReference[fileRefUuid] = {
        isa: 'PBXFileReference',
        lastKnownFileType: 'file',
        name: `"${name}"`,
        path: `"${name}"`,
        sourceTree: '"<group>"',
      };
      objects.PBXFileReference[`${fileRefUuid}_comment`] = name;
      group.children.push({ value: fileRefUuid, comment: name });

      const buildFileUuid = project.generateUuid();
      objects.PBXBuildFile[buildFileUuid] = {
        isa: 'PBXBuildFile',
        fileRef: fileRefUuid,
        fileRef_comment: name,
      };
      objects.PBXBuildFile[`${buildFileUuid}_comment`] = `${name} in Resources`;
      phase.files.push({ value: buildFileUuid, comment: `${name} in Resources` });
    }
    return config;
  });

/** Runs last, after expo-widgets has written the extension's folder and Info.plist. */
/** @type {import('expo/config-plugins').ConfigPlugin} */
const withWidgetFontFiles = (config) =>
  withFinalizedMod(config, [
    'ios',
    async (config) => {
      const { projectRoot, platformProjectRoot } = config.modRequest;
      const targetDir = path.join(platformProjectRoot, TARGET);
      for (const resource of RESOURCES) {
        const source = require.resolve(resource, { paths: [projectRoot] });
        fs.copyFileSync(source, path.join(targetDir, fileName(resource)));
      }

      const infoPlistPath = path.join(targetDir, 'Info.plist');
      const info = plist.parse(fs.readFileSync(infoPlistPath, 'utf8'));
      info.UIAppFonts = FONTS.map(fileName);
      fs.writeFileSync(infoPlistPath, plist.build(info));

      const entryPath = path.join(targetDir, 'index.swift');
      const entry = fs.readFileSync(entryPath, 'utf8');
      if (!entry.includes('registerFixedFont')) {
        const bundle = /(struct \w+: WidgetBundle \{\n)/;
        if (!bundle.test(entry)) {
          throw new Error(
            `withWidgetFonts: no WidgetBundle in ${TARGET}/index.swift to add fonts to.`
          );
        }
        const started = entry.replace(bundle, '$1  init() {\n    registerFixedFont()\n    registerFamiliar()\n  }\n\n');
        fs.writeFileSync(entryPath, `${started}\n${FIXED_FONT}${FAMILIAR}`);
      }
      return config;
    },
  ]);

/** @type {import('expo/config-plugins').ConfigPlugin} */
module.exports = (config) => withWidgetFontFiles(withWidgetFontsInProject(config));
