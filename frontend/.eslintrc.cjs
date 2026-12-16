module.exports = {
  root: true,
  env: {
    browser: true,
    es2020: true,
    node: true,
  },
  extends: [
    'eslint:recommended',
    'plugin:@typescript-eslint/recommended',
    'plugin:react-hooks/recommended',
  ],
  ignorePatterns: ['dist', 'coverage', 'node_modules'],
  parser: '@typescript-eslint/parser',
  parserOptions: {
    ecmaVersion: 'latest',
    sourceType: 'module',
    ecmaFeatures: { jsx: true },
  },
  plugins: ['react-refresh'],
  rules: {
    'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
    // 文件行数硬上限（目标值见 CLAUDE.md「文件行数」约定）：组件/页面/API ≤500，
    // 空行与注释不计；更严档与豁免见下方 overrides
    'max-lines': ['error', { max: 500, skipBlankLines: true, skipComments: true }],
  },
  overrides: [
    {
      // Hook/工具是纯逻辑、拆分成本最低，卡更严的 400
      files: ['src/**/use*.ts', 'src/utils/**/*.ts'],
      rules: {
        'max-lines': ['error', { max: 400, skipBlankLines: true, skipComments: true }],
      },
    },
    {
      // 测试文件不限行数
      files: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
      rules: { 'max-lines': 'off' },
    },
    {
      // 存量超标文件豁免：只许新代码守规，存量拆分另开任务（协议禁止顺手重构）
      files: [
        'src/pages/ChatPage.tsx',
        'src/components/MessageBubble.tsx',
        'src/pages/chat/useChatStream.ts',
      ],
      rules: { 'max-lines': 'off' },
    },
  ],
};
