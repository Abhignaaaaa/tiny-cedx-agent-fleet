export interface RecordPayload {
  customer_id: string;
  email: string;
  amount: number;
  currency: string;
  timestamp: string;
  notes?: string;
  [key: string]: any; // Allow other parsed values
}

export type RecordStatus = 
  | 'draft'
  | 'in_review'
  | 'changes_requested'
  | 'approved'
  | 'delivered'
  | 'exception';

export type PipelineException = 
  | 'STALE'
  | 'MISSING_INPUT'
  | 'OUTLIER'
  | 'INJECTION_BLOCKED'
  | 'LOW_CONFIDENCE'
  | 'UNVERIFIED_ANOMALY'
  | 'BUDGET_EXCEEDED'
  | 'VERIFICATION_FAILED';

export interface PipelineRecord {
  id: string;
  source_type: 'json' | 'email' | 'pdf';
  raw_payload: string;
  normalized_data: RecordPayload | null;
  status: RecordStatus;
  exception_reason: PipelineException | null;
  created_at: string;
}

export interface CostSummary {
  tokensUsed: number;
  costUsd: number;
  latencyMs: number;
  steps: number;
}

export interface AgentTraceStep {
  agentName: string;
  action: string;
  model?: string;
  tokens?: number;
  costUsd?: number;
  latencyMs?: number;
  timestamp: string;
  status: 'success' | 'failure';
  details?: string;
}

export interface AuditLogEntry {
  caseId: string;
  agentTrace: AgentTraceStep[];
  costSummary: CostSummary;
  retries: number;
  model: string;
  promptVersion: string;
  timestamp: string;
  reasonCodes: string[];
}

export interface PipelineStats {
  totalRecords: number;
  pendingReview: number;
  approved: number;
  delivered: number;
  exceptions: number;
  totalCostUsd: number;
  totalTokens: number;
}
