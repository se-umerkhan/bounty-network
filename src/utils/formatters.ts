export function formatTokenAmount(amount: number, symbol = 'ETH'): string {
  const normalized = Number(amount);
  const cleanSymbol = (symbol || 'ETH').trim();
  if (Number.isNaN(normalized)) return `0.00 ${cleanSymbol}`;
  const maxDecimals = cleanSymbol === 'USDC' || cleanSymbol === 'USDT' ? 2 : 4;
  const fixed = normalized.toFixed(Math.max(maxDecimals, 4)).replace(/\.?0+$/, '');
  const parts = fixed.split('.');
  const formatted =
    parts.length === 1
      ? `${parts[0]}.00`
      : parts[1].length === 1
        ? `${parts[0]}.${parts[1]}0`
        : fixed;
  return `${formatted} ${cleanSymbol}`;
}

export function formatEth(amount: number): string {
  return formatTokenAmount(amount, 'ETH');
}

export function formatShortDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatRelativeTime(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const absSec = Math.floor(Math.abs(diffMs) / 1000);
  if (absSec < 60) return 'Just now';
  const mins = Math.floor(absSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

export function formatCountdownParts(deadlineIso: string, nowMs = Date.now()): {
  isExpired: boolean;
  isUrgent: boolean;
  label: string;
} {
  const remainingMs = new Date(deadlineIso).getTime() - nowMs;
  if (remainingMs <= 0) {
    return { isExpired: true, isUrgent: false, label: 'Ended' };
  }
  const totalSeconds = Math.floor(remainingMs / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  const hh = String(hours).padStart(2, '0');
  const mm = String(minutes).padStart(2, '0');
  const ss = String(seconds).padStart(2, '0');

  return {
    isExpired: false,
    isUrgent: hours < 6,
    label: `${hh}h ${mm}m ${ss}s`,
  };
}
