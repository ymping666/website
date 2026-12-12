import {maskPresets,maskTrace} from '../src/lesson-round17-math.mjs';

const {scores,valid}=maskPresets.negative;
const {probabilities,zeroProbabilities}=maskTrace(scores,valid);
const comparison = (title, values) => `<figure class="padding-quiz-comparison">
  <figcaption>${title}</figcaption>
  <div class="padding-quiz-bar" aria-hidden="true">${values.map(value=>`<span style="flex-basis:${value*100}%"></span>`).join('')}</div>
  <p><span>${(values[0]*100).toFixed(2)}%</span><strong><span>Padding</span> ${(values[1]*100).toFixed(2).replace(/\.00$/,'')}%</strong><span>${(values[2]*100).toFixed(2)}%</span></p>
</figure>`;

export const paddingQuiz = `<section id="padding-quiz" class="padding-quiz" aria-labelledby="padding-quiz-title" hidden>
  <h2 id="padding-quiz-title">If padding is set to zero, how much attention does it get?</h2>
  <p>The scores are [−2, 4, −1]. The middle position is padding. Replace its score with zero, then apply Softmax.</p>
  <form>
    <fieldset><legend>Predict the padding probability</legend>${['0%','About 33%','About 67%'].map((label,i)=>`<label><input required type="radio" name="prediction" value="${i}"> <span>${label}</span></label>`).join('')}</fieldset>
    <div class="button-row"><button class="button primary small">Show the result</button><a href="#problem-description">Skip to the problem →</a></div>
  </form>
  <div data-padding-answer hidden>
    <p data-padding-feedback role="status"></p>
    <div class="padding-quiz-grid">
      ${comparison('Set padding to zero, then Softmax',zeroProbabilities)}
      ${comparison('Set padding to −∞, then Softmax',probabilities)}
    </div>
    <p>Zero is still larger than both valid scores. Mask with negative infinity to give padding zero probability. The Python exercise returns the masked scores.</p>
    <a class="button primary small" href="#problem-description">Write the padding mask →</a>
  </div>
</section>`;
