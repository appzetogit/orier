import '@mantine/core/styles.css';
import '@mantine/charts/styles.css';
import '@mantine/notifications/styles.css';
import '@mantine/spotlight/styles.css';
import '@mantine/dates/styles.css';
import 'mantine-datatable/styles.css';
import './global.css';

import { lazy, StrictMode, Suspense, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router';
import { Center, Loader, MantineProvider } from '@mantine/core';
import { ModalsProvider } from '@mantine/modals';
import { Notifications } from '@mantine/notifications';
import { theme } from './theme';
import Landing from './landing/Landing';
import LegalPage from './landing/LegalPage';

const page = (load: () => Promise<{ default: React.ComponentType }>) => {
  const C = lazy(load);
  const el: ReactNode = (
    <Suspense fallback={<Center h="60vh"><Loader /></Center>}>
      <C />
    </Suspense>
  );
  return el;
};

const router = createBrowserRouter([
  { path: '/', element: <Landing /> },
  { path: '/terms', element: <LegalPage doc="terms" /> },
  { path: '/privacy', element: <LegalPage doc="privacy" /> },
  { path: '/delete-account', element: page(() => import('./landing/DeleteAccountPage')) },
  { path: '/child-safety', element: page(() => import('./landing/ChildSafetyPage')) },
  { path: '/room/:id', element: page(() => import('./landing/RoomLinkPage')) },
  { path: '/admin/login', element: page(() => import('./admin/Login')) },
  {
    path: '/admin',
    element: page(() => import('./admin/AdminLayout')),
    children: [
      { index: true, element: page(() => import('./admin/pages/Dashboard')) },
      { path: 'users', element: page(() => import('./admin/pages/Users')) },
      { path: 'users/:id', element: page(() => import('./admin/pages/UserDetail')) },
      { path: 'rooms', element: page(() => import('./admin/pages/Rooms')) },
      { path: 'rooms/:id', element: page(() => import('./admin/pages/RoomMonitor')) },
      { path: 'reports', element: page(() => import('./admin/pages/Reports')) },
      { path: 'events', element: page(() => import('./admin/pages/Events')) },
      { path: 'broadcasts', element: page(() => import('./admin/pages/Broadcasts')) },
      { path: 'taxonomy', element: page(() => import('./admin/pages/Taxonomy')) },
      { path: 'legal', element: page(() => import('./admin/pages/Legal')) },
      { path: 'landing/:section', element: page(() => import('./admin/pages/LandingEditor')) },
      { path: 'diagnostics', element: page(() => import('./admin/pages/Diagnostics')) },
      { path: 'operations', element: page(() => import('./admin/pages/Operations')) },
      { path: 'settings', element: page(() => import('./admin/pages/Settings')) },
    ],
  },
  { path: '*', element: <Landing /> },
]);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <MantineProvider theme={theme} defaultColorScheme="light">
      <ModalsProvider>
        <Notifications position="top-right" limit={4} />
        <RouterProvider router={router} />
      </ModalsProvider>
    </MantineProvider>
  </StrictMode>,
);
