import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'Something went wrong.' };
  }

  componentDidCatch(error: Error) {
    console.error('YardPlug UI ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F5F7FA] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white border border-slate-200 rounded-2xl p-8 text-center">
            <h1 className="text-xl font-bold text-[#172C35]">Unable to display this page</h1>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed">
              An unexpected error occurred. Try reloading YardPlug.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-6 w-full min-h-[44px] rounded-xl bg-[#2457D6] text-white text-sm font-semibold hover:bg-[#1B46B3] transition-colors"
            >
              Reload YardPlug
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
