# Changelog

## Unreleased

- 设置页的账号表一列一个事实（版本、签到、积分、今日），「切换」列与「最近」状态一并去掉；会用的那个账号改由样式标出——比悬停更强一档的行底色、左侧品牌色高亮条、加粗的账号名与「当前」小标，`aria-current` 同步这个状态。
- 切换改为点击：点一下账号行，之后新建的会话就使用该账号；点持有固定的那一行取消固定、回到账号池按积分挑选，该账号冷却时也能取消，冷却中的其它行不可点；行内的详情与删除按钮不会顺带触发切换（鼠标冒泡与键盘事件都做了隔离）；行可聚焦，Enter / 空格等价于点击；划选表格里的数字不会误触发；切换在途时被点的那行显示为处理中。
- 「签到」列标题直接写今日进度（形如 `2/3`，全部签到后转绿），标题栏不再重复这条统计，改为显示「今日消耗」总计。
- 新增「今日」列：按 UTC+8 自然日统计本机各账号当日实际消耗的积分。会话消耗记录里多记一份「按日 × 按账号」的账本——保留最近 10 天，写入时按账号取较大值合并，所以换号、重启、跨日都给出正确的当天数字，跨午夜的会话也不会把整段消耗算到最后一天。
- 按钮改按宿主的两档对齐：文字按钮用宿主设置页的文字档（36px 高、`radius-md`、`0 14px` 内距、`border-box`、14px/22px 行高），图标按钮用宿主的图标档（28px 方形、`radius-sm`、无描边、hover 才上色）；「添加账号」不再是深色填充方块，保持图标按钮，与旁边两个同为图标档。主按钮用 `button-primary-fill` / `button-primary-hover` / `label-primary-foreground`，hover 只在 `@media (hover: hover)` 生效（此前把背景色 token 当文字色、hover 用 `opacity` 近似）；「当前」小标的前景色同样改用 `label-primary-foreground`。
- 账号与模型列表保持一致：探针现在每个渠道各问一次并分渠道缓存，设置页每个账号的「可用模型」按自己渠道显示——CN 账号展示 CN 渠道的完整目录，两个渠道的价格各用各的标签。
- 模型选择器只广告「当前账号」所在渠道（置顶账号 → 账号池自动挑选的账号 → 上次服务的账号 → 配置默认），价格与活动标签都取自该渠道；未置顶时底部 pill 显示账号池的挑选，与选择器同一口径。
- **选择在同一个渠道内完成**：账号池只在模型列表广告的渠道内选账号（置顶账号 → 账号池的选择 → 上次服务的账号），该渠道没有可用账号时中止请求并说明是哪个账号、因何限流、何时恢复。
- 置顶账号换到另一个渠道时，锁定在旧渠道的会话会被释放并在下一次请求重新选择；同一渠道内切换保留会话锁定与提示词缓存，底部账号、模型列表与实际服务账号都指向同一个渠道。
- 底部 pill 显示这一会话实际服务的账号：有本进程的会话锁就显示锁，否则显示当前渠道实际会服务的账号。
- 请求路径改为按「所有渠道合并目录」解析模型能力（图片输入、上下文与输出上限），跨渠道模型同样拿到完整的能力信息。
- `workbuddy_account action="models"` 与选择器口径一致：报告当前渠道的目录并标注渠道，失败渠道在 notes 中说明原因。

## 0.1.1

- A rejected access token recovers on its own: the pool spends one forced token refresh when the upstream answers 401/403 and then retries the same attempt, so the quota read, the daily check-in and a chat turn all pick themselves back up, with `workbuddy_account action="refresh"` kept as an optional manual nudge. A chat retry reuses the same account, so the session lock and its prompt cache stay intact.

## 0.1.0

First public release: one DSH plugin that signs in with WorkBuddy (Tencent CodeBuddy) accounts and serves them as models.

- Registers the `workbuddy` model provider: streaming completions, reasoning content, tool calls, and images on routes whose model declares vision support.
- Account pool: browser device-authorization login and token import, credit-first account selection, failover to the next account, and a per-session lock so one conversation keeps one account and its prompt cache.
- Credits and quota: the footer pill and the Settings page show remaining credits, reset time, cooldown state and per-session spend; the daily check-in runs once per UTC+8 day with bounded retries.
- Settings page: the account table carries the switch on the row that holds the state — pinned rows show `当前`/`取消`, the pool's pick shows `当前（自动）`/`切换`, every other serving row reveals `切换` on hover.
- CN and global realms can be signed in side by side.
- Prompt forwarding: the harness prompt goes upstream exactly as the harness assembled it. When the upstream rejects a turn with `11128` (channel check), switching model is the lever.
