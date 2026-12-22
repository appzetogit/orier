import FastImage from '@components/FastImage';
import React from 'react';
import {
  View,
  Text,
  Pressable,
  ScrollView,
  StyleSheet,
  Linking,
  TextStyle,
} from 'react-native';
import Icon from 'react-native-vector-icons/Ionicons';
import MCIcon from 'react-native-vector-icons/MaterialCommunityIcons';
import { lightColors } from '@theme/colors';
import { useStyles, useThemeColors } from '@theme/useStyles';
import type { Education, Profile } from '@services/api';
import { formatCount, formatMonth } from '@utils/format';
import { VerifiedBadge } from '@components/VerifiedBadge';

/** What the profile page draws: someone's profile, or yours (no presence / mutuals). */
export type ViewProfile = Pick<
  Profile,
  | 'name'
  | 'avatar'
  | 'verified'
  | 'position'
  | 'company'
  | 'location'
  | 'linkedin'
  | 'instagram'
  | 'bio'
  | 'about'
  | 'photos'
  | 'experiences'
  | 'education'
  | 'connectionsCount'
  | 'thumbsCount'
> &
  Partial<
    Pick<Profile, 'online' | 'mutualCount' | 'mutualNames' | 'mutualAvatars'>
  >;

interface Props {
  profile: ViewProfile;
  /** 'online' = green dot (other people), 'add' = "+" to change photo (me). */
  avatarBadge: 'online' | 'add';
  onAvatarBadgePress?: () => void;
  showMutuals?: boolean;
  /** Button row (Connect/Message or Edit/Share). */
  actions: React.ReactNode;
  /** Makes the Connections count open the list (my own profile). */
  onConnectionsPress?: () => void;
}

/** Wraps matches of each term in its own style ("Product Designer" bold, "Orier" blue, @handles blue). */
const RichText: React.FC<{
  text: string;
  terms: { match: string; style: TextStyle }[];
  style: TextStyle;
}> = ({ text, terms, style }) => {
  const valid = terms.filter(t => t.match);
  const escaped = valid.map(t =>
    t.match.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
  );
  const re = new RegExp(`(${[...escaped, '@[\\w-]+'].join('|')})`, 'g');
  return (
    <Text style={style}>
      {text.split(re).map((part, i) => {
        const term = valid.find(t => t.match === part);
        const mention = !term && /^@[\w-]+$/.test(part);
        return term || mention ? (
          <Text
            key={i}
            style={term ? term.style : { color: lightColors.primary }}
          >
            {part}
          </Text>
        ) : (
          part
        );
      })}
    </Text>
  );
};

