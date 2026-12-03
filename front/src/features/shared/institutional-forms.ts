import { useMutation, useQueryClient } from '@tanstack/react-query';

export function useSave<T, R>(key: readonly unknown[], save: (value: T) => Promise<R>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: save,
    onSuccess: () => (key.length ? client.invalidateQueries({ queryKey: key }) : undefined),
  });
}

export const field = (form: FormData, key: string) => String(form.get(key) ?? '').trim();
