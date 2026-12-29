# Local resume assistant

Shortlist can use Qwen2.5 1.5B Instruct on your CPU through node-llama-cpp. Inference works offline. There is no API key, paid provider or cloud fallback. This optional helper runs separately from the website. Use Node 26 and a machine with several GB of available memory.

## Easiest setup with Ollama

Open **Profile → AI settings** and choose **Ollama**. Install [Ollama](https://ollama.com/download) on the computer running your browser, launch it, then return to Shortlist and choose **Test connection**. Choose a downloaded chat model or use **Download Qwen 2.5 3B** (about 1.9 GB). Keep the setup page open. When connected, choose **Save AI settings**. No terminal or API key is needed.

Shortlist checks local model metadata on 127.0.0.1 port 11434 and uses the local chat completions endpoint. It excludes known cloud and embedding models and verifies local chat metadata before sending a request. Use a trusted Ollama installation. The connection indicator checks availability, not model quality. If the browser cannot reach Ollama, run the local Shortlist app on the same computer, allow local network access for that site and retry. **Continue without AI** uses the rule-based tools for the current workflow. Choose **Off · rules only** and save to keep AI disabled.

## One-time setup for the Shortlist helper

From the repository root in PowerShell, skip this step if the dependencies and model are already installed.

```powershell
npm.cmd ci --prefix local-ai --ignore-scripts
New-Item -ItemType Directory -Force data | Out-Null
curl.exe -fL https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF/resolve/main/qwen2.5-1.5b-instruct-q4_k_m.gguf -o data/shortlist-qwen.gguf
Get-FileHash data/shortlist-qwen.gguf
curl.exe -fL https://huggingface.co/CompendiumLabs/bge-small-en-v1.5-gguf/resolve/main/bge-small-en-v1.5-f16.gguf -o data/shortlist-bge.gguf
Get-FileHash data/shortlist-bge.gguf
```

The 1.1 GB model should have SHA256 `6A1A2EB6D15622BF3C96857206351BA97E1AF16C30D7A74EE38970E434E9407E`. The 67 MB BGE embedding model should have SHA256 `F0B2FEF971E8366438BFD2D9AEFEA1B0115919389448806D290237F638BAE999`. Each download lives in the ignored data directory. Keep it outside source control.

## Start the model

```powershell
node local-ai/server.mjs
```

Keep the terminal open. Stop it with Ctrl+C. Start Shortlist separately on http://127.0.0.1:5187 or the local demo on http://127.0.0.1:5188. The helper listens only on 127.0.0.1 port 5190 and accepts browser requests from these local origins or their localhost equivalents. Keep the helper local. It has no account authentication.

Restart older helpers to enable the /health connection check. Open Profile → AI settings. Choose Shortlist Qwen and save. You can also select a local llama.cpp server on a loopback port from 1024 to 65535. That option sends requests to /v1/chat/completions and expects a JSON object in the first message's content. Use a trusted local model with browser CORS enabled and no cloud proxy. For private deployments, configure SHORTLIST_LLAMA_PORT on the app container to match llama.cpp (default 8080) and recreate the app. The browser policy also permits the loopback Ollama and Qwen ports. Private member settings and instructions live in memory until sign-out, session expiry or reload. Demo settings persist separately in the browser. Keep personal data out of instructions.

**Analyze requirements** sends the posting, resume, and all saved Profile skills and achievements to the chosen local engine. With the bundled helper, Qwen classifies the posting and BGE ranks passages by meaning. Qwen checks the closest resume and Profile matches separately. The comparison is approximate. It may overlook examples split across lines, misinterpret seniority or miss a requirement. The custom server handles matching directly, without BGE. Only select evidence you can support. The helper keeps vectors in memory for the current request.

Open Documents, choose a resume, select Tailor, then choose a job and Profile details. Confirm consent and select **Tailor with local AI → Generate suggestions**. Only the local helper receives relevant resume passages, filtered posting, instructions, role and selected Profile details. It processes one request at a time and stores no document files. Prompts exceeding 4,700 tokens need shorter inputs.

Use explicit Summary and Experience headings. The parser prioritizes up to six experience passages by matching skills. It can miss unfamiliar layouts. Verify all suggestions before accepting. In resume and letter reviews, the browser uses the model’s response to rank source passages. Personal claims use source wording with limited grammatical changes. A job description or prior letter cannot substantiate an achievement. Optional answers are sent to the selected local engine with the draft and are not saved to Profile. Skip any question you cannot answer. Unsupported edits need a supplied statement before acceptance. Check that each source is accurate and relevant. Editing resets a decision. Only accepted passages reach the unsaved editor. Save a new version separately.
