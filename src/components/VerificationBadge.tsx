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
