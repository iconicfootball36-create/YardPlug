import React from 'react';
import { UserPresence } from '../types/marketplace';
import { getPresenceDisplay } from '../utils/presence';

interface PresenceBadgeProps {
  presence?: UserPresence | null;
  prefix?: string;
  nowMs?: number;
  compact?: boolean;
  className?: string;
}

export const PresenceDot: React.FC<{
  presence?: UserPresence | null;
  nowMs?: number;
  className?: string;
}> = ({ presence, nowMs, className = '' }) => {
  const display = getPresenceDisplay(presence, nowMs);
  return (
    <span
      title={display.label}
      aria-label={display.label}
      className={`inline-block w-2 h-2 rounded-full shrink-0 ${display.dotClass} ${
        display.isActiveNow ? 'ring-2 ring-emerald-500/25' : ''
      } ${className}`}
    />
  );
};

export const PresenceBadge: React.FC<PresenceBadgeProps> = ({
  presence,
  prefix,
  nowMs,
  compact = false,
  className = '',
}) => {
  const display = getPresenceDisplay(presence, nowMs);
  return (
    <span
      className={`inline-flex items-center gap-1.5 text-[11px] font-medium whitespace-nowrap ${display.textClass} ${className}`}
    >
      <span
        className={`w-2 h-2 rounded-full shrink-0 ${display.dotClass} ${
          display.isActiveNow ? 'animate-pulse' : ''
        }`}
      />
      <span>
        {prefix ? `${prefix}: ` : ''}
        {compact ? display.shortLabel : display.label}
      </span>
    </span>
  );
};

interface DualPresenceBarProps {
  sellerPresence?: UserPresence | null;
  buyerPresence?: UserPresence | null;
  nowMs?: number;
  className?: string;
}

/**
 * Displays both Seller and Buyer active status side-by-side, highlighting when both are active.
 */
export const DualPresenceBar: React.FC<DualPresenceBarProps> = ({
  sellerPresence,
  buyerPresence,
  nowMs,
  className = '',
}) => {
  const seller = getPresenceDisplay(sellerPresence, nowMs);
  const buyer = getPresenceDisplay(buyerPresence, nowMs);
  const bothActive = seller.isActiveNow && buyer.isActiveNow;

  if (bothActive) {
    return (
      <div
        className={`inline-flex flex-wrap items-center gap-2 text-[11px] font-semibold text-emerald-800 ${className}`}
      >
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
          Both active now
        </span>
        <span className="text-emerald-300">·</span>
        <span className="font-medium text-emerald-700">Seller &amp; Buyer online</span>
      </div>
    );
  }

  return (
    <div className={`inline-flex flex-wrap items-center gap-x-2.5 gap-y-0.5 ${className}`}>
      <PresenceBadge presence={sellerPresence} prefix="Seller" nowMs={nowMs} />
      <span className="text-slate-300 text-[11px]">·</span>
      <PresenceBadge presence={buyerPresence} prefix="Buyer" nowMs={nowMs} />
    </div>
  );
};
