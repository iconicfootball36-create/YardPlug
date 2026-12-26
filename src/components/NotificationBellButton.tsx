import React from 'react';
import { Bell } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useMarketplace } from '../app/MarketplaceContext';

interface NotificationBellButtonProps {
  className?: string;
}

export const NotificationBellButton: React.FC<NotificationBellButtonProps> = ({ className = '' }) => {
  const { unreadCount } = useMarketplace();

  return (
    <Link
      to="/notifications"
      aria-label={unreadCount > 0 ? `Notifications (${unreadCount} unread)` : 'Notifications'}
      className={`relative w-10 h-10 rounded-full flex items-center justify-center text-[#172C35] hover:bg-slate-100 transition-colors shrink-0 ${className}`}
    >
      <Bell className="w-5 h-5" />
      {unreadCount > 0 && (
        <span className="absolute top-1 right-1 min-w-[17px] h-[17px] px-1 rounded-full bg-[#2457D6] text-white text-[10px] font-bold flex items-center justify-center tabular-nums leading-none">
          {unreadCount > 99 ? '99+' : unreadCount}
        </span>
      )}
    </Link>
  );
};
