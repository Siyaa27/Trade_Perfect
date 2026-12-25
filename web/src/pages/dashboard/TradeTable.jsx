import React from 'react';
import { Button, Table, Tooltip, Typography } from 'antd';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { tradesApi } from '../../api/tradesApi';
import StatusTag from '../../components/StatusTag';
import PriorityTag from '../../components/PriorityTag';
import RiskScore from '../../components/RiskScore';
import { fmtDate } from '../../utils/dates';
import { downloadBlob } from '../../utils/download';

const PAGE_SIZE = 50;   // FR-RQ-007

// Risk Factors % split (FR-RQ-008): top 3 in the cell, all on hover
function FactorsCell({ factors }) {
  if (!factors?.length) return '—';
  const all = factors.map((f) => `${f.factor} ${f.pct}%`).join('\n');
  return (
    <Tooltip title={<span style={{ whiteSpace: 'pre-line' }}>{all}</span>}>
      <span>{factors.slice(0, 3).map((f) => <div key={f.factor} style={{ fontSize: 12 }}>{f.factor} <b>{f.pct}%</b></div>)}</span>
    </Tooltip>
  );
}

export default function TradeTable({ filters = {} }) {
  const [sp, setSp] = useSearchParams();
  const page = Number(sp.get('page') || 1);
  const { page: _p, ...query } = filters;
  const q = useQuery({ queryKey: ['trades', query, page], queryFn: () => tradesApi.list({ ...query, page, limit: PAGE_SIZE }), refetchInterval: 30000 });
  const items = q.data?.items || [];
  const setPage = (p) => { const n = new URLSearchParams(sp); n.set('page', String(p)); setSp(n); };
  return (
    <div className="panel">
      <div className="page-title">
        <Typography.Title level={4}>Trade register</Typography.Title>
        <Button onClick={async () => downloadBlob(await tradesApi.exportCsv(query), 'trades.csv')}>Export CSV</Button>
      </div>
      <Table rowKey="tradeId" loading={q.isLoading} dataSource={items} scroll={{ x: 1600 }}
        pagination={{ current: page, pageSize: PAGE_SIZE, total: q.data?.total || 0, showSizeChanger: false, showTotal: (t) => `${t} trades`, onChange: setPage }}
        columns={[
          // FR-RQ-009/011: Trade ID opens the booking form, except for REJECTED trades
          { title: 'Trade ID', dataIndex: 'tradeId', width: 100, render: (v, r) => (r.riskStatus === 'REJECTED' ? v : <Link to={`/trades/${v}`}>{v}</Link>) },
          // FR-RQ-010: Queue ID opens the repair queue
          { title: 'Queue ID', dataIndex: 'queueId', width: 100, render: (v, r) => (v && r.riskStatus !== 'REJECTED' ? <Link to={`/queue?queueId=${v}`}>{v}</Link> : '—') },
          { title: 'Risk score', width: 90, render: (_, r) => <RiskScore value={r.riskScore} compact /> },
          { title: 'Status', dataIndex: 'riskStatus', width: 120, render: (v) => <StatusTag status={v} /> },
          { title: 'Priority', dataIndex: 'priority', width: 90, render: (v) => <PriorityTag priority={v} /> },
          { title: 'Likely reason', width: 180, ellipsis: true, render: (_, r) => (r.riskStatus === 'REJECTED' ? (r.rejectionReasons || []).map((x) => `${x.ruleId}: ${x.message}`).join(' ') || 'Rejected' : r.score?.likelyReason) },
          { title: 'Suggested action', width: 220, ellipsis: true, render: (_, r) => (r.riskStatus === 'REJECTED' ? 'Fix in the source system and re-send' : r.score?.suggestedAction) },
          { title: 'Risk factors %', width: 230, render: (_, r) => <FactorsCell factors={r.score?.riskFactors} /> },
          { title: 'Explanation', dataIndex: ['score', 'explanation'], width: 260, ellipsis: true },
          { title: 'Symbol / Counterparty', width: 170, render: (_, r) => <>{r.symbol}<br /><Typography.Text type="secondary">{r.counterparty}</Typography.Text></> },
          { title: 'Trade / Settlement', width: 130, render: (_, r) => <>{fmtDate(r.tradeDate)}<br /><Typography.Text type="secondary">{fmtDate(r.settlementDate)}</Typography.Text></> }
        ]} />
    </div>
  );
}
