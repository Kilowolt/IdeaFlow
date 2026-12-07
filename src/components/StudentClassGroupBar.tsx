import React, { useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  LogOut,
  Plus,
  Users,
} from 'lucide-react';
import type { ClassEnrollment } from '../types.ts';
import { RoleTitleBadge } from './RoleTitleBadge.tsx';

interface StudentClassGroupBarProps {
  joinedClasses: ClassEnrollment[];
  selectedClassId?: string;
  onSelectClass?: (classId: string) => void;
  onJoinClassGroup: (joinCode: string) => Promise<ClassEnrollment>;
  onLeaveClassGroup?: (enrollmentId: string) => Promise<void>;
  defaultExpanded?: boolean;
}

export const StudentClassGroupBar: React.FC<StudentClassGroupBarProps> = ({
  joinedClasses,
  selectedClassId,
  onSelectClass,
  onJoinClassGroup,
  onLeaveClassGroup,
  defaultExpanded = false,
}) => {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [joining, setJoining] = useState(false);
  const [confirmLeaveId, setConfirmLeaveId] = useState<string | null>(null);
  const [leavingId, setLeavingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const handleJoinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = joinCodeInput.trim();
    if (!raw) {
      setError('Nhập Mã Nhóm Lớp do Giáo viên cung cấp (VD: CLS-8X4K2M).');
      return;
    }
    setJoining(true);
    setError(null);
    setNotice(null);
    try {
      const joined = await onJoinClassGroup(raw);
      setJoinCodeInput('');
      setExpanded(true);
      onSelectClass?.(joined.classId);
      setNotice(`Đã vào lớp "${joined.className}" (${joined.teacherName}).`);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Không thể tham gia Nhóm Lớp lúc này.'
      );
    } finally {
      setJoining(false);
    }
  };

  const handleLeave = async (enrollment: ClassEnrollment) => {
    if (!onLeaveClassGroup) return;
    setLeavingId(enrollment.id);
    setError(null);
    setNotice(null);
    try {
      await onLeaveClassGroup(enrollment.id);
      setConfirmLeaveId(null);
      setNotice(`Đã rời lớp "${enrollment.className}".`);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Không thể rời Nhóm Lớp lúc này.'
      );
    } finally {
      setLeavingId(null);
    }
  };

  return (
    <section className="rounded-xl border border-[#B7D4DB] bg-white px-4 py-3 shadow-xs">
      <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-2.5">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#EDF6F8] text-[#1C5D73]">
            <Users className="h-3.5 w-3.5" />
          </div>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
            <h2 className="font-display font-semibold text-[#12262B]">
              Nhóm Lớp ({joinedClasses.length})
            </h2>
            <span className="text-[#4B646B]">
              {joinedClasses.length === 0
                ? 'Nhập mã lớp của Giáo viên để nộp bài'
                : 'Chỉ dùng để nộp bài cho đúng Giáo viên'}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <form
            onSubmit={(e) => void handleJoinSubmit(e)}
            className="flex flex-1 flex-wrap items-center gap-1.5 sm:flex-nowrap"
          >
            <input
              type="text"
              aria-label="Nhập Mã Nhóm Lớp"
              value={joinCodeInput}
              onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
              maxLength={32}
              placeholder="Mã lớp (VD: CLS-8X4K2M)"
              className="w-full min-w-[175px] rounded-lg border border-[#B7D4DB] bg-[#FAFDFD] px-2.5 py-1.5 font-mono text-xs text-[#172B30] placeholder:font-sans placeholder:text-[#7E989F] focus:border-[#2E7D96] focus:bg-white focus:outline-none sm:w-48"
            />
            <button
              type="submit"
              disabled={joining || !joinCodeInput.trim()}
              className="inline-flex items-center justify-center gap-1 rounded-lg bg-[#2E7D96] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#23657B] disabled:opacity-50 whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              {joining ? 'Đang vào...' : 'Tham gia'}
            </button>
          </form>

          {joinedClasses.length > 0 && (
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="inline-flex items-center gap-1 rounded-lg border border-[#B7D4DB] bg-[#F7FBFA] px-2.5 py-1.5 text-xs font-medium text-[#3C5860] hover:bg-[#EAF4F6] hover:text-[#1C5D73] whitespace-nowrap"
              aria-label={expanded ? 'Thu gọn danh sách lớp' : 'Xem các lớp đã tham gia'}
            >
              <span>{expanded ? 'Thu gọn' : 'Xem lớp'}</span>
              {expanded ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="mt-2.5 rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800">
          {error}
        </div>
      )}

      {notice && (
        <div className="mt-2.5 flex items-center gap-2 rounded-lg border border-[#8FC4A3] bg-[#EFF8F2] px-3 py-2 text-xs font-medium text-[#2E6B4B]">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {expanded && joinedClasses.length > 0 && (
          <div className="mt-3.5 grid grid-cols-1 gap-2.5 border-t border-[#DCEBED] pt-3.5 sm:grid-cols-2 lg:grid-cols-3">
            {joinedClasses.map((enrollment) => {
              const isSelected = Boolean(selectedClassId && selectedClassId === enrollment.classId);
              return (
                <div
                  key={enrollment.id}
                  className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2.5 text-xs transition-colors ${
                    isSelected
                      ? 'border-[#3B8258] bg-[#EFF8F2]'
                      : 'border-[#CFE1E5] bg-[#FAFDFD]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectClass?.(enrollment.classId)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="truncate font-semibold text-[#12262B]">
                      {enrollment.className}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-[#4B646B]">
                      <span className="font-medium text-[#172B30]">{enrollment.teacherName}</span>
                      <RoleTitleBadge role="teacher" />
                      <span aria-hidden="true">·</span>
                      <span className="font-mono font-semibold text-[#1C5D73]">
                        {enrollment.classId}
                      </span>
                    </div>
                  </button>

                  {onLeaveClassGroup && (
                    confirmLeaveId === enrollment.id ? (
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          disabled={leavingId === enrollment.id}
                          onClick={() => void handleLeave(enrollment)}
                          className="rounded bg-rose-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                        >
                          {leavingId === enrollment.id ? 'Đang rời...' : 'Xác nhận'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmLeaveId(null)}
                          className="rounded border border-[#B7D4DB] bg-white px-1.5 py-1 text-[11px] text-[#3C5860]"
                        >
                          Huỷ
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmLeaveId(enrollment.id)}
                        title="Rời khỏi Nhóm Lớp này"
                        className="inline-flex shrink-0 items-center gap-1 rounded border border-[#D4B68A] bg-white px-2 py-1 text-[11px] font-medium text-[#8A561E] hover:bg-[#FCF6EB]"
                      >
                        <LogOut className="h-3 w-3" />
                        <span>Rời lớp</span>
                      </button>
                    )
                  )}
                </div>
              );
            })}
          </div>
        )}
    </section>
  );
};
