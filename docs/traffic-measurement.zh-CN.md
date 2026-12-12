# 入口与实战练习统计

2026-11-23 接入首页、Labs 推荐卡与分类卡的点击，以及两种 Labs 工作台的运行生命周期。

| 事件 | 含义 |
| --- | --- |
| practice_entry | 点击首页首题、首页 Labs 入口、Labs 推荐题或分类卡 |
| lab_run | 合法输入通过检查后，开始一次运行 |
| lab_results | 收到并展示本次运行结果，包括测试未通过的结果 |
| lab_pass | 完整回归全部通过 |
| lab_runtime_failure | Worker 创建、消息发送、加载或结果处理失败 |
| lab_load_timeout | Python 加载超过 90 秒 |
| lab_execution_timeout | 执行超过 15 秒 |
| lab_stop | 用户停止运行 |

入口事件附带 exercise_id、content_language、entry_point。entry_point 的值为 home_starter、home_labs、labs_starter、labs_catalog。home_labs 的 exercise_id 为 labs，其余为练习编号。

Labs 事件附带 lab_id、content_language、run_mode。run_mode 的值为 experiment、samples、group、regression。分组或样例通过仅产生 lab_results。普通题库继续使用原有 practice_* 事件。

按独立用户或会话计算入口点击、运行、返回结果和完整通过的转化。重复运行次数用于观察操作量。2026-11-23 已在 GA4 保存四个事件级维度：Entry point（entry_point）、Exercise ID（exercise_id）、Lab ID（lab_id）、Lab run mode（run_mode）。原有 Content language（content_language）与 Problem ID（problem_id）继续使用。注册前未采集的新事件无法用来回补历史转化。

## 推广链接来源

新推广链接使用小写、固定渠道名和同一活动名。渠道名按实际发布平台填写，活动名按发布日期与内容填写。仅在站外分享的链接上附加 UTM。

- Product Hunt 项目入口示例为 https://tensordrill.com/?utm_source=producthunt&utm_medium=referral&utm_campaign=202611_labs_entry
- DEV 技术文章指向练习的示例为 https://tensordrill.com/problems/tool-call-parser/?utm_source=devto&utm_medium=referral&utm_campaign=202611_tool_parser
- 中文社区分享的示例为 https://tensordrill.com/zh/labs/?utm_source=v2ex&utm_medium=referral&utm_campaign=202611_labs_entry

这些是后续发布时可用的链接格式，尚未替换已发布的外部链接。UTM 只描述渠道和活动，内容不应含用户信息。站内跳转保留原有专题或题单参数，避免用 UTM 重新归因同一次访问。

## 2026-11-20 的直接访问异常

GA4 已观察到当天 96 次 Direct 会话。本轮 Cloudflare 控制台要求重新登录，因此尚未用边缘流量数据确认访问性质。待登录后，按同一时区对照当日请求时段、访问路径、国家、设备与可用的机器人分类。GA4 会话与 Cloudflare 请求采用不同口径，须分别记录。

## 填充掩码入口试验

推广同一个 [分流入口](https://tensordrill.com/problems/attention-key-padding-mask/?challenge=padding-mask)。同一浏览器在首次访问该链接时随机进入 `padding_direct` 或 `padding_quiz`，语言切换保留分组。常规题目链接仍直接进入练习。

- 在 GA4 将 `experiment_group` 注册为事件级维度。用 `practice_entry` 中 `entry_point=padding_mask_trial` 的去重会话作为各组分母，用这些会话中收到第 98 题 `practice_results` 的会话作为分子。
- 首次运行用户中，统计随后 7 天内另一天再次收到普通题 `practice_results` 的独立用户，等足 7 天再比较。两组都同时报告分子和分母。
- 活动只发送固定分组、题目标识和已有事件参数。站内预测和代码内容留在浏览器。
