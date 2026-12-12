/**
 * @format
 */

import './src/releaseConsole';
import 'react-native-gesture-handler';
import 'react-native-reanimated';
import { AppRegistry } from 'react-native';
import { registerGlobals } from '@livekit/react-native';
import App from './App';
import { name as appName } from './app.json';

registerGlobals(); // WebRTC for room audio
AppRegistry.registerComponent(appName, () => App);
