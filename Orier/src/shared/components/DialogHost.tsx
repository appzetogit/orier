import React from 'react';
import { Linking } from 'react-native';
import { create } from 'zustand';
import { ConfirmModal } from './ConfirmModal';

export interface DialogOptions {
  title: string;
  message?: string;
  /** Face next to the title when the dialog is about a person. */
  photo?: string | null;
  confirmLabel?: string;
  /** Omit for a single-button info dialog. */
  cancelLabel?: string;
  destructive?: boolean;
}

interface DialogState {
  current: (DialogOptions & { resolve: (ok: boolean) => void }) | null;
}

const useDialogStore = create<DialogState>(() => ({ current: null }));

const show = (opts: DialogOptions) =>
  new Promise<boolean>(resolve => {
    // A new dialog replaces any open one (the old promise resolves as cancelled)
    useDialogStore.getState().current?.resolve(false);
    useDialogStore.setState({ current: { ...opts, resolve } });
  });

/** App-styled yes/no confirmation. Resolves true when confirmed. */
export const confirmDialog = (opts: DialogOptions) =>
  show({
    confirmLabel: 'Confirm',
    cancelLabel: 'Cancel',
    ...opts,
  });

/** App-styled single-button message (replaces info-only Alert.alert). */
export const infoDialog = (
  opts: Omit<DialogOptions, 'cancelLabel' | 'destructive'>,
) =>
  show({
    confirmLabel: 'OK',
    ...opts,
    cancelLabel: undefined,
  }).then(() => {});

/**
 * Permission denied: offer "Open Settings" when Android won't ask again,
 * otherwise just explain why it's needed.
 */
export const permissionDialog = (
  title: string,
  message: string,
  neverAskAgain: boolean,
) =>
  neverAskAgain
    ? confirmDialog({
        title,
        message,
        confirmLabel: 'Open Settings',
        cancelLabel: 'Not now',
      }).then(ok => {
        if (ok) Linking.openSettings();
      })
    : infoDialog({ title, message });

/** Failed request → the server's message (already written for people). */
export const showError = (e: unknown, title = 'Something went wrong') =>
  infoDialog({ title, message: e instanceof Error ? e.message : String(e) });

/** Mount once near the app root. */
export const DialogHost: React.FC = () => {
  const current = useDialogStore(s => s.current);
  const finish = (ok: boolean) => {
    current?.resolve(ok);
    useDialogStore.setState({ current: null });
  };
  return (
    <ConfirmModal
      visible={!!current}
      title={current?.title ?? ''}
      message={current?.message ?? ''}
      photo={current?.photo}
      confirmLabel={current?.confirmLabel ?? 'OK'}
      cancelLabel={current?.cancelLabel}
      destructive={current?.destructive}
      onConfirm={() => finish(true)}
      onCancel={() => finish(false)}
    />
  );
};
