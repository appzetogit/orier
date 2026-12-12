import React from 'react';
import {
  ActivityIndicator,
  StyleProp,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from 'react-native';
import Icon from 'react-native-vector-icons/Ionicons';
import { useThemeColors } from '@theme/useStyles';
import { ApiError } from '@services/apiClient';
import { Button } from './Button';

/** Loading spinner, or the error with a Retry button. Used wherever a screen waits on the API. */
export const QueryState: React.FC<{
  error?: unknown;
  onRetry?: () => void;
  style?: StyleProp<ViewStyle>;
}> = ({ error, onRetry, style }) => {
  const colors = useThemeColors();
  // A 4xx (ended, not found, removed) is the server's final answer: retrying won't change it
  const status = error instanceof ApiError ? error.status : undefined;
  // …except a full room: a seat frees up as soon as someone leaves
  const full = error instanceof ApiError && error.code === 'room_full';
  const final = !!status && status < 500 && status !== 408 && status !== 429 && !full;
  return (
    <View style={[styles.box, style]}>
      {error ? (
        <>
          <Icon
            name={full ? 'people-outline' : final ? 'alert-circle-outline' : 'cloud-offline-outline'}
            size={40}
            color={colors.textMuted}
          />
          <Text style={[styles.text, { color: colors.textSecondary }]}>
            {error instanceof Error ? error.message : 'Something went wrong'}
          </Text>
          {onRetry && !final && (
            <Button
              title="Try again"
              variant="outline"
              size="sm"
              onPress={onRetry}
              style={styles.retry}
            />
          )}
        </>
      ) : (
        <ActivityIndicator color={colors.primary} />
      )}
    </View>
  );
};

/** Centered message for an empty list. */
export const EmptyState: React.FC<{
  icon: string;
  text: string;
  style?: StyleProp<ViewStyle>;
}> = ({ icon, text, style }) => {
  const colors = useThemeColors();
  return (
    <View style={[styles.box, style]}>
      <Icon name={icon} size={40} color={colors.textMuted} />
      <Text style={[styles.text, { color: colors.textSecondary }]}>{text}</Text>
    </View>
  );
};

const styles = StyleSheet.create({
  box: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
    minHeight: 200,
  },
  text: { marginTop: 12, fontSize: 14, textAlign: 'center', lineHeight: 20 },
  retry: { marginTop: 16, paddingHorizontal: 24 },
});
