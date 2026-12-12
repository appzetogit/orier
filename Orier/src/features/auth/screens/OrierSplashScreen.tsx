import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  StatusBar,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';

const LOGO = require('../../../assets/logosplash.png'); // 480x480, transparent; text = 69% of width
const SPLASH_MS = 2000; // how long the logo stays visible
const MAX_WAIT_MS = 5000; // safety net if the image never loads

export const OrierSplashScreen: React.FC<{ onFinish: () => void }> = ({
  onFinish,
}) => {
  const scale = useRef(new Animated.Value(0.92)).current;
  const [logoReady, setLogoReady] = useState(false);

  // Keep the latest callback without restarting timers when it changes
  const finish = useRef(onFinish);
  finish.current = onFinish;

  // Start the 2s countdown only once the logo is actually on screen
  useEffect(() => {
    if (!logoReady) return;
    Animated.spring(scale, {
      toValue: 1,
      friction: 6,
      useNativeDriver: true,
    }).start();
    const t = setTimeout(() => finish.current(), SPLASH_MS);
    return () => clearTimeout(t);
  }, [logoReady, scale]);

  useEffect(() => {
    const t = setTimeout(() => setLogoReady(true), MAX_WAIT_MS);
    return () => clearTimeout(t);
  }, []);

  // "orier" text ~57% of screen width; text fills 69% of the image -> image = 82% of width
  const { width } = useWindowDimensions();
  const size = Math.round(width * 0.82);

  return (
    <View style={styles.container}>
      <StatusBar barStyle="dark-content" />
      <Animated.Image
        source={LOGO}
        style={{
          width: size,
          height: size,
          opacity: logoReady ? 1 : 0,
          transform: [{ scale }],
        }}
        resizeMode="contain"
        fadeDuration={0}
        onLoad={() => setLogoReady(true)}
        accessibilityLabel="Orier"
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
