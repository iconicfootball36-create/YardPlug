import React, { useEffect, useState } from 'react';
import { Calendar, Clock, X } from 'lucide-react';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;
type DayName = (typeof DAYS)[number];

interface ParsedHours {
  days: DayName[];
  openTime: string; // HH:MM (24h)
  closeTime: string; // HH:MM (24h)
  is24Hours: boolean;
  startDate: string; // YYYY-MM-DD (optional)
}

function formatTime12h(hhmm: string): string {
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return hhmm;
  const period = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${String(m).padStart(2, '0')} ${period}`;
}

function parseTime12hTo24h(raw: string): string | null {
  const m = raw.trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!m) return null;
  let hour = Number(m[1]);
  const minute = Number(m[2]);
  const period = m[3].toUpperCase();
  if (hour < 1 || hour > 12 || minute < 0 || minute > 59) return null;
  if (period === 'AM' && hour === 12) hour = 0;
  if (period === 'PM' && hour !== 12) hour += 12;
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

function formatDayList(selected: DayName[]): string {
  const ordered = DAYS.filter((d) => selected.includes(d));
  if (ordered.length === 0) return '';
  if (ordered.length === 7) return 'Every day';

  const indices = ordered.map((d) => DAYS.indexOf(d));
  const isContiguous = indices.every((idx, i) => i === 0 || idx === indices[i - 1] + 1);
  if (isContiguous && ordered.length >= 3) {
    return `${ordered[0]}–${ordered[ordered.length - 1]}`;
  }
  return ordered.join(', ');
}

function formatDateLabel(isoDate: string): string {
  const m = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return '';
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return dt.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function parseFormattedDateToIso(label: string): string {
  const dt = new Date(label);
  if (Number.isNaN(dt.getTime())) return '';
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function buildBusinessHoursString(state: ParsedHours): string {
  const dayPart = formatDayList(state.days);
  if (!dayPart && !state.startDate) return '';

  const timePart = state.is24Hours
    ? 'Open 24 hours'
    : state.openTime && state.closeTime
      ? `${formatTime12h(state.openTime)} – ${formatTime12h(state.closeTime)}`
      : '';

  const parts: string[] = [];
  if (dayPart) parts.push(dayPart);
  if (timePart && dayPart) parts.push(timePart);
  if (state.startDate) {
    const dateLabel = formatDateLabel(state.startDate);
    if (dateLabel) parts.push(`From ${dateLabel}`);
  }
  return parts.join(' · ').slice(0, 120);
}

function parseBusinessHours(raw: string): ParsedHours {
  const defaults: ParsedHours = {
    days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
    openTime: '08:00',
    closeTime: '19:00',
    is24Hours: false,
    startDate: '',
  };
  const trimmed = raw.trim();
  if (!trimmed) return { ...defaults, days: [] };

  const segments = trimmed.split('·').map((s) => s.trim());
  let days: DayName[] = [];
  let openTime = defaults.openTime;
  let closeTime = defaults.closeTime;
  let is24Hours = false;
  let startDate = '';

  for (const seg of segments) {
    if (/^every day$/i.test(seg) || /^daily$/i.test(seg)) {
      days = [...DAYS];
    } else if (/^from\s+/i.test(seg)) {
      startDate = parseFormattedDateToIso(seg.replace(/^from\s+/i, ''));
    } else if (/open 24 hours/i.test(seg) || /^24\/7$/i.test(seg)) {
      is24Hours = true;
    } else if (seg.includes('–') && seg.includes(':')) {
      const [t1, t2] = seg.split('–').map((s) => s.trim());
      const p1 = parseTime12hTo24h(t1);
      const p2 = parseTime12hTo24h(t2);
      if (p1) openTime = p1;
      if (p2) closeTime = p2;
    } else if (seg.includes('-') && seg.includes(':')) {
      const [t1, t2] = seg.split('-').map((s) => s.trim());
      const p1 = parseTime12hTo24h(t1);
      const p2 = parseTime12hTo24h(t2);
      if (p1) openTime = p1;
      if (p2) closeTime = p2;
    } else {
      const rangeMatch = seg.match(/^(Mon|Tue|Wed|Thu|Fri|Sat|Sun)\s*[–-]\s*(Mon|Tue|Wed|Thu|Fri|Sat|Sun)$/i);
      if (rangeMatch) {
        const startIdx = DAYS.findIndex((d) => d.toLowerCase() === rangeMatch[1].toLowerCase());
        const endIdx = DAYS.findIndex((d) => d.toLowerCase() === rangeMatch[2].toLowerCase());
        if (startIdx !== -1 && endIdx !== -1 && startIdx <= endIdx) {
          days = DAYS.slice(startIdx, endIdx + 1);
        }
      } else {
        const found = DAYS.filter((d) => new RegExp(`\\b${d}\\b`, 'i').test(seg));
        if (found.length > 0) days = found;
      }
    }
  }

  return { days, openTime, closeTime, is24Hours, startDate };
}

interface BusinessHoursPickerProps {
  value: string;
  onChange: (next: string) => void;
}

export const BusinessHoursPicker: React.FC<BusinessHoursPickerProps> = ({ value, onChange }) => {
  const [parsed, setParsed] = useState<ParsedHours>(() => parseBusinessHours(value));

  // Sync only when external value changes to something different than what we just emitted
  useEffect(() => {
    const currentFormatted = buildBusinessHoursString(parsed);
    if (value !== currentFormatted) {
      setParsed(parseBusinessHours(value));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const commit = (next: ParsedHours) => {
    setParsed(next);
    onChange(buildBusinessHoursString(next));
  };

  const toggleDay = (day: DayName) => {
    const exists = parsed.days.includes(day);
    const nextDays = exists
      ? parsed.days.filter((d) => d !== day)
      : [...parsed.days, day];
    commit({ ...parsed, days: nextDays });
  };

  const applyPreset = (preset: DayName[]) => {
    commit({ ...parsed, days: preset });
  };

  const clearAll = () => {
    commit({
      days: [],
      openTime: '08:00',
      closeTime: '19:00',
      is24Hours: false,
      startDate: '',
    });
  };

  const formatted = buildBusinessHoursString(parsed);

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="text-xs font-bold text-[#172C35] inline-flex items-center gap-1.5">
          <Clock className="w-3.5 h-3.5 text-[#2457D6]" />
          Opening / business hours
        </label>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => applyPreset(['Mon', 'Tue', 'Wed', 'Thu', 'Fri'])}
            className="px-2 py-1 rounded-md border border-slate-200 bg-white text-[11px] font-semibold text-slate-600 hover:border-[#2457D6] hover:text-[#2457D6]"
          >
            Mon–Fri
          </button>
          <button
            type="button"
            onClick={() => applyPreset(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'])}
            className="px-2 py-1 rounded-md border border-slate-200 bg-white text-[11px] font-semibold text-slate-600 hover:border-[#2457D6] hover:text-[#2457D6]"
          >
            Mon–Sat
          </button>
          <button
            type="button"
            onClick={() => applyPreset([...DAYS])}
            className="px-2 py-1 rounded-md border border-slate-200 bg-white text-[11px] font-semibold text-slate-600 hover:border-[#2457D6] hover:text-[#2457D6]"
          >
            Every day
          </button>
          {(parsed.days.length > 0 || parsed.startDate) && (
            <button
              type="button"
              onClick={clearAll}
              className="px-2 py-1 rounded-md text-[11px] font-semibold text-slate-500 hover:text-red-600 inline-flex items-center gap-0.5"
              aria-label="Clear business hours"
            >
              <X className="w-3 h-3" />
              Clear
            </button>
          )}
        </div>
      </div>

      {/* Day selection */}
      <div className="grid grid-cols-7 gap-1.5">
        {DAYS.map((day) => {
          const active = parsed.days.includes(day);
          return (
            <button
              key={day}
              type="button"
              onClick={() => toggleDay(day)}
              aria-pressed={active}
              className={`min-h-[38px] rounded-lg text-[11px] font-bold border transition-colors ${
                active
                  ? 'bg-[#2457D6] text-white border-[#2457D6]'
                  : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
              }`}
            >
              {day}
            </button>
          );
        })}
      </div>

      {/* Time & optional date pickers */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
        <div>
          <label className="block text-[11px] font-medium text-slate-600 mb-1" htmlFor="st-open-time">
            Opens at
          </label>
          <input
            id="st-open-time"
            type="time"
            disabled={parsed.is24Hours}
            value={parsed.openTime}
            onChange={(e) => commit({ ...parsed, openTime: e.target.value })}
            className="w-full min-h-[40px] px-3 rounded-lg border border-slate-200 bg-white text-sm disabled:opacity-50"
          />
        </div>
        <div>
          <label className="block text-[11px] font-medium text-slate-600 mb-1" htmlFor="st-close-time">
            Closes at
          </label>
          <input
            id="st-close-time"
            type="time"
            disabled={parsed.is24Hours}
            value={parsed.closeTime}
            onChange={(e) => commit({ ...parsed, closeTime: e.target.value })}
            className="w-full min-h-[40px] px-3 rounded-lg border border-slate-200 bg-white text-sm disabled:opacity-50"
          />
        </div>
        <div>
          <label className="block text-[11px] font-medium text-slate-600 mb-1 inline-flex items-center gap-1" htmlFor="st-open-date">
            <Calendar className="w-3 h-3 text-[#2457D6]" />
            Effective / next date (optional)
          </label>
          <input
            id="st-open-date"
            type="date"
            value={parsed.startDate}
            onChange={(e) => commit({ ...parsed, startDate: e.target.value })}
            className="w-full min-h-[40px] px-3 rounded-lg border border-slate-200 bg-white text-sm"
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
        <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={parsed.is24Hours}
            onChange={(e) => commit({ ...parsed, is24Hours: e.target.checked })}
            className="w-4 h-4 accent-[#2457D6]"
          />
          Open 24 hours
        </label>
        <p className="text-[11px] text-slate-600">
          {formatted ? (
            <>
              Shown as: <strong className="text-[#172C35]">{formatted}</strong>
            </>
          ) : (
            'Select your open days and times above'
          )}
        </p>
      </div>
    </div>
  );
};
