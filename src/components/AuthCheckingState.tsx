import React from 'react';
import { Loader2 } from 'lucide-react';

export const AuthCheckingState: React.FC<{ label?: string }> = ({
  label = 'Restoring your session…',
}) => (
  <div className="max-w-lg mx-auto px-4 pt-12">
    <div className="bg-white border border-slate-200 rounded-3xl p-8 flex flex-col items-center justify-center gap-3 text-center">
      <Loader2 className="w-6 h-6 text-[#2457D6] animate-spin" />
      <p className="text-sm font-medium text-slate-600">{label}</p>
    </div>
  </div>
);
