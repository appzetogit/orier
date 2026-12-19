// iOS push needs GoogleService-Info.plist + static frameworks; until then keep Firebase out of the iOS build.
const androidOnly = { platforms: { ios: null } };

module.exports = {
  dependencies: {
    '@react-native-firebase/app': androidOnly,
    '@react-native-firebase/auth': androidOnly,
    '@react-native-firebase/messaging': androidOnly,
  },
};
