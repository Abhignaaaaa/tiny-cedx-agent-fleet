"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.BaseAgent = exports.BudgetManager = exports.BudgetExceededError = void 0;
class BudgetExceededError extends Error {
    constructor(message) {
        super(message);
        this.name = 'BudgetExceededError';
    }
}
exports.BudgetExceededError = BudgetExceededError;
class BudgetManager {
    maxCostUsd;
    maxSteps;
    tokensUsed = 0;
    costUsd = 0;
    latencyMs = 0;
    steps = 0;
    constructor(maxCostUsd = 0.05, maxSteps = 5) {
        this.maxCostUsd = maxCostUsd;
        this.maxSteps = maxSteps;
    }
    recordStep(tokens, cost, latency) {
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
exports.BudgetManager = BudgetManager;
class BaseAgent {
    name;
    role;
    constructor(name, role) {
        this.name = name;
        this.role = role;
    }
    createTrace(action, status, metrics) {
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
exports.BaseAgent = BaseAgent;
//# sourceMappingURL=BaseAgent.js.map