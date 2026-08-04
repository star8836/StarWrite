'use client';

import { useEffect, useMemo, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, Clock3, X } from 'lucide-react';

type Props = {
  value: string;
  min: string;
  onClose: () => void;
  onApply: (value: string) => void;
};

const weekDays = ['一', '二', '三', '四', '五', '六', '日'];
const quickTimes = ['09:00', '12:00', '18:00', '21:00'];

function pad(value: number) {
  return String(value).padStart(2, '0');
}

function dateKey(date: Date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function parseValue(value: string, fallback: string) {
  const normalized = (value || fallback).replace(' ', 'T');
  const [date, time = '09:00'] = normalized.split('T');
  return { date, time: time.slice(0, 5) };
}

export default function ScheduledDateTimePicker({ value, min, onClose, onApply }: Props) {
  const minimum = useMemo(() => parseValue(min, min), [min]);
  const initial = useMemo(() => parseValue(value, min), [min, value]);
  const [selectedDate, setSelectedDate] = useState(initial.date);
  const [selectedTime, setSelectedTime] = useState(initial.time);
  const [viewMonth, setViewMonth] = useState(() => {
    const seed = new Date(`${initial.date}T12:00:00`);
    return new Date(seed.getFullYear(), seed.getMonth(), 1);
  });
  const [error, setError] = useState('');

  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => event.key === 'Escape' && onClose();
    const previousOverflow = document.body.style.overflow;
    document.addEventListener('keydown', closeOnEscape);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', closeOnEscape);
      document.body.style.overflow = previousOverflow;
    };
  }, [onClose]);

  const days = useMemo(() => {
    const year = viewMonth.getFullYear();
    const month = viewMonth.getMonth();
    const firstWeekday = (new Date(year, month, 1).getDay() + 6) % 7;
    const dayCount = new Date(year, month + 1, 0).getDate();
    return [...Array(firstWeekday).fill(null), ...Array.from({ length: dayCount }, (_, index) => index + 1)];
  }, [viewMonth]);

  function chooseDate(day: number) {
    const next = `${viewMonth.getFullYear()}-${pad(viewMonth.getMonth() + 1)}-${pad(day)}`;
    if (next < minimum.date) return;
    setSelectedDate(next);
    setError('');
  }

  function choosePreset(minutesFromNow: number) {
    const date = new Date(Date.now() + minutesFromNow * 60_000);
    date.setSeconds(0, 0);
    setSelectedDate(dateKey(date));
    setSelectedTime(`${pad(date.getHours())}:${pad(date.getMinutes())}`);
    setViewMonth(new Date(date.getFullYear(), date.getMonth(), 1));
    setError('');
  }

  function apply() {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(selectedTime)) {
      setError('请输入 00:00 至 23:59 之间的时间');
      return;
    }
    const next = `${selectedDate}T${selectedTime}`;
    if (new Date(next).getTime() < new Date(min).getTime()) {
      setError('发布时间至少应晚于当前时间 1 分钟');
      return;
    }
    onApply(next);
  }

  const today = dateKey(new Date());
  const monthBeforeMinimum =
    viewMonth.getFullYear() < Number(minimum.date.slice(0, 4)) ||
    (viewMonth.getFullYear() === Number(minimum.date.slice(0, 4)) &&
      viewMonth.getMonth() <= Number(minimum.date.slice(5, 7)) - 1);

  return (
    <div className="time-picker-backdrop scheduled-picker-backdrop" onMouseDown={onClose}>
      <section className="time-picker-card scheduled-picker-card" role="dialog" aria-modal="true"
        aria-labelledby="scheduled-picker-title" onMouseDown={event => event.stopPropagation()}>
        <header className="time-picker-header">
          <div className="time-picker-heading">
            <span><CalendarDays size={19} /></span>
            <div><h3 id="scheduled-picker-title">选择发布时间</h3><p>日期与时间均按当前设备时区</p></div>
          </div>
          <button type="button" className="time-picker-close" onClick={onClose} aria-label="关闭时间选择"><X size={18} /></button>
        </header>

        <div className="scheduled-picker-summary">
          <span><CalendarDays size={16} /></span>
          <div><small>计划发布</small><strong>{selectedDate.replaceAll('-', ' / ')}</strong></div>
          <b>{selectedTime}</b>
        </div>

        <div className="time-presets scheduled-presets" aria-label="快捷发布时间">
          <button type="button" onClick={() => choosePreset(30)}>30 分钟后</button>
          <button type="button" onClick={() => choosePreset(120)}>2 小时后</button>
          <button type="button" onClick={() => choosePreset(1440)}>明天此时</button>
        </div>

        <div className="calendar-panel">
          <div className="calendar-toolbar">
            <button type="button" disabled={monthBeforeMinimum}
              onClick={() => setViewMonth(new Date(viewMonth.getFullYear(), viewMonth.getMonth() - 1, 1))}
              aria-label="上个月"><ChevronLeft size={18} /></button>
            <strong>{viewMonth.getFullYear()} 年 {viewMonth.getMonth() + 1} 月</strong>
            <button type="button" onClick={() => setViewMonth(new Date(viewMonth.getFullYear(), viewMonth.getMonth() + 1, 1))}
              aria-label="下个月"><ChevronRight size={18} /></button>
          </div>
          <div className="calendar-grid calendar-weekdays">{weekDays.map(day => <span key={day}>{day}</span>)}</div>
          <div className="calendar-grid calendar-days">
            {days.map((day, index) => {
              if (!day) return <span key={`empty-${index}`} />;
              const key = `${viewMonth.getFullYear()}-${pad(viewMonth.getMonth() + 1)}-${pad(day)}`;
              const disabled = key < minimum.date;
              return <button type="button" key={key} disabled={disabled}
                className={`${key === selectedDate ? 'selected' : ''} ${key === today ? 'today' : ''}`}
                onClick={() => chooseDate(day)}>{day}</button>;
            })}
          </div>
        </div>

        <div className="scheduled-time-panel">
          <div className="scheduled-time-input"><Clock3 size={17} /><label><span>具体时间</span>
            <input value={selectedTime} inputMode="numeric" maxLength={5} placeholder="09:00"
              onChange={event => { setSelectedTime(event.target.value); setError(''); }} />
          </label></div>
          <div className="scheduled-time-chips">{quickTimes.map(time =>
            <button type="button" key={time} className={selectedTime === time ? 'selected' : ''}
              onClick={() => { setSelectedTime(time); setError(''); }}>{time}</button>)}</div>
        </div>

        {error && <p className="time-picker-error">{error}</p>}
        <footer className="time-picker-actions">
          <button type="button" onClick={onClose}>取消</button>
          <button type="button" className="primary-action" onClick={apply}>确定发布时间</button>
        </footer>
      </section>
    </div>
  );
}
