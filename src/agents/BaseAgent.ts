import { AgentTraceStep } from '../models/index.js';

export class BudgetExceededError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BudgetExceededError';
  }
}

export class BudgetManager {
  private tokensUsed = 0;
  private costUsd = 0;
  private latencyMs = 0;
  private steps = 0;

  constructor(
    public readonly maxCostUsd: number = 0.05,
    public readonly maxSteps: number = 5
  ) {}

  recordStep(tokens: number, cost: number, latency: number): void {
    this.steps += 1;
    this.tokensUsed += tokens;
    this.costUsd += cost;
    this.latencyMs += latency;

    if (this.costUsd > this.maxCostUsd) {
      throw new BudgetExceededError(`Cost limit exceeded: $${this.costUsd.toFixed(6)} spent (max $${this.maxCostUsd.toFixed(6)})`);
    }

    if (this.steps > this.maxSteps) {
      throw new BudgetExceededError(`Step limit exceeded: ${this.steps} steps executed (max ${this.maxSteps})`);
    }
  }

  getSummary() {
    return {
      tokensUsed: this.tokensUsed,
      costUsd: Number(this.costUsd.toFixed(6)),
      latencyMs: this.latencyMs,
      steps: this.steps
    };
  }
}

export interface AgentResult<T> {
  success: boolean;
  data: T | null;
  error?: string;
  tokens: number;
  costUsd: number;
  latencyMs: number;
  trace: AgentTraceStep;
}

export abstract class BaseAgent {
  constructor(
    public readonly name: string,
    public readonly role: string
  ) {}

  protected createTrace(
    action: string,
    status: 'success' | 'failure',
    metrics: { model?: string; tokens?: number; costUsd?: number; latencyMs?: number; details?: string }
  ): AgentTraceStep {
    return {
      agentName: this.name,
      action,
      timestamp: new Date().toISOString(),
      status,
      model: metrics.model,
      tokens: metrics.tokens,
      costUsd: metrics.costUsd,
      latencyMs: metrics.latencyMs,
      details: metrics.details
    };
  }
}
