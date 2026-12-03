import { useCallback, useEffect, useRef, useState } from "react";
import {
    dismissSmartNotification,
    fetchSmartNotifications,
} from "@/lib/api/smart-notifications";
import type {
    NotificationSurface,
    SmartNotificationsResponse,
} from "@/lib/types/smart-notifications";

// The server only recomputes immediate notifications every 5 minutes, so polling this often just picks the result up promptly.
const POLL_INTERVAL_MS = 60 * 1000;

const SESSION_ONLY_DISMISS =
    process.env.NEXT_PUBLIC_SMART_DISMISS_SESSION_ONLY === "true";

function withoutKeys(
    result: SmartNotificationsResponse,
    keys: Set<string>,
): SmartNotificationsResponse {
    if (keys.size === 0) return result;
    return {
        ...result,
        immediate: result.immediate.filter((n) => !keys.has(n.key)),
        future: result.future.filter((n) => !keys.has(n.key)),
    };
}

export function useSmartNotifications(
    surface: NotificationSurface,
    date?: string,
) {
    const [data, setData] = useState<SmartNotificationsResponse | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [loading, setLoading] = useState(true);
    const requestId = useRef(0);
    const sessionDismissed = useRef<Set<string>>(new Set());

    const load = useCallback(async () => {
        // Guards against a slow response for an old date overwriting a newer one.
        const thisRequest = ++requestId.current;
        try {
            const result = await fetchSmartNotifications(surface, date);
            if (thisRequest !== requestId.current) return;
            setData(
                SESSION_ONLY_DISMISS
                    ? withoutKeys(result, sessionDismissed.current)
                    : result,
            );
            setError(null);
        } catch (e) {
            if (thisRequest !== requestId.current) return;
            setError(e instanceof Error ? e.message : "Request failed");
        } finally {
            if (thisRequest === requestId.current) setLoading(false);
        }
    }, [surface, date]);

    useEffect(() => {
        setLoading(true);
        void load();
        const id = setInterval(() => void load(), POLL_INTERVAL_MS);
        return () => clearInterval(id);
    }, [load]);

    // Hides the notification right away, then reloads from the server if saving the dismissal fails.
    const dismiss = useCallback(
        async (key: string) => {
            if (SESSION_ONLY_DISMISS) sessionDismissed.current.add(key);
            setData(
                (current) =>
                    current && {
                        ...current,
                        immediate: current.immediate.filter(
                            (n) => n.key !== key,
                        ),
                        future: current.future.filter((n) => n.key !== key),
                    },
            );
            if (SESSION_ONLY_DISMISS) return;
            try {
                await dismissSmartNotification(surface, key, date);
            } catch {
                void load();
            }
        },
        [surface, date, load],
    );

    return { data, error, loading, dismiss };
}
