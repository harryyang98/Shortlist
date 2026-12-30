# Connect your own local model

AI starts off. You supply the model and run the server on the same computer as Shortlist. Shortlist uses local chat completions for every model, including Qwen. No Shortlist helper, source checkout, Node.js or cloud account is required.

## Start a server

- **Ollama** — Install [Ollama](https://ollama.com/download), add a local chat model in Ollama and leave it running on port 11434. Shortlist checks model metadata and excludes known cloud and embedding models.
- **llama.cpp** — Get [llama.cpp](https://github.com/ggml-org/llama.cpp/releases) for your computer and a compatible GGUF instruction model from a trusted source. Extract the runtime, open PowerShell in the folder containing llama-server.exe and run the following command with your own model path.

```powershell
.\llama-server.exe -m "C:\Models\your-model.gguf" --host 127.0.0.1 --port 8080 -c 8192 --parallel 1
```

Keep the server running while using AI. After restarting your computer, start the server again. If you previously used the old helper, supply your existing chat GGUF file here. The separate BGE file is no longer used.

## Choose and verify the model

1. Open **Profile → AI settings** and select the server you started.
2. Select a model from **Installed model**. Use **Test connection** to refresh the list after changing servers or models.
3. Choose **Test model**. It sends a fictional question and one sample answer to check structured output. It sends no personal documents.
4. Choose **Save AI settings**. To disconnect, choose **Off · rules only** and save.

Windows remembers your engine and model ID in your private desktop folder. Some servers use the model file path as the ID. Writing preferences last for this window. Private web settings expire on sign-out or reload. Demo settings stay in the browser.

If a model is missing, check the server and port, then test again. Use a trusted loopback server that permits requests from the app and supports structured JSON chat completions. Avoid cloud proxies. The Windows app uses port 8080 for llama.cpp. For self-hosted web installations, match the port to SHORTLIST_LLAMA_PORT.

**Analyze requirements** sends the posting, resume and saved Profile skills and achievements to the selected server. The model compares evidence directly. Resume and cover letter drafting use selected evidence and relevant job details. Review each source and suggestion before accepting. Save the edited document separately.
