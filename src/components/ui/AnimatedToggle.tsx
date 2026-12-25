import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Platform, View } from 'react-native';
import './animatedToggle.css';

export interface AnimatedToggleProps {
  checked: boolean;
  onChange?: (next: boolean) => void;
  size?: 'sm' | 'md';
  disabled?: boolean;
  ariaLabel?: string;
  testID?: string;
  /** Set true when rendered inside an existing clickable row/button (renders non-interactive span). */
  decorative?: boolean;
  className?: string;
  style?: React.CSSProperties;
}

/**
 * Smooth animated monochrome toggle switch for DOM / web JSX.
 * Uses compositor-only transform/opacity with subtle spring overshoot.
 */
export const AnimatedToggle: React.FC<AnimatedToggleProps> = ({
  checked,
  onChange,
  size = 'md',
  disabled = false,
  ariaLabel,
  testID,
  decorative = false,
  className,
  style,
}) => {
  const classes = `ta-toggle${className ? ` ${className}` : ''}`;
  const thumb = <span className="ta-toggle-thumb" aria-hidden="true" />;

  if (decorative || !onChange) {
    return (
      <span
        className={classes}
        data-checked={checked ? 'true' : 'false'}
        data-size={size}
        data-testid={testID}
        aria-hidden="true"
        style={style}
      >
        {thumb}
      </span>
    );
  }

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      className={classes}
      data-checked={checked ? 'true' : 'false'}
      data-size={size}
      data-testid={testID}
      style={style}
      onClick={(e) => {
        e.stopPropagation();
        if (!disabled) onChange(!checked);
      }}
    >
      {thumb}
    </button>
  );
};

export interface AnimatedRadioDotProps {
  checked: boolean;
  className?: string;
  style?: React.CSSProperties;
}

/**
 * Smooth animated monochrome radio dot for unboxed selection rows.
 */
export const AnimatedRadioDot: React.FC<AnimatedRadioDotProps> = ({
  checked,
  className,
  style,
}) => (
  <span
    className={`ta-radio${className ? ` ${className}` : ''}`}
    data-checked={checked ? 'true' : 'false'}
    aria-hidden="true"
    style={style}
  >
    <span className="ta-radio-dot" />
  </span>
);

export interface NativeAnimatedToggleProps {
  checked: boolean;
  size?: 'sm' | 'md';
  /** Optional explicit colors; defaults to theme-adaptive monochrome. */
  trackOffColor?: string;
  trackOnColor?: string;
  thumbOffColor?: string;
  thumbOnColor?: string;
}

/**
 * React Native / React Native Web animated toggle switch (decorative inside Pressable/TouchableOpacity).
 * On web, renders the CSS-driven AnimatedToggle for 60fps compositor transitions.
 * On native, uses Animated.spring on translateX + scale.
 */
export const NativeAnimatedToggle: React.FC<NativeAnimatedToggleProps> = ({
  checked,
  size = 'md',
  trackOffColor = '#DCDCDC',
  trackOnColor = '#111111',
  thumbOffColor = '#FAFAFA',
  thumbOnColor = '#FAFAFA',
}) => {
  const isSmall = size === 'sm';
  const trackW = isSmall ? 34 : 40;
  const trackH = isSmall ? 18 : 22;
  const pad = isSmall ? 2 : 3;
  const knob = isSmall ? 14 : 16;
  const shift = trackW - pad * 2 - knob;

  const progress = useRef(new Animated.Value(checked ? 1 : 0)).current;
  const pulse = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (Platform.OS === 'web') return;
    Animated.parallel([
      Animated.spring(progress, {
        toValue: checked ? 1 : 0,
        stiffness: 420,
        damping: 26,
        mass: 0.7,
        useNativeDriver: false,
      }),
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1.12,
          duration: 90,
          easing: Easing.out(Easing.quad),
          useNativeDriver: false,
        }),
        Animated.spring(pulse, {
          toValue: 1,
          stiffness: 380,
          damping: 22,
          useNativeDriver: false,
        }),
      ]),
    ]).start();
  }, [checked, progress, pulse]);

  if (Platform.OS === 'web') {
    return <AnimatedToggle checked={checked} size={size} decorative />;
  }

  const translateX = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [0, shift],
  });
  const backgroundColor = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [trackOffColor, trackOnColor],
  });
  const thumbColor = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [thumbOffColor, thumbOnColor],
  });

  return (
    <Animated.View
      style={{
        width: trackW,
        height: trackH,
        borderRadius: 999,
        padding: pad,
        backgroundColor,
        justifyContent: 'center',
      }}
    >
      <Animated.View
        style={{
          width: knob,
          height: knob,
          borderRadius: 999,
          backgroundColor: thumbColor,
          transform: [{ translateX }, { scaleX: pulse }],
        }}
      />
    </Animated.View>
  );
};

export interface NativeAnimatedRadioDotProps {
  checked: boolean;
  activeColor?: string;
  inactiveColor?: string;
}

/**
 * Cross-platform smooth animated radio dot for React Native screens/modals.
 */
export const NativeAnimatedRadioDot: React.FC<NativeAnimatedRadioDotProps> = ({
  checked,
  activeColor = '#111111',
  inactiveColor = '#B5B5B5',
}) => {
  const scale = useRef(new Animated.Value(checked ? 1 : 0)).current;

  useEffect(() => {
    if (Platform.OS === 'web') return;
    Animated.spring(scale, {
      toValue: checked ? 1 : 0,
      stiffness: 460,
      damping: 24,
      useNativeDriver: true,
    }).start();
  }, [checked, scale]);

  if (Platform.OS === 'web') {
    return <AnimatedRadioDot checked={checked} />;
  }

  return (
    <View
      style={{
        width: 18,
        height: 18,
        borderRadius: 999,
        borderWidth: 1.5,
        borderColor: checked ? activeColor : inactiveColor,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Animated.View
        style={{
          width: 8,
          height: 8,
          borderRadius: 999,
          backgroundColor: activeColor,
          opacity: scale,
          transform: [{ scale }],
        }}
      />
    </View>
  );
};
