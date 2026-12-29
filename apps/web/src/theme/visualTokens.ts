import type { DeskVisualState } from '@agent-studio/shared';

export type StudioThemeMode = 'daylight' | 'midnight';

export interface VisualStateTheme {
  readonly label: string;
  readonly hex: string;
  readonly lightPillClass: string;
  readonly darkPillClass: string;
  readonly dotClass: string;
  readonly isBusy: boolean;
}

export const VISUAL_STATE_THEMES: Record<DeskVisualState, VisualStateTheme> = {
  idle: {
    label: 'Sẵn sàng',
    hex: '#64748b',
    lightPillClass: 'bg-slate-100 text-slate-700 border-slate-300',
    darkPillClass: 'bg-slate-800/90 text-slate-200 border-slate-600/60',
    dotClass: 'bg-slate-400',
    isBusy: false,
  },
  thinking: {
    label: 'Đang suy luận',
    hex: '#0284c7',
    lightPillClass: 'bg-sky-50 text-sky-800 border-sky-300',
    darkPillClass: 'bg-sky-950/90 text-sky-200 border-sky-500/60',
    dotClass: 'bg-sky-500 animate-pulse',
    isBusy: true,
  },
  reading: {
    label: 'Đang đọc code',
    hex: '#2563eb',
    lightPillClass: 'bg-blue-50 text-blue-800 border-blue-300',
    darkPillClass: 'bg-blue-950/90 text-blue-200 border-blue-500/60',
    dotClass: 'bg-blue-500 animate-pulse',
    isBusy: true,
  },
  editing: {
    label: 'Đang sửa file',
    hex: '#7c3aed',
    lightPillClass: 'bg-violet-50 text-violet-800 border-violet-300',
    darkPillClass: 'bg-violet-950/90 text-violet-200 border-violet-500/60',
    dotClass: 'bg-violet-500 animate-ping',
    isBusy: true,
  },
  running_cmd: {
    label: 'Đang chạy lệnh',
    hex: '#0d9488',
    lightPillClass: 'bg-teal-50 text-teal-800 border-teal-300',
    darkPillClass: 'bg-teal-950/90 text-teal-200 border-teal-500/60',
    dotClass: 'bg-teal-500 animate-pulse',
    isBusy: true,
  },
  waiting_approval: {
    label: 'Chờ anh duyệt',
    hex: '#ca8a04',
    lightPillClass: 'bg-yellow-50 text-yellow-800 border-yellow-400',
    darkPillClass: 'bg-yellow-950/90 text-yellow-200 border-yellow-500/60',
    dotClass: 'bg-yellow-500 animate-bounce',
    isBusy: true,
  },
  interrupted: {
    label: 'Đã tạm ngắt',
    hex: '#ea580c',
    lightPillClass: 'bg-orange-50 text-orange-800 border-orange-300',
    darkPillClass: 'bg-orange-950/90 text-orange-200 border-orange-500/60',
    dotClass: 'bg-orange-500',
    isBusy: false,
  },
  done: {
    label: 'Hoàn thành',
    hex: '#16a34a',
    lightPillClass: 'bg-emerald-50 text-emerald-800 border-emerald-300',
    darkPillClass: 'bg-emerald-950/90 text-emerald-200 border-emerald-500/60',
    dotClass: 'bg-emerald-500',
    isBusy: false,
  },
  error: {
    label: 'Gặp lỗi',
    hex: '#dc2626',
    lightPillClass: 'bg-rose-50 text-rose-800 border-rose-300',
    darkPillClass: 'bg-rose-950/90 text-rose-200 border-rose-500/60',
    dotClass: 'bg-rose-500',
    isBusy: false,
  },
};

export function getPillClass(theme: VisualStateTheme, mode: StudioThemeMode): string {
  return mode === 'daylight' ? theme.lightPillClass : theme.darkPillClass;
}
