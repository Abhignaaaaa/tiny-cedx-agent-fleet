import { BaseAgent, AgentResult } from './BaseAgent.js';
import { PipelineRecord } from '../models/index.js';
import * as fs from 'fs';
import * as path from 'path';

export interface WorkerOutput {
  caseId: string;
  category: 'standard' | 'high_value' | 'enterprise';
  processingFee: number;
  riskScore: number;
  summary: string;
  confidence: number;
}

export class WorkerAgent extends BaseAgent {
  private promptTemplate: string;

  constructor() {
    super('Worker', 'Assembly Extraction Worker');
    const promptPath = path.resolve(process.cwd(), 'src/prompts/worker_v1.txt');
    this.promptTemplate = fs.readFileSync(promptPath, 'utf8');
  }

  public async processRecord(record: PipelineRecord, escalate: boolean, attempt: number): Promise<AgentResult<WorkerOutput>> {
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
    } else {
      return this.runLiveOpenAI(record.id, systemPrompt, userPrompt, model, start);
    }
  }

  private runReplay(caseId: string, attempt: number, model: string, startTime: number): AgentResult<WorkerOutput> {
    const attemptFile = path.resolve(process.cwd(), `src/transcripts/${caseId}_worker_attempt${attempt}.json`);
    const standardFile = path.resolve(process.cwd(), `src/transcripts/${caseId}_worker.json`);
    
    let filePath = '';
    if (fs.existsSync(attemptFile)) {
      filePath = attemptFile;
    } else if (fs.existsSync(standardFile)) {
      filePath = standardFile;
    }

    let parsedContent: WorkerOutput;
    let details = 'Loaded replay transcript.';

    if (filePath) {
      const content = fs.readFileSync(filePath, 'utf8');
      parsedContent = JSON.parse(content);
      details = `Loaded replay transcript from ${path.basename(filePath)}`;
    } else {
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

  private async runLiveOpenAI(
    caseId: string,
    systemPrompt: string,
    userPrompt: string,
    model: string,
    startTime: number
  ): Promise<AgentResult<WorkerOutput>> {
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

      const resBody = await response.json() as any;
      const text = resBody.choices[0].message.content || '{}';
      const outputData = JSON.parse(text) as WorkerOutput;
      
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
      } else {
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
    } catch (err: any) {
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
