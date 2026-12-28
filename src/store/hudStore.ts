import { create } from 'zustand';
import type { UserStatus } from '../types/avatar';

export type DrawerTab = 'team' | 'chat';
export type EmoteHubTab = 'emotes' | 'soundboard';

interface HudState {
  drawerOpen: boolean;
  drawerTab: DrawerTab;
  quickChatOpen: boolean;
  commandOpen: boolean;
  helpOpen: boolean;
  zenMode: boolean;
  emoteWheelOpen: boolean;
  emoteTab: EmoteHubTab;
  soundboardCooldownUntil: number;
  statusFilter: UserStatus | null;
  searchQuery: string;

  setDrawerOpen: (open: boolean) => void;
  openDrawer: (tab: DrawerTab) => void;
  toggleDrawer: () => void;
  setDrawerTab: (tab: DrawerTab) => void;

  setQuickChatOpen: (open: boolean) => void;
  toggleQuickChat: () => void;

  setCommandOpen: (open: boolean) => void;
  toggleCommand: () => void;

  setHelpOpen: (open: boolean) => void;
  toggleHelp: () => void;

  setZenMode: (zen: boolean) => void;
  toggleZenMode: () => void;

  setEmoteWheelOpen: (open: boolean) => void;
  toggleEmoteWheel: () => void;
  setEmoteTab: (tab: EmoteHubTab) => void;
  setSoundboardCooldownUntil: (until: number) => void;

  setStatusFilter: (status: UserStatus | null) => void;
  setSearchQuery: (query: string) => void;
  clearTeamFilters: () => void;

  closeTransientOverlays: () => void;
  resetHud: () => void;
}

const initialState = {
  drawerOpen: false,
  drawerTab: 'team' as DrawerTab,
  quickChatOpen: false,
  commandOpen: false,
  helpOpen: false,
  zenMode: false,
  emoteWheelOpen: false,
  emoteTab: 'emotes' as EmoteHubTab,
  soundboardCooldownUntil: 0,
  statusFilter: null as UserStatus | null,
  searchQuery: '',
};

export const useHudStore = create<HudState>((set) => ({
  ...initialState,

  setDrawerOpen: (open) => set({ drawerOpen: open }),
  openDrawer: (tab) =>
    set({
      drawerOpen: true,
      drawerTab: tab,
      zenMode: false,
    }),
  toggleDrawer: () =>
    set((s) => ({
      drawerOpen: !s.drawerOpen,
      zenMode: false,
    })),
  setDrawerTab: (tab) => set({ drawerTab: tab }),

  setQuickChatOpen: (open) =>
    set((s) => ({
      quickChatOpen: open,
      emoteWheelOpen: open ? false : s.emoteWheelOpen,
      zenMode: open ? false : s.zenMode,
    })),
  toggleQuickChat: () =>
    set((s) => {
      const next = !s.quickChatOpen;
      return {
        quickChatOpen: next,
        emoteWheelOpen: next ? false : s.emoteWheelOpen,
        zenMode: next ? false : s.zenMode,
      };
    }),

  setCommandOpen: (open) =>
    set((s) => ({
      commandOpen: open,
      emoteWheelOpen: open ? false : s.emoteWheelOpen,
      quickChatOpen: open ? false : s.quickChatOpen,
      helpOpen: open ? false : s.helpOpen,
    })),
  toggleCommand: () =>
    set((s) => {
      const next = !s.commandOpen;
      return {
        commandOpen: next,
        emoteWheelOpen: next ? false : s.emoteWheelOpen,
        quickChatOpen: next ? false : s.quickChatOpen,
        helpOpen: next ? false : s.helpOpen,
      };
    }),

  setHelpOpen: (open) =>
    set((s) => ({
      helpOpen: open,
      commandOpen: open ? false : s.commandOpen,
      emoteWheelOpen: open ? false : s.emoteWheelOpen,
    })),
  toggleHelp: () =>
    set((s) => {
      const next = !s.helpOpen;
      return {
        helpOpen: next,
        commandOpen: next ? false : s.commandOpen,
        emoteWheelOpen: next ? false : s.emoteWheelOpen,
      };
    }),

  setZenMode: (zen) =>
    set((s) => ({
      zenMode: zen,
      drawerOpen: zen ? false : s.drawerOpen,
      quickChatOpen: zen ? false : s.quickChatOpen,
      emoteWheelOpen: zen ? false : s.emoteWheelOpen,
    })),
  toggleZenMode: () =>
    set((s) => {
      const next = !s.zenMode;
      return {
        zenMode: next,
        drawerOpen: next ? false : s.drawerOpen,
        quickChatOpen: next ? false : s.quickChatOpen,
        emoteWheelOpen: next ? false : s.emoteWheelOpen,
      };
    }),

  setEmoteWheelOpen: (open) =>
    set((s) => ({
      emoteWheelOpen: open,
      quickChatOpen: open ? false : s.quickChatOpen,
      zenMode: open ? false : s.zenMode,
    })),
  toggleEmoteWheel: () =>
    set((s) => {
      const next = !s.emoteWheelOpen;
      return {
        emoteWheelOpen: next,
        quickChatOpen: next ? false : s.quickChatOpen,
        zenMode: next ? false : s.zenMode,
      };
    }),

  setEmoteTab: (tab) => set({ emoteTab: tab }),
  setSoundboardCooldownUntil: (until) => set({ soundboardCooldownUntil: until }),

  setStatusFilter: (status) => set({ statusFilter: status }),
  setSearchQuery: (query) => set({ searchQuery: query }),
  clearTeamFilters: () => set({ statusFilter: null, searchQuery: '' }),

  closeTransientOverlays: () =>
    set({
      quickChatOpen: false,
      emoteWheelOpen: false,
      commandOpen: false,
      helpOpen: false,
    }),

  resetHud: () => set(initialState),
}));
