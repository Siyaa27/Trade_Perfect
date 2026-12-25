import React from 'react';
import { Card, Col, Row, Statistic, Table, Tag } from 'antd';
import { useQuery } from '@tanstack/react-query';
import { queueApi } from '../../api/queueApi';

// Ops Manager: what is waiting to be assigned, and how loaded each Ops User is
export default function WorkloadPanel() {
  const q = useQuery({ queryKey: ['queueWorkload'], queryFn: queueApi.workload, refetchInterval: 30000 });
  const u = q.data?.unassigned || {};
  return (
    <Row gutter={[16, 16]} style={{ marginBottom: 18 }}>
      <Col xs={24} lg={8}>
        <Card title="Waiting for assignment" loading={q.isLoading} style={{ height: '100%' }}>
          <Statistic value={u.total || 0} suffix="items" />
          <div style={{ marginTop: 12 }}>
            <Tag color="red">HIGH {u.HIGH || 0}</Tag><Tag color="orange">MEDIUM {u.MEDIUM || 0}</Tag><Tag color="blue">LOW {u.LOW || 0}</Tag>
          </div>
        </Card>
      </Col>
      <Col xs={24} lg={16}>
        <Card title="Team workload (active items per Operations User)" loading={q.isLoading} style={{ height: '100%' }}>
          <Table size="small" rowKey="userId" pagination={false} dataSource={q.data?.users || []}
            columns={[
              { title: 'Operations User', dataIndex: 'name' },
              { title: 'HIGH', dataIndex: 'HIGH', render: (v) => <Tag color={v ? 'red' : 'default'}>{v}</Tag> },
              { title: 'MEDIUM', dataIndex: 'MEDIUM', render: (v) => <Tag color={v ? 'orange' : 'default'}>{v}</Tag> },
              { title: 'LOW', dataIndex: 'LOW', render: (v) => <Tag color={v ? 'blue' : 'default'}>{v}</Tag> },
              { title: 'Active total', dataIndex: 'active' },
              { title: 'Resolved today', dataIndex: 'resolvedToday' }
            ]} />
        </Card>
      </Col>
    </Row>
  );
}
