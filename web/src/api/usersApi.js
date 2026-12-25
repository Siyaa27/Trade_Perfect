import { api, useMocks } from './client';
import { sleep } from './mockData';

const mockUsers = [
  { userId: 'u-ops-1', username: 'ops_user', name: 'Asha Patil', email: 'ops1@bank.com', role: 'OPS_USER', status: 'ACTIVE', active: true },
  { userId: 'u-ops-2', username: 'ops_user2', name: 'Ravi Shah', email: 'ops2@bank.com', role: 'OPS_USER', status: 'ACTIVE', active: true }
];

export const usersApi = {
  // role: '' for all roles. includeInactive works for System Administrators only.
  async list(role = 'OPS_USER', includeInactive = false) {
    if (useMocks()) { await sleep(); return { items: mockUsers }; }
    const params = {};
    if (role) params.role = role;
    if (includeInactive) params.includeInactive = 'true';
    return (await api.get('/users', { params })).data;
  },
  async create(payload) { return (await api.post('/users', payload)).data; },
  async update(userId, changes) { return (await api.patch(`/users/${userId}`, changes)).data; },
  async resetPassword(userId, newPassword) { return (await api.post(`/users/${userId}/reset-password`, { newPassword })).data; }
};
