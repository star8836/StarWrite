'use client';

import { useEffect, useMemo, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, Clock3, X } from 'lucide-react';

type Props = {
  title: string;
  from: string;
  to: string;
  onClose: () => void;
  onApply: (from: string, to: string) => void;
};

const weekDays = ['一', '二', '三', '四', '五', '六', '日'];

function pad(value: number) { return String(value).padStart(2, '0'); }
function dateKey(date: Date) { return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`; }
function splitValue(value: string, fallbackDate: string, fallbackTime: string) {
  if (!value) return { date: fallbackDate, time: fallbackTime };
  const [date, time = fallbackTime] = value.replace(' ', 'T').split('T');
  return { date, time: time.slice(0, 5) || fallbackTime };
}
function validTime(value: string) { return /^([01]\d|2[0-3]):[0-5]\d$/.test(value); }

export default function TimeRangePicker({ title, from, to, onClose, onApply }: Props) {
  const today = useMemo(() => new Date(), []);
  const todayKey = dateKey(today);
  const initialFrom = splitValue(from, todayKey, '00:00');
  const initialTo = splitValue(to, todayKey, '23:59');
  const [fromDate, setFromDate] = useState(initialFrom.date);
  const [fromTime, setFromTime] = useState(initialFrom.time);
  const [toDate, setToDate] = useState(initialTo.date);
  const [toTime, setToTime] = useState(initialTo.time);
  const [activeSide, setActiveSide] = useState<'from' | 'to'>('from');
  const [viewMonth, setViewMonth] = useState(() => {
    const seed = new Date(`${initialFrom.date}T12:00:00`);
    return new Date(seed.getFullYear(), seed.getMonth(), 1);
  });
  const [error, setError] = useState('');

  useEffect(() => {
    const escape = (event: KeyboardEvent) => event.key === 'Escape' && onClose();
    document.addEventListener('keydown', escape);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', escape); document.body.style.overflow = previous; };
  }, [onClose]);

  const days = useMemo(() => {
    const year = viewMonth.getFullYear();
    const month = viewMonth.getMonth();
    const firstWeekday = (new Date(year, month, 1).getDay() + 6) % 7;
    const count = new Date(year, month + 1, 0).getDate();
    return [...Array(firstWeekday).fill(null), ...Array.from({ length: count }, (_, i) => i + 1)];
  }, [viewMonth]);

  function chooseDate(day: number) {
    const selected = `${viewMonth.getFullYear()}-${pad(viewMonth.getMonth() + 1)}-${pad(day)}`;
    setError('');
    if (activeSide === 'from') {
      setFromDate(selected);
      if (selected > toDate) setToDate(selected);
      setActiveSide('to');
    } else {
      if (selected < fromDate) {
        setFromDate(selected);
      } else {
        setToDate(selected);
      }
    }
  }

  function usePreset(daysBack: number) {
    const start = new Date(today);
    start.setDate(start.getDate() - daysBack);
    setFromDate(dateKey(start));
    setFromTime('00:00');
    setToDate(todayKey);
    setToTime('23:59');
    setViewMonth(new Date(start.getFullYear(), start.getMonth(), 1));
    setActiveSide('to');
    setError('');
  }

  function apply() {
    if (!validTime(fromTime) || !validTime(toTime)) {
      setError('请输入 00:00 至 23:59 之间的时间');
      return;
    }
    const fromValue = `${fromDate}T${fromTime}:00`;
    const toValue = `${toDate}T${toTime}:59`;
    if (fromValue > toValue) {
      setError('结束时间不能早于开始时间');
      return;
    }
    onApply(fromValue, toValue);
  }

  return (
    <div className="time-picker-backdrop" onMouseDown={onClose}>
      <section className="time-picker-card" role="dialog" aria-modal="true" aria-label={title} onMouseDown={event => event.stopPropagation()}>
        <header className="time-picker-header">
          <div className="time-picker-heading"><span><CalendarDays size={18} /></span><div><h3>{title}</h3><p>选择作品发布的时间范围</p></div></div>
          <button className="time-picker-close" onClick={onClose} aria-label="关闭时间选择"><X size={18} /></button>
        </header>

        <div className="time-range-summary">
          <button className={activeSide === 'from' ? 'active' : ''} onClick={() => setActiveSide('from')}><small>开始时间</small><strong>{fromDate}</strong><span>{fromTime}</span></button>
          <i>至</i>
          <button className={activeSide === 'to' ? 'active' : ''} onClick={() => setActiveSide('to')}><small>结束时间</small><strong>{toDate}</strong><span>{toTime}</span></button>
        </div>

        <div className="time-presets" aria-label="快捷时间范围">
          <button onClick={() => usePreset(0)}>今天</button>
          <button onClick={() => usePreset(6)}>近 7 天</button>
          <button onClick={() => usePreset(29)}>近 30 天</button>
        </div>

        <div className="calendar-panel">
          <div className="calendar-toolbar">
            <button onClick={() => setViewMonth(new Date(viewMonth.getFullYear(), viewMonth.getMonth() - 1, 1))} aria-label="上个月"><ChevronLeft size={18} /></button>
            <strong>{viewMonth.getFullYear()} 年 {viewMonth.getMonth() + 1} 月</strong>
            <button onClick={() => setViewMonth(new Date(viewMonth.getFullYear(), viewMonth.getMonth() + 1, 1))} aria-label="下个月"><ChevronRight size={18} /></button>
          </div>
          <div className="calendar-grid calendar-weekdays">{weekDays.map(day => <span key={day}>{day}</span>)}</div>
          <div className="calendar-grid calendar-days">
            {days.map((day, index) => {
              if (!day) return <span key={`empty-${index}`} />;
              const key = `${viewMonth.getFullYear()}-${pad(viewMonth.getMonth() + 1)}-${pad(day)}`;
              const edge = key === fromDate || key === toDate;
              const inRange = key > fromDate && key < toDate;
              return <button key={key} className={`${edge ? 'selected' : ''} ${inRange ? 'in-range' : ''} ${key === todayKey ? 'today' : ''}`} onClick={() => chooseDate(day)}>{day}</button>;
            })}
          </div>
        </div>

        <div className="time-input-row">
          <Clock3 size={17} />
          <label><span>开始</span><input value={fromTime} inputMode="numeric" maxLength={5} onChange={event => setFromTime(event.target.value)} placeholder="00:00" /></label>
          <label><span>结束</span><input value={toTime} inputMode="numeric" maxLength={5} onChange={event => setToTime(event.target.value)} placeholder="23:59" /></label>
        </div>
        {error && <p className="time-picker-error">{error}</p>}

        <footer className="time-picker-actions"><button onClick={onClose}>取消</button><button className="primary-action" onClick={apply}>应用时间范围</button></footer>
      </section>
    </div>
  );
}
