import React, { useState } from 'react';
import { Alert, Box, Button, FormControlLabel, MenuItem, Stack, Switch, TextField, Typography } from '@mui/material';
import PersonAddAlt1OutlinedIcon from '@mui/icons-material/PersonAddAlt1Outlined';
import { LoadGate, PageHeader, Surface } from '../shared/Page';
import FormDialog, { FormGrid, Full } from '../shared/FormDialog';
import DataTable, { Column } from '../shared/DataTable';
import StatusChip from '../shared/StatusChip';
import usersService, { Account, Role } from '../../services/users.service';
import { useLoad } from '../../hooks/useLoad';
import { useUI } from '../../contexts/UIContext';
import { useAuth } from '../../contexts/AuthContext';
import { formatDateTime } from '../../utils/format';
import { validateEmail, validatePassword } from '../../utils/validation';

const roleLabel: Record<Role, string> = { admin: 'Administrador', user: 'Usuario' };

/** Contraseña temporal legible: 10 caracteres con letras y números, sin caracteres que se confunden. */
const tempPassword = () => {
  const letters = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ';
  const digits = '23456789';
  const pick = (set: string) => set[Math.floor(Math.random() * set.length)];
  const chars = Array.from({ length: 8 }, () => pick(letters + digits));
  return `${chars.join('')}${pick(digits)}${pick(letters)}`;
};

const NewAccountDialog: React.FC<{ open: boolean; onClose: () => void; onCreated: (a: Account, password: string) => void }> = ({ open, onClose, onCreated }) => {
  const [form, setForm] = useState({ name: '', email: '', password: tempPassword(), role: 'user' as Role });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    const problem = (!form.name.trim() && 'Escribe el nombre') || validateEmail(form.email, true) || validatePassword(form.password);
    if (problem) return setError(problem);
    setSaving(true);
    try {
      const created = await usersService.create(form);
      onCreated(created, form.password);
      setForm({ name: '', email: '', password: tempPassword(), role: 'user' });
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <FormDialog
      open={open}
      title="Nueva cuenta"
      description="La persona entra con su correo y esta contraseña temporal, y la cambia desde su menú de cuenta."
      submitLabel="Crear cuenta"
      onClose={onClose}
      onSubmit={submit}
      submitting={saving}
      error={error}
    >
      <FormGrid>
        <TextField label="Nombre" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoFocus required />
        <TextField label="Correo" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
        <TextField
          label="Contraseña temporal"
          value={form.password}
          onChange={(e) => setForm({ ...form, password: e.target.value })}
          helperText="Mínimo 8 caracteres, con letras y números"
          InputProps={{ sx: { fontFamily: 'ui-monospace, monospace' } }}
        />
        <TextField select label="Rol" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as Role })}>
          <MenuItem value="user">Usuario: ventas, inventario, clientes y empleados</MenuItem>
          <MenuItem value="admin">Administrador: además, configuración y cuentas</MenuItem>
        </TextField>
      </FormGrid>
    </FormDialog>
  );
};

