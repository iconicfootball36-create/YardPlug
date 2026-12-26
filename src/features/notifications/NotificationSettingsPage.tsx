import React from 'react';
import { ArrowLeft } from 'lucide-react';
import { Link } from 'react-router-dom';
import { NotificationSettingsSection } from './NotificationSettingsSection';

export const NotificationSettingsPage: React.FC = () => {
  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 pt-5 sm:pt-8 space-y-5">
      <div className="flex items-center gap-3">
        <Link
          to="/notifications"
          aria-label="Back to notifications"
          className="w-10 h-10 rounded-xl border border-slate-200 bg-white flex items-center justify-center text-[#172C35] hover:bg-slate-50 shrink-0"
        >
          <ArrowLeft className="w-4 h-4" />
        </Link>
        <div>
          <h1 className="text-2xl font-extrabold text-[#172C35]">Notification settings</h1>
          <p className="text-sm text-slate-600">Control what alerts you receive and on which devices.</p>
        </div>
      </div>
      <NotificationSettingsSection />
    </div>
  );
};
