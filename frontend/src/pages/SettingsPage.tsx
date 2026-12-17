import { Button, Card, Form, Input, message } from 'antd';
import { useEffect } from 'react';
import { changePassword, fetchProfile, updateProfile } from '@/api/client';

interface ProfileFormValues {
  displayName: string;
}

interface PasswordFormValues {
  oldPassword: string;
  newPassword: string;
  confirmPassword: string;
}

export function SettingsPage() {
  const [profileForm] = Form.useForm<ProfileFormValues>();
  const [passwordForm] = Form.useForm<PasswordFormValues>();

  useEffect(() => {
    fetchProfile()
      .then((user) => {
        profileForm.setFieldsValue({ displayName: user.nickname ?? user.username });
      })
      .catch(() => {
        message.error('加载个人资料失败');
      });
  }, [profileForm]);

  const onFinishProfile = (values: ProfileFormValues) => {
    updateProfile(values.displayName.trim())
      .then(() => {
        message.success('显示名已更新');
      })
      .catch(() => {
        message.error('显示名更新失败');
      });
  };

  const onFinishPassword = (values: PasswordFormValues) => {
    changePassword({ oldPassword: values.oldPassword, newPassword: values.newPassword })
      .then(() => {
        message.success('密码已修改');
        passwordForm.resetFields();
      })
      .catch(() => {
        message.error('密码修改失败');
      });
  };

  return (
    <div style={{ padding: 24, maxWidth: 560 }}>
      <Card title="显示名" style={{ marginBottom: 16 }}>
        <Form form={profileForm} layout="vertical" onFinish={onFinishProfile}>
          <Form.Item
            name="displayName"
            label="显示名"
            rules={[{ required: true, whitespace: true, message: '请输入显示名' }]}
          >
            <Input maxLength={32} placeholder="显示名" />
          </Form.Item>
          <Button type="primary" htmlType="submit">
            保存
          </Button>
        </Form>
      </Card>
      <Card title="修改密码">
        <Form form={passwordForm} layout="vertical" onFinish={onFinishPassword}>
          <Form.Item
            name="oldPassword"
            label="旧密码"
            rules={[{ required: true, message: '请输入旧密码' }]}
          >
            <Input.Password />
          </Form.Item>
          <Form.Item
            name="newPassword"
            label="新密码"
            rules={[{ required: true, message: '请输入新密码' }]}
          >
            <Input.Password />
          </Form.Item>
          <Form.Item
            name="confirmPassword"
            label="确认新密码"
            dependencies={['newPassword']}
            rules={[
              { required: true, message: '请确认新密码' },
              ({ getFieldValue }) => ({
                validator(_, value) {
                  if (!value || getFieldValue('newPassword') === value) {
                    return Promise.resolve();
                  }
                  return Promise.reject(new Error('两次输入的密码不一致'));
                },
              }),
            ]}
          >
            <Input.Password />
          </Form.Item>
          <Button type="primary" htmlType="submit">
            修改密码
          </Button>
        </Form>
      </Card>
    </div>
  );
}
