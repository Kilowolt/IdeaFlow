import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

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
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let readable = error.message || 'Đã xảy ra lỗi không mong muốn.';
    try {
      const parsed = JSON.parse(error.message) as { error?: string; operationType?: string; path?: string };
      if (parsed && parsed.error) {
        readable = `Lỗi truy cập dữ liệu (${parsed.operationType || 'firestore'} · ${parsed.path || ''}): ${parsed.error}`;
      }
    } catch {
      // keep original message
    }
    return { hasError: true, message: readable };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('IdeaFlow ErrorBoundary caught error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-[#EEF5F4] px-6 py-12 text-[#172B30]">
          <div className="w-full max-w-lg rounded-2xl border border-[#A5CBD6] bg-white p-8 shadow-lg">
            <div className="flex items-center gap-3 text-[#9A6324]">
              <AlertTriangle className="h-6 w-6 shrink-0" />
              <h1 className="font-display text-xl font-bold text-[#12262B]">
                Không thể hoàn tất thao tác dữ liệu
              </h1>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-[#435D64]">{this.state.message}</p>
            <div className="mt-6 flex justify-end">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="inline-flex items-center gap-2 rounded-lg bg-[#2E7D96] px-4 py-2 text-sm font-semibold text-white hover:bg-[#23657B]"
              >
                <RefreshCw className="h-4 w-4" />
                Tải lại ứng dụng
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
