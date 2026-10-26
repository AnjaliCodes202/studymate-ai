import { useCallback, useEffect, useRef, useState } from 'react';
import { getSyncStatus, startClassroomSync } from '../../services/classroomApi';

const ACTIVE_STATUSES = ['queued', 'running'];
const POLL_INTERVAL_MS = 3000;

/**
 * Tracks the latest Google Classroom sync run.
 *
 * The backend runs the sync on a BullMQ worker, so the only way for the UI to
 * follow it is to poll. Polling stops as soon as the run reaches a terminal
 * state, so an idle page makes no repeated requests.
 */
export const useClassroomSync = () => {
    const [syncStatus, setSyncStatus] = useState(null);
    const [isLoading, setIsLoading] = useState(true);
    const [isStarting, setIsStarting] = useState(false);
    const [error, setError] = useState(null);

    // Held in a ref so the interval effect does not restart on every poll.
    const isActive = ACTIVE_STATUSES.includes(syncStatus?.status);
    const isActiveRef = useRef(isActive);
    isActiveRef.current = isActive;

    const refresh = useCallback(async () => {
        try {
            setSyncStatus(await getSyncStatus());
            setError(null);
        } catch (requestError) {
            setError(requestError.response?.data?.message || 'Could not read the sync status.');
        } finally {
            setIsLoading(false);
        }
    }, []);

    useEffect(() => {
        refresh();
    }, [refresh]);

    useEffect(() => {
        if (!isActive) {
            return undefined;
        }
        const timer = setInterval(refresh, POLL_INTERVAL_MS);
        return () => clearInterval(timer);
    }, [isActive, refresh]);

    const startSync = useCallback(async (courseIds) => {
        setIsStarting(true);
        setError(null);
        try {
            await startClassroomSync(courseIds);
            await refresh();
            return true;
        } catch (requestError) {
            setError(requestError.response?.data?.message || 'Could not start the sync.');
            return false;
        } finally {
            setIsStarting(false);
        }
    }, [refresh]);

    return { syncStatus, isLoading, isStarting, isActive, error, refresh, startSync };
};
