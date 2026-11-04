# 打卡插件

先读 README.md 和宿主 docs/plugin-development/README.md。独立插件，仅使用 window.mytools 公开 API，不引用宿主或其他插件源码，不直调 Tauri。

app.mjs 管理 DOM，model.mjs 管理成对记录与民用分钟统计，storage.mjs 管理校验与保存事务，transfer.mjs 管理文本格式导入导出。跨天按午夜拆分，未完成记录不计工时。导入只接收本插件 JSON，确认后合并，不能覆盖无关记录。保留失败时的原数据。

执行 npm ci、npm test、npm pack --dry-run。未经任务授权，不推送或发布 npm，不修改用户考勤数据。当前源码版本 0.1.0，发布状态以 npm 核验为准。

侧边设置：简洁/复杂页面、每日工时/固定下班时间。兼容旧 v1 设置；即时下班必须经过 model.checkoutRecord 校验，不能仅依赖按钮 disabled。时间刷新在离开时停止、返回时恢复；不写入每秒计时状态。
