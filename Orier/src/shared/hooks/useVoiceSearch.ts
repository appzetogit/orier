import { useCallback, useEffect, useState } from 'react';
import {
  DeviceEventEmitter,
  NativeModules,
  PermissionsAndroid,
  Platform,
} from 'react-native';
import { infoDialog, permissionDialog } from '@components/DialogHost';

// Native Android SpeechRecognizer wrapper: android/app/src/main/java/com/clubhouse/VoiceModule.kt
const Voice:
  | { startListening: () => void; stopListening: () => void }
  | undefined = NativeModules.VoiceModule;

// android.speech.SpeechRecognizer error codes we treat as "didn't hear anything"
const SILENT_ERRORS = [6 /* SPEECH_TIMEOUT */, 7 /* NO_MATCH */];

/**
 * Voice-to-text for search fields. Partial results stream into `onText`
 * while the user speaks; listening stops on the final result or an error.
 */
export const useVoiceSearch = (onText: (text: string) => void) => {
  const [listening, setListening] = useState(false);

  useEffect(() => {
    const subs = [
      DeviceEventEmitter.addListener('onSpeechPartial', (t: string) =>
        onText(t),
      ),
      DeviceEventEmitter.addListener('onSpeechResult', (t: string) => {
        if (t) onText(t);
        setListening(false);
      }),
      DeviceEventEmitter.addListener('onSpeechError', (msg: string) => {
        setListening(false);
        const code = Number(/(\d+)/.exec(msg)?.[1]);
        if (SILENT_ERRORS.includes(code)) {
          infoDialog({
            icon: 'microphone-question',
            title: "Didn't catch that",
            message: 'Tap the mic and try speaking again.',
          });
        } else {
          infoDialog({
            icon: 'microphone-off',
            title: 'Voice search failed',
            message: msg,
          });
        }
      }),
    ];
    return () => {
      subs.forEach(s => s.remove());
      Voice?.stopListening();
    };
  }, [onText]);

  const stop = useCallback(() => {
    Voice?.stopListening();
    setListening(false);
  }, []);

  const start = useCallback(async () => {
    if (Platform.OS !== 'android' || !Voice) {
      // ponytail: Android-only native module; add an iOS SFSpeechRecognizer module when iOS ships
      return infoDialog({
        icon: 'microphone-off',
        title: 'Voice search unavailable',
        message: 'Voice search is not supported on this device yet.',
      });
    }
    const result = await PermissionsAndroid.request(
      PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
    );
    if (result !== PermissionsAndroid.RESULTS.GRANTED) {
      return permissionDialog(
        'Microphone permission needed',
        'Allow microphone access to search by voice.',
        result === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN,
      );
    }
    onText('');
    setListening(true);
    Voice.startListening();
  }, [onText]);

  return { listening, start, stop, toggle: listening ? stop : start };
};
