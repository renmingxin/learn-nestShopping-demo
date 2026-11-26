/** 管理台展示商品状态，并让资料变更与库存增减进入各自的表单。 */
import { Alert, Button, Drawer, Form, Input, InputNumber, Switch, Table, Tag } from 'antd';
import { useEffect, useState } from 'react';
import type { AdminProduct } from '@shop/contracts';
import { apiRequest } from './api';
import { money } from './money';

interface Props {
  accessToken: string;
  onCatalogChange: () => void;
  onClose: () => void;
}

type Editor = { mode: 'create' } | { mode: 'edit' | 'stock'; product: AdminProduct };
type ProductInput = Pick<AdminProduct, 'name' | 'description' | 'category' | 'priceCents' | 'active'>;
type EditorValues = ProductInput & { slug?: string; stock?: number; delta?: number };

/** 管理台读写依赖服务器授权，页面可见性只是帮助用户找到正确入口。 */
export default function AdminDrawer({ accessToken, onCatalogChange, onClose }: Props) {
  const [rows, setRows] = useState<AdminProduct[]>([]);
  const [editor, setEditor] = useState<Editor>();
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    void apiRequest<AdminProduct[]>('/admin/products', { accessToken, signal: controller.signal })
      .then(setRows)
      .catch((cause: Error) => {
        if (!controller.signal.aborted) setError(cause.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [accessToken, revision]);

  /** 进入不同表单前清空旧错误，初始值由新挂载的表单选择。 */
  function openEditor(next: Editor) {
    setError('');
    setEditor(next);
  }

  /** 返回列表时重新读取，方便在库存冲突后确认并发变化。 */
  function backToList() {
    setEditor(undefined);
    setError('');
    setLoading(true);
    setRevision((value) => value + 1);
  }

  /** 由三种编辑意图决定方法和路径，保留后端返回的最新库存。 */
  async function save(values: EditorValues) {
    if (!editor) return;
    setBusy(true);
    setError('');
    try {
      const base = '/admin/products';
      const path = editor.mode === 'create' ? base : base + '/' + editor.product.id;
      const method = editor.mode === 'create' ? 'POST' : editor.mode === 'edit' ? 'PUT' : 'PATCH';
      const body = editor.mode === 'stock'
        ? { expectedStock: editor.product.stock, delta: values.delta }
        : values;
      const product = await apiRequest<AdminProduct>(path + (editor.mode === 'stock' ? '/stock' : ''), {
        method, accessToken, body: JSON.stringify(body),
      });
      setRows((current) => [...current.filter((row) => row.id !== product.id), product]
        .sort((a, b) => a.slug.localeCompare(b.slug)));
      setEditor(undefined);
      onCatalogChange();
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Drawer open title="商品管理" size={760} onClose={onClose}>
      {error && <Alert className="form-alert" title={error} type="error" showIcon />}
      {editor ? (
        <ProductEditor editor={editor} busy={busy} onSave={save} onBack={backToList} />
      ) : (
        <>
          <Button type="primary" className="create-product" onClick={() => openEditor({ mode: 'create' })}>新增商品</Button>
          <div className="admin-table" role="region" aria-label="商品管理列表" tabIndex={0}>
            <Table<AdminProduct> rowKey="id" dataSource={rows} loading={loading} sticky pagination={{ pageSize: 8 }}
              scroll={{ x: 610 }} columns={[
                { title: '商品', dataIndex: 'name', rowScope: 'row', width: 165, fixed: 'left' },
                { title: '售价', dataIndex: 'priceCents', width: 110, render: money },
                { title: '库存', dataIndex: 'stock', width: 65 },
                { title: '状态', dataIndex: 'active', width: 80,
                  render: (active: boolean) => <Tag color={active ? 'green' : 'default'}>{active ? '上架' : '下架'}</Tag> },
                { title: '操作', key: 'actions', render: (_value: unknown, product: AdminProduct) => (
                  <div className="form-actions">
                    <Button size="small" onClick={() => openEditor({ mode: 'edit', product })}>编辑</Button>
                    <Button size="small" onClick={() => openEditor({ mode: 'stock', product })}>调整库存</Button>
                  </div>
                ) },
              ]} />
          </div>
        </>
      )}
    </Drawer>
  );
}

interface EditorProps {
  editor: Editor;
  busy: boolean;
  onSave: (values: EditorValues) => Promise<void>;
  onBack: () => void;
}

/** 同名后端 DTO 对应同一份表单字段，整数分和增量的单位明确写在标签中。 */
function ProductEditor({ editor, busy, onSave, onBack }: EditorProps) {
  const isCreate = editor.mode === 'create';
  const isStock = editor.mode === 'stock';
  const values = isCreate ? { active: true, stock: 0 } : editor.product;

  return (
    <Form<EditorValues> name="product-editor" layout="vertical" disabled={busy} initialValues={values}
      validateTrigger="onBlur" onFinish={onSave} scrollToFirstError={{ focus: true }}>
      <h3>{isCreate ? '新增商品' : isStock ? '调整库存 · ' + editor.product.name : '编辑商品'}</h3>
      {isStock ? (
        <Form.Item name="delta" label="库存变动（件）" extra={'当前库存 ' + editor.product.stock + ' 件，负数表示减少。'}
          rules={[{ required: true, message: '请输入库存增减量。' }]}>
          <InputNumber precision={0} min={-1000000} max={1000000} />
        </Form.Item>
      ) : (
        <>
          {isCreate && <Form.Item name="slug" label="商品标识" extra="使用小写字母、数字和短横线。"
            rules={[{ required: true, message: '请输入商品标识。' }]}>
            <Input maxLength={80} />
          </Form.Item>}
          <Form.Item name="name" label="商品名称" rules={[{ required: true }]}><Input maxLength={80} /></Form.Item>
          <Form.Item name="description" label="描述" rules={[{ required: true }]}>
            <Input.TextArea maxLength={500} rows={3} />
          </Form.Item>
          <Form.Item name="category" label="分类" rules={[{ required: true }]}><Input maxLength={30} /></Form.Item>
          <Form.Item name="priceCents" label="售价（分）" rules={[{ required: true }]}>
            <InputNumber precision={0} min={1} max={1000000} />
          </Form.Item>
          {isCreate && <Form.Item name="stock" label="初始库存（件）" rules={[{ required: true }]}>
            <InputNumber precision={0} min={0} max={1000000} />
          </Form.Item>}
          <Form.Item name="active" label="上架显示" valuePropName="checked"><Switch /></Form.Item>
        </>
      )}
      <div className="form-actions">
        <Button onClick={onBack}>返回商品列表</Button>
        <Button type="primary" htmlType="submit" loading={busy}>{isStock ? '确认调整' : '保存商品'}</Button>
      </div>
    </Form>
  );
}
