import { motion } from 'framer-motion';
import { useLingXiStore } from '../store/lingxiStore';
import type { MoodState, WorkState } from '../types';

interface SpiritCharacterProps {
  size?: number;
  bare?: boolean;
}

function getMotionState(mood: MoodState) {
  if (mood === 'anxious') {
    return {
      animate: { x: [0, -4, 4, -4, 4, 0], rotate: [0, -2, 2, -2, 2, 0] },
      transition: { duration: 0.4, repeat: Infinity },
    };
  }

  if (mood === 'tired') {
    return {
      animate: { scale: [1, 0.96, 1], opacity: [1, 0.92, 1] },
      transition: { duration: 2.2, repeat: Infinity, ease: 'easeInOut' },
    };
  }

  return {
    animate: { y: [0, -8, 0] },
    transition: { duration: 3.2, repeat: Infinity, ease: 'easeInOut' },
  };
}

function StatusAccent({ workState, mood }: { workState: WorkState; mood: MoodState }) {
  if (workState === 'meeting') {
    return (
      <>
        <rect x="80" y="20" width="16" height="14" rx="4" fill="#f3f6f7" stroke="#cc8a46" strokeWidth="1.5" />
        <path d="M84 18v5M92 18v5M84 26h12" stroke="#cc8a46" strokeWidth="1.4" strokeLinecap="round" />
      </>
    );
  }

  if (workState === 'overtime') {
    return (
      <>
        <circle cx="90" cy="26" r="10" fill="#f2c75c" opacity="0.95" />
        <path d="M86 26a8 8 0 0 0 8-8 8 8 0 1 1-8 8Z" fill="#d57b42" opacity="0.6" />
      </>
    );
  }

  if (workState === 'working') {
    return <ellipse cx="88" cy="26" rx="10" ry="4" fill="#1f7a8c" opacity="0.18" />;
  }

  if (workState === 'resting') {
    return <path d="M82 28c5 0 5-6 10-6 4 0 4 6 8 6" fill="none" stroke="#6f84a0" strokeWidth="2" strokeLinecap="round" opacity="0.65" />;
  }

  if (mood === 'focused') {
    return <circle cx="88" cy="26" r="4" fill="#1f7a8c" opacity="0.22" />;
  }

  return null;
}

function KingfisherSpirit({ size = 120 }: { size: number }) {
  const { workState, mood } = useLingXiStore();
  const motionState = getMotionState(mood);

  return (
    <motion.div animate={motionState.animate} transition={motionState.transition}>
      <svg width={size} height={size} viewBox="0 0 120 120" aria-hidden="true">
        <defs>
          <linearGradient id="kfWing" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#20788f" />
            <stop offset="55%" stopColor="#2fa8a1" />
            <stop offset="100%" stopColor="#71d0c0" />
          </linearGradient>
          <linearGradient id="kfBody" x1="16%" y1="10%" x2="84%" y2="86%">
            <stop offset="0%" stopColor="#0d4f5c" />
            <stop offset="48%" stopColor="#1f7a8c" />
            <stop offset="78%" stopColor="#2ca89a" />
            <stop offset="100%" stopColor="#f0c86a" />
          </linearGradient>
        </defs>
        <ellipse cx="60" cy="102" rx="24" ry="7" fill="#15323a" opacity="0.12" />
        <path d="M25 57q10-28 27-13-6 6-16 12-5-1-11 1Z" fill="url(#kfWing)" stroke="#d6a867" strokeWidth="1.8" />
        <path d="M36 57q10-21 23-8-5 4-13 8-6-1-10 0Z" fill="url(#kfWing)" stroke="#d6a867" strokeWidth="1.4" opacity="0.88" />
        <ellipse cx="60" cy="65" rx="20" ry="15" fill="url(#kfBody)" stroke="#d6a867" strokeWidth="1.8" />
        <path d="M74 56 97 40v6L79 59Z" fill="#114a56" stroke="#d6a867" strokeWidth="1.4" />
        <ellipse cx="68" cy="58" rx="4.3" ry="5.2" fill="#fff" stroke="#d6a867" strokeWidth="0.9" />
        <circle cx="69" cy="59" r="2.3" fill="#1a1a1a" />
        <circle cx="70" cy="58" r="0.7" fill="#fff" />
        <ellipse cx="60" cy="68" rx="3.2" ry="2" fill="#f0c86a" />
        <path d="M45 70q-5 8-10 18-3 7 3 11 3 2 7-1 5-18 0-28Z" fill="url(#kfBody)" stroke="#d6a867" strokeWidth="1.4" />
        <path d="m55 75 4 11h-7Z" fill="#114a56" stroke="#d6a867" strokeWidth="0.9" />
        <ellipse cx="76" cy="65" rx="7.5" ry="3.8" fill="#f0c86a" opacity="0.55" />
        <StatusAccent workState={workState} mood={mood} />
      </svg>
    </motion.div>
  );
}

function SpiritCharacter({ size = 120, bare = false }: SpiritCharacterProps) {
  return (
    <div className={`spirit-display ${bare ? 'spirit-display-bare' : ''}`}>
      <KingfisherSpirit size={size} />
    </div>
  );
}

export default SpiritCharacter;