const EditAccountDialog: React.FC<{
  account: Account | null;
  isSelf: boolean;
  onClose: () => void;
  onSaved: (a: Account) => void;
}> = ({ account, isSelf, onClose, onSaved }) => {
  const { notify } = useUI();
  const [draft, setDraft] = useState<Account | null>(account);
  const [newPassword, setNewPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  React.useEffect(() => {
    setDraft(account);
    setNewPassword('');
    setError(null);
  }, [account]);

  if (!draft || !account) return null;

  const submit = async () => {
    setSaving(true);
    try {
      const changes: Partial<Account> = {};
      if (draft.name !== account.name) changes.name = draft.name;
      if (draft.role !== account.role) changes.role = draft.role;
      if (draft.active !== account.active) changes.active = draft.active;
      const saved = Object.keys(changes).length ? await usersService.update(account.id, changes) : account;
      onSaved(saved);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const reset = async () => {
    const problem = validatePassword(newPassword);
    if (problem) return setError(problem);
    try {
      await usersService.resetPassword(account.id, newPassword);
      notify(`Contraseña restablecida. Compártela con ${account.name}: ${newPassword}`, 'info');
      setNewPassword('');
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <FormDialog open title={account.name} description={account.email} submitLabel="Guardar" onClose={onClose} onSubmit={submit} submitting={saving} error={error}>
      <FormGrid>
        <TextField label="Nombre" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
        <TextField
          select
          label="Rol"
          value={draft.role}
          disabled={isSelf}
          helperText={isSelf ? 'No puedes cambiar tu propio rol' : ' '}
          onChange={(e) => setDraft({ ...draft, role: e.target.value as Role })}
        >
          <MenuItem value="user">Usuario</MenuItem>
          <MenuItem value="admin">Administrador</MenuItem>
        </TextField>
        <Full>
          <FormControlLabel
            control={<Switch checked={draft.active} disabled={isSelf} onChange={(e) => setDraft({ ...draft, active: e.target.checked })} />}
            label={draft.active ? 'Cuenta activa' : 'Cuenta desactivada: no puede iniciar sesión'}
          />
        </Full>
        {!isSelf && (
          <Full>
            <Typography variant="subtitle2" color="text.secondary" sx={{ mb: 1.5 }}>
              Restablecer contraseña
            </Typography>
            <Stack direction="row" spacing={1} alignItems="flex-start">
              <TextField
                label="Nueva contraseña"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                helperText="Cierra las sesiones abiertas de esta cuenta"
                InputProps={{ sx: { fontFamily: 'ui-monospace, monospace' } }}
                sx={{ flex: 1 }}
              />
              <Button onClick={() => setNewPassword(tempPassword())} color="inherit" sx={{ height: 56 }}>
                Generar
              </Button>
              <Button onClick={reset} variant="outlined" disabled={!newPassword} sx={{ height: 56 }}>
                Restablecer
              </Button>
            </Stack>
          </Full>
        )}
      </FormGrid>
    </FormDialog>
  );
};

/** Cuentas de acceso: solo para administradores. */
const UsersPage: React.FC = () => {
  const { notify } = useUI();
  const { user, isAdmin } = useAuth();
  const state = useLoad(() => (isAdmin ? usersService.getAll() : Promise.resolve([] as Account[])), [isAdmin]);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<Account | null>(null);
  const [created, setCreated] = useState<{ email: string; password: string } | null>(null);

  if (!isAdmin) {
    return (
      <>
        <PageHeader title="Usuarios" />
        <Alert severity="info">Solo los administradores pueden ver y administrar las cuentas.</Alert>
      </>
    );
  }

  const columns: Column<Account>[] = [
    {
      key: 'name',
      label: 'Nombre',
      sortValue: (a) => a.name,
      render: (a) => (
        <Box>
          <Typography sx={{ fontWeight: 600 }}>
            {a.name}
            {a.id === user?.user.id ? ' (tú)' : ''}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {a.email}
          </Typography>
        </Box>
      )
    },
    { key: 'role', label: 'Rol', sortValue: (a) => a.role, render: (a) => roleLabel[a.role] || a.role },
    { key: 'status', label: 'Estado', sortValue: (a) => Number(a.active), render: (a) => <StatusChip label={a.active ? 'Activa' : 'Desactivada'} tone={a.active ? 'ok' : 'bad'} /> },
    {
      key: 'login',
      label: 'Último ingreso',
      hideBelow: 'md',
      sortValue: (a) => (a.lastLoginAt ? new Date(a.lastLoginAt).getTime() : 0),
      render: (a) => (a.lastLoginAt ? formatDateTime(a.lastLoginAt) : 'Nunca')
    }
  ];

  return (
    <>
      <PageHeader
        title="Usuarios"
        description="Cuentas con acceso a Battiolab. Las cuentas no se eliminan: se desactivan para conservar quién registró cada venta."
        actions={
          <Button variant="contained" startIcon={<PersonAddAlt1OutlinedIcon />} onClick={() => setCreating(true)}>
            Nueva cuenta
          </Button>
        }
      />
      {created && (
        <Alert severity="success" onClose={() => setCreated(null)} sx={{ mb: 3 }}>
          Cuenta creada. Comparte estos datos con la persona: <b>{created.email}</b>, contraseña <b style={{ fontFamily: 'ui-monospace, monospace' }}>{created.password}</b>
        </Alert>
      )}
      <LoadGate state={state}>
        {(accounts) => (
          <Surface padding={0}>
            <DataTable rows={accounts} columns={columns} rowKey={(a) => a.id} onRowClick={setEditing} initialSort={{ key: 'name', dir: 'asc' }} />
          </Surface>
        )}
      </LoadGate>
      <NewAccountDialog
        open={creating}
        onClose={() => setCreating(false)}
        onCreated={(a, password) => {
          state.setData((list) => [...(list || []), a]);
          setCreating(false);
          setCreated({ email: a.email, password });
        }}
      />
      <EditAccountDialog
        account={editing}
        isSelf={editing?.id === user?.user.id}
        onClose={() => setEditing(null)}
        onSaved={(a) => {
          state.setData((list) => (list || []).map((x) => (x.id === a.id ? a : x)));
          setEditing(null);
          notify('Cuenta actualizada');
        }}
      />
    </>
  );
};

export default UsersPage;
