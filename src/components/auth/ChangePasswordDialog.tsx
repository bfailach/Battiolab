import React, { useState } from 'react';
import { TextField } from '@mui/material';
import FormDialog, { FormGrid, Full } from '../shared/FormDialog';
import usersService from '../../services/users.service';
import { useAuth } from '../../contexts/AuthContext';
import { useUI } from '../../contexts/UIContext';
import { validatePassword } from '../../utils/validation';

/** Cambio de la contraseña propia desde el menú de cuenta. */
const ChangePasswordDialog: React.FC<{ open: boolean; onClose: () => void }> = ({ open, onClose }) => {
  const { setSession } = useAuth();
  const { notify } = useUI();
  const [form, setForm] = useState({ current: '', next: '', confirm: '' });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const close = () => {
    setForm({ current: '', next: '', confirm: '' });
    setError(null);
    onClose();
  };

  const submit = async () => {
    const problem =
      (!form.current && 'Escribe tu contraseña actual') ||
      validatePassword(form.next) ||
      (form.next !== form.confirm && 'La confirmación no coincide con la nueva contraseña') ||
      (form.next === form.current && 'La nueva contraseña debe ser distinta de la actual');
    if (problem) return setError(problem);
    setSaving(true);
    try {
      setSession(await usersService.changeOwnPassword(form.current, form.next));
      notify('Contraseña cambiada. Se cerraron tus otras sesiones');
      close();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <FormDialog open={open} title="Cambiar contraseña" submitLabel="Cambiar" onClose={close} onSubmit={submit} submitting={saving} error={error} maxWidth="xs">
      <FormGrid columns={1}>
        <TextField label="Contraseña actual" type="password" autoComplete="current-password" value={form.current} onChange={(e) => setForm({ ...form, current: e.target.value })} autoFocus />
        <TextField
          label="Nueva contraseña"
          type="password"
          autoComplete="new-password"
          value={form.next}
          onChange={(e) => setForm({ ...form, next: e.target.value })}
          helperText="Mínimo 8 caracteres, con letras y números"
        />
        <Full>
          <TextField label="Confirmar nueva contraseña" type="password" autoComplete="new-password" value={form.confirm} onChange={(e) => setForm({ ...form, confirm: e.target.value })} fullWidth />
        </Full>
      </FormGrid>
    </FormDialog>
  );
};

export default ChangePasswordDialog;
