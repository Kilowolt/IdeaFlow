import React from 'react';

export const FloatingNeonBackdrop: React.FC = React.memo(() => {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden [contain:strict]"
    >
      {/* Lưới mảnh dịu mắt sắc biển & lá */}
      <div
        className="absolute inset-0 opacity-45"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(62, 143, 168, 0.08) 1px, transparent 1px), linear-gradient(to bottom, rgba(74, 147, 105, 0.07) 1px, transparent 1px)',
          backgroundSize: '48px 48px',
        }}
      />

      {/* Quầng màu xanh biển dịu chuyển động lên xuống */}
      <div
        className="animate-float-slow absolute top-6 -left-24 h-[420px] w-[420px] rounded-full opacity-55 blur-3xl"
        style={{
          background: 'radial-gradient(circle, rgba(110, 181, 200, 0.48) 0%, rgba(110, 181, 200, 0) 72%)',
        }}
      />

      {/* Quầng màu xanh lá cây dịu chuyển động ngược chiều */}
      <div
        className="animate-float-reverse absolute top-24 -right-24 h-[440px] w-[440px] rounded-full opacity-55 blur-3xl"
        style={{
          background: 'radial-gradient(circle, rgba(126, 186, 145, 0.46) 0%, rgba(126, 186, 145, 0) 72%)',
        }}
      />

      {/* Quầng hòa sắc biển và lá phía dưới */}
      <div
        className="animate-float-updown absolute -bottom-20 left-1/4 h-88 w-88 rounded-full opacity-45 blur-3xl"
        style={{
          background: 'radial-gradient(circle, rgba(110, 181, 200, 0.42) 0%, rgba(126, 186, 145, 0.22) 55%, transparent 75%)',
        }}
      />

      <div
        className="animate-float-slow absolute bottom-4 right-1/4 h-80 w-80 rounded-full opacity-45 blur-3xl"
        style={{
          background: 'radial-gradient(circle, rgba(116, 179, 138, 0.42) 0%, transparent 72%)',
        }}
      />

      {/* Các phần tử hình học & lá cây / sóng biển trôi lên xuống nhẹ nhàng */}
      <div className="animate-float-updown absolute top-28 left-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-[#5DA4BA]/60 bg-[#D7ECEF]/80 shadow-[0_8px_22px_rgba(46,125,150,0.16)] backdrop-blur-xs sm:left-8">
        <div className="h-4 w-4 rounded-full bg-[#3E8FA8]/80" />
      </div>

      <div
        className="animate-float-reverse absolute top-[45%] left-3 flex h-12 w-12 items-center justify-center rounded-full border border-[#6BA87D]/60 bg-[#DAEBE0]/85 shadow-[0_8px_20px_rgba(74,147,105,0.16)] backdrop-blur-xs sm:left-10"
      >
        <svg viewBox="0 0 24 24" className="h-5 w-5 text-[#3D7E57]" fill="currentColor">
          <path d="M17 8C8 10 5.9 16.17 3.82 21.34L5.71 22l1-2.3A4.49 4.49 0 0 0 8 20C19 20 22 3 22 3c-1 2-8 2.25-13 3.25S2 11.5 2 13.5s1.75 3.75 1.75 3.75C7 8 17 8 17 8Z" />
        </svg>
      </div>

      <div
        className="animate-float-slow absolute bottom-20 left-6 flex h-12 w-12 items-center justify-center rounded-xl border border-[#5DA4BA]/55 bg-[#D9EDF2]/80 shadow-[0_8px_20px_rgba(46,125,150,0.14)] sm:left-16"
        style={{ animationDelay: '0.6s' }}
      >
        <div className="h-3.5 w-3.5 rotate-45 rounded-xs bg-[#4C98B0]/80" />
      </div>

      <div className="animate-float-slow absolute top-32 right-4 flex h-12 w-12 items-center justify-center rounded-xl border border-[#6BA87D]/60 bg-[#DCECE1]/85 shadow-[0_8px_20px_rgba(74,147,105,0.16)] sm:right-10">
        <svg viewBox="0 0 24 24" className="h-5 w-5 text-[#4A9369]" fill="currentColor">
          <path d="M17 8C8 10 5.9 16.17 3.82 21.34L5.71 22l1-2.3A4.49 4.49 0 0 0 8 20C19 20 22 3 22 3c-1 2-8 2.25-13 3.25S2 11.5 2 13.5s1.75 3.75 1.75 3.75C7 8 17 8 17 8Z" />
        </svg>
      </div>

      <div
        className="animate-float-updown absolute top-[55%] right-3 flex h-16 w-16 items-center justify-center rounded-2xl border border-[#5DA4BA]/60 bg-[#D7ECEF]/80 shadow-[0_8px_24px_rgba(46,125,150,0.18)] sm:right-8"
        style={{ animationDelay: '1.1s' }}
      >
        <svg viewBox="0 0 24 24" className="h-8 w-8">
          <circle cx="6" cy="12" r="2.6" fill="#3E8FA8" />
          <circle cx="18" cy="6.5" r="2.6" fill="#4A9369" />
          <circle cx="18" cy="17.5" r="2.6" fill="#5DA4BA" />
          <path d="M8.5 11L15.5 7.5M8.5 13L15.5 16.5" stroke="#3E8FA8" strokeWidth="1.8" />
        </svg>
      </div>

      <div
        className="animate-float-reverse absolute bottom-14 right-8 flex h-10 w-10 items-center justify-center rounded-full border border-[#6BA87D]/60 bg-[#DAEBE0]/85 shadow-[0_6px_18px_rgba(74,147,105,0.16)] sm:right-20"
        style={{ animationDelay: '0.4s' }}
      >
        <div className="h-3 w-3 rounded-full bg-[#4A9369]/85" />
      </div>

      {/* Dải sóng biển & mầm lá nổi nhịp nhàng ở hai rìa */}
      <div className="animate-float-updown absolute top-1/3 left-[18%] hidden h-20 w-1.5 rounded-full bg-gradient-to-b from-[#4B97B0]/65 to-transparent lg:block" />
      <div className="animate-float-reverse absolute top-1/4 right-[18%] hidden h-24 w-1.5 rounded-full bg-gradient-to-b from-[#559E72]/65 to-transparent lg:block" />
    </div>
  );
});
