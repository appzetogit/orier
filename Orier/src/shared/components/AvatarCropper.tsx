import React, { useEffect, useRef, useState } from 'react';
import {
  Image,
  Modal,
  PanResponder,
  StatusBar,
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
  type LayoutRectangle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from './Button';

const MAX_ZOOM = 4;
const MARGIN = 24; // around the circle
const DIM = 1000; // the dimming ring's border: wider than any screen
type Pt = { x: number; y: number };
type Size = { w: number; h: number };

/** Keeps the circle (diameter s) inside the image of `img` px shown at scale k, centre moved by t. */
export const clampOffset = (t: Pt, img: Size, k: number, s: number): Pt => {
  const mx = Math.max(0, (img.w * k - s) / 2);
  const my = Math.max(0, (img.h * k - s) / 2);
  return {
    x: Math.min(mx, Math.max(-mx, t.x)),
    y: Math.min(my, Math.max(-my, t.y)),
  };
};

/** The square around the circle as "x,y,w,h" fractions of the upright photo: what POST /media?crop= takes. */
export const cropOf = (img: Size, k: number, s: number, t: Pt) =>
  [
    0.5 - (s / 2 + t.x) / (img.w * k),
    0.5 - (s / 2 + t.y) / (img.h * k),
    s / (img.w * k),
    s / (img.h * k),
  ]
    .map(n => Math.min(1, Math.max(0, n)).toFixed(4))
    .join(',');

/** Fingers on the photo: how many, where their middle is, how far apart the first two are. */
const sample = (e: GestureResponderEvent) => {
  const ts = e.nativeEvent.touches;
  const n = ts.length;
  const p = {
    x: ts.reduce((a, t) => a + t.pageX, 0) / Math.max(1, n),
    y: ts.reduce((a, t) => a + t.pageY, 0) / Math.max(1, n),
  };
  const d =
    n > 1
      ? Math.hypot(ts[0]!.pageX - ts[1]!.pageX, ts[0]!.pageY - ts[1]!.pageY)
      : 0;
  return { n, p, d };
};

/**
 * Full-screen "move and scale" step for a profile photo: drag to place it, pinch to zoom, the circle shows what
 * people will see. Done gives the crop for the upload; a photo it can't measure goes through as it is.
 */
export const AvatarCropper: React.FC<{
  uri: string | null;
  onDone: (uri: string, crop?: string) => void;
  onCancel: () => void;
}> = ({ uri, onDone, onCancel }) => {
  const insets = useSafeAreaInsets();
  const [img, setImg] = useState<Size | null>(null);
  const [area, setArea] = useState<LayoutRectangle | null>(null);
  const [view, setView] = useState({ z: 1, t: { x: 0, y: 0 } });

  useEffect(() => {
    if (!uri) return;
    setImg(null);
    setView({ z: 1, t: { x: 0, y: 0 } });
    Image.getSize(
      uri,
      (w, h) => setImg({ w, h }),
      () => onDone(uri),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uri]);

  // The Modal takes the app's status bar look when it opens, so switch to light icons a frame before it does
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!uri) return;
    const bar = StatusBar.pushStackEntry({ barStyle: 'light-content' });
    const frame = requestAnimationFrame(() => setShown(true));
    return () => {
      cancelAnimationFrame(frame);
      StatusBar.popStackEntry(bar);
      setShown(false);
    };
  }, [uri]);

  const s = area ? Math.min(area.width, area.height) - MARGIN * 2 : 0;
  const base = img && s > 0 ? s / Math.min(img.w, img.h) : 0; // zoom 1 = the photo just covers the circle

  // The responder is made once; it reads the latest layout through this ref
  const live = useRef({ img, area, s, base, view });
  live.current = { img, area, s, base, view };
  const last = useRef<ReturnType<typeof sample> | null>(null);
  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: e => {
        last.current = sample(e);
      },
      onPanResponderMove: e => {
        const now = sample(e);
        const prev = last.current;
        last.current = now;
        const { img: i, area: a, s: d, base: b, view: v } = live.current;
        // A finger landed or lifted: carry on from here next time, so the photo doesn't jump
        if (!i || !a || !b || !prev || prev.n !== now.n) return;
        const z =
          now.n > 1 && prev.d
            ? Math.min(MAX_ZOOM, Math.max(1, (v.z * now.d) / prev.d))
            : v.z;
        const r = z / v.z;
        // Zoom around the point between the fingers, and follow them as they move
        const f = {
          x: now.p.x - (a.x + a.width / 2),
          y: now.p.y - (a.y + a.height / 2),
        };
        const t = {
          x: f.x - (f.x - v.t.x) * r + now.p.x - prev.p.x,
          y: f.y - (f.y - v.t.y) * r + now.p.y - prev.p.y,
        };
        setView({ z, t: clampOffset(t, i, b * z, d) });
      },
      onPanResponderRelease: () => {
        last.current = null;
      },
    }),
  ).current;

  const ready = !!(uri && img && area && base);
  const cx = area ? area.width / 2 : 0;
  const cy = area ? area.height / 2 : 0;

  return (
    <Modal
      visible={shown}
      animationType="fade"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onCancel}
    >
      <View
        style={[
          styles.root,
          { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 16 },
        ]}
      >
        <Text style={styles.title}>Move and scale</Text>
        <Text style={styles.hint}>Drag to position · pinch to zoom</Text>

        <View
          style={styles.area}
          onLayout={e => setArea(e.nativeEvent.layout)}
          {...responder.panHandlers}
        >
          {ready && (
            <>
              <Image
                source={{ uri: uri! }}
                // Full-resolution bitmap, so zooming in stays sharp
                resizeMethod="scale"
                style={[
                  styles.photo,
                  {
                    width: img!.w * base,
                    height: img!.h * base,
                    left: cx - (img!.w * base) / 2,
                    top: cy - (img!.h * base) / 2,
                    transform: [
                      { translateX: view.t.x },
                      { translateY: view.t.y },
                      { scale: view.z },
                    ],
                  },
                ]}
              />
              {/* Dims everything outside the circle */}
              <View
                pointerEvents="none"
                style={[
                  styles.dim,
                  {
                    left: cx - s / 2 - DIM,
                    top: cy - s / 2 - DIM,
                    width: s + DIM * 2,
                    height: s + DIM * 2,
                    borderRadius: s / 2 + DIM,
                  },
                ]}
              />
              <View
                pointerEvents="none"
                style={[
                  styles.ring,
                  {
                    left: cx - s / 2,
                    top: cy - s / 2,
                    width: s,
                    height: s,
                    borderRadius: s / 2,
                  },
                ]}
              />
            </>
          )}
        </View>

        <View style={styles.actions}>
          <Button
            title="Cancel"
            variant="outline"
            onPress={onCancel}
            style={styles.action}
          />
          <Button
            title="Use photo"
            disabled={!ready}
            onPress={() =>
              ready && onDone(uri!, cropOf(img!, base * view.z, s, view.t))
            }
            style={styles.action}
          />
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000000', paddingHorizontal: 20 },
  title: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '700',
    textAlign: 'center',
  },
  hint: { color: '#CBD5E1', fontSize: 13, textAlign: 'center', marginTop: 4 },
  area: { flex: 1, marginVertical: 16, overflow: 'hidden' },
  photo: { position: 'absolute' },
  dim: {
    position: 'absolute',
    borderWidth: DIM,
    borderColor: 'rgba(0, 0, 0, 0.6)',
  },
  ring: { position: 'absolute', borderWidth: 2, borderColor: '#FFFFFF' },
  actions: { flexDirection: 'row', gap: 12 },
  action: { flex: 1 },
});
