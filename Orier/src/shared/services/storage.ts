import { NativeModules } from 'react-native';
import { createMMKV } from 'react-native-mmkv';

// Single shared MMKV instance for every persisted store in the app (profile cache, theme, settings flags).
// Its key is random per install and kept by the Android Keystore (StorageKeyModule.kt), so it is not in the APK.
// No secrets here either way: the session token lives in the Keychain (apiClient.ts).
// ponytail: iOS has no such native key yet, so there the file is not encrypted (iOS Data Protection still encrypts it
// at rest); give it a Keychain-backed key before iOS ships.
const key: string | undefined = NativeModules.StorageKey?.getConstants().key;

export const appStorage = createMMKV(
  key ? { id: 'orier-storage', encryptionKey: key, encryptionType: 'AES-256' } : { id: 'orier-storage' },
);

// Adapter so Zustand's persist middleware can talk to MMKV
export const zustandStorage = {
  setItem: (name: string, value: string) => appStorage.set(name, value),
  getItem: (name: string) => appStorage.getString(name) ?? null,
  removeItem: (name: string) => appStorage.remove(name),
};
