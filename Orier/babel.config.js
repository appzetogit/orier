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
    // .env → import { LOCAL_API_URL } from '@env'; a missing key fails the build
    ['module:react-native-dotenv', { allowUndefined: false }],
    'react-native-worklets/plugin',
  ],
};

