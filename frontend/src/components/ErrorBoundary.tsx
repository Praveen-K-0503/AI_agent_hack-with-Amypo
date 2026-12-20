import { Component, type ErrorInfo, type ReactNode } from "react";

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: "" };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || "An unexpected error occurred.",
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error("AMYPO Campus UI ErrorBoundary caught:", error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          className="min-h-screen flex items-center justify-center px-6"
          style={{ background: "#F4F1EA", color: "#122620" }}
        >
          <div className="max-w-md w-full rounded-2xl bg-white border border-[#DDD6C8] p-8 text-center shadow-sm space-y-4">
            <div className="mx-auto w-12 h-12 rounded-xl bg-[#FDF2DF] text-[#B4690E] flex items-center justify-center text-xl font-bold">
              !
            </div>
            <h1 className="text-[20px] font-semibold">Something went wrong</h1>
            <p className="text-[13px] text-[#5E706A]">
              AMYPO Campus hit an unexpected display error. Your saved data is safe.
            </p>
            {this.state.message && (
              <pre className="text-left text-[11px] bg-[#FAF8F4] border border-[#E6E0D4] rounded-lg p-3 overflow-auto text-[#6A7A74]">
                {this.state.message}
              </pre>
            )}
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full py-2.5 rounded-lg bg-[#122620] text-[#F4F1EA] text-[13.5px] font-semibold hover:bg-[#1B3A30] transition-colors"
            >
              Reload AMYPO Campus
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
