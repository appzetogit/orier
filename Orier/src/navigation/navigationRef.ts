import { createNavigationContainerRef } from '@react-navigation/native';
import type { RootStackParamList } from './types';

/** Lets non-component code (sign-out, push taps) navigate. */
export const navigationRef = createNavigationContainerRef<RootStackParamList>();
