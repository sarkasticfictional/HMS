import { useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight, Moon } from 'lucide-react';
import {
  addDaysToDateString,
  diffNights,
  formatLocalDate,
  formatShortDate,
  getLocalDateOffset,
  getNextWeekendRange,
  parseDateString,
} from '../utils/dates';

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

export default function DateRangePicker({
  checkIn,
  checkOut,
  onChange,
  layout = 'row', // 'row' | 'stack'
  showPresets = true,
}) {
  const today = getLocalDateOffset(0);
  const [open, setOpen] = useState(false);
  const [selecting, setSelecting] = useState('checkIn'); // 'checkIn' | 'checkOut'
  const [hoverDate, setHoverDate] = useState(null);
  const containerRef = useRef(null);

  const initialMonth = useMemo(() => {
    const parsed = parseDateString(checkIn) || new Date();
    return new Date(parsed.getFullYear(), parsed.getMonth(), 1);
  }, [checkIn]);

  const [viewMonth, setViewMonth] = useState(initialMonth);

  useEffect(() => {
    const handleOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    if (open) {
      document.addEventListener('mousedown', handleOutside);
    }
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open]);

  const nights = diffNights(checkIn, checkOut);

  const calendarDays = useMemo(() => {
    const year = viewMonth.getFullYear();
    const month = viewMonth.getMonth();
    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells = [];
    for (let i = 0; i < firstDay; i += 1) cells.push(null);
    for (let d = 1; d <= daysInMonth; d += 1) {
      cells.push(formatLocalDate(new Date(year, month, d)));
    }
    return cells;
  }, [viewMonth]);

  const openFor = (step) => {
    setSelecting(step);
    const anchor = parseDateString(step === 'checkOut' ? checkOut || checkIn : checkIn) || new Date();
    setViewMonth(new Date(anchor.getFullYear(), anchor.getMonth(), 1));
    setOpen(true);
  };

  const handleDayClick = (dateStr) => {
    if (dateStr < today) return;

    if (selecting === 'checkIn') {
      const nextOut = !checkOut || checkOut <= dateStr ? addDaysToDateString(dateStr, 1) : checkOut;
      onChange({ checkIn: dateStr, checkOut: nextOut });
      setSelecting('checkOut');
    } else {
      if (dateStr <= checkIn) {
        onChange({ checkIn: dateStr, checkOut: addDaysToDateString(dateStr, 1) });
        setSelecting('checkOut');
      } else {
        onChange({ checkIn, checkOut: dateStr });
        setHoverDate(null);
        setOpen(false);
      }
    }
  };

  const applyPreset = (preset) => {
    if (preset === 'tonight') {
      onChange({ checkIn: getLocalDateOffset(0), checkOut: getLocalDateOffset(1) });
    } else if (preset === 'tomorrow') {
      onChange({ checkIn: getLocalDateOffset(1), checkOut: getLocalDateOffset(2) });
    } else if (preset === 'weekend') {
      onChange(getNextWeekendRange());
    } else if (typeof preset === 'number') {
      const base = checkIn && checkIn >= today ? checkIn : getLocalDateOffset(1);
      onChange({ checkIn: base, checkOut: addDaysToDateString(base, preset) });
    }
    setOpen(false);
  };

  const monthLabel = viewMonth.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  const rangePreviewEnd = selecting === 'checkOut' && hoverDate && hoverDate > checkIn ? hoverDate : checkOut;

  return (
    <div ref={containerRef} className="relative w-full">
      {/* Trigger Cards */}
      <div className={layout === 'stack' ? 'space-y-2.5' : 'grid grid-cols-2 gap-2.5'}>
        <button
          type="button"
          onClick={() => openFor('checkIn')}
          className={`w-full text-left px-3 py-2.5 rounded-lg border transition-all bg-white hover:border-theme-primary ${
            open && selecting === 'checkIn' ? 'border-theme-primary ring-2 ring-slate-300/60' : 'border-stone-300'
          }`}
        >
          <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Check-In
          </span>
          <span className="mt-0.5 flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Calendar className="w-4 h-4 text-theme-secondary shrink-0" />
            <span className="truncate">{formatShortDate(checkIn)}</span>
          </span>
        </button>

        <button
          type="button"
          onClick={() => openFor('checkOut')}
          className={`w-full text-left px-3 py-2.5 rounded-lg border transition-all bg-white hover:border-theme-primary ${
            open && selecting === 'checkOut' ? 'border-theme-primary ring-2 ring-slate-300/60' : 'border-stone-300'
          }`}
        >
          <div className="flex items-center justify-between gap-1">
            <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              Check-Out
            </span>
            {nights > 0 && (
              <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold px-1.5 py-0.2 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                <Moon className="w-2.5 h-2.5" /> {nights}N
              </span>
            )}
          </div>
          <span className="mt-0.5 flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Calendar className="w-4 h-4 text-theme-secondary shrink-0" />
            <span className="truncate">{formatShortDate(checkOut)}</span>
          </span>
        </button>
      </div>

      {/* Quick One-Click Presets */}
      {showPresets && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {[
            { id: 'tonight', label: 'Tonight' },
            { id: 'weekend', label: 'Weekend' },
            { id: 2, label: '2 Nights' },
            { id: 3, label: '3 Nights' },
            { id: 7, label: '1 Week' },
          ].map((p) => (
            <button
              key={String(p.id)}
              type="button"
              onClick={() => applyPreset(p.id)}
              className="px-2.5 py-1 rounded-full text-[11px] font-medium border border-stone-200 bg-stone-50 text-slate-700 hover:border-theme-primary hover:text-theme-primary transition-colors"
            >
              {p.label}
            </button>
          ))}
        </div>
      )}

      {/* Interactive Calendar Popover */}
      {open && (
        <div className="absolute left-0 right-0 sm:right-auto sm:w-80 mt-2 z-50 bg-white border border-stone-200 rounded-xl shadow-xl p-4 animate-scale-in">
          <div className="flex items-center justify-between mb-3 pb-2 border-b border-stone-200">
            <span className="text-xs font-semibold text-theme-primary">
              {selecting === 'checkIn' ? '1. Pick Check-In Date' : '2. Pick Check-Out Date'}
            </span>
            <span className="text-[11px] text-slate-500">
              {nights} {nights === 1 ? 'night' : 'nights'}
            </span>
          </div>

          <div className="flex items-center justify-between mb-3">
            <button
              type="button"
              onClick={() => setViewMonth(new Date(viewMonth.getFullYear(), viewMonth.getMonth() - 1, 1))}
              className="p-1.5 rounded-lg hover:bg-stone-100 text-slate-700"
              aria-label="Previous month"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="text-sm font-semibold text-slate-900">{monthLabel}</span>
            <button
              type="button"
              onClick={() => setViewMonth(new Date(viewMonth.getFullYear(), viewMonth.getMonth() + 1, 1))}
              className="p-1.5 rounded-lg hover:bg-stone-100 text-slate-700"
              aria-label="Next month"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold text-slate-400 mb-1.5">
            {WEEKDAYS.map((w) => (
              <div key={w} className="py-1">{w}</div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1 text-center text-xs">
            {calendarDays.map((dateStr, idx) => {
              if (!dateStr) return <div key={`empty-${idx}`} />;
              const isPast = dateStr < today;
              const isStart = dateStr === checkIn;
              const isEnd = dateStr === checkOut;
              const isInRange =
                checkIn && rangePreviewEnd && dateStr > checkIn && dateStr < rangePreviewEnd;
              const isToday = dateStr === today;

              return (
                <button
                  key={dateStr}
                  type="button"
                  disabled={isPast}
                  onClick={() => handleDayClick(dateStr)}
                  onMouseEnter={() => selecting === 'checkOut' && setHoverDate(dateStr)}
                  onMouseLeave={() => setHoverDate(null)}
                  className={`h-8 w-full rounded-lg font-medium transition-colors ${
                    isPast
                      ? 'text-slate-300 opacity-40 cursor-not-allowed'
                      : isStart || isEnd
                        ? 'btn-primary font-bold shadow-xs'
                        : isInRange
                          ? 'bg-amber-50 text-slate-900 border border-amber-200/70'
                          : isToday
                            ? 'border border-theme-secondary text-slate-900 hover:bg-stone-100'
                            : 'text-slate-700 hover:bg-stone-100'
                  }`}
                >
                  {Number(dateStr.slice(8))}
                </button>
              );
            })}
          </div>

          <div className="mt-3 pt-2.5 border-t border-stone-200 flex items-center justify-between text-[11px]">
            <span className="text-slate-500">
              {formatShortDate(checkIn)} &rarr; {formatShortDate(checkOut)}
            </span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="font-semibold text-theme-primary hover:underline"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
