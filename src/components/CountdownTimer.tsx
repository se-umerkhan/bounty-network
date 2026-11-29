import React, { useEffect, useState } from 'react';
import { Clock } from 'lucide-react';
import { formatCountdownParts } from '../utils/formatters';

interface CountdownTimerProps {
  deadline: string;
  showIcon?: boolean;
  compact?: boolean;
}

export const CountdownTimer: React.FC<CountdownTimerProps> = ({
  deadline,
  showIcon = true,
  compact = false,
}) => {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const remaining = new Date(deadline).getTime() - Date.now();
    if (remaining <= 0) return;

    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);

    return () => window.clearInterval(timer);
  }, [deadline]);

  const { isExpired, isUrgent, label } = formatCountdownParts(deadline, nowMs);

  return (
    <span
      className={`inline-flex items-center gap-1.5 font-mono tabular-nums whitespace-nowrap ${
        compact ? 'text-xs' : 'text-sm'
      } ${
        isExpired
          ? 'text-[#A1A1AA]'
          : isUrgent
            ? 'text-[#F59E0B] font-medium'
            : 'text-[#F5F5F5]'
      }`}
    >
      {showIcon && <Clock className="w-3.5 h-3.5 shrink-0 opacity-75" />}
      {isExpired ? 'Deadline passed' : label}
    </span>
  );
};
