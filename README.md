# Fieldnotes

[Open Fieldnotes](https://brozilians.github.io/fieldnotes/) · [View deployments](https://github.com/brozilians/fieldnotes/actions)

Fieldnotes compares questionnaire scores with open comments in the browser. The app works as a static site. It needs no API key, account, inference service or build step.

## Updating the live site

GitHub Pages publishes the root of the `main` branch. Every push to that branch updates the same address. You can edit documentation or text on GitHub and commit the change to `main`. For larger changes, preview on a separate branch, run the checks below and merge when ready. The browser rechecks assets on reload and keeps a cached copy for offline use. Finish any active review before refreshing. No cache version change is needed for routine edits.

Run these checks using Node.js 20 or later from the repository root.

```sh
node --check fieldnotes.js
node --check sw.js
node tests/check.cjs
node tests/offline.cjs
```

The tests use synthetic study records and simulated responses to check scoring, agreement, imports, exports and offline updates. They do not download model weights. To preview, run `python3 -m http.server 8000 --bind 127.0.0.1` and open [the local preview](http://127.0.0.1:8000/). To roll back a faulty release, revert its commit and push the revert to `main`.

For a new deployment, choose **Settings → Pages → Deploy from a branch → main → /(root)**. See [GitHub’s publishing guide](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site). The site needs no GitHub credentials in the browser.

Do not commit the separate Models folder, participant files, study backups or report exports. The two example CSVs contain invented responses. Keep other projects on the same origin trustworthy. GitHub Pages projects under one account can share browser storage. Use a dedicated origin or the offline version for sensitive studies.

## Choose a local model

On Mixed methods, choose a model, download the linked GGUF file and select it using **Choose GGUF file**. If the file is already on your computer, select it directly. The optional saved copy uses browser storage and can be removed from the model panel. Clearing site data or running low on disk space may remove it. Only one model is held in memory at a time.

| Model | Download | Intended use |
|---|---:|---|
| [Qwen3 4B](https://huggingface.co/Qwen/Qwen3-4B-GGUF) | 2.50 GB | Start here for review if you have enough memory. |
| [Qwen3 1.7B](https://huggingface.co/unsloth/Qwen3-1.7B-GGUF) | 1.11 GB | Try on lower-memory machines or as a second opinion. |

The browser runs the quantized model on the CPU. Initial loading and the first label can take several minutes. GitHub Pages typically runs one CPU thread. Start with one participant or a small validation sample. Use **Stop** to interrupt processing. Finished entries remain saved unless session-only mode is active or storage is full. Model loading itself may need to finish before cancellation takes effect.

## Adapt Fieldnotes to a study

- Open **New study**, then **Import setup (CSV)** with [the setup example](examples/study-setup.csv). Import [the matching responses](examples/responses.csv) through **Import data**. The first worksheet of Excel workbooks is used. Each row represents one occasion for one participant, with one mapped comment column. Use separate study copies for different comment prompts.
- Confirm the participant ID, wave, date, comment and numeric columns. Keep identifiers, demographics and background variables out of the comparison. If you skip the setup file, verify inferred ranges against the questionnaire.
- In **Study setup**, enter the actual scale limits and both endpoint meanings. For example, a high effort score may mean greater difficulty. Enter the meaning of the recorded score after any reverse coding. The app does not reverse your data. Missing or out-of-range values are omitted from comparison. Entries without comments or usable answers stay unlabelled.
- **Reuse setup** copies questions and the saved codebook into a new study. Review the copied examples before reuse. Existing Fieldnotes JSON backups can be imported from the library. Browser storage does not move with your HTML file or sync between browsers, addresses or devices.
- **Export this study (JSON)** in Data and privacy makes a full backup. Backups and exports can contain original identifiers and comments. Store them securely. Session-only studies disappear when you reload or close the tab.

## Choose the analysis method

**Blind scale comparison** becomes the default when all included questions have endpoint meanings. The model sees one question, the endpoint definitions and the comment, without the recorded answer. Fieldnotes compares its interpretation to the recorded position on the scale. The lower and upper thirds are the two ends. The central third includes both boundaries. This assumes a meaningful numeric scale with equally spaced values. For a different coding rule, use joint review. Check the evidence table in each entry.

| Evidence | Category |
|---|---|
| Matching bands, with no direct contradiction | Convergent |
| Opposite endpoints, with no clear support | Divergent |
| Support for some items and contradiction for others | Mixed |
| Added context without support or contradiction | Expansive |
| Insufficient evidence, ambiguous claims or an end compared with the middle, without stronger evidence elsewhere | Unclear |

Blind mode uses fixed rules. It assigns low review confidence to uncertain evidence and mixed or unclear results, and medium otherwise. The model can mistake the direction, miss negation or assign meaning to unrelated text. These flags are qualitative.

**Joint codebook review** reads the scores and comment together. Use it for study-specific definitions, decision rules and examples. It can include up to four previous corrections outside the current run and validation sample. Confidence is model-reported. In testing, joint review sometimes misinterpreted low scores. Verify it against human labels before relying on it. Long inputs beyond the 4,096-token context cause an explicit pause. Shorten setup notes or examples instead of cutting participant text.

## Validate before interpreting

1. Draw a seeded sample in **Validation** before coding the full dataset. Keep it independent of the examples used to develop the codebook. If participants recur across waves, consider reserving separate participants for evaluation.
2. Give the same blinded coding sheet and codebook to two independent coders. Import both completed sheets. Resolve disagreements before examining the model comparisons.
3. Label the sample. Choose the other model and **Compare another run** to retain the original labels and inspect disagreements. Repeating with identical settings can give identical labels. Agreement between models alone cannot demonstrate validity.
4. Review category counts, observed agreement, Cohen’s kappa, the confusion matrix and per-category precision and recall. Bootstrap intervals resample entries, so they can be too narrow for repeated participants. Check rare categories and unresolved cases individually.
5. Export the item-level CSV, validation report, run log and full JSON before changing models or methods. If definitions change, clear outdated labels before combining results. Review draft summaries and explanations against original evidence. The app does not establish research validity by itself.

## Components and reproducibility

The inference engine uses [wllama 4.1.0](https://github.com/ngxson/wllama) and [llama.cpp](https://github.com/ggml-org/llama.cpp) under the MIT license. [SheetJS CE 0.20.3](https://docs.sheetjs.com/) handles Excel files under Apache 2.0. Qwen3 model weights are distributed separately under Apache 2.0. The vendor folder includes license texts. App code uses local assets and does not send study inputs to a hosted model. Only download links navigate to Hugging Face. The host can see regular asset requests.

The app checks file size and GGUF format. For reproducibility, verify downloaded files with `shasum -a 256` against these SHA-256 digests.

| File | Expected SHA-256 |
|---|---|
| Qwen3-4B-Q4_K_M.gguf | `7485fe6f11af29433bc51cab58009521f205840f5b4ae3a32fa7f92e8534fdf5` |
| Qwen3-1.7B-Q4_K_M.gguf | `b139949c5bd74937ad8ed8c8cf3d9ffb1e99c866c823204dc42c0d91fa181897` |
