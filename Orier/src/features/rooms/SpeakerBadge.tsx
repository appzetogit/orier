import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import MCIcon from 'react-native-vector-icons/MaterialCommunityIcons';
import type { MicState } from './roomSession';

const GREEN = '#22C55E';
const BLUE = '#2365F6';
const GREY = '#94A3B8';
const YELLOW = '#F5B400';
const RED = '#EF4444';
// Relative heights of the 5 bars at rest (design: short-tall-tallest-tall-short)
const BARS = [0.45, 0.75, 1, 0.75, 0.45];

/** Live equalizer: 5 white bars bouncing out of phase while someone talks. */
const SpeakingBars: React.FC<{ size: number }> = ({ size }) => {
  const anims = useRef(BARS.map(() => new Animated.Value(1))).current;

  useEffect(() => {
    const loops = anims.map((v, i) =>
      Animated.loop(
        Animated.sequence([
          Animated.timing(v, {
            toValue: 0.35,
            duration: 260 + i * 70,
            easing: Easing.inOut(Easing.quad),
            useNativeDriver: true,
          }),
          Animated.timing(v, {
            toValue: 1,
            duration: 260 + i * 70,
            easing: Easing.inOut(Easing.quad),
            useNativeDriver: true,
          }),
        ]),
      ),
    );
    loops.forEach(l => l.start());
    return () => loops.forEach(l => l.stop());
  }, [anims]);

  const maxH = size * 0.5;
  return (
    <View style={styles.bars}>
      {BARS.map((h, i) => (
        <Animated.View
          key={i}
          style={[
            styles.bar,
            { height: maxH * h, transform: [{ scaleY: anims[i] }] },
          ]}
        />
      ))}
    </View>
  );
};

const Disc: React.FC<{
  size: number;
  color: string;
  left?: boolean;
  children: React.ReactNode;
}> = ({ size, color, left, children }) => (
  <View
    style={[
      styles.badge,
      left ? styles.left : styles.right,
      {
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: color,
      },
    ]}
  >
    {children}
  </View>
);

/**
 * Avatar badge, bottom right. Colour says who: the host is always green, other speakers blue, a muted speaker grey.
 * The icon says what: bars while talking, a mic when on, a struck-through mic when muted, a red phone while they're on a
 * phone call. A raised hand is yellow: in the same corner for listeners (`mic` null), in the left one for people on stage.
 */
export const SpeakerBadge: React.FC<{
  mic: MicState | null;
  size: number;
  handRaised?: boolean;
  onCall?: boolean;
  host?: boolean;
}> = ({ mic, size, handRaised, onCall, host }) => (
  <>
    {onCall ? (
      <Disc size={size} color={RED}>
        <MCIcon name="phone-in-talk" size={size * 0.58} color="#FFFFFF" />
      </Disc>
    ) : (
      mic && (
        <Disc size={size} color={host ? GREEN : mic === 'off' ? GREY : BLUE}>
          {mic === 'speaking' ? (
            <SpeakingBars size={size} />
          ) : (
            <MCIcon
              name={mic === 'off' ? 'microphone-off' : 'microphone'}
              size={size * 0.58}
              color="#FFFFFF"
            />
          )}
        </Disc>
      )
    )}
    {handRaised && (
      <Disc size={size} color={YELLOW} left={!!mic || onCall}>
        <MCIcon name="hand-back-right" size={size * 0.56} color="#FFFFFF" />
      </Disc>
    )}
  </>
);

const styles = StyleSheet.create({
  badge: {
    position: 'absolute',
    bottom: 0,
    borderWidth: 2,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  right: { right: -2 },
  left: { left: -2 },
  bars: { flexDirection: 'row', alignItems: 'center', gap: 1.5 },
  bar: { width: 2, borderRadius: 1, backgroundColor: '#FFFFFF' },
});
