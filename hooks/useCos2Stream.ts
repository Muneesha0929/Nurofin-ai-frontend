'use client';

import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { cos2Service } from '@/services/cos2';

export type Cos2StreamStatus = 'connecting' | 'live' | 'reconnecting';

export function useCos2Stream(enabled: boolean): Cos2StreamStatus {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<Cos2StreamStatus>('connecting');
  const lastIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return;
    let closed = false;
    let es: EventSource | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;

    const invalidateCos2 = () => {
      void queryClient.invalidateQueries({ queryKey: ['cos2'] });
    };

    const connect = async () => {
      if (closed) return;
      setStatus(lastIdRef.current ? 'reconnecting' : 'connecting');
      try {
        const { ticket } = await cos2Service.createStreamTicket();
        if (closed) return;
        const params = new URLSearchParams({ ticket });
        if (lastIdRef.current) params.set('last', lastIdRef.current);
        es = new EventSource(`/api/v2/stream?${params.toString()}`);

        es.onopen = () => {
          if (!closed) setStatus('live');
        };

        const eventNames = [
          'task.created',
          'task.updated',
          'task.started',
          'task.paused',
          'task.completed',
          'task.reopened',
          'task.state',
          'task.moved',
          'task.handed_over',
          'task.blocked',
          'task.unblocked',
          'task.deleted',
          'task.priority',
          'task.priority_ack',
          'task.private',
          'task.shared',
          'task.commented',
          'task.planned',
          'task.linked',
          'session.added',
          'session.edited',
          'session.deleted',
          'checklist.added',
          'checklist.updated',
          'pin.changed',
          'resync',
        ];

        for (const name of eventNames) {
          es.addEventListener(name, (evt) => {
            const mEvt = evt as MessageEvent<string>;
            if (mEvt.lastEventId) {
              lastIdRef.current = mEvt.lastEventId;
            }
            invalidateCos2();
          });
        }

        es.onmessage = (mEvt) => {
          if (mEvt.lastEventId) {
            lastIdRef.current = mEvt.lastEventId;
          }
          invalidateCos2();
        };

        es.onerror = () => {
          es?.close();
          es = null;
          if (!closed) {
            setStatus('reconnecting');
            retryTimer = setTimeout(() => void connect(), 3000);
          }
        };
      } catch {
        if (!closed) {
          setStatus('reconnecting');
          retryTimer = setTimeout(() => void connect(), 4000);
        }
      }
    };

    void connect();
    return () => {
      closed = true;
      if (retryTimer) clearTimeout(retryTimer);
      es?.close();
    };
  }, [enabled, queryClient]);

  return status;
}
