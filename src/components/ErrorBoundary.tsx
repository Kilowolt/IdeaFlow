import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  isChunkLoadError: boolean;
  message: string;
}

function isModuleLoadError(message: string): boolean {
  return /Failed to fetch dynamically imported module|Importing a module script failed|Loading chunk|ChunkLoadError|error loading dynamically imported module/i.test(
    message
  );
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, isChunkLoadError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    const rawMessage = error.message || 'Đã xảy ra lỗi không mong muốn.';
    if (isModuleLoadError(rawMessage)) {
      return {
        hasError: true,
        isChunkLoadError: true,
        message:
          'Một thành phần giao diện tạm thời chưa tải được do kết nối gián đoạn hoặc ứng dụng vừa cập nhật. Em hãy nhấn "Thử lại" hoặc "Tải lại ứng dụng" để tiếp tục.',
      };
    }

    let readable = rawMessage;
    try {
      const parsed = JSON.parse(rawMessage) as {
        error?: string;
        operationType?: string;
        path?: string;
      };
      if (parsed && parsed.error) {
        readable = `Lỗi truy cập dữ liệu (${parsed.operationType || 'firestore'} · ${parsed.path || ''}): ${parsed.error}`;
      }
    } catch {
      // keep original message
    }
    return { hasError: true, isChunkLoadError: false, message: readable };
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
                {this.state.isChunkLoadError
                  ? 'Không thể tải thành phần giao diện'
                  : 'Không thể hoàn tất thao tác dữ liệu'}
              </h1>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-[#435D64]">{this.state.message}</p>
            <div className="mt-6 flex flex-wrap justify-end gap-2">
              {this.state.isChunkLoadError && (
                <button
                  type="button"
                  onClick={() =>
                    this.setState({ hasError: false, isChunkLoadError: false, message: '' })
                  }
                  className="inline-flex items-center gap-2 rounded-lg border border-[#A5CBD6] bg-white px-4 py-2 text-sm font-semibold text-[#1C5D73] hover:bg-[#EAF4F7]"
                >
                  Thử lại
                </button>
              )}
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
