import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import Icon from 'react-native-vector-icons/Ionicons';
import { useThemeStore } from '@theme/themeStore';
import { lightColors, darkColors } from '@theme/colors';

interface OrierKeypadProps {
  onKeyPress: (key: string) => void;
  onDelete: () => void;
}

interface KeyData {
  num: string;
  letters?: string;
}

const KEYS: KeyData[] = [
  { num: '1', letters: '' },
  { num: '2', letters: 'ABC' },
  { num: '3', letters: 'DEF' },
  { num: '4', letters: 'GHI' },
  { num: '5', letters: 'JKL' },
  { num: '6', letters: 'MNO' },
  { num: '7', letters: 'PQRS' },
  { num: '8', letters: 'TUV' },
  { num: '9', letters: 'WXYZ' },
];

export const OrierKeypad: React.FC<OrierKeypadProps> = ({
  onKeyPress,
  onDelete,
}) => {
  const theme = useThemeStore(state => state.theme);
  const colors = theme === 'dark' ? darkColors : lightColors;

  return (
    <View style={[styles.container, { backgroundColor: colors.keypadBg }]}>
      <View style={styles.grid}>
        {KEYS.map(item => (
          <TouchableOpacity
            key={item.num}
            activeOpacity={0.7}
            style={[styles.keyButton, { backgroundColor: colors.keypadKeyBg }]}
            onPress={() => onKeyPress(item.num)}
          >
            <Text style={[styles.keyNumber, { color: colors.text }]}>
              {item.num}
            </Text>
            {item.letters ? (
              <Text style={[styles.keyLetters, { color: colors.textMuted }]}>
                {item.letters}
              </Text>
            ) : null}
          </TouchableOpacity>
        ))}

        {/* Empty placeholder for alignment */}
        <View style={styles.keyButtonInvisible} />

        {/* 0 Key */}
        <TouchableOpacity
          activeOpacity={0.7}
          style={[styles.keyButton, { backgroundColor: colors.keypadKeyBg }]}
          onPress={() => onKeyPress('0')}
        >
          <Text style={[styles.keyNumber, { color: colors.text }]}>0</Text>
        </TouchableOpacity>

        {/* Backspace Key */}
        <TouchableOpacity
          activeOpacity={0.7}
          style={[
            styles.keyButton,
            styles.deleteButton,
            { backgroundColor: colors.keypadKeyBg },
          ]}
          onPress={onDelete}
        >
          <Icon name="backspace-outline" size={26} color={colors.text} />
        </TouchableOpacity>
      </View>

      {/* Bottom Bar indicator */}
      <View style={styles.homeIndicatorWrapper}>
        <View
          style={[styles.homeIndicator, { backgroundColor: colors.text }]}
        />
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: 12,
    paddingTop: 12,
    paddingBottom: 8,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 8,
  },
  keyButton: {
    width: '31.5%',
    height: 56,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 1,
  },
  keyButtonInvisible: {
    width: '31.5%',
    height: 56,
  },
  deleteButton: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  keyNumber: {
    fontSize: 22,
    fontWeight: '600',
    lineHeight: 24,
  },
  keyLetters: {
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 1.5,
    marginTop: 2,
  },
  homeIndicatorWrapper: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 14,
    paddingBottom: 6,
  },
  homeIndicator: {
    width: 134,
    height: 4,
    borderRadius: 2,
    opacity: 0.8,
  },
});
