/**
 * 注册/登录弹窗，只负责输入校验、提交和结果提示，不在组件里管理令牌。
 * 两种操作共用表单，通过 mode 决定请求 /auth/login 还是 /auth/register。
 * 后端写入 HttpOnly Cookie 后只返回 PublicUser，由 onComplete 交给 useSession 保存。
 */
import { Alert, Button, Form, Input, Modal, Segmented } from 'antd';
import { useState } from 'react';
import type { PublicUser } from '@shop/contracts';
import { apiRequest, getErrorMessage } from '../../shared/api/client';

// 与注册 DTO 一样按 Unicode 字符校验，登录由服务端核对现有密码。
const newPasswordPattern = /^.{6}$/u;

type Mode = 'login' | 'register';
/** 与后端 DTO 对应的表单值；前端校验用于及时提示，后端仍会独立执行输入校验。 */
interface Credentials {
  /** 提交后由后端统一去除两侧空白并转小写。 */
  email: string;
  /** 保持用户输入原值，只在请求体提交，不写入 localStorage。 */
  password: string;
}
/** 应用壳通过回调更新页面状态，弹窗不直接依赖应用壳的内部实现。 */
interface Props {
  /** 接收已由服务端确认的公开用户资料。 */
  onComplete: (user: PublicUser) => void;
  /** 请求关闭弹窗，实际是否挂载由父组件决定。 */
  onClose: () => void;
}

/** 登录成功后只把公开用户资料交给应用壳，Cookie 由浏览器保存。 */
export default function AuthDialog({ onComplete, onClose }: Props) {
  const [mode, setMode] = useState<Mode>('login');
  // busy 用于显示提交进度，并在请求期间禁用关闭和模式切换入口。
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // 表单实例负责收集输入与校验；业务会话仍由 useSession 管理。
  const [form] = Form.useForm<Credentials>();
  const signingUp = mode === 'register';

  /**
   * Ant Design 在表单校验通过后调用 onFinish，也就是本方法。
   * apiRequest 会带 Cookie 模式头，成功响应中的 data 是用户资料，无需读取 JWT。
   */
  async function submit(values: Credentials) {
    setBusy(true);
    setError('');
    try {
      const user = await apiRequest<PublicUser>('/auth/' + mode, {
        method: 'POST',
        json: values,
      });
      // 只有成功后才更新页面身份；邮箱已存在、密码错误等异常留在弹窗中展示。
      onComplete(user);
    } catch (cause) {
      setError(getErrorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  /**
   * 切换登录/注册时重置字段和错误，避免把上一种模式的密码和校验结果带入下一种。
   * autoComplete 也随模式切换，帮助密码管理器区分“创建密码”和“填写已有密码”。
   */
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
      {/* onBlur 在字段失焦时校验，onFinish 仅在整份表单校验通过后提交。 */}
      <Form
        className="stack-form"
        form={form}
        name={'account-' + mode}
        layout="vertical"
        validateTrigger="onBlur"
        onFinish={submit}
        scrollToFirstError={{ focus: true }}
      >
        {/* Form.Item 的 name 让输入值进入 Credentials 对象，rules 提供即时输入提示。 */}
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
        {/* htmlType="submit" 走 Form 的校验流程，不用在按钮事件中再手动读取输入。 */}
        <Button type="primary" htmlType="submit" loading={busy}>
          {signingUp ? '创建账号' : '登录'}
        </Button>
      </Form>
    </Modal>
  );
}
