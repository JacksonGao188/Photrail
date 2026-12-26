const zh = {
  "shell.notFound.title": "这条路，还没有被走到。",
  "shell.notFound.description": "换一条路，或者回到首页重新出发。",
  "shell.notFound.backHome": "回到首页",

  "shell.confirm.cancel": "取消",
  "shell.confirm.confirm": "确定",

  "shell.time.justNow": "刚刚",
  "shell.time.minutesAgo": "{count} 分钟前",
  "shell.time.hoursAgo": "{count} 小时前",
  "shell.time.daysAgo": "{count} 天前",
  "shell.date.monthDay": "{month} 月 {day} 日",

  "shell.avatar.fallback": "旅",

  "shell.api.requestFailed": "请求失败（{status}）",
  "shell.upload.failed": "上传失败",
  "shell.upload.networkError": "网络错误，上传失败",

  "shell.theme.providerError": "useTheme 必须在 ThemeProvider 内使用",
} as const;

const en: Record<keyof typeof zh, string> = {
  "shell.notFound.title": "This road hasn't been walked yet.",
  "shell.notFound.description": "Take another road, or head back home and start again.",
  "shell.notFound.backHome": "Back to home",

  "shell.confirm.cancel": "Cancel",
  "shell.confirm.confirm": "Confirm",

  "shell.time.justNow": "just now",
  "shell.time.minutesAgo": "{count} min ago",
  "shell.time.hoursAgo": "{count} h ago",
  "shell.time.daysAgo": "{count} d ago",
  "shell.date.monthDay": "{month} {day}",

  "shell.avatar.fallback": "P",

  "shell.api.requestFailed": "Request failed ({status})",
  "shell.upload.failed": "Upload failed",
  "shell.upload.networkError": "Network error, upload failed",

  "shell.theme.providerError": "useTheme must be used within ThemeProvider",
};

export const shellMessages = { zh, en };
