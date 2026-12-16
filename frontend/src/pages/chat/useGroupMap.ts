import { useMemo, useRef } from 'react';
import { isSameMessageGroupMap, type MessageGroup } from './messages';

/** messageId -> 所属分组全部 id；分组内容未变时复用上一份 Map，避免流式输出期间下游列表重渲染 */
export function useGroupMap(groups: MessageGroup[]): Map<string, string[]> {
  const groupMapRef = useRef<Map<string, string[]> | null>(null);
  return useMemo(() => {
    const map = new Map<string, string[]>();
    for (const group of groups) {
      for (const id of group.messageIds) map.set(id, group.messageIds);
    }
    const previous = groupMapRef.current;
    if (previous && isSameMessageGroupMap(previous, map)) return previous;
    groupMapRef.current = map;
    return map;
  }, [groups]);
}
