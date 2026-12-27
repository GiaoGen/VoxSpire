import type { Metadata } from 'next';
import BattleCanvas from '@/components/BattleCanvas';

export const metadata: Metadata = {
  title: '言灵之树 · VoxSpire',
  description: '开口即开火的语音驱动密林像素肉鸽 · 阶段 1 L3 树冠叶海可玩演示',
};

export default function HomePage() {
  return <BattleCanvas />;
}
