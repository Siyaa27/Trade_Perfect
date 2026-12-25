import React, { useState } from 'react';
import { Button, Card, Select, Space, Tooltip, Typography, message } from 'antd';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { queueApi } from '../../api/queueApi';
import { can, canBulkAssign, canBulkResubmit } from '@tradeperfect/shared';
import { useAuth } from '../../auth/AuthContext';
import QueueTable from './QueueTable';
import QueueDrawer from './QueueDrawer';
import AssignModal from './AssignModal';
import RejectModal from './RejectModal';
import WorkloadPanel from './WorkloadPanel';
import { downloadBlob } from '../../utils/download';
import ApiErrorAlert from '../../components/ApiErrorAlert';

const SORT_OPTIONS = [
  { value: 'priority', label: 'Sort: Priority (HIGH first)' },
  { value: 'settlementDate', label: 'Sort: Settlement date (soonest)' },
  { value: 'score', label: 'Sort: Risk score (highest)' },
  { value: 'status', label: 'Sort: Queue status' }
];

export default function RepairQueuePage() {
  const [sp, setSp] = useSearchParams();
  const { user } = useAuth();
  const qc = useQueryClient();
  const nav = useNavigate();
  const manager = can(user, 'ASSIGN_QUEUE');
  const [selected, setSelected] = useState([]);
  const [assignTarget, setAssignTarget] = useState(null);   // { queueIds: [...], label }
  const [rejectItem, setRejectItem] = useState(null);
  const [error, setError] = useState(null);

  const activeId = sp.get('queueId');
  const page = Number(sp.get('page') || 1);
  const filters = { status: sp.get('status') || undefined, priority: sp.get('priority') || undefined, sort: sp.get('sort') || 'priority', page };

  const list = useQuery({ queryKey: ['queue', filters], queryFn: () => queueApi.list(filters), refetchInterval: 30000 });
  const stats = useQuery({ queryKey: ['queueStats'], queryFn: queueApi.stats, refetchInterval: 30000 });
  const items = list.data?.items || [];
  const selectedItems = items.filter((i) => selected.includes(i.queueId));

  const setParam = (k, v) => {
    const n = new URLSearchParams(sp);
    v ? n.set(k, v) : n.delete(k);
    if (k !== 'page' && k !== 'queueId') n.delete('page');
    setSp(n);
    if (k !== 'queueId') setSelected([]);
  };
  const refresh = () => {
    ['queue', 'queueStats', 'queueItem', 'queueWorkload', 'auditTimeline', 'auditLatest'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
  };
  const done = (msg) => { setError(null); message.success(msg); refresh(); };

  const assign = useMutation({
    mutationFn: ({ queueIds, assigneeId }) => queueApi.assign(queueIds, assigneeId),
    onSuccess: (r) => { setAssignTarget(null); setSelected([]); done(`${r.updated} item(s) assigned.`); },
    onError: setError
  });
  const resubmit = useMutation({
    mutationFn: (queueIds) => queueApi.resubmit(queueIds),
    onSuccess: (r) => { setSelected([]); done(`${r.updated} item(s) re-submitted and resolved.`); },
    onError: setError
  });
  const reject = useMutation({
    mutationFn: ({ item, reason }) => queueApi.reject(item.queueId, reason),
    onSuccess: () => { setRejectItem(null); done('Queue item rejected.'); },
    onError: setError
  });

  const applyFix = (i) => nav(`/trades/${i.tradeId}?queueId=${i.queueId}`);
  const bulkAssignOk = canBulkAssign(selectedItems, user);
  const bulkResubmitOk = canBulkResubmit(selectedItems, user);

  const s = stats.data || {};
  const cards = [
    [manager ? 'Total items' : 'My items', s.total || 0, `HIGH ${s.byPriority?.HIGH || 0} · MEDIUM ${s.byPriority?.MEDIUM || 0} · LOW ${s.byPriority?.LOW || 0}`],
    ['Open (unassigned)', s.byStatus?.OPEN || 0, 'Waiting for an Ops Manager to assign'],
    ['In progress', s.byStatus?.IN_PROGRESS || 0, 'Assigned to an Operations User'],
    ['Resolved / Rejected', (s.byStatus?.RESOLVED || 0) + (s.byStatus?.REJECTED || 0), `${s.byStatus?.REJECTED || 0} rejected`]
  ];

  return (
    <div className="page-wrap">
      <div className="page-title">
        <div>
          <Typography.Title level={1}>{manager ? 'Repair Queue' : 'My Repair Queue'}</Typography.Title>
          <Typography.Text type="secondary">
            {manager ? 'Every trade with a risk score above 0. Assign, repair, re-submit or reject.' : 'Items assigned to you. Apply the fix, re-submit false positives, or reject cancelled HIGH trades.'}
          </Typography.Text>
        </div>
        <Button onClick={async () => { try { downloadBlob(await queueApi.exportCsv(filters), 'repair_queue.csv'); } catch (e) { setError(e); } }}>Export CSV</Button>
      </div>
      <ApiErrorAlert error={error} />

      <div className="grid-cards" style={{ marginBottom: 18 }}>
        {cards.map(([label, value, hint]) => (
          <div className="stat-card" key={label}><div className="label">{label}</div><div className="value">{value}</div><div className="hint">{hint}</div></div>
        ))}
      </div>

      {manager && <WorkloadPanel />}

      <Card style={{ marginBottom: 16 }}>
        <Space wrap>
          <Select style={{ width: 170 }} value={filters.status || ''} onChange={(v) => setParam('status', v)}
            options={[{ value: '', label: 'Status: All' }, ...['OPEN', 'IN_PROGRESS', 'RESOLVED', 'REJECTED'].map((x) => ({ label: x, value: x }))]} />
          <Select style={{ width: 160 }} value={filters.priority || ''} onChange={(v) => setParam('priority', v)}
            options={[{ value: '', label: 'Priority: All' }, ...['HIGH', 'MEDIUM', 'LOW'].map((x) => ({ label: x, value: x }))]} />
          <Select style={{ width: 250 }} value={filters.sort} onChange={(v) => setParam('sort', v)} options={SORT_OPTIONS} />
          {manager && (
            <Tooltip title={selected.length && !bulkAssignOk ? 'Only OPEN or IN_PROGRESS items can be assigned' : ''}>
              <Button disabled={!bulkAssignOk} onClick={() => setAssignTarget({ queueIds: selected, label: `${selected.length} selected items` })}>
                Bulk assignment {selected.length ? `(${selected.length})` : ''}
              </Button>
            </Tooltip>
          )}
          <Tooltip title={selected.length && !bulkResubmitOk ? 'Bulk re-submit is allowed only when every selected item is LOW priority' : ''}>
            <Button disabled={!bulkResubmitOk} loading={resubmit.isPending} onClick={() => resubmit.mutate(selected)}>
              Bulk re-submit {selected.length ? `(${selected.length})` : ''}
            </Button>
          </Tooltip>
        </Space>
      </Card>

      <QueueTable
        items={items} total={list.data?.total || 0} page={page} loading={list.isLoading} user={user}
        selected={selected} onSelectedChange={setSelected} onPageChange={(p) => setParam('page', String(p))}
        onOpen={(i) => setParam('queueId', i.queueId)}
        onAssign={(i) => setAssignTarget({ queueIds: [i.queueId], label: i.queueId })}
        onApplyFix={applyFix}
        onResubmit={(i) => resubmit.mutate([i.queueId])}
        onReject={setRejectItem}
      />

      <QueueDrawer queueId={activeId} open={!!activeId} user={user} onClose={() => setParam('queueId', null)}
        onAssign={(i) => setAssignTarget({ queueIds: [i.queueId], label: i.queueId })}
        onApplyFix={applyFix} onResubmit={(i) => resubmit.mutate([i.queueId])} onReject={setRejectItem} />
      <AssignModal open={!!assignTarget} item={assignTarget && { queueId: assignTarget.label }} onCancel={() => setAssignTarget(null)}
        onOk={({ assigneeId }) => assign.mutate({ queueIds: assignTarget.queueIds, assigneeId })} loading={assign.isPending} />
      <RejectModal open={!!rejectItem} item={rejectItem} onCancel={() => setRejectItem(null)}
        onOk={(reason) => reject.mutate({ item: rejectItem, reason })} loading={reject.isPending} />
    </div>
  );
}
