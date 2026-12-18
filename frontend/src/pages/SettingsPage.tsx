import { PlusOutlined, UserOutlined } from '@ant-design/icons';
import { Avatar, Button, Card, Form, Input, message, Modal, Slider } from 'antd';
import { useEffect, useRef, useState, type ChangeEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { changePassword, fetchProfile, updateProfile } from '@/api/client';
import { useConfirmLogout } from '@/hooks/useConfirmLogout';
import { useAuthStore } from '@/store/auth';

interface ProfileFormValues {
  displayName: string;
}

interface PasswordFormValues {
  oldPassword: string;
  newPassword: string;
  confirmPassword: string;
}

/** 裁剪框边长（展示 px）与输出边长（px，2x 保证清晰度） */
const CROP_FRAME = 240;
const AVATAR_OUTPUT = 256;

export function SettingsPage() {
  const [profileForm] = Form.useForm<ProfileFormValues>();
  const [passwordForm] = Form.useForm<PasswordFormValues>();
  const [avatar, setAvatar] = useState<string | null>(null);
  const [displayName, setDisplayName] = useState('');
  const [cropSrc, setCropSrc] = useState<string | null>(null);
  const [imgEl, setImgEl] = useState<HTMLImageElement | null>(null);
  const [baseScale, setBaseScale] = useState(1);
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const fileRef = useRef<HTMLInputElement>(null);
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);
  const setUser = useAuthStore((s) => s.setUser);
  const currentUser = useAuthStore((s) => s.user);
  const confirmLogout = useConfirmLogout();

  useEffect(() => {
    fetchProfile()
      .then((user) => {
        profileForm.setFieldsValue({ displayName: user.nickname ?? user.username });
        setDisplayName(user.nickname ?? user.username);
        setAvatar(user.avatar);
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

  function clampOffset(x: number, y: number, img: HTMLImageElement, s: number) {
    return {
      x: Math.min(0, Math.max(CROP_FRAME - img.width * s, x)),
      y: Math.min(0, Math.max(CROP_FRAME - img.height * s, y)),
    };
  }

  function onPickFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      message.error('请选择图片文件');
      return;
    }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const s = CROP_FRAME / Math.min(img.width, img.height);
      setImgEl(img);
      setCropSrc(url);
      setBaseScale(s);
      setScale(s);
      setOffset({
        x: (CROP_FRAME - img.width * s) / 2,
        y: (CROP_FRAME - img.height * s) / 2,
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      message.error('图片加载失败');
    };
    img.src = url;
  }

  function closeCrop() {
    if (cropSrc) URL.revokeObjectURL(cropSrc);
    setCropSrc(null);
    setImgEl(null);
  }

  function onCropPointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    if (!imgEl) return;
    dragRef.current = { startX: e.clientX, startY: e.clientY, origX: offset.x, origY: offset.y };
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function onCropPointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    const d = dragRef.current;
    if (!d || !imgEl) return;
    setOffset(clampOffset(d.origX + (e.clientX - d.startX), d.origY + (e.clientY - d.startY), imgEl, scale));
  }

  function onScaleChange(next: number) {
    if (!imgEl) return;
    const ratio = next / scale;
    setScale(next);
    setOffset(
      clampOffset(CROP_FRAME / 2 + (offset.x - CROP_FRAME / 2) * ratio, CROP_FRAME / 2 + (offset.y - CROP_FRAME / 2) * ratio, imgEl, next),
    );
  }

  function confirmCrop() {
    if (!imgEl) return;
    const canvas = document.createElement('canvas');
    canvas.width = AVATAR_OUTPUT;
    canvas.height = AVATAR_OUTPUT;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(
      imgEl,
      -offset.x / scale,
      -offset.y / scale,
      CROP_FRAME / scale,
      CROP_FRAME / scale,
      0,
      0,
      AVATAR_OUTPUT,
      AVATAR_OUTPUT,
    );
    const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
    updateProfile(displayName || profileForm.getFieldValue('displayName') || '', dataUrl)
      .then(() => {
        setAvatar(dataUrl);
        if (currentUser) setUser({ ...currentUser, avatar: dataUrl });
        message.success('头像已更新');
        closeCrop();
      })
      .catch(() => {
        message.error('头像更新失败');
      });
  }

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
    <div className='settings-page'>
      <div style={{display: 'flex', justifyContent: 'center'}}>
        <div style={{ padding: 'var(--page-padding)', maxWidth: 760, flex: 1}}>
          <Card title="头像" style={{ marginBottom: 16 }}>
            <div style={{ display: 'flex', gap: 16, alignItems: 'center' }}>
              <div style={{ position: 'relative', width: 100, height: 100 }} onClick={() => fileRef.current?.click()}>
                <Avatar src={avatar ?? undefined} size={100} icon={<UserOutlined />} />
                <button
                  type="button"
                  aria-label="更换头像"
                  style={{
                    position: 'absolute',
                    right: 0,
                    bottom: 0,
                    width: 28,
                    height: 28,
                    padding: 0,
                    borderRadius: '50%',
                    background: '#1677ff',
                    color: '#fff',
                    border: '2px solid #fff',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    lineHeight: 1,
                  }}
                >
                  <PlusOutlined style={{ fontSize: 14 }} />
                </button>
              </div>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                hidden
                onChange={onPickFile}
              />
            </div>
            <Modal
              title="裁剪头像"
              open={cropSrc !== null}
              onCancel={closeCrop}
              onOk={confirmCrop}
              maskClosable={false}
              okText="确定"
              cancelText="取消"
              width={320}
            >
              <div
                style={{
                  width: CROP_FRAME,
                  height: CROP_FRAME,
                  margin: '0 auto',
                  overflow: 'hidden',
                  position: 'relative',
                  cursor: 'grab',
                  background: '#000',
                  touchAction: 'none',
                }}
                onPointerDown={onCropPointerDown}
                onPointerMove={onCropPointerMove}
                onPointerUp={() => (dragRef.current = null)}
              >
                {imgEl && (
                  <img
                    src={cropSrc ?? undefined}
                    alt="裁剪预览"
                    draggable={false}
                    style={{
                      position: 'absolute',
                      left: 0,
                      top: 0,
                      width: imgEl.width,
                      height: imgEl.height,
                      transform: `translate(${offset.x}px, ${offset.y}px) scale(${scale})`,
                      transformOrigin: '0 0',
                      userSelect: 'none',
                      pointerEvents: 'none',
                    }}
                  />
                )}
                <div
                  aria-hidden
                  style={{
                    position: 'absolute',
                    inset: 0,
                    borderRadius: '50%',
                    border: '2px solid rgba(255, 255, 255, 0.9)',
                    boxShadow: '0 0 0 9999px rgba(0, 0, 0, 0.55)',
                    pointerEvents: 'none',
                  }}
                />
              </div>
              <Slider
                min={baseScale}
                max={baseScale * 4}
                step={0.01}
                value={scale}
                onChange={onScaleChange}
                style={{ marginTop: 16 }}
              />
            </Modal>
          </Card>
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
          <Card title="退出登录">
            <Button danger onClick={confirmLogout}>
              退出登录
            </Button>
          </Card>
        </div>
      </div>
    </div>
  );
}
