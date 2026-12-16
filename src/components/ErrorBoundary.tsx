import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || 'An unexpected application error occurred.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('ErrorBoundary caught:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F6F8FC] flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-white border border-[#D6E1F2] rounded-2xl p-8 shadow-sm">
            <p className="text-xs font-semibold tracking-wider text-[#B91C1C] uppercase">
              Session Recovery
            </p>
            <h1 className="mt-2 text-2xl font-bold text-[#0B1D3A]">
              Something interrupted the auction room
            </h1>
            <p className="mt-2 text-sm text-[#475569] leading-relaxed">
              {this.state.errorMessage.startsWith('{')
                ? 'A database permission or connectivity error occurred. Please reload or sign in again.'
                : this.state.errorMessage}
            </p>
            <button
              onClick={() => window.location.reload()}
              className="mt-6 px-5 py-2.5 bg-[#0B3B8C] text-white text-sm font-semibold rounded-lg hover:bg-[#092E6E] transition-colors cursor-pointer"
            >
              Reload Auction Arena
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
