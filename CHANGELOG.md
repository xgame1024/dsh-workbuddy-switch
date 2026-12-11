# Changelog

## Unreleased

- 新增「今日」列：按 UTC+8 自然日统计本机各账号当日实际消耗的积分。会话消耗记录里多记一份「按日 × 按账号」的账本——保留最近 10 天，写入时按账号取较大值合并，所以换号、重启、跨日都给出正确的当天数字，跨午夜的会话也不会把整段消耗算到最后一天。
- 账号与模型列表保持一致：探针现在每个渠道各问一次并分渠道缓存，设置页每个账号的「可用模型」按自己渠道显示——CN 账号展示 CN 渠道的完整目录，两个渠道的价格各用各的标签。
- 模型选择器只广告「当前账号」所在渠道（置顶账号 → 账号池自动挑选的账号 → 上次服务的账号 → 配置默认），价格与活动标签都取自该渠道；未置顶时底部 pill 显示账号池的挑选，与选择器同一口径。
- **选择在同一个渠道内完成**：账号池只在模型列表广告的渠道内选账号（置顶账号 → 账号池的选择 → 上次服务的账号），该渠道没有可用账号时中止请求并说明是哪个账号、因何限流、何时恢复。
- 置顶账号换到另一个渠道时，锁定在旧渠道的会话会被释放并在下一次请求重新选择；同一渠道内切换保留会话锁定与提示词缓存，底部账号、模型列表与实际服务账号都指向同一个渠道。
- 底部 pill 显示这一会话实际服务的账号：有本进程的会话锁就显示锁，否则显示当前渠道实际会服务的账号。
- 请求路径改为按「所有渠道合并目录」解析模型能力（图片输入、上下文与输出上限），跨渠道模型同样拿到完整的能力信息。
- `workbuddy_account action="models"` 与选择器口径一致：报告当前渠道的目录并标注渠道，失败渠道在 notes 中说明原因。

## 0.1.1

- A rejected access token no longer leaves an account dark: the pool spends one forced token refresh when the upstream answers 401/403 and then retries the same attempt, so the quota read, the daily check-in and a chat turn all recover on their own instead of showing no credits until someone runs `workbuddy_account action="refresh"`. A chat retry reuses the same account, so the session lock and its prompt cache stay intact.

## 0.1.0

First public release: one DSH plugin that signs in with WorkBuddy (Tencent CodeBuddy) accounts and serves them as models.

- Registers the `workbuddy` model provider: streaming completions, reasoning content, tool calls, and images on routes whose model declares vision support.
- Account pool: browser device-authorization login and token import, credit-first account selection, failover to the next account, and a per-session lock so one conversation keeps one account and its prompt cache.
- Credits and quota: the footer pill and the Settings page show remaining credits, reset time, cooldown state and per-session spend; the daily check-in runs once per UTC+8 day with bounded retries.
- Settings page: the account table carries the switch on the row that holds the state — pinned rows show `当前`/`取消`, the pool's pick shows `当前（自动）`/`切换`, every other serving row reveals `切换` on hover.
- CN and global realms can be signed in side by side.
- No prompt rewriting: the harness prompt is forwarded as assembled. When the upstream rejects a turn with `11128` (channel check), switching model is the only lever.
