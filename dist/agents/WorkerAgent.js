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
Object.defineProperty(exports, "__esModule", { value: true });
exports.WorkerAgent = void 0;
const BaseAgent_js_1 = require("./BaseAgent.js");
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
class WorkerAgent extends BaseAgent_js_1.BaseAgent {
    promptTemplate;
    constructor() {
        super('Worker', 'Assembly Extraction Worker');
        const promptPath = path.resolve(process.cwd(), 'src/prompts/worker_v1.txt');
        this.promptTemplate = fs.readFileSync(promptPath, 'utf8');
    }
    async processRecord(record, escalate, attempt) {
        const start = Date.now();
        const model = escalate ? 'gpt-4o' : 'gpt-4o-mini';
        const systemPrompt = this.promptTemplate;
        const userPrompt = `Normalized payload to analyze:\n${JSON.stringify(record.normalized_data, null, 2)}`;
        const isReplay = process.env.REPLAY_LLM === 'true' || !process.env.OPENAI_API_KEY;
        if (isReplay) {
            if (!process.env.OPENAI_API_KEY && process.env.REPLAY_LLM === 'false') {
                console.warn('[Worker] REPLAY_LLM=false but no OPENAI_API_KEY provided. Falling back to Replay Mode.');
            }
            return this.runReplay(record.id, attempt, model, start);
        }
        else {
            return this.runLiveOpenAI(record.id, systemPrompt, userPrompt, model, start);
        }
    }
    runReplay(caseId, attempt, model, startTime) {
        const attemptFile = path.resolve(process.cwd(), `src/transcripts/${caseId}_worker_attempt${attempt}.json`);
        const standardFile = path.resolve(process.cwd(), `src/transcripts/${caseId}_worker.json`);
        let filePath = '';
        if (fs.existsSync(attemptFile)) {
            filePath = attemptFile;
        }
        else if (fs.existsSync(standardFile)) {
            filePath = standardFile;
        }
        let parsedContent;
        let details = 'Loaded replay transcript.';
        if (filePath) {
            const content = fs.readFileSync(filePath, 'utf8');
            parsedContent = JSON.parse(content);
            details = `Loaded replay transcript from ${path.basename(filePath)}`;
        }
        else {
            // Graceful programmatic fallback for unspecified cases
            console.warn(`[Worker] Replay transcript not found for ${caseId} at attempt ${attempt}. Generating programmatic fallback mock.`);
            const amount = 500;
            parsedContent = {
                caseId,
                category: 'standard',
                processingFee: amount * 0.025,
                riskScore: 0.1,
                summary: `Programmatic fallback mock for ${caseId}`,
                confidence: 0.9
            };
            details = 'Generated fallback programmatic mock response (no transcript found).';
        }
        const latency = Date.now() - startTime;
        // Mock tokens & cost
        const tokens = 350;
        const costUsd = model === 'gpt-4o' ? 0.0035 : 0.00015;
        const trace = this.createTrace('Worker Extraction', 'success', {
            model,
            tokens,
            costUsd,
            latencyMs: latency,
            details
        });
        return {
            success: true,
            data: parsedContent,
            tokens,
            costUsd,
            latencyMs: latency,
            trace
        };
    }
    async runLiveOpenAI(caseId, systemPrompt, userPrompt, model, startTime) {
        try {
            const response = await fetch('https://api.openai.com/v1/chat/completions', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${process.env.OPENAI_API_KEY}`
                },
                body: JSON.stringify({
                    model,
                    messages: [
                        { role: 'system', content: systemPrompt },
                        { role: 'user', content: userPrompt }
                    ],
                    temperature: 0,
                    response_format: { type: 'json_object' }
                })
            });
            if (!response.ok) {
                const errorText = await response.text();
                throw new Error(`OpenAI API request failed: ${response.status} ${response.statusText} - ${errorText}`);
            }
            const resBody = await response.json();
            const text = resBody.choices[0].message.content || '{}';
            const outputData = JSON.parse(text);
            const usage = resBody.usage || { prompt_tokens: 0, completion_tokens: 0 };
            const promptTokens = usage.prompt_tokens;
            const completionTokens = usage.completion_tokens;
            const totalTokens = promptTokens + completionTokens;
            // Price mapping
            // gpt-4o-mini: input = $0.150 / 1M tokens ($0.00000015), output = $0.600 / 1M tokens ($0.0000006)
            // gpt-4o: input = $5.00 / 1M tokens ($0.000005), output = $15.00 / 1M tokens ($0.000015)
            let costUsd = 0;
            if (model === 'gpt-4o') {
                costUsd = (promptTokens * 0.000005) + (completionTokens * 0.000015);
            }
            else {
                costUsd = (promptTokens * 0.00000015) + (completionTokens * 0.0000006);
            }
            const latency = Date.now() - startTime;
            const trace = this.createTrace('Worker Extraction', 'success', {
                model,
                tokens: totalTokens,
                costUsd,
                latencyMs: latency,
                details: 'Live OpenAI generation completed.'
            });
            return {
                success: true,
                data: outputData,
                tokens: totalTokens,
                costUsd,
                latencyMs: latency,
                trace
            };
        }
        catch (err) {
            const latency = Date.now() - startTime;
            const trace = this.createTrace('Worker Extraction', 'failure', {
                model,
                tokens: 0,
                costUsd: 0,
                latencyMs: latency,
                details: `OpenAI execution failed: ${err.message}`
            });
            return {
                success: false,
                data: null,
                error: err.message,
                tokens: 0,
                costUsd: 0,
                latencyMs: latency,
                trace
            };
        }
    }
}
exports.WorkerAgent = WorkerAgent;
//# sourceMappingURL=WorkerAgent.js.map