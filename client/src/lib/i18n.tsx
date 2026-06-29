/* eslint-disable react-refresh/only-export-components */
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
  'Language': {
    'zh-CN': '语言',
    'zh-TW': '語言',
    'en': 'Language',
    'ja': '言語',
  },
  'Skill Tree Tracker Pro': {
    'zh-CN': 'Skill Tree Tracker Pro',
    'zh-TW': 'Skill Tree Tracker Pro',
    'en': 'Skill Tree Tracker Pro',
    'ja': 'Skill Tree Tracker Pro',
  },
  'click anywhere to enter': {
    'zh-CN': '点击任意位置进入',
    'zh-TW': '點擊任意位置進入',
    'en': 'click anywhere to enter',
    'ja': 'どこかをクリックして開始',
  },
  '使用演示账号登录，进入教师或学生视图。': {
    'zh-CN': '使用演示账号登录，进入教师或学生视图。',
    'zh-TW': '使用示範帳號登入，進入教師或學生視圖。',
    'en': 'Use a demo account to enter teacher or student view.',
    'ja': 'デモアカウントでログインして、教師または学生ビューに入ります。',
  },
  '注册新账号，选择教师或学生身份后即可登录。': {
    'zh-CN': '注册新账号，选择教师或学生身份后即可登录。',
    'zh-TW': '註冊新帳號，選擇教師或學生身份後即可登入。',
    'en': 'Register a new account and choose teacher or student role.',
    'ja': '新規アカウントを登録し、教師または学生ロールを選択してログインします。',
  },
  '用户名（不可重复）': {
    'zh-CN': '用户名（不可重复）',
    'zh-TW': '使用者名稱（不可重複）',
    'en': 'Username (must be unique)',
    'ja': 'ユーザー名（重複不可）',
  },
  '学生': {
    'zh-CN': '学生',
    'zh-TW': '學生',
    'en': 'Student',
    'ja': '学生',
  },
  '老师': {
    'zh-CN': '老师',
    'zh-TW': '老師',
    'en': 'Teacher',
    'ja': '教師',
  },
  '登录中...': {
    'zh-CN': '登录中...',
    'zh-TW': '登入中...',
    'en': 'Logging in...',
    'ja': 'ログイン中...',
  },
  '注册中...': {
    'zh-CN': '注册中...',
    'zh-TW': '註冊中...',
    'en': 'Registering...',
    'ja': '登録中...',
  },
  '登录': {
    'zh-CN': '登录',
    'zh-TW': '登入',
    'en': 'Login',
    'ja': 'ログイン',
  },
  '注册': {
    'zh-CN': '注册',
    'zh-TW': '註冊',
    'en': 'Register',
    'ja': '登録',
  },
  '没有账号？去注册': {
    'zh-CN': '没有账号？去注册',
    'zh-TW': '沒有帳號？去註冊',
    'en': "Don't have an account? Register",
    'ja': 'アカウントがありませんか？登録する',
  },
  '已有账号？返回登录': {
    'zh-CN': '已有账号？返回登录',
    'zh-TW': '已有帳號？返回登入',
    'en': 'Already have an account? Back to login',
    'ja': 'アカウントをお持ちですか？ログインへ戻る',
  },
  '刷新课程': {
    'zh-CN': '刷新课程',
    'zh-TW': '重新整理課程',
    'en': 'Refresh Courses',
    'ja': 'コースを更新',
  },
  '退出登录': {
    'zh-CN': '退出登录',
    'zh-TW': '登出',
    'en': 'Log Out',
    'ja': 'ログアウト',
  },
  '新建课程': {
    'zh-CN': '新建课程',
    'zh-TW': '新建課程',
    'en': 'Create Course',
    'ja': 'コース作成',
  },
  '创建课程后会自动生成一棵官方技能树。': {
    'zh-CN': '创建课程后会自动生成一棵官方技能树。',
    'zh-TW': '建立課程後會自動生成一棵官方技能樹。',
    'en': 'An official skill tree is created automatically for new courses.',
    'ja': 'コース作成後、公式スキルツリーが自動生成されます。',
  },
  '课程名称': {
    'zh-CN': '课程名称',
    'zh-TW': '課程名稱',
    'en': 'Course Title',
    'ja': 'コース名',
  },
  '课程描述': {
    'zh-CN': '课程描述',
    'zh-TW': '課程描述',
    'en': 'Course Description',
    'ja': 'コース説明',
  },
  '创建中...': {
    'zh-CN': '创建中...',
    'zh-TW': '建立中...',
    'en': 'Creating...',
    'ja': '作成中...',
  },
  '创建课程': {
    'zh-CN': '创建课程',
    'zh-TW': '建立課程',
    'en': 'Create Course',
    'ja': 'コースを作成',
  },
  '我的课程': {
    'zh-CN': '我的课程',
    'zh-TW': '我的課程',
    'en': 'My Courses',
    'ja': '自分のコース',
  },
  '课程列表': {
    'zh-CN': '课程列表',
    'zh-TW': '課程列表',
    'en': 'Course List',
    'ja': 'コース一覧',
  },
  '选择课程进入官方技能树，或为学生开放官方树编辑权限。': {
    'zh-CN': '选择课程进入官方技能树，或为学生开放官方树编辑权限。',
    'zh-TW': '選擇課程進入官方技能樹，或為學生開放官方樹編輯權限。',
    'en': 'Open official skill trees and manage student official-tree access.',
    'ja': '公式スキルツリーを開き、学生の編集権限を管理します。',
  },
  '学生可查看官方树，并通过已解锁节点的题目推进学习进度。': {
    'zh-CN': '学生可查看官方树，并通过已解锁节点的题目推进学习进度。',
    'zh-TW': '學生可查看官方樹，並透過已解鎖節點的題目推進進度。',
    'en': 'Students can view the official tree and progress via unlocked nodes.',
    'ja': '学生は公式ツリーを閲覧し、解放済みノードで学習を進めます。',
  },
  '查看可用课程。': {
    'zh-CN': '查看可用课程。',
    'zh-TW': '查看可用課程。',
    'en': 'Browse available courses.',
    'ja': '利用可能なコースを確認します。',
  },
  '课程数量': {
    'zh-CN': '课程数量',
    'zh-TW': '課程數量',
    'en': 'Course Count',
    'ja': 'コース数',
  },
  '暂无描述': {
    'zh-CN': '暂无描述',
    'zh-TW': '暫無描述',
    'en': 'No description',
    'ja': '説明なし',
  },
  '官方树：': {
    'zh-CN': '官方树：',
    'zh-TW': '官方樹：',
    'en': 'Official Tree:',
    'ja': '公式ツリー：',
  },
  '教师：': {
    'zh-CN': '教师：',
    'zh-TW': '教師：',
    'en': 'Teacher:',
    'ja': '教師：',
  },
  '未分配': {
    'zh-CN': '未分配',
    'zh-TW': '未分配',
    'en': 'Unassigned',
    'ja': '未割当',
  },
  '权限：': {
    'zh-CN': '权限：',
    'zh-TW': '權限：',
    'en': 'Access:',
    'ja': '権限：',
  },
  '已授权编辑': {
    'zh-CN': '已授权编辑',
    'zh-TW': '已授權編輯',
    'en': 'Edit Authorized',
    'ja': '編集許可済み',
  },
  '只读访问': {
    'zh-CN': '只读访问',
    'zh-TW': '唯讀存取',
    'en': 'Read-only',
    'ja': '閲覧のみ',
  },
  '进入官方树': {
    'zh-CN': '进入官方树',
    'zh-TW': '進入官方樹',
    'en': 'Open Official Tree',
    'ja': '公式ツリーへ',
  },
  '编辑官方树': {
    'zh-CN': '编辑官方树',
    'zh-TW': '編輯官方樹',
    'en': 'Edit Official Tree',
    'ja': '公式ツリーを編集',
  },
  '查看官方树': {
    'zh-CN': '查看官方树',
    'zh-TW': '查看官方樹',
    'en': 'View Official Tree',
    'ja': '公式ツリーを表示',
  },
  '授权学生编辑': {
    'zh-CN': '授权学生编辑',
    'zh-TW': '授權學生編輯',
    'en': 'Authorize Student Edit',
    'ja': '学生編集権限',
  },
  '删除课程': {
    'zh-CN': '删除课程',
    'zh-TW': '刪除課程',
    'en': 'Delete Course',
    'ja': 'コース削除',
  },
  '删除中...': {
    'zh-CN': '删除中...',
    'zh-TW': '刪除中...',
    'en': 'Deleting...',
    'ja': '削除中...',
  },
  '官方树编辑授权': {
    'zh-CN': '官方树编辑授权',
    'zh-TW': '官方樹編輯授權',
    'en': 'Official Tree Edit Permission',
    'ja': '公式ツリー編集権限',
  },
  '开启后，该学生可以直接编辑本课程官方树。': {
    'zh-CN': '开启后，该学生可以直接编辑本课程官方树。',
    'zh-TW': '開啟後，該學生可直接編輯本課程官方樹。',
    'en': 'When enabled, this student can edit the course official tree.',
    'ja': '有効化すると、この学生は公式ツリーを直接編集できます。',
  },
  '正在加载学生列表...': {
    'zh-CN': '正在加载学生列表...',
    'zh-TW': '正在載入學生列表...',
    'en': 'Loading students...',
    'ja': '学生一覧を読み込み中...',
  },
  '暂无学生账号。': {
    'zh-CN': '暂无学生账号。',
    'zh-TW': '暫無學生帳號。',
    'en': 'No student accounts yet.',
    'ja': '学生アカウントはありません。',
  },
  '正在加载课程...': {
    'zh-CN': '正在加载课程...',
    'zh-TW': '正在載入課程...',
    'en': 'Loading courses...',
    'ja': 'コースを読み込み中...',
  },
  '还没有可显示的课程。': {
    'zh-CN': '还没有可显示的课程。',
    'zh-TW': '尚無可顯示課程。',
    'en': 'No courses to display yet.',
    'ja': '表示できるコースはまだありません。',
  },
  '官方树': {
    'zh-CN': '官方树',
    'zh-TW': '官方樹',
    'en': 'Official Tree',
    'ja': '公式ツリー',
  },
  '官方树 · 已授权编辑': {
    'zh-CN': '官方树 · 已授权编辑',
    'zh-TW': '官方樹 · 已授權編輯',
    'en': 'Official Tree · Edit Authorized',
    'ja': '公式ツリー・編集許可済み',
  },
  '登录状态已失效，请重新登录。': {
    'zh-CN': '登录状态已失效，请重新登录。',
    'zh-TW': '登入狀態已失效，請重新登入。',
    'en': 'Session expired. Please log in again.',
    'ja': 'ログイン状態が失効しました。再度ログインしてください。',
  },
  '缺少登录态，请重新登录。': {
    'zh-CN': '缺少登录态，请重新登录。',
    'zh-TW': '缺少登入狀態，請重新登入。',
    'en': 'Missing session. Please log in again.',
    'ja': 'セッションがありません。再度ログインしてください。',
  },
  'Add Node': {
    'zh-CN': '新增节点',
    'zh-TW': '新增節點',
    'en': 'Add Node',
    'ja': 'ノード追加',
  },
  'Undo': {
    'zh-CN': '撤销',
    'zh-TW': '復原',
    'en': 'Undo',
    'ja': '元に戻す',
  },
  'Redo': {
    'zh-CN': '重做',
    'zh-TW': '重做',
    'en': 'Redo',
    'ja': 'やり直し',
  },
  '只读模式': {
    'zh-CN': '只读模式',
    'zh-TW': '唯讀模式',
    'en': 'Read-only',
    'ja': '読み取り専用',
  },
  '可编辑模式': {
    'zh-CN': '可编辑模式',
    'zh-TW': '可編輯模式',
    'en': 'Editable',
    'ja': '編集可能',
  },
  '已同步': {
    'zh-CN': '已同步',
    'zh-TW': '已同步',
    'en': 'Synced',
    'ja': '同期済み',
  },
  '已连接': {
    'zh-CN': '已连接',
    'zh-TW': '已連線',
    'en': 'Connected',
    'ja': '接続済み',
  },
  '连接中': {
    'zh-CN': '连接中',
    'zh-TW': '連線中',
    'en': 'Connecting',
    'ja': '接続中',
  },
  '重连中': {
    'zh-CN': '重连中',
    'zh-TW': '重連中',
    'en': 'Reconnecting',
    'ja': '再接続中',
  },
  '离线': {
    'zh-CN': '离线',
    'zh-TW': '離線',
    'en': 'Offline',
    'ja': 'オフライン',
  },
  '已断开': {
    'zh-CN': '已断开',
    'zh-TW': '已中斷',
    'en': 'Disconnected',
    'ja': '切断',
  },
  '连接异常': {
    'zh-CN': '连接异常',
    'zh-TW': '連線異常',
    'en': 'Connection Error',
    'ja': '接続異常',
  },
  '等待连接': {
    'zh-CN': '等待连接',
    'zh-TW': '等待連線',
    'en': 'Waiting',
    'ja': '接続待機',
  },
  '在线': {
    'zh-CN': '在线',
    'zh-TW': '在線',
    'en': 'Online',
    'ja': 'オンライン',
  },
  '返回课程': {
    'zh-CN': '返回课程',
    'zh-TW': '返回課程',
    'en': 'Back to Courses',
    'ja': 'コースへ戻る',
  },
  '协作成员': {
    'zh-CN': '协作成员',
    'zh-TW': '協作成員',
    'en': 'Collaborators',
    'ja': 'コラボメンバー',
  },
  '节点详情': {
    'zh-CN': '节点详情',
    'zh-TW': '節點詳情',
    'en': 'Node Details',
    'ja': 'ノード詳細',
  },
  'Assessment': {
    'zh-CN': '测评',
    'zh-TW': '測評',
    'en': 'Assessment',
    'ja': 'アセスメント',
  },
  'Locked': {
    'zh-CN': '上锁',
    'zh-TW': '鎖定',
    'en': 'Locked',
    'ja': 'ロック',
  },
  'Available': {
    'zh-CN': '可用',
    'zh-TW': '可用',
    'en': 'Available',
    'ja': '利用可',
  },
  'Mastered': {
    'zh-CN': '已掌握',
    'zh-TW': '已掌握',
    'en': 'Mastered',
    'ja': '習得済み',
  },
  'Skill node': {
    'zh-CN': '技能节点',
    'zh-TW': '技能節點',
    'en': 'Skill node',
    'ja': 'スキルノード',
  },
  'Click this node to view more details.': {
    'zh-CN': '点击该节点查看详情。',
    'zh-TW': '點擊此節點查看詳情。',
    'en': 'Click this node to view more details.',
    'ja': 'このノードをクリックして詳細を表示。',
  },
};

