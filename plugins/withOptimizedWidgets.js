// @ts-check
/*
 * Builds the widgets (expo-widgets' ExpoWidgetsTarget) optimised in Release.
 *
 * expo-widgets 58.0.34 gives the extension SWIFT_OPTIMIZATION_LEVEL "-Onone" in
 * both configurations, and Xcode then packages it like a debug build. iOS allows
 * a widget little processor time and memory, so a release one shouldn't waste it.
 *
 * List it before "expo-widgets" in app.json: Xcode project changes from plugins
 * listed earlier run later, so the extension target exists by then.
 */
const { withXcodeProject } = require('expo/config-plugins');

const TARGET = 'ExpoWidgetsTarget';

/** @type {import('expo/config-plugins').ConfigPlugin} */
module.exports = (config) =>
  withXcodeProject(config, (config) => {
    const objects = config.modResults.hash.project.objects;
    const target = Object.values(objects.PBXNativeTarget).find((item) => item?.name === TARGET);
    if (!target) {
      throw new Error(
        `withOptimizedWidgets: no ${TARGET} target. List this plugin before "expo-widgets" in app.json.`
      );
    }
    const list = objects.XCConfigurationList[target.buildConfigurationList];
    for (const { value } of list.buildConfigurations) {
      const configuration = objects.XCBuildConfiguration[value];
      if (configuration.name !== 'Release') continue;
      configuration.buildSettings.SWIFT_OPTIMIZATION_LEVEL = '"-O"';
      configuration.buildSettings.SWIFT_COMPILATION_MODE = 'wholemodule';
      configuration.buildSettings.ENABLE_DEBUG_DYLIB = 'NO';
    }
    return config;
  });
