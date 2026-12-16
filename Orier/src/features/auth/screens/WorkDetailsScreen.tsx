import React from 'react';
import { View, StyleSheet } from 'react-native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { RootStackParamList } from '@navigation/types';
import { Input } from '@components/Input';
import { useAuthStore } from '../authStore';
import { AuthScreen, NextButton, Spacer } from '../components/AuthScreen';
import { useSaveProfile } from '../session';

type Props = NativeStackScreenProps<RootStackParamList, 'WorkDetails'>;

// Both fields optional (design keeps Next enabled on this step)
export const WorkDetailsScreen: React.FC<Props> = ({ navigation }) => {
  const position = useAuthStore(s => s.position);
  const company = useAuthStore(s => s.company);
  const update = useAuthStore(s => s.update);
  const { saving, save } = useSaveProfile();

  return (
    <AuthScreen
      title="Let’s get to know you."
      // Optional step: Skip moves on without saving what was typed
      onSkip={() => !saving && save({ step: 'photo' }, () => navigation.navigate('PhotoUpload'))}
    >
      <View style={styles.form}>
        <Input
          label="Current Position"
          placeholder="Product Designer"
          value={position}
          onChangeText={t => update({ position: t })}
          autoCapitalize="words"
          textContentType="jobTitle"
          maxLength={80}
          containerStyle={styles.gap}
        />
        <Input
          label="Current Company"
          placeholder="Google"
          value={company}
          onChangeText={t => update({ company: t })}
          autoCapitalize="words"
          textContentType="organizationName"
          maxLength={80}
        />
      </View>
      <Spacer />
      <NextButton
        disabled={saving}
        isLoading={saving}
        onPress={() =>
          save({ position: position.trim(), company: company.trim(), step: 'photo' }, () => navigation.navigate('PhotoUpload'))
        }
      />
    </AuthScreen>
  );
};

const styles = StyleSheet.create({
  form: { marginTop: 24 },
  gap: { marginBottom: 32 },
});
