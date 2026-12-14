let loading: Promise<void> | null = null;

export function loadChineseFont(): Promise<void> {
  loading ??= import("@/styles/font-zh.css").then(
    () => undefined,
    () => {
      loading = null;
    },
  );
  return loading;
}
