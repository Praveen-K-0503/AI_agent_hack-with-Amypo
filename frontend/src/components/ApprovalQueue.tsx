import React, { useState } from "react";
import axios from "axios";
import { Check, X, CheckCircle2, Clock } from "lucide-react";
import type { ApprovalRequest } from "../hooks/useApprovalsWS";
import { useAuth } from "../context/AuthContext";
import { getApiUrl } from "../config";

interface ApprovalQueueProps {
  queue: ApprovalRequest[];
  onResolve?: (approvalId: string, status: "approved" | "rejected") => void;
}

export const ApprovalQueue: React.FC<ApprovalQueueProps> = ({ queue, onResolve }) => {
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { token } = useAuth();

  const handleResolve = async (approvalId: string, status: "approved" | "rejected") => {
    setProcessingId(approvalId);
    setError(null);
    try {
      await axios.post(
        getApiUrl("/api/v1/approve-action"),
        { approval_id: approvalId, status },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      onResolve?.(approvalId, status);
    } catch (err: any) {
      setError(
        err.response?.data?.detail || err.message || "Could not process approval."
      );
    } finally {
      setProcessingId(null);
    }
  };

  return (
    <div
      className="rounded-xl p-5 flex flex-col gap-4"
      style={{ background: "var(--bg-surface)", border: "1px solid var(--border)" }}
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Clock className="w-4 h-4" style={{ color: queue.length > 0 ? "#B4690E" : "#0F7A54" }} />
          <h3 className="text-[15px] font-semibold text-[#122620]">Approval Queue</h3>
        </div>
        <span
          className={`badge ${queue.length > 0 ? "badge-warning" : "badge-allow"}`}
        >
          {queue.length} pending
        </span>
      </div>

      {error && (
        <div
          className="px-3 py-2 rounded-lg text-[12px] font-medium"
          style={{
            background: "#FBEAEA",
            border: "1px solid #EBC2C2",
            color: "#962626",
          }}
        >
          {error}
        </div>
      )}

      {queue.length === 0 ? (
        <div className="py-10 text-center">
          <CheckCircle2 className="w-7 h-7 mx-auto mb-2.5 text-[#0F7A54]" />
          <p className="text-[13.5px] font-semibold text-[#122620]">All clear</p>
          <p className="text-[12px] mt-1" style={{ color: "var(--text-muted)" }}>
            No operations waiting for operator review.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {queue.map((req) => (
            <div
              key={req.approval_id}
              className="rounded-lg p-4 space-y-3"
              style={{
                background: "#FAF8F4",
                border: "1px solid var(--border)",
                borderLeft: "3px solid #B4690E",
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <span className={`badge badge-${req.risk_level}`}>
                  {req.risk_level} risk
                </span>
                <span className="mono text-[10.5px]" style={{ color: "var(--text-muted)" }}>
                  {req.approval_id.slice(0, 8)}
                </span>
              </div>

              <div className="space-y-1 text-[12.5px]">
                <div className="flex items-center justify-between gap-2">
                  <span style={{ color: "var(--text-muted)" }}>Actor</span>
                  <span className="font-semibold text-[#122620]">{req.agent_id}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span style={{ color: "var(--text-muted)" }}>Action</span>
                  <span className="mono text-[#3E524C]">{req.action}</span>
                </div>
              </div>

              <p
                className="text-[12px] leading-relaxed p-2.5 rounded-md"
                style={{
                  background: "#FFFFFF",
                  border: "1px solid var(--border-subtle)",
                  color: "var(--text-secondary)",
                }}
              >
                {req.reason}
              </p>

              {req.parameters && Object.keys(req.parameters).length > 0 && (
                <pre
                  className="text-[10.5px] mono p-2 rounded-md overflow-x-auto max-h-20"
                  style={{
                    background: "#FFFFFF",
                    border: "1px solid var(--border-subtle)",
                    color: "var(--text-muted)",
                  }}
                >
                  {JSON.stringify(req.parameters, null, 2)}
                </pre>
              )}

              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  onClick={() => handleResolve(req.approval_id, "approved")}
                  disabled={processingId !== null}
                  className="h-9 rounded-lg text-[12.5px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
                  style={{
                    background: "#0F6B5B",
                    color: "#FFFFFF",
                  }}
                >
                  <Check className="w-3.5 h-3.5" />
                  Approve
                </button>
                <button
                  onClick={() => handleResolve(req.approval_id, "rejected")}
                  disabled={processingId !== null}
                  className="h-9 rounded-lg text-[12.5px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
                  style={{
                    background: "#FBEAEA",
                    border: "1px solid #EBC2C2",
                    color: "#962626",
                  }}
                >
                  <X className="w-3.5 h-3.5" />
                  Reject
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
