import { create } from 'zustand';

/** Transient UI flags shared across navigators (not persisted). */
interface UiState {
  /** Hide the bottom tab bar, e.g. while the room chat is open. */
  tabBarHidden: boolean;
  setTabBarHidden: (hidden: boolean) => void;
}

export const useUiStore = create<UiState>(set => ({
  tabBarHidden: false,
  setTabBarHidden: tabBarHidden => set({ tabBarHidden }),
}));
