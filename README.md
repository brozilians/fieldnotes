# Fieldnotes

[Open Fieldnotes](https://brozilians.github.io/fieldnotes/) · [View deployments](https://github.com/brozilians/fieldnotes/actions)

Fieldnotes compares questionnaire scores with open comments. The GitHub Pages app works without a user account or API key. Choose **Explore sample study → Mixed methods** to try it with synthetic data.

## Which AI should I use?

**Online AI** is the initial default. It runs [Llama 3.3 70B FP8 Fast](https://developers.cloudflare.com/workers-ai/models/llama-3.3-70b-instruct-fp8-fast/) on Cloudflare Workers AI. There is no model download. Your selection is remembered in this browser. Use **How it works** for an explanation of the models and labels.

Study files and results are stored in the browser. Before every online run, inspect the screened inputs and confirm **Send and analyse**. Cancel to leave the data on your device. Screening catches common identifiers, approved names and custom terms, but it can miss personal information. Review your study permissions and [Cloudflare’s data usage policy](https://developers.cloudflare.com/workers-ai/platform/data-usage/) before sharing inputs.

- Blind review sends a comment with the question, scale meanings and study context. Recorded scores stay in the browser.
- Joint review includes scores and the codebook. Correction examples and their notes are optional. Explanations include the recorded scores and proposed label.
- Online summaries use category counts, quality figures and numbered waves. Up to eight short excerpts can be added explicitly. No participant identifier columns or researcher notes are included in these summaries.
- **Private AI** runs Qwen3 locally. Choose this for sensitive studies or when the shared online allowance is unavailable. Neither mode automatically falls back to the other.

## Updating the live site

GitHub Pages publishes the root of the `main` branch. Every push to that branch updates the same address. You can edit documentation or text on GitHub and commit the change to `main`. For larger changes, preview on a separate branch, run the checks below and merge when ready. The browser rechecks assets on reload and keeps a cached copy for offline use. Finish any active review before refreshing. No cache version change is needed for routine edits.

Run these checks using Node.js 20 or later from the repository root.

```sh
node --check fieldnotes.js
node --check sw.js
node tests/check.cjs
node tests/offline.cjs
node tests/cloud.mjs
```

The tests use synthetic study records and simulated responses to check scoring, agreement, imports, exports and offline updates. They do not download model weights. To preview, run `python3 -m http.server 8000 --bind 127.0.0.1` and open [the local preview](http://127.0.0.1:8000/). To roll back a faulty release, revert its commit and push the revert to `main`.

For a new deployment, choose **Settings → Pages → Deploy from a branch → main → /(root)**. See [GitHub’s publishing guide](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site). The site needs no GitHub credentials in the browser.

Do not commit the separate Models folder, participant files, study backups or report exports. The two example CSVs contain invented responses. Keep other projects on the same origin trustworthy. GitHub Pages projects under one account can share browser storage. Use a dedicated origin or the offline version for sensitive studies.

## Maintaining Online AI

GitHub Pages publishes the interface. The Worker is a separate deployment. For changes to the AI service, sign in to the Cloudflare account that owns the existing fieldnotes-ai Worker and run the following from the repository root with Node.js 24.

```sh
npx wrangler@4.176.2 login --scopes account:read user:read workers_scripts:write ai:write
npx wrangler@4.176.2 whoami
npx wrangler@4.176.2 deploy --config worker/wrangler.toml
```

The AI binding requires no browser secret. Keep credentials outside the repository. The public endpoint accepts only fixed survey tasks, checks the GitHub Pages origin, limits request size to 32 KiB and applies a per-IP rate limit of 60 requests per minute per Cloudflare location. Origin checks are a browser safeguard and can be imitated by other clients. A Durable Object stores only an aggregate UTC day and estimated usage. It reserves capacity before inference and refunds unused capacity when token counts are available. The shared daily ceiling of 8,500 estimated neurons is conservative. [Actual usage and account limits](https://developers.cloudflare.com/workers-ai/platform/pricing/) may differ. The app preserves completed labels if a run stops. A fork needs its own Worker, allowed origin, AI_URL in fieldnotes.js and connect-src in index.html. Local previews cannot call the production Worker from a browser.

## Choose a local model

In Mixed methods, select **Private AI**, choose a model, download the linked GGUF file and select it using **Choose GGUF file**. If the file is already on your computer, select it directly. The optional saved copy uses browser storage and can be removed from the model panel. Clearing site data or running low on disk space may remove it. Only one model is held in memory at a time.

| Model | Download | Intended use |
|---|---:|---|
| [Qwen3 4B Instruct 2507](https://huggingface.co/unsloth/Qwen3-4B-Instruct-2507-GGUF) | 2.50 GB | Instruction-tuned alternative for comparison on the same sample. |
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

**Joint codebook review** reads the scores and comment together. Use it for study-specific definitions, decision rules and examples. It can include up to three relevant saved categories per entry from outside the current and validation participants. Confidence is model-reported. In testing, joint review sometimes misinterpreted low scores. Verify it against human labels before relying on it. Long inputs beyond the 4,096-token context cause an explicit pause. Shorten setup notes or examples instead of cutting participant text.

## Validate before interpreting

1. Draw a seeded sample in **Validation** before coding the full dataset. Keep it independent of the examples used to develop the codebook. If participants recur across waves, consider reserving separate participants for evaluation.
2. Give the same blinded coding sheet and codebook to two independent coders. Import both completed sheets. Resolve disagreements before examining the model comparisons.
3. Label the sample. Choose the other model and **Compare another run** to retain the original labels and inspect disagreements. Repeating with identical settings can give identical labels. Agreement between models alone cannot demonstrate validity.
4. Review category counts, observed agreement, Cohen’s kappa, the confusion matrix and per-category precision and recall. Bootstrap intervals resample entries, so they can be too narrow for repeated participants. Check rare categories and unresolved cases individually.
5. Export the item-level CSV, validation report, run log and full JSON before changing models or methods. If definitions change, clear outdated labels before combining results. Review draft summaries and explanations against original evidence. The app does not establish research validity by itself.

## Components and reproducibility

Private inference uses [wllama 4.1.0](https://github.com/ngxson/wllama) and [llama.cpp](https://github.com/ggml-org/llama.cpp) under the MIT license. [SheetJS CE 0.20.3](https://docs.sheetjs.com/) handles Excel files under Apache 2.0. Qwen3 model weights are distributed separately under Apache 2.0. The vendor folder includes license texts. The host receives regular asset requests. The private inference runtime is cached on first use. Open and run the local model once while connected before working offline.

The app checks file size and GGUF format. For reproducibility, verify downloaded files with `shasum -a 256` against these SHA-256 digests.

| File | Expected SHA-256 |
|---|---|
| Qwen3-4B-Instruct-2507-Q4_K_M.gguf | 3605803b982cb64aead44f6c1b2ae36e3acdb41d8e46c8a94c6533bc4c67e597 |
| Qwen3-4B-Q4_K_M.gguf | `7485fe6f11af29433bc51cab58009521f205840f5b4ae3a32fa7f92e8534fdf5` |
| Qwen3-1.7B-Q4_K_M.gguf | `b139949c5bd74937ad8ed8c8cf3d9ffb1e99c866c823204dc42c0d91fa181897` |

## Local sentiment and study phrases

Open **Sentiment & phrases → Whole comment** to compare each comment with the combined direction of valid questionnaire answers. This runs locally without a language model download. Check the automatic directions in **Review setup** or **Study setup**. The app uses English endpoint meanings, scoring notes and question wording. It cannot reliably infer every construct, especially behaviour, frequency or reverse coding. The setup CSV supports an optional `sentiment_direction` column with `auto`, `positive`, `negative` or `none`.

Each included score with a known direction is rescaled to 0–100 using its stated range. Adverse items are reversed. The average gives equal weight to available items. Values in the lower and upper thirds suggest negative and positive tone respectively. The middle third includes the two boundaries. A mixed, weak or absent tone or a middle score remains inconclusive. The average is a screening aid, not a validated scale. Opposing answers can cancel out. Review coverage and item-level evidence before interpreting a mismatch.

**By question** uses matched clauses and learned phrases independently of this whole-comment check. For opinions, specify whether high scores are positive or negative. Restrict the analysis to clauses that contain one of your topic terms unless the whole comment refers to this question. For behaviour and frequency items, prefer phrases about the construct itself.

The local tool uses 7,209 English word weights drawn from the [VADER lexicon](https://github.com/cjhutto/vaderSentiment/tree/44fc044cd877310ee8278a0eadf34bcd50d41d06), with its MIT notice embedded in the word file. Cite Hutto and Gilbert (2014), [VADER](https://doi.org/10.1609/icwsm.v8i1.14550), when reporting use of these weights. The Fieldnotes method is a custom heuristic. It is not the complete VADER algorithm and its thresholds have not been calibrated for your questionnaire.

The method checks for nearby negation and emphasis, then normalizes the sum of word weights by dividing it by the square root of the squared sum plus 15. Absolute values below 0.20 and competing substantial positive and negative signals remain inconclusive. An explicit low, middle or high phrase takes priority over tone. The score bands follow the same thirds as blind comparison. A central score versus an end is inconclusive. Cases without a valid score or text are excluded. Report coverage as well as agreement. Inspect false matches caused by sarcasm, polysemy, split clauses or off-topic sentiment.

Open an entry and choose **Teach a phrase** to save an item-specific rule. Use short phrases without identifiers, and label the meaning of the text independently of the recorded score. These rules apply locally across the study. They do not change the AI labels. The CSV includes all configured items, the matched terms, band, reason and settings. Store it privately. JSON backups retain the rules. **Export phrases** saves question names and phrase lists without responses. Review wording for identifiers. Use **Import phrases** to map rules onto another study, check each scale direction and apply them. The entry-level local category uses the same combination rule as blind review and covers only configured questions.

## Learning from your reviews

1. Reserve an independent validation set first. Keep notes, example wording and phrase rules from that set out of development. For repeated measures, hold out whole participants when possible.
2. In Mixed methods, choose **Check each question** and enter both meanings of every recorded scale. Blind review interprets each question independently. A clear match can coexist with an unmentioned item. A clear contradiction alongside a match yields Mixed.
3. Save your overall category and a concise reason on development entries. Your category takes precedence in Results. For joint review, opt into saved examples each run. Fieldnotes ranks eligible examples by shared comment words (80%) and normalized score proximity (20%). It excludes current and validation participants, duplicate wording and comments over 350 characters. Up to three examples with brief notes guide each judgement. This is in-context learning. Model weights stay unchanged.
4. Use **Recheck** for uncertain, disputed or outdated labels. For a controlled comparison, run **Validation → Compare another run** on the same held-out items. Check per-category recall, agreement with independent human consensus and the actual disagreements. Avoid tuning on that sample. If it informs changes, evaluate again on fresh cases.


## Automatic learning

Learning is enabled for each study by default. Saving or revising human decisions refreshes the local rules without changing earlier AI results or model weights. **Learned phrases** shows active, pending, conflicting and disabled rules. The rules are regenerated from the current study on demand. They are never automatically pooled between studies. A JSON backup preserves the reviews, manual settings and disabled rules.

- Fieldnotes uses the study wording, topic terms and a small set of English synonyms to connect clauses to questions. A tie or missing topic is skipped for multi-item studies. Screened phrases of two to seven words can become rules. The method is exploratory and may associate a phrase with the wrong construct.
- Convergent human judgements supply candidate score bands. Item-level support takes priority over an overall label. Item contradictions veto matching phrases. Unmentioned or uncertain item reviews are skipped. A single-question Divergent label can also veto a phrase. AI predictions alone never count.
- A phrase needs a consistent band across at least two participants. The current participant does not count towards that minimum. Manual rules take priority. Review evidence and disable false associations. Correcting a review or changing a scale can change the rules.
- Validation participants and copies of validation comments stay out of automatic learning by default. You may explicitly allow two-coder consensus for other participants. If enabled, learned phrases are withheld from the validation participants and copies of their comments. Reserve an entirely new sample to evaluate rules trained using consensus. Redrawing a sample turns this option off.

## Language and future training

The app bundles [franc-min 6.2.0](https://github.com/wooorm/franc) with license notices in vendor/language-id.js. The detector estimates language locally. Under 20 letters or a close ranking, the app shows Uncertain. Automatically uncertain text uses the English word list provisionally. Detected non-English text skips English sentiment. You can correct the language and mark individual answers in the entry dialog. A language estimate alone cannot establish meaning or agreement. The phrase learner and automatic directions are designed for English.

**Learned phrases → Export human reviews** creates a local JSONL file of screened comments, scale definitions, scores and explicit human labels. Automatic language estimates and AI classifications are excluded. The export can still contain identifying details. Review permissions and residual identifiers before any reuse. Preserve participant groups, separate repeated templates and exclude reserved cases from training. Study and participant codes are export aids, not anonymisation guarantees. Reimports may change study codes.

A future multilingual classifier should be tested on whole unseen studies and languages of interest. Report per-class precision and recall, macro F1, disagreement patterns and the proportion sent for review. Compare to the current blind and joint methods on the same independent data. No fine-tuning, uploads or pooling occurs during export.

## Coder review

Open Coder review before or after Mixed methods. Choose Coder A or B and open any entry directly, or draw a random sample before choosing entries. Both coders use the same set. Exchange separate blank sheets and the codebook securely. Questions and scores sit beside the comment on wide screens. The other coder’s decisions stay hidden. Show AI guidance reveals saved model results for this entry only, without sending data or changing the coder’s choice. For independent coding, leave it closed. Opening guidance is recorded by role in the report and item CSV. Assisted entries count in agreement statistics and stay out of automatic coder learning. Roles share a browser profile and are not separate accounts. Showing optional English sentiment records exposure per role and response in the validation report. Reviewing all entries reserves every participant in that sample from automatic model training.

## Experimental multilingual review

This optional browser feature uses [mDeBERTa MNLI/XNLI](https://huggingface.co/MoritzLaurer/mDeBERTa-v3-base-mnli-xnli) at revision 8adb042d524ecd5c26d3e3ba0e3fbcf7e2d0864c. The first run retrieves public vocabulary and quantized weights, verifies their hashes and caches them when possible. The worker runs locally with ONNX Runtime Web 1.22.0 and Hugging Face tokenizers 0.3.0. No responses or fitted coefficients are uploaded. Remove download clears the browser model cache.

Enter distinct endpoints for each question. Full sentences describing each end in the comment language may work better than fragments. For scores in the outer thirds, the app checks the comment against both endpoint statements. It skips middle scores, missing anchors and inputs over 512 tokens. Neutral inference can mean weak evidence or a missing topic. Inspect uncertain results and check for mismatched statements.

Only explicitly selected local studies supply individual human answer decisions. Overall categories, coder files and AI guesses do not become item labels. Each source excludes reserved participants and matching comments. Each prediction also excludes matching participant codes and identical normalized comments across sources. Codes can coincide across studies or differ for the same person. Check participant overlap and repeated templates independently.

With at least 12 eligible reviews, three participant codes and two distinct decisions, a regularized multinomial logistic classifier is fitted on both sets of NLI probabilities and normalized distance from the midpoint. Its output contributes 45% of a heuristic blend, with 55% from the fixed endpoint comparison. Weak or competing evidence can trigger abstention. This adjusts how model signals are interpreted without changing transformer weights. Thresholds are exploratory. Use independent held-out studies for evaluation. This does not establish accuracy or validate an instrument. Rerun to incorporate changes. First-entry previews are temporary. Full runs save whole-response judgments and their evidence. Saved reviews follow the usual study storage preferences.

## Whole-response learning and model progress

Choose studies under Mixed methods → Fieldnotes → Model progress, or enable a study from Coder review. This is separate from individual answer learning. Every run rebuilds the eligible source pool from current matching A and B categories, including imported decisions. Missing reviews, disagreements and decisions resolved only through adjudication do not enter this pool. A redraw replaces that sample. No transformer weights change.

The whole-response classifier uses average and peak endpoint evidence, item verdict proportions, score extremity and simultaneous evidence for support and contradiction. It fits a regularized five-category logistic regression from at least 12 eligible agreements across three participant codes and two categories. The original rule returns Mixed when both support and contradiction occur, Convergent for support alone, Divergent for contradiction alone and Unclear otherwise. Expansive requires learning. The classifier overrides this rule only when its strongest category reaches 0.50 and beats the next category by at least 0.15. These are exploratory thresholds. A study can inform its own unsampled entries subject to participant and duplicate exclusions.

Check progress and full multilingual runs record exact category matches on eligible agreed entries. Each target study is withheld in full from its progress check, along with matching codes and normalized text in other sources. Test results are conditional on both coders agreeing and at least one usable answer. A single study yields an original-rule baseline. Aggregate rates weight responses equally. Changes use the previous matching sample per study, which may come from different dates. Fresh samples start a separate comparison. History contains aggregate counts and sample fingerprints for up to 50 checks per study, stored locally outside study backups. Session-only history expires with the tab. Removing a study removes its own history. Repeated comparisons are exploratory and generalization should be confirmed with new studies.


## Compare models across entries

Mixed methods includes Online AI, Private AI (Qwen) and Fieldnotes (mDeBERTa). With Online AI or Qwen, choose **Check each question** for a blind comparison or **Apply my codebook** to interpret the comment and scores together. Optional saved examples guide a joint run only. Sentiment & phrases remains an independent tool.

Choose a model and expand **Compare models side by side**. All entries is the default across the study, independent of the regular review scope. Needs attention narrows the comparison to low-confidence, unclear, outdated or researcher-disputed labels. Open a row for the full evidence and choose Use in Results to change the active judgment. Personal categories take precedence. The comparison action preserves active labels and fills previously unlabelled entries. Recheck activates new labels and keeps the previous ones for comparison. Each entry holds up to six alternatives. Repeating a comparison replaces the alternative for that same model and method. Study backups and the AI labels CSV include comparisons.

Each saved label is checked against the method used to create it. Switching models or methods does not invalidate previous labels. Expand a settings notice to inspect affected entries. Some legacy records cannot identify the precise change. Review only these entries runs the selected model on the affected entries with usable evidence. Fieldnotes keeps existing judgments active until you select a comparison.

Coder review lists all entries. Filter by participant or search by date, wave or comment. Add & review extends the shared set without changing existing item numbers or decisions. The report flags manual additions. Entries without a usable score or comment are view-only. Reviewed and pending indicators reflect only the active coder.
