import React from 'react';
import { Alert, Button, Descriptions, Drawer, Space, Timeline, Tooltip, Typography } from 'antd';
import { useQuery } from '@tanstack/react-query';
import { queueActions, can } from '@tradeperfect/shared';
import { queueApi } from '../../api/queueApi';
import ScoreResultPanel from '../../components/ScoreResultPanel';
import AuditTimeline from '../audit/AuditTimeline';
import LatestAuditBox from '../audit/LatestAuditBox';
import QueueStatusTag from '../../components/QueueStatusTag';
import PriorityTag from '../../components/PriorityTag';
import SettlementDue from './SettlementDue';
import { fmtTs } from '../../utils/format';

export default function QueueDrawer({ queueId, open, user, onClose, onAssign, onApplyFix, onResubmit, onReject }) {
  const q = useQuery({ queryKey: ['queueItem', queueId], queryFn: () => queueApi.get(queueId), enabled: open && !!queueId });
  const item = q.data?.item;
  const trade = q.data?.trade || item;
  const a = item ? queueActions(item, user) : {};
  return (
    <Drawer title={`Queue item · ${queueId || ''}`} width={780} open={open} onClose={onClose} loading={q.isLoading}>
      {q.isError && <Alert type="error" message={q.error?.message || 'Could not load this queue item.'} />}
      {item && <>
        <Descriptions column={2} size="small" bordered>
          <Descriptions.Item label="Trade ID">{item.tradeId}</Descriptions.Item>
          <Descriptions.Item label="Queue status"><QueueStatusTag status={item.status} /></Descriptions.Item>
          <Descriptions.Item label="Priority"><PriorityTag priority={item.priority} /></Descriptions.Item>
          <Descriptions.Item label="Settlement"><SettlementDue date={item.settlementDate} days={item.daysToSettle} active={item.isActive} /></Descriptions.Item>
          <Descriptions.Item label="Assignee">{item.assigneeName || 'Unassigned'}</Descriptions.Item>
          <Descriptions.Item label="Created">{fmtTs(item.createdAt)}</Descriptions.Item>
          <Descriptions.Item label="Likely reason" span={2}>{item.likelyReason || '—'}</Descriptions.Item>
          <Descriptions.Item label="Suggested fix" span={2}>{item.suggestedAction || '—'}</Descriptions.Item>
          {item.appliedFix && <Descriptions.Item label="Applied fix" span={2}>{item.appliedFix} — {item.appliedBy}, {fmtTs(item.appliedAt)}</Descriptions.Item>}
          {item.resolution?.type && <Descriptions.Item label="Resolution" span={2}>{item.resolution.type}{item.resolution.note ? ` — ${item.resolution.note}` : ''} ({item.resolution.byName}, {fmtTs(item.resolution.at)})</Descriptions.Item>}
        </Descriptions>

        <Space wrap style={{ marginTop: 16 }}>
          {can(user, 'ASSIGN_QUEUE') && <Button disabled={!a.canAssign} onClick={() => onAssign(item)}>{item.assigneeId ? 'Reassign' : 'Assign'}</Button>}
          <Button type="primary" disabled={!a.canApplyFix} onClick={() => onApplyFix(item)}>Apply Fix</Button>
          <Tooltip title={item.priority === 'HIGH' ? 'Disabled for HIGH (EXCEPTION) items' : ''}>
            <Button disabled={!a.canResubmit} onClick={() => onResubmit(item)}>Re-submit</Button>
          </Tooltip>
          <Tooltip title={item.priority !== 'HIGH' ? 'Only HIGH (EXCEPTION) items can be rejected' : ''}>
            <Button danger disabled={!a.canReject} onClick={() => onReject(item)}>Reject</Button>
          </Tooltip>
        </Space>

        <div style={{ marginTop: 16 }}><ScoreResultPanel trade={trade} /></div>

        <div className="drawer-section">
          <Typography.Title level={5}>Priority history</Typography.Title>
          <Timeline items={(item.priorityHistory || []).map((h) => ({
            color: h.to === 'HIGH' ? 'red' : h.to === 'MEDIUM' ? 'orange' : 'blue',
            children: <>
              <Typography.Text strong>{h.from ? `${h.from} → ${h.to}` : h.to}</Typography.Text>{' '}
              <Typography.Text type="secondary">score {h.scoreFrom != null ? `${h.scoreFrom} → ` : ''}{h.scoreTo} · {h.reason} · {h.by} · {fmtTs(h.at)}</Typography.Text>
            </>
          }))} />
        </div>
        <div className="drawer-section"><LatestAuditBox tradeId={item.tradeId} /></div>
        <div className="drawer-section"><Typography.Title level={5}>Audit timeline</Typography.Title><AuditTimeline tradeId={item.tradeId} /></div>
      </>}
    </Drawer>
  );
}
