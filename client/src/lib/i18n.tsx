/* eslint-disable react-refresh/only-export-components */
import { localValue, storeLocal } from './storage';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

export type AppLanguage = 'zh-CN' | 'zh-TW' | 'en' | 'ja';

const LANGUAGE_STORAGE_KEY = 'skill-tree-language';

const languageOptions: Array<{ value: AppLanguage; label: string }> = [
  { value: 'zh-CN', label: '简体中文' },
  { value: 'zh-TW', label: '繁體中文' },
  { value: 'en', label: 'English' },
  { value: 'ja', label: '日本語' },
];

const sourceTranslations: Record<
  string,
  Partial<Record<AppLanguage, string>>
> = {
  Language: {
    'zh-CN': '语言',
    'zh-TW': '語言',
    en: 'Language',
    ja: '言語',
  },
  学生: {
    'zh-CN': '学生',
    'zh-TW': '學生',
    en: 'Student',
    ja: '学生',
  },
  登录: {
    'zh-CN': '登录',
    'zh-TW': '登入',
    en: 'Login',
    ja: 'ログイン',
  },
  注册: {
    'zh-CN': '注册',
    'zh-TW': '註冊',
    en: 'Register',
    ja: '登録',
  },
  '已有账号？返回登录': {
    'zh-CN': '已有账号？返回登录',
    'zh-TW': '已有帳號？返回登入',
    en: 'Already have an account? Back to login',
    ja: 'アカウントをお持ちですか？ログインへ戻る',
  },
  退出登录: {
    'zh-CN': '退出登录',
    'zh-TW': '登出',
    en: 'Log Out',
    ja: 'ログアウト',
  },
  新建课程: {
    'zh-CN': '新建课程',
    'zh-TW': '新建課程',
    en: 'Create Course',
    ja: 'コース作成',
  },
  课程名称: {
    'zh-CN': '课程名称',
    'zh-TW': '課程名稱',
    en: 'Course Title',
    ja: 'コース名',
  },
  创建课程: {
    'zh-CN': '创建课程',
    'zh-TW': '建立課程',
    en: 'Create Course',
    ja: 'コースを作成',
  },
  我的课程: {
    'zh-CN': '我的课程',
    'zh-TW': '我的課程',
    en: 'My Courses',
    ja: '自分のコース',
  },
  进入官方树: {
    'zh-CN': '进入官方树',
    'zh-TW': '進入官方樹',
    en: 'Open Official Tree',
    ja: '公式ツリーへ',
  },
  编辑官方树: {
    'zh-CN': '编辑官方树',
    'zh-TW': '編輯官方樹',
    en: 'Edit Official Tree',
    ja: '公式ツリーを編集',
  },
  查看官方树: {
    'zh-CN': '查看官方树',
    'zh-TW': '查看官方樹',
    en: 'View Official Tree',
    ja: '公式ツリーを表示',
  },
  删除课程: {
    'zh-CN': '删除课程',
    'zh-TW': '刪除課程',
    en: 'Delete Course',
    ja: 'コース削除',
  },
  '还没有可显示的课程。': {
    'zh-CN': '还没有可显示的课程。',
    'zh-TW': '尚無可顯示課程。',
    en: 'No courses to display yet.',
    ja: '表示できるコースはまだありません。',
  },
  官方树: {
    'zh-CN': '官方树',
    'zh-TW': '官方樹',
    en: 'Official Tree',
    ja: '公式ツリー',
  },
  已同步: {
    'zh-CN': '已同步',
    'zh-TW': '已同步',
    en: 'Synced',
    ja: '同期済み',
  },
  连接中: {
    'zh-CN': '连接中',
    'zh-TW': '連線中',
    en: 'Connecting',
    ja: '接続中',
  },
  返回课程: {
    'zh-CN': '返回课程',
    'zh-TW': '返回課程',
    en: 'Back to Courses',
    ja: 'コースへ戻る',
  },
  协作成员: {
    'zh-CN': '协作成员',
    'zh-TW': '協作成員',
    en: 'Collaborators',
    ja: 'コラボメンバー',
  },
  Locked: {
    'zh-CN': '已锁定',
    'zh-TW': '鎖定',
    en: 'Locked',
    ja: 'ロック',
  },
  Available: {
    'zh-CN': '可学习',
    'zh-TW': '可用',
    en: 'Available',
    ja: '利用可',
  },
  Mastered: {
    'zh-CN': '已掌握',
    'zh-TW': '已掌握',
    en: 'Mastered',
    ja: '習得済み',
  },
  'Skill node': {
    'zh-CN': '技能节点',
    'zh-TW': '技能節點',
    en: 'Skill node',
    ja: 'スキルノード',
  },
  'Click this node to view more details.': {
    'zh-CN': '点击该节点查看详情。',
    'zh-TW': '點擊此節點查看詳情。',
    en: 'Click this node to view more details.',
    ja: 'このノードをクリックして詳細を表示。',
  },
};

function detectInitialLanguage(): AppLanguage {
  if (typeof window === 'undefined') return 'zh-CN';
  const cachedLanguage = localValue(LANGUAGE_STORAGE_KEY) as AppLanguage | null;
  if (
    cachedLanguage &&
    languageOptions.some((item) => item.value === cachedLanguage)
  ) {
    return cachedLanguage;
  }
  const browserLanguage = window.navigator.language.toLowerCase();
  if (
    browserLanguage.startsWith('zh-hk') ||
    browserLanguage.startsWith('zh-tw')
  ) {
    return 'zh-TW';
  }
  if (browserLanguage.startsWith('zh')) return 'zh-CN';
  if (browserLanguage.startsWith('ja')) return 'ja';
  return 'en';
}

function interpolate(
  template: string,
  values?: Record<string, string | number>,
) {
  if (!values) return template;
  return template.replace(/\{\{(\w+)\}\}/g, (_, key: string) => {
    const value = values[key];
    return value === undefined ? '' : String(value);
  });
}

type I18nContextValue = {
  language: AppLanguage;
  setLanguage: (nextLanguage: AppLanguage) => void;
  languageOptions: Array<{ value: AppLanguage; label: string }>;
  ts: (sourceText: string, values?: Record<string, string | number>) => string;
};

const defaultLanguage = detectInitialLanguage();

const I18nContext = createContext<I18nContextValue>({
  language: 'zh-CN',
  setLanguage: () => undefined,
  languageOptions,
  ts: (sourceText, values) => interpolate(sourceText, values),
});

export function I18nProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<AppLanguage>(defaultLanguage);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    document.documentElement.lang = language;
    storeLocal(LANGUAGE_STORAGE_KEY, language);
  }, [language]);

  const setLanguage = useCallback((nextLanguage: AppLanguage) => {
    setLanguageState(nextLanguage);
  }, []);

  const ts = useCallback(
    (sourceText: string, values?: Record<string, string | number>) => {
      const localizedText =
        sourceTranslations[sourceText]?.[language] ?? sourceText;
      return interpolate(localizedText, values);
    },
    [language],
  );

  const contextValue = useMemo<I18nContextValue>(
    () => ({
      language,
      setLanguage,
      languageOptions,
      ts,
    }),
    [language, setLanguage, ts],
  );

  return (
    <I18nContext.Provider value={contextValue}>{children}</I18nContext.Provider>
  );
}

export function useI18n() {
  return useContext(I18nContext);
}

export function useText() {
  const { ts, language } = useI18n();
  return useCallback(
    (zh: string, en: string) => {
      if (language === 'en') return en;
      const local = ts(zh);
      return language === 'ja' && local === zh ? en : local;
    },
    [language, ts],
  );
}
