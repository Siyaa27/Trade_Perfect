import React, { useState } from 'react';
import { Form, Input, Modal, message } from 'antd';
import { authApi } from '../api/authApi';
import { useAuth } from '../auth/AuthContext';
import ApiErrorAlert from './ApiErrorAlert';

export const PASSWORD_RULES = [
  { required: true, message: 'Enter a password' },
  { min: 8, max: 64, message: '8-64 characters' },
  { pattern: /[A-Z]/, message: 'Add an uppercase letter' },
  { pattern: /[a-z]/, message: 'Add a lowercase letter' },
  { pattern: /[0-9]/, message: 'Add a number' },
  { pattern: /[^A-Za-z0-9]/, message: 'Add a special character' }
];

export default function ChangePasswordModal({ open, onClose }) {
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const { setSession } = useAuth();
  const close = () => { form.resetFields(); setError(null); onClose(); };
  const submit = async () => {
    const v = await form.validateFields();
    setLoading(true); setError(null);
    try {
      const r = await authApi.changePassword(v.currentPassword, v.newPassword);
      setSession(r.token, r.user);   // server signed out other sessions; keep this one
      message.success('Password changed.');
      close();
    } catch (e) { setError(e); } finally { setLoading(false); }
  };
  return (
    <Modal title="Change password" open={open} onCancel={close} onOk={submit} okText="Change password" confirmLoading={loading} destroyOnClose>
      <ApiErrorAlert error={error} />
      <Form form={form} layout="vertical" requiredMark={false}>
        <Form.Item name="currentPassword" label="Current password" rules={[{ required: true, message: 'Enter your current password' }]}>
          <Input.Password autoComplete="current-password" />
        </Form.Item>
        <Form.Item name="newPassword" label="New password" rules={PASSWORD_RULES} hasFeedback>
          <Input.Password autoComplete="new-password" />
        </Form.Item>
        <Form.Item name="confirm" label="Confirm new password" dependencies={['newPassword']} hasFeedback
          rules={[{ required: true, message: 'Confirm the new password' },
            ({ getFieldValue }) => ({ validator: (_, v) => (!v || v === getFieldValue('newPassword') ? Promise.resolve() : Promise.reject(new Error('Passwords do not match'))) })]}>
          <Input.Password autoComplete="new-password" />
        </Form.Item>
      </Form>
    </Modal>
  );
}
