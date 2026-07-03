import React, { useState, useEffect } from 'react';
import { PipelineRecord, AuditLogEntry, PipelineStats } from '../models/index.js';

export default function App() {
  const [records, setRecords] = useState<PipelineRecord[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [stats, setStats] = useState<PipelineStats>({
    totalRecords: 0,
    pendingReview: 0,
    approved: 0,
    delivered: 0,
    exceptions: 0,
    totalCostUsd: 0,
    totalTokens: 0
  });
  const [isReplay, setIsReplay] = useState<boolean>(true);
  const [loading, setLoading] = useState<boolean>(false);
  const [intakeType, setIntakeType] = useState<'json' | 'email' | 'pdf'>('json');
  const [intakePayload, setIntakePayload] = useState<string>('');

  const samplePayloads = {
    json: JSON.stringify({
      customer_id: "CUST-1001",
      email: "customer1001@example.com",
      amount: 250.00,
      currency: "USD",
      timestamp: new Date().toISOString(),
      notes: "Regular subscription payment"
    }, null, 2),
    email: `From: billing@business-partners.com
To: collections@ourcompany.com
Subject: Notice of Remittance: CUST-1002
Date: ${new Date().toUTCString()}

We have executed a bank wire for CUST-1002.
Details:
Customer ID: CUST-1002
Email: biller1002@domain.com
Amount: 1450.00
Currency: USD
Notes: Invoice payment for June 2026

Please update your ledger ledger.`,
    pdf: `==================================================
                 OFFICIAL INVOICE
==================================================
Invoice Number: INV-99081
Date: ${new Date().toISOString()}
Billed To: CUST-1003
Client Email: client1003@enterprise.com

--------------------------------------------------
Description                      Qty      Amount
--------------------------------------------------
Enterprise License Support       1        $4500.00
--------------------------------------------------
Total Due: $4500.00 USD
Payment Terms: Net 30

Notes: PDF Invoice generated automatically.
==================================================`
  };

  useEffect(() => {
    fetchData();
    fetchConfig();
  }, []);

  const fetchData = async () => {
    try {
      const recRes = await fetch('/api/records');
      const recs = await recRes.json() as PipelineRecord[];
      setRecords(recs);

      const auditRes = await fetch('/api/audit');
      const logs = await auditRes.json() as AuditLogEntry[];
      setAuditLogs(logs);

      const statsRes = await fetch('/api/stats');
      const st = await statsRes.json() as PipelineStats;
      setStats(st);

      if (recs.length > 0 && !selectedId) {
        setSelectedId(recs[0].id);
      }
    } catch (err) {
      console.error('Error fetching data:', err);
    }
  };

  const fetchConfig = async () => {
    try {
      const res = await fetch('/api/config');
      const config = await res.json();
      setIsReplay(config.replayLlm);
    } catch (err) {
      console.error('Error fetching config:', err);
    }
  };

  const handleToggleReplay = async (val: boolean) => {
    try {
      setLoading(true);
      await fetch('/api/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ replayLlm: val })
      });
      setIsReplay(val);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleRunPipeline = async (id: string) => {
    try {
      setLoading(true);
      await fetch(`/api/records/${id}/run`, { method: 'POST' });
      await fetchData();
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleSeedDemo = async () => {
    try {
      setLoading(true);
      await fetch('/api/seed', { method: 'POST' });
      await fetchData();
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleClearDb = async () => {
    try {
      setLoading(true);
      await fetch('/api/clear', { method: 'POST' });
      setRecords([]);
      setAuditLogs([]);
      setSelectedId(null);
      setStats({
        totalRecords: 0,
        pendingReview: 0,
        approved: 0,
        delivered: 0,
        exceptions: 0,
        totalCostUsd: 0,
        totalTokens: 0
      });
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleIntakeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!intakePayload.trim()) return;

    try {
      setLoading(true);
      const res = await fetch('/api/records', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sourceType: intakeType,
          rawPayload: intakePayload
        })
      });
      const data = await res.json() as PipelineRecord;
      setIntakePayload('');
      await fetchData();
      setSelectedId(data.id);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const loadSample = (type: 'json' | 'email' | 'pdf') => {
    setIntakeType(type);
    setIntakePayload(samplePayloads[type]);
  };

  const selectedRecord = records.find(r => r.id === selectedId);
  const selectedAudit = auditLogs.find(l => l.caseId === selectedId);

  // Status step calculations
  const getStepStatusClass = (record: PipelineRecord | undefined, step: string) => {
    if (!record) return '';
    const status = record.status;
    const isEx = status === 'exception';

    if (step === 'intake') return 'completed';
    if (step === 'orchestrate') {
      if (isEx && record.exception_reason !== 'BUDGET_EXCEEDED' && record.exception_reason !== 'VERIFICATION_FAILED') return 'completed';
      return 'completed';
    }
    if (step === 'worker') {
      if (status === 'draft') return 'active';
      if (status === 'in_review' || status === 'changes_requested' || status === 'approved' || status === 'delivered') return 'completed';
      if (isEx && (record.exception_reason === 'BUDGET_EXCEEDED' || record.exception_reason === 'VERIFICATION_FAILED')) return 'completed';
      return '';
    }
    if (step === 'verify') {
      if (status === 'in_review') return 'active';
      if (status === 'changes_requested') return 'active';
      if (status === 'approved' || status === 'delivered') return 'completed';
      return '';
    }
    if (step === 'delivery') {
      if (status === 'approved') return 'active';
      if (status === 'delivered') return 'completed';
      return '';
    }
    return '';
  };

  return (
    <div className="app-container">
      {/* Header bar */}
      <header className="header">
        <div className="logo-container">
          <div className="logo-icon"></div>
          <span className="logo-text">SECURE PIPELINE CONTROL ROOM</span>
        </div>
        <div className="controls-panel">
          <div className="toggle-switch" title="Toggle Replay Transcripts vs OpenAI Live Connections">
            <span 
              className={`toggle-option ${isReplay ? 'active' : ''}`}
              onClick={() => handleToggleReplay(true)}
            >
              Replay Transcripts
            </span>
            <span 
              className={`toggle-option ${!isReplay ? 'active' : ''}`}
              onClick={() => handleToggleReplay(false)}
            >
              Real API (OpenAI)
            </span>
          </div>
          <button className="btn btn-secondary" onClick={handleSeedDemo} disabled={loading}>
            ⚡ Auto-Seed Demo
          </button>
          <button className="btn btn-danger" onClick={handleClearDb} disabled={loading}>
            🗑️ Clear DB
          </button>
        </div>
      </header>

      {/* Main Stats Summary */}
      <div style={{ padding: '30px 40px 0 40px', maxWidth: '1600px', margin: '0 auto', width: '100%' }}>
        <div className="stats-grid">
          <div className="card-glass stat-item">
            <span className="stat-label">Total Intake Records</span>
            <span className="stat-val">{stats.totalRecords}</span>
          </div>
          <div className="card-glass stat-item">
            <span className="stat-label">Delivered Outputs</span>
            <span className="stat-val" style={{ color: 'var(--emerald)' }}>{stats.delivered}</span>
          </div>
          <div className="card-glass stat-item">
            <span className="stat-label">Exceptions Triggered</span>
            <span className="stat-val" style={{ color: 'var(--rose)' }}>{stats.exceptions}</span>
          </div>
          <div className="card-glass stat-item">
            <span className="stat-label">Accumulated Budget Spent</span>
            <span className="stat-val" style={{ color: 'var(--cyan)' }}>${stats.totalCostUsd.toFixed(5)}</span>
          </div>
        </div>
      </div>

      {/* Primary Dashboard workspace */}
      <main className="main-content">
        
        {/* Left Side Column */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '30px' }}>
          
          {/* Record Manual Intake submission form */}
          <section className="card-glass">
            <h2 className="card-title">📥 Document Intake Parse Entry</h2>
            <form onSubmit={handleIntakeSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div className="split-form">
                <div className="form-group">
                  <label className="form-label">Source Format Type</label>
                  <select 
                    className="source-select" 
                    value={intakeType} 
                    onChange={(e) => setIntakeType(e.target.value as any)}
                  >
                    <option value="json">JSON Schema Payload</option>
                    <option value="email">Raw RFC-822 Email Notice</option>
                    <option value="pdf">Simulated PDF OCR Layout</option>
                  </select>
                </div>
                <div className="form-group" style={{ justifyContent: 'flex-end' }}>
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <button type="button" className="btn btn-secondary" style={{ padding: '6px 12px', fontSize: '12px' }} onClick={() => loadSample(intakeType)}>
                      📋 Load Sample
                    </button>
                  </div>
                </div>
              </div>

              <div className="form-group">
                <label className="form-label">Document Text Content</label>
                <textarea 
                  className="textarea-custom" 
                  value={intakePayload}
                  onChange={(e) => setIntakePayload(e.target.value)}
                  placeholder="Paste JSON record, EML message headers & body, or formatted text invoice here..."
                  required
                />
              </div>

              <button type="submit" className="btn btn-primary" style={{ width: 'fit-content' }} disabled={loading}>
                🚀 Submit to Intake
              </button>
            </form>
          </section>

          {/* List of Intake Records */}
          <section className="card-glass">
            <h2 className="card-title">
              📂 Records Registry
              {loading && <span style={{ fontSize: '13px', color: 'var(--cyan)', fontWeight: 'normal' }}>Processing...</span>}
            </h2>
            <div className="pipelines-list">
              {records.length === 0 ? (
                <div className="empty-state">
                  <div className="empty-state-icon">📂</div>
                  <div>No records found in database registry. Click "Auto-Seed Demo" or load a sample above to start.</div>
                </div>
              ) : (
                records.map(rec => (
                  <div 
                    key={rec.id} 
                    className={`pipeline-item ${rec.id === selectedId ? 'active-item' : ''}`}
                    onClick={() => setSelectedId(rec.id)}
                  >
                    <div className="pipeline-meta">
                      <span className="pipeline-id">{rec.id}</span>
                      <span className="badge badge-draft" style={{ textTransform: 'uppercase', fontSize: '10px' }}>
                        Source: {rec.source_type}
                      </span>
                      <span className={`badge badge-${rec.status}`}>
                        {rec.status === 'exception' ? `Exception: ${rec.exception_reason}` : rec.status}
                      </span>
                    </div>

                    <div className="flow-map">
                      <div className={`flow-step ${getStepStatusClass(rec, 'intake')}`}>
                        1
                        <span className="flow-step-label">Intake</span>
                      </div>
                      <div className={`flow-step ${getStepStatusClass(rec, 'orchestrate')}`}>
                        2
                        <span className="flow-step-label">Orchestrate</span>
                      </div>
                      <div className={`flow-step ${getStepStatusClass(rec, 'worker')}`}>
                        3
                        <span className="flow-step-label">Assembly</span>
                      </div>
                      <div className={`flow-step ${getStepStatusClass(rec, 'verify')}`}>
                        4
                        <span className="flow-step-label">Verifier</span>
                      </div>
                      <div className={`flow-step ${getStepStatusClass(rec, 'delivery')}`}>
                        5
                        <span className="flow-step-label">Delivery</span>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>

        {/* Right Side Column (Selected Record detail & Agent Tracing log) */}
        <div className="detail-panel">
          {selectedRecord ? (
            <section className="card-glass">
              <div className="card-title">
                <span>📋 Case Inspection Details ({selectedRecord.id})</span>
                <div style={{ display: 'flex', gap: '10px' }}>
                  {(selectedRecord.status === 'draft' || selectedRecord.status === 'exception' || selectedRecord.status === 'changes_requested') && (
                    <button 
                      className="btn btn-primary" 
                      style={{ padding: '6px 14px', fontSize: '13px' }}
                      onClick={() => handleRunPipeline(selectedRecord.id)}
                      disabled={loading}
                    >
                      ▶️ Execute Pipeline
                    </button>
                  )}
                  {selectedRecord.status === 'delivered' && (
                    <a 
                      href={`/api/delivery/${selectedRecord.id}`} 
                      target="_blank" 
                      rel="noopener noreferrer" 
                      className="btn btn-secondary"
                      style={{ padding: '6px 14px', fontSize: '13px', textDecoration: 'none' }}
                    >
                      👁️ View Bill Output
                    </a>
                  )}
                </div>
              </div>

              {/* Exception alert if active */}
              {selectedRecord.status === 'exception' && (
                <div className="exception-box">
                  <div className="exception-header">
                    <span className="exception-title">⚠️ SYSTEM EXCEPTION TRIPPED: {selectedRecord.exception_reason}</span>
                  </div>
                  <div style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
                    Record was routed to the exception queue during pipeline evaluation. You can review/correct the payload in database or trigger a manual override attempt.
                  </div>
                </div>
              )}

              {/* Raw vs Normalized Data */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
                <div>
                  <h3 className="detail-section-title">Raw Document Intake Text</h3>
                  <pre className="data-preview" style={{ color: '#cbd5e1' }}>{selectedRecord.raw_payload}</pre>
                </div>

                {selectedRecord.normalized_data && (
                  <div>
                    <h3 className="detail-section-title">Normalized Data Contract</h3>
                    <pre className="data-preview">{JSON.stringify(selectedRecord.normalized_data, null, 2)}</pre>
                  </div>
                )}

                {/* Audit step logs */}
                {selectedAudit ? (
                  <div>
                    <h3 className="detail-section-title">Verified Agent Tracing Audit Log</h3>
                    
                    <div style={{ marginBottom: '15px', display: 'flex', gap: '10px', fontSize: '12px' }}>
                      <span className="trace-step-meta">Retries: {selectedAudit.retries}</span>
                      <span className="trace-step-meta">Model Engine: {selectedAudit.model}</span>
                      <span className="trace-step-meta">Prompt: {selectedAudit.promptVersion}</span>
                      <span className="trace-step-meta">USD cost: ${selectedAudit.costSummary.costUsd.toFixed(6)}</span>
                    </div>

                    <div className="trace-timeline">
                      {selectedAudit.agentTrace.map((tr, idx) => (
                        <div key={idx} className="trace-step-item">
                          <div className={`trace-indicator ${tr.status}`}></div>
                          <div className="trace-step-body">
                            <div className="trace-step-header">
                              <span className="trace-step-name">{tr.agentName} — {tr.action}</span>
                              <span className="trace-step-time">{new Date(tr.timestamp).toLocaleTimeString()}</span>
                            </div>
                            <div className="trace-step-desc">{tr.details}</div>
                            {tr.model && (
                              <div className="trace-step-meta">
                                <span>{tr.model}</span>
                                <span>{tr.tokens} tokens</span>
                                <span>${tr.costUsd?.toFixed(6)}</span>
                                <span>{tr.latencyMs}ms</span>
                              </div>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  selectedRecord.status !== 'exception' && (
                    <div style={{ color: 'var(--text-muted)', fontSize: '13px', textAlign: 'center', margin: '20px 0' }}>
                      Audit trace log will appear once the pipeline executes.
                    </div>
                  )
                )}
              </div>
            </section>
          ) : (
            <div className="card-glass" style={{ textAlign: 'center', padding: '60px 20px', color: 'var(--text-secondary)' }}>
              Select a record case from the left list to review its status, payload details, and agent trace lines.
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
