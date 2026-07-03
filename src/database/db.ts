import { Client } from 'pg';
import * as fs from 'fs';
import * as path from 'path';
import { PipelineRecord, RecordStatus, PipelineException, RecordPayload, AuditLogEntry, PipelineStats } from '../models/index.js';

class DatabaseService {
  private pgClient: Client | null = null;
  private isPostgres = false;
  private jsonDbPath = path.resolve(process.cwd(), 'src/database/local_db.json');

  constructor() {
    const dbUrl = process.env.DATABASE_URL;
    if (dbUrl) {
      this.isPostgres = true;
      this.pgClient = new Client({
        connectionString: dbUrl,
      });
    }
  }

  async init(): Promise<void> {
    if (this.isPostgres && this.pgClient) {
      try {
        console.log('Connecting to PostgreSQL database...');
        await this.pgClient.connect();
        console.log('PostgreSQL connected successfully.');
        
        // Create tables if not exist
        await this.pgClient.query(`
          CREATE TABLE IF NOT EXISTS records (
            id VARCHAR(50) PRIMARY KEY,
            source_type VARCHAR(20) NOT NULL,
            raw_payload TEXT NOT NULL,
            normalized_data JSONB,
            status VARCHAR(20) NOT NULL,
            exception_reason VARCHAR(50),
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
          );
        `);
        
        await this.pgClient.query(`
          CREATE TABLE IF NOT EXISTS audit_logs (
            id SERIAL PRIMARY KEY,
            case_id VARCHAR(50) NOT NULL,
            agent_trace JSONB NOT NULL,
            cost_summary JSONB NOT NULL,
            retries INTEGER NOT NULL,
            model VARCHAR(50) NOT NULL,
            prompt_version VARCHAR(20) NOT NULL,
            timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            reason_codes TEXT[] NOT NULL
          );
        `);
        console.log('PostgreSQL tables initialized.');
      } catch (err) {
        console.error('Failed to connect to PostgreSQL, falling back to local JSON database.', err);
        this.isPostgres = false;
        this.pgClient = null;
        this.initJsonDb();
      }
    } else {
      console.log('No DATABASE_URL found. Using local JSON database.');
      this.initJsonDb();
    }
  }

