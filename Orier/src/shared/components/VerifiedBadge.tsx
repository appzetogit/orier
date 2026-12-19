import React from 'react';
import { Text, type StyleProp, type TextStyle } from 'react-native';
import MCIcon from 'react-native-vector-icons/MaterialCommunityIcons';
import { useThemeColors } from '@theme/useStyles';

/** The blue tick next to the name of someone an admin verified; draws nothing for everyone else. */
export const VerifiedBadge: React.FC<{ on?: boolean; size?: number }> = ({ on, size = 14 }) => {
  const colors = useThemeColors();
  return on ? <MCIcon name="check-decagram" size={size} color={colors.primary} accessibilityLabel="Verified" /> : null;
};

/** A name under a small picture: two lines, so the tick never cuts the first name short. It stays beside the surname. */
export const TileName: React.FC<{ name: string; verified?: boolean; style: StyleProp<TextStyle> }> = ({ name, verified, style }) => (
  <Text style={style} numberOfLines={2}>
    {name}
    {verified && (name.includes(' ') ? '\u00A0' : ' ')}
    <VerifiedBadge on={verified} size={12} />
  </Text>
);
