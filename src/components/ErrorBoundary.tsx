import React from "react";

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: "" };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || "Unexpected application error.",
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F6F8F6] text-[#101813] flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-white border border-[#DCE2DD] rounded-xl p-8 space-y-4">
            <h1 className="font-display text-xl font-bold text-[#B91C1C]">
              Application State Error
            </h1>
            <p className="text-sm text-[#425248] leading-relaxed">
              An error occurred while reading or updating protected workspace data.
            </p>
            <pre className="text-xs font-mono bg-[#F6F8F6] border border-[#DCE2DD] p-3 rounded-lg overflow-x-auto text-[#101813]">
              {this.state.message}
            </pre>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#0D6E4E] hover:bg-[#09573D] rounded-lg cursor-pointer"
            >
              Reload Workspace
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
