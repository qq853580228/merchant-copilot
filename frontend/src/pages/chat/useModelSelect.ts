import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { listAiModels } from '@/api/client';

/**
 * 模型选择（从 ChatPage 抽出，行为与原实现一致）：
 * 拉取可用模型列表并跟踪选中项——列表变化时保留仍存在的选中模型，
 * 否则回落到默认模型或第一个；演示模式（provider=none）不展示选择器。
 * 同时按选中模型的能力开关控制思考模式与附件上传入口。
 */
export function useModelSelect() {
  const aiModelsQuery = useQuery({
    queryKey: ['ai-models'],
    queryFn: ({ signal }) => listAiModels(signal),
    staleTime: 5 * 60 * 1000,
  });
  const [selectedModel, setSelectedModel] = useState('');

  /** aitone 关闭的模型不进下拉框；未返回该字段时按可选处理 */
  const aiModels = useMemo(
    () => (aiModelsQuery.data?.models ?? []).filter((model) => model.aitone !== false),
    [aiModelsQuery.data],
  );

  useEffect(() => {
    const data = aiModelsQuery.data;
    if (!data) return;
    setSelectedModel((current) => {
      if (current && aiModels.some((model) => model.id === current)) return current;
      const preferred = aiModels.some((model) => model.id === data.defaultModel)
        ? data.defaultModel
        : aiModels[0]?.id;
      return preferred ?? '';
    });
  }, [aiModels, aiModelsQuery.data]);

  const selectedModelInfo = aiModels.find((model) => model.id === selectedModel);
  const showModelSelect = aiModelsQuery.data?.provider !== 'none' && aiModels.length > 0;
  const requestModel = showModelSelect && selectedModel ? selectedModel : undefined;
  /** 能力开关：字段缺省时按支持处理，避免旧后端或不支持的模型误关功能 */
  const showReasoning =
    Boolean(selectedModelInfo) && selectedModelInfo?.reasoning !== false;
  const allowUpload = !selectedModelInfo || selectedModelInfo.upload !== false;

  return {
    aiModels,
    showModelSelect,
    selectedModel,
    requestModel,
    showReasoning,
    allowUpload,
    onModelChange: setSelectedModel,
  };
}
