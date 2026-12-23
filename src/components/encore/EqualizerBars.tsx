import React from 'react';
import {
  AudioPulseBars,
  type AudioPlaybackVisualState,
} from '../../motion/components/AudioPulseBars';

export const EqualizerBars: React.FC<{
  color?: string;
  state?: AudioPlaybackVisualState;
  size?: number;
}> = ({ color = '#348888', state = 'playing', size = 14 }) => (
  <AudioPulseBars state={state} color={color} size={size} />
);
