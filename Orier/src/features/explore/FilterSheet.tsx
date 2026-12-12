import React, { useEffect, useState } from 'react';
import {
  Modal,
  View,
  Text,
  Pressable,
  ScrollView,
  StyleSheet,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/Ionicons';
import { Button } from '@components/Button';
import { lightColors } from '@theme/colors';
import { useStyles, useThemeColors } from '@theme/useStyles';
import { useConfig } from '@hooks/useConfig';

/** Filters as the search API takes them ('Any' = not sent). */
export const searchParams = (f: Filters) => ({
  location: f.location ?? undefined,
  experience: EXPERIENCE[f.experience],
  gender: f.gender === 'Any' ? undefined : f.gender,
});

// Chip label → the server's experience bucket
const EXPERIENCE: Record<string, string | undefined> = {
  Any: undefined,
  '0-1 Year': '0-1',
  '1-3 Years': '1-3',
  '3-5 Years': '3-5',
  '5+ Years': '5+',
};
const GENDERS = ['Any', 'Male', 'Female'];

export interface Filters {
  location: string | null;
  experience: string;
  gender: string;
}

export const DEFAULT_FILTERS: Filters = {
  location: null,
  experience: 'Any',
  gender: 'Any',
};

interface Props {
  visible: boolean;
  value: Filters;
  onClose: () => void;
  onSave: (f: Filters) => void;
}

export const FilterSheet: React.FC<Props> = ({
  visible,
  value,
  onClose,
  onSave,
}) => {
  const styles = useStyles(getStyles);
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const [draft, setDraft] = useState(value);
  const [locOpen, setLocOpen] = useState(false);
  const locations = useConfig().data?.locations ?? [];
  const set = (p: Partial<Filters>) => setDraft(d => ({ ...d, ...p }));

  // Discard unsaved edits each time the sheet opens
  useEffect(() => {
    if (visible) {
      setDraft(value);
      setLocOpen(false);
    }
  }, [visible, value]);

  const chips = (
    options: string[],
    selected: string,
    onPick: (o: string) => void,
  ) =>
    options.map(o => {
      const on = o === selected;
      return (
        <Pressable
          key={o}
          onPress={() => onPick(o)}
          style={[styles.chip, on && styles.chipOn]}
          accessibilityRole="button"
          accessibilityState={{ selected: on }}
        >
          {on && <Icon name="checkmark" size={14} color="#FFFFFF" />}
          <Text style={[styles.chipText, on && styles.chipTextOn]}>{o}</Text>
        </Pressable>
      );
    });

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onClose}
    >
      <Pressable
        style={styles.backdrop}
        onPress={onClose}
        accessibilityLabel="Close"
      />
      <View style={styles.flex} pointerEvents="box-none">
        <View style={[styles.sheet, { paddingBottom: insets.bottom + 20 }]}>
          <View style={styles.header}>
            <Text style={styles.heading}>Filter</Text>
            <Pressable
              onPress={() => setDraft(DEFAULT_FILTERS)}
              hitSlop={8}
              accessibilityRole="button"
            >
              <Text style={styles.clear}>Clear All</Text>
            </Pressable>
          </View>

          <ScrollView showsVerticalScrollIndicator={false}>
            <Text style={styles.label}>Location</Text>
            <Pressable
              style={[styles.select, locOpen && styles.selectOpen]}
              onPress={() => setLocOpen(o => !o)}
              accessibilityRole="button"
              accessibilityLabel="Select location"
            >
              <Text
                style={[
                  styles.selectText,
                  !draft.location && styles.placeholder,
                ]}
              >
                {draft.location ?? 'Select location'}
              </Text>
              <Icon
                name={locOpen ? 'chevron-up' : 'chevron-down'}
                size={20}
                color={colors.text}
              />
            </Pressable>
            {locOpen && (
              <View style={styles.options}>
                {locations.map(l => (
                  <Pressable
                    key={l}
                    style={styles.option}
                    onPress={() => {
                      set({ location: l });
                      setLocOpen(false);
                    }}
                  >
                    <Text
                      style={[
                        styles.optionText,
                        l === draft.location && styles.optionOn,
                      ]}
                    >
                      {l}
                    </Text>
                    {l === draft.location && (
                      <Icon name="checkmark" size={18} color={colors.primary} />
                    )}
                  </Pressable>
                ))}
              </View>
            )}

            <Text style={styles.label}>Experience level</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.hRow}
            >
              {chips(Object.keys(EXPERIENCE), draft.experience, experience =>
                set({ experience }),
              )}
            </ScrollView>

            <Text style={styles.label}>Gender</Text>
            <View style={styles.wrap}>
              {chips(GENDERS, draft.gender, gender => set({ gender }))}
            </View>

            <Button
              title="Save Filter"
              onPress={() => onSave(draft)}
              style={styles.cta}
              textStyle={styles.ctaText}
            />
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
};

const getStyles = (colors: typeof lightColors) =>
  StyleSheet.create({
    flex: { flex: 1, justifyContent: 'flex-end' },
    backdrop: {
      ...StyleSheet.absoluteFill,
      backgroundColor: 'rgba(15, 23, 42, 0.45)',
    },
    sheet: {
      maxHeight: '85%',
      backgroundColor: colors.surface,
      borderTopLeftRadius: 28,
      borderTopRightRadius: 28,
      paddingHorizontal: 20,
      paddingTop: 24,
    },
    header: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 8,
    },
    heading: { fontSize: 20, fontWeight: '800', color: colors.text },
    clear: { fontSize: 15, fontWeight: '600', color: colors.primary },

    label: {
      fontSize: 16,
      fontWeight: '600',
      color: colors.text,
      marginTop: 20,
      marginBottom: 12,
    },
    wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    hRow: { gap: 8 },
    chip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      height: 32,
      paddingHorizontal: 12,
      borderRadius: 999,
      backgroundColor: colors.chipBg,
    },
    chipOn: { backgroundColor: colors.primary },
    chipText: { fontSize: 13, color: colors.textSecondary },
    chipTextOn: { color: '#FFFFFF', fontWeight: '600' },

    select: {
      height: 50,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: colors.border,
      paddingHorizontal: 18,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    selectOpen: { borderColor: colors.primary },
    selectText: { fontSize: 15, color: colors.text },
    placeholder: { color: colors.textMuted },
    options: {
      marginTop: 8,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: colors.border,
      paddingVertical: 4,
    },
    option: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingHorizontal: 18,
      paddingVertical: 12,
    },
    optionText: { fontSize: 15, color: colors.text },
    optionOn: { color: colors.primary, fontWeight: '600' },

    cta: { marginTop: 32, height: 52, borderRadius: 999 },
    ctaText: { fontSize: 16, fontWeight: '600' },
  });
