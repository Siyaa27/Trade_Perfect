import React from 'react';
import { Alert, Card, Col, Descriptions, Row, Tag, Typography } from 'antd';
import { useQuery } from '@tanstack/react-query';
import { mlApi } from '../../api/mlApi';

const LABELS = { auc: 'AUC-ROC', recall: 'Recall', precision: 'Precision', f1: 'F1 score', accuracy: 'Accuracy', fpr: 'False positive rate' };
const pct = (v) => (v == null ? '—' : `${(v * 100).toFixed(1)}%`);

// FR-MM-001/002/005: production model metrics vs targets, green = meets target, red = below
export default function MlMonitoringPage() {
  const q = useQuery({ queryKey: ['mlMetrics'], queryFn: () => mlApi.metrics() });
  const d = q.data;
  const fpr = d?.metrics?.find((m) => m.key === 'fpr');
  return (
    <div className="page-wrap">
      <div className="page-title">
        <div>
          <Typography.Title level={1}>ML Model Monitoring</Typography.Title>
          <Typography.Text type="secondary">Test-set performance of the production model against the use-case targets.</Typography.Text>
        </div>
      </div>
      {q.isError && <Alert type="error" showIcon message={q.error?.message || 'Model metrics are unavailable.'} />}
      {d && <>
        <Card style={{ marginBottom: 18 }}>
          <Descriptions column={{ xs: 1, md: 3 }} size="small">
            <Descriptions.Item label="Model version">{d.modelVersion}</Descriptions.Item>
            <Descriptions.Item label="Model loaded">{d.modelLoaded ? <Tag color="green">Yes (HYBRID scoring)</Tag> : <Tag color="red">No (RULES_ONLY)</Tag>}</Descriptions.Item>
            <Descriptions.Item label="Decision threshold">{d.threshold ?? '—'}</Descriptions.Item>
            <Descriptions.Item label="Algorithm">Random Forest</Descriptions.Item>
            <Descriptions.Item label="Hybrid formula">0.3 × ML score + 0.7 × Rule score</Descriptions.Item>
            <Descriptions.Item label="Evaluated on">Held-out test split (time-based)</Descriptions.Item>
          </Descriptions>
        </Card>
        {fpr && !fpr.pass && <Alert style={{ marginBottom: 18 }} type="error" showIcon message={`False positive rate ${pct(fpr.value)} exceeds the 5% target.`} />}
        <Row gutter={[16, 16]}>
          {d.metrics.map((m) => (
            <Col xs={24} sm={12} lg={8} key={m.key}>
              <Card style={{ borderTop: `4px solid ${m.pass ? '#2c9b69' : '#d9534f'}` }}>
                <Typography.Text type="secondary">{LABELS[m.key] || m.key}</Typography.Text>
                <div style={{ fontSize: 30, fontWeight: 700, margin: '6px 0' }}>{pct(m.value)}</div>
                <Tag color={m.pass ? 'green' : 'red'}>{m.pass ? 'Meets target' : 'Below target'}</Tag>
                <Typography.Text type="secondary">Target {m.op} {pct(m.target)}</Typography.Text>
              </Card>
            </Col>
          ))}
        </Row>
      </>}
    </div>
  );
}
