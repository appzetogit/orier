import React from 'react';
import MCIcon from 'react-native-vector-icons/MaterialCommunityIcons';
import { useThemeColors } from '@theme/useStyles';

/** The blue tick next to the name of someone an admin verified; draws nothing for everyone else. */
export const VerifiedBadge: React.FC<{ on?: boolean; size?: number }> = ({ on, size = 14 }) => {
  const colors = useThemeColors();
  return on ? <MCIcon name="check-decagram" size={size} color={colors.primary} accessibilityLabel="Verified" /> : null;
};
