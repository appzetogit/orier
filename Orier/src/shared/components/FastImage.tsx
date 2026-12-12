import type React from 'react';
import type { ImageStyle, StyleProp } from 'react-native';
import FastImageBase, { FastImageProps } from '@d11/react-native-fast-image';

// Glide/SDWebImage-backed image with memory + disk cache: remote images load once, then instantly.
// The lib's own ImageStyle type breaks on RN 0.87 types (width/height missing); runtime is fine.
type Props = Omit<FastImageProps, 'style'> & { style?: StyleProp<ImageStyle> };

const FastImage = FastImageBase as unknown as React.ComponentType<Props>;
export default FastImage;

/** Warm the cache so images are already on disk when a screen first renders. */
export const preloadImages = (uris: (string | null | undefined)[]) =>
  FastImageBase.preload(
    [...new Set(uris.filter((u): u is string => !!u?.startsWith('http')))].map(
      uri => ({ uri }),
    ),
  );
