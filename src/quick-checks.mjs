// Static previews of existing exercises. No Python download or progress changes.
const checks = {
  'load-balancer-review': {
    prompt: ['A server finishes at second 2. A request arrives at second 2. What will this AI patch do?', '服务器在第 2 秒处理完任务，新请求也在第 2 秒到达。这个 AI 补丁会怎么处理？'],
    snippet: 'available = finish &lt; arrival',
    choices: [['Assign it', '接单'], ['Drop it', '丢弃']],
    answer: 1,
    why: ['The patch drops the request because 2 < 2 is false. Use finish ≤ arrival to count a server that just became free.', '补丁会丢弃请求，因为 2 < 2 不成立。用 finish ≤ arrival 才能算上刚刚空闲的服务器。']
  },
  'cnn-max-pooling': {
    prompt: ['Which value survives 2×2 max pooling?', '经过 2×2 最大池化后，留下哪个值？'],
    snippet: '[[1, 3], [2, 4]]', choices: ['2.5', '4'], answer: 1,
    why: ['The largest value is 4. Averaging the four values would give 2.5.', '四个数中最大的是 4。取平均值才会得到 2.5。']
  },
  'cnn-zero-padded-convolution': {
    prompt: ['With a 3×3 kernel of ones and zero padding, what is the top-left output?', '使用全为 1 的 3×3 卷积核，边缘补零。输出左上角是多少？'],
    snippet: '[[1, 2], [3, 4]]', choices: ['10', '1'], answer: 0,
    why: ['All four pixels lie inside the window. The other five entries are zeros, so the sum is 1 + 2 + 3 + 4 = 10.', '窗口覆盖全部四个像素，其余五格都是 0，因此总和为 1 + 2 + 3 + 4 = 10。']
  },
  'flow-conditional-velocity': {
    prompt: ['What is the constant velocity on a straight path from t = 0 to t = 1?', '从 t = 0 到 t = 1 沿直线匀速运动，速度向量是多少？'],
    snippet: 'x0 = [1, 2]   x1 = [5, 5]', choices: ['[4, 3]', '[3, 3.5]'], answer: 0,
    why: ['Subtract the start from the end. [5 − 1, 5 − 2] = [4, 3]. The other vector is the midpoint.', '用终点减去起点，得到 [5 − 1, 5 − 2] = [4, 3]。另一个向量是中点坐标。']
  },
  'agent-exponential-backoff': {
    prompt: ['Four attempts fail in a row. How long is the fourth delay if the wait doubles each time?', '连续失败四次，每次等待时间翻倍。第四次失败后要等多久？'],
    snippet: 'base_delay = 1   max_delay = 5', choices: ['8 s', '5 s'], answer: 1,
    why: ['The delays are 1, 2, 4, then 5 seconds. The cap cuts 8 seconds down to 5.', '依次等待 1、2、4、5 秒。第四次翻倍得到 8 秒，超过上限，取 5 秒。']
  },
  'stable-softmax': {
    prompt: ['Which probabilities do these equal scores produce?', '这两个相同的分数会得到怎样的概率分布？'],
    snippet: 'logits = [1000, 1000]   T = 1', choices: ['[0, 0]', '[0.5, 0.5]'], answer: 1,
    why: ['Subtract 1000 from both scores. Each weight is exp(0) = 1, so each probability is 1/2.', '两个分数都减去 1000，权重均为 exp(0) = 1，归一化后各占一半。']
  }
};

export function quickCheck(path, locale, base) {
  const home = path === '/';
  const id = home ? 'load-balancer-review' : path.match(/^\/editorials\/([a-z0-9-]+)\/$/)?.[1];
  const check = checks[id];
  if (!check || (!home && id === 'load-balancer-review')) return '';
  const zh = locale === 'zh';
  const local = value => Array.isArray(value) ? value[zh ? 1 : 0] : value;
  const next = home ? `<a href="${base}${zh?'zh/':''}labs/load-balancer-review/#next-review" data-practice-entry="home_quick_review" data-exercise-id="${id}">${zh?'下一关 · 用两台服务器验证补丁 →':'Next · Test the patch with two servers →'}</a>` : '';
  return `<div class="quick-check" data-check="${id}" hidden>
    <div class="check-label">${home ? (zh?'AI 代码审查 · 30 秒':'AI CODE REVIEW · 30 SEC') : (zh?'先猜一下结果':'PREDICT THE OUTPUT')}</div>
    <p id="check-question">${local(check.prompt)}</p>
    <code>${check.snippet}</code>
    <div role="group" aria-labelledby="check-question" class="check-options">
      ${check.choices.map((choice,i)=>`<button type="button" aria-pressed="false" data-correct="${i===check.answer}">${local(choice)}</button>`).join('')}
    </div>
    <div role="status"><p hidden data-explanation><strong></strong> ${local(check.why).replaceAll('<','&lt;')}</p></div>
    <div hidden data-check-actions>${next}<button class="text-btn" type="button" data-check-reset>${zh?'重置':'Reset'}</button></div>
  </div>`;
}
