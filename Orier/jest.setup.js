/* eslint-env jest */

// In-memory stand-in for MMKV so persisted Zustand stores work under Jest
jest.mock('react-native-mmkv', () => {
  class MMKVMock {
    constructor() {
      this.store = new Map();
    }
    set(key, value) {
      this.store.set(key, value);
    }
    getString(key) {
      const value = this.store.get(key);
      return typeof value === 'string' ? value : undefined;
    }
    getBoolean(key) {
      const value = this.store.get(key);
      return typeof value === 'boolean' ? value : undefined;
    }
    getNumber(key) {
      const value = this.store.get(key);
      return typeof value === 'number' ? value : undefined;
    }
    contains(key) {
      return this.store.has(key);
    }
    remove(key) {
      this.store.delete(key);
    }
    delete(key) {
      this.store.delete(key);
    }
    clearAll() {
      this.store.clear();
    }
  }
  return {
    MMKV: MMKVMock,
    createMMKV: () => new MMKVMock(),
  };
});
