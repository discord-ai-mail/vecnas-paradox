import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  CalendarClock,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  RotateCcw,
} from 'lucide-react';
import type { EventRound } from '../types/event';
import { formatClock, formatScheduledTime } from '../lib/formatters';

interface RoundSchedulePanelProps {
  round: EventRound;
  nowMs: number;
  onSaveSchedule: (
    roundId: string,
    patch: Partial<EventRound>,
    incidentText?: string
  ) => Promise<void>;
  onNotice: (type: 'ok' | 'err', text: string) => void;
}

const DURATION_PRESETS_MIN = [15, 30, 45, 60, 90, 120];
const QUICK_START_OFFSETS_MIN = [
  { label: 'In 2m', minutes: 2 },
  { label: 'In 5m', minutes: 5 },
  { label: 'In 10m', minutes: 10 },
  { label: 'In 15m', minutes: 15 },
  { label: 'In 30m', minutes: 30 },
  { label: 'In 1h', minutes: 60 },
];
const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function toDateStr(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function parseDateStr(dateStr: string): Date | null {
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return null;
  const result = new Date(y, m - 1, d);
  return Number.isNaN(result.getTime()) ? null : result;
}

function formatReadableDate(dateStr: string, todayStr: string, tomorrowStr: string): string {
  if (dateStr === todayStr) {
    const d = parseDateStr(dateStr);
    return d
      ? `Today · ${d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`
      : 'Today';
  }
  if (dateStr === tomorrowStr) {
    const d = parseDateStr(dateStr);
    return d
      ? `Tomorrow · ${d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`
      : 'Tomorrow';
  }
  const d = parseDateStr(dateStr);
  if (!d) return 'Pick date';
  return d.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function getTodayDateStr(): string {
  return toDateStr(new Date());
}

function getTomorrowDateStr(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return toDateStr(d);
}

function dateToParts(iso: string | null): {
  hasStart: boolean;
  dateStr: string;
  hour12: number;
  minute: number;
  ampm: 'AM' | 'PM';
} {
  const fallback = new Date(Date.now() + 10 * 60 * 1000);
  fallback.setSeconds(0, 0);
  const d = iso ? new Date(iso) : fallback;
  const valid = !Number.isNaN(d.getTime()) ? d : fallback;
  const hrs24 = valid.getHours();
  return {
    hasStart: Boolean(iso && !Number.isNaN(new Date(iso).getTime())),
    dateStr: toDateStr(valid),
    hour12: hrs24 % 12 === 0 ? 12 : hrs24 % 12,
    minute: valid.getMinutes(),
    ampm: hrs24 >= 12 ? 'PM' : 'AM',
  };
}

function partsToDate(dateStr: string, hour12: number, minute: number, ampm: 'AM' | 'PM'): Date | null {
  if (!dateStr) return null;
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return null;
  let hrs24 = hour12 % 12;
  if (ampm === 'PM') hrs24 += 12;
  const result = new Date(y, m - 1, d, hrs24, minute, 0, 0);
  return Number.isNaN(result.getTime()) ? null : result;
}

interface PremiumCalendarPickerProps {
  value: string;
  todayStr: string;
  tomorrowStr: string;
  onChange: (nextDateStr: string) => void;
}

function PremiumCalendarPicker({
  value,
  todayStr,
  tomorrowStr,
  onChange,
}: PremiumCalendarPickerProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const selectedDate = useMemo(() => parseDateStr(value) ?? new Date(), [value]);
  const [viewYear, setViewYear] = useState(selectedDate.getFullYear());
  const [viewMonth, setViewMonth] = useState(selectedDate.getMonth());

  useEffect(() => {
    if (open) {
      setViewYear(selectedDate.getFullYear());
      setViewMonth(selectedDate.getMonth());
    }
  }, [open, selectedDate]);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  const calendarCells = useMemo(() => {
    const firstDay = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const prevMonthDays = new Date(viewYear, viewMonth, 0).getDate();
    const cells: {
      dateStr: string;
      day: number;
      inCurrentMonth: boolean;
      isPast: boolean;
    }[] = [];

    for (let i = firstDay - 1; i >= 0; i--) {
      const dayNum = prevMonthDays - i;
      const d = new Date(viewYear, viewMonth - 1, dayNum);
      const ds = toDateStr(d);
      cells.push({ dateStr: ds, day: dayNum, inCurrentMonth: false, isPast: ds < todayStr });
    }

    for (let dayNum = 1; dayNum <= daysInMonth; dayNum++) {
      const d = new Date(viewYear, viewMonth, dayNum);
      const ds = toDateStr(d);
      cells.push({ dateStr: ds, day: dayNum, inCurrentMonth: true, isPast: ds < todayStr });
    }

    const trailing = (7 - (cells.length % 7)) % 7;
    for (let dayNum = 1; dayNum <= trailing; dayNum++) {
      const d = new Date(viewYear, viewMonth + 1, dayNum);
      const ds = toDateStr(d);
      cells.push({ dateStr: ds, day: dayNum, inCurrentMonth: false, isPast: ds < todayStr });
    }

    return cells;
  }, [viewYear, viewMonth, todayStr]);

  const goPrevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const isPrevDisabled = (() => {
    const today = parseDateStr(todayStr) ?? new Date();
    return viewYear < today.getFullYear() || (viewYear === today.getFullYear() && viewMonth <= today.getMonth());
  })();

  return (
    <div ref={containerRef} className="relative space-y-2">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => {
            onChange(todayStr);
            setOpen(false);
          }}
          className={`cursor-pointer rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
            value === todayStr
              ? 'border-[#00F0FF]/55 bg-[#00F0FF]/12 text-[#00F0FF]'
              : 'border-white/10 bg-[#050508] text-[#94A3B8] hover:border-white/25 hover:text-white'
          }`}
        >
          Today
        </button>
        <button
          type="button"
          onClick={() => {
            onChange(tomorrowStr);
            setOpen(false);
          }}
          className={`cursor-pointer rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
            value === tomorrowStr
              ? 'border-[#00F0FF]/55 bg-[#00F0FF]/12 text-[#00F0FF]'
              : 'border-white/10 bg-[#050508] text-[#94A3B8] hover:border-white/25 hover:text-white'
          }`}
        >
          Tomorrow
        </button>
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          aria-label="Open calendar date picker"
          className={`flex min-w-0 flex-1 cursor-pointer items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs font-medium transition-all ${
            open
              ? 'border-[#00F0FF]/70 bg-[#00F0FF]/10 text-[#F8FAFC] shadow-[0_0_20px_rgba(0,240,255,0.14)]'
              : 'border-white/15 bg-[#050508] text-[#F8FAFC] hover:border-[#00F0FF]/45'
          }`}
        >
          <span className="flex min-w-0 items-center gap-2 truncate">
            <Calendar className="h-3.5 w-3.5 shrink-0 text-[#00F0FF]" />
            <span className="truncate">{formatReadableDate(value, todayStr, tomorrowStr)}</span>
          </span>
          <ChevronRight
            className={`h-3.5 w-3.5 shrink-0 text-[#64748B] transition-transform ${
              open ? 'rotate-90 text-[#00F0FF]' : ''
            }`}
          />
        </button>
      </div>

      {open && (
        <div className="absolute left-0 right-0 z-30 mt-1 overflow-hidden rounded-xl border border-white/15 bg-[#080E18]/98 p-3.5 shadow-[0_24px_60px_rgba(0,0,0,0.85)] backdrop-blur-xl">
          {/* Month / Year Header */}
          <div className="mb-3 flex items-center justify-between">
            <button
              type="button"
              disabled={isPrevDisabled}
              onClick={goPrevMonth}
              aria-label="Previous month"
              className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-white/10 bg-[#050508] text-[#CBD5E1] transition-colors hover:border-[#00F0FF]/45 hover:text-[#00F0FF] disabled:cursor-not-allowed disabled:opacity-30"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <div className="text-center">
              <span className="font-display text-sm font-semibold text-[#F8FAFC]">
                {MONTH_NAMES[viewMonth]}
              </span>{' '}
              <span className="font-mono text-xs text-[#94A3B8]">{viewYear}</span>
            </div>
            <button
              type="button"
              onClick={goNextMonth}
              aria-label="Next month"
              className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-white/10 bg-[#050508] text-[#CBD5E1] transition-colors hover:border-[#00F0FF]/45 hover:text-[#00F0FF]"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          {/* Weekday Labels */}
          <div className="mb-1.5 grid grid-cols-7 gap-1 text-center">
            {WEEKDAYS.map((day) => (
              <span
                key={day}
                className="font-mono text-[10px] font-medium uppercase tracking-wider text-[#64748B]"
              >
                {day}
              </span>
            ))}
          </div>

          {/* Days Grid */}
          <div className="grid grid-cols-7 gap-1">
            {calendarCells.map((cell) => {
              const isSelected = cell.dateStr === value;
              const isToday = cell.dateStr === todayStr;
              return (
                <button
                  key={cell.dateStr}
                  type="button"
                  disabled={cell.isPast}
                  onClick={() => {
                    onChange(cell.dateStr);
                    setOpen(false);
                  }}
                  className={`relative flex h-8 w-full items-center justify-center rounded-lg font-mono text-xs tabular-nums transition-all ${
                    isSelected
                      ? 'cursor-pointer bg-[#00F0FF] font-bold text-[#050508] shadow-[0_0_16px_rgba(0,240,255,0.45)]'
                      : cell.isPast
                        ? 'cursor-not-allowed text-[#334155]'
                        : cell.inCurrentMonth
                          ? 'cursor-pointer text-[#E2E8F0] hover:bg-white/10 hover:text-white'
                          : 'cursor-pointer text-[#475569] hover:bg-white/5 hover:text-[#94A3B8]'
                  } ${isToday && !isSelected ? 'ring-1 ring-[#00F0FF]/55 text-[#00F0FF]' : ''}`}
                >
                  {cell.day}
                </button>
              );
            })}
          </div>

          {/* Footer Quick Shortcuts */}
          <div className="mt-3 flex items-center justify-between border-t border-white/10 pt-2.5 text-[11px]">
            <button
              type="button"
              onClick={() => {
                onChange(todayStr);
                setOpen(false);
              }}
              className="cursor-pointer font-medium text-[#00F0FF] hover:underline"
            >
              Jump to Today
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="cursor-pointer text-[#94A3B8] hover:text-white"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export function RoundSchedulePanel({
  round,
  nowMs,
  onSaveSchedule,
  onNotice,
}: RoundSchedulePanelProps) {
  const [durationMins, setDurationMins] = useState(() =>
    Math.max(1, Math.round(round.duration_seconds / 60))
  );
  const [scheduleEnabled, setScheduleEnabled] = useState(() => Boolean(round.start_time));
  const [dateStr, setDateStr] = useState(() => dateToParts(round.start_time).dateStr);
  const [hour12, setHour12] = useState(() => dateToParts(round.start_time).hour12);
  const [minute, setMinute] = useState(() => dateToParts(round.start_time).minute);
  const [ampm, setAmpm] = useState<'AM' | 'PM'>(() => dateToParts(round.start_time).ampm);
  const [saving, setSaving] = useState(false);

  // Sync draft when switching between Round 1 and Round 2 (or external updates)
  useEffect(() => {
    setDurationMins(Math.max(1, Math.round(round.duration_seconds / 60)));
    const parts = dateToParts(round.start_time);
    setScheduleEnabled(parts.hasStart);
    setDateStr(parts.dateStr);
    setHour12(parts.hour12);
    setMinute(parts.minute);
    setAmpm(parts.ampm);
  }, [round.id, round.duration_seconds, round.start_time]);

  const draftStartDate = scheduleEnabled ? partsToDate(dateStr, hour12, minute, ampm) : null;
  const draftDurationSec = Math.max(60, Math.round(durationMins) * 60);
  const draftEndDate = draftStartDate
    ? new Date(draftStartDate.getTime() + draftDurationSec * 1000)
    : null;

  const secondsUntilDraftStart = draftStartDate
    ? Math.max(0, Math.ceil((draftStartDate.getTime() - nowMs) / 1000))
    : 0;

  const todayStr = getTodayDateStr();
  const tomorrowStr = getTomorrowDateStr();

  const applyQuickStartOffset = (offsetMinutes: number) => {
    const target = new Date(Date.now() + offsetMinutes * 60 * 1000);
    target.setSeconds(0, 0);
    const hrs24 = target.getHours();
    setScheduleEnabled(true);
    setDateStr(toDateStr(target));
    setHour12(hrs24 % 12 === 0 ? 12 : hrs24 % 12);
    setMinute(target.getMinutes());
    setAmpm(hrs24 >= 12 ? 'PM' : 'AM');
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const durSec = Math.max(60, Math.round(durationMins) * 60);

      if (!scheduleEnabled) {
        await onSaveSchedule(
          round.id,
          {
            duration_seconds: durSec,
            start_time: null,
            end_time: null,
            ...(round.status === 'closed' ? { status: 'scheduled', remaining_on_pause: null } : {}),
          },
          `Round ${round.round_number} duration set to ${durationMins} min`
        );
        onNotice('ok', `Saved Round ${round.round_number}: ${durationMins} min duration.`);
        return;
      }

      const start = partsToDate(dateStr, hour12, minute, ampm);
      if (!start) {
        onNotice('err', 'Pick a valid date and start time.');
        return;
      }

      const end = new Date(start.getTime() + durSec * 1000);
      const isFuture = start.getTime() > Date.now();
      const nextPatch: Partial<EventRound> = {
        duration_seconds: durSec,
        start_time: start.toISOString(),
        end_time: end.toISOString(),
        remaining_on_pause: null,
        status: round.status === 'live' && !isFuture ? 'live' : isFuture ? 'scheduled' : 'live',
      };

      const friendlyStart = formatScheduledTime(start.toISOString()) || start.toLocaleTimeString();
      await onSaveSchedule(
        round.id,
        nextPatch,
        `Round ${round.round_number} scheduled for ${friendlyStart} (${durationMins} min)`
      );
      onNotice(
        'ok',
        `Round ${round.round_number} scheduled: starts ${friendlyStart} (${durationMins} min).`
      );
    } finally {
      setSaving(false);
    }
  };

  const handleClearSchedule = async () => {
    setSaving(true);
    try {
      setScheduleEnabled(false);
      await onSaveSchedule(
        round.id,
        {
          duration_seconds: Math.max(60, Math.round(durationMins) * 60),
          start_time: null,
          end_time: null,
          remaining_on_pause: null,
          ...(round.status !== 'live' ? { status: 'scheduled' } : {}),
        },
        `Round ${round.round_number} schedule cleared`
      );
      onNotice('ok', `Cleared schedule for Round ${round.round_number}. Use "Open Rift Now" when ready.`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5 rounded-xl border border-white/10 bg-[#0A101A]/95 p-6 lg:col-span-5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <CalendarClock className="h-4 w-4 text-[#00F0FF]" />
          <h3 className="font-display text-base font-semibold text-[#F8FAFC]">
            Schedule
          </h3>
        </div>
        <span className="font-mono text-[11px] text-[#94A3B8]">
          Round {round.round_number}
        </span>
      </div>

      {/* 1. Round Duration Presets & Stepper */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-end">
          <span className="font-mono text-xs text-[#00F0FF] tabular-nums">
            {durationMins} min ({formatClock(draftDurationSec)})
          </span>
        </div>

        {/* One-tap Duration Presets */}
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
          {DURATION_PRESETS_MIN.map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setDurationMins(m)}
              className={`cursor-pointer rounded-lg border py-2 text-xs font-medium transition-colors ${
                durationMins === m
                  ? 'border-[#00F0FF]/60 bg-[#00F0FF]/15 text-[#00F0FF]'
                  : 'border-white/10 bg-[#050508] text-[#94A3B8] hover:border-white/25 hover:text-white'
              }`}
            >
              {m}m
            </button>
          ))}
        </div>

        {/* Custom Minutes + Stepper */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setDurationMins((m) => Math.max(1, m - 5))}
            className="cursor-pointer rounded-lg border border-white/10 bg-[#050508] px-3 py-2 text-xs font-medium text-[#CBD5E1] hover:border-white/25 hover:text-white"
          >
            -5m
          </button>
          <div className="relative flex-1">
            <input
              type="number"
              min={1}
              max={240}
              value={durationMins}
              onChange={(e) => {
                const val = Number(e.target.value);
                setDurationMins(Number.isFinite(val) ? Math.max(1, Math.min(240, val)) : 1);
              }}
              aria-label="Duration in minutes"
              className="w-full rounded-lg border border-white/15 bg-[#050508] px-3.5 py-2 pr-14 font-mono text-sm tabular-nums text-[#F8FAFC] focus:border-[#00F0FF] focus:outline-none"
            />
            <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-[#64748B]">
              mins
            </span>
          </div>
          <button
            type="button"
            onClick={() => setDurationMins((m) => Math.min(240, m + 5))}
            className="cursor-pointer rounded-lg border border-white/10 bg-[#050508] px-3 py-2 text-xs font-medium text-[#CBD5E1] hover:border-white/25 hover:text-white"
          >
            +5m
          </button>
        </div>
      </div>

      {/* 2. Start Mode Switcher */}
      <div className="space-y-3 border-t border-white/10 pt-4">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-[#CBD5E1]">Start Mode</span>
          <div className="inline-flex rounded-lg border border-white/10 bg-[#050508] p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setScheduleEnabled(false)}
              className={`cursor-pointer rounded-md px-3 py-1 font-medium transition-colors ${
                !scheduleEnabled ? 'bg-[#101927] text-[#F8FAFC]' : 'text-[#94A3B8] hover:text-white'
              }`}
            >
              Now
            </button>
            <button
              type="button"
              onClick={() => setScheduleEnabled(true)}
              className={`cursor-pointer rounded-md px-3 py-1 font-medium transition-colors ${
                scheduleEnabled ? 'bg-[#101927] text-[#00F0FF]' : 'text-[#94A3B8] hover:text-white'
              }`}
            >
              Schedule Time
            </button>
          </div>
        </div>

        {!scheduleEnabled ? (
          <p className="rounded-lg border border-white/10 bg-[#050508] px-3.5 py-2.5 text-xs text-[#94A3B8]">
            Click <strong className="text-[#F8FAFC]">Open Rift Now</strong> when ready. End time is
            automatically calculated from your{' '}
            <strong className="text-[#00F0FF]">{durationMins} min</strong> duration.
          </p>
        ) : (
          <div className="space-y-3.5">
            {/* Quick Start Offset Chips */}
            <div>
              <span className="mb-1.5 block text-[11px] text-[#94A3B8]">Quick Start In</span>
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                {QUICK_START_OFFSETS_MIN.map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => applyQuickStartOffset(item.minutes)}
                    className="cursor-pointer rounded-lg border border-white/10 bg-[#050508] py-1.5 text-[11px] font-medium text-[#CBD5E1] transition-colors hover:border-[#00F0FF]/50 hover:text-[#00F0FF]"
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Premium Custom Calendar Date Picker */}
            <div className="space-y-1.5">
              <span className="block text-[11px] text-[#94A3B8]">Date</span>
              <PremiumCalendarPicker
                value={dateStr}
                todayStr={todayStr}
                tomorrowStr={tomorrowStr}
                onChange={setDateStr}
              />
            </div>

            {/* Simple Hour : Minute + AM/PM Clock Selector */}
            <div className="space-y-1.5">
              <span className="block text-[11px] text-[#94A3B8]">Start Time</span>
              <div className="grid grid-cols-3 gap-2">
                <select
                  value={hour12}
                  onChange={(e) => setHour12(Number(e.target.value))}
                  aria-label="Start hour"
                  className="cursor-pointer rounded-lg border border-white/15 bg-[#050508] px-3 py-2 font-mono text-sm text-[#F8FAFC] focus:border-[#00F0FF] focus:outline-none"
                >
                  {[12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((h) => (
                    <option key={h} value={h}>
                      {String(h).padStart(2, '0')} hr
                    </option>
                  ))}
                </select>

                <select
                  value={minute}
                  onChange={(e) => setMinute(Number(e.target.value))}
                  aria-label="Start minute"
                  className="cursor-pointer rounded-lg border border-white/15 bg-[#050508] px-3 py-2 font-mono text-sm text-[#F8FAFC] focus:border-[#00F0FF] focus:outline-none"
                >
                  {Array.from({ length: 60 }, (_, idx) => (
                    <option key={idx} value={idx}>
                      :{String(idx).padStart(2, '0')} min
                    </option>
                  ))}
                </select>

                <div className="grid grid-cols-2 rounded-lg border border-white/15 bg-[#050508] p-0.5">
                  {(['AM', 'PM'] as const).map((period) => (
                    <button
                      key={period}
                      type="button"
                      onClick={() => setAmpm(period)}
                      className={`cursor-pointer rounded-md text-xs font-semibold transition-colors ${
                        ampm === period
                          ? 'bg-[#00F0FF]/20 text-[#00F0FF]'
                          : 'text-[#94A3B8] hover:text-white'
                      }`}
                    >
                      {period}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Auto-Calculated End Time & Countdown Summary */}
            {draftStartDate && draftEndDate && (
              <div className="space-y-1.5 rounded-lg border border-[#00F0FF]/25 bg-[#00F0FF]/5 px-3.5 py-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-[#CBD5E1]">
                    <Clock className="h-3.5 w-3.5 text-[#00F0FF]" />
                    Starts:{' '}
                    <strong className="text-[#F8FAFC]">
                      {formatScheduledTime(draftStartDate.toISOString(), nowMs)}
                    </strong>
                  </span>
                  {secondsUntilDraftStart > 0 ? (
                    <span className="font-mono text-[11px] font-semibold text-[#F59E0B] tabular-nums">
                      in {formatClock(secondsUntilDraftStart)}
                    </span>
                  ) : (
                    <span className="font-mono text-[11px] text-[#00F0FF]">Starts immediately</span>
                  )}
                </div>
                <div className="text-[#94A3B8]">
                  Auto-closes:{' '}
                  <span className="text-[#CBD5E1]">
                    {formatScheduledTime(draftEndDate.toISOString(), nowMs)}
                  </span>{' '}
                  ({durationMins} min)
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Save & Clear Actions */}
      <div className="flex flex-wrap items-center gap-2.5 pt-1">
        <button
          type="button"
          disabled={saving}
          onClick={() => void handleSave()}
          className="inline-flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-lg bg-[#00F0FF] px-4 py-2.5 text-xs font-semibold text-[#050508] transition-colors hover:bg-[#38f4ff] disabled:opacity-50"
        >
          <Check className="h-4 w-4" />
          {saving ? 'Saving...' : scheduleEnabled ? 'Save Schedule' : 'Save Duration'}
        </button>

        {round.start_time && (
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleClearSchedule()}
            className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-[#050508] px-3.5 py-2.5 text-xs font-medium text-[#CBD5E1] transition-colors hover:border-white/30 hover:text-white disabled:opacity-50"
            title="Clear scheduled start time"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Clear
          </button>
        )}
      </div>
    </div>
  );
}
