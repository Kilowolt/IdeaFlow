import React from 'react';
import { GraduationCap, Shield } from 'lucide-react';

interface RoleTitleBadgeProps {
  role: 'admin' | 'teacher';
  size?: 'xs' | 'sm';
}

export const RoleTitleBadge: React.FC<RoleTitleBadgeProps> = ({ role, size = 'xs' }) => {
  const isSmall = size === 'sm';
  const sizeClass = isSmall ? 'px-2 py-0.5 text-xs' : 'px-1.5 py-0.5 text-[11px]';
  const iconClass = isSmall ? 'h-3.5 w-3.5 shrink-0' : 'h-3 w-3 shrink-0';

  if (role === 'admin') {
    return (
      <span
        className={`inline-flex items-center gap-1 rounded-md border border-[#7EB4C6] bg-[#E3F2F7] font-bold tracking-tight text-[#144B5E] whitespace-nowrap ${sizeClass}`}
      >
        <Shield className={iconClass} />
        <span>Admin</span>
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md border border-[#82B896] bg-[#E5F4EB] font-bold tracking-tight text-[#1F5E3B] whitespace-nowrap ${sizeClass}`}
    >
      <GraduationCap className={iconClass} />
      <span>Giáo viên</span>
    </span>
  );
};
