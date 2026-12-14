import http from '../api/http';
import { AuthResponse } from './auth.service';
import { SESSION_KEY } from '../api/http';

export type Role = 'admin' | 'user';

export interface Account {
  id: string;
  email: string;
  name: string;
  role: Role;
  active: boolean;
  siteCode?: string;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface NewAccount {
  name: string;
  email: string;
  password: string;
  role: Role;
}

const usersService = {
  async getAll(): Promise<Account[]> {
    const { data } = await http.get<Account[]>('/users');
    return data;
  },
  async create(payload: NewAccount): Promise<Account> {
    const { data } = await http.post<Account>('/users', payload);
    return data;
  },
  async update(id: string, changes: Partial<Pick<Account, 'name' | 'role' | 'active'>>): Promise<Account> {
    const { data } = await http.patch<Account>(`/users/${id}`, changes);
    return data;
  },
  async resetPassword(id: string, password: string): Promise<void> {
    await http.post(`/users/${id}/password`, { password });
  },
  /** Cambia la contraseña propia; el servidor devuelve un token nuevo y cierra las demás sesiones. */
  async changeOwnPassword(currentPassword: string, newPassword: string): Promise<AuthResponse> {
    const { data } = await http.post<AuthResponse>('/auth/password', { currentPassword, newPassword });
    localStorage.setItem(SESSION_KEY, JSON.stringify(data));
    return data;
  }
};

export default usersService;
