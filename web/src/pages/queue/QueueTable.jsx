import React from 'react';
import { Button, Space, Table, Tooltip, Typography } from 'antd';
import { Link } from 'react-router-dom';
import StatusTag from '../../components/StatusTag';
import PriorityTag from '../../components/PriorityTag';
import QueueStatusTag from '../../components/QueueStatusTag';
import RiskScore from '../../components/RiskScore';
import SettlementDue from './SettlementDue';
import { queueActions, can } from '@tradeperfect/shared';

export default function QueueTable({ items = [], total = 0, page = 1, loading = false, user, selected = [], onSelectedChange, onPageChange,
  onOpen, onAssign, onApplyFix, onResubmit, onReject }) {
  const manager = can(user, 'ASSIGN_QUEUE');
  const columns = [
    { title: 'Queue ID', dataIndex: 'queueId', width: 100, render: (v, r) => <a onClick={() => onOpen(r)}>{v}</a> },
    { title: 'Trade ID', dataIndex: 'tradeId', width: 100, render: (v) => <Link to={`/trades/${v}`}>{v}</Link> },
    { title: 'Priority', dataIndex: 'priority', width: 95, render: (v) => <PriorityTag priority={v} /> },
    { title: 'Risk score', dataIndex: 'finalScore', width: 90, render: (v) => <RiskScore value={v} compact /> },
    { title: 'Risk status', dataIndex: 'riskStatus', width: 110, render: (v) => <StatusTag status={v} /> },
    { title: 'Queue status', dataIndex: 'status', width: 120, render: (v) => <QueueStatusTag status={v} /> },
    { title: 'Settlement', dataIndex: 'settlementDate', width: 130, render: (v, r) => <SettlementDue date={v} days={r.daysToSettle} active={r.isActive} /> },
    { title: 'Symbol / Counterparty', width: 170, render: (_, r) => <>{r.symbol}<br /><Typography.Text type="secondary">{r.counterparty}</Typography.Text></> },
    { title: 'Assignee', dataIndex: 'assigneeName', width: 130, render: (v) => v || <Typography.Text type="secondary">Unassigned</Typography.Text> },
    { title: 'Likely reason', dataIndex: 'likelyReason', ellipsis: true },
    { title: 'Suggested fix', dataIndex: 'suggestedAction', ellipsis: true },
    {
      title: 'Actions', fixed: 'right', width: 290, render: (_, r) => {
        const a = queueActions(r, user);
        return (
          <Space wrap size={4}>
            {manager && <Button size="small" disabled={!a.canAssign} onClick={() => onAssign(r)}>{r.assigneeId ? 'Reassign' : 'Assign'}</Button>}
            <Button size="small" type="primary" disabled={!a.canApplyFix} onClick={() => onApplyFix(r)}>Apply Fix</Button>
            <Tooltip title={r.priority === 'HIGH' ? 'Re-submit is disabled for HIGH (EXCEPTION) items' : ''}>
              <Button size="small" disabled={!a.canResubmit} onClick={() => onResubmit(r)}>Re-submit</Button>
            </Tooltip>
            <Tooltip title={r.priority !== 'HIGH' ? 'Only HIGH (EXCEPTION) items can be rejected' : ''}>
              <Button size="small" danger disabled={!a.canReject} onClick={() => onReject(r)}>Reject</Button>
            </Tooltip>
          </Space>
        );
      }
    }
  ];
  return (
    <Table
      rowKey="queueId"
      loading={loading}
      dataSource={items}
      columns={columns}
      scroll={{ x: 1700 }}
      rowSelection={{
        selectedRowKeys: selected,
        onChange: (keys) => onSelectedChange(keys),
        getCheckboxProps: (r) => ({ disabled: !r.isActive })
      }}
      rowClassName={(r) => (r.isActive ? '' : 'queue-row-closed')}
      pagination={{ current: page, pageSize: 50, total, showSizeChanger: false, showTotal: (t) => `${t} items`, onChange: onPageChange }}
    />
  );
}
