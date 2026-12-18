# Model improvement run

This runbook tests one question: can the current LLM model make CapViz maps look better than the accepted revision? A scheduled task starts the run. One run is one refinement cycle with the same discipline as [cycles 1 to 4](STATUS.md).

## 1. Decide if a run is necessary

1. Read the [run log](runs.md). Find the model ID of the last full run.
2. Compare it with the model ID of the agent that does this run.
3. If the model is the same, stop. Do not change the repository and do not report.
4. If the model is new, do a full run. A person can also ask for a run with the same model.

## 2. Prepare

1. Start from the latest default branch. Run `npm ci`, `npm test` and `npm run verify:freeze`. If the baseline fails, stop and report. Do not tune on a broken baseline.
2. The control is the default revision in `src/core/model.ts` (`stable` at CapViz 0.1.0).
3. Read [STATUS.md](STATUS.md), [RESULTS.md](RESULTS.md) and the earlier entries in the run log. Do not test a hypothesis that an earlier run rejected, unless the method is different. Known weak points are a good start: isolated full-size leaves in mixed rows, the lost shared edges against Ordered, and the held-out families where reviewers preferred Ordered (university, housing, factory).

## 3. Look, then make one hypothesis

1. Render the 18 development fixtures on the four frames with the control. Look at the images. Do not start from the metrics.
2. Write one hypothesis before you change code: the weakness that you see, the change, the expected effect, and the condition that rejects it.
3. Use only the development split to find and tune the change. Do not open the held-out renders during this step.

## 4. Build the candidate

1. Add the candidate as a new named revision (for example `r5`). Keep `stable` and all earlier revisions unchanged and reproducible.
2. Add the name to the revision lists in `src/core`. Do not change the default yet.
3. Keep the hard rules: equal leaf size, reading order, deterministic output, no label overflow, no runtime dependencies.
4. You can make at most three trial variants in one run. Keep the rejected trials in the record.

## 5. Measure

```sh
npm test
CAPVIZ_REVISION=<candidate> node --test tests/layout.test.mjs
node cli/capviz.mjs benchmark --split development --repeat 3 --revision <control> --out .tmp/<run>-control.json
node cli/capviz.mjs benchmark --split development --repeat 3 --revision <candidate> --out research/results/<run>-dev.json
node tools/type-study.mjs development <candidate> research/results/<run>-type.json
```

The default revision does not change in step 4. Thus the benchmark and the layout tests measure the candidate only when you give its name. Compare the candidate benchmark with the control benchmark.

Reject the candidate if there is a hard failure, a new fallback, a text overflow, non-deterministic geometry, or mean edit movement that is worse by more than 10%. Compare the cells that changed. A smaller gap is not proof of a better map. See the factory result in RESULTS.md.

## 6. Blind review

1. Make paired plates of the changed cells: `node tools/compare.mjs <run> <control> <candidate> <model>@<frame> ...`. Use 6 to 8 pairs from different families. Include the cells that look worse.
2. Give the pairs to two reviewer agents with a fresh context. They see only the `pair-NN.png` files and a neutral instruction. They do not see the manifest, the algorithm names, the hypothesis or the metrics.
3. Save each reviewer's votes in `research/reviews/<run>/` in the format of the earlier cycles. Record the model ID of each reviewer.

## 7. Decide

Accept only if all of these are true:

- The measurement gates in step 5 pass.
- The reviewers prefer the candidate in at least two thirds of the decisive votes, in at least three families.
- No family has a strong preference for the control from both reviewers.

If the result is negligible, ambiguous or good for one family only, reject. A rejected run is a valid result.

## 8. Held-out check (accepted candidates only)

Run the held-out benchmark (`--split held-out --revision <candidate>`) and type study one time, after the decision. Do not tune after this step. Report the held-out numbers next to the 0.1.0 numbers. If the held-out result is clearly worse, change the decision to reject and record why.

## 9. Record and deliver

1. Add one entry to the [run log](runs.md): date, model ID, hypothesis, result, links. Add it also when the run is rejected.
2. Add a section to [STATUS.md](STATUS.md) in the style of the earlier cycles. Add before and after plates to `research/gallery`.
3. If accepted: make the candidate the default revision, write a new `research/results/freeze.json`, and update RESULTS.md and the docs that give numbers.
4. If rejected: keep the candidate revision in the code only if it is small and does not change the default output. Otherwise remove the code and keep the record.
5. Open one pull request. Its description gives the model ID, the hypothesis, the decision, the review votes and two or three before and after images. The repository owner makes the final decision by eye when they merge. AI votes are not human preference.
