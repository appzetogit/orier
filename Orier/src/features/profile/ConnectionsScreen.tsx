import React from 'react';
import { api } from '@services/api';
import { useAppNavigation } from '@navigation/useAppNavigation';
import { PeopleList } from './PeopleList';

export const ConnectionsScreen: React.FC = () => {
  const { openProfile } = useAppNavigation();
  return (
    <PeopleList
      title="Connections"
      queryKey="myConnections"
      fetch={api.myConnections}
      searchPlaceholder="Search connections"
      empty="No connections yet. Connect with people from Home or Explore."
      onPress={openProfile}
    />
  );
};
