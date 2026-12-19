import { useState, useEffect, useRef, useCallback } from "react";
import axios from "axios";
import { getWsUrl, getApiUrl } from "../config";
import { useAuth } from "../context/AuthContext";

export interface ApprovalRequest {
  approval_id: string;
  agent_id: string;
  action: string;
  parameters: Record<string, any>;
  risk_level: string;
  reason: string;
  requested_at?: string | null;
}

export interface ActionEvaluatedEvent {
  id: string;
  agent_id: string;
  action: string;
  parameters: Record<string, any>;
  risk_level: string;
  decision: string;
  reason: string;
  requested_at: string;
  evaluated_at?: string;
  model_version?: string;
  policy_version?: string;
  request_id?: string;
}

export interface ApprovalResolvedEvent {
  approval_id: string;
  action_log_id?: string;
  status: string;
  decision: string;
}

export interface UseApprovalsWSOptions {
  onActionEvaluated?: (action: ActionEvaluatedEvent) => void;
  onApprovalResolved?: (data: ApprovalResolvedEvent) => void;
  onNewApproval?: (req: ApprovalRequest) => void;
}

export function useApprovalsWS(options?: UseApprovalsWSOptions) {
  const { token } = useAuth();
  const [queue, setQueue] = useState<ApprovalRequest[]>([]);
  const [connected, setConnected] = useState(false);
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const unmountedRef = useRef(false);
  const optionsRef = useRef(options);
  optionsRef.current = options;

  const fetchPending = useCallback(async () => {
    if (!token) return;
    try {
      const res = await axios.get<ApprovalRequest[]>(getApiUrl("/api/v1/approvals/pending"), {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (Array.isArray(res.data)) {
        setQueue(res.data);
      }
    } catch {
      // keep existing queue on transient network error
    }
  }, [token]);

  useEffect(() => {
    if (!token) {
      setConnected(false);
      return;
    }
    unmountedRef.current = false;
    fetchPending();

    // Gentle polling safeguard so queue stays accurate even when Redis/WS drops
    const pollInterval = window.setInterval(fetchPending, 5000);

    const connect = () => {
      if (unmountedRef.current) return;
      try {
        const ws = new WebSocket(getWsUrl(`/api/v1/ws/approvals?token=${encodeURIComponent(token)}`));
        wsRef.current = ws;

        ws.onopen = () => {
          if (!unmountedRef.current) setConnected(true);
        };

        ws.onmessage = (event) => {
          try {
            const payload = JSON.parse(event.data);
            const { event: eventType, data } = payload;

            if (eventType === "new_approval_request") {
              setQueue((prev) => {
                if (prev.some((item) => item.approval_id === data.approval_id)) {
                  return prev;
                }
                return [data, ...prev];
              });
              optionsRef.current?.onNewApproval?.(data);
            } else if (eventType === "approval_resolved") {
              setQueue((prev) => prev.filter((item) => item.approval_id !== data.approval_id));
              optionsRef.current?.onApprovalResolved?.(data);
            } else if (eventType === "action_evaluated") {
              optionsRef.current?.onActionEvaluated?.(data);
            }
          } catch (err) {
            console.error("Error parsing WebSocket message:", err);
          }
        };

        ws.onclose = () => {
          if (unmountedRef.current) return;
          setConnected(false);
          reconnectTimerRef.current = window.setTimeout(connect, 3000);
        };

        ws.onerror = () => {
          // onclose handles reconnection cleanly
        };
      } catch {
        setConnected(false);
        reconnectTimerRef.current = window.setTimeout(connect, 3000);
      }
    };

    connect();

    return () => {
      unmountedRef.current = true;
      window.clearInterval(pollInterval);
      if (reconnectTimerRef.current) window.clearTimeout(reconnectTimerRef.current);
      if (wsRef.current) wsRef.current.close();
    };
  }, [fetchPending, token]);

  const removeApproval = useCallback((approvalId: string) => {
    setQueue((prev) => prev.filter((item) => item.approval_id !== approvalId));
  }, []);

  return { queue, setQueue, connected, removeApproval, refetchPending: fetchPending };
}
