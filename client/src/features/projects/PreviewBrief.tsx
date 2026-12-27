import { useState } from 'react';
import type { T } from './types';
import BriefFields from './BriefFields';
import { emptyBrief } from './brief';

export default function PreviewBrief({ t }: { t: T }) {
  const [fields, edit] = useState(emptyBrief);
  return (
    <section className="project-invite stack">
      <h3>{t('结课简报 · 模拟填写', 'Final brief · preview')}</h3>
      <small>
        {t(
          '使用本节的 100 分量表。这里只演示填写，不保存或提交。图表和脚本在课堂核验。',
          'Uses this lesson’s 100-point rubric. Try the fields here without saving or submitting. Charts and scripts are checked in class.',
        )}
      </small>
      <BriefFields t={t} value={fields} onChange={edit} />
    </section>
  );
}
