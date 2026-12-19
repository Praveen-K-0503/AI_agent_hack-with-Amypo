import { useState, useEffect, useCallback } from "react";
import axios from "axios";
import { getApiUrl } from "../config";
import { useAuth } from "../context/AuthContext";

export interface AuditLogItem {
  id: string;
  agent_id: string;
  action: string;
  parameters: Record<string, any>;
  requested_at: string;
  decision: string;
  risk_level: string;
  reason: string;
  evaluated_at: string;
  model_version?: string;
  feature_schema_version?: number;
  policy_version?: string;
  request_id?: string;
  evaluation_timestamp?: string;
}

export function useAuditLogs(agentId?: string, pollIntervalMs = 4000) {
  const { token } = useAuth();
  const [logs, setLogs] = useState<AuditLogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchLogs = useCallback(async () => {
    if (!token) {
      setLoading(false);
      return;
    }
    try {
      const url = agentId 
        ? getApiUrl(`/api/v1/audit-log?agent_id=${agentId}`)
        : getApiUrl("/api/v1/audit-log");
      const response = await axios.get<AuditLogItem[]>(url, {
        headers: { Authorization: `Bearer ${token}` },
      });
      setLogs(response.data);
      setError(null);
    } catch (err: any) {
      if (err?.response?.status === 403) {
        setError("Insufficient permissions to view audit logs.");
      } else {
        setError(err.message || "Failed to fetch audit logs");
      }
    } finally {
      setLoading(false);
    }
  }, [agentId, token]);

  const prependLog = (newLog: AuditLogItem) => {
    setLogs(prev => {
      if (prev.some(item => item.id === newLog.id)) {
        return prev.map(item => item.id === newLog.id ? newLog : item);
      }
      return [newLog, ...prev];
    });
  };

  const updateLogDecision = (actionLogId: string, decision: string) => {
    setLogs(prev => prev.map(item => item.id === actionLogId ? { ...item, decision } : item));
  };

  useEffect(() => {
    if (!token) {
      setLoading(false);
      return;
    }
    fetchLogs();
    const interval = setInterval(fetchLogs, pollIntervalMs);
    return () => clearInterval(interval);
  }, [fetchLogs, pollIntervalMs, token]);

  return { logs, setLogs, prependLog, updateLogDecision, loading, error, refetch: fetchLogs };
}
