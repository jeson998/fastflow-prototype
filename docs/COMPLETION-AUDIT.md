# FastFlow 完成审计

| 计划项                                              | 当前证据                                | 状态                                         |
| --------------------------------------------------- | --------------------------------------- | -------------------------------------------- |
| React/TypeScript/Vite、严格类型、Lint、Prettier、CI | workspace、CI workflow、`npm run build` | 已完成                                       |
| 本地存储、导入导出、旧数据迁移                      | IndexedDB repositories 与测试           | 已完成                                       |
| 任务、看板、闪念、账本基础流转                      | Web 页面与应用层测试                    | 基础完成                                     |
| AI 结构化捕捉                                       | 离线规则 parser 与测试                  | 基础完成；LLM adapter 未接入                 |
| 账号、设备、同步 API                                | Fastify、内存/PostgreSQL 仓储、同步测试 | 基础完成；持久会话与团队权限未完成           |
| 冲突处理                                            | version/updatedAt 远端合并测试          | 首版完成；删除 tombstone 版本策略待补        |
| Chrome/uTools                                       | Manifest/plugin/preload 与加载说明      | 外壳完成；未接入共享业务 UI/同步             |
| macOS/Windows/iPad                                  | Tauri/PWA 配置与发布清单                | 配置完成；未在目标系统或真机验证             |
| Playwright E2E                                      | 测试、CI 安装步骤                       | 脚本完成；本机 Chromium 下载超时，未本地执行 |
| 商店上架                                            | 发布检查清单                            | 需要开发者账号、签名和商店审核               |

此表是后续标记整项计划完成前必须逐项复核的依据。
