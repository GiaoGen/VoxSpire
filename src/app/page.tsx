import type { Metadata } from 'next';
import ErrorBoundary from '@/components/ErrorBoundary';
import GameShell from '@/components/GameShell';

export const metadata: Metadata = {
  title: '言灵之树 · VoxSpire',
  description: '开口即开火的语音驱动密林像素肉鸽 · L0 营地、新手教学、双模式攀登与像素锐利战报',
};

export default function HomePage() {
  return (
    <ErrorBoundary>
      <GameShell />
    </ErrorBoundary>
  );
}
