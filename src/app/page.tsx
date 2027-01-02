import type { Metadata } from 'next';
import ErrorBoundary from '@/components/ErrorBoundary';
import GameShell from '@/components/GameShell';

export const metadata: Metadata = {
  title: 'VoxSpire — Speak to Strike',
  description:
    'Voice-driven forest pixel roguelite where your words fire word bullets, shatter boss shields, and climb the World Tree.',
};

export default function HomePage() {
  return (
    <ErrorBoundary>
      <GameShell />
    </ErrorBoundary>
  );
}
