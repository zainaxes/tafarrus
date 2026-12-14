import React from 'react';
import { Platform } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

export type DecorativeIoniconsProps = React.ComponentProps<typeof Ionicons>;

/**
 * Renders a Private-Use-Area (PUA) Ionicons glyph strictly hidden from
 * assistive technologies on both web (`aria-hidden="true"`) and React Native
 * (`accessible={false} importantForAccessibility="no" accessibilityElementsHidden`).
 * Interactive parent buttons/controls MUST supply an explicit `aria-label` / `accessibilityLabel`.
 */
export const DecorativeIonicons: React.FC<DecorativeIoniconsProps> = (props) => {
  if (Platform.OS === 'web') {
    return (
      <span
        aria-hidden="true"
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          lineHeight: 0,
          flexShrink: 0,
        }}
      >
        <Ionicons
          {...props}
          accessible={false}
          importantForAccessibility="no"
          accessibilityElementsHidden
        />
      </span>
    );
  }

  return (
    <Ionicons
      {...props}
      accessible={false}
      importantForAccessibility="no"
      accessibilityElementsHidden
    />
  );
};

export default DecorativeIonicons;
