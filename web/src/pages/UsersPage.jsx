import React, { useState } from 'react';
import { Button, Form, Input, Modal, Popconfirm, Select, Space, Switch, Table, Tag, Tooltip, Typography, message } from 'antd';
import { PlusOutlined } from '@ant-design/icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ROLES, ROLE_LABELS, can } from '@tradeperfect/shared';
import { usersApi } from '../api/usersApi';
import { useAuth } from '../auth/AuthContext';
import ApiErrorAlert from '../components/ApiErrorAlert';
import { PASSWORD_RULES } from '../components/ChangePasswordModal';
import { fmtTs } from '../utils/format';

const ROLE_COLOR = { TRADER: 'blue', OPS_USER: 'cyan', OPS_MANAGER: 'purple', ML_ADMIN: 'gold', SYS_ADMIN: 'red' };
const roleOptions = ROLES.map((r) => ({ value: r, label: ROLE_LABELS[r] || r }));

function UserFormModal({ user, onClose }) {
  const [form] = Form.useForm();
  const [error, setError] = useState(null);
  const qc = useQueryClient();
  const isNew = !user;
  const close = () => { form.resetFields(); setError(null); onClose(); };
  const save = useMutation({
    mutationFn: (v) => (isNew ? usersApi.create(v) : usersApi.update(user.userId, v)),
    onSuccess: () => { message.success(isNew ? 'User created.' : 'User updated.'); qc.invalidateQueries({ queryKey: ['users'] }); close(); },
    onError: setError
  });
  const submit = async () => {
    const v = await form.validateFields();
    if (!isNew) {
      const changes = Object.fromEntries(Object.entries(v).filter(([k, val]) => val !== user[k]));
      if (!Object.keys(changes).length) { close(); return; }
      save.mutate(changes);
    } else save.mutate(v);
  };
  return (
    <Modal title={isNew ? 'Create user' : `Edit ${user.username}`} open onCancel={close} onOk={submit}
      okText={isNew ? 'Create user' : 'Save changes'} confirmLoading={save.isPending} destroyOnClose>
      <ApiErrorAlert error={error} />
      <Form form={form} layout="vertical" requiredMark={false} preserve={false}
        initialValues={isNew ? { role: 'TRADER' } : { name: user.name, email: user.email, role: user.role }}>
        {isNew && (
          <Form.Item name="username" label="Username" rules={[{ required: true, message: 'Enter a username' },
            { pattern: /^[a-zA-Z][a-zA-Z0-9._-]{2,29}$/, message: '3-30 chars, start with a letter, use letters, numbers . _ -' }]}>
            <Input autoComplete="off" />
          </Form.Item>
        )}
        <Form.Item name="name" label="Full name" rules={[{ required: true, min: 2, max: 80, message: 'Enter the full name' }]}><Input /></Form.Item>
        <Form.Item name="email" label="Email" rules={[{ required: true, type: 'email', message: 'Enter a valid email' }]}><Input /></Form.Item>
        <Form.Item name="role" label="Role" rules={[{ required: true }]}
          extra={!isNew ? 'Changing the role signs this user out; they sign in again with the new access.' : null}>
          <Select options={roleOptions} />
        </Form.Item>
        {isNew && (
          <Form.Item name="password" label="Temporary password" rules={PASSWORD_RULES} hasFeedback
            extra="Share it privately; the user can change it from the key icon in the header.">
            <Input.Password autoComplete="new-password" />
          </Form.Item>
        )}
      </Form>
    </Modal>
  );
}

function ResetPasswordModal({ user, onClose }) {
  const [form] = Form.useForm();
  const [error, setError] = useState(null);
  const close = () => { form.resetFields(); setError(null); onClose(); };
  const reset = useMutation({
    mutationFn: (v) => usersApi.resetPassword(user.userId, v.newPassword),
    onSuccess: () => { message.success(`Password reset for ${user.username}.`); close(); },
    onError: setError
  });
  return (
    <Modal title={`Reset password · ${user?.username || ''}`} open={!!user} onCancel={close}
      onOk={() => form.validateFields().then((v) => reset.mutate(v))} okText="Reset password" confirmLoading={reset.isPending} destroyOnClose>
      <ApiErrorAlert error={error} />
      <Typography.Paragraph type="secondary">The user is signed out everywhere and must use the new password.</Typography.Paragraph>
      <Form form={form} layout="vertical" requiredMark={false} preserve={false}>
        <Form.Item name="newPassword" label="New password" rules={PASSWORD_RULES} hasFeedback><Input.Password autoComplete="new-password" /></Form.Item>
      </Form>
    </Modal>
  );
}

