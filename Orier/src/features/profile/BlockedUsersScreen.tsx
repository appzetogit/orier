import React from 'react';
import { api, type Card } from '@services/api';
import { Button } from '@components/Button';
import { confirmDialog, showError } from '@components/DialogHost';
import { PeopleList } from './PeopleList';

const unblock = async (p: Card, refetch: () => void) => {
  const ok = await confirmDialog({
    icon: 'account-lock-open-outline',
    title: `Unblock ${p.name}?`,
    message: 'They’ll be able to see your profile, message you and send you connection requests again.',
    confirmLabel: 'Unblock',
  });
  if (!ok) return;
  try {
    await api.setBlocked(p.id, false);
    refetch();
  } catch (e) {
    showError(e, 'Couldn’t unblock');
  }
};

const unblockButton = (p: Card, refetch: () => void) => (
  <Button
    title="Unblock"
    variant="outline"
    size="sm"
    onPress={() => unblock(p, refetch)}
    accessibilityLabel={`Unblock ${p.name}`}
  />
);

export const BlockedUsersScreen: React.FC = () => (
  <PeopleList
    title="Blocked users"
    queryKey="blockedUsers"
    fetch={api.blockedUsers}
    empty="You haven’t blocked anyone."
    right={unblockButton}
  />
);
