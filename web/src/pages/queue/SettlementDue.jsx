import React from 'react';
import { Tag, Typography } from 'antd';
import { fmtDate } from '../../utils/dates';

// Settlement date plus how close it is: overdue / today / tomorrow / in N days
export default function SettlementDue({ date, days, active = true }) {
  let tag = null;
  if (active && days !== null && days !== undefined) {
    if (days < 0) tag = <Tag color="red">Overdue {Math.abs(days)}d</Tag>;
    else if (days === 0) tag = <Tag color="volcano">Today</Tag>;
    else if (days === 1) tag = <Tag color="orange">Tomorrow</Tag>;
    else if (days <= 3) tag = <Tag color="gold">In {days}d</Tag>;
  }
  return <><Typography.Text>{fmtDate(date)}</Typography.Text>{tag && <div style={{ marginTop: 4 }}>{tag}</div>}</>;
}
