"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = App;
const jsx_runtime_1 = require("react/jsx-runtime");
const react_1 = require("react");
function App() {
    const [records, setRecords] = (0, react_1.useState)([]);
    const [selectedId, setSelectedId] = (0, react_1.useState)(null);
    const [auditLogs, setAuditLogs] = (0, react_1.useState)([]);
    const [stats, setStats] = (0, react_1.useState)({
        totalRecords: 0,
        pendingReview: 0,
        approved: 0,
        delivered: 0,
        exceptions: 0,
        totalCostUsd: 0,
        totalTokens: 0
    });
    const [isReplay, setIsReplay] = (0, react_1.useState)(true);
    const [loading, setLoading] = (0, react_1.useState)(false);
    const [intakeType, setIntakeType] = (0, react_1.useState)('json');
    const [intakePayload, setIntakePayload] = (0, react_1.useState)('');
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
    (0, react_1.useEffect)(() => {
        fetchData();
        fetchConfig();
    }, []);
    const fetchData = async () => {
        try {
            const recRes = await fetch('/api/records');
            const recs = await recRes.json();
            setRecords(recs);
            const auditRes = await fetch('/api/audit');
            const logs = await auditRes.json();
            setAuditLogs(logs);
            const statsRes = await fetch('/api/stats');
            const st = await statsRes.json();
            setStats(st);
            if (recs.length > 0 && !selectedId) {
                setSelectedId(recs[0].id);
            }
        }
        catch (err) {
            console.error('Error fetching data:', err);
        }
    };
    const fetchConfig = async () => {
        try {
            const res = await fetch('/api/config');
            const config = await res.json();
            setIsReplay(config.replayLlm);
        }
        catch (err) {
            console.error('Error fetching config:', err);
        }
    };
    const handleToggleReplay = async (val) => {
        try {
            setLoading(true);
            await fetch('/api/config', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ replayLlm: val })
            });
            setIsReplay(val);
        }
        catch (err) {
            console.error(err);
        }
        finally {
            setLoading(false);
        }
    };
    const handleRunPipeline = async (id) => {
        try {
            setLoading(true);
            await fetch(`/api/records/${id}/run`, { method: 'POST' });
            await fetchData();
        }
        catch (err) {
            console.error(err);
        }
        finally {
            setLoading(false);
        }
    };
    const handleSeedDemo = async () => {
        try {
            setLoading(true);
            await fetch('/api/seed', { method: 'POST' });
            await fetchData();
        }
        catch (err) {
            console.error(err);
        }
        finally {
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
        }
        catch (err) {
            console.error(err);
        }
        finally {
            setLoading(false);
        }
    };
    const handleIntakeSubmit = async (e) => {
        e.preventDefault();
        if (!intakePayload.trim())
            return;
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
            const data = await res.json();
            setIntakePayload('');
            await fetchData();
            setSelectedId(data.id);
        }
        catch (err) {
            console.error(err);
        }
        finally {
            setLoading(false);
        }
    };
    const loadSample = (type) => {
        setIntakeType(type);
        setIntakePayload(samplePayloads[type]);
    };
    const selectedRecord = records.find(r => r.id === selectedId);
    const selectedAudit = auditLogs.find(l => l.caseId === selectedId);
    // Status step calculations
    const getStepStatusClass = (record, step) => {
        if (!record)
            return '';
        const status = record.status;
        const isEx = status === 'exception';
        if (step === 'intake')
            return 'completed';
        if (step === 'orchestrate') {
            if (isEx && record.exception_reason !== 'BUDGET_EXCEEDED' && record.exception_reason !== 'VERIFICATION_FAILED')
                return 'completed';
            return 'completed';
        }
        if (step === 'worker') {
            if (status === 'draft')
                return 'active';
            if (status === 'in_review' || status === 'changes_requested' || status === 'approved' || status === 'delivered')
                return 'completed';
            if (isEx && (record.exception_reason === 'BUDGET_EXCEEDED' || record.exception_reason === 'VERIFICATION_FAILED'))
                return 'completed';
            return '';
        }
        if (step === 'verify') {
            if (status === 'in_review')
                return 'active';
            if (status === 'changes_requested')
                return 'active';
            if (status === 'approved' || status === 'delivered')
                return 'completed';
            return '';
        }
        if (step === 'delivery') {
            if (status === 'approved')
                return 'active';
            if (status === 'delivered')
                return 'completed';
            return '';
        }
        return '';
    };
    return ((0, jsx_runtime_1.jsxs)("div", { className: "app-container", children: [(0, jsx_runtime_1.jsxs)("header", { className: "header", children: [(0, jsx_runtime_1.jsxs)("div", { className: "logo-container", children: [(0, jsx_runtime_1.jsx)("div", { className: "logo-icon" }), (0, jsx_runtime_1.jsx)("span", { className: "logo-text", children: "SECURE PIPELINE CONTROL ROOM" })] }), (0, jsx_runtime_1.jsxs)("div", { className: "controls-panel", children: [(0, jsx_runtime_1.jsxs)("div", { className: "toggle-switch", title: "Toggle Replay Transcripts vs OpenAI Live Connections", children: [(0, jsx_runtime_1.jsx)("span", { className: `toggle-option ${isReplay ? 'active' : ''}`, onClick: () => handleToggleReplay(true), children: "Replay Transcripts" }), (0, jsx_runtime_1.jsx)("span", { className: `toggle-option ${!isReplay ? 'active' : ''}`, onClick: () => handleToggleReplay(false), children: "Real API (OpenAI)" })] }), (0, jsx_runtime_1.jsx)("button", { className: "btn btn-secondary", onClick: handleSeedDemo, disabled: loading, children: "\u26A1 Auto-Seed Demo" }), (0, jsx_runtime_1.jsx)("button", { className: "btn btn-danger", onClick: handleClearDb, disabled: loading, children: "\uD83D\uDDD1\uFE0F Clear DB" })] })] }), (0, jsx_runtime_1.jsx)("div", { style: { padding: '30px 40px 0 40px', maxWidth: '1600px', margin: '0 auto', width: '100%' }, children: (0, jsx_runtime_1.jsxs)("div", { className: "stats-grid", children: [(0, jsx_runtime_1.jsxs)("div", { className: "card-glass stat-item", children: [(0, jsx_runtime_1.jsx)("span", { className: "stat-label", children: "Total Intake Records" }), (0, jsx_runtime_1.jsx)("span", { className: "stat-val", children: stats.totalRecords })] }), (0, jsx_runtime_1.jsxs)("div", { className: "card-glass stat-item", children: [(0, jsx_runtime_1.jsx)("span", { className: "stat-label", children: "Delivered Outputs" }), (0, jsx_runtime_1.jsx)("span", { className: "stat-val", style: { color: 'var(--emerald)' }, children: stats.delivered })] }), (0, jsx_runtime_1.jsxs)("div", { className: "card-glass stat-item", children: [(0, jsx_runtime_1.jsx)("span", { className: "stat-label", children: "Exceptions Triggered" }), (0, jsx_runtime_1.jsx)("span", { className: "stat-val", style: { color: 'var(--rose)' }, children: stats.exceptions })] }), (0, jsx_runtime_1.jsxs)("div", { className: "card-glass stat-item", children: [(0, jsx_runtime_1.jsx)("span", { className: "stat-label", children: "Accumulated Budget Spent" }), (0, jsx_runtime_1.jsxs)("span", { className: "stat-val", style: { color: 'var(--cyan)' }, children: ["$", stats.totalCostUsd.toFixed(5)] })] })] }) }), (0, jsx_runtime_1.jsxs)("main", { className: "main-content", children: [(0, jsx_runtime_1.jsxs)("div", { style: { display: 'flex', flexDirection: 'column', gap: '30px' }, children: [(0, jsx_runtime_1.jsxs)("section", { className: "card-glass", children: [(0, jsx_runtime_1.jsx)("h2", { className: "card-title", children: "\uD83D\uDCE5 Document Intake Parse Entry" }), (0, jsx_runtime_1.jsxs)("form", { onSubmit: handleIntakeSubmit, style: { display: 'flex', flexDirection: 'column', gap: '16px' }, children: [(0, jsx_runtime_1.jsxs)("div", { className: "split-form", children: [(0, jsx_runtime_1.jsxs)("div", { className: "form-group", children: [(0, jsx_runtime_1.jsx)("label", { className: "form-label", children: "Source Format Type" }), (0, jsx_runtime_1.jsxs)("select", { className: "source-select", value: intakeType, onChange: (e) => setIntakeType(e.target.value), children: [(0, jsx_runtime_1.jsx)("option", { value: "json", children: "JSON Schema Payload" }), (0, jsx_runtime_1.jsx)("option", { value: "email", children: "Raw RFC-822 Email Notice" }), (0, jsx_runtime_1.jsx)("option", { value: "pdf", children: "Simulated PDF OCR Layout" })] })] }), (0, jsx_runtime_1.jsx)("div", { className: "form-group", style: { justifyContent: 'flex-end' }, children: (0, jsx_runtime_1.jsx)("div", { style: { display: 'flex', gap: '8px' }, children: (0, jsx_runtime_1.jsx)("button", { type: "button", className: "btn btn-secondary", style: { padding: '6px 12px', fontSize: '12px' }, onClick: () => loadSample(intakeType), children: "\uD83D\uDCCB Load Sample" }) }) })] }), (0, jsx_runtime_1.jsxs)("div", { className: "form-group", children: [(0, jsx_runtime_1.jsx)("label", { className: "form-label", children: "Document Text Content" }), (0, jsx_runtime_1.jsx)("textarea", { className: "textarea-custom", value: intakePayload, onChange: (e) => setIntakePayload(e.target.value), placeholder: "Paste JSON record, EML message headers & body, or formatted text invoice here...", required: true })] }), (0, jsx_runtime_1.jsx)("button", { type: "submit", className: "btn btn-primary", style: { width: 'fit-content' }, disabled: loading, children: "\uD83D\uDE80 Submit to Intake" })] })] }), (0, jsx_runtime_1.jsxs)("section", { className: "card-glass", children: [(0, jsx_runtime_1.jsxs)("h2", { className: "card-title", children: ["\uD83D\uDCC2 Records Registry", loading && (0, jsx_runtime_1.jsx)("span", { style: { fontSize: '13px', color: 'var(--cyan)', fontWeight: 'normal' }, children: "Processing..." })] }), (0, jsx_runtime_1.jsx)("div", { className: "pipelines-list", children: records.length === 0 ? ((0, jsx_runtime_1.jsxs)("div", { className: "empty-state", children: [(0, jsx_runtime_1.jsx)("div", { className: "empty-state-icon", children: "\uD83D\uDCC2" }), (0, jsx_runtime_1.jsx)("div", { children: "No records found in database registry. Click \"Auto-Seed Demo\" or load a sample above to start." })] })) : (records.map(rec => ((0, jsx_runtime_1.jsxs)("div", { className: `pipeline-item ${rec.id === selectedId ? 'active-item' : ''}`, onClick: () => setSelectedId(rec.id), children: [(0, jsx_runtime_1.jsxs)("div", { className: "pipeline-meta", children: [(0, jsx_runtime_1.jsx)("span", { className: "pipeline-id", children: rec.id }), (0, jsx_runtime_1.jsxs)("span", { className: "badge badge-draft", style: { textTransform: 'uppercase', fontSize: '10px' }, children: ["Source: ", rec.source_type] }), (0, jsx_runtime_1.jsx)("span", { className: `badge badge-${rec.status}`, children: rec.status === 'exception' ? `Exception: ${rec.exception_reason}` : rec.status })] }), (0, jsx_runtime_1.jsxs)("div", { className: "flow-map", children: [(0, jsx_runtime_1.jsxs)("div", { className: `flow-step ${getStepStatusClass(rec, 'intake')}`, children: ["1", (0, jsx_runtime_1.jsx)("span", { className: "flow-step-label", children: "Intake" })] }), (0, jsx_runtime_1.jsxs)("div", { className: `flow-step ${getStepStatusClass(rec, 'orchestrate')}`, children: ["2", (0, jsx_runtime_1.jsx)("span", { className: "flow-step-label", children: "Orchestrate" })] }), (0, jsx_runtime_1.jsxs)("div", { className: `flow-step ${getStepStatusClass(rec, 'worker')}`, children: ["3", (0, jsx_runtime_1.jsx)("span", { className: "flow-step-label", children: "Assembly" })] }), (0, jsx_runtime_1.jsxs)("div", { className: `flow-step ${getStepStatusClass(rec, 'verify')}`, children: ["4", (0, jsx_runtime_1.jsx)("span", { className: "flow-step-label", children: "Verifier" })] }), (0, jsx_runtime_1.jsxs)("div", { className: `flow-step ${getStepStatusClass(rec, 'delivery')}`, children: ["5", (0, jsx_runtime_1.jsx)("span", { className: "flow-step-label", children: "Delivery" })] })] })] }, rec.id)))) })] })] }), (0, jsx_runtime_1.jsx)("div", { className: "detail-panel", children: selectedRecord ? ((0, jsx_runtime_1.jsxs)("section", { className: "card-glass", children: [(0, jsx_runtime_1.jsxs)("div", { className: "card-title", children: [(0, jsx_runtime_1.jsxs)("span", { children: ["\uD83D\uDCCB Case Inspection Details (", selectedRecord.id, ")"] }), (0, jsx_runtime_1.jsxs)("div", { style: { display: 'flex', gap: '10px' }, children: [(selectedRecord.status === 'draft' || selectedRecord.status === 'exception' || selectedRecord.status === 'changes_requested') && ((0, jsx_runtime_1.jsx)("button", { className: "btn btn-primary", style: { padding: '6px 14px', fontSize: '13px' }, onClick: () => handleRunPipeline(selectedRecord.id), disabled: loading, children: "\u25B6\uFE0F Execute Pipeline" })), selectedRecord.status === 'delivered' && ((0, jsx_runtime_1.jsx)("a", { href: `/api/delivery/${selectedRecord.id}`, target: "_blank", rel: "noopener noreferrer", className: "btn btn-secondary", style: { padding: '6px 14px', fontSize: '13px', textDecoration: 'none' }, children: "\uD83D\uDC41\uFE0F View Bill Output" }))] })] }), selectedRecord.status === 'exception' && ((0, jsx_runtime_1.jsxs)("div", { className: "exception-box", children: [(0, jsx_runtime_1.jsx)("div", { className: "exception-header", children: (0, jsx_runtime_1.jsxs)("span", { className: "exception-title", children: ["\u26A0\uFE0F SYSTEM EXCEPTION TRIPPED: ", selectedRecord.exception_reason] }) }), (0, jsx_runtime_1.jsx)("div", { style: { fontSize: '13px', color: 'var(--text-secondary)' }, children: "Record was routed to the exception queue during pipeline evaluation. You can review/correct the payload in database or trigger a manual override attempt." })] })), (0, jsx_runtime_1.jsxs)("div", { style: { display: 'flex', flexDirection: 'column', gap: '20px' }, children: [(0, jsx_runtime_1.jsxs)("div", { children: [(0, jsx_runtime_1.jsx)("h3", { className: "detail-section-title", children: "Raw Document Intake Text" }), (0, jsx_runtime_1.jsx)("pre", { className: "data-preview", style: { color: '#cbd5e1' }, children: selectedRecord.raw_payload })] }), selectedRecord.normalized_data && ((0, jsx_runtime_1.jsxs)("div", { children: [(0, jsx_runtime_1.jsx)("h3", { className: "detail-section-title", children: "Normalized Data Contract" }), (0, jsx_runtime_1.jsx)("pre", { className: "data-preview", children: JSON.stringify(selectedRecord.normalized_data, null, 2) })] })), selectedAudit ? ((0, jsx_runtime_1.jsxs)("div", { children: [(0, jsx_runtime_1.jsx)("h3", { className: "detail-section-title", children: "Verified Agent Tracing Audit Log" }), (0, jsx_runtime_1.jsxs)("div", { style: { marginBottom: '15px', display: 'flex', gap: '10px', fontSize: '12px' }, children: [(0, jsx_runtime_1.jsxs)("span", { className: "trace-step-meta", children: ["Retries: ", selectedAudit.retries] }), (0, jsx_runtime_1.jsxs)("span", { className: "trace-step-meta", children: ["Model Engine: ", selectedAudit.model] }), (0, jsx_runtime_1.jsxs)("span", { className: "trace-step-meta", children: ["Prompt: ", selectedAudit.promptVersion] }), (0, jsx_runtime_1.jsxs)("span", { className: "trace-step-meta", children: ["USD cost: $", selectedAudit.costSummary.costUsd.toFixed(6)] })] }), (0, jsx_runtime_1.jsx)("div", { className: "trace-timeline", children: selectedAudit.agentTrace.map((tr, idx) => ((0, jsx_runtime_1.jsxs)("div", { className: "trace-step-item", children: [(0, jsx_runtime_1.jsx)("div", { className: `trace-indicator ${tr.status}` }), (0, jsx_runtime_1.jsxs)("div", { className: "trace-step-body", children: [(0, jsx_runtime_1.jsxs)("div", { className: "trace-step-header", children: [(0, jsx_runtime_1.jsxs)("span", { className: "trace-step-name", children: [tr.agentName, " \u2014 ", tr.action] }), (0, jsx_runtime_1.jsx)("span", { className: "trace-step-time", children: new Date(tr.timestamp).toLocaleTimeString() })] }), (0, jsx_runtime_1.jsx)("div", { className: "trace-step-desc", children: tr.details }), tr.model && ((0, jsx_runtime_1.jsxs)("div", { className: "trace-step-meta", children: [(0, jsx_runtime_1.jsx)("span", { children: tr.model }), (0, jsx_runtime_1.jsxs)("span", { children: [tr.tokens, " tokens"] }), (0, jsx_runtime_1.jsxs)("span", { children: ["$", tr.costUsd?.toFixed(6)] }), (0, jsx_runtime_1.jsxs)("span", { children: [tr.latencyMs, "ms"] })] }))] })] }, idx))) })] })) : (selectedRecord.status !== 'exception' && ((0, jsx_runtime_1.jsx)("div", { style: { color: 'var(--text-muted)', fontSize: '13px', textAlign: 'center', margin: '20px 0' }, children: "Audit trace log will appear once the pipeline executes." })))] })] })) : ((0, jsx_runtime_1.jsx)("div", { className: "card-glass", style: { textAlign: 'center', padding: '60px 20px', color: 'var(--text-secondary)' }, children: "Select a record case from the left list to review its status, payload details, and agent trace lines." })) })] })] }));
}
//# sourceMappingURL=App.js.map