  private initJsonDb(): void {
    const dir = path.dirname(this.jsonDbPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    if (!fs.existsSync(this.jsonDbPath)) {
      fs.writeFileSync(this.jsonDbPath, JSON.stringify({ records: [], audit_logs: [] }, null, 2));
      console.log(`Initialized JSON database at ${this.jsonDbPath}`);
    }
  }

  private readJsonDb(): { records: PipelineRecord[]; audit_logs: AuditLogEntry[] } {
    this.initJsonDb();
    try {
      const content = fs.readFileSync(this.jsonDbPath, 'utf8');
      return JSON.parse(content);
    } catch (err) {
      console.error('Error reading JSON database', err);
      return { records: [], audit_logs: [] };
    }
  }

  private writeJsonDb(data: { records: PipelineRecord[]; audit_logs: AuditLogEntry[] }): void {
    try {
      fs.writeFileSync(this.jsonDbPath, JSON.stringify(data, null, 2));
    } catch (err) {
      console.error('Error writing JSON database', err);
    }
  }

  async createRecord(id: string, sourceType: 'json' | 'email' | 'pdf', rawPayload: string, status: RecordStatus = 'draft'): Promise<PipelineRecord> {
    const record: PipelineRecord = {
      id,
      source_type: sourceType,
      raw_payload: rawPayload,
      normalized_data: null,
      status,
      exception_reason: null,
      created_at: new Date().toISOString()
    };

    if (this.isPostgres && this.pgClient) {
      await this.pgClient.query(
        'INSERT INTO records (id, source_type, raw_payload, status) VALUES ($1, $2, $3, $4)',
        [record.id, record.source_type, record.raw_payload, record.status]
      );
    } else {
      const data = this.readJsonDb();
      data.records.push(record);
      this.writeJsonDb(data);
    }
    return record;
  }

  async updateRecord(id: string, updates: Partial<PipelineRecord>): Promise<PipelineRecord | null> {
    if (this.isPostgres && this.pgClient) {
      const setClauses: string[] = [];
      const values: any[] = [];
      let paramCount = 1;

      if (updates.status !== undefined) {
        setClauses.push(`status = $${paramCount++}`);
        values.push(updates.status);
      }
      if (updates.normalized_data !== undefined) {
        setClauses.push(`normalized_data = $${paramCount++}`);
        values.push(JSON.stringify(updates.normalized_data));
      }
      if (updates.exception_reason !== undefined) {
        setClauses.push(`exception_reason = $${paramCount++}`);
        values.push(updates.exception_reason);
      }

      if (setClauses.length === 0) return null;

      values.push(id);
      const query = `UPDATE records SET ${setClauses.join(', ')} WHERE id = $${paramCount} RETURNING *`;
      const res = await this.pgClient.query(query, values);
      if (res.rows.length === 0) return null;
      
      const row = res.rows[0];
      return {
        id: row.id,
        source_type: row.source_type,
        raw_payload: row.raw_payload,
        normalized_data: typeof row.normalized_data === 'string' ? JSON.parse(row.normalized_data) : row.normalized_data,
        status: row.status as RecordStatus,
        exception_reason: row.exception_reason as PipelineException | null,
        created_at: new Date(row.created_at).toISOString()
      };
    } else {
      const data = this.readJsonDb();
      const idx = data.records.findIndex(r => r.id === id);
      if (idx === -1) return null;
      
      data.records[idx] = { ...data.records[idx], ...updates };
      this.writeJsonDb(data);
      return data.records[idx];
    }
  }

  async getRecord(id: string): Promise<PipelineRecord | null> {
    if (this.isPostgres && this.pgClient) {
      const res = await this.pgClient.query('SELECT * FROM records WHERE id = $1', [id]);
      if (res.rows.length === 0) return null;
      const row = res.rows[0];
      return {
        id: row.id,
        source_type: row.source_type,
        raw_payload: row.raw_payload,
        normalized_data: row.normalized_data,
        status: row.status as RecordStatus,
        exception_reason: row.exception_reason as PipelineException | null,
        created_at: new Date(row.created_at).toISOString()
      };
    } else {
      const data = this.readJsonDb();
      return data.records.find(r => r.id === id) || null;
    }
  }

  async getRecords(): Promise<PipelineRecord[]> {
    if (this.isPostgres && this.pgClient) {
      const res = await this.pgClient.query('SELECT * FROM records ORDER BY created_at DESC');
      return res.rows.map(row => ({
        id: row.id,
        source_type: row.source_type as any,
        raw_payload: row.raw_payload,
        normalized_data: row.normalized_data,
        status: row.status as RecordStatus,
        exception_reason: row.exception_reason as PipelineException | null,
        created_at: new Date(row.created_at).toISOString()
      }));
    } else {
      const data = this.readJsonDb();
      return [...data.records].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
    }
  }

  async addAuditLog(entry: AuditLogEntry): Promise<void> {
    if (this.isPostgres && this.pgClient) {
      await this.pgClient.query(
        `INSERT INTO audit_logs (case_id, agent_trace, cost_summary, retries, model, prompt_version, reason_codes) 
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          entry.caseId,
          JSON.stringify(entry.agentTrace),
          JSON.stringify(entry.costSummary),
          entry.retries,
          entry.model,
          entry.promptVersion,
          entry.reasonCodes
        ]
      );
    } else {
      const data = this.readJsonDb();
      data.audit_logs.push(entry);
      this.writeJsonDb(data);
    }

    // Also persist audit log entry to the required file path: `src/audit/audit.json`
    this.appendToFileAuditLog(entry);
  }

  private appendToFileAuditLog(entry: AuditLogEntry): void {
    const auditFilePath = path.resolve(process.cwd(), 'src/audit/audit.json');
    const dir = path.dirname(auditFilePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    let logs: AuditLogEntry[] = [];
    if (fs.existsSync(auditFilePath)) {
      try {
        const content = fs.readFileSync(auditFilePath, 'utf8');
        logs = JSON.parse(content);
      } catch (err) {
        console.error('Error reading audit.json file', err);
      }
    }
    
    // Check if this case ID already exists in file logs, if so, replace it, else push
    const existingIndex = logs.findIndex(log => log.caseId === entry.caseId);
    if (existingIndex > -1) {
      logs[existingIndex] = entry;
    } else {
      logs.push(entry);
    }
    
    fs.writeFileSync(auditFilePath, JSON.stringify(logs, null, 2));
  }

  async getAuditLogs(): Promise<AuditLogEntry[]> {
    const auditFilePath = path.resolve(process.cwd(), 'src/audit/audit.json');
    if (fs.existsSync(auditFilePath)) {
      try {
        const content = fs.readFileSync(auditFilePath, 'utf8');
        return JSON.parse(content);
      } catch (err) {
        console.error('Error reading audit.json file', err);
      }
    }

    if (this.isPostgres && this.pgClient) {
      const res = await this.pgClient.query('SELECT * FROM audit_logs ORDER BY timestamp DESC');
      return res.rows.map(row => ({
        caseId: row.case_id,
        agentTrace: row.agent_trace,
        costSummary: row.cost_summary,
        retries: row.retries,
        model: row.model,
        promptVersion: row.prompt_version,
        timestamp: new Date(row.timestamp).toISOString(),
        reasonCodes: row.reason_codes
      }));
    } else {
      const data = this.readJsonDb();
      return data.audit_logs;
    }
  }

  async getStats(): Promise<PipelineStats> {
    const records = await this.getRecords();
    const logs = await this.getAuditLogs();

    const totalRecords = records.length;
    const pendingReview = records.filter(r => r.status === 'in_review').length;
    const approved = records.filter(r => r.status === 'approved').length;
    const delivered = records.filter(r => r.status === 'delivered').length;
    const exceptions = records.filter(r => r.status === 'exception').length;

    let totalCostUsd = 0;
    let totalTokens = 0;

    for (const log of logs) {
      totalCostUsd += Number(log.costSummary.costUsd || 0);
      totalTokens += Number(log.costSummary.tokensUsed || 0);
    }

    return {
      totalRecords,
      pendingReview,
      approved,
      delivered,
      exceptions,
      totalCostUsd: Number(totalCostUsd.toFixed(6)),
      totalTokens
    };
  }

  async clearDb(): Promise<void> {
    if (this.isPostgres && this.pgClient) {
      await this.pgClient.query('DELETE FROM records');
      await this.pgClient.query('DELETE FROM audit_logs');
    } else {
      this.writeJsonDb({ records: [], audit_logs: [] });
    }
    const auditFilePath = path.resolve(process.cwd(), 'src/audit/audit.json');
    if (fs.existsSync(auditFilePath)) {
      fs.writeFileSync(auditFilePath, JSON.stringify([], null, 2));
    }
  }
}

export const db = new DatabaseService();
export default db;
