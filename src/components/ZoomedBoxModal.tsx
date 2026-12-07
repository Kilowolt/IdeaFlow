import React, { useEffect } from 'react';
import { Minimize2, X } from 'lucide-react';

interface ZoomedBoxModalProps {
  isOpen: boolean;
  onClose: () => void;
  kicker: string;
  title: string;
  subtitle?: string;
  accentTone?: 'sea' | 'leaf' | 'amber';
  headerActions?: React.ReactNode;
  footer?: React.ReactNode;
  children: React.ReactNode;
}

const TONE_STYLES: Record<
  'sea' | 'leaf' | 'amber',
  { topBar: string; border: string; kickerText: string; surfaceBg: string }
> = {
  sea: {
    topBar: 'from-[#2E7D96] via-[#5DA4BA] to-[#4A9369]',
    border: 'border-[#8FC1CF]',
    kickerText: 'text-[#1C5D73]',
    surfaceBg: 'bg-[#F5FAFA]',
  },
  leaf: {
    topBar: 'from-[#4A9369] via-[#6BA87D] to-[#2E7D96]',
    border: 'border-[#8FC4A3]',
    kickerText: 'text-[#2E6B4B]',
    surfaceBg: 'bg-[#F4FAF6]',
  },
  amber: {
    topBar: 'from-[#B78338] via-[#D9B67D] to-[#4A9369]',
    border: 'border-[#D9B67D]',
    kickerText: 'text-[#8B581E]',
    surfaceBg: 'bg-[#FCF9F2]',
  },
};

export const ZoomedBoxModal: React.FC<ZoomedBoxModalProps> = ({
  isOpen,
  onClose,
  kicker,
  title,
  subtitle,
  accentTone = 'sea',
  headerActions,
  footer,
  children,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const tone = TONE_STYLES[accentTone];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#10252A]/45 p-4 backdrop-blur-sm transition-opacity duration-150 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="zoomed-box-title"
      onClick={onClose}
    >
      <div
        className={`relative flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border ${tone.border} bg-white text-[#172B30] shadow-[0_24px_60px_rgba(18,38,43,0.24)]`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className={`h-2 w-full shrink-0 bg-gradient-to-r ${tone.topBar}`} />

        {/* Đầu hộp phóng to */}
        <div className={`flex items-start justify-between gap-4 border-b border-[#DCEBED] ${tone.surfaceBg} px-6 py-5 sm:px-8`}>
          <div className="min-w-0">
            <div className={`text-sm font-semibold ${tone.kickerText}`}>{kicker}</div>
            <h2
              id="zoomed-box-title"
              className="mt-1 font-display text-2xl font-bold leading-snug text-[#12262B] sm:text-[26px]"
            >
              {title}
            </h2>
            {subtitle && <p className="mt-1 text-sm text-[#4B646B]">{subtitle}</p>}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {headerActions}
            <button
              type="button"
              onClick={onClose}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#B7D4DB] bg-white px-3.5 py-2 text-sm font-medium text-[#1C5D73] transition-colors hover:bg-[#EAF4F6] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2E7D96] whitespace-nowrap"
              aria-label="Thu nhỏ hộp"
            >
              <Minimize2 className="h-4 w-4" />
              <span className="hidden sm:inline">Thu nhỏ</span>
              <X className="h-4 w-4 sm:hidden" />
            </button>
          </div>
        </div>

        {/* Nội dung phóng to dễ đọc */}
        <div className="flex-1 overflow-y-auto px-6 py-6 sm:px-8">{children}</div>

        {/* Chân hộp (nếu có) */}
        {footer && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#DCEBED] bg-[#F7FBFA] px-6 py-4 sm:px-8">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
};
