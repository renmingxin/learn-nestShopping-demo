/** 结账表单收集配送信息，用稳定请求键保护超时后的重试。 */
import { Alert, Button, Form, Input } from 'antd';
import { useRef, useState } from 'react';
import type { Order } from '@shop/contracts';
import { apiRequest, getErrorMessage } from '../../shared/api/client';
import { money } from '../../shared/utils/money';

interface Address {
  recipient: string;
  phone: string;
  address: string;
}
interface Props {
  userId: string;
  estimate: number;
  onOrdered: (order: Order) => void;
  onBack: () => void;
}

/** 同一已挂载的表单持续复用请求键，直到一次结账得到成功响应。 */
export function CheckoutForm({ userId, estimate, onOrdered, onBack }: Props) {
  const requestId = useRef<string>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  /** 只提交交付信息和请求键，API 决定可售库存与最终应付金额。 */
  async function submit(address: Address) {
    setBusy(true);
    setError('');
    try {
      requestId.current ??= crypto.randomUUID();
      const order = await apiRequest<Order>('/orders', {
        method: 'POST',
        userId,
        json: { ...address, requestId: requestId.current },
      });
      onOrdered(order);
    } catch (cause) {
      setError(getErrorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {error && (
        <Alert className="form-alert" title={error} type="error" showIcon />
      )}
      <Form<Address>
        className="stack-form"
        name="checkout"
        layout="vertical"
        disabled={busy}
        validateTrigger="onBlur"
        onFinish={submit}
        scrollToFirstError={{ focus: true }}
      >
        <Form.Item
          label="收件人"
          name="recipient"
          rules={[
            {
              required: true,
              whitespace: true,
              min: 2,
              max: 60,
              message: '请输入收件人姓名。',
            },
          ]}
        >
          <Input autoComplete="shipping name" maxLength={60} />
        </Form.Item>
        <Form.Item
          label="联系电话"
          name="phone"
          rules={[
            {
              required: true,
              min: 7,
              max: 30,
              message: '请输入可联系的电话号码。',
            },
          ]}
        >
          <Input type="tel" autoComplete="shipping tel" maxLength={30} />
        </Form.Item>
        <Form.Item
          label="收货地址"
          name="address"
          rules={[
            {
              required: true,
              whitespace: true,
              min: 5,
              max: 250,
              message: '请输入详细收货地址。',
            },
          ]}
        >
          <Input.TextArea
            autoComplete="shipping street-address"
            rows={3}
            maxLength={250}
          />
        </Form.Item>
        <div className="form-actions">
          <Button onClick={onBack}>返回购物车</Button>
          <Button type="primary" htmlType="submit" loading={busy}>
            提交订单 · {money(estimate)}
          </Button>
        </div>
      </Form>
    </>
  );
}
