import React from 'react';
import {
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/Ionicons';
import { useQuery } from '@tanstack/react-query';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { HomeStackParamList } from '@navigation/types';
import { lightColors } from '@theme/colors';
import { useStyles, useThemeColors } from '@theme/useStyles';
import { api } from '@services/api';
import { EmptyState, QueryState } from '@components/QueryState';
import { RoomCard } from '../home/HomeScreen';
import { usePullToRefresh } from '@hooks/usePullToRefresh';

type Props = NativeStackScreenProps<HomeStackParamList, 'TopicRooms'>;

/** Live rooms for one topic (interest tile), or every live room ("Live now → View all"). */
export const TopicRoomsScreen: React.FC<Props> = ({ navigation, route }) => {
  const styles = useStyles(getStyles);
  const colors = useThemeColors();
  const { interest, title } = route.params;
  const rooms = useQuery({
    queryKey: ['rooms', 'live', interest ?? ''],
    queryFn: () => api.liveRooms(interest),
    refetchInterval: 15_000,
  });
  const pull = usePullToRefresh(rooms.refetch);

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <Pressable
          onPress={navigation.goBack}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Icon name="arrow-back" size={22} color={colors.text} />
        </Pressable>
        <Text style={styles.title} numberOfLines={1}>
          {title}
        </Text>
      </View>
      {!rooms.data ? (
        <QueryState error={rooms.error} onRetry={rooms.refetch} />
      ) : (
        <FlatList
          data={rooms.data}
          keyExtractor={r => r.id}
          renderItem={({ item }) => <RoomCard room={item} />}
          contentContainerStyle={styles.list}
          refreshControl={
            <RefreshControl
              refreshing={pull.refreshing}
              onRefresh={pull.onRefresh}
              tintColor={colors.primary}
            />
          }
          ListEmptyComponent={
            <EmptyState
              icon="mic-off-outline"
              text={`No ${
                interest ? `${title} ` : ''
              }rooms are live right now.\nStart one with the + button.`}
            />
          }
        />
      )}
    </SafeAreaView>
  );
};

const getStyles = (colors: typeof lightColors) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 14,
      paddingHorizontal: 20,
      height: 56,
    },
    title: { flex: 1, fontSize: 20, fontWeight: '800', color: colors.text },
    list: { paddingBottom: 32, flexGrow: 1 },
  });
