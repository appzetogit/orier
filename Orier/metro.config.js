const { getDefaultConfig, mergeConfig } = require('@react-native/metro-config');

/**
 * Metro configuration
 * https://reactnative.dev/docs/metro
 *
 * @type {import('@react-native/metro-config').MetroConfig}
 */
// Skip native/build folders: without Watchman, Windows watches every folder and times out.
const config = {
  resolver: {
    blockList: [
      /[\\/]__tests__[\\/].*/,
      /[\\/]android[\\/](build|app[\\/]build|\.gradle|\.cxx)[\\/].*/,
      /node_modules[\\/].*[\\/](android|ios)[\\/].*/,
    ],
  },
};

module.exports = mergeConfig(getDefaultConfig(__dirname), config);
