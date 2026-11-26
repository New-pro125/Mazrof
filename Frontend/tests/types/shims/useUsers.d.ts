export function useUsers(...args: unknown[]): {
    users: Array<{ id: number | string; username?: string }>;
    isLoading: boolean;
    error: string | null;
};
