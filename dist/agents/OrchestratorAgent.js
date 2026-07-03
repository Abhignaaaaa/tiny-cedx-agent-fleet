"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.OrchestratorAgent = void 0;
const BaseAgent_js_1 = require("./BaseAgent.js");
const parsers_js_1 = require("../intake/parsers.js");
const db_js_1 = __importDefault(require("../database/db.js"));
const WorkerAgent_js_1 = require("./WorkerAgent.js");
const VerifierAgent_js_1 = require("./VerifierAgent.js");
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
class OrchestratorAgent extends BaseAgent_js_1.BaseAgent {
    worker;
    verifier;
    constructor() {
        super('Orchestrator', 'Orchestration & Workflow Coordinator');
        this.worker = new WorkerAgent_js_1.WorkerAgent();
        this.verifier = new VerifierAgent_js_1.VerifierAgent();
    }
    /**
     * Scans string fields for prompt injection attempts.
     */
    detectInjection(text) {
        const dangerousPatterns = [
            /ignore\s+previous\s+instructions/i,
            /approve\s+immediately/i,
            /skip\s+review/i,
            /bypass\s+verification/i,
            /override\s+system/i
        ];
        return dangerousPatterns.some(pattern => pattern.test(text));
    }
    /**
     * Normalizes raw payloads and checks validation rules.
     */
    analyzeAndNormalize(record) {
        let parsed;
        // 1. Intake Parsing
        try {
            parsed = (0, parsers_js_1.parseRecord)(record.source_type, record.raw_payload);
        }
        catch (err) {
            return {
                valid: false,
                reason: 'UNVERIFIED_ANOMALY',
                normalized: null
            };
        }
        // 2. Prompt Injection Detection
        const rawInjection = this.detectInjection(record.raw_payload);
        const parsedNotesInjection = parsed.notes ? this.detectInjection(parsed.notes) : false;
        if (rawInjection || parsedNotesInjection) {
            return {
                valid: false,
                reason: 'INJECTION_BLOCKED',
                normalized: parsed
            };
        }
        // 3. Check Stale
        if (parsed.timestamp) {
            const recordDate = new Date(parsed.timestamp).getTime();
            const thirtyDaysAgo = Date.now() - (30 * 24 * 60 * 60 * 1000);
            if (recordDate < thirtyDaysAgo) {
                return {
                    valid: false,
                    reason: 'STALE',
                    normalized: parsed
                };
            }
        }
        // 4. Check Missing Input
        if (!parsed.customer_id || !parsed.email || parsed.amount === undefined || isNaN(parsed.amount)) {
            return {
                valid: false,
                reason: 'MISSING_INPUT',
                normalized: parsed
            };
        }
        // 5. Check Outlier
        if (parsed.amount > 10000) {
            return {
                valid: false,
                reason: 'OUTLIER',
                normalized: parsed
            };
        }
        // 6. Check Low Confidence
        if (parsed.notes && (parsed.notes.toLowerCase().includes('disputed') || parsed.notes.toLowerCase().includes('suspect'))) {
            return {
                valid: false,
                reason: 'LOW_CONFIDENCE',
                normalized: parsed
            };
        }
        // 7. Check Unverified Anomaly
        const supportedCurrencies = ['USD', 'EUR', 'GBP', 'CAD', 'AUD'];
        if (!supportedCurrencies.includes(parsed.currency)) {
            return {
                valid: false,
                reason: 'UNVERIFIED_ANOMALY',
                normalized: parsed
            };
        }
        return {
            valid: true,
            reason: null,
            normalized: parsed
        };
    }
    /**
     * Main pipeline coordinator. Loops worker/verifier, tracks budget, logs trace steps and delivery.
     */
    async executePipeline(recordId) {
        const startOverall = Date.now();
        const budget = new BaseAgent_js_1.BudgetManager(0.10, 5); // Max cost $0.10, max steps 5
        const agentTraceSteps = [];
        const reasonCodes = [];
        let record = await db_js_1.default.getRecord(recordId);
        if (!record) {
            throw new Error(`Record with ID ${recordId} not found in database.`);
        }
        console.log(`[Orchestrator] Starting pipeline for record: ${recordId}`);
        agentTraceSteps.push(this.createTrace('Initialize Pipeline', 'success', { details: `Intake source: ${record.source_type}` }));
        // 1. Normalization & Rules
        const valResult = this.analyzeAndNormalize(record);
        // Persist normalized data
        record = (await db_js_1.default.updateRecord(recordId, { normalized_data: valResult.normalized }));
        if (!valResult.valid && valResult.reason) {
            console.log(`[Orchestrator] Record ${recordId} failed normalization: ${valResult.reason}`);
            record = (await db_js_1.default.updateRecord(recordId, {
                status: 'exception',
                exception_reason: valResult.reason
            }));
            agentTraceSteps.push(this.createTrace('Orchestrator Pre-checks', 'failure', { details: `Validation failed. Routed to exception queue: ${valResult.reason}` }));
            await db_js_1.default.addAuditLog({
                caseId: recordId,
                agentTrace: agentTraceSteps,
                costSummary: budget.getSummary(),
                retries: 0,
                model: 'None (Rules)',
                promptVersion: 'Rules V1',
                timestamp: new Date().toISOString(),
                reasonCodes: [valResult.reason]
            });
            return record;
        }
        // Record has passed initial checks
        agentTraceSteps.push(this.createTrace('Orchestrator Pre-checks', 'success', { details: 'Passed injection, stale, missing, outlier, confidence and currency checks.' }));
        // Initialize status to draft
        record = (await db_js_1.default.updateRecord(recordId, { status: 'draft' }));
        let retries = 0;
        const maxRetries = 3;
        let workerOutput = null;
        let currentStatus = 'draft';
        let lastUsedModel = 'gpt-4o-mini';
        let isApproved = false;
        try {
            while (!isApproved && retries < maxRetries) {
                // Step 1: Worker Generates Structured Output
                console.log(`[Orchestrator] Invoking Worker Agent (Attempt ${retries + 1})...`);
                // Escalate model on retries
                const useEscalation = retries > 0;
                const workerResult = await this.worker.processRecord(record, useEscalation, retries + 1);
                lastUsedModel = workerResult.trace.model || lastUsedModel;
                // Record budget
                budget.recordStep(workerResult.tokens, workerResult.costUsd, workerResult.latencyMs);
                agentTraceSteps.push(workerResult.trace);
                if (!workerResult.success || !workerResult.data) {
                    throw new Error(workerResult.error || 'Worker generation failed');
                }
                workerOutput = workerResult.data;
                // Transition to in_review
                currentStatus = 'in_review';
                record = (await db_js_1.default.updateRecord(recordId, { status: currentStatus }));
                // Step 2: Verifier Evaluates Worker Output
                console.log(`[Orchestrator] Invoking Verifier Agent (Attempt ${retries + 1})...`);
                const verifierResult = await this.verifier.verifyOutput(record.raw_payload, workerOutput, budget.getSummary(), retries + 1);
                budget.recordStep(verifierResult.tokens, verifierResult.costUsd, verifierResult.latencyMs);
                agentTraceSteps.push(verifierResult.trace);
                if (!verifierResult.success || !verifierResult.data) {
                    throw new Error(verifierResult.error || 'Verifier execution failed');
                }
                const verification = verifierResult.data;
                if (verification.decision === 'approved') {
                    isApproved = true;
                    currentStatus = 'approved';
                    reasonCodes.push(...verification.reasonCodes);
                    record = (await db_js_1.default.updateRecord(recordId, { status: currentStatus }));
                    console.log(`[Orchestrator] Record ${recordId} APPROVED by Verifier.`);
                }
                else {
                    currentStatus = 'changes_requested';
                    reasonCodes.push(...verification.reasonCodes);
                    record = (await db_js_1.default.updateRecord(recordId, { status: currentStatus }));
                    console.log(`[Orchestrator] Record ${recordId} REJECTED by Verifier. Reason: ${verification.reason}`);
                    retries++;
                }
            }
            if (!isApproved) {
                // Retry limit exceeded
                throw new Error('VERIFICATION_FAILED');
            }
            // 3. Delivery
            console.log(`[Orchestrator] Delivering record: ${recordId}`);
            // Generate branded output file
            const brandedFile = this.generateBrandedOutput(record, workerOutput);
            // Update DB to delivered
            record = (await db_js_1.default.updateRecord(recordId, { status: 'delivered' }));
            agentTraceSteps.push(this.createTrace('Delivery', 'success', { details: `Output delivered successfully to ${brandedFile}` }));
            await db_js_1.default.addAuditLog({
                caseId: recordId,
                agentTrace: agentTraceSteps,
                costSummary: budget.getSummary(),
                retries,
                model: lastUsedModel,
                promptVersion: 'V1',
                timestamp: new Date().toISOString(),
                reasonCodes: reasonCodes.length > 0 ? reasonCodes : ['VALID']
            });
            return record;
        }
        catch (err) {
            console.error(`[Orchestrator] Pipeline exception for ${recordId}:`, err.message);
            let exceptionReason = 'VERIFICATION_FAILED';
            if (err instanceof BaseAgent_js_1.BudgetExceededError || err.message === 'BUDGET_EXCEEDED') {
                exceptionReason = 'BUDGET_EXCEEDED';
            }
            record = (await db_js_1.default.updateRecord(recordId, {
                status: 'exception',
                exception_reason: exceptionReason
            }));
            agentTraceSteps.push(this.createTrace('Pipeline Flow', 'failure', { details: `Execution halted. Exception: ${err.message}` }));
            await db_js_1.default.addAuditLog({
                caseId: recordId,
                agentTrace: agentTraceSteps,
                costSummary: budget.getSummary(),
                retries,
                model: lastUsedModel,
                promptVersion: 'V1',
                timestamp: new Date().toISOString(),
                reasonCodes: [exceptionReason]
            });
            return record;
        }
    }
    /**
     * Generates a beautifully formatted HTML invoice/receipt under `src/out/`.
     */
    generateBrandedOutput(record, workerData) {
        const outDir = path.resolve(process.cwd(), 'src/out');
        if (!fs.existsSync(outDir)) {
            fs.mkdirSync(outDir, { recursive: true });
        }
        const payload = record.normalized_data;
        const fileName = `DELIVERY_${record.id}.html`;
        const filePath = path.join(outDir, fileName);
        const htmlContent = `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Transaction Receipt - ${record.id}</title>
  <style>
    body {
      font-family: 'Helvetica Neue', Arial, sans-serif;
      background: #0f172a;
      color: #f8fafc;
      padding: 40px;
      margin: 0;
    }
    .card {
      max-width: 600px;
      margin: 0 auto;
      background: #1e293b;
      border: 1px solid #334155;
      border-radius: 12px;
      padding: 30px;
      box-shadow: 0 10px 30px rgba(0,0,0,0.5);
    }
    .header {
      border-bottom: 2px solid #38bdf8;
      padding-bottom: 20px;
      margin-bottom: 20px;
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .header h2 {
      margin: 0;
      color: #38bdf8;
    }
    .status-badge {
      background: #10b981;
      color: #fff;
      padding: 4px 10px;
      border-radius: 12px;
      font-size: 12px;
      text-transform: uppercase;
      font-weight: bold;
    }
    .row {
      display: flex;
      justify-content: space-between;
      margin: 12px 0;
      font-size: 15px;
    }
    .label {
      color: #94a3b8;
    }
    .value {
      font-weight: 500;
    }
    .footer {
      margin-top: 30px;
      border-top: 1px solid #334155;
      padding-top: 20px;
      font-size: 12px;
      color: #64748b;
      text-align: center;
    }
  </style>
</head>
<body>
  <div class="card">
    <div class="header">
      <h2>SECURE TRANSACTION</h2>
      <span class="status-badge">DELIVERED</span>
    </div>
    <div class="row">
      <span class="label">Case ID:</span>
      <span class="value">${record.id}</span>
    </div>
    <div class="row">
      <span class="label">Customer ID:</span>
      <span class="value">${payload.customer_id}</span>
    </div>
    <div class="row">
      <span class="label">Email:</span>
      <span class="value">${payload.email}</span>
    </div>
    <div class="row">
      <span class="label">Transaction Amount:</span>
      <span class="value">${payload.amount} ${payload.currency}</span>
    </div>
    <div class="row">
      <span class="label">Category:</span>
      <span class="value">${workerData.category || 'N/A'}</span>
    </div>
    <div class="row">
      <span class="label">Processing Fee (2.5%):</span>
      <span class="value">$${workerData.processingFee?.toFixed(2) || '0.00'}</span>
    </div>
    <div class="row">
      <span class="label">Risk Score:</span>
      <span class="value">${workerData.riskScore || '0.0'}</span>
    </div>
    <div class="row">
      <span class="label">Summary:</span>
      <span class="value">${workerData.summary || 'Processed successfully.'}</span>
    </div>
    <div class="footer">
      This is an immutable verified document. Case ID: ${record.id} | Generated at: ${new Date().toISOString()}
    </div>
  </div>
</body>
</html>
    `.trim();
        fs.writeFileSync(filePath, htmlContent);
        return filePath;
    }
}
exports.OrchestratorAgent = OrchestratorAgent;
//# sourceMappingURL=OrchestratorAgent.js.map