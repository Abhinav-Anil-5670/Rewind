import { useEffect, useState } from 'react';
import { Text } from 'react-native';
import { sleepLabel } from '../audio/sleep';

export default function SleepIndicator({ timer, compact = false, color }) {
  const [, refresh] = useState(0);
  useEffect(() => {
    if (!timer?.deadline) return;
    const id = setInterval(() => refresh(t => t + 1), 1000);
    return () => clearInterval(id);
  }, [timer]);
  return <Text numberOfLines={1} adjustsFontSizeToFit
    accessibilityLabel={'Sleep Timer ' + sleepLabel(timer)}
    style={{ color, fontVariant: ['tabular-nums'], fontSize: compact ? 11 : 13, marginRight: compact ? 8 : 0 }}>
    {compact ? 'Sleep ' + (timer.track ? '· End' : sleepLabel(timer)) : sleepLabel(timer)}
  </Text>;
}
