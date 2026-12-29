import React, { useEffect, useRef } from 'react';
import * as Tooltip from '@radix-ui/react-tooltip';
import { AnimatePresence, domAnimation, LazyMotion, m, MotionConfig } from 'motion/react';
import { Toaster } from 'sonner';
import { useHudStore } from '../../store/hudStore';
import type { AvatarConfig, EmoteId, UserStatus } from '../../types/avatar';
import { isAdminRole, type ConnectionStatus, type UserProfile } from '../../types/backend';
import type { KrustyKashConfig } from '../../types/krustyKash';
import type { FloorLevel, LightingMode, OfficeLayout } from '../../types/office';
import type { ChatMessage, DuelInvitePayload, GolfRoomAnnouncePayload, PresenceState } from '../../types/realtime';
import type { MemeSoundId } from '../../types/soundboard';
import { IconChat, IconEye } from '../PixelIcons';
import { AmbientPill } from './AmbientPill';
import { CommandPalette } from './CommandPalette';
import { ControlsHelpModal } from './ControlsHelpModal';
import { CoreActionDock } from './CoreActionDock';
import { EmoteSoundboardHub } from './EmoteSoundboardHub';
import { FloatingDrawer } from './FloatingDrawer';
import { FpsChatOverlay } from './FpsChatOverlay';
import { GlobalTimePill } from './GlobalTimePill';
import { KrustyKashPill } from './KrustyKashPill';
import { NotificationRail } from './NotificationRail';
import { PlayerStatusPill } from './PlayerStatusPill';
import { PresenceCluster } from './PresenceCluster';

interface OutgoingDuelState {
  duelId: string;
  targetId: string;
  targetName: string;
  targetAvatar: AvatarConfig;
}

interface HudShellProps {
  profile: UserProfile;
  localPresence: PresenceState;
  peers: PresenceState[];
  layout: OfficeLayout;
  lighting: LightingMode;
  lightingOverride: LightingMode | null;
  muted: boolean;
  jukeboxPlaying: boolean;
  unreadChat: number;
  onClearUnreadChat: () => void;
  chatMessages: ChatMessage[];
  hasClaimedDesk: boolean;
  adminEditMode: boolean;
  connectionStatus: ConnectionStatus;
  mode: 'demo' | 'supabase';
  hasUnseenChangelog: boolean;
  krustyKashConfig: KrustyKashConfig;
  outgoingDuel: OutgoingDuelState | null;
  incomingDuel: DuelInvitePayload | null;
  activeDuelOpen: boolean;
  openGolfRooms: GolfRoomAnnouncePayload[];
  featuredGolfRoom: GolfRoomAnnouncePayload | null;
  activeGolfOpen: boolean;

  onChangeStatus: (status: UserStatus) => void;
  onChangeCustomStatus: (text: string) => void;
  onTriggerEmote: (emote: EmoteId) => void;
  onTriggerSoundboard: (soundId: MemeSoundId) => void;
  onSendChat: (text: string) => void;
  onDeleteChat: (messageId: string) => void;
  onFocusPlayer: (player: PresenceState) => void;
  onFocusSpot: (wx: number, wy: number) => void;
  onChallengePlayer: (player: PresenceState) => void;
  onCancelOutgoingDuel: () => void;
  onAcceptDuel: (invite: DuelInvitePayload) => void;
  onDeclineDuel: (invite: DuelInvitePayload) => void;
  onOpenAvatarEditor: () => void;
  onOpenDeskEditor: () => void;
  onOpenActivity: (kind: 'whiteboard' | 'jukebox' | 'ping_pong' | 'dartboard' | 'golf') => void;
  onJoinGolfRoom: (room: GolfRoomAnnouncePayload) => void;
  onDismissGolfRoom: (roomId: string) => void;
  onToggleAdminEditor: () => void;
  onOpenRoleManager: () => void;
  onOpenKrustyKashConfig: () => void;
  onOpenChangelog: () => void;
  onRespawn: () => void;
  onSetLightingOverride: (mode: LightingMode | null) => void;
  onToggleMute: () => void;
  onToggleViewMode: () => void;
  onFitOffice: () => void;
  onRecenter: () => void;
  onToggleDemoRole?: () => void;
  onGoToFloor?: (floor: FloorLevel) => void;
  onSignOut: () => void;
  onReconnect: () => void;
}

