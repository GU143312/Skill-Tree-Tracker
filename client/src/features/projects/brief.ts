import { useRef } from 'react';
import type { Brief, T, Target } from './types';

export const emptyBrief = (): Brief => ({
  basis: '',
  validRows: '',
  explanation: '',
  conclusion: '',
  regions: ['East', 'South', 'West'].map((name) => ({ name, amount: '' })),
});

export const matches = (task: Target | null, row: Target) =>
  !!task && task.nodeId === row.nodeId && task.taskKey === row.taskKey;
export function totalCents(brief: Brief) {
  let sum = 0;
  for (const row of brief.regions) {
    if (!/^\d{1,10}(?:\.\d{1,2})?$/.test(row.amount)) return null;
    const [whole, fraction = ''] = row.amount.split('.');
    sum += Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  }
  return sum;
}
export function checkBrief(b: Brief, t: T) {
  if (
    !b.basis.trim() ||
    !b.explanation.trim() ||
    !b.conclusion.trim() ||
    !/^\d{1,9}$/.test(b.validRows)
  )
    return t(
      '请填好统计口径、整数行数、异常处理和结论。',
      'Complete the scope, whole row count, exceptions and conclusion.',
    );
  const names = b.regions.map((r) => r.name.trim().toLowerCase());
  if (
    !names.length ||
    names.some((v) => !v) ||
    new Set(names).size !== names.length ||
    totalCents(b) === null
  )
    return t(
      '每个地区只列一次。金额使用非负数字，最多两位小数，不加千位分隔符。',
      'List each region once. Enter a non-negative amount with up to two decimals and no thousands separator.',
    );
  return '';
}
export const money = (cents: number | null) =>
  cents === null
    ? '—'
    : '¥' +
      (cents / 100).toLocaleString('en-US', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
export const when = (at: string) => new Date(at).toLocaleString();
export const shortKey = (key: string) => key.slice(0, 8).toUpperCase();

export function useRequestKey() {
  const last = useRef<{ id: string; payload: string } | null>(null);
  return (body: object) => {
    const payload = JSON.stringify(body);
    if (payload !== last.current?.payload)
      last.current = { payload, id: crypto.randomUUID() };
    return { ...body, requestId: last.current.id };
  };
}
