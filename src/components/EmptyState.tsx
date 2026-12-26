import React from 'react';
import { LucideIcon } from 'lucide-react';

interface EmptyStateProps {
  Icon: LucideIcon;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  Icon,
  title,
  description,
  actionLabel,
  onAction,
}) => {
  return (
    <div className="bg-white border border-slate-200 rounded-2xl px-6 py-12 text-center">
      <div className="w-12 h-12 rounded-2xl bg-[#F5F7FA] text-[#2457D6] mx-auto flex items-center justify-center">
        <Icon className="w-6 h-6" />
      </div>
      <h3 className="mt-4 text-base font-bold text-[#172C35]">{title}</h3>
      <p className="mt-1.5 text-sm text-slate-600 max-w-sm mx-auto leading-relaxed">
        {description}
      </p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-5 min-h-[44px] px-5 rounded-xl bg-[#2457D6] text-white text-sm font-semibold hover:bg-[#1B46B3] transition-colors"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
};
