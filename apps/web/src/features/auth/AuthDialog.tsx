/** 用同一个 Ant Design 表单展示注册与登录，共享错误和提交状态。 */
import { Alert, Button, Form, Input, Modal, Segmented } from 'antd';
import { useState } from 'react';
import type { PublicUser } from '@shop/contracts';
import { apiRequest, getErrorMessage } from '../../shared/api/client';

// 与注册 DTO 一样按 Unicode 字符校验，登录由服务端核对现有密码。
const newPasswordPattern = /^.{6}$/u;

type Mode = 'login' | 'register';
interface Credentials {
  email: string;
  password: string;
}
interface Props {
  onComplete: (user: PublicUser) => void;
  onClose: () => void;
}

/** 登录成功后只把公开用户资料交给应用壳，Cookie 由浏览器保存。 */
export default function AuthDialog({ onComplete, onClose }: Props) {
  const [mode, setMode] = useState<Mode>('login');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [form] = Form.useForm<Credentials>();
  const signingUp = mode === 'register';

  /** 等待后端确认身份，再交给应用壳更新登录态。 */
  async function submit(values: Credentials) {
    setBusy(true);
    setError('');
    try {
      const user = await apiRequest<PublicUser>('/auth/' + mode, {
        method: 'POST',
        json: values,
      });
      onComplete(user);
    } catch (cause) {
      setError(getErrorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  /** 切换用途时清理密码和校验错误，浏览器按新的 autocomplete 提示填充。 */
  function changeMode(next: Mode) {
    setMode(next);
    form.resetFields();
    setError('');
  }

  return (
    <Modal
      open
      title={signingUp ? '注册账号' : '登录账号'}
      onCancel={onClose}
      closable={!busy}
      keyboard={!busy}
      mask={{ closable: false }}
      footer={null}
    >
      <Segmented
        value={mode}
        onChange={changeMode}
        disabled={busy}
        aria-label="账号操作"
        options={[
          { label: '登录', value: 'login' },
          { label: '注册', value: 'register' },
        ]}
      />
      {error && (
        <Alert className="form-alert" type="error" title={error} showIcon />
      )}
      <Form
        className="stack-form"
        form={form}
        name={'account-' + mode}
        layout="vertical"
        validateTrigger="onBlur"
        onFinish={submit}
        scrollToFirstError={{ focus: true }}
      >
        <Form.Item
          label="邮箱"
          name="email"
          rules={[
            { required: true, message: '请输入邮箱。' },
            { type: 'email', message: '请输入有效的邮箱。' },
          ]}
        >
          <Input type="email" autoComplete="username" spellCheck={false} />
        </Form.Item>
        <Form.Item
          label="密码"
          name="password"
          extra={signingUp ? '使用恰好 6 个字符。' : undefined}
          rules={[
            { required: true, message: '请输入密码。' },
            signingUp
              ? {
                  pattern: newPasswordPattern,
                  message: '注册密码必须恰好是 6 个字符。',
                }
              : { max: 128, message: '密码过长。' },
          ]}
        >
          <Input.Password
            autoComplete={signingUp ? 'new-password' : 'current-password'}
            maxLength={128}
          />
        </Form.Item>
        <Button type="primary" htmlType="submit" loading={busy}>
          {signingUp ? '创建账号' : '登录'}
        </Button>
      </Form>
    </Modal>
  );
}
