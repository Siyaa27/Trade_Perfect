import React, { useEffect, useState } from 'react';
import { Alert, Button, Card, Checkbox, Col, Descriptions, Progress, Row, Space, Statistic, Typography, Upload } from 'antd';
import { InboxOutlined, DownloadOutlined } from '@ant-design/icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { CSV_HEADER, can } from '@tradeperfect/shared';
import { bulkApi } from '../../api/bulkApi';
import { useAuth } from '../../auth/AuthContext';
import { downloadBlob } from '../../utils/download';
import ApiErrorAlert from '../../components/ApiErrorAlert';

const { Dragger } = Upload;
const secs = (ms) => (ms == null ? '—' : ms < 60000 ? `${Math.round(ms / 1000)} s` : `${Math.floor(ms / 60000)} min ${Math.round((ms % 60000) / 1000)} s`);
const STATUS_COLOR = { PASS: '#2c9b69', MONITOR: '#e7a23b', EXCEPTION: '#d9534f', REJECTED: '#8995a3', PENDING_SCORE: '#8d7bc4' };

export default function BulkUploadPage() {
  const { user } = useAuth();
  const [sp, setSp] = useSearchParams();
  const jobId = sp.get('jobId');                    // kept in the URL so a refresh keeps showing the job
  const [file, setFile] = useState(null);
  const [replay, setReplay] = useState(false);
  const [error, setError] = useState(null);
  const qc = useQueryClient();
  const nav = useNavigate();

  const upload = useMutation({
    mutationFn: () => bulkApi.upload(file, replay ? 'TRADE_DATE' : 'TODAY'),
    onSuccess: (job) => { setError(null); setFile(null); setSp({ jobId: job.jobId }); },
    onError: setError
  });
  // Poll every 1.5 s while the job runs (FR-TB-007: user sees progress during processing)
  const jobQ = useQuery({
    queryKey: ['uploadJob', jobId], queryFn: () => bulkApi.job(jobId), enabled: !!jobId,
    refetchInterval: (q) => (q.state.data?.status === 'RUNNING' ? 1500 : false)
  });
  const job = jobQ.data;
  const running = job?.status === 'RUNNING';
  useEffect(() => { if (job?.status === 'COMPLETED') ['trades', 'dashboardSummary', 'dashboardPatterns', 'queue', 'queueStats'].forEach((k) => qc.invalidateQueries({ queryKey: [k] })); }, [job?.status]);

  const template = () => downloadBlob(new Blob([[CSV_HEADER.join(','),
    ['T900001', 'BUY', 'INFY', '500', '1500.25', 'BLACKROCK', '2026-10-12', '2026-10-13', 'ACC7788', 'Ravi Kumar', 'YES', 'NO'].join(',')].join('\n')],
  { type: 'text/csv' }), 'trade_upload_template.csv');

  const pct = job?.total ? Math.round((job.processed / job.total) * 100) : 0;
  return (
    <div className="page-wrap">
      <div className="page-title">
        <div>
          <Typography.Title level={1}>Bulk Trade Upload</Typography.Title>
          <Typography.Text type="secondary">Upload up to 100,000 trades in one CSV (max 25 MB), processed 1,000 at a time. Every row is validated, scored and routed like a single booking.</Typography.Text>
        </div>
      </div>
      <ApiErrorAlert error={error} />

      <Card title="1. Choose a CSV file">
        <Dragger accept=".csv,text/csv" maxCount={1} disabled={running} fileList={file ? [file] : []}
          beforeUpload={(f) => { setFile(f); setError(null); return false; }} onRemove={() => setFile(null)}>
          <p className="ant-upload-drag-icon"><InboxOutlined /></p>
          <p className="ant-upload-text">Click or drag a CSV file here</p>
          <p className="ant-upload-hint">Our template ({CSV_HEADER.join(', ')}) or the provided dataset headers (Trade ID, Trade Type, Symbol, …). Dates YYYY-MM-DD or M/D/YYYY. SSI / currency matched: YES/NO or true/false. Extra columns are ignored.</p>
        </Dragger>
        <Space style={{ marginTop: 16 }} wrap>
          <Button icon={<DownloadOutlined />} onClick={template}>Download CSV template</Button>
          {can(user, 'REPLAY_MODE') && (
            <Checkbox checked={replay} onChange={(e) => setReplay(e.target.checked)}>Historical replay (judge settlement dates against the trade date, not today)</Checkbox>
          )}
          <Button type="primary" disabled={!file || running} loading={upload.isPending} onClick={() => upload.mutate()}>Upload and process</Button>
        </Space>
      </Card>

      {job && (
        <Card title={`2. Processing · ${job.jobId} · ${job.fileName}`} style={{ marginTop: 18 }}>
          {running && <Alert type="info" showIcon style={{ marginBottom: 16 }}
            message="Processing in batches of 1,000 rows: validate → score (rules + ML) → save → route to repair queue."
            description="You can leave this page; the upload keeps running on the server. Come back via this page's link to see the result." />}
          {job.status === 'FAILED' && <Alert type="error" showIcon style={{ marginBottom: 16 }} message="Upload failed" description={job.error} />}
          {job.status === 'COMPLETED' && <Alert type="success" showIcon style={{ marginBottom: 16 }}
            message={`Done: ${job.accepted.toLocaleString()} trades booked, ${job.rejected.toLocaleString()} rows rejected, in ${secs(job.durationMs)}.`} />}

          <Progress percent={pct} status={job.status === 'FAILED' ? 'exception' : running ? 'active' : 'success'} />
          <Row gutter={16} style={{ margin: '12px 0' }}>
            <Col xs={12} md={6}><Statistic title="Rows processed" value={`${job.processed.toLocaleString()} / ${job.total.toLocaleString()}`} /></Col>
            <Col xs={12} md={6}><Statistic title="Elapsed" value={secs(job.elapsedMs)} /></Col>
            <Col xs={12} md={6}><Statistic title="Time remaining (est.)" value={running ? (job.etaMs != null ? secs(job.etaMs) : 'Calculating…') : '—'} /></Col>
            <Col xs={12} md={6}><Statistic title="Rejected rows" value={job.rejected} valueStyle={{ color: job.rejected ? '#d9534f' : undefined }} /></Col>
          </Row>
          <Descriptions bordered size="small" column={{ xs: 1, md: 5 }}>
            {['PASS', 'MONITOR', 'EXCEPTION', 'REJECTED', 'PENDING_SCORE'].map((s) => (
              <Descriptions.Item key={s} label={<span style={{ color: STATUS_COLOR[s], fontWeight: 600 }}>{s}</span>}>{(job.byStatus?.[s] || 0).toLocaleString()}</Descriptions.Item>
            ))}
          </Descriptions>
          <Typography.Paragraph type="secondary" style={{ marginTop: 8, fontSize: 12 }}>
            Mode: {job.asOfMode === 'TRADE_DATE' ? 'Historical replay' : 'Live (as of today)'} · Uploaded by {job.uploadedBy}.
            PENDING_SCORE rows are re-scored automatically when the risk service is back.
          </Typography.Paragraph>
          {!running && (
            <Space wrap>
              {job.rejected > 0 && <Button onClick={async () => downloadBlob(await bulkApi.rejectionsCsv(job.jobId), `rejected_rows_${job.jobId}.csv`)}>Download rejected rows (with reasons)</Button>}
              <Button type="primary" onClick={() => nav('/dashboard')}>Open dashboard</Button>
            </Space>
          )}
        </Card>
      )}
    </div>
  );
}
