import { useEffect, useState } from 'react';
import { formatClock } from '../lib/text';

export function ClockText({ className = '' }: { className?: string }) {
  const [time, setTime] = useState(() => formatClock(Date.now()));
  useEffect(() => {
    const timer = setInterval(() => {
      setTime(formatClock(Date.now()));
    }, 5000);
    return () => {
      clearInterval(timer);
    };
  }, []);
  return <time className={`clock ${className}`.trim()}>{time}</time>;
}
