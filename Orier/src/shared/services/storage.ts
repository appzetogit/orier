import { createMMKV } from 'react-native-mmkv';

// Single shared MMKV instance for every persisted store in the app.
// The encryption key protects the file from casual reads on rooted devices.
// ponytail: constant key is fine while MMKV only caches the profile (tokens live in the Keychain);
// move the key into the Keychain if a secret is ever stored here.
export const appStorage = createMMKV({
  id: 'clubhouse-storage',
  encryptionKey: 'clubhouse-9f4c1a7e-local-key',
});

// Adapter so Zustand's persist middleware can talk to MMKV
export const zustandStorage = {
  setItem: (name: string, value: string) => appStorage.set(name, value),
  getItem: (name: string) => appStorage.getString(name) ?? null,
  removeItem: (name: string) => appStorage.remove(name),
};
