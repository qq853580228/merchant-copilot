# 分享对话预览功能实现说明

## 已完成的工作

1. ✅ 创建了 `SharePreviewModal.tsx` - 预览对话的模态框组件
   - 显示对话文本内容而不是图片
   - 提供复制图片和下载图片的按钮
   - 包含对话的时间戳和格式化信息

2. ✅ 创建了 `shareImage.ts` - 图片生成和导出工具函数
   - `generateShareImage()` - 使用 html2canvas 生成图片
   - `copyShareImageToClipboard()` - 复制图片到剪贴板
   - `downloadShareImage()` - 下载图片

3. ✅ 创建了 `share.css` - 预览模态框的样式文件

4. ✅ 修改了 `ChatPage.tsx`
   - 添加了 `previewingShare` 状态
   - 修改了 `handleShareConversation()` 函数，点击分享按钮时打开预览模式而不是直接生成图片
   - 添加了 `handleCopyShareImage()` 和 `handleDownloadShareImage()` 函数
   - 添加了 `onOpenSharePreview` 回调到 ChatHeader

5. ✅ 修改了 `ChatHeader.tsx`
   - 添加了 `onOpenSharePreview` 属性
   - 修改了分享按钮的点击行为

6. ✅ 导入了样式文件到 `main.tsx`

## 还需要完成的步骤

### 1. 安装 html2canvas 依赖

请在项目根目录运行以下命令：

```bash
cd frontend
npm install html2canvas --save
```

### 2. 验证功能

完成安装后，测试以下流程：

1. 打开一个对话页面
2. 点击右上角的分享开关，勾选"分享"选项
3. 点击分享按钮（Share 图标）
4. 验证会打开预览对话框，显示对话文本内容
5. 点击"复制图片"按钮，验证是否能成功复制图片
6. 点击"下载图片"按钮，验证是否能成功下载图片

## 功能特点

### 预览模式
- 用户点击分享按钮时，不会立即生成图片
- 显示对话的文本内容，包含：
  - 用户的消息（蓝色背景）
  - AI 的回复（白色背景）
  - 用户提问的前一轮内容（灰色背景）
  - 时间戳
- 界面整洁美观，类似真实的分享图片

### 图片生成
- 只在用户点击"复制图片"或"下载图片"时才生成图片
- 使用 html2canvas 将对话渲染为图片
- 支持高分辨率导出（scale: 2）
- 复制和下载都有加载状态提示

## 代码结构

```
frontend/src/
├── pages/
│   ├── chat/
│   │   ├── SharePreviewModal.tsx    # 新增：预览模态框
│   │   └── ...
│   └── ChatPage.tsx                 # 修改：添加预览逻辑
├── utils/
│   └── shareImage.ts                # 新增：图片生成工具
├── styles/
│   ├── share.css                    # 新增：预览样式
│   └── index.css
└── main.tsx                         # 修改：导入 share.css
```

## 技术栈

- React 18
- TypeScript
- Ant Design
- html2canvas（需安装）
- React Query
- React Router

## 注意事项

1. 确保 html2canvas 已安装，否则图片生成会失败
2. 复制图片需要浏览器支持 Clipboard API
3. 下载图片使用了 Blob URL，需要在页面关闭前释放内存
4. 预览对话框只在选择模式（selectMode）且有选中的消息时显示

## 浏览器兼容性

- 复制图片：需要 Chrome/Edge/Firefox 最新版本
- 下载图片：所有现代浏览器都支持
- html2canvas：需要 Canvas API 支持
