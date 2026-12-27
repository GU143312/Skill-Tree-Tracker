import { memo } from 'react';
import { Handle, Position, type NodeProps } from 'reactflow';
import { useI18n } from '../lib/i18n';

export type SkillNodeStatus = 'locked' | 'available' | 'mastered';

export type SkillNodeData = {
  label: string;
  subtitle?: string;
  description?: string;
  status?: SkillNodeStatus;
};

type StatusConfig = {
  containerStyle: React.CSSProperties;
  accentColor: string;
  badgeStyle: React.CSSProperties;
  badgeDotColor: string;
  titleColor: string;
  subtitleColor: string;
  descriptionColor: string;
  handleColor: string;
  selectedRing: string;
  shadow: string;
};

const statusConfig: Record<SkillNodeStatus, StatusConfig> = {
  locked: {
    containerStyle: {
      background: '#e2e8e3',
      border: '1px solid #c2ccc4',
    },
    accentColor: '#8d9991',
    badgeStyle: {
      background: '#d7ded8',
      border: '1px solid #c0cac2',
      color: '#5f6d65',
    },
    badgeDotColor: '#87938b',
    titleColor: '#495851',
    subtitleColor: '#6f7d75',
    descriptionColor: '#66746d',
    handleColor: '#939f97',
    selectedRing: 'rgba(120, 132, 124, 0.18)',
    shadow: '0 8px 18px rgba(92, 104, 97, 0.10)',
  },
  available: {
    containerStyle: {
      background: '#fbfcfa',
      border: '1px solid #9fc6ad',
    },
    accentColor: '#74a889',
    badgeStyle: {
      background: '#f4f9f5',
      border: '1px solid #bcd8c5',
      color: '#3f6a52',
    },
    badgeDotColor: '#6b9f80',
    titleColor: '#2f4e3d',
    subtitleColor: '#5f7b6c',
    descriptionColor: '#587163',
    handleColor: '#78a98b',
    selectedRing: 'rgba(102, 151, 120, 0.18)',
    shadow: '0 10px 22px rgba(90, 135, 108, 0.10)',
  },
  mastered: {
    containerStyle: {
      background: '#dcebe1',
      border: '1px solid #7faa8c',
    },
    accentColor: '#4c7d60',
    badgeStyle: {
      background: '#4f7f61',
      border: '1px solid #4f7f61',
      color: '#ffffff',
    },
    badgeDotColor: '#dff1e5',
    titleColor: '#234231',
    subtitleColor: '#4f6b5a',
    descriptionColor: '#476354',
    handleColor: '#5b8d6d',
    selectedRing: 'rgba(72, 118, 90, 0.18)',
    shadow: '0 10px 22px rgba(70, 112, 86, 0.12)',
  },
};

function SkillNode({ data, selected }: NodeProps<SkillNodeData>) {
  const { ts } = useI18n();
  const status = data.status ?? 'locked';
  const current = statusConfig[status];
  const statusText =
    status === 'mastered'
      ? ts('Mastered')
      : status === 'available'
        ? ts('Available')
        : ts('Locked');

  return (
    <div
      className="relative w-[228px] rounded-2xl p-3 transition-all duration-200"
      style={{
        ...current.containerStyle,
        boxShadow: selected
          ? `0 0 0 2px ${current.selectedRing}, ${current.shadow}`
          : current.shadow,
        transform: selected ? 'translateY(-1px)' : 'translateY(0)',
      }}
    >
      <div
        className="absolute inset-y-3 left-0 w-1 rounded-r-full"
        style={{ background: current.accentColor }}
      />

      <Handle
        type="target"
        position={Position.Left}
        style={{
          width: 10,
          height: 10,
          background: current.handleColor,
          border: '1px solid #f9fbf8',
        }}
      />

      <div className="pl-2">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div
              className="line-clamp-2 break-words text-sm font-semibold"
              style={{ color: current.titleColor }}
              title={data.label}
            >
              {data.label}
            </div>
            <div
              className="mt-1 truncate text-xs"
              style={{ color: current.subtitleColor }}
            >
              {data.subtitle || ts('Skill node')}
            </div>
          </div>

          <span
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold"
            style={current.badgeStyle}
          >
            <span
              className="h-1.5 w-1.5 rounded-full"
              style={{ background: current.badgeDotColor }}
            />
            {statusText}
          </span>
        </div>

        <div
          className="mt-3 line-clamp-3 text-xs leading-5"
          style={{ color: current.descriptionColor }}
        >
          {data.description || ts('Click this node to view more details.')}
        </div>
      </div>

      <Handle
        type="source"
        position={Position.Right}
        style={{
          width: 10,
          height: 10,
          background: current.handleColor,
          border: '1px solid #f9fbf8',
        }}
      />
    </div>
  );
}

export default memo(SkillNode);