export const ProfileView: React.FC<Props> = ({
  profile: p,
  avatarBadge,
  onAvatarBadgePress,
  showMutuals,
  actions,
  onConnectionsPress,
}) => {
  const styles = useStyles(getStyles);
  const colors = useThemeColors();
  const open = (url: string) =>
    url && Linking.openURL(url.startsWith('http') ? url : `https://${url}`);
  // The server sends at most two names
  const names = p.mutualNames ?? [];
  const rest = (p.mutualCount ?? 0) - names.length;

  return (
    <ScrollView
      showsVerticalScrollIndicator={false}
      contentContainerStyle={styles.scroll}
    >
      {/* Avatar + stats */}
      <View style={styles.top}>
        <View style={styles.avatarRing}>
          {p.avatar ? (
            <FastImage source={{ uri: p.avatar }} style={styles.avatar} />
          ) : (
            <View style={[styles.avatar, styles.avatarFallback]}>
              <Text style={styles.initial}>
                {(p.name.trim()[0] ?? 'U').toUpperCase()}
              </Text>
            </View>
          )}
          {avatarBadge === 'online' ? (
            p.online && <View style={styles.online} />
          ) : (
            <Pressable
              onPress={onAvatarBadgePress}
              style={styles.addBadge}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Change profile photo"
            >
              <Icon name="add" size={14} color={colors.text} />
            </Pressable>
          )}
        </View>
        <View style={styles.stats}>
          <Pressable
            style={styles.stat}
            onPress={onConnectionsPress}
            disabled={!onConnectionsPress}
            accessibilityRole={onConnectionsPress ? 'button' : undefined}
            accessibilityLabel={`${p.connectionsCount} ${p.connectionsCount === 1 ? 'connection' : 'connections'}`}
          >
            <Text style={styles.statNum}>
              {formatCount(p.connectionsCount)}
            </Text>
            <Text style={styles.statLabel}>Connections</Text>
          </Pressable>
          <View
            style={styles.stat}
            accessible
            accessibilityLabel={`${p.thumbsCount} thumbs up`}
          >
            <View style={styles.thumbs}>
              <Text style={styles.thumbEmoji}>👍</Text>
              <Text style={styles.statNum}>{formatCount(p.thumbsCount)}</Text>
            </View>
            <Text style={styles.statLabel}>Thumbs up</Text>
          </View>
        </View>
      </View>

      {/* Identity */}
      <View style={styles.nameRow}>
        <Text style={styles.name}>{p.name || 'Your name'}</Text>
        <VerifiedBadge on={p.verified} size={20} />
      </View>
      {!!(p.position || p.company) && (
        <Text style={styles.headline}>
          {p.position}
          {!!p.company && (
            <>
              {p.position ? ' @ ' : ''}
              <Text style={styles.company}>{p.company}</Text>
            </>
          )}
        </Text>
      )}

      <View style={styles.chipsRow}>
        {!!p.location && (
          <View style={styles.locationChip}>
            <MCIcon
              name="map-marker-outline"
              size={14}
              color={colors.textSecondary}
            />
            <Text style={styles.locationText}>{p.location}</Text>
          </View>
        )}
        {!!p.linkedin && (
          <Pressable
            onPress={() => open(p.linkedin)}
            style={[styles.social, { backgroundColor: '#0A66C2' }]}
            accessibilityRole="link"
            accessibilityLabel="LinkedIn"
          >
            <MCIcon name="linkedin" size={14} color="#FFFFFF" />
          </Pressable>
        )}
        {!!p.instagram && (
          <Pressable
            onPress={() => open(p.instagram)}
            style={[styles.social, { backgroundColor: '#E1306C' }]}
            accessibilityRole="link"
            accessibilityLabel="Instagram"
          >
            <MCIcon name="instagram" size={14} color="#FFFFFF" />
          </Pressable>
        )}
      </View>

      {!!p.bio && <RichText text={p.bio} terms={[]} style={styles.bio} />}

      {showMutuals && !!p.mutualCount && (
        <View style={styles.mutuals}>
          <View style={styles.stack}>
            {p.mutualAvatars?.map((uri, i) => (
              <FastImage
                key={uri}
                source={{ uri }}
                style={[styles.stackAvatar, i > 0 && styles.stackOverlap]}
              />
            ))}
          </View>
          <View>
            <Text style={styles.mutualCount}>
              {p.mutualCount} {p.mutualCount === 1 ? 'mutual' : 'mutuals'}
            </Text>
            {!!names.length && (
              <Text style={styles.mutualNames}>
                {rest > 0
                  ? `Including ${names.join(', ')} and ${rest} other${rest > 1 ? 's' : ''}`
                  : names.join(' and ')}
              </Text>
            )}
          </View>
        </View>
      )}

      <View style={styles.actions}>{actions}</View>

      {!!p.about && (
        <>
          <SectionTitle icon="account-details-outline" title="About" />
          <View style={styles.card}>
            <RichText
              text={p.about}
              style={styles.about}
              terms={[
                {
                  match: p.position,
                  style: { fontWeight: '700', color: colors.text },
                },
                {
                  match: p.company,
                  style: { fontWeight: '600', color: colors.primary },
                },
              ]}
            />
          </View>
        </>
      )}

      {p.photos.length > 0 && (
        <>
          <SectionTitle icon="image-multiple-outline" title="Photos" />
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.photos}
            style={styles.photosScroll}
          >
            {p.photos.map((uri, i) => (
              <FastImage
                key={`${uri}-${i}`}
                source={{ uri }}
                style={styles.photo}
              />
            ))}
          </ScrollView>
        </>
      )}

      {p.experiences.length > 0 && (
        <>
          <SectionTitle icon="briefcase-outline" title="Experience" />
          {p.experiences.map(x => (
            <View key={x.id} style={[styles.card, styles.expCard]}>
              <View style={styles.expTop}>
                <Text style={styles.expTitle}>{x.title}</Text>
                <Text style={styles.expDate}>
                  {formatMonth(x.start)} – {formatMonth(x.end)}
                </Text>
              </View>
              <Text style={styles.expCompany}>
                <Text style={styles.expCompanyName}>{x.company}</Text>
                {x.location ? ` – ${x.location}` : ''}
              </Text>
              {!!x.description && (
                <Text style={styles.expDesc}>{x.description}</Text>
              )}
            </View>
          ))}
        </>
      )}

      {!!p.education?.length && (
        <>
          <SectionTitle icon="school" title="Education" />
          {p.education.map(x => (
            <View key={x.id} style={[styles.card, styles.expCard]}>
              <View style={styles.expTop}>
                <Text style={[styles.expTitle, styles.eduSchool]}>{x.school}</Text>
                <Text style={styles.expDate}>{years(x)}</Text>
              </View>
              {!!(x.degree || x.field) && (
                <Text style={styles.expCompany}>
                  {x.degree && x.field
                    ? `${x.degree} in ${x.field}`
                    : x.degree || x.field}
                </Text>
              )}
              {!!x.location && (
                <Text style={styles.eduPlace}>{x.location}</Text>
              )}
            </View>
          ))}
        </>
      )}
    </ScrollView>
  );
};