export default function UsersPage() {
  const { user: me } = useAuth();
  const admin = can(me, 'MANAGE_USERS');
  const qc = useQueryClient();
  const [role, setRole] = useState('');
  const [showInactive, setShowInactive] = useState(false);
  const [editing, setEditing] = useState(undefined);   // undefined = closed, null = new user, object = edit
  const [resetting, setResetting] = useState(null);
  const [error, setError] = useState(null);

  const q = useQuery({ queryKey: ['users', role, showInactive], queryFn: () => usersApi.list(role, admin && showInactive) });
  const toggle = useMutation({
    mutationFn: (u) => usersApi.update(u.userId, { active: !u.active }),
    onSuccess: (r) => { setError(null); message.success(`${r.user.username} is now ${r.user.status}.`); qc.invalidateQueries({ queryKey: ['users'] }); },
    onError: setError
  });

  const columns = [
    { title: 'User ID', dataIndex: 'userId', width: 90 },
    { title: 'Name', dataIndex: 'name' },
    { title: 'Username', dataIndex: 'username' },
    { title: 'Email', dataIndex: 'email', ellipsis: true },
    { title: 'Role', dataIndex: 'role', render: (v) => <Tag color={ROLE_COLOR[v]}>{ROLE_LABELS[v] || v}</Tag> },
    { title: 'Status', dataIndex: 'status', render: (v) => <Tag color={v === 'ACTIVE' ? 'green' : 'default'}>{v}</Tag> },
    { title: 'Last sign-in', dataIndex: 'lastLoginAt', render: (v) => (v ? fmtTs(v) : '—') }
  ];
  if (admin) {
    columns.push({
      title: 'Actions', fixed: 'right', render: (_, u) => {
        const self = u.userId === me.userId;
        return (
          <Space size={4} wrap>
            <Button size="small" onClick={() => setEditing(u)}>Edit</Button>
            <Button size="small" onClick={() => setResetting(u)}>Reset password</Button>
            <Tooltip title={self ? 'You cannot deactivate yourself' : ''}>
              <Popconfirm title={u.active ? `Deactivate ${u.username}? They are signed out at once.` : `Activate ${u.username}?`}
                onConfirm={() => toggle.mutate(u)} disabled={self}>
                <Button size="small" danger={u.active} disabled={self}>{u.active ? 'Deactivate' : 'Activate'}</Button>
              </Popconfirm>
            </Tooltip>
          </Space>
        );
      }
    });
  }

  return (
    <div className="page-wrap">
      <div className="page-title">
        <div>
          <Typography.Title level={1}>User Management</Typography.Title>
          <Typography.Text type="secondary">
            {admin ? 'Create accounts, assign roles, deactivate users and reset passwords.' : 'Team members and their roles (read-only).'}
          </Typography.Text>
        </div>
        {admin && <Button type="primary" icon={<PlusOutlined />} onClick={() => setEditing(null)}>Create user</Button>}
      </div>
      <ApiErrorAlert error={error} />
      <Space wrap style={{ marginBottom: 16 }}>
        <Select style={{ width: 220 }} value={role} onChange={setRole} options={[{ value: '', label: 'All roles' }, ...roleOptions]} />
        {admin && <Space><Switch checked={showInactive} onChange={setShowInactive} /><span>Show inactive users</span></Space>}
      </Space>
      <Table rowKey="userId" loading={q.isLoading} dataSource={q.data?.items || []} columns={columns} scroll={{ x: 1000 }} pagination={{ pageSize: 20 }} />
      {editing !== undefined && <UserFormModal user={editing} onClose={() => setEditing(undefined)} />}
      <ResetPasswordModal user={resetting} onClose={() => setResetting(null)} />
    </div>
  );
}
