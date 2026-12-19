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
import { startDiagnostics } from './src/shared/services/diagnostics';
import { listenForRoomLinks } from './src/navigation/roomLinks';

startDiagnostics(); // crash + device reports for the admin's App diagnosis page
registerGlobals(); // WebRTC for room audio
listenForRoomLinks(); // a tapped orier.app/room/… opens that room
// Runs while you're in a room (RoomAudioService.kt starts and ends it): without a task, React Native stops all timers the moment
// another screen is in front (background, a phone call), LiveKit's pings stop with them and the audio drops on the way back
AppRegistry.registerHeadlessTask('RoomAlive', () => () => new Promise(() => {}));
AppRegistry.registerComponent(appName, () => App);
