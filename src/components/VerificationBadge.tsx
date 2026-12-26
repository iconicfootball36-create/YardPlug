import {
  AlertCircle,
  BadgeCheck,
  Clock,
  FileEdit,
  SearchCheck,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import type { VendorApplicationStatus } from '../types/marketplace';

function joinClasses(...classes: Array<string | undefined | false>): string {
  return classes.filter(Boolean).join(' ');
}

export interface VerificationBadgeProps {
  status: VendorApplicationStatus;
  showDisclaimer?: boolean;
  size?: 'sm' | 'md';
  className?: string;
}

const BADGE_META: Record<
  VendorApplicationStatus,
  {
    label: string;
    description: string;
    classes: string;
    icon: typeof BadgeCheck;
  }
> = {
  draft: {
    label: 'Draft',
    description: 'Saved locally — not yet submitted for review.',
    classes: 'border-slate-200 bg-slate-100 text-slate-700',
    icon: FileEdit,
  },
  pending: {
    label: 'Pending',
    description: 'Awaiting review by the YardPlug team.',
    classes: 'border-amber-200 bg-amber-50 text-amber-800',
    icon: Clock,
  },
  under_review: {
    label: 'Under Review',
    description: 'Application is currently being checked.',
    classes: 'border-blue-200 bg-blue-50 text-blue-800',
    icon: SearchCheck,
  },
  more_info_required: {
    label: 'More Info Needed',
    description: 'Additional details requested before approval.',
    classes: 'border-orange-200 bg-orange-50 text-orange-800',
    icon: AlertCircle,
  },
  approved: {
    label: 'Verified',
    description:
      'Required checks completed and approved by YardPlug. Verification does not guarantee product quality or vendor performance.',
    classes: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    icon: BadgeCheck,
  },
  rejected: {
    label: 'Rejected',
    description: 'Application was not approved. Review the explanation to resubmit.',
    classes: 'border-rose-200 bg-rose-50 text-rose-800',
    icon: XCircle,
  },
  suspended: {
    label: 'Restricted',
    description: 'Suspended or restricted from publishing and accepting new orders.',
    classes: 'border-rose-300 bg-rose-100 text-rose-900',
    icon: ShieldAlert,
  },
};

export function VerificationBadge({
  status,
  showDisclaimer = false,
  size = 'sm',
  className,
}: VerificationBadgeProps) {
  const meta = BADGE_META[status] || BADGE_META.pending;
  const Icon = meta.icon;

  return (
    <div className={joinClasses('inline-flex flex-col gap-1', className)}>
      <span
        title={meta.description}
        className={joinClasses(
          'inline-flex w-fit items-center gap-1.5 rounded-full border font-semibold whitespace-nowrap',
          size === 'sm' ? 'px-2.5 py-0.5 text-[11px]' : 'px-3 py-1 text-xs',
          meta.classes
        )}
      >
        <Icon className={size === 'sm' ? 'h-3.5 w-3.5' : 'h-4 w-4'} />
        {meta.label}
      </span>
      {showDisclaimer && status === 'approved' && (
        <span className="text-[11px] leading-snug text-slate-500">
          Required checks completed by YardPlug. Does not guarantee product quality or vendor performance.
        </span>
      )}
    </div>
  );
}

export function getStatusLabel(status: VendorApplicationStatus): string {
  return (BADGE_META[status] || BADGE_META.pending).label;
}

export interface VerifiedBlueTickProps {
  showLabel?: boolean;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}

const BlueTickSealSvg: React.FC<{ className?: string }> = ({ className }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    aria-hidden="true"
    className={joinClasses('shrink-0 drop-shadow-[0_1px_1px_rgba(29,155,240,0.28)]', className)}
  >
    <path
      d="M22.25 12c0-1.43-.88-2.67-2.19-3.34.46-1.39.2-2.9-.81-3.91s-2.52-1.27-3.91-.81c-.67-1.31-1.91-2.19-3.34-2.19s-2.67.88-3.34 2.19c-1.39-.46-2.9-.2-3.91.81s-1.27 2.52-.81 3.91C2.63 9.33 1.75 10.57 1.75 12s.88 2.67 2.19 3.34c-.46 1.39-.2 2.9.81 3.91s2.52 1.27 3.91.81c.67 1.31 1.91 2.19 3.34 2.19s2.67-.88 3.34-2.19c1.39.46 2.9.2 3.91-.81s1.27-2.52.81-3.91c1.31-.67 2.19-1.91 2.19-3.34Z"
      fill="#1D9BF0"
    />
    <path
      d="m9.6 12.1 1.75 1.75 3.85-4.1"
      stroke="#FFFFFF"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export function VerifiedBlueTick({
  showLabel = false,
  size = 'sm',
  className,
}: VerifiedBlueTickProps) {
  const iconSize =
    size === 'xs'
      ? 'w-4 h-4'
      : size === 'lg'
        ? 'w-6 h-6'
        : size === 'md'
          ? 'w-5 h-5'
          : 'w-[18px] h-[18px]';
  if (!showLabel) {
    return (
      <span
        className={joinClasses('inline-flex items-center shrink-0', className)}
        title="Verified seller on YardPlug"
        aria-label="Verified seller"
      >
        <BlueTickSealSvg className={iconSize} />
      </span>
    );
  }
  return (
    <span
      title="Verified seller on YardPlug (Blue Tick active)"
      className={joinClasses(
        'inline-flex items-center gap-1.5 rounded-full border border-[#1D9BF0]/45 bg-[#1D9BF0]/12 text-[#0958A8] font-bold tracking-tight whitespace-nowrap shadow-[0_1px_2px_rgba(29,155,240,0.12)]',
        size === 'xs'
          ? 'px-2 py-0.5 text-[10px]'
          : size === 'lg'
            ? 'px-3.5 py-1 text-xs sm:text-sm'
            : size === 'md'
              ? 'px-3 py-1 text-xs'
              : 'px-2.5 py-0.5 text-[11px]',
        className
      )}
    >
      <BlueTickSealSvg className={iconSize} />
      Verified Seller
    </span>
  );
}
