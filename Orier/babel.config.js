module.exports = {
  presets: ['module:@react-native/babel-preset'],
  plugins: [
    [
      'module-resolver',
      {
        root: ['./src'],
        extensions: ['.ios.js', '.android.js', '.js', '.ts', '.tsx', '.json'],
        alias: {
          '@components': './src/shared/components',
          '@hooks': './src/shared/hooks',
          '@services': './src/shared/services',
          '@utils': './src/shared/utils',
          '@shared': './src/shared',
          '@features': './src/features',
          '@theme': './src/theme',
          '@navigation': './src/navigation',
        },
      },
    ],
    'react-native-worklets/plugin',
  ],
};

