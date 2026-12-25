import React, { useState } from 'react';
import { Alert, Button, Form, Input, Select, Typography, message } from 'antd';
import { LockOutlined, MailOutlined, UserOutlined, IdcardOutlined } from '@ant-design/icons';
import { Link, useNavigate } from 'react-router-dom';
import { HOME_ROUTE } from '@tradeperfect/shared';
import { useAuth } from '../auth/AuthContext';
import { authApi } from '../api/authApi';
import ApiErrorAlert from '../components/ApiErrorAlert';
import { PASSWORD_RULES } from '../components/ChangePasswordModal';

// Same rules as the server (shared/user.schema.js); the server checks everything again
const ROLE_OPTIONS = [
  { value: 'TRADER', label: 'Trader — book and track trades' },
  { value: 'OPS_USER', label: 'Operations User — repair assigned exceptions' },
  { value: 'OPS_MANAGER', label: 'Operations Manager — allocate and oversee repairs' },
  { value: 'ML_ADMIN', label: 'ML Model Administrator — model monitoring' }
];

export default function SignupPage() {
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const { setSession } = useAuth();
  const nav = useNavigate();

  const submit = async (v) => {
    setLoading(true); setError(null);
    try {
      const r = await authApi.signup({ ...v, username: v.username.trim().toLowerCase() });
      setSession(r.token, r.user);   // account is active at once: sign in and go to the role's home page
      message.success(`Welcome, ${r.user.name}. Your account is ready.`);
      nav(HOME_ROUTE[r.user.role] || '/', { replace: true });
    } catch (e) {
      setError(e);
      // Put server field errors (e.g. username taken) next to the field
      const fields = (e.details || []).filter((d) => ['username', 'name', 'email', 'requestedRole', 'password', 'confirmPassword'].includes(d.field))
        .map((d) => ({ name: d.field, errors: [d.message] }));
      if (fields.length) form.setFields(fields);
    } finally { setLoading(false); }
  };

  return (
    <div className="login-page">
      <div className="login-brand">
        <div style={{ fontWeight: 800, letterSpacing: 1, marginBottom: 38 }}>TRADEPERFECT <span style={{ color: '#70d4d7' }}>●</span></div>
        <h1>Create your account.</h1>
        <p>Choose the role you work in. Your access is limited to that role, and every sign-up is recorded in the audit trail.</p>
      </div>
      <div className="login-panel">
        <div className="login-card">
          <>
              <Typography.Title level={2}>Create an account</Typography.Title>
              <Typography.Paragraph type="secondary">All fields are required.</Typography.Paragraph>
              <ApiErrorAlert error={error} />
              <Form form={form} layout="vertical" onFinish={submit} requiredMark={false}>
                <Form.Item name="username" label="Username" hasFeedback
                  rules={[{ required: true, message: 'Enter a username' },
                    { pattern: /^[a-zA-Z][a-zA-Z0-9._-]{2,29}$/, message: '3-30 characters, start with a letter; letters, numbers . _ - only' }]}>
                  <Input prefix={<UserOutlined />} autoComplete="username" />
                </Form.Item>
                <Form.Item name="name" label="Full name" hasFeedback
                  rules={[{ required: true, message: 'Enter your full name' }, { min: 2, max: 80, message: '2-80 characters' }, { whitespace: true, message: 'Enter your full name' }]}>
                  <Input prefix={<IdcardOutlined />} autoComplete="name" />
                </Form.Item>
                <Form.Item name="email" label="Work email" hasFeedback
                  rules={[{ required: true, message: 'Enter your email' }, { type: 'email', message: 'Enter a valid email address' }, { max: 120 }]}>
                  <Input prefix={<MailOutlined />} autoComplete="email" />
                </Form.Item>
                <Form.Item name="requestedRole" label="Requested role" rules={[{ required: true, message: 'Choose a role' }]}
                  extra="System Administrator accounts are created only by an existing System Administrator.">
                  <Select options={ROLE_OPTIONS} placeholder="Choose your role" />
                </Form.Item>
                <Form.Item name="password" label="Password" hasFeedback dependencies={['username']}
                  rules={[...PASSWORD_RULES, ({ getFieldValue }) => ({
                    validator: (_, v) => (v && getFieldValue('username') && v.toLowerCase().includes(String(getFieldValue('username')).toLowerCase())
                      ? Promise.reject(new Error('Password must not contain the username')) : Promise.resolve())
                  })]}>
                  <Input.Password prefix={<LockOutlined />} autoComplete="new-password" />
                </Form.Item>
                <Form.Item name="confirmPassword" label="Confirm password" hasFeedback dependencies={['password']}
                  rules={[{ required: true, message: 'Confirm the password' }, ({ getFieldValue }) => ({
                    validator: (_, v) => (!v || v === getFieldValue('password') ? Promise.resolve() : Promise.reject(new Error('Passwords do not match')))
                  })]}>
                  <Input.Password prefix={<LockOutlined />} autoComplete="new-password" />
                </Form.Item>
                <Alert type="info" showIcon style={{ marginBottom: 16 }} message="Password: 8-64 characters with an uppercase letter, a lowercase letter, a number and a special character." />
                <Button htmlType="submit" type="primary" size="large" block loading={loading}>Create account</Button>
              </Form>
              <Typography.Paragraph style={{ marginTop: 16, marginBottom: 0, textAlign: 'center' }}>
                Already have an account? <Link to="/login">Sign in</Link>
              </Typography.Paragraph>
          </>
        </div>
      </div>
    </div>
  );
}