function detectInitialLanguage(): AppLanguage {
  if (typeof window === 'undefined') return 'zh-CN';
  const cachedLanguage = window.localStorage.getItem(
    LANGUAGE_STORAGE_KEY,
  ) as AppLanguage | null;
  if (cachedLanguage && languageOptions.some((item) => item.value === cachedLanguage)) {
    return cachedLanguage;
  }
  const browserLanguage = window.navigator.language.toLowerCase();
  if (browserLanguage.startsWith('zh-hk') || browserLanguage.startsWith('zh-tw')) {
    return 'zh-TW';
  }
  if (browserLanguage.startsWith('zh')) return 'zh-CN';
  if (browserLanguage.startsWith('ja')) return 'ja';
  return 'en';
}

function interpolate(template: string, values?: Record<string, string | number>) {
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
  language: defaultLanguage,
  setLanguage: () => undefined,
  languageOptions,
  ts: (sourceText, values) => interpolate(sourceText, values),
});

export function I18nProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<AppLanguage>(defaultLanguage);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
  }, [language]);

  const setLanguage = useCallback((nextLanguage: AppLanguage) => {
    setLanguageState(nextLanguage);
  }, []);

  const ts = useCallback(
    (sourceText: string, values?: Record<string, string | number>) => {
      const localizedText = sourceTranslations[sourceText]?.[language] ?? sourceText;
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

  return <I18nContext.Provider value={contextValue}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  return useContext(I18nContext);
}

