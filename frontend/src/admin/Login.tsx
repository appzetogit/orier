import { useEffect, useState } from 'react';
import { Navigate, useLocation } from 'react-router';
import { Box, Button, Center, Paper, PasswordInput, Stack, Text, TextInput, Title } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { Logo } from '../shared/Logo';
import { checkSession, login, useSession } from './data/api.ts';

export default function Login() {
  const me = useSession(s => s.me);
  const from = (useLocation().state as { from?: string } | null)?.from ?? '/admin';
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (me === undefined) checkSession();
  }, [me]);

  if (me) return <Navigate to={from} replace />;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    login(email.trim(), password).catch((err: Error) => {
      setError(err.message);
      setBusy(false);
      notifications.show({ color: 'red', title: 'Sign in failed', message: err.message });
    });
  };

  return (
    <Center mih="100vh" p="md" style={{ background: 'radial-gradient(1200px 600px at 20% -10%, rgba(35,101,246,.18), transparent), var(--mantine-color-body)' }}>
      <Box w={400} maw="100%">
        <Center mb="lg"><Logo size={40} /></Center>
        <Paper withBorder shadow="md" p="xl" radius="lg" component="form" onSubmit={submit}>
          <Title order={3} mb={4}>Admin sign in</Title>
          <Text size="sm" c="dimmed" mb="lg">Moderate rooms, manage members and keep Orier safe.</Text>
          <Stack>
            <TextInput label="Work email" type="email" autoComplete="username" required value={email} onChange={e => setEmail(e.currentTarget.value)} />
            <PasswordInput label="Password" autoComplete="current-password" required value={password} onChange={e => setPassword(e.currentTarget.value)} error={error} />
            <Button type="submit" fullWidth size="md" loading={busy}>Sign in</Button>
          </Stack>
        </Paper>
      </Box>
    </Center>
  );
}
