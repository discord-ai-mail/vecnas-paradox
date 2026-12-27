import { LogOut, Music, VolumeX } from 'lucide-react';
import type { AppView } from '../types/event';

interface TopBarProps {
  currentView: AppView;
  onNavigate: (view: AppView) => void;
  audioEnabled: boolean;
  onToggleAudio: () => void;
  hasActiveSession: boolean;
  onParticipantLogout: () => void;
}

export function TopBar({
  currentView,
  onNavigate,
  audioEnabled,
  onToggleAudio,
  hasActiveSession,
  onParticipantLogout,
}: TopBarProps) {
  const isStaffView = currentView === 'admin';

  // Strictly isolate participant navigation from staff/admin/projector dashboards
  const navItems: Array<{ view: AppView; label: string }> = isStaffView
    ? [
        { view: 'admin', label: 'Command Center' },
        { view: 'projector', label: 'Projector' },
      ]
    : hasActiveSession
      ? [
          { view: 'portal', label: 'Check-In' },
          { view: 'arena', label: 'Arena' },
        ]
      : [{ view: 'portal', label: 'Check-In' }];

  return (
    <header className="sticky top-0 z-30 border-b border-white/10 bg-[#050508]/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        {/* Zone 1: Single-line Brand Wordmark */}
        <button
          type="button"
          onClick={() => onNavigate(isStaffView ? 'admin' : 'portal')}
          className="cursor-pointer whitespace-nowrap shrink-0 font-display text-lg font-bold tracking-tight text-[#F8FAFC] transition-colors hover:text-[#00F0FF]"
        >
          Vecna&apos;s Paradox
          {isStaffView && (
            <span className="ml-2 font-mono text-[11px] font-medium uppercase tracking-wider text-[#E71D36]">
              Staff
            </span>
          )}
        </button>

        {/* Zone 2: Clean role-isolated navigation links */}
        <nav className="flex items-center gap-4 overflow-x-auto sm:gap-7" aria-label="Primary">
          {navItems.map((item) => {
            const active = currentView === item.view;
            return (
              <button
                key={item.view}
                type="button"
                onClick={() => onNavigate(item.view)}
                className={`relative cursor-pointer whitespace-nowrap shrink-0 py-1.5 text-sm font-medium transition-colors ${
                  active ? 'text-[#F8FAFC]' : 'text-[#94A3B8] hover:text-[#F8FAFC]'
                }`}
              >
                {item.label}
                {active && (
                  <span className="absolute inset-x-0 -bottom-[1px] h-[2px] bg-[#E71D36]" />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Music toggle + Participant Log Out when signed in */}
        <div className="flex items-center gap-2 shrink-0">
          {!isStaffView && hasActiveSession && (
            <button
              type="button"
              onClick={onParticipantLogout}
              className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/15 bg-[#0A101A] px-3 py-2 text-xs font-medium text-[#CBD5E1] transition-colors hover:border-[#E71D36]/50 hover:text-[#E71D36]"
              title="Log out of your current session (your progress stays saved)"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Log Out</span>
            </button>
          )}
          <button
            type="button"
            onClick={onToggleAudio}
            className={`inline-flex cursor-pointer items-center gap-2 whitespace-nowrap rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors ${
              audioEnabled
                ? 'border-[#00F0FF]/60 bg-[#00F0FF]/15 text-[#00F0FF]'
                : 'border-[#E71D36]/50 bg-[#0A101A] text-[#F8FAFC] hover:border-[#00F0FF]/60 hover:text-[#00F0FF]'
            }`}
            aria-pressed={audioEnabled}
            title={audioEnabled ? 'Mute event soundtrack & SFX' : 'Enable event soundtrack & SFX'}
          >
            {audioEnabled ? <Music className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
            <span className="hidden sm:inline">{audioEnabled ? 'Music On' : 'Play Music'}</span>
          </button>
        </div>
      </div>
    </header>
  );
}
