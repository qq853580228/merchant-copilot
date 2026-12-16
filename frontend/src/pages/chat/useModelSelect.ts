import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { listAiModels } from '@/api/client';

/**
 * 模型选择（从 ChatPage 抽出，行为与原实现一致）：
 * 拉取可用模型列表并跟踪选中项——列表变化时保留仍存在的选中模型，
 * 否则回落到默认模型或第一个；演示模式（provider=none）不展示选择器。
 */
export function useModelSelect() {
  const aiModelsQuery = useQuery({
    queryKey: ['ai-models'],
    queryFn: ({ signal }) => listAiModels(signal),
    staleTime: 5 * 60 * 1000,
  });
  const [selectedModel, setSelectedModel] = useState('');

  useEffect(() => {
    const data = aiModelsQuery.data;
    if (!data) return;
    setSelectedModel((current) => {
      if (current && data.models.some((model) => model.id === current)) return current;
      const preferred = data.models.some((model) => model.id === data.defaultModel)
        ? data.defaultModel
        : data.models[0]?.id;
      return preferred ?? '';
    });
  }, [aiModelsQuery.data]);

  const aiModels = aiModelsQuery.data?.models ?? [];
  const showModelSelect = aiModelsQuery.data?.provider !== 'none' && aiModels.length > 0;
  const requestModel = showModelSelect && selectedModel ? selectedModel : undefined;

  return {
    aiModels,
    showModelSelect,
    selectedModel,
    requestModel,
    onModelChange: setSelectedModel,
  };
}