export const HudShell: React.FC<HudShellProps> = ({
  profile,
  localPresence,
  peers,
  layout,
  lighting,
  lightingOverride,
  muted,
  jukeboxPlaying,
  unreadChat,
  onClearUnreadChat,
  chatMessages,
  hasClaimedDesk,
  adminEditMode,
  connectionStatus,
  mode,
  hasUnseenChangelog,
  krustyKashConfig,
  outgoingDuel,
  incomingDuel,
  activeDuelOpen,
  openGolfRooms,
  featuredGolfRoom,
  activeGolfOpen,
  onChangeStatus,
  onChangeCustomStatus,
  onTriggerEmote,
  onTriggerSoundboard,
  onSendChat,
  onDeleteChat,
  onFocusPlayer,
  onFocusSpot,
  onChallengePlayer,
  onCancelOutgoingDuel,
  onAcceptDuel,
  onDeclineDuel,
  onOpenAvatarEditor,
  onOpenDeskEditor,
  onOpenActivity,
  onJoinGolfRoom,
  onDismissGolfRoom,
  onToggleAdminEditor,
  onOpenRoleManager,
  onOpenKrustyKashConfig,
  onOpenChangelog,
  onRespawn,
  onSetLightingOverride,
  onToggleMute,
  onToggleViewMode,
  onFitOffice,
  onRecenter,
  onToggleDemoRole,
  onGoToFloor,
  onSignOut,
  onReconnect,
}) => {
  const drawerOpen = useHudStore((s) => s.drawerOpen);
  const drawerTab = useHudStore((s) => s.drawerTab);
  const quickChatOpen = useHudStore((s) => s.quickChatOpen);
  const commandOpen = useHudStore((s) => s.commandOpen);
  const helpOpen = useHudStore((s) => s.helpOpen);
  const zenMode = useHudStore((s) => s.zenMode);
  const emoteWheelOpen = useHudStore((s) => s.emoteWheelOpen);

  const openDrawer = useHudStore((s) => s.openDrawer);
  const setDrawerOpen = useHudStore((s) => s.setDrawerOpen);
  const toggleDrawer = useHudStore((s) => s.toggleDrawer);
  const setDrawerTab = useHudStore((s) => s.setDrawerTab);
  const setQuickChatOpen = useHudStore((s) => s.setQuickChatOpen);
  const toggleQuickChat = useHudStore((s) => s.toggleQuickChat);
  const setCommandOpen = useHudStore((s) => s.setCommandOpen);
  const toggleCommand = useHudStore((s) => s.toggleCommand);
  const setHelpOpen = useHudStore((s) => s.setHelpOpen);
  const toggleHelp = useHudStore((s) => s.toggleHelp);
  const setZenMode = useHudStore((s) => s.setZenMode);
  const toggleZenMode = useHudStore((s) => s.toggleZenMode);
  const setEmoteWheelOpen = useHudStore((s) => s.setEmoteWheelOpen);
  const toggleEmoteWheel = useHudStore((s) => s.toggleEmoteWheel);

  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const isTypingTarget = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        const st = useHudStore.getState();
        if (st.quickChatOpen) {
          e.preventDefault();
          e.stopPropagation();
          setQuickChatOpen(false);
          return;
        }
        if (st.emoteWheelOpen) {
          setEmoteWheelOpen(false);
          return;
        }
      }

      if (isTypingTarget(e.target)) return;

      const isInteractiveTarget = (target: EventTarget | null) => {
        if (!(target instanceof HTMLElement)) return false;
        const tag = target.tagName;
        if (tag === 'BUTTON' || tag === 'A') return true;
        return Boolean(
          target.closest('button, a, [role="button"], [role="option"], [cmdk-input]')
        );
      };

      if (activeGolfOpen) {
        if (
          !e.metaKey &&
          !e.ctrlKey &&
          !e.altKey &&
          e.key.toLowerCase() === 't' &&
          !isInteractiveTarget(e.target)
        ) {
          e.preventDefault();
          e.stopPropagation();
          try {
            document.exitPointerLock?.();
          } catch {
            /* ignore */
          }
          setQuickChatOpen(true);
          onClearUnreadChat();
        }
        return;
      }

      if (activeDuelOpen) {
        if (
          !e.metaKey &&
          !e.ctrlKey &&
          !e.altKey &&
          e.key === 'Enter' &&
          !isInteractiveTarget(e.target)
        ) {
          e.preventDefault();
          e.stopPropagation();
          try {
            document.exitPointerLock?.();
          } catch {
            /* ignore */
          }
          setQuickChatOpen(true);
          onClearUnreadChat();
        }
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        if (adminEditMode) return;
        e.preventDefault();
        toggleCommand();
        return;
      }

      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === 'Enter') {
        const st = useHudStore.getState();
        if (!st.commandOpen && !isInteractiveTarget(e.target)) {
          e.preventDefault();
          setQuickChatOpen(true);
          onClearUnreadChat();
        }
        return;
      }

      if (adminEditMode) return;
      if (document.querySelector('[data-hud-modal="true"]')) return;

      if (e.key === 'Tab') {
        e.preventDefault();
        toggleEmoteWheel();
        return;
      }

      if (e.key === '?') {
        e.preventDefault();
        toggleHelp();
        return;
      }

      if (e.key === '/') {
        e.preventDefault();
        toggleCommand();
        return;
      }

      const lower = e.key.toLowerCase();
      if (lower === 'h') {
        e.preventDefault();
        toggleZenMode();
        return;
      }

      if (lower === 't') {
        e.preventDefault();
        const st = useHudStore.getState();
        if (st.drawerOpen && st.drawerTab === 'team') {
          setDrawerOpen(false);
        } else {
          openDrawer('team');
        }
        return;
      }

      if (lower === 'c') {
        e.preventDefault();
        const st = useHudStore.getState();
        if (st.drawerOpen && st.drawerTab === 'chat') {
          setDrawerOpen(false);
        } else {
          openDrawer('chat');
          onClearUnreadChat();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeDuelOpen,
    activeGolfOpen,
    adminEditMode,
    onClearUnreadChat,
    openDrawer,
    setDrawerOpen,
    setEmoteWheelOpen,
    setQuickChatOpen,
    toggleCommand,
    toggleEmoteWheel,
    toggleHelp,
    toggleZenMode,
  ]);

  if (adminEditMode || activeDuelOpen || activeGolfOpen) {
    const chatShortcutLabel = activeGolfOpen ? 'T' : 'Enter';
    const chatPillPos = adminEditMode
      ? 'fixed bottom-4 left-1/2 -translate-x-1/2 z-[65]'
      : 'fixed left-4 top-1/2 -translate-y-1/2 z-[65]';
    return (
      <LazyMotion features={domAnimation}>
        <MotionConfig reducedMotion="user">
          <button
            type="button"
            onClick={() => {
              try {
                document.exitPointerLock?.();
              } catch {
                /* ignore */
              }
              if (!quickChatOpen) onClearUnreadChat();
              toggleQuickChat();
            }}
            aria-label={`Chat (${chatShortcutLabel})`}
            aria-pressed={quickChatOpen}
            className={`${chatPillPos} hud-glass hud-focus-ring h-9 px-3 rounded-xl flex items-center gap-1.5 text-[12px] font-semibold cursor-pointer transition ${
              quickChatOpen
                ? 'bg-[var(--hud-accent)] text-[var(--hud-accent-ink)]'
                : 'text-white hover:border-[var(--hud-border-strong)]'
            }`}
          >
            <IconChat className="w-4 h-4 shrink-0" />
            <span>Chat</span>
            <span
              className={`font-mono text-[8px] leading-none px-1 py-0.5 rounded border ${
                quickChatOpen
                  ? 'bg-black/15 border-black/25 text-[var(--hud-accent-ink)]'
                  : 'bg-white/[0.08] border-white/15 text-slate-300'
              }`}
              aria-hidden="true"
            >
              {chatShortcutLabel}
            </span>
            {unreadChat > 0 && !quickChatOpen && (
              <span
                className="font-pixel text-[9px] font-bold px-1.5 py-0.5 rounded-md leading-none"
                style={{
                  backgroundColor: 'var(--hud-accent)',
                  color: 'var(--hud-accent-ink)',
                }}
              >
                {unreadChat > 99 ? '99+' : unreadChat}
              </span>
            )}
          </button>

          <FpsChatOverlay
            open={quickChatOpen}
            chatMessages={chatMessages}
            localUserId={profile.id}
            showLogButton={false}
            onSendChat={onSendChat}
            onClose={() => setQuickChatOpen(false)}
          />

          <Toaster
            position="bottom-center"
            offset={{ bottom: 20 }}
            theme="dark"
            toastOptions={{
              className: 'hud-glass-strong !text-slate-100 !rounded-xl !text-xs !border-[var(--hud-border-strong)]',
            }}
          />
        </MotionConfig>
      </LazyMotion>
    );
  }

  return (
    <LazyMotion features={domAnimation}>
      <MotionConfig reducedMotion="user">
        <Tooltip.Provider delayDuration={240}>
          {/* Dynamic Top-Center Alert Rail (always active, even in Zen Mode) */}
          <NotificationRail
            mode={mode}
            connectionStatus={connectionStatus}
            onReconnect={onReconnect}
            outgoingDuel={outgoingDuel}
            onCancelOutgoingDuel={onCancelOutgoingDuel}
            incomingDuel={incomingDuel}
            onAcceptDuel={onAcceptDuel}
            onDeclineDuel={onDeclineDuel}
            featuredGolfRoom={featuredGolfRoom}
            onJoinGolfRoom={onJoinGolfRoom}
            onDismissGolfRoom={onDismissGolfRoom}
          />

          <AnimatePresence mode="wait">
            {zenMode ? (
              <m.div
                key="zen-pill"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 12 }}
                transition={{ duration: 0.18 }}
                className="fixed bottom-4 left-1/2 -translate-x-1/2 z-30"
              >
                <button
                  type="button"
                  onClick={() => setZenMode(false)}
                  className="hud-glass hud-focus-ring rounded-xl px-4 py-2.5 flex items-center gap-2 text-[13px] font-semibold text-slate-100 hover:border-[var(--hud-accent)] cursor-pointer transition"
                >
                  <IconEye className="w-4 h-4 text-[var(--hud-accent)]" />
                  <span>Show HUD</span>
                  <span className="hud-kbd">H</span>
                  {unreadChat > 0 && (
                    <span
                      className="w-2.5 h-2.5 rounded-full"
                      style={{ backgroundColor: 'var(--hud-accent)' }}
                      aria-label={`${unreadChat} unread messages`}
                    />
                  )}
                </button>
              </m.div>
            ) : (
              <m.div
                key="full-hud"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.16 }}
              >
                {/* Top-Left: Live Pixel Avatar Status Pill + Global 30-min Clock Pill + Krusty Kash */}
                <div className="fixed top-4 left-4 z-30 flex items-center gap-2.5 max-w-[calc(100vw-20rem)] flex-wrap">
                  <PlayerStatusPill
                    displayName={profile.displayName}
                    roleTitle={profile.roleTitle}
                    userRole={profile.role}
                    avatar={profile.avatar}
                    status={localPresence.status}
                    customStatus={localPresence.customStatus}
                    heldItem={localPresence.heldItem}
                    hasClaimedDesk={hasClaimedDesk}
                    onChangeStatus={onChangeStatus}
                    onChangeCustomStatus={onChangeCustomStatus}
                    onOpenAvatarEditor={onOpenAvatarEditor}
                    onOpenDeskEditor={onOpenDeskEditor}
                    onSignOut={onSignOut}
                  />
                  <GlobalTimePill
                    lightingOverride={lightingOverride}
                    onSetLightingOverride={onSetLightingOverride}
                  />
                  <KrustyKashPill
                    balance={profile.krustyKash}
                    config={krustyKashConfig}
                    canConfigure={isAdminRole(profile.role)}
                    onOpenConfig={onOpenKrustyKashConfig}
                  />
                </div>

                {/* Top-Right: Patch Notes + Shortcuts + Online Avatar Stack */}
                <PresenceCluster
                  peers={peers}
                  unreadChat={unreadChat}
                  drawerOpen={drawerOpen}
                  mode={mode}
                  connectionStatus={connectionStatus}
                  hasUnseenChangelog={hasUnseenChangelog}
                  helpOpen={helpOpen}
                  onToggleDrawer={() => {
                    const willOpen = !drawerOpen;
                    toggleDrawer();
                    if (willOpen && drawerTab === 'chat') onClearUnreadChat();
                  }}
                  onOpenChangelog={onOpenChangelog}
                  onToggleHelp={toggleHelp}
                />

                {/* Floating Right Team / Chat Slide-Over Drawer (no canvas reflow) */}
                <FloatingDrawer
                  open={drawerOpen}
                  activeTab={drawerTab}
                  unreadChat={unreadChat}
                  peers={peers}
                  localUserId={profile.id}
                  localUserRole={profile.role}
                  chatMessages={chatMessages}
                  mode={mode}
                  connectionStatus={connectionStatus}
                  searchInputRef={searchInputRef}
                  onChangeTab={(nextTab) => {
                    setDrawerTab(nextTab);
                    if (nextTab === 'chat') onClearUnreadChat();
                  }}
                  onClose={() => setDrawerOpen(false)}
                  onSendChat={onSendChat}
                  onDeleteChat={onDeleteChat}
                  onFocusPlayer={onFocusPlayer}
                  onChallengePlayer={onChallengePlayer}
                  onReconnect={onReconnect}
                />

                {/* Bottom-Left: Audio / Lo-fi / Zen / Demo Role */}
                <AmbientPill
                  jukeboxPlaying={jukeboxPlaying}
                  onOpenJukebox={() => onOpenActivity('jukebox')}
                  muted={muted}
                  onToggleMute={onToggleMute}
                  onEnterZenMode={() => setZenMode(true)}
                  demoMode={mode === 'demo'}
                  userRole={profile.role}
                  onToggleDemoRole={onToggleDemoRole}
                />

                {/* Creative Emotes & Live Meme Soundboard Hub */}
                <EmoteSoundboardHub
                  open={emoteWheelOpen}
                  onSelectEmote={onTriggerEmote}
                  onTriggerSoundboard={onTriggerSoundboard}
                  onClose={() => setEmoteWheelOpen(false)}
                />

                {/* Bottom-Center: Expanded High-Value Core Dock */}
                <CoreActionDock
                  quickChatOpen={quickChatOpen}
                  onToggleQuickChat={() => {
                    if (!quickChatOpen) onClearUnreadChat();
                    toggleQuickChat();
                  }}
                  onOpenChatHistory={() => {
                    openDrawer('chat');
                    onClearUnreadChat();
                  }}
                  unreadChat={unreadChat}
                  emoteWheelOpen={emoteWheelOpen}
                  onToggleEmoteWheel={toggleEmoteWheel}
                  onOpenCommand={() => setCommandOpen(true)}
                  userRole={profile.role}
                  hasClaimedDesk={hasClaimedDesk}
                  adminEditMode={adminEditMode}
                  onOpenAvatarEditor={onOpenAvatarEditor}
                  onOpenDeskEditor={onOpenDeskEditor}
                  onOpenGolf={() => onOpenActivity('golf')}
                  hasOpenGolfRoom={openGolfRooms.some((r) => r.status === 'lobby')}
                  onRespawn={onRespawn}
                  onToggleAdminEditor={onToggleAdminEditor}
                  onOpenRoleManager={onOpenRoleManager}
                  onOpenKrustyKashConfig={onOpenKrustyKashConfig}
                />
              </m.div>
            )}
          </AnimatePresence>

          {/* Command Palette (Cmd+K) */}
          <CommandPalette
            open={commandOpen}
            onOpenChange={setCommandOpen}
            peers={peers}
            layout={layout}
            userRole={profile.role}
            hasClaimedDesk={hasClaimedDesk}
            lighting={lighting}
            lightingOverride={lightingOverride}
            muted={muted}
            onFocusPlayer={onFocusPlayer}
            onFocusSpot={onFocusSpot}
            onOpenActivity={onOpenActivity}
            onChangeStatus={onChangeStatus}
            onTriggerEmote={onTriggerEmote}
            onTriggerSoundboard={onTriggerSoundboard}
            onOpenAvatarEditor={onOpenAvatarEditor}
            onOpenDeskEditor={onOpenDeskEditor}
            onRespawn={onRespawn}
            onSetLightingOverride={onSetLightingOverride}
            onToggleViewMode={onToggleViewMode}
            onFitOffice={onFitOffice}
            onRecenter={onRecenter}
            onToggleMute={onToggleMute}
            onToggleZenMode={toggleZenMode}
            onOpenChangelog={onOpenChangelog}
            onOpenHelp={() => setHelpOpen(true)}
            onToggleAdminEditor={onToggleAdminEditor}
            onOpenRoleManager={onOpenRoleManager}
            onOpenKrustyKashConfig={onOpenKrustyKashConfig}
            onGoToFloor={onGoToFloor}
          />

          {/* Controls & Shortcuts Modal (?) */}
          <ControlsHelpModal open={helpOpen} onOpenChange={setHelpOpen} />

          {/* Global Translucent FPS Chat Overlay (accessible above modals & Zen Mode) */}
          <FpsChatOverlay
            open={quickChatOpen}
            chatMessages={chatMessages}
            localUserId={profile.id}
            showLogButton={!zenMode}
            onSendChat={onSendChat}
            onClose={() => setQuickChatOpen(false)}
            onOpenChatHistory={() => {
              openDrawer('chat');
              onClearUnreadChat();
            }}
          />

          {/* Queued Frosted Glass Toasts */}
          <Toaster
            position="bottom-center"
            offset={{ bottom: 86 }}
            theme="dark"
            toastOptions={{
              className:
                'hud-glass-strong !text-slate-100 !rounded-xl !text-xs !border-[var(--hud-border-strong)] !py-2.5 !px-3.5',
            }}
          />
        </Tooltip.Provider>
      </MotionConfig>
    </LazyMotion>
  );
};