/** "01/02/2018" … "01/02/2022" → "2018 – 2022" */
const years = (x: Education) => {
  const [s, e] = [x.start.slice(6), x.end.slice(6)];
  return s ? `${s} – ${e || 'Present'}` : e;
};

const SectionTitle: React.FC<{ icon: string; title: string }> = ({
  icon,
  title,
}) => {
  const styles = useStyles(getStyles);
  return (
    <View style={styles.sectionRow}>
      <View style={styles.sectionIcon}>
        <MCIcon name={icon} size={14} color="#FFFFFF" />
      </View>
      <Text style={styles.sectionTitle}>{title}</Text>
    </View>
  );
};

const getStyles = (colors: typeof lightColors) =>
  StyleSheet.create({
    scroll: { paddingHorizontal: 20, paddingBottom: 32 },

    top: { flexDirection: 'row', alignItems: 'center', marginTop: 8 },
    avatarRing: {
      width: 104,
      height: 104,
      borderRadius: 52,
      padding: 4,
      backgroundColor: colors.surface,
      shadowColor: '#0F172A',
      shadowOpacity: 0.08,
      shadowRadius: 10,
      shadowOffset: { width: 0, height: 3 },
      elevation: 3,
    },
    avatar: {
      width: '100%',
      height: '100%',
      borderRadius: 48,
      backgroundColor: colors.border,
    },
    avatarFallback: {
      backgroundColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    initial: { color: '#FFFFFF', fontSize: 36, fontWeight: '700' },
    online: {
      position: 'absolute',
      right: 8,
      bottom: 8,
      width: 14,
      height: 14,
      borderRadius: 7,
      backgroundColor: colors.success,
      borderWidth: 2,
      borderColor: colors.surface,
    },
    addBadge: {
      position: 'absolute',
      right: 4,
      bottom: 6,
      width: 22,
      height: 22,
      borderRadius: 11,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    stats: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
    },
    stat: { alignItems: 'center', paddingHorizontal: 14 },
    thumbs: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    thumbEmoji: { fontSize: 20 },
    statNum: { fontSize: 26, fontWeight: '800', color: colors.text },
    statLabel: { fontSize: 13, color: colors.textSecondary, marginTop: 2 },

    nameRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      marginTop: 14,
    },
    name: {
      fontSize: 26,
      fontWeight: '800',
      color: colors.text,
      letterSpacing: -0.3,
    },
    headline: { marginTop: 2, fontSize: 15, color: colors.textSecondary },
    company: { color: colors.primary, fontWeight: '600' },

    chipsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      marginTop: 10,
    },
    locationChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 999,
      paddingHorizontal: 10,
      paddingVertical: 4,
    },
    locationText: { fontSize: 12, color: colors.textSecondary },
    social: {
      width: 22,
      height: 22,
      borderRadius: 5,
      alignItems: 'center',
      justifyContent: 'center',
    },

    bio: { marginTop: 10, fontSize: 13, lineHeight: 19, color: colors.text },

    mutuals: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      marginTop: 12,
    },
    stack: { flexDirection: 'row' },
    stackAvatar: {
      width: 22,
      height: 22,
      borderRadius: 11,
      borderWidth: 1.5,
      borderColor: colors.surface,
      backgroundColor: colors.border,
    },
    stackOverlap: { marginLeft: -7 },
    mutualCount: { fontSize: 11, fontWeight: '700', color: colors.text },
    mutualNames: { fontSize: 10, color: colors.textSecondary },

    actions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      marginTop: 16,
    },

    sectionRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      marginTop: 24,
      marginBottom: 10,
    },
    sectionIcon: {
      width: 24,
      height: 24,
      borderRadius: 12,
      backgroundColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    sectionTitle: { fontSize: 16, fontWeight: '700', color: colors.text },
    card: {
      backgroundColor: colors.surface,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: colors.borderLight,
      padding: 14,
    },
    about: { fontSize: 13, lineHeight: 20, color: colors.textSecondary },

    photosScroll: { marginHorizontal: -20 },
    photos: { paddingHorizontal: 20, gap: 10 },
    photo: {
      width: 160,
      height: 150,
      borderRadius: 14,
      backgroundColor: colors.border,
    },

    expCard: { marginBottom: 10 },
    expTop: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    expTitle: { fontSize: 14, fontWeight: '700', color: colors.primary },
    expDate: { fontSize: 12, color: colors.textMuted },
    expCompany: { marginTop: 6, fontSize: 12, color: colors.text },
    expCompanyName: { fontWeight: '700' },
    eduSchool: { flex: 1, marginRight: 10 },
    eduPlace: { marginTop: 2, fontSize: 12, color: colors.textMuted },
    expDesc: {
      marginTop: 4,
      fontSize: 12,
      lineHeight: 18,
      color: colors.textSecondary,
    },
  });